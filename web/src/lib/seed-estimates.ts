/* Demo estimates. The won ones became today's contracts, at the margin each contract's budget was set at, so
   the estimating page can compare what we estimated with what the job is delivering. Open ones sit on live
   tenders; lost ones carry the reason and, where known, the winning price. Quantities are scaled so each
   estimate prices at the contract or tender value. */
import type { PrismaClient } from "@prisma/client";
import { priceEstimate, type Condition, type EstLine } from "./estimate";

export const ESTIMATE_TABLES = ["estimate"] as const;

const DAY = 86_400_000;

type Seed = {
  number: string; opp?: string; contractId?: string; client: string; title: string; location: string; condition: Condition; margin: number;
  target: number; status: "DRAFT" | "SENT" | "WON" | "LOST"; ageDays: number; lostReason?: string; winnerPrice?: number; by: string; lines: EstLine[];
};

const SEEDS: Seed[] = [
  // won: these are the contracts running today
  { number: "EST-25-061", contractId: "c-arc", client: "Saudi Aramco", title: "Maintenance scaffolding and insulation, Southern Area and offshore", location: "Abqaiq, Safaniyah, North Ghawar", condition: "RESTRICTED", margin: 16, target: 18_500_000, status: "WON", ageDays: 380, by: "Omar Al-Qahtani", lines: [
    { kind: "SCAFFOLD", desc: "Access scaffolds, process units", l: 24, w: 2, h: 18, count: 1, weeks: 10 },
    { kind: "INS_PIPE", desc: "Hot insulation, 6 in lines, 75 mm", metres: 1, nps: 6, thk: 75, system: "HOT" },
    { kind: "INS_AREA", desc: "Cold insulation, exchangers and vessels", area: 1, system: "COLD" },
    { kind: "EQUIPMENT", desc: "MEWPs, 2 units", weeks: 1, system: "MEWP" } ] },
  { number: "EST-26-014", contractId: "c-sdr", client: "Sadara Chemical Company", title: "Unit 12 turnaround access and insulation", location: "Jubail, Unit 12", condition: "TURNAROUND", margin: 12, target: 6_200_000, status: "WON", ageDays: 130, by: "Omar Al-Qahtani", lines: [
    { kind: "SCAFFOLD", desc: "Column and exchanger access, day and night", l: 12, w: 3, h: 22, count: 1, weeks: 6 },
    { kind: "INS_PIPE", desc: "Cold insulation, 8 in, 80 mm", metres: 1, nps: 8, thk: 80, system: "COLD" },
    { kind: "EQUIPMENT", desc: "Crane for loading-out", weeks: 1, system: "CRANE" } ] },
  { number: "EST-26-009", contractId: "c-sbc", client: "SABIC", title: "Utilities block waterproofing and access", location: "Jubail, UB5", condition: "PLANT", margin: 15, target: 2_900_000, status: "WON", ageDays: 170, by: "Faisal Al-Dossary", lines: [
    { kind: "WATERPROOF", desc: "Liquid PU membrane, reinforced", area: 1, system: "PU" },
    { kind: "WATERPROOF", desc: "Torch-on membrane, 2 layers", area: 1, system: "TORCH" },
    { kind: "SCAFFOLD", desc: "Parapet access", l: 40, w: 1.2, h: 8, count: 1, weeks: 12 } ] },
  { number: "EST-26-004", contractId: "c-spm", client: "Saipem (EPC)", title: "Port expansion EPC: access and fireproofing", location: "Dammam, Berth 4", condition: "PLANT", margin: 14, target: 9_400_000, status: "WON", ageDays: 220, by: "Omar Al-Qahtani", lines: [
    { kind: "FIREPROOF", desc: "Cementitious fireproofing, pipe racks", area: 1, system: "CEM" },
    { kind: "FIREPROOF", desc: "Intumescent, structural steel", area: 1, system: "INT" },
    { kind: "SCAFFOLD", desc: "Pipe-rack access", l: 30, w: 2, h: 12, count: 1, weeks: 16 },
    { kind: "EQUIPMENT", desc: "MEWPs on call", weeks: 1, system: "MEWP" } ] },
  { number: "EST-26-021", contractId: "c-dev", client: "Khobar Waterfront Developments (sample)", title: "Corniche Tower 1: roof and podium waterproofing, facade access", location: "Al Khobar", condition: "STANDARD", margin: 13, target: 3_650_000, status: "WON", ageDays: 90, by: "Faisal Al-Dossary", lines: [
    { kind: "SCAFFOLD", desc: "Facade access scaffold", l: 60, w: 1.2, h: 45, count: 1, weeks: 20 },
    { kind: "WATERPROOF", desc: "PU liquid membrane, roof", area: 1, system: "PU" } ] },
  { number: "EST-26-031", opp: "OPP-26-022", client: "Saudi Aramco", title: "Abqaiq Plant 3: CUI inspection access (extension)", location: "Abqaiq, Plant 3", condition: "RESTRICTED", margin: 16, target: 3_900_000, status: "WON", ageDays: 48, by: "Omar Al-Qahtani", lines: [
    { kind: "SCAFFOLD", desc: "Access for CUI windows", l: 6, w: 1.8, h: 14, count: 1, weeks: 8 },
    { kind: "INS_PIPE", desc: "Remove and reinstate hot insulation, 4 in", metres: 1, nps: 4, thk: 50, system: "HOT" } ] },
  { number: "EST-26-027", opp: "OPP-26-018", client: "Sadara Chemical Company", title: "Cracker furnace re-refractory access", location: "Jubail", condition: "TURNAROUND", margin: 12, target: 2_800_000, status: "WON", ageDays: 80, by: "Omar Al-Qahtani", lines: [
    { kind: "SCAFFOLD", desc: "Internal furnace birdcage", l: 10, w: 8, h: 18, count: 1, weeks: 5 } ] },
  // lost
  { number: "EST-26-024", opp: "OPP-26-020", client: "SATORP (sample)", title: "Jubail refinery: insulation framework", location: "Jubail", condition: "PLANT", margin: 13, target: 12_000_000, status: "LOST", ageDays: 75, lostReason: "Price 7% above the winner; IKTVA score lower", winnerPrice: 11_200_000, by: "Faisal Al-Dossary", lines: [
    { kind: "INS_PIPE", desc: "Hot insulation, mixed sizes", metres: 1, nps: 6, thk: 75, system: "HOT" },
    { kind: "INS_AREA", desc: "Equipment insulation", area: 1, system: "HOT" } ] },
  { number: "EST-26-017", client: "Petro Rabigh (sample)", title: "Rabigh shutdown scaffolding", location: "Rabigh", condition: "TURNAROUND", margin: 12, target: 5_400_000, status: "LOST", ageDays: 120, lostReason: "Client kept the incumbent contractor", by: "Omar Al-Qahtani", lines: [
    { kind: "SCAFFOLD", desc: "Shutdown access", l: 15, w: 3, h: 20, count: 1, weeks: 4 } ] },
  { number: "EST-26-012", client: "Ma'aden (sample)", title: "Ras Al-Khair warehouse roof waterproofing", location: "Ras Al-Khair", condition: "STANDARD", margin: 15, target: 1_900_000, status: "LOST", ageDays: 150, lostReason: "Price 11% above the winner", winnerPrice: 1_710_000, by: "Faisal Al-Dossary", lines: [
    { kind: "WATERPROOF", desc: "Torch-on membrane", area: 1, system: "TORCH" } ] },
  // open
  { number: "EST-26-041", opp: "OPP-26-031", client: "Saudi Aramco", title: "Tanajib gas plant: 3-year scaffolding and insulation maintenance", location: "Tanajib", condition: "RESTRICTED", margin: 15, target: 48_000_000, status: "DRAFT", ageDays: 6, by: "Omar Al-Qahtani", lines: [
    { kind: "SCAFFOLD", desc: "Access scaffolds, process trains 1 to 4", l: 24, w: 2, h: 18, count: 1, weeks: 12 },
    { kind: "SCAFFOLD", desc: "Tall column scaffolds", l: 8, w: 8, h: 36, count: 1, weeks: 10 },
    { kind: "INS_PIPE", desc: "Hot insulation, 8 in lines, 75 mm", metres: 1, nps: 8, thk: 75, system: "HOT" },
    { kind: "INS_PIPE", desc: "Cold insulation, 4 in lines, 60 mm", metres: 1, nps: 4, thk: 60, system: "COLD" },
    { kind: "EQUIPMENT", desc: "MEWPs, 3 units", weeks: 1, system: "MEWP" } ] },
  { number: "EST-26-039", opp: "OPP-26-030", client: "Sadara Chemical Company", title: "2027 turnaround: Units 12 and 14 access and re-insulation", location: "Jubail, Units 12 and 14", condition: "TURNAROUND", margin: 12, target: 14_500_000, status: "SENT", ageDays: 18, by: "Omar Al-Qahtani", lines: [
    { kind: "SCAFFOLD", desc: "Column and exchanger access, day and night", l: 12, w: 3, h: 22, count: 1, weeks: 6 },
    { kind: "INS_PIPE", desc: "Cold insulation, 8 in, 80 mm", metres: 1, nps: 8, thk: 80, system: "COLD" },
    { kind: "EQUIPMENT", desc: "Crane for loading-out", weeks: 1, system: "CRANE" } ] },
  { number: "EST-26-037", opp: "OPP-26-029", client: "SABIC", title: "Jubail UB5: heat-tracing and cladding replacement", location: "Jubail, UB5", condition: "PLANT", margin: 14, target: 6_200_000, status: "SENT", ageDays: 25, by: "Faisal Al-Dossary", lines: [
    { kind: "INS_PIPE", desc: "Hot insulation and cladding, 3 in, 50 mm", metres: 1, nps: 3, thk: 50, system: "HOT" },
    { kind: "SCAFFOLD", desc: "Pipe-rack access", l: 20, w: 1.5, h: 9, count: 1, weeks: 10 } ] },
  { number: "EST-26-040", opp: "OPP-26-027", client: "Khobar Waterfront Developments (sample)", title: "Tower T2: facade access and waterproofing", location: "Al Khobar", condition: "STANDARD", margin: 13, target: 7_300_000, status: "DRAFT", ageDays: 9, by: "Faisal Al-Dossary", lines: [
    { kind: "SCAFFOLD", desc: "Facade access scaffold", l: 60, w: 1.2, h: 45, count: 1, weeks: 26 },
    { kind: "WATERPROOF", desc: "Podium deck membrane", area: 1, system: "PU" } ] },
];

/** Scale the quantity driver of each line so the estimate prices at `target`. */
function scaled(lines: EstLine[], cond: Condition, margin: number, target: number): EstLine[] {
  const settings = { labourRate: 42, condition: cond, overheadPct: 9, riskPct: 5, marginPct: margin };
  // equipment is a small part of any of these jobs; the take-off lines share the rest evenly
  const weight = (x: EstLine) => (x.kind === "EQUIPMENT" ? 0.05 : 1);
  const total = lines.reduce((a, x) => a + weight(x), 0);
  return lines.map((x) => {
    const share = (target * weight(x)) / total;
    const one = priceEstimate([x], settings).price || 1;
    const k = share / one;
    const r = (v: number, step = 1) => Math.max(step, Math.round(v / step) * step);
    switch (x.kind) {
      case "SCAFFOLD": return { ...x, count: r((x.count ?? 1) * k) };
      case "INS_PIPE": return { ...x, metres: r((x.metres ?? 1) * k, 10) };
      case "EQUIPMENT": return { ...x, weeks: r((x.weeks ?? 1) * k) };
      case "LUMP": return { ...x, cost: r((x.cost ?? 1) * k, 1000) };
      default: return { ...x, area: r((x.area ?? 1) * k, 10) };
    }
  });
}

export async function seedEstimates(prisma: PrismaClient) {
  const opps = new Map((await prisma.opportunity.findMany({ select: { id: true, number: true } })).map((o) => [o.number, o.id]));
  const contracts = new Set((await prisma.contract.findMany({ select: { id: true } })).map((c) => c.id));
  const now = Date.now();
  for (const e of SEEDS) {
    const lines = scaled(e.lines, e.condition, e.margin, e.target);
    const p = priceEstimate(lines, { labourRate: 42, condition: e.condition, overheadPct: 9, riskPct: 5, marginPct: e.margin });
    const created = new Date(now - e.ageDays * DAY);
    const sent = e.status === "DRAFT" ? null : new Date(created.getTime() + 4 * DAY);
    await prisma.estimate.create({ data: {
      number: e.number, opportunityId: e.opp ? opps.get(e.opp) ?? null : null, contractId: e.contractId && contracts.has(e.contractId) ? e.contractId : null,
      client: e.client, title: e.title, location: e.location, condition: e.condition, lines, marginPct: e.margin,
      costSar: Math.round(p.cost), priceSar: Math.round(p.price), manHours: Math.round(p.manHours), status: e.status,
      sentAt: sent, validUntil: sent ? new Date(sent.getTime() + 30 * DAY) : null, decidedAt: e.status === "WON" || e.status === "LOST" ? new Date(created.getTime() + 21 * DAY) : null,
      lostReason: e.lostReason ?? null, winnerPriceSar: e.winnerPrice ?? null, preparedBy: e.by, createdAt: created,
    } });
  }
}
