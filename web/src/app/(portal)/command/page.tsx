import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, commercialSiteIds, isClient } from "@/lib/session";
import { siteHealth } from "@/lib/health";
import { activityFeed } from "@/lib/activity";
import { pendingSignOffs } from "@/lib/signoffs";
import { buildBriefing } from "@/lib/briefing";
import { Card, Kpi, PageHeader, Pill, fmtDateTime } from "@/components/ui";
import { HealthMatrix } from "@/components/blocks";
import { BriefingCard } from "@/components/BriefingCard";
import { Donut, Bars } from "@/components/charts";
import { SERIES, STATUS } from "@/lib/palette";
import { none } from "@/lib/i18n";

const DAY = 86_400_000;
/** SAR 498,516 reads as "SAR 498.5k" in a KPI tile, so it fits on one line. */
const sarShort = (v: number) => (v >= 1_000_000 ? `SAR ${(v / 1_000_000).toFixed(1)}m` : v >= 1000 ? `SAR ${(v / 1000).toFixed(1)}k` : `SAR ${Math.round(v)}`);

export default async function Command() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const siteIds = await scopedSiteIds(s);
  const commercial = (await commercialSiteIds(s)).length > 0;
  const since = new Date(Date.now() - 14 * DAY);
  const [rows, alerts, feed, signoffs, gate] = await Promise.all([
    siteHealth(prisma, siteIds, { commercial }),
    prisma.alert.findMany({ where: { resolved: false, OR: [{ siteId: { in: siteIds } }, ...(client ? [] : [{ siteId: null }])] }, orderBy: [{ severity: "asc" }, { createdAt: "desc" }], take: 10, include: { site: true } }),
    activityFeed(prisma, siteIds, 1, commercial),
    pendingSignOffs(prisma, siteIds, commercial),
    prisma.accessEvent.findMany({ where: { zone: { siteId: { in: siteIds } }, at: { gte: new Date(Date.now() - DAY) }, direction: "IN" }, select: { result: true, zone: { select: { siteId: true } } } }),
  ]);
  const brief = await buildBriefing(prisma, siteIds, rows, signoffs, client, client ? "client" : "rgs");
  const sum = (k: keyof (typeof rows)[number]["counts"]) => rows.reduce((a, r) => a + r.counts[k], 0);
  const rag = (r: string) => rows.filter((x) => x.overall === r).length;
  const tableLabel = L("View as table", "عرض كجدول");

  // project health split, status colours with their labels
  const healthData = [
    { label: L("Action needed", "يتطلب إجراء"), value: rag("RED"), color: STATUS.critical },
    { label: L("Watch", "مراقبة"), value: rag("AMBER"), color: STATUS.warning },
    { label: L("On track", "على المسار"), value: rag("GREEN"), color: STATUS.good },
  ];
  // open issues by project, stacked in a fixed category order
  const issueNames = [L("Red or expired tags", "بطاقات حمراء أو منتهية"), L("Open NCRs", "عدم مطابقة مفتوح"), L("Overdue CAPA", "إجراءات تصحيحية متأخرة"), L("Late dependencies", "اعتماديات متأخرة")];
  const issueRows = rows
    .map((r) => ({ label: `${r.code}: ${ar ? r.nameAr : r.name}`, values: [r.counts.redTags, r.counts.openNcr, r.counts.openCapa, r.counts.depsLate] }))
    .sort((a, b) => b.values.reduce((t, v) => t + v, 0) - a.values.reduce((t, v) => t + v, 0));
  // restricted-zone gate reads in the last 24 hours, per project: granted vs refused
  const gateRows = rows
    .map((r) => { const mine = gate.filter((g) => g.zone.siteId === r.id); return { label: `${r.code}: ${ar ? r.nameAr : r.name}`, values: [mine.filter((g) => g.result === "GRANTED").length, mine.filter((g) => g.result !== "GRANTED").length] }; })
    .filter((r) => r.values[0] + r.values[1] > 0)
    .sort((a, b) => b.values[0] + b.values[1] - (a.values[0] + a.values[1]));
  const refused = gate.filter((g) => g.result !== "GRANTED").length;

  return (
    <div className="space-y-6">
      <PageHeader backdrop="radar"
        title={L("Command centre", "مركز القيادة")}
        sub={L("Every project on one screen: safety, quality, schedule, restricted-site access, scaffolds and money, each with the reason behind its colour.", "كل المشاريع في شاشة واحدة: السلامة والجودة والجدول والدخول والسقالات والمال، مع سبب كل لون.")}
        actions={<Link href="/screen" className="rounded-md bg-brand px-3 py-1.5 text-sm text-white">{L("Open control-room screen", "فتح شاشة غرفة التحكم")}</Link>}
      />

      <BriefingCard brief={brief} lang={s.lang} audience={client ? "client" : "rgs"} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6 [&>*]:h-full [&>a>div]:h-full">
        <Kpi label={L("Projects needing action", "مشاريع تتطلب إجراء")} value={`${rag("RED")} ${L("of", "من")} ${rows.length}`} sub={`${rag("AMBER")} ${L("to watch", "للمراقبة")}`} tone={rag("RED") ? "bad" : "good"} />
        <Kpi label={L("People in restricted zones", "في المناطق المقيدة")} value={String(sum("inside"))} sub={`${sum("deniedToday")} ${L("refused today", "رفض اليوم")}`} href="/access" />
        <Kpi label={L("Live permits", "تصاريح سارية")} value={String(sum("permitsLive"))} href="/permits" />
        <Kpi label={L("Red or expired tags", "بطاقات حمراء أو منتهية")} value={String(sum("redTags"))} sub={`${sum("inspDue")} ${L("inspections due", "فحص مستحق")}`} tone={sum("redTags") ? "bad" : "good"} href="/scaffolds" />
        <Kpi label={L("Open NCRs", "عدم مطابقة مفتوح")} value={String(sum("openNcr"))} sub={`${sum("qaHolds")} ${L("QA holds", "إيقاف جودة")}`} tone={sum("openNcr") ? "warn" : "good"} href="/findings" />
        {commercial
          ? <Kpi label={L("Overdue receivables", "مستحقات متأخرة")} value={sarShort(sum("overdueInvoicesSar"))} sub={`SAR ${Math.round(sum("overdueInvoicesSar")).toLocaleString("en-US")}`} tone={sum("overdueInvoicesSar") ? "warn" : "good"} href="/statement" />
          : <Kpi label={L("Late dependencies", "اعتماديات متأخرة")} value={String(sum("depsLate"))} href="/dependencies" />}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={L("Project health", "حالة المشاريع")} actions={<Link href="/projects" className="text-xs text-brand">{L("Projects", "المشاريع")}</Link>}>
          <Donut data={healthData} center={String(rows.length)} sub={L("projects", "مشروع")} tableLabel={tableLabel} />
          <p className="mt-3 text-xs text-muted">{L("Each project takes its worst colour across the six areas in the table below.", "يأخذ كل مشروع أسوأ لون بين المجالات الستة في الجدول أدناه.")}</p>
        </Card>
        <Card title={L("Open issues by project", "المشكلات المفتوحة حسب المشروع")} actions={<Link href="/corrective" className="text-xs text-brand">{L("Action list", "قائمة الإجراءات")}</Link>}>
          <Bars rows={issueRows} stackNames={issueNames} colors={[SERIES[1], SERIES[0], SERIES[3], SERIES[2]]} tableLabel={tableLabel} />
        </Card>
        <Card title={L("Restricted-zone gate reads, last 24 h", "قراءات بوابات المناطق المقيدة، آخر 24 ساعة")} actions={<Link href="/access" className="text-xs text-brand">{L("Access", "الدخول")}</Link>}>
          {gateRows.length ? (
            <>
              <Bars rows={gateRows} stackNames={[L("Entry granted", "دخول مسموح"), L("Entry refused", "دخول مرفوض")]} colors={[STATUS.good, STATUS.critical]} tableLabel={tableLabel} />
              <p className="mt-3 text-xs text-muted">{L(`${gate.length} reads, ${refused} refused at the gate.`, `${gate.length} قراءة، رُفض منها ${refused} عند البوابة.`)}</p>
            </>
          ) : <p className="py-6 text-center text-sm text-muted">{L("No gate reads in the last 24 hours.", "لا قراءات للبوابات في آخر 24 ساعة.")}</p>}
        </Card>
      </div>

      <section aria-labelledby="matrix-title" className="space-y-2">
        <h2 id="matrix-title" className="text-lg font-semibold">{L("Every project, every area", "كل المشاريع، كل المجالات")}</h2>
        <HealthMatrix rows={rows} lang={s.lang} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={L("Live alerts", "التنبيهات الحية")} actions={<Link href="/alerts" className="text-sm text-brand">{L("All", "الكل")}</Link>}>
          <ul className="divide-y divide-line text-sm">
            {alerts.map((a) => (
              <li key={a.id} className="flex items-start gap-2 py-2">
                <Pill tone={a.severity === "CRITICAL" ? "bad" : a.severity === "WARNING" ? "warn" : "info"}>{a.severity === "CRITICAL" ? L("critical", "حرج") : a.severity === "WARNING" ? L("warning", "تحذير") : L("info", "معلومة")}</Pill>
                <div className="flex-1"><div className="font-medium">{ar ? a.titleAr : a.title}</div><div className="text-xs text-muted">{a.site?.code ?? "RGS"}, {fmtDateTime(a.createdAt, s.lang)}</div></div>
              </li>
            ))}
            {!alerts.length && <li className="py-2 text-muted">{L("No open alerts.", "لا توجد تنبيهات.")}</li>}
          </ul>
        </Card>
        <Card title={L("Last 24 hours", "آخر 24 ساعة")} actions={<Link href="/activity" className="text-sm text-brand">{L("What changed", "ما الذي تغيّر")}</Link>}>
          <ul className="divide-y divide-line text-sm">
            {feed.slice(0, 10).map((a, i) => (
              <li key={i} className="flex items-start gap-2 py-2">
                <Pill tone={a.tone}>{a.siteId ? rows.find((r) => r.id === a.siteId)?.code ?? a.siteId : none(s.lang)}</Pill>
                <Link href={a.href} className="flex-1 hover:underline"><span className="font-medium">{ar ? a.ar : a.en}</span><span className="text-muted">, {a.title}</span></Link>
                <span className="whitespace-nowrap text-[11px] text-muted">{fmtDateTime(a.at, s.lang)}</span>
              </li>
            ))}
            {!feed.length && <li className="py-2 text-muted">{L("Nothing changed in the last 24 hours.", "لم يتغير شيء خلال 24 ساعة.")}</li>}
          </ul>
        </Card>
      </div>
    </div>
  );
}
