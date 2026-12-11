// One health model for every project, used by the client home, command centre, control-room screen and map.
// Each dimension is RED / AMBER / GREEN from fixed thresholds, so RGS and the client always see the same verdict.
import type { PrismaClient } from "@prisma/client";
import { insideNow } from "./access-db";

const DAY = 86_400_000;
export type Rag = "RED" | "AMBER" | "GREEN";
export type Dim = { rag: Rag; value: string; why: string; valueAr: string; whyAr: string };
/** The cell text in the reader's language. */
export const dimText = (d: Dim, lang: string) => (lang === "ar" ? { value: d.valueAr, why: d.whyAr } : { value: d.value, why: d.why });
export type SiteHealth = {
  id: string; code: string; name: string; nameAr: string; client: string; clientAr: string; area: string; offshore: boolean; phase: string; lat: number | null; lng: number | null; photo: string | null;
  progressPct: number; overall: Rag;
  safety: Dim; quality: Dim; schedule: Dim; access: Dim; scaffolds: Dim; commercial: Dim | null;
  counts: { tags: number; redTags: number; inspDue: number; openNcr: number; qaHolds: number; depsLate: number; inside: number; deniedToday: number; incidents30: number; openCapa: number; pendingClaims: number; overdueInvoicesSar: number; crewToday: number; permitsLive: number };
};

/** "1 report" / "3 reports" in place of "report(s)". */
const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const worst = (...r: Rag[]): Rag => (r.includes("RED") ? "RED" : r.includes("AMBER") ? "AMBER" : "GREEN");

export async function siteHealth(prisma: PrismaClient, siteIds: string[], opts: { commercial: boolean } = { commercial: true }): Promise<SiteHealth[]> {
  const now = new Date();
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const sites = await prisma.site.findMany({ where: { id: { in: siteIds } }, include: { contract: { include: { client: true } }, zones: true }, orderBy: { code: "asc" } });
  const out: SiteHealth[] = [];
  for (const s of sites) {
    const [scaff, ncr, holds, deps, inc, capa, pkgs, vals, crew, permits, denied, ms] = await Promise.all([
      prisma.scaffold.findMany({ where: { siteId: s.id, status: { notIn: ["DISMANTLED"] } }, select: { tagColor: true, tagExpiresAt: true, inspectionDue: true, status: true } }),
      prisma.ncr.findMany({ where: { siteId: s.id, status: { not: "CLOSED" } }, select: { severity: true, dueAt: true } }),
      prisma.workPackage.count({ where: { siteId: s.id, status: "QA_HOLD" } }),
      prisma.commitment.findMany({ where: { siteId: s.id, status: { in: ["OPEN", "AT_RISK", "MISSED"] } }, select: { status: true, dueAt: true, kind: true } }),
      prisma.incident.findMany({ where: { siteId: s.id, at: { gte: new Date(now.getTime() - 30 * DAY) } }, select: { kind: true, severity: true } }),
      prisma.capa.count({ where: { incident: { siteId: s.id }, status: { not: "CLOSED" }, dueAt: { lt: now } } }),
      prisma.workPackage.findMany({ where: { siteId: s.id }, select: { plannedQty: true, doneQty: true } }),
      opts.commercial ? prisma.valuation.findMany({ where: { contractId: s.contractId }, select: { status: true, netSar: true, invoicedAt: true } }) : Promise.resolve([]),
      prisma.crewAssignment.count({ where: { siteId: s.id, date: today } }),
      prisma.permit.findMany({ where: { siteId: s.id, status: { in: ["ISSUED", "SUSPENDED"] }, validFrom: { lte: now }, validTo: { gte: now } }, select: { status: true } }),
      prisma.accessEvent.count({ where: { zone: { siteId: s.id }, result: "DENIED", at: { gte: today } } }),
      prisma.taMilestone.findMany({ where: { siteId: s.id, actualAt: null, critical: true }, select: { plannedAt: true, forecastAt: true } }),
    ]);
    const inside = s.zones.length ? [...(await insideNow(prisma, s.zones.map((z) => z.id))).values()].reduce((a, l) => a + l.length, 0) : 0;
    const redTags = scaff.filter((x) => x.tagColor === "RED" || (x.status === "ACTIVE" && x.tagExpiresAt && x.tagExpiresAt < now)).length;
    const inspDue = scaff.filter((x) => x.inspectionDue).length;
    const recordable = inc.filter((i) => ["LTI", "MEDICAL_TREATMENT", "RESTRICTED_WORK", "FIRST_AID"].includes(i.kind)).length;
    const lti = inc.some((i) => i.kind === "LTI");
    const majorNcr = ncr.filter((n) => n.severity !== "MINOR").length;
    const lateNcr = ncr.filter((n) => n.dueAt < now).length;
    const depsLate = deps.filter((d) => d.status === "MISSED" || d.dueAt < now).length;
    const atRisk = deps.filter((d) => d.status === "AT_RISK").length;
    const slipDays = Math.max(0, ...ms.map((m) => (m.forecastAt.getTime() - m.plannedAt.getTime()) / DAY));
    const planned = pkgs.reduce((a, p) => a + p.plannedQty, 0);
    const progressPct = planned ? Math.round((pkgs.reduce((a, p) => a + Math.min(p.doneQty, p.plannedQty), 0) / planned) * 100) : 0;
    const pendingClaims = vals.filter((v) => v.status === "SUBMITTED" || v.status === "CERTIFIED").length;
    const overdue = vals.filter((v) => v.status === "INVOICED" && v.invoicedAt && now.getTime() - v.invoicedAt.getTime() > s.contract.paymentTermsDays * DAY).reduce((a, v) => a + v.netSar, 0);
    const suspended = permits.filter((p) => p.status === "SUSPENDED").length;

    const safety: Dim = { rag: lti || capa > 2 ? "RED" : recordable || capa ? "AMBER" : "GREEN", value: `${inc.length} ${inc.length === 1 ? "report" : "reports"}`, why: `${n(inc.length, "report")} in 30 days, ${capa} overdue CAPA${lti ? ", LTI" : ""}`, valueAr: `${inc.length} بلاغ`, whyAr: `${inc.length} بلاغ خلال 30 يوماً، ${capa} إجراء تصحيحي متأخر${lti ? "، إصابة مضيعة للوقت" : ""}` };
    const quality: Dim = { rag: majorNcr && lateNcr ? "RED" : majorNcr || holds || lateNcr ? "AMBER" : "GREEN", value: `${ncr.length} NCR`, why: `${ncr.length} open NCR (${majorNcr} major), ${n(holds, "QA hold")}`, valueAr: `${ncr.length} عدم مطابقة`, whyAr: `${ncr.length} عدم مطابقة مفتوح (${majorNcr} جسيم)، ${holds} إيقاف جودة` };
    const schedule: Dim = { rag: depsLate > 1 || slipDays > 2 ? "RED" : depsLate || atRisk || slipDays > 0 ? "AMBER" : "GREEN", value: `${progressPct}%`, why: `${n(depsLate, "late dependency", "late dependencies")}, ${atRisk} at risk${slipDays ? `, critical path +${Math.round(slipDays)} d` : ""}`, valueAr: `${progressPct}%`, whyAr: `${depsLate} اعتمادية متأخرة، ${atRisk} معرضة للخطر${slipDays ? `، المسار الحرج +${Math.round(slipDays)} يوم` : ""}` };
    const access: Dim = { rag: suspended && !permits.some((p) => p.status === "ISSUED") ? "RED" : denied > 3 || suspended ? "AMBER" : "GREEN", value: `${inside} in`, why: `${inside} inside, ${denied} denied today, ${permits.length - suspended} of ${permits.length} permits live`, valueAr: `${inside} بالداخل`, whyAr: `${inside} بالداخل، ${denied} رُفض اليوم، ${permits.length - suspended} من ${permits.length} تصاريح سارية` };
    const scaffolds: Dim = { rag: redTags ? "RED" : inspDue ? "AMBER" : "GREEN", value: `${redTags} of ${scaff.length} red`, why: `${redTags} red or expired, ${n(inspDue, "inspection")} due`, valueAr: `${redTags} من ${scaff.length} حمراء`, whyAr: `${redTags} حمراء أو منتهية، ${inspDue} فحص مستحق` };
    const commercial: Dim | null = opts.commercial ? { rag: overdue > 0 ? "AMBER" : "GREEN", value: `${n(pendingClaims, "claim")}`, why: `${n(pendingClaims, "claim")} in approval, SAR ${Math.round(overdue).toLocaleString("en-US")} overdue`, valueAr: `${pendingClaims} مطالبة`, whyAr: `${pendingClaims} مطالبة قيد الاعتماد، ${Math.round(overdue).toLocaleString("en-US")} ريال متأخرة` } : null;
    out.push({
      id: s.id, code: s.code, name: s.name, nameAr: s.nameAr, client: s.contract.client.name, clientAr: s.contract.client.nameAr || s.contract.client.name, area: s.area, offshore: s.offshore, phase: s.phase, lat: s.lat, lng: s.lng, photo: s.photo,
      progressPct, overall: worst(safety.rag, quality.rag, schedule.rag, access.rag, scaffolds.rag),
      safety, quality, schedule, access, scaffolds, commercial,
      counts: { tags: scaff.length, redTags, inspDue, openNcr: ncr.length, qaHolds: holds, depsLate, inside, deniedToday: denied, incidents30: inc.length, openCapa: capa, pendingClaims, overdueInvoicesSar: overdue, crewToday: crew, permitsLive: permits.length - suspended },
    });
  }
  return out;
}

export const RAG_STYLE: Record<Rag, { bg: string; text: string; dot: string; en: string; ar: string }> = {
  RED: { bg: "bg-tred/12", text: "text-tred-ink", dot: "var(--status-critical)", en: "Action needed", ar: "يتطلب إجراء" },
  AMBER: { bg: "bg-tyellow/20", text: "text-ink", dot: "var(--tag-yellow)", en: "Watch", ar: "مراقبة" },
  GREEN: { bg: "bg-tgreen/12", text: "text-tgreen-strong", dot: "var(--tag-green)", en: "On track", ar: "على المسار" },
};
