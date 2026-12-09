import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, PenLine, Link2, TriangleAlert, Eye } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, isClient, scopedSiteIds, commercialSiteIds } from "@/lib/session";
import { siteHealth } from "@/lib/health";
import { pendingSignOffs } from "@/lib/signoffs";
import { activityFeed } from "@/lib/activity";
import { buildBriefing } from "@/lib/briefing";
import { SiteMap } from "@/components/SiteMap";
import { AgentFeed } from "@/components/AgentFeed";
import { Card, Kpi, PageHeader, Pill, fmtDate, fmtDateTime, sar, Meta } from "@/components/ui";
import { RagPill, ContactCard } from "@/components/blocks";
import { Photo } from "@/components/Photo";
import { none } from "@/lib/i18n";

const PHASE: Record<string, { en: string; ar: string }> = {
  PRE_MOB: { en: "Before mobilisation", ar: "قبل التجهيز" }, MOBILISE: { en: "Mobilising", ar: "التجهيز" }, EXECUTE: { en: "In execution", ar: "قيد التنفيذ" },
  CLOSE_OUT: { en: "Close-out & handover", ar: "الإغلاق والتسليم" }, DEMOB: { en: "Demobilised", ar: "تم الانسحاب" },
};

export default async function ClientHome() {
  const s = await requireSession();
  if (!isClient(s)) redirect("/");
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const siteIds = await scopedSiteIds(s);
  const commercial = (await commercialSiteIds(s)).length > 0;
  const [health, signoffs, deps, rgsContacts, activity] = await Promise.all([
    siteHealth(prisma, siteIds, { commercial }),
    pendingSignOffs(prisma, siteIds, commercial),
    prisma.commitment.findMany({ where: { siteId: { in: siteIds }, kind: "DEPENDENCY", party: "CLIENT", status: { not: "DONE" } }, include: { site: true }, orderBy: { dueAt: "asc" } }),
    prisma.user.findMany({ where: { id: { in: ["u-pm", "u-sup", "u-qa", "u-hse"] } } }).then((u) => ["u-pm", "u-sup", "u-qa", "u-hse"].map((id) => u.find((x) => x.id === id)!).filter(Boolean)),
    activityFeed(prisma, siteIds, 7, commercial).then((x) => x.slice(0, 7)),
  ]);
  const scans = await prisma.tagScan.count({ where: { tag: { siteId: { in: siteIds } }, at: { gte: new Date(Date.now() - 86_400_000) } } });
  const brief = await buildBriefing(prisma, siteIds, health, signoffs);
  const agentActs = await prisma.agentAction.findMany({ where: { siteId: { in: siteIds }, clientVisible: true }, include: { agent: true }, orderBy: { at: "desc" }, take: 8 });
  const toneCls = { bad: "bg-tred", warn: "bg-amber-500", good: "bg-tgreen", info: "bg-brand" } as const;
  const tot = (k: keyof (typeof health)[number]["counts"]) => health.reduce((a, h) => a + h.counts[k], 0);

  return (
    <div className="space-y-6">
      <PageHeader backdrop="waves"
        title={`${L("Welcome", "مرحباً")}, ${(ar ? s.user.nameAr : s.user.name).split(" ")[0]}`}
        sub={L(`${s.user.org.name}: your projects with Resa Gulf Scaffolding. What is happening, what needs you, and who to call.`, `${s.user.org.nameAr}: مشاريعكم مع ريسا الخليج. ما يحدث، وما يحتاجكم، ومن تتصلون به.`)}
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold"><span className="rounded bg-indigo-50 px-1.5 py-0.5 text-xs text-indigo-800">{L("Agent briefing", "إحاطة الوكيل")}</span>{L("Good morning. Here is your day.", "صباح الخير. هذا يومكم.")}</div>
            <span className="text-xs text-muted">{L(`Agents did ${brief.agents.actions} things on your projects in the last 24 h (≈ ${brief.agents.hours} h of work), ${brief.agents.escalated} handed to people.`, `نفذ الوكلاء ${brief.agents.actions} إجراء خلال 24 ساعة (≈ ${brief.agents.hours} ساعة عمل)، وأحالوا ${brief.agents.escalated} لأشخاص.`)} <Link href="/agents" className="text-brand">{L("See all", "عرض الكل")}</Link></span>
          </div>
          <p className="mt-2 text-sm">{ar ? brief.headlineAr : brief.headlineEn}</p>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            {([["before", L("Before the work", "قبل العمل"), brief.before], ["during", L("During the work", "أثناء العمل"), brief.during], ["after", L("After the work: handover", "بعد العمل: التسليم"), brief.after]] as const).map(([k, label, items]) => (
              <div key={k} className="rounded-lg bg-surface p-3">
                <div className="mb-1.5 text-xs font-semibold text-muted">{label}</div>
                <ul className="space-y-1.5 text-sm">
                  {items.length ? items.map((it, i) => <li key={i} className="flex gap-2"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${toneCls[it.tone]}`} /><Link href={it.href} className="hover:text-brand">{ar ? it.ar : it.en}</Link></li>) : <li className="text-muted">{none(s.lang)}</li>}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-xl border border-line bg-white p-2">
          <SiteMap rows={health} lang={s.lang} className="h-[260px] w-full" />
          <Link href="/map" className="block text-center text-xs text-brand">{L("Open project map", "فتح خريطة المشاريع")}</Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        <Kpi label={L("Waiting for your signature", "بانتظار توقيعك")} value={String(signoffs.length)} tone={signoffs.some((x) => x.urgent) ? "bad" : signoffs.length ? "warn" : "good"} href="/signoffs" />
        <Kpi label={L("RGS waiting on you", "RGS بانتظاركم")} value={String(deps.length)} sub={`${deps.filter((d) => d.status === "MISSED" || d.dueAt < new Date()).length} ${L("late", "متأخر")}`} tone={deps.some((d) => d.status === "MISSED") ? "bad" : deps.length ? "warn" : "good"} href="/dependencies" />
        <Kpi label={L("People on site now", "في الموقع الآن")} value={String(tot("inside"))} sub={`${tot("crewToday")} ${L("rostered today", "مجدول اليوم")}`} href="/access" />
        <Kpi label={L("Scaffolds / red tags", "السقالات / بطاقات حمراء")} value={`${tot("tags")} / ${tot("redTags")}`} tone={tot("redTags") ? "bad" : "good"} href="/scaffolds" />
        <Kpi label={L("Open NCRs / QA holds", "عدم مطابقة / إيقاف جودة")} value={`${tot("openNcr")} / ${tot("qaHolds")}`} tone={tot("openNcr") ? "warn" : "good"} href="/findings" />
        <Kpi label={L("Tag scans (24 h)", "مسح البطاقات (24 ساعة)")} value={String(scans)} sub={L("RFID, barcode, QR and OCR", "RFID وباركود وQR وOCR")} href="/tags" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <h2 className="text-lg font-semibold">{L("Your projects", "مشاريعكم")}</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {health.map((h) => (
              <Link key={h.id} href={`/projects/${h.id}`} className="group overflow-hidden rounded-xl border border-line bg-white transition hover:shadow-md">
                <Photo src={h.photo ?? `/img/site-${h.id}.jpg`} alt={ar ? h.nameAr : h.name} className="h-32 w-full object-cover" />
                <div className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold group-hover:text-brand">{h.code}: {ar ? h.nameAr : h.name}</div>
                      <Meta className="text-xs text-muted" items={[h.client, ar ? PHASE[h.phase]?.ar : PHASE[h.phase]?.en, h.offshore && L("Offshore", "بحري")]} />
                    </div>
                    <RagPill rag={h.overall} lang={s.lang} />
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-surface" role="img" aria-label={`${h.progressPct}%`}>
                    <div className="h-full rounded-full bg-brand" style={{ width: `${h.progressPct}%` }} />
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                    <span>{h.progressPct}% {L("installed", "منجز")}</span>
                    <span>{h.counts.inside} {L("on site", "في الموقع")}</span>
                    <span>{h.counts.redTags} {L("red tags", "بطاقات حمراء")}</span>
                    <span>{h.counts.openNcr} NCR</span>
                    <span>{h.counts.incidents30} {L("HSE reports (30 d)", "بلاغات سلامة (30 يوم)")}</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <Card title={L("Needs your action", "يتطلب إجراءك")} actions={<Link href="/signoffs" className="text-sm text-brand">{L("All", "الكل")}</Link>}>
            <ul className="space-y-2 text-sm">
              {signoffs.slice(0, 6).map((x, i) => (
                <li key={i}>
                  <Link href={x.href} className="flex items-start gap-2 rounded-md p-1.5 hover:bg-surface">
                    <PenLine className={`mt-0.5 h-4 w-4 shrink-0 ${x.urgent ? "text-tred" : "text-muted"}`} />
                    <span className="flex-1">
                      <span className="block font-medium">{ar ? x.ar : x.en}: {x.ref}</span>
                      <span className="block text-xs text-muted">{x.title}{x.amountSar ? `, ${sar(x.amountSar)}` : ""}</span>
                    </span>
                    <span className="text-[11px] text-muted">{fmtDate(x.since, s.lang)}</span>
                  </Link>
                </li>
              ))}
              {deps.slice(0, 4).map((d) => (
                <li key={d.id}>
                  <Link href="/dependencies" className="flex items-start gap-2 rounded-md p-1.5 hover:bg-surface">
                    <Link2 className={`mt-0.5 h-4 w-4 shrink-0 ${d.status === "MISSED" ? "text-tred" : "text-amber-600"}`} />
                    <span className="flex-1">
                      <span className="block font-medium">{d.title}</span>
                      <span className="block text-xs text-muted">{d.site.code}, {d.impact}</span>
                    </span>
                    <Pill tone={d.status === "MISSED" ? "bad" : "warn"}>{d.status === "MISSED" ? L("Missed", "فائت") : fmtDate(d.dueAt, s.lang)}</Pill>
                  </Link>
                </li>
              ))}
              {!signoffs.length && !deps.length && <li className="text-muted">{L("Nothing waiting for you.", "لا شيء بانتظارك.")}</li>}
            </ul>
          </Card>

          <Card title={L("Your RGS team", "فريق RGS الخاص بكم")} actions={<Link href="/contacts" className="text-sm text-brand">{L("Directory", "الدليل")}</Link>}>
            <div className="space-y-2">
              {rgsContacts.map((c) => <ContactCard key={c.id} lang={s.lang} c={{ ...c, org: "RGS" }} />)}
            </div>
            <Link href="/support" className="mt-3 inline-flex items-center gap-1 text-sm text-brand">{L("Open a support ticket", "فتح تذكرة دعم")} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" /></Link>
          </Card>

          <Card title={L("What the agents did for you", "ما فعله الوكلاء لكم")} actions={<Link href="/agents" className="text-sm text-brand">{L("All", "الكل")}</Link>}>
            <AgentFeed actions={agentActs} lang={s.lang} canUndo={["admin", "approver"].includes(s.user.clientRole ?? "")} compact />
          </Card>

          <Card title={L("Recently", "مؤخراً")} actions={<Link href="/activity" className="text-sm text-brand">{L("What changed", "ما الذي تغيّر")}</Link>}>
            <ul className="space-y-1.5 text-xs">
              {activity.map((a, i) => (
                <li key={i} className="flex gap-2"><Eye className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" /><Link href={a.href} className="hover:underline"><b className="font-medium">{ar ? a.ar : a.en}</b>, {a.title}, {fmtDateTime(a.at, s.lang)}</Link></li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      <p className="flex items-center gap-1.5 text-xs text-muted"><TriangleAlert className="h-3.5 w-3.5" />{L("Health colours use fixed thresholds shared with RGS (no AI). Open a project to see why.", "ألوان الحالة وفق حدود ثابتة مشتركة مع RGS (بدون ذكاء اصطناعي). افتح المشروع لمعرفة السبب.")}</p>
    </div>
  );
}
