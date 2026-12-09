import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, commercialSiteIds, isClient } from "@/lib/session";
import { siteHealth } from "@/lib/health";
import { activityFeed } from "@/lib/activity";
import { Card, Kpi, PageHeader, Pill, fmtDateTime, sar } from "@/components/ui";
import { HealthMatrix } from "@/components/blocks";
import { none } from "@/lib/i18n";

export default async function Command() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const siteIds = await scopedSiteIds(s);
  const commercial = (await commercialSiteIds(s)).length > 0;
  const [rows, alerts, feed] = await Promise.all([
    siteHealth(prisma, siteIds, { commercial }),
    prisma.alert.findMany({ where: { resolved: false, OR: [{ siteId: { in: siteIds } }, ...(isClient(s) ? [] : [{ siteId: null }])] }, orderBy: [{ severity: "asc" }, { createdAt: "desc" }], take: 12, include: { site: true } }),
    activityFeed(prisma, siteIds, 1, commercial),
  ]);
  const red = rows.filter((r) => r.overall === "RED").length;
  const sum = (k: keyof (typeof rows)[number]["counts"]) => rows.reduce((a, r) => a + r.counts[k], 0);
  return (
    <div className="space-y-6">
      <PageHeader backdrop="radar"
        title={L("Command centre", "مركز القيادة")}
        sub={L("Every project on one screen: safety, quality, schedule, restricted-site access, scaffolds and money: each with the reason behind its colour.", "كل المشاريع في شاشة واحدة: السلامة والجودة والجدول والدخول والسقالات والمال: مع سبب كل لون.")}
        actions={<Link href="/screen" className="rounded-md bg-brand px-3 py-1.5 text-sm text-white">{L("Open control-room screen", "فتح شاشة غرفة التحكم")}</Link>}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        <Kpi label={L("Projects needing action", "مشاريع تتطلب إجراء")} value={`${red} / ${rows.length}`} tone={red ? "bad" : "good"} />
        <Kpi label={L("People in restricted zones", "في المناطق المقيدة")} value={String(sum("inside"))} sub={`${sum("deniedToday")} ${L("refused today", "رفض اليوم")}`} href="/access" />
        <Kpi label={L("Live permits", "تصاريح سارية")} value={String(sum("permitsLive"))} href="/permits" />
        <Kpi label={L("Red / expired tags", "بطاقات حمراء / منتهية")} value={String(sum("redTags"))} sub={`${sum("inspDue")} ${L("inspections due", "فحص مستحق")}`} tone={sum("redTags") ? "bad" : "good"} href="/scaffolds" />
        <Kpi label={L("Open NCR, QA holds", "عدم مطابقة, إيقاف")} value={`${sum("openNcr")}, ${sum("qaHolds")}`} tone={sum("openNcr") ? "warn" : "good"} href="/findings" />
        {commercial ? <Kpi label={L("Overdue receivables", "مستحقات متأخرة")} value={sar(sum("overdueInvoicesSar"))} tone={sum("overdueInvoicesSar") ? "warn" : "good"} href="/statement" /> : <Kpi label={L("Late dependencies", "اعتماديات متأخرة")} value={String(sum("depsLate"))} href="/dependencies" />}
      </div>
      <HealthMatrix rows={rows} lang={s.lang} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={L("Live alerts", "التنبيهات الحية")} actions={<Link href="/alerts" className="text-sm text-brand">{L("All", "الكل")}</Link>}>
          <ul className="divide-y divide-line text-sm">
            {alerts.map((a) => (
              <li key={a.id} className="flex items-start gap-2 py-2">
                <Pill tone={a.severity === "CRITICAL" ? "bad" : a.severity === "WARNING" ? "warn" : "info"}>{a.severity.toLowerCase()}</Pill>
                <div className="flex-1"><div className="font-medium">{ar ? a.titleAr : a.title}</div><div className="text-xs text-muted">{a.site?.code ?? "RGS"}, {fmtDateTime(a.createdAt, s.lang)}</div></div>
              </li>
            ))}
            {!alerts.length && <li className="py-2 text-muted">{L("No open alerts.", "لا توجد تنبيهات.")}</li>}
          </ul>
        </Card>
        <Card title={L("Last 24 hours", "آخر 24 ساعة")} actions={<Link href="/activity" className="text-sm text-brand">{L("What changed", "ما الذي تغيّر")}</Link>}>
          <ul className="divide-y divide-line text-sm">
            {feed.slice(0, 12).map((a, i) => (
              <li key={i} className="flex items-start gap-2 py-2">
                <Pill tone={a.tone}>{a.siteId ? rows.find((r) => r.id === a.siteId)?.code ?? a.siteId : none(s.lang)}</Pill>
                <Link href={a.href} className="flex-1 hover:underline"><span className="font-medium">{ar ? a.ar : a.en}</span><span className="text-muted">, {a.title}</span></Link>
                <span className="whitespace-nowrap text-[11px] text-muted">{fmtDateTime(a.at, s.lang)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
