/* Profit and cash, per contract. RGS management only; never shown to a client.

   Revenue is the value of work claimed in valuations (the current month's draft included). Cost is the cost ledger.
   The forecast at completion takes each cost line on its own: for the share of the job done, what we planned to
   spend on it (budget × share done) against what we spent. A line running over is assumed to keep running over at
   the same rate; a line running under is assumed to finish at budget, so no savings are counted before they happen. */
import type { PrismaClient } from "@prisma/client";

export const COST_CATS = ["LABOUR", "MATERIALS", "EQUIPMENT", "SUBCONTRACT", "TRANSPORT", "OVERHEAD"] as const;
export type CostCat = (typeof COST_CATS)[number];
export const COST_LABEL: Record<CostCat, [string, string]> = {
  LABOUR: ["Labour", "العمالة"], MATERIALS: ["Materials", "المواد"], EQUIPMENT: ["Equipment hire", "استئجار المعدات"],
  SUBCONTRACT: ["Subcontract", "مقاولو الباطن"], TRANSPORT: ["Transport", "النقل"], OVERHEAD: ["Site overhead", "مصاريف الموقع"],
};
/** Why a cost line usually runs over, in words an owner can act on. */
export const OVERRUN_HINT: Record<CostCat, [string, string]> = {
  LABOUR: ["overtime and crew sizes above plan", "عمل إضافي وفرق أكبر من المخطط"],
  MATERIALS: ["prices or wastage above the estimate", "أسعار أو هدر أعلى من التقدير"],
  EQUIPMENT: ["hire running longer than planned; check standby equipment and recharge it", "استئجار أطول من المخطط؛ راجع المعدات المتوقفة وحمّلها على العميل"],
  SUBCONTRACT: ["subcontract rates or scope above plan", "أسعار أو نطاق مقاولي الباطن أعلى من المخطط"],
  TRANSPORT: ["more trips than planned", "رحلات أكثر من المخطط"],
  OVERHEAD: ["site set-up running longer than planned", "تجهيز الموقع أطول من المخطط"],
};

export type ContractPnl = {
  id: string; code: string; title: string; titleAr: string; client: string; sites: string[];
  valueSar: number; revenueAtCompletion: number; claimed: number; pctDone: number;
  cost: number; costByCat: Record<CostCat, number>; budget: number; budgetByCat: Record<CostCat, number>;
  marginToDate: number; marginToDatePct: number; budgetMarginPct: number;
  forecastCost: number; forecastMargin: number; forecastMarginPct: number;
  /** Cost lines over their earned budget, worst first (SAR over). */
  overruns: { cat: CostCat; overSar: number; overPct: number }[];
};

const pct = (a: number, b: number) => (b ? (a / b) * 100 : 0);

/** Cost at completion, one cost line at a time: the rest of each line's budget is spent at that line's own
 *  overrun rate when it runs over, and at budget when it runs under (no savings banked early). */
export function forecastCostAtCompletion(cost: Record<CostCat, number>, budget: Record<CostCat, number>, done: number) {
  return COST_CATS.reduce((a, k) => {
    const earned = budget[k] * done;
    const factor = earned > 0 ? Math.max(1, cost[k] / earned) : 1;
    return a + cost[k] + Math.max(0, budget[k] - earned) * factor;
  }, 0);
}

export async function contractPnl(prisma: PrismaClient): Promise<ContractPnl[]> {
  const [contracts, costs, budgets] = await Promise.all([
    prisma.contract.findMany({ include: { client: { select: { name: true } }, sites: { select: { code: true } }, valuations: { select: { grossSar: true } }, variations: { where: { status: "CLIENT_APPROVED" }, select: { amountSar: true } } }, orderBy: { valueSar: "desc" } }),
    prisma.costEntry.groupBy({ by: ["contractId", "category"], _sum: { amountSar: true } }),
    prisma.costBudget.findMany(),
  ]);
  return contracts.map((c) => {
    const zero = () => Object.fromEntries(COST_CATS.map((k) => [k, 0])) as Record<CostCat, number>;
    const costByCat = zero(), budgetByCat = zero();
    for (const x of costs) if (x.contractId === c.id && x.category in costByCat) costByCat[x.category as CostCat] = x._sum.amountSar ?? 0;
    for (const b of budgets) if (b.contractId === c.id && b.category in budgetByCat) budgetByCat[b.category as CostCat] = b.amountSar;
    const revenueAtCompletion = c.valueSar + c.variations.reduce((a, v) => a + v.amountSar, 0);
    const claimed = c.valuations.reduce((a, v) => a + v.grossSar, 0);
    const done = revenueAtCompletion ? Math.min(1, claimed / revenueAtCompletion) : 0;
    const cost = COST_CATS.reduce((a, k) => a + costByCat[k], 0);
    const budget = COST_CATS.reduce((a, k) => a + budgetByCat[k], 0);
    const forecastCost = forecastCostAtCompletion(costByCat, budgetByCat, done);
    const overruns = COST_CATS.map((cat) => {
      const earned = budgetByCat[cat] * done;
      return { cat, overSar: costByCat[cat] - earned, overPct: pct(costByCat[cat] - earned, earned) };
    }).filter((o) => o.overSar > 0 && o.overPct >= 3).sort((a, b) => b.overSar - a.overSar);
    return {
      id: c.id, code: c.code, title: c.title, titleAr: c.titleAr, client: c.client.name, sites: c.sites.map((s) => s.code),
      valueSar: c.valueSar, revenueAtCompletion, claimed, pctDone: done * 100,
      cost, costByCat, budget, budgetByCat,
      marginToDate: claimed - cost, marginToDatePct: pct(claimed - cost, claimed), budgetMarginPct: pct(revenueAtCompletion - budget, revenueAtCompletion),
      forecastCost, forecastMargin: revenueAtCompletion - forecastCost, forecastMarginPct: pct(revenueAtCompletion - forecastCost, revenueAtCompletion),
      overruns,
    };
  });
}

/** Revenue (claimed) and cost by calendar month, last `months` months, all contracts. */
export async function monthlyPnl(prisma: PrismaClient, months = 6) {
  const now = new Date();
  const keys = Array.from({ length: months }, (_, i) => { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1 - i), 1)); return d.toISOString().slice(0, 7); });
  const from = new Date(`${keys[0]}-01T00:00:00Z`);
  const [vals, costs] = await Promise.all([
    prisma.valuation.findMany({ where: { periodStart: { gte: new Date(from.getTime() - 5 * 86_400_000) }, NOT: { number: { endsWith: "OPENING" } } }, select: { periodStart: true, grossSar: true } }),
    prisma.costEntry.findMany({ where: { date: { gte: from } }, select: { date: true, amountSar: true } }),
  ]);
  // a valuation's period starts on the 1st in Riyadh, which is the evening before in UTC: key it by its mid-period
  const key = (d: Date) => new Date(d.getTime() + 10 * 86_400_000).toISOString().slice(0, 7);
  return {
    keys,
    revenue: keys.map((k) => vals.filter((v) => key(v.periodStart) === k).reduce((a, v) => a + v.grossSar, 0)),
    cost: keys.map((k) => costs.filter((c) => c.date.toISOString().slice(0, 7) === k).reduce((a, c) => a + c.amountSar, 0)),
  };
}

export type CashItem = { label: string; contract: string; client: string; amountSar: number; due: Date; status: "OVERDUE" | "ON_TERMS" | "FORECAST"; note: string; noteAr: string };

/** Twelve-week cash forecast from today: money in from claims, money out for payroll, suppliers and overheads. */
export async function cashForecast(prisma: PrismaClient, weeks = 12) {
  const DAY = 86_400_000;
  const now = Date.now();
  const [setting, vals, contracts, recent] = await Promise.all([
    prisma.setting.findUnique({ where: { key: "cash-balance" } }),
    prisma.valuation.findMany({ where: { paidAt: null }, include: { contract: { include: { client: { select: { name: true } } } } } }),
    prisma.contract.findMany({ include: { client: { select: { name: true } }, valuations: { select: { grossSar: true } }, variations: { where: { status: "CLIENT_APPROVED" }, select: { amountSar: true } } } }),
    prisma.costEntry.groupBy({ by: ["category"], where: { date: { gte: new Date(now - 56 * DAY) } }, _sum: { amountSar: true } }),
  ]);
  const cash = setting ? (JSON.parse(setting.value) as { sar: number; floorSar: number }) : { sar: 0, floorSar: 0 };

  const items: CashItem[] = [];
  for (const v of vals) {
    const terms = v.contract.paymentTermsDays * DAY;
    let due: number, note: string, noteAr: string;
    if (v.status === "INVOICED") { due = (v.invoicedAt ?? v.periodEnd).getTime() + terms; note = "Invoiced, waiting for payment"; noteAr = "صدرت الفاتورة، بانتظار الدفع"; }
    else if (v.status === "CERTIFIED") { due = (v.certifiedAt ?? v.periodEnd).getTime() + 5 * DAY + terms; note = "Certified, invoice to issue"; noteAr = "معتمد، تصدر الفاتورة"; }
    else if (v.status === "SUBMITTED") { due = (v.submittedAt ?? v.periodEnd).getTime() + 19 * DAY + terms; note = "Submitted, waiting for certification"; noteAr = "مقدم، بانتظار الاعتماد"; }
    else { due = v.periodEnd.getTime() + 24 * DAY + terms; note = "This month's claim, still a draft"; noteAr = "مستخلص هذا الشهر، مسودة"; }
    const overdue = due < now;
    items.push({ label: v.number, contract: v.contract.code, client: v.contract.client.name, amountSar: v.netSar, due: new Date(overdue ? now + 14 * DAY : due), status: overdue ? "OVERDUE" : "ON_TERMS", note: overdue ? `Overdue since ${new Date(due).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}: chase it` : note, noteAr: overdue ? "متأخر عن موعده: تجب المتابعة" : noteAr });
  }
  // future monthly claims: what is left on each contract, spread evenly to its end date
  for (const c of contracts) {
    const end = c.endDate?.getTime();
    if (!end || end < now) continue;
    const left = c.valueSar + c.variations.reduce((a, v) => a + v.amountSar, 0) - c.valuations.reduce((a, v) => a + v.grossSar, 0);
    const monthsLeft = Math.max(1, Math.round((end - now) / (30 * DAY)));
    const perMonth = (left / monthsLeft) * (1 - c.retentionPct / 100);
    const d = new Date(now);
    for (let k = 1; k <= 3; k++) {
      const monthEnd = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + k, 1);
      const due = monthEnd + 24 * DAY + c.paymentTermsDays * DAY;
      if (due < now + weeks * 7 * DAY && perMonth > 0) items.push({ label: `${c.code}, ${new Date(monthEnd - DAY).toLocaleDateString("en-GB", { month: "short" })} claim`, contract: c.code, client: c.client.name, amountSar: Math.round(perMonth), due: new Date(due), status: "FORECAST", note: "Forecast claim", noteAr: "مستخلص متوقع" });
    }
  }
  items.sort((a, b) => a.due.getTime() - b.due.getTime());

  // money out: run-rates from the last 8 weeks of the ledger
  const rate = (cat: string) => (recent.find((x) => x.category === cat)?._sum.amountSar ?? 0) / 8;
  const payrollMonthly = rate("LABOUR") * 52 / 12;
  const suppliersWeekly = rate("MATERIALS") + rate("EQUIPMENT") + rate("SUBCONTRACT") + rate("TRANSPORT");
  const overheadWeekly = rate("OVERHEAD");

  const start = now;
  const rows = Array.from({ length: weeks }, (_, w) => {
    const from = start + w * 7 * DAY, to = from + 7 * DAY;
    const cashIn = items.filter((i) => i.due.getTime() >= from && i.due.getTime() < to).reduce((a, i) => a + i.amountSar, 0);
    // payroll leaves on the 27th of each month
    let payroll = 0;
    for (let t = from; t < to; t += DAY) if (new Date(t + 3 * 3_600_000).getUTCDate() === 27) payroll += payrollMonthly;
    return { from: new Date(from), cashIn, payroll, suppliers: suppliersWeekly, overhead: overheadWeekly, cashOut: payroll + suppliersWeekly + overheadWeekly };
  });
  let bal = cash.sar;
  const balance = rows.map((r) => (bal += r.cashIn - r.cashOut));
  const lowIdx = balance.reduce((m, v, i) => (v < balance[m] ? i : m), 0);
  return { opening: cash.sar, floor: cash.floorSar, rows, balance, low: { idx: lowIdx, sar: balance[lowIdx], from: rows[lowIdx].from }, items, payrollMonthly };
}
