import Link from "next/link";
import { Users } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { tr, none } from "@/lib/i18n";
import { evaluate, certEn, certAr } from "@/lib/eligibility";
import { maskId, canSeePII } from "@/lib/mask";
import { Btn, Card, Kpi, PageHeader, Pill, Table, Td, fmtDate } from "@/components/ui";

const DAY = 86_400_000;
const TONE = { GREEN: "good", AMBER: "warn", RED: "bad" } as const;

export default async function Workforce({ searchParams }: { searchParams: Promise<{ q?: string; site?: string; filter?: string }> }) {
  const sp = await searchParams;
  const s = await requireSession();
  const t = tr(s.lang);
  const ar = s.lang === "ar";
  const siteIds = await visibleSiteIds(s);
  const sites = await prisma.site.findMany({ where: { id: { in: siteIds } }, orderBy: { code: "asc" } });
  const since = new Date(Date.now() - DAY);
  const crew = await prisma.crewAssignment.findMany({ where: { date: { gte: since }, siteId: { in: siteIds } } });
  const siteOf: Record<string, string> = {};
  for (const c of crew) siteOf[c.workerId] = c.siteId;

  // clients see only workers deployed on their sites
  const workers = await prisma.worker.findMany({
    where: {
      ...(isClient(s) ? { id: { in: Object.keys(siteOf) } } : {}),
      ...(sp.site ? { id: { in: crew.filter((c) => c.siteId === sp.site).map((c) => c.workerId) } } : {}),
      ...(sp.q ? { OR: [{ name: { contains: sp.q, mode: "insensitive" } }, { empNo: { contains: sp.q, mode: "insensitive" } }, { nameAr: { contains: sp.q } }] } : {}),
    },
    include: { certifications: true },
    orderBy: { empNo: "asc" },
  });
  const siteById = Object.fromEntries(sites.map((x) => [x.id, x]));
  const rows = workers.map((w) => {
    const st = siteOf[w.id] ? siteById[siteOf[w.id]] : null;
    const e = st ? evaluate(w, st) : null;
    const next = w.certifications.filter((c) => c.expiresAt > new Date()).sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime())[0];
    const expired = w.certifications.filter((c) => c.expiresAt < new Date()).length;
    return { w, st, e, next, expired };
  });
  const shown = sp.filter === "issues" ? rows.filter((r) => r.e?.status !== "GREEN" || r.expired) : rows;

  const all = await prisma.worker.findMany({ select: { saudi: true } });
  const saudiPct = Math.round((all.filter((x) => x.saudi).length / all.length) * 100);
  const expiring = await prisma.certification.count({ where: { expiresAt: { gt: new Date(), lt: new Date(Date.now() + 14 * DAY) } } });
  const ineligible = rows.filter((r) => r.e?.status === "RED").length;

  return (
    <>
      <PageHeader
        title={t("workforce")}
        sub={isClient(s) ? (ar ? "العمال المنتشرون في مواقعك وحالة أهليتهم فقط. البيانات الشخصية مخفية." : "Workers deployed on your sites and their eligibility only. Personal data is hidden.") : (ar ? "الملفات والشهادات واللياقة الطبية والأهلية حسب الموقع" : "Profiles, certificates, medical fitness and site eligibility")}
        actions={!isClient(s) && ["SUPERVISOR", "RGS_MANAGER", "ADMIN"].includes(s.user.role) ? <Btn href="/workforce/crew"><Users className="h-4 w-4" />{t("crew")}</Btn> : undefined}
      />
      {!isClient(s) && (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label={ar ? "إجمالي العمال" : "Workers"} value={String(all.length)} />
          <Kpi label={ar ? "نسبة السعودة (نطاقات)" : "Saudization (Nitaqat)"} value={`${saudiPct}%`} sub={ar ? "سعوديون من إجمالي القوى العاملة" : "Saudi nationals of total workforce"} />
          <Kpi label={t("expiringCerts")} value={String(expiring)} tone={expiring ? "warn" : "good"} />
          <Kpi label={t("ineligible")} value={String(ineligible)} tone={ineligible ? "bad" : "good"} href="/workforce?filter=issues" />
        </div>
      )}
      {!canSeePII(s) && !isClient(s) && <div className="mb-3 rounded-lg bg-purple-50 px-4 py-2 text-xs text-purple-900">{ar ? "أرقام الهويات مخفية في المستوى التجاري. تظهر كاملة للموارد البشرية في المستوى المقيّد فقط." : "ID numbers are masked in the commercial tier. They show in full only to HR inside the restricted tier."}</div>}
      <Card>
        <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
          <Link href="/workforce" className={`rounded-full px-2.5 py-1 ${!sp.site && !sp.filter ? "bg-brand text-white" : "bg-surface"}`}>{t("all")}</Link>
          {sites.map((x) => <Link key={x.id} href={`/workforce?site=${x.id}`} className={`rounded-full px-2.5 py-1 ${sp.site === x.id ? "bg-brand text-white" : "bg-surface"}`}>{x.code}</Link>)}
          <Link href="/workforce?filter=issues" className={`rounded-full px-2.5 py-1 ${sp.filter ? "bg-tred text-white" : "bg-red-50 text-red-700"}`}>{ar ? "مشكلات فقط" : "Issues only"}</Link>
          <form className="ms-auto"><input name="q" defaultValue={sp.q} placeholder={t("search")} className="rounded-md border border-line px-2 py-1" /></form>
        </div>
        <Table head={isClient(s)
          ? [ar ? "العامل" : "Worker", ar ? "المهنة" : "Trade", t("site"), ar ? "الأهلية" : "Eligibility"]
          : [ar ? "العامل" : "Worker", ar ? "المهنة" : "Trade", ar ? "الجنسية" : "Nationality", ar ? "الإقامة" : "Iqama", ar ? "الموقع الحالي" : "Current site", ar ? "الأهلية" : "Eligibility", ar ? "أقرب انتهاء" : "Next expiry"]}>
          {shown.slice(0, 200).map(({ w, st, e, next, expired }) => (
            <tr key={w.id}>
              <Td>{isClient(s) ? <span className="font-medium">{ar ? w.nameAr : w.name}</span> : <Link href={`/workforce/${w.id}`} className="font-medium text-brand">{ar ? w.nameAr : w.name}</Link>}<div className="font-mono text-[11px] text-muted">{w.empNo}</div></Td>
              <Td>{w.trade.replaceAll("_", " ").toLowerCase()}</Td>
              {!isClient(s) && <Td>{w.nationality}{w.saudi && <> <Pill tone="good">{ar ? "سعودي" : "Saudi"}</Pill></>}</Td>}
              {!isClient(s) && <Td className="font-mono text-xs">{maskId(w.iqamaNo, s)}</Td>}
              <Td>{st?.code ?? none(s.lang)}</Td>
              <Td>{e ? <Pill tone={TONE[e.status]}>{e.status === "GREEN" ? (ar ? "مؤهل" : "Eligible") : e.status === "AMBER" ? (ar ? "تحذير" : "Warning") : (ar ? "غير مؤهل" : "Ineligible")}</Pill> : none(s.lang)}{!isClient(s) && e && e.reasons[0] && <div className="text-[11px] text-muted">{ar ? e.reasons[0].ar : e.reasons[0].en}</div>}</Td>
              {!isClient(s) && <Td className="text-xs">{next ? `${ar ? certAr(next.type) : certEn(next.type)}, ${fmtDate(next.expiresAt, s.lang)}` : none(s.lang)}{expired > 0 && <div className="text-[11px] text-tred">{expired} {ar ? "منتهية" : "expired"}</div>}</Td>}
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
