import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, isClient } from "@/lib/session";
import { GROUPS, agentsPaused, type AgentGroup } from "@/lib/agents";
import { AgentFeed } from "@/components/AgentFeed";
import { Btn, Card, Kpi, PageHeader, Pill } from "@/components/ui";
import { toggleAgent, toggleAllAgents } from "@/app/actions/agents";
import { KindIcon } from "@/components/icons";
import { User } from "lucide-react";
import { none } from "@/lib/i18n";

const DAY = 86400000;

export default async function Agents() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const siteIds = await scopedSiteIds(s);
  const manager = s.user.role === "ADMIN" || s.user.role === "RGS_MANAGER";
  const paused = await agentsPaused();
  const agents = await prisma.agent.findMany({ where: client ? { clientVisible: true } : {}, orderBy: { name: "asc" } });
  const scope = { OR: [{ siteId: { in: siteIds } }, ...(client ? [] : [{ siteId: null }])], ...(client ? { clientVisible: true } : {}) };
  const since = (d: number) => new Date(Date.now() - d * DAY);
  const all30 = await prisma.agentAction.findMany({ where: { ...scope, at: { gte: since(30) } }, select: { agentId: true, at: true, status: true, minutesSaved: true, live: true } });
  const recent = await prisma.agentAction.findMany({ where: scope, include: { agent: true }, orderBy: { at: "desc" }, take: 40 });
  const last = new Map<string, Date>();
  const count7 = new Map<string, number>();
  for (const a of all30) {
    if (!last.get(a.agentId) || last.get(a.agentId)! < a.at) last.set(a.agentId, a.at);
    if (a.at > since(7)) count7.set(a.agentId, (count7.get(a.agentId) ?? 0) + 1);
  }
  const wk = all30.filter((a) => a.at > since(7));
  const today = all30.filter((a) => a.at > since(1)).length;
  const hours30 = Math.round(all30.filter((a) => a.status !== "UNDONE").reduce((x, a) => x + a.minutesSaved, 0) / 60);
  const fte = (hours30 / (22 * 8)).toFixed(1);
  const escal = wk.filter((a) => a.status === "ESCALATED").length;
  const undone = wk.filter((a) => a.status === "UNDONE").length;
  // actions per day, last 14 days
  const days = Array.from({ length: 14 }, (_, i) => { const d0 = new Date(); d0.setHours(0, 0, 0, 0); d0.setDate(d0.getDate() - 13 + i); return d0; });
  const perDay = days.map((d0) => all30.filter((a) => a.at >= d0 && a.at < new Date(d0.getTime() + DAY)).length);
  const max = Math.max(...perDay, 1);
  const canUndo = !client || ["admin", "approver"].includes(s.user.clientRole ?? "");

  return (
    <div className="space-y-6">
      <PageHeader
        title={client ? L("Agents working on your projects", "الوكلاء العاملون على مشاريعكم") : L("AI agents: the digital workforce", "الوكلاء الأذكياء: القوى العاملة الرقمية")}
        sub={L("Agents act on their own, around the clock. Each one has a named RGS owner, every action is sealed in the audit chain, and anything can be undone for 24 hours.", "يعمل الوكلاء تلقائياً على مدار الساعة. لكل وكيل مسؤول مسمى، وكل إجراء مختوم في سجل التدقيق، ويمكن التراجع عن أي إجراء خلال 24 ساعة.")}
        actions={<>
          <Btn variant="secondary" href="/agents/photo"><KindIcon kind="PHOTO" /> {L("Photo inspector", "فاحص الصور")}</Btn>
          <Btn variant="secondary" href="/channels"><KindIcon kind="WHATSAPP" /> {L("WhatsApp, Teams and email", "واتساب وتيمز والبريد")}</Btn>
          {manager && <form action={toggleAllAgents}><Btn variant={paused ? "primary" : "danger"}>{paused ? L("Resume all agents", "استئناف كل الوكلاء") : L("⏻ Pause all agents", "⏻ إيقاف كل الوكلاء")}</Btn></form>}
        </>}
      />
      {paused && <div className="rounded-xl border border-tred/40 bg-tred/10 p-3 text-sm"><b>{L("All agents are paused (kill switch).", "كل الوكلاء متوقفون (مفتاح الإيقاف).")}</b> {L("Nothing runs automatically until a manager resumes them. Work falls back to people.", "لا شيء يعمل تلقائياً حتى يستأنفها مدير.")}</div>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi label={L("Actions today", "إجراءات اليوم")} value={String(today)} sub={`${wk.length} ${L("this week", "هذا الأسبوع")}`} />
        <Kpi label={L("Hours saved (30 days)", "ساعات موفرة (30 يوماً)")} value={hours30.toLocaleString()} sub={`≈ ${fte} ${L("full-time people", "موظف بدوام كامل")}`} tone="good" />
        <Kpi label={L("Handed to a person (7 d)", "أُحيل لشخص (7 أيام)")} value={String(escal)} sub={L("by design: judgement calls", "تصميماً: قرارات تحتاج حكماً")} />
        <Kpi label={L("Undone (7 d)", "تراجع (7 أيام)")} value={String(undone)} sub={`${wk.length ? ((undone / wk.length) * 100).toFixed(1) : 0}% ${L("of actions", "من الإجراءات")}`} />
        <Kpi label={L("Agents on", "وكلاء يعملون")} value={`${paused ? 0 : agents.filter((a) => a.enabled).length}/${agents.length}`} />
      </div>

      <Card title={L("Actions per day: last 14 days", "الإجراءات يومياً: آخر 14 يوماً")}>
        <div className="flex h-28 items-end gap-1.5" role="img" aria-label="Agent actions per day">
          {perDay.map((n, i) => (
            <div key={i} className="group flex flex-1 flex-col items-center justify-end" title={`${days[i].toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}: ${n}`}>
              <span className="mb-0.5 text-[11px] text-muted opacity-0 group-hover:opacity-100">{n}</span>
              <div className="w-full rounded-t-[4px] bg-brand/80 group-hover:bg-brand" style={{ height: `${(n / max) * 92}px` }} />
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-muted"><span>{days[0].toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}</span><span>{L("today", "اليوم")}</span></div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        <div className="space-y-5">
          {(Object.keys(GROUPS) as AgentGroup[]).map((g) => {
            const list = agents.filter((a) => a.group === g);
            if (!list.length) return null;
            return (
              <section key={g}>
                <h2 className="mb-2 flex items-center gap-2 font-semibold"><span className="h-3 w-3 rounded-full" style={{ background: GROUPS[g].color }} />{ar ? GROUPS[g].ar : GROUPS[g].en}</h2>
                <div className="grid gap-3 md:grid-cols-2">
                  {list.map((a) => (
                    <div key={a.id} className="rounded-xl border border-line bg-white p-4">
                      <div className="flex items-start justify-between gap-2">
                        <Link href={`/agents/${a.id}`} className="font-medium hover:text-brand">{ar ? a.nameAr : a.name}</Link>
                        <Pill tone={a.enabled && !paused ? "good" : "bad"}>{a.enabled && !paused ? L("on", "يعمل") : L("paused", "متوقف")}</Pill>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-muted">{ar ? a.purposeAr : a.purpose}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 text-xs">
                        <span className="inline-flex items-center gap-1"><User className="h-3.5 w-3.5" aria-hidden />{a.ownerName}</span>
                        <span>{count7.get(a.id) ?? 0} {L("actions / 7 d", "إجراء / 7 أيام")}</span>
                        <span className="text-muted">{L("last", "آخر")} {last.get(a.id) ? last.get(a.id)!.toLocaleString(ar ? "ar-SA-u-nu-latn" : "en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : none(s.lang)}</span>
                      </div>
                      {!client && (manager || s.user.id === a.ownerId) && (
                        <form action={toggleAgent.bind(null, a.id)} className="mt-2"><Btn variant="ghost" className="!px-0 text-xs">{a.enabled ? L("Pause this agent", "إيقاف هذا الوكيل") : L("Resume", "استئناف")}</Btn></form>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
          <Card title={L("How autonomy is kept under control", "كيف تبقى الأتمتة تحت السيطرة")}>
            <ul className="grid gap-2 text-sm md:grid-cols-2">
              {[
                [L("Named owner", "مسؤول مسمى"), L("Every agent has an accountable RGS person who can pause it.", "لكل وكيل شخص مسؤول يمكنه إيقافه.")],
                [L("Kill switch", "مفتاح الإيقاف"), L("One button stops every agent; work falls back to people.", "زر واحد يوقف كل الوكلاء.")],
                [L("Sealed audit", "تدقيق مختوم"), L("Each action is hash-chained in the audit log: nothing is silent.", "كل إجراء مختوم بسلسلة تجزئة.")],
                [L("24-hour undo", "تراجع 24 ساعة"), L("Any record an agent creates or changes can be reversed.", "يمكن عكس أي سجل ينشئه الوكيل.")],
                [L("Hard limits in code", "حدود صارمة في الكود"), L("Agents can never turn a scaffold tag green, close an NCR, sign for a client or change a rate.", "لا يمكن للوكلاء جعل البطاقة خضراء أو إغلاق تقرير أو التوقيع عن العميل أو تغيير سعر.")],
                [L("In-Kingdom processing", "معالجة داخل المملكة"), L("Production design: restricted-tier data stays on the site model and commercial data in KSA cloud (PDPL). In this demo the route is recorded on every action but simulated.", "التصميم الفعلي: بيانات المستوى المقيد تبقى في نموذج الموقع والتجارية في سحابة داخل المملكة. في هذا العرض التوجيه مسجل لكنه محاكاة.")],
              ].map(([t, d]) => <li key={t} className="rounded-lg bg-surface p-3"><b>{t}</b><div className="text-muted">{d}</div></li>)}
            </ul>
          </Card>
        </div>
        <Card title={L("Live agent activity", "نشاط الوكلاء المباشر")}>
          <AgentFeed actions={recent} lang={s.lang} canUndo={canUndo} />
        </Card>
      </div>
    </div>
  );
}
