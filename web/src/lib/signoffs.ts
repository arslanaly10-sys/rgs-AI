// Everything waiting for a client signature, in one list: change orders, progress claims, ITP witness and hold
// points, handovers, documents for review, permits to countersign and site-instruction acknowledgements.
import type { PrismaClient } from "@prisma/client";

export type SignOff = { id: string; kind: string; en: string; ar: string; ref: string; title: string; siteId: string; since: Date; href: string; amountSar?: number; urgent?: boolean };

export async function pendingSignOffs(prisma: PrismaClient, siteIds: string[], commercial: boolean): Promise<SignOff[]> {
  const out: SignOff[] = [];
  if (commercial) {
    const vos = await prisma.variation.findMany({ where: { siteId: { in: siteIds }, status: "RGS_APPROVED" } });
    for (const v of vos) out.push({ id: v.id, kind: "VO", en: "Change order", ar: "أمر تغيير", ref: v.number, title: v.title, siteId: v.siteId, since: v.createdAt, href: `/progress#vo-${v.id}`, amountSar: v.amountSar });
    const vals = await prisma.valuation.findMany({ where: { status: "SUBMITTED", contract: { sites: { some: { id: { in: siteIds } } } } }, include: { contract: { include: { sites: { select: { id: true }, take: 1 } } } } });
    for (const v of vals) out.push({ id: v.id, kind: "CLAIM", en: "Progress claim", ar: "مستخلص", ref: v.number, title: `${v.contract.code} · ${v.periodStart.toISOString().slice(0, 7)}`, siteId: v.contract.sites[0]?.id ?? "", since: v.submittedAt ?? v.createdAt, href: `/commercial/valuations/${v.id}`, amountSar: v.netSar, urgent: true });
  }
  const tests = await prisma.qaTest.findMany({ where: { clientWitness: true, witnessedBy: null, result: "PASS", package: { siteId: { in: siteIds } } }, include: { package: true } });
  for (const t of tests) out.push({ id: t.id, kind: "ITP", en: t.holdPoint ? "ITP hold point" : "ITP witness", ar: t.holdPoint ? "نقطة توقف" : "شهادة فحص", ref: t.package.number, title: t.name, siteId: t.package.siteId, since: t.at ?? new Date(), href: `/services/${t.packageId}`, urgent: t.holdPoint });
  const ho = await prisma.workPackage.findMany({ where: { siteId: { in: siteIds }, status: "COMPLETED" } });
  for (const p of ho) out.push({ id: p.id, kind: "HANDOVER", en: "Handover acceptance", ar: "قبول التسليم", ref: p.number, title: p.title, siteId: p.siteId, since: p.dueDate, href: `/handover?pkg=${p.id}` });
  const docs = await prisma.docRecord.findMany({ where: { siteId: { in: siteIds }, status: "IFR" } });
  for (const d of docs) out.push({ id: d.id, kind: "DOC", en: "Document review", ar: "مراجعة مستند", ref: `${d.number} rev ${d.rev}`, title: d.title, siteId: d.siteId, since: d.issuedAt, href: `/docreview#${d.id}`, urgent: !!d.dueAt && d.dueAt < new Date() });
  const si = await prisma.instruction.findMany({ where: { siteId: { in: siteIds }, status: "ISSUED" } });
  for (const i of si) out.push({ id: i.id, kind: "SI", en: "Instruction awaiting RGS", ar: "تعليمات بانتظار RGS", ref: i.number, title: i.title, siteId: i.siteId, since: i.issuedAt, href: `/instructions#${i.id}` });
  return out.sort((a, b) => a.since.getTime() - b.since.getTime());
}
