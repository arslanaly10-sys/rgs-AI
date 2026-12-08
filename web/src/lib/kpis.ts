import { prisma } from "./db";

const DAY = 86_400_000;

export async function kpis(siteIds: string[]) {
  const now = new Date();
  const inUse = await prisma.scaffold.findMany({ where: { siteId: { in: siteIds }, inUse: true } });
  const valid = inUse.filter((s) => s.tagExpiresAt && s.tagExpiresAt > now && !s.inspectionDue).length;
  const inspections7 = await prisma.inspection.count({ where: { scaffold: { siteId: { in: siteIds } }, signedAt: { gte: new Date(Date.now() - 7 * DAY) } } });
  const ineligible = await prisma.alert.count({ where: { kind: "AUTO_WORKER_INELIGIBLE", siteId: { in: siteIds }, resolved: false } });
  const vos = await prisma.variation.findMany({ where: { siteId: { in: siteIds } } });
  const full = vos.filter((v) => Object.keys((v.evidence as object) ?? {}).length >= 2).length;
  const locIds = (await prisma.location.findMany({ where: { OR: [{ siteId: { in: siteIds } }, { kind: "YARD" }] } })).map((l) => l.id);
  const stock = await prisma.stock.findMany({ where: { locationId: { in: locIds }, countedQty: { not: null } }, include: { item: true } });
  const loss = stock.reduce((a, s) => a + Math.max(0, s.expectedQty - (s.countedQty ?? s.expectedQty)) * s.item.unitCostSar, 0);
  return {
    validPct: inUse.length ? Math.round((valid / inUse.length) * 100) : 100,
    validCount: valid,
    inUseCount: inUse.length,
    inspections7,
    ineligible,
    voPct: vos.length ? Math.round((full / vos.length) * 100) : 100,
    loss,
  };
}
