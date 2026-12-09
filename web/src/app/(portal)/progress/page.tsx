import Link from "next/link";
import { Camera, Plus } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { tr, none } from "@/lib/i18n";
import { Btn, Card, Kpi, PageHeader, Pill, Table, Td, fmtDate } from "@/components/ui";
import { ProgressTabs } from "./Tabs";

const DAY = 86_400_000;

export default async function Progress({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  const sp = await searchParams;
  const s = await requireSession();
  const t = tr(s.lang);
  const ar = s.lang === "ar";
  const siteIds = await visibleSiteIds(s);
  const sites = await prisma.site.findMany({ where: { id: { in: siteIds } }, orderBy: { code: "asc" } });
  const reports = await prisma.siteReport.findMany({
    where: { siteId: sp.site && siteIds.includes(sp.site) ? sp.site : { in: siteIds }, date: { gte: new Date(Date.now() - 14 * DAY) } },
    include: { site: true },
    orderBy: [{ date: "desc" }, { siteId: "asc" }],
  });
  const sum = (k: "erectedM3" | "dismantledM3" | "insulationM2" | "delayHours") => reports.reduce((a, r) => a + r[k], 0);
  return (
    <>
      <PageHeader title={t("progress")} sub={ar ? "تقارير الموقع اليومية بالكميات والصور والتأخيرات" : "Daily site reports with quantities, photos and delays"} actions={!isClient(s) ? <Btn href="/progress/new"><Plus className="h-4 w-4" />{ar ? "تقرير اليوم" : "Today's report"}</Btn> : undefined} />
      <ProgressTabs active="reports" lang={s.lang} client={isClient(s)} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={ar ? "م³ منصوبة (14 يومًا)" : "m³ erected (14 days)"} value={sum("erectedM3").toLocaleString("en-US")} />
        <Kpi label={ar ? "م³ مفكوكة" : "m³ dismantled"} value={sum("dismantledM3").toLocaleString("en-US")} />
        <Kpi label={ar ? "م² عزل" : "m² insulation"} value={sum("insulationM2").toLocaleString("en-US")} />
        <Kpi label={ar ? "ساعات تأخير" : "Delay hours"} value={String(sum("delayHours"))} tone={sum("delayHours") ? "warn" : "good"} />
      </div>
      <Card>
        <div className="mb-3 flex flex-wrap gap-2 text-xs">
          <Link href="/progress" className={`rounded-full px-2.5 py-1 ${!sp.site ? "bg-brand text-white" : "bg-surface"}`}>{t("all")}</Link>
          {sites.map((x) => <Link key={x.id} href={`/progress?site=${x.id}`} className={`rounded-full px-2.5 py-1 ${sp.site === x.id ? "bg-brand text-white" : "bg-surface"}`}>{x.code}</Link>)}
        </div>
        <Table head={[ar ? "التاريخ" : "Date", t("site"), ar ? "منصوبة م³" : "Erected m³", ar ? "مفكوكة م³" : "Dismantled m³", ar ? "عزل م²" : "Insulation m²", ar ? "ساعات العمل" : "Man-hours", ar ? "التأخير" : "Delay", ar ? "صور" : "Photos"]}>
          {reports.map((r) => (
            <tr key={r.id} className={r.delayHours ? "bg-amber-50/60" : ""}>
              <Td className="whitespace-nowrap">{fmtDate(r.date, s.lang)}</Td>
              <Td>{r.site.code}</Td>
              <Td className="tabular">{r.erectedM3}</Td>
              <Td className="tabular">{r.dismantledM3}</Td>
              <Td className="tabular">{r.insulationM2}</Td>
              <Td className="tabular">{r.manHours}</Td>
              <Td>{r.delayHours ? <><Pill tone="warn">{r.delayHours} h</Pill><div className="mt-1 max-w-72 text-xs text-muted">{r.delayReason}</div></> : none(s.lang)}</Td>
              <Td>{r.photos.length ? <span className="inline-flex items-center gap-1 text-xs text-muted"><Camera className="h-3.5 w-3.5" />{r.photos.length}</span> : none(s.lang)}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
