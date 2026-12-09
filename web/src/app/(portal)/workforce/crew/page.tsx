import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { tr, none } from "@/lib/i18n";
import { evaluate, certEn, certAr } from "@/lib/eligibility";
import { removeFromCrew } from "@/app/actions/ops";
import { Card, PageHeader, Pill, Table, Td, fmtDate } from "@/components/ui";
import { AddCrew } from "./AddCrew";

const DAY = 86_400_000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const TONE = { GREEN: "good", AMBER: "warn", RED: "bad" } as const;

export default async function Crew({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  const sp = await searchParams;
  const s = await requireSession();
  const t = tr(s.lang);
  const ar = s.lang === "ar";
  const siteIds = await visibleSiteIds(s);
  const sites = await prisma.site.findMany({ where: { id: { in: siteIds } }, orderBy: { code: "asc" } });
  const site = sites.find((x) => x.id === sp.site) ?? sites[0];
  const tomorrow = startOfDay(new Date(Date.now() + DAY));
  const today = startOfDay(new Date());
  const crewTomorrow = await prisma.crewAssignment.findMany({ where: { siteId: site.id, date: tomorrow }, include: { worker: { include: { certifications: true } } } });
  const crewToday = await prisma.crewAssignment.findMany({ where: { siteId: site.id, date: today }, include: { worker: { include: { certifications: true } } } });
  const assigned = new Set(crewTomorrow.map((c) => c.workerId));
  const candidates = await prisma.worker.findMany({ where: { id: { notIn: [...assigned] } }, orderBy: { name: "asc" }, select: { id: true, name: true, nameAr: true, empNo: true, trade: true } });
  const canEdit = ["SUPERVISOR", "RGS_MANAGER", "ADMIN"].includes(s.user.role) && !isClient(s);
  const list = (rows: typeof crewToday, editable: boolean) => (
    <Table head={[ar ? "العامل" : "Worker", ar ? "المهنة" : "Trade", ar ? "الأهلية" : "Eligibility", ar ? "الأسباب" : "Reasons", ""]}>
      {rows.map((c) => {
        const e = evaluate(c.worker, site, c.date);
        return (
          <tr key={c.id} className={e.status === "RED" ? "bg-red-50" : ""}>
            <Td><span className="font-medium">{ar ? c.worker.nameAr : c.worker.name}</span><div className="font-mono text-[11px] text-muted">{c.worker.empNo}</div></Td>
            <Td className="text-xs">{c.worker.trade.replaceAll("_", " ").toLowerCase()}</Td>
            <Td><Pill tone={TONE[e.status]}>{e.status === "GREEN" ? (ar ? "مؤهل" : "Eligible") : e.status === "AMBER" ? (ar ? "تحذير" : "Warning") : (ar ? "غير مؤهل" : "Ineligible")}</Pill></Td>
            <Td className="text-xs text-muted">{e.reasons.map((r) => (ar ? r.ar : r.en)).join(", ") || none(s.lang)}</Td>
            <Td>{editable && <form action={removeFromCrew.bind(null, c.id)}><button className="text-xs text-tred">{ar ? "إزالة" : "Remove"}</button></form>}</Td>
          </tr>
        );
      })}
    </Table>
  );
  return (
    <>
      <PageHeader title={t("crew")} sub={ar ? "قواعد الأهلية تمنع إسناد عامل بشهادة أو فحص طبي غير ساري، مع ذكر السبب وتسجيله." : "Eligibility rules block any worker with an invalid certificate or medical, show the reason and log it."} />
      <div className="mb-4 flex flex-wrap gap-2 text-xs">
        {sites.map((x) => <Link key={x.id} href={`/workforce/crew?site=${x.id}`} className={`rounded-full px-2.5 py-1 ${x.id === site.id ? "bg-brand text-white" : "bg-white border border-line"}`}>{x.code}{x.offshore ? (ar ? " (بحري)" : " (offshore)") : ""}</Link>)}
      </div>
      <Card className="mb-4" title={`${ar ? site.nameAr : site.name}: ${ar ? "الشهادات المطلوبة" : "required certificates"}`}>
        <div className="flex flex-wrap gap-2">{site.requiredCerts.map((c) => <Pill key={c} tone="info">{ar ? certAr(c) : certEn(c)}</Pill>)}<Pill tone="info">{ar ? "لياقة طبية سارية" : "Valid fit-for-work medical"}</Pill></div>
      </Card>
      {canEdit && (
        <Card className="mb-4" title={`${ar ? "طاقم الغد" : "Tomorrow's crew"}: ${fmtDate(tomorrow, s.lang)}`}>
          <AddCrew siteId={site.id} lang={s.lang} defaultWorker={site.id === "saf" ? "W-0007" : undefined} candidates={candidates.map((c) => ({ id: c.id, label: `${ar ? c.nameAr : c.name}, ${c.empNo}, ${c.trade.replaceAll("_", " ").toLowerCase()}` }))} />
          <div className="mt-4">{crewTomorrow.length ? list(crewTomorrow, true) : <p className="text-sm text-muted">{ar ? "لم يُسند أحد بعد." : "No one assigned yet."}</p>}</div>
        </Card>
      )}
      <Card title={`${ar ? "طاقم اليوم" : "Today's crew"}: ${fmtDate(today, s.lang)} (${crewToday.length})`}>{list(crewToday, false)}</Card>
    </>
  );
}
