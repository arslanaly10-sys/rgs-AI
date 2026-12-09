import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession, isClient, visibleSiteIds } from "@/lib/session";
import { Btn, Card, Empty, Kpi, PageHeader, Pill, Table, Td, fmtDateTime } from "@/components/ui";
import { label, none } from "@/lib/i18n";
import { CATEGORY_LABEL, PRIORITY_LABEL, SLA_HOURS, slaLeft } from "@/lib/support";
import { raiseTicket } from "@/app/actions/support";

const P_TONE: Record<string, "bad" | "warn" | "info" | "neutral"> = { P1: "bad", P2: "warn", P3: "info", P4: "neutral" };
const S_TONE: Record<string, "good" | "warn" | "info" | "neutral" | "ai"> = { NEW: "warn", TRIAGED: "ai", IN_PROGRESS: "info", WAITING_CLIENT: "warn", RESOLVED: "good", CLOSED: "neutral" };

export default async function Support({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const { f = "open" } = await searchParams;
  const sites = await prisma.site.findMany({ where: { id: { in: await visibleSiteIds(s) } }, select: { id: true, code: true } });
  const all = await prisma.supportTicket.findMany({ where: client ? { orgId: s.user.orgId } : {}, orderBy: { createdAt: "desc" } });
  const orgs = client ? [] : await prisma.organization.findMany({ where: { type: "CLIENT" }, select: { id: true, name: true } });
  const orgName = Object.fromEntries(orgs.map((o) => [o.id, o.name]));
  const open = all.filter((t) => !["RESOLVED", "CLOSED"].includes(t.status));
  const list = f === "all" ? all : open;
  const done = all.filter((t) => t.resolvedAt);
  const onTime = done.filter((t) => slaLeft(t) >= 0).length;
  const fr = all.filter((t) => t.firstResponseAt);
  const avgFirst = fr.length ? Math.round(fr.reduce((a, t) => a + (t.firstResponseAt!.getTime() - t.createdAt.getTime()) / 60000, 0) / fr.length) : 0;
  const rated = all.filter((t) => t.rating);
  const csat = rated.length ? (rated.reduce((a, t) => a + (t.rating ?? 0), 0) / rated.length).toFixed(1) : none(s.lang);
  return (
    <div className="space-y-6">
      <PageHeader
        title={client ? L("Support tickets", "تذاكر الدعم") : L("Support desk", "مكتب الدعم")}
        sub={L(
          "Anything you need from RGS: on site, in the portal or on an invoice. Raise it here, on WhatsApp, Teams or email: it lands in one queue. The concierge agent triages it within seconds and names the person who owns the fix; safety issues phone the duty manager straight away.",
          "أي شيء تحتاجونه من RGS: في الموقع أو البوابة أو الفواتير. ارفعوه هنا أو عبر واتساب أو تيمز أو البريد: يصل إلى قائمة واحدة. يفرزه وكيل المحادثات خلال ثوانٍ ويحدد المسؤول؛ ومسائل السلامة يُتصل بمدير المناوبة فوراً.",
        )}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={L("Open", "مفتوحة")} value={String(open.length)} sub={`${open.filter((t) => slaLeft(t) < 0).length} ${L("past target", "تجاوزت الهدف")}`} tone={open.some((t) => slaLeft(t) < 0) ? "bad" : "neutral"} />
        <Kpi label={L("Average first reply", "متوسط أول رد")} value={avgFirst < 60 ? `${avgFirst} min` : `${(avgFirst / 60).toFixed(1)} h`} tone="good" />
        <Kpi label={L("Fixed within target", "حُلت ضمن الهدف")} value={done.length ? `${Math.round((onTime / done.length) * 100)}%` : none(s.lang)} sub={`${done.length} ${L("resolved", "محلولة")}`} />
        <Kpi label={L("Satisfaction", "الرضا")} value={`${csat} / 5`} sub={`${rated.length} ${L("ratings", "تقييمات")}`} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2" title={L("Tickets", "التذاكر")} actions={
          <div className="flex gap-2 text-sm">
            <Link href="/support" className={f !== "all" ? "font-semibold text-brand" : "text-muted"}>{L("Open", "المفتوحة")}</Link>
            <Link href="/support?f=all" className={f === "all" ? "font-semibold text-brand" : "text-muted"}>{L("All", "الكل")}</Link>
          </div>
        }>
          {list.length === 0 ? <Empty>{L("Nothing open.", "لا شيء مفتوح.")}</Empty> : (
            <Table head={[L("Ticket", "التذكرة"), L("Priority", "الأولوية"), L("Owner", "المسؤول"), L("Status", "الحالة"), L("Target", "الهدف")]}>
              {list.map((t) => {
                const left = slaLeft(t);
                return (
                  <tr key={t.id} className="border-t border-line">
                    <Td>
                      <Link href={`/support/${t.id}`} className="font-medium text-brand">{t.subject}</Link>
                      <div className="text-xs text-muted"><span className="font-mono">{t.number}</span>, {CATEGORY_LABEL[t.category]?.[ar ? 1 : 0]}, {t.raisedByName}{!client && `, ${orgName[t.orgId] ?? t.orgId}`}, {t.channel.toLowerCase()}, {fmtDateTime(t.createdAt, s.lang)}</div>
                    </Td>
                    <Td><Pill tone={P_TONE[t.priority]}>{t.priority}</Pill></Td>
                    <Td className="text-xs">{t.assignee.split(" (")[0]}</Td>
                    <Td><Pill tone={S_TONE[t.status] ?? "neutral"}>{label(t.status, s.lang)}</Pill>{t.rating && <div className="text-xs text-amber-600">{"★".repeat(t.rating)}</div>}</Td>
                    <Td className={`text-xs tabular-nums ${!t.resolvedAt && left < 0 ? "font-semibold text-tred" : "text-slate-600"}`}>{t.resolvedAt ? (left >= 0 ? L("met", "ضمن الهدف") : L("missed", "تجاوز")) : left >= 0 ? `${left} h ${L("left", "متبقية")}` : `${-left} h ${L("over", "تأخير")}`}</Td>
                  </tr>
                );
              })}
            </Table>
          )}
        </Card>
        <Card title={L("Raise a ticket", "رفع تذكرة")}>
          <form action={raiseTicket} className="space-y-2 text-sm">
            <input name="subject" required minLength={5} placeholder={L("What do you need? (one line)", "ماذا تحتاج؟ (سطر واحد)")} className="w-full rounded border border-line px-2 py-1.5" />
            <textarea name="detail" rows={4} placeholder={L("Details, location, tag number…", "التفاصيل والموقع ورقم البطاقة…")} className="w-full rounded border border-line px-2 py-1.5" />
            <div className="grid grid-cols-2 gap-2">
              <select name="siteId" className="rounded border border-line px-2 py-1.5" aria-label={L("Site", "الموقع")}><option value="">{L("No specific site", "بدون موقع محدد")}</option>{sites.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</select>
              <select name="priority" defaultValue="P3" className="rounded border border-line px-2 py-1.5" aria-label={L("Priority", "الأولوية")}>{Object.keys(SLA_HOURS).map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p][ar ? 1 : 0]}</option>)}</select>
            </div>
            {!client && <select name="orgId" className="w-full rounded border border-line px-2 py-1.5" aria-label={L("Client", "العميل")}>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>}
            <Btn>{L("Raise ticket", "رفع التذكرة")}</Btn>
          </form>
          <div className="mt-4 border-t border-line pt-3 text-xs text-slate-600">
            <div className="mb-1 font-semibold">{L("Our response targets", "أهداف الاستجابة")}</div>
            <ul className="space-y-0.5">{Object.entries(SLA_HOURS).map(([p, v]) => <li key={p}><b>{PRIORITY_LABEL[p][ar ? 1 : 0]}</b>: {L("reply", "رد")} {v.response < 1 ? `${v.response * 60} min` : `${v.response} h`}, {L("fix", "حل")} {v.resolve} h</li>)}</ul>
            <p className="mt-2">{L("The agent can raise the priority (never lower it) if your words describe a safety risk.", "يمكن للوكيل رفع الأولوية (وليس خفضها) إذا وصف النص خطراً على السلامة.")}</p>
          </div>
        </Card>
      </div>
    </div>
  );
}
