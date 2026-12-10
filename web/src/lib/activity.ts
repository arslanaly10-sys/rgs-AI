// "What changed": one time-ordered feed per site, built from the records themselves (not free text),
// so a client sees exactly the events on its own projects and nothing else.
import type { PrismaClient } from "@prisma/client";

export type Act = { at: Date; siteId: string; kind: string; en: string; ar: string; title: string; who?: string; href: string; tone: "good" | "warn" | "bad" | "info" | "neutral" };
export const ACT_KINDS: Record<string, { en: string; ar: string }> = {
  INSPECTION: { en: "Inspection", ar: "فحص" }, SCAN: { en: "Tag scan", ar: "مسح بطاقة" }, NCR: { en: "Finding or NCR", ar: "ملاحظة" }, INSTRUCTION: { en: "Instruction", ar: "تعليمات" },
  DOC: { en: "Document", ar: "مستند" }, HSE: { en: "HSE", ar: "السلامة" }, ACCESS: { en: "Access", ar: "الدخول" }, COMMIT: { en: "Commitment", ar: "التزام" },
  PROGRESS: { en: "Progress", ar: "التقدم" }, PERMIT: { en: "Permit", ar: "تصريح" }, CLAIM: { en: "Claim", ar: "مستخلص" },
};

export async function activityFeed(prisma: PrismaClient, siteIds: string[], days = 7, commercial = true): Promise<Act[]> {
  const since = new Date(Date.now() - days * 86_400_000);
  const out: Act[] = [];
  const [insp, scans, ncrs, sis, docs, incs, denied, commits, prog, permits, vals] = await Promise.all([
    prisma.inspection.findMany({ where: { signedAt: { gte: since }, scaffold: { siteId: { in: siteIds } } }, include: { scaffold: true }, orderBy: { signedAt: "desc" }, take: 60 }),
    prisma.tagScan.findMany({ where: { at: { gte: since }, OR: [{ tag: { siteId: { in: siteIds } } }, { tagId: null }], purpose: { in: ["INSPECTION", "PROGRESS", "HANDOVER"] } }, include: { tag: true }, orderBy: { at: "desc" }, take: 40 }),
    prisma.ncr.findMany({ where: { siteId: { in: siteIds }, OR: [{ raisedAt: { gte: since } }, { closedAt: { gte: since } }] } }),
    prisma.instruction.findMany({ where: { siteId: { in: siteIds }, issuedAt: { gte: since } } }),
    prisma.docRecord.findMany({ where: { siteId: { in: siteIds }, OR: [{ issuedAt: { gte: since } }, { reviewedAt: { gte: since } }] } }),
    prisma.incident.findMany({ where: { siteId: { in: siteIds }, at: { gte: since } } }),
    prisma.accessEvent.findMany({ where: { result: "DENIED", at: { gte: since }, zone: { siteId: { in: siteIds } } }, include: { zone: true, worker: true }, take: 20, orderBy: { at: "desc" } }),
    prisma.commitment.findMany({ where: { siteId: { in: siteIds }, OR: [{ doneAt: { gte: since } }, { status: { in: ["MISSED", "AT_RISK"] } }] } }),
    prisma.packageProgress.findMany({ where: { date: { gte: since }, package: { siteId: { in: siteIds } } }, include: { package: true }, take: 40, orderBy: { date: "desc" } }),
    prisma.permit.findMany({ where: { siteId: { in: siteIds }, createdAt: { gte: since } } }),
    commercial ? prisma.valuation.findMany({ where: { contract: { sites: { some: { id: { in: siteIds } } } }, OR: [{ submittedAt: { gte: since } }, { certifiedAt: { gte: since } }, { paidAt: { gte: since } }] }, include: { contract: { include: { sites: { take: 1 } } } } }) : Promise.resolve([]),
  ]);
  for (const i of insp) out.push({ at: i.signedAt, siteId: i.scaffold.siteId, kind: "INSPECTION", en: `Scaffold inspected: ${i.result} tag`, ar: `فحص سقالة: بطاقة ${i.result}`, title: `${i.scaffold.tagNo}, ${i.scaffold.location}`, href: `/scaffolds/${i.scaffoldId}`, tone: i.result === "GREEN" ? "good" : i.result === "RED" ? "bad" : "warn" });
  for (const x of scans) if (x.tag) out.push({ at: x.at, siteId: x.tag.siteId, kind: "SCAN", en: `${x.purpose.charAt(0)}${x.purpose.slice(1).toLowerCase()} scan (${x.method})`, ar: `مسح (${x.method})`, title: `${x.tag.tagNo}, ${x.tag.item}`, who: x.userName, href: `/tags/${x.tag.tagNo}`, tone: "info" });
  for (const n of ncrs) out.push({ at: n.closedAt ?? n.raisedAt, siteId: n.siteId, kind: "NCR", en: n.closedAt ? "NCR closed" : `NCR raised (${n.severity.toLowerCase()})`, ar: n.closedAt ? "إغلاق عدم مطابقة" : "تسجيل عدم مطابقة", title: `${n.number}, ${n.title}`, who: n.raisedName, href: `/findings#${n.number}`, tone: n.closedAt ? "good" : n.severity === "MINOR" ? "warn" : "bad" });
  for (const i of sis) out.push({ at: i.issuedAt, siteId: i.siteId, kind: "INSTRUCTION", en: "Site instruction issued", ar: "تعليمات موقع", title: `${i.number}, ${i.title}`, who: i.issuedBy, href: `/instructions#${i.id}`, tone: "info" });
  for (const d of docs) out.push({ at: d.reviewedAt ?? d.issuedAt, siteId: d.siteId, kind: "DOC", en: d.reviewedAt ? `Document reviewed: code ${d.code || "?"}` : `Document issued (${d.status})`, ar: d.reviewedAt ? "مراجعة مستند" : "إصدار مستند", title: `${d.number} rev ${d.rev}, ${d.title}`, who: d.reviewedAt ? d.reviewer : d.author, href: "/documents", tone: d.status === "REJECTED" ? "bad" : "neutral" });
  for (const i of incs) out.push({ at: i.at, siteId: i.siteId, kind: "HSE", en: `HSE report: ${i.kind.replaceAll("_", " ").toLowerCase()}`, ar: "بلاغ سلامة", title: `${i.number}, ${i.title}`, href: "/hse", tone: ["LTI", "MEDICAL_TREATMENT", "RESTRICTED_WORK"].includes(i.kind) ? "bad" : "warn" });
  for (const a of denied) out.push({ at: a.at, siteId: a.zone.siteId, kind: "ACCESS", en: "Entry refused at reader", ar: "رفض دخول", title: `${a.zone.code}, ${a.worker?.name ?? "unregistered card"}, ${a.reasons[0] ?? ""}`, href: "/access", tone: "bad" });
  for (const c of commits) out.push({ at: c.doneAt ?? c.createdAt, siteId: c.siteId, kind: "COMMIT", en: c.doneAt ? `${c.kind === "DEPENDENCY" ? "Dependency" : "Commitment"} met` : `${c.kind === "DEPENDENCY" ? "Dependency" : "Commitment"} ${c.status === "MISSED" ? "missed" : "at risk"}`, ar: c.doneAt ? `${c.kind === "DEPENDENCY" ? "اعتمادية" : "التزام"}: تم الوفاء` : `${c.kind === "DEPENDENCY" ? "اعتمادية" : "التزام"} ${c.status === "MISSED" ? "فائت" : "معرّض للخطر"}`, title: c.title, who: c.owner, href: c.kind === "DEPENDENCY" ? "/dependencies" : "/milestones", tone: c.doneAt ? "good" : c.status === "MISSED" ? "bad" : "warn" });
  for (const p of prog) out.push({ at: p.date, siteId: p.package.siteId, kind: "PROGRESS", en: `Progress +${p.qty} ${p.package.unit}`, ar: `تقدم +${p.qty} ${p.package.unit}`, title: `${p.package.number}, ${p.package.title}`, href: `/services/${p.packageId}`, tone: "good" });
  for (const p of permits) out.push({ at: p.createdAt, siteId: p.siteId, kind: "PERMIT", en: `Permit ${p.status.toLowerCase()}`, ar: "تصريح عمل", title: `${p.number}, ${p.description}`, href: "/permits", tone: p.status === "SUSPENDED" ? "warn" : "neutral" });
  for (const v of vals) out.push({ at: v.paidAt ?? v.certifiedAt ?? v.submittedAt ?? v.createdAt, siteId: v.contract.sites[0]?.id ?? "", kind: "CLAIM", en: `Progress claim ${v.status.toLowerCase()}`, ar: "مستخلص", title: `${v.number}`, href: `/commercial/valuations/${v.id}`, tone: v.status === "PAID" ? "good" : "info" });
  const now = Date.now();
  return out.filter((a) => a.at.getTime() <= now).sort((a, b) => b.at.getTime() - a.at.getTime());
}
