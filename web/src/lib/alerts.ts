import type { PrismaClient, Prisma } from "@prisma/client";
import { designProblem } from "./design";

const DAY = 86_400_000;
const FIELD = ["ADMIN", "RGS_MANAGER", "INSPECTOR", "SUPERVISOR"];
const CLIENT = ["CLIENT_ADMIN", "CLIENT_REP", "CLIENT_INSPECTOR"];

/** Regenerates rule-based alerts (kind AUTO_*). Rules are deterministic, never AI. */
export async function recomputeAlerts(prisma: PrismaClient) {
  await prisma.alert.deleteMany({ where: { kind: { startsWith: "AUTO_" } } });
  const now = Date.now();
  const out: Prisma.AlertCreateManyInput[] = [];

  const scaffolds = await prisma.scaffold.findMany({ include: { site: true, designs: true } });
  const register = scaffolds.some((s) => s.designs.length > 0); // only once the design register is in use
  for (const s of scaffolds) {
    const exp = s.tagExpiresAt?.getTime();
    if (s.inUse && exp && exp < now) {
      out.push({ severity: "CRITICAL", kind: "AUTO_TAG_EXPIRED", title: `Expired tag still in use: ${s.tagNo}`, titleAr: `بطاقة منتهية وما زالت قيد الاستخدام: ${s.tagNo}`, body: `Tag expired ${Math.ceil((now - exp) / DAY)} ${Math.ceil((now - exp) / DAY) === 1 ? "day" : "days"} ago at ${s.location}. Stop work and re-inspect.`, siteId: s.siteId, scaffoldId: s.id, audience: [...FIELD, ...CLIENT] });
    } else if (s.inUse && exp && exp - now < 2 * DAY) {
      out.push({ severity: "WARNING", kind: "AUTO_TAG_EXPIRING", title: `Tag expiring within 2 days: ${s.tagNo}`, titleAr: `بطاقة تنتهي خلال يومين: ${s.tagNo}`, body: `Two-week tag limit reached on ${new Date(exp).toLocaleDateString("en-GB")}. Schedule re-inspection.`, siteId: s.siteId, scaffoldId: s.id, audience: [...FIELD, ...CLIENT] });
    }
    if (s.inspectionDue) {
      out.push({ severity: "WARNING", kind: "AUTO_INSPECTION_DUE", title: `Inspection overdue: ${s.tagNo}`, titleAr: `فحص متأخر: ${s.tagNo}`, body: s.inspectionReason ?? "Re-inspection required.", siteId: s.siteId, scaffoldId: s.id, audience: [...FIELD, ...CLIENT] });
    }
    if (register && ["ACTIVE", "INSPECTION_PENDING", "MODIFICATION", "DISMANTLE_REQUESTED"].includes(s.status)) {
      const p = designProblem(s, s.designs, s.site.offshore);
      if (p && p.code !== "WAITING") out.push({ severity: "CRITICAL", kind: "AUTO_DESIGN_EXCEEDED", title: `Standing outside its design: ${s.tagNo}`, titleAr: `سقالة قائمة خارج تصميمها: ${s.tagNo}`, body: `${p.en}. Get a revised design approved or bring the scaffold back within the drawing.`, siteId: s.siteId, scaffoldId: s.id, audience: [...FIELD, ...CLIENT] });
    }
    if (s.status === "ERECTING" && !s.designApproved) {
      out.push({ severity: "CRITICAL", kind: "AUTO_DESIGN_NOT_APPROVED", title: `Erection started before design approval: ${s.tagNo}`, titleAr: `بدء التركيب قبل اعتماد التصميم: ${s.tagNo}`, body: `Drawing ${s.drawingRef ?? "(no reference)"} is not approved. Halt erection until approval.`, siteId: s.siteId, scaffoldId: s.id, audience: [...FIELD, ...CLIENT] });
    }
  }

  // workers on today's crews with expired certificates or medical
  const since = new Date(now - DAY);
  const crew = await prisma.crewAssignment.findMany({ where: { date: { gte: since } }, include: { worker: { include: { certifications: true } }, site: true } });
  const seen = new Set<string>();
  for (const c of crew) {
    const key = `${c.workerId}-${c.siteId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const w = c.worker;
    const missing = c.site.requiredCerts.filter((t) => !w.certifications.some((x) => x.type === t && x.expiresAt.getTime() > now));
    const medBad = w.medicalStatus !== "FIT" || w.medicalExpiry.getTime() < now;
    if (missing.length || medBad) {
      const why = [...missing.map((m) => `${m} expired/missing`), ...(medBad ? ["medical fitness not valid"] : [])].join(", ");
      out.push({ severity: "WARNING", kind: "AUTO_WORKER_INELIGIBLE", title: `Ineligible worker on roster: ${w.name} (${c.site.code})`, titleAr: `عامل غير مؤهل في الجدول: ${w.nameAr} (${c.site.code})`, body: why, siteId: c.siteId, workerId: w.id, audience: ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "HR"] });
    }
  }
  const soon = await prisma.certification.count({ where: { expiresAt: { gt: new Date(now), lt: new Date(now + 14 * DAY) } } });
  if (soon) out.push({ severity: "INFO", kind: "AUTO_CERTS_EXPIRING", title: `${soon} certificates expire in the next 14 days`, titleAr: `${soon} شهادة تنتهي خلال 14 يومًا`, body: "Review renewals in Workforce › Certifications.", audience: ["ADMIN", "HR", "RGS_MANAGER"] });

  // materials
  const stock = await prisma.stock.findMany({ where: { countedQty: { not: null } }, include: { item: true, location: true } });
  const lossByLoc: Record<string, { name: string; sar: number; siteId: string | null }> = {};
  for (const s of stock) {
    const lost = s.expectedQty - (s.countedQty ?? s.expectedQty);
    if (lost <= 0) continue;
    const l = (lossByLoc[s.locationId] ??= { name: s.location.name, sar: 0, siteId: s.location.siteId });
    l.sar += lost * s.item.unitCostSar;
  }
  for (const l of Object.values(lossByLoc)) {
    if (l.sar > 20_000) out.push({ severity: "WARNING", kind: "AUTO_MATERIAL_LOSS", title: `Material loss at ${l.name}: SAR ${Math.round(l.sar).toLocaleString("en-US")}`, titleAr: `فقد مواد في ${l.name}: ${Math.round(l.sar).toLocaleString("en-US")} ريال`, body: "Counted quantities below expected. Reconcile and investigate.", siteId: l.siteId, audience: ["ADMIN", "RGS_MANAGER", "STOREKEEPER"] });
  }
  const conflicts = await prisma.erpSync.count({ where: { status: "CONFLICT" } });
  if (conflicts) out.push({ severity: "WARNING", kind: "AUTO_ERP_CONFLICT", title: `${conflicts} Oracle ERP sync ${conflicts === 1 ? "conflict" : "conflicts"}`, titleAr: `${conflicts} تعارض في مزامنة أوراكل`, body: "Review in Materials › ERP sync.", audience: ["ADMIN", "STOREKEEPER", "RGS_MANAGER"] });

  const rogue = await prisma.device.count({ where: { registered: false } });
  if (rogue) out.push({ severity: "CRITICAL", kind: "AUTO_DEVICE_BLOCKED", title: `${rogue} unregistered device blocked`, titleAr: `تم حظر ${rogue} جهاز غير مسجل`, body: "Connection refused at network and application layers.", audience: ["ADMIN"] });

  if (out.length) await prisma.alert.createMany({ data: out });
}
