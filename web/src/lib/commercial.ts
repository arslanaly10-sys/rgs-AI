// Commercial engine: rate cards, scaffold hire clock, monthly valuations, contract burn.
// All arithmetic is deterministic. AI never prices anything.
import type { PrismaClient } from "@prisma/client";

const DAY = 86_400_000;
export type ValLine = { code: string; description: string; service: string; unit: string; qty: number; rate: number; amount: number; ref?: string };

export const monthStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
export const monthEnd = (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 1);
export const round2 = (n: number) => Math.round(n * 100) / 100;

/** Days a scaffold was standing (erected → dismantled or now) that fall inside [from, to). */
export function hireDays(erectedAt: Date | null, dismantledAt: Date | null, from: Date, to: Date, now = new Date()) {
  if (!erectedAt) return 0;
  const a = Math.max(erectedAt.getTime(), from.getTime());
  const b = Math.min((dismantledAt ?? now).getTime(), to.getTime(), now.getTime());
  return b > a ? Math.round(((b - a) / DAY) * 10) / 10 : 0;
}

/** Build valuation lines for a contract and period from site reports, hire, work-package progress and approved VOs. */
export async function buildValuation(prisma: PrismaClient, contractId: string, from: Date, to: Date) {
  const c = await prisma.contract.findUniqueOrThrow({ where: { id: contractId }, include: { rates: true, sites: true } });
  const rate = (code: string) => c.rates.find((r) => r.code === code);
  const siteIds = c.sites.map((s) => s.id);
  const lines: ValLine[] = [];
  const push = (code: string, qty: number, ref?: string, descOverride?: string) => {
    const r = rate(code);
    if (!r || qty <= 0) return;
    lines.push({ code, description: descOverride ?? r.description, service: r.service, unit: r.unit, qty: round2(qty), rate: r.rateSar, amount: round2(qty * r.rateSar), ref });
  };

  // scaffolding: erect / dismantle volumes from daily reports
  const reps = await prisma.siteReport.findMany({ where: { siteId: { in: siteIds }, date: { gte: from, lt: to } } });
  push("SCF-ERECT", reps.reduce((a, r) => a + r.erectedM3, 0), `${reps.length} daily reports`);
  push("SCF-DISM", reps.reduce((a, r) => a + r.dismantledM3, 0), `${reps.length} daily reports`);

  // hire: m³ × weeks standing inside the period
  const scs = await prisma.scaffold.findMany({ where: { siteId: { in: siteIds }, erectedAt: { not: null } } });
  let m3weeks = 0, counted = 0;
  for (const s of scs) {
    const d = hireDays(s.erectedAt, s.dismantledAt, from, to);
    if (d > 0) { m3weeks += (s.volumeM3 * d) / 7; counted++; }
  }
  push("SCF-HIRE", m3weeks, `${counted} scaffolds on hire`);

  // insulation / fireproofing / waterproofing progress
  const prog = await prisma.packageProgress.findMany({ where: { date: { gte: from, lt: to }, package: { contractId } }, include: { package: true } });
  const byPkg = new Map<string, { qty: number; code: string; num: string; title: string }>();
  for (const p of prog) {
    if (!p.package.rateCode) continue;
    const k = p.packageId;
    const e = byPkg.get(k) ?? { qty: 0, code: p.package.rateCode, num: p.package.number, title: p.package.title };
    e.qty += p.qty;
    byPkg.set(k, e);
  }
  for (const e of byPkg.values()) push(e.code, e.qty, e.num, `${rate(e.code)?.description ?? e.code} — ${e.title}`);

  // approved variations not yet valued in an earlier valuation
  const earlier = await prisma.valuation.findMany({ where: { contractId, periodStart: { lt: from } } });
  const valued = new Set(earlier.flatMap((v) => (v.lines as ValLine[]).filter((l) => l.code === "VO").map((l) => l.ref)));
  const vos = await prisma.variation.findMany({ where: { contractId, status: "CLIENT_APPROVED" } });
  for (const v of vos) if (!valued.has(v.number)) lines.push({ code: "VO", description: v.title, service: "VARIATION", unit: "lot", qty: 1, rate: v.amountSar, amount: v.amountSar, ref: v.number });

  const gross = round2(lines.reduce((a, l) => a + l.amount, 0));
  const retention = round2((gross * c.retentionPct) / 100);
  return { lines, gross, retention, net: round2(gross - retention), retentionPct: c.retentionPct };
}

/** Contract-level commercial position. */
export async function contractPosition(prisma: PrismaClient, contractId: string) {
  const c = await prisma.contract.findUniqueOrThrow({ where: { id: contractId }, include: { valuations: { orderBy: { periodStart: "asc" } }, variations: true } });
  const certified = c.valuations.filter((v) => ["CERTIFIED", "INVOICED", "PAID"].includes(v.status)).reduce((a, v) => a + v.grossSar, 0);
  const invoiced = c.valuations.filter((v) => ["INVOICED", "PAID"].includes(v.status)).reduce((a, v) => a + v.netSar, 0);
  const paid = c.valuations.filter((v) => v.status === "PAID").reduce((a, v) => a + v.netSar, 0);
  const pending = c.valuations.filter((v) => ["DRAFT", "SUBMITTED"].includes(v.status)).reduce((a, v) => a + v.grossSar, 0);
  const retentionHeld = c.valuations.filter((v) => ["CERTIFIED", "INVOICED", "PAID"].includes(v.status)).reduce((a, v) => a + v.retentionSar, 0);
  const voApproved = c.variations.filter((v) => v.status === "CLIENT_APPROVED").reduce((a, v) => a + v.amountSar, 0);
  const voPending = c.variations.filter((v) => v.status === "RGS_APPROVED").reduce((a, v) => a + v.amountSar, 0);
  const revised = c.valueSar + voApproved;
  const now = Date.now();
  const elapsed = c.startDate && c.endDate ? Math.min(1, Math.max(0, (now - c.startDate.getTime()) / (c.endDate.getTime() - c.startDate.getTime()))) : 0;
  const burn = revised ? certified / revised : 0;
  const overdue = c.valuations.filter((v) => v.status === "INVOICED" && v.invoicedAt && now - v.invoicedAt.getTime() > c.paymentTermsDays * DAY);
  return { contract: c, certified, invoiced, paid, pending, retentionHeld, voApproved, voPending, revised, elapsed, burn, remaining: revised - certified, overdue };
}

export const VAL_STATUS: Record<string, { en: string; ar: string; tone: "neutral" | "info" | "warn" | "good" | "bad" }> = {
  DRAFT: { en: "Draft", ar: "مسودة", tone: "neutral" },
  SUBMITTED: { en: "Submitted to client", ar: "مُرسل للعميل", tone: "warn" },
  CERTIFIED: { en: "Certified by client", ar: "معتمد من العميل", tone: "info" },
  INVOICED: { en: "Invoiced", ar: "مفوتر", tone: "info" },
  PAID: { en: "Paid", ar: "مدفوع", tone: "good" },
};
