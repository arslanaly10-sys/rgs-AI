import type { PrismaClient } from "@prisma/client";

const startOfDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };

/** Worker ids currently inside each zone: last GRANTED event today per worker is IN. */
export async function insideNow(prisma: PrismaClient, zoneIds: string[]) {
  const ev = await prisma.accessEvent.findMany({ where: { zoneId: { in: zoneIds }, result: "GRANTED", at: { gte: startOfDay() }, workerId: { not: null } }, orderBy: { at: "asc" } });
  const last = new Map<string, { zoneId: string; dir: string; at: Date }>();
  for (const e of ev) last.set(`${e.zoneId}|${e.workerId}`, { zoneId: e.zoneId, dir: e.direction, at: e.at });
  const out = new Map<string, { workerId: string; since: Date }[]>(zoneIds.map((z) => [z, []]));
  for (const [k, v] of last) if (v.dir === "IN") out.get(v.zoneId)!.push({ workerId: k.split("|")[1], since: v.at });
  return out;
}

export async function activeMuster(prisma: PrismaClient, siteId: string) {
  return prisma.muster.findFirst({ where: { siteId, endedAt: null }, orderBy: { startedAt: "desc" } });
}
