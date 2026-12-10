/* Demo history: the main seed builds "today". This step adds the 30 days behind it, so trends, feeds and the
   control-room screen show a working month instead of one moment: gate reads every shift, permits opened and
   closed, commitments raised over weeks, alerts raised through the day. It also writes the cost ledger and
   budgets behind the profit pages (as the ERP would post them) and the opening bank balance for the cash forecast.
   Deterministic: same seed, same history. */
import type { PrismaClient, Prisma } from "@prisma/client";
import { COST_CATS, type CostCat } from "./pnl";

export const HISTORY_TABLES = ["costEntry", "costBudget"] as const;

const DAY = 86_400_000;
const RIYADH = 3 * 3_600_000;
/** Midnight in Riyadh, `back` days ago. */
const dayStart = (back: number) => {
  const r = new Date(Date.now() + RIYADH);
  return new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth(), r.getUTCDate()) - RIYADH - back * DAY);
};
const at = (day: Date, hours: number) => new Date(day.getTime() + hours * 3_600_000);
const isFriday = (day: Date) => new Date(day.getTime() + RIYADH).getUTCDay() === 5;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** Each contract's story: the budget margin it was won at, and how each cost line is running against plan. */
const STORY: Record<string, { budgetMargin: number; run: Partial<Record<CostCat, number>> }> = {
  "c-arc": { budgetMargin: 0.16, run: { LABOUR: 0.97, MATERIALS: 1.03, EQUIPMENT: 0.94, TRANSPORT: 1.06 } }, // steady maintenance work
  "c-sdr": { budgetMargin: 0.12, run: { LABOUR: 1.29, EQUIPMENT: 1.16, SUBCONTRACT: 1.05 } },          // turnaround: overtime eats the margin
  "c-sbc": { budgetMargin: 0.15, run: { LABOUR: 0.94, MATERIALS: 0.96, EQUIPMENT: 0.92, OVERHEAD: 0.95 } }, // well run, closing out
  "c-spm": { budgetMargin: 0.14, run: { LABOUR: 1.04, EQUIPMENT: 1.48 } },                             // MEWPs on standby, not recharged
  "c-dev": { budgetMargin: 0.13, run: { MATERIALS: 1.11, TRANSPORT: 1.08 } },                          // new job, material prices up
};
const SHARE: Record<CostCat, number> = { LABOUR: 0.46, MATERIALS: 0.19, EQUIPMENT: 0.12, SUBCONTRACT: 0.12, TRANSPORT: 0.04, OVERHEAD: 0.07 };
const WHAT: Record<CostCat, [string, string][]> = {
  LABOUR: [["Payroll, allowances and GOSI", "الرواتب والبدلات والتأمينات"], ["Overtime, night shift", "عمل إضافي، الوردية الليلية"]],
  MATERIALS: [["Tube, fittings and boards", "أنابيب ووصلات وألواح"], ["Insulation, cladding and sealant", "مواد عزل وتكسية ومانع تسرب"]],
  EQUIPMENT: [["MEWP and hoist hire", "استئجار رافعات ومنصات"], ["Crane hire, day rate", "استئجار رافعة باليومية"]],
  SUBCONTRACT: [["Subcontract crew, cladding", "مقاول باطن، فريق التكسية"], ["Labour supply, helpers", "توريد عمالة، مساعدون"]],
  TRANSPORT: [["Low-bed trailer, yard to site", "شاحنة نقل من الساحة للموقع"], ["Crew buses", "حافلات نقل العمال"]],
  OVERHEAD: [["Site office, camp and utilities", "مكتب الموقع والسكن والمرافق"], ["Insurance and permits", "التأمين والتصاريح"]],
};

export async function seedHistory(prisma: PrismaClient) {
  const r = rng(3030);
  const now = Date.now();
  const today = dayStart(0);

  // ---------- gate reads: every working day of the last 29 days ----------
  const zones = await prisma.zone.findMany({ where: { level: { not: "GENERAL" } } });
  const crews = await prisma.crewAssignment.findMany({ select: { siteId: true, workerId: true }, distinct: ["siteId", "workerId"] });
  const workers = new Map((await prisma.worker.findMany({ select: { id: true, empNo: true, rfidUid: true, gatePassExpiry: true, gatePassNo: true } })).map((w) => [w.id, w]));
  const REFUSALS = [["Induction not valid for this zone"], ["H2S awareness expired"], ["Not on today's crew for this site"], ["Card not registered to any worker"], ["Zone at maximum occupancy"]];
  const evs: Prisma.AccessEventCreateManyInput[] = [];
  for (let back = 29; back >= 1; back--) {
    const day = dayStart(back);
    if (isFriday(day)) continue;
    for (const z of zones) {
      const crew = crews.filter((c) => c.siteId === z.siteId).map((c) => c.workerId);
      const size = Math.min(z.maxOccupancy - 2, z.code.includes("E301") ? 5 : 14, crew.length);
      const n = Math.max(2, Math.round(size * (0.68 + r() * 0.32)));
      const kind = z.readerKind === "MIXED" ? "RFID" : z.readerKind;
      for (let i = 0; i < n; i++) {
        const w = workers.get(crew[(i + back) % crew.length]);
        if (!w) continue;
        const raw = kind === "RFID" ? w.rfidUid ?? w.empNo : kind === "QR" ? `rgs-badge://w/${w.empNo}` : w.empNo;
        const inAt = at(day, 6.1 + r() * 1.2);
        if (w.gatePassExpiry && w.gatePassExpiry < inAt) {
          evs.push({ zoneId: z.id, workerId: w.id, credential: kind, raw, direction: "IN", result: "DENIED", reasons: [`Gate pass ${w.gatePassNo ?? ""} expired`.replace("  ", " ")], at: inAt, deviceId: z.readerId });
          continue;
        }
        evs.push({ zoneId: z.id, workerId: w.id, credential: kind, raw, direction: "IN", result: "GRANTED", reasons: [], at: inAt, deviceId: z.readerId });
        evs.push({ zoneId: z.id, workerId: w.id, credential: kind, raw, direction: "OUT", result: "GRANTED", reasons: [], at: at(day, 16.4 + r() * 1.3), deviceId: z.readerId });
      }
      if (r() < 0.3) evs.push({ zoneId: z.id, workerId: null, credential: kind, raw: `04${Math.floor(r() * 1e10).toString(16).toUpperCase()}`, direction: "IN", result: "DENIED", reasons: REFUSALS[Math.floor(r() * REFUSALS.length)], at: at(day, 6.5 + r() * 2), deviceId: z.readerId });
    }
  }
  for (let i = 0; i < evs.length; i += 1000) await prisma.accessEvent.createMany({ data: evs.slice(i, i + 1000) });

  // ---------- permits: today's were raised before the shift; closed permits from the last two weeks ----------
  for (const p of await prisma.permit.findMany()) await prisma.permit.update({ where: { id: p.id }, data: { createdAt: new Date(Math.min(at(today, 4.5 + r() * 1.2).getTime(), now - 30 * 60_000)) } });
  const sites = await prisma.site.findMany({ select: { id: true, code: true, zones: { select: { id: true, level: true } } } });
  const PT: [string, string][] = [["COLD_WORK", "Scaffold erection, pipe rack bay"], ["WORK_AT_HEIGHT", "Insulation cladding from scaffold"], ["HOT_WORK", "Bracket welding for scaffold anchors"], ["COLD_WORK", "Scaffold modification for access to valves"], ["WORK_AT_HEIGHT", "Fireproofing touch-up on steel"]];
  const old: Prisma.PermitCreateManyInput[] = [];
  let pn = 0;
  for (const s of sites) for (let back = 14; back >= 1; back -= 2) {
    const day = dayStart(back);
    const [type, desc] = PT[(pn + back) % PT.length];
    old.push({ id: `pt-h-${++pn}`, number: `PTW-${s.code.slice(0, 3)}-${50000 + pn * 37}`, siteId: s.id, type, description: desc, issuer: "Client operations (demo)", receiverId: "u-sup", validFrom: day, validTo: at(day, 24 - 1 / 60), status: "CLOSED", gasTestRequired: type === "HOT_WORK", zoneId: s.zones.find((z) => z.level !== "GENERAL")?.id ?? null, createdAt: at(day, 4.6 + r()) });
  }
  await prisma.permit.createMany({ data: old });

  // ---------- commitments were raised over the weeks before they fell due ----------
  for (const c of await prisma.commitment.findMany()) {
    const raised = Math.min(c.dueAt.getTime() - (5 + Math.floor(r() * 20)) * DAY, now - (1 + r() * 10) * DAY);
    await prisma.commitment.update({ where: { id: c.id }, data: { createdAt: new Date(raised) } });
  }

  // ---------- alerts: raised through the last day or two, not all at once ----------
  const alerts = await prisma.alert.findMany({ orderBy: { severity: "asc" } });
  for (const [i, a] of alerts.entries()) {
    const hoursAgo = a.severity === "CRITICAL" ? 0.3 + i * 0.7 : a.severity === "WARNING" ? 2 + i * 1.6 : 6 + i * 2.5;
    await prisma.alert.update({ where: { id: a.id }, data: { createdAt: new Date(now - Math.min(hoursAgo, 47) * 3_600_000) } });
  }

  await seedFinance(prisma);
}

/** The money side of the demo: Khobar's first claims, the cost ledger, budgets and the opening bank balance.
 *  Also run by the build on a live database that predates the profit pages (only when the ledger is empty). */
export async function seedFinance(prisma: PrismaClient) {
  const r = rng(4040);
  const now = Date.now();
  const today = dayStart(0);
  // ---------- Khobar tower: its first two monthly claims ----------
  const kwd = await prisma.contract.findUnique({ where: { id: "c-dev" } });
  if (kwd && !(await prisma.valuation.count({ where: { contractId: kwd.id } }))) {
    const m = (k: number) => { const d = new Date(today.getTime() + RIYADH); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - k, 1) - RIYADH); };
    for (const [k, status, gross] of [[2, "PAID", 214_600], [1, "CERTIFIED", 268_900]] as const) {
      const from = m(k), to = m(k - 1), ret = Math.round(gross * kwd.retentionPct / 100);
      await prisma.valuation.create({ data: {
        id: `val-c-dev-${k}`, number: `VAL-KWD-${new Date(from.getTime() + RIYADH).getUTCFullYear()}${String(new Date(from.getTime() + RIYADH).getUTCMonth() + 1).padStart(2, "0")}`, contractId: kwd.id, periodStart: from, periodEnd: to, status,
        lines: [{ code: "WAT-SUM", description: "Waterproofing works: summary", service: "WATERPROOFING", unit: "lot", qty: 1, rate: gross, amount: gross }],
        grossSar: gross, retentionSar: ret, netSar: gross - ret, submittedAt: new Date(to.getTime() + 3 * DAY), certifiedAt: new Date(to.getTime() + 9 * DAY), certifiedById: "client",
        invoiceNo: status === "PAID" ? "INV-RGS-26090" : null, invoicedAt: status === "PAID" ? new Date(to.getTime() + 11 * DAY) : null, paidAt: status === "PAID" ? new Date(Math.min(to.getTime() + 52 * DAY, now - 2 * DAY)) : null,
      } });
    }
  }

  // ---------- cost ledger and budgets ----------
  const contracts = await prisma.contract.findMany({ include: { valuations: true, variations: { where: { status: "CLIENT_APPROVED" } }, sites: { select: { id: true } } } });
  const costs: Prisma.CostEntryCreateManyInput[] = [];
  const budgets: Prisma.CostBudgetCreateManyInput[] = [];
  let po = 4100;
  for (const c of contracts) {
    const story = STORY[c.id] ?? { budgetMargin: 0.14, run: {} };
    const revenueAtCompletion = c.valueSar + c.variations.reduce((a, v) => a + v.amountSar, 0);
    const claimed = c.valuations.reduce((a, v) => a + v.grossSar, 0);
    const done = Math.min(1, claimed / Math.max(1, revenueAtCompletion));
    const bac = revenueAtCompletion * (1 - story.budgetMargin);
    const start = c.startDate ?? new Date(now - 120 * DAY);
    const weeks = Math.max(1, Math.ceil((now - start.getTime()) / (7 * DAY)));
    for (const cat of COST_CATS) {
      budgets.push({ contractId: c.id, category: cat, amountSar: Math.round(bac * SHARE[cat]) });
      const total = bac * SHARE[cat] * done * (story.run[cat] ?? 1);
      // weekly postings with noise; overruns build up over the job rather than arriving at once
      const weights = Array.from({ length: weeks }, (_, w) => (0.75 + r() * 0.5) * (1 + ((story.run[cat] ?? 1) - 1) * (w / weeks)));
      const sum = weights.reduce((a, b) => a + b, 0);
      weights.forEach((wt, w) => {
        const date = new Date(Math.min(start.getTime() + (w * 7 + 4) * DAY, now - DAY));
        const [en, ar] = WHAT[cat][w % WHAT[cat].length];
        costs.push({ contractId: c.id, siteId: c.sites[w % c.sites.length]?.id ?? null, date, category: cat, amountSar: Math.round((total * wt) / sum), description: en, descriptionAr: ar, source: cat === "LABOUR" ? "PAYROLL" : cat === "OVERHEAD" ? "ERP" : `PO-${po++}` });
      });
    }
  }
  for (let i = 0; i < costs.length; i += 1000) await prisma.costEntry.createMany({ data: costs.slice(i, i + 1000) });
  await prisma.costBudget.createMany({ data: budgets });
  await prisma.setting.upsert({ where: { key: "cash-balance" }, create: { key: "cash-balance", value: JSON.stringify({ sar: 2_600_000, at: new Date(now).toISOString(), floorSar: 1_500_000 }) }, update: { value: JSON.stringify({ sar: 2_600_000, at: new Date(now).toISOString(), floorSar: 1_500_000 }) } });
}
