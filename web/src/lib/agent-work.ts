// Agent actions per day for the home-page column chart: done by the agent vs handed to a person.
import type { PrismaClient } from "@prisma/client";

const DAY = 86_400_000;

export async function agentWork(prisma: PrismaClient, siteIds: string[], opts: { clientVisibleOnly: boolean; days?: number; lang: string }) {
  const days = opts.days ?? 14;
  const rows = await prisma.agentAction.findMany({
    where: { siteId: { in: siteIds }, at: { gte: new Date(Date.now() - days * DAY) }, ...(opts.clientVisibleOnly ? { clientVisible: true } : {}) },
    select: { at: true, status: true },
  });
  const keys = Array.from({ length: days }, (_, i) => new Date(Date.now() - (days - 1 - i) * DAY).toISOString().slice(0, 10));
  const count = (pred: (st: string) => boolean) => keys.map((k) => rows.filter((a) => a.at.toISOString().slice(0, 10) === k && pred(a.status)).length);
  return {
    labels: keys.map((k) => new Date(`${k}T12:00:00Z`).toLocaleDateString(opts.lang === "ar" ? "ar-SA-u-nu-latn" : "en-GB", { day: "2-digit", month: "short" })),
    handled: count((st) => st !== "ESCALATED"),
    escalated: count((st) => st === "ESCALATED"),
    total: rows.length,
  };
}
