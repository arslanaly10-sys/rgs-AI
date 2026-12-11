// Works out today's value of every scorecard figure, company-wide, from the same functions the detail pages use.
import type { PrismaClient } from "@prisma/client";
import { kpis } from "./kpis";
import { hseStats } from "./hse";
import { cashForecast, contractPnl } from "./pnl";
import { RULES } from "./design";
import { METRICS, status, type Metric, type Status } from "./targets";

const DAY = 86_400_000;

export async function currentValues(prisma: PrismaClient): Promise<Record<string, number>> {
  const siteIds = (await prisma.site.findMany({ select: { id: true } })).map((s) => s.id);
  const since = new Date(Date.now() - 180 * DAY);
  const [k, h, pnl, cash, decided, workers, saudi, waiting] = await Promise.all([
    kpis(siteIds),
    hseStats(prisma, siteIds),
    contractPnl(prisma),
    cashForecast(prisma),
    prisma.estimate.groupBy({ by: ["status"], where: { status: { in: ["WON", "LOST"] }, decidedAt: { gte: since } }, _count: true }),
    prisma.worker.count(),
    prisma.worker.count({ where: { saudi: true } }),
    prisma.scaffoldDesign.count({ where: { status: "SUBMITTED", submittedAt: { lt: new Date(Date.now() - RULES.SLOW_DAYS * DAY) } } }),
  ]);
  const rev = pnl.reduce((a, c) => a + c.revenueAtCompletion, 0);
  const won = decided.find((d) => d.status === "WON")?._count ?? 0, lost = decided.find((d) => d.status === "LOST")?._count ?? 0;
  return {
    tags: k.validPct,
    trir: h.trir,
    capa: h.overdueCapa,
    margin: rev ? (pnl.reduce((a, c) => a + c.forecastMargin, 0) / rev) * 100 : 0,
    overdue: cash.items.filter((i) => i.status === "OVERDUE").reduce((a, i) => a + i.amountSar, 0),
    cashLow: cash.low.sar,
    loss: k.loss,
    winRate: won + lost ? (won / (won + lost)) * 100 : 0,
    saudi: workers ? (saudi / workers) * 100 : 0,
    designs: waiting,
  };
}

export type Row = Metric & { value: number; status: Status; setBy?: string; setByAr?: string; setAt?: Date; note: string; noteAr: string; custom: boolean };

/** Each figure with the owner's target (or the starting default when none is set yet) and its colour. */
export async function scorecard(prisma: PrismaClient): Promise<Row[]> {
  const [values, targets] = await Promise.all([currentValues(prisma), prisma.target.findMany()]);
  const users = await prisma.user.findMany({ where: { id: { in: targets.map((t) => t.setById) } }, select: { id: true, name: true, nameAr: true } });
  return METRICS.map((m) => {
    const t = targets.find((x) => x.key === m.key);
    const target = t?.value ?? m.target, amberBy = t?.amberBy ?? m.amberBy, value = values[m.key] ?? 0;
    return { ...m, target, amberBy, value, status: status(value, target, m.dir, amberBy), setBy: users.find((u) => u.id === t?.setById)?.name, setByAr: users.find((u) => u.id === t?.setById)?.nameAr, setAt: t?.setAt, note: t?.note ?? "", noteAr: t?.noteAr || t?.note || "", custom: !!t };
  });
}

/** The saved target for one metric, or its starting default. */
export async function targetFor(prisma: PrismaClient, key: string): Promise<{ target: number; amberBy: number }> {
  const m = METRICS.find((x) => x.key === key);
  if (!m) throw new Error(`unknown metric ${key}`);
  const t = await prisma.target.findUnique({ where: { key } });
  return t ? { target: t.value, amberBy: t.amberBy } : { target: m.target, amberBy: m.amberBy };
}
