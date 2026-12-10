/* Estimating: take-off quantities to cost to price. Pure functions, shared by the editor (live totals in the
   browser), the server (stored totals) and the tests.

   Cost build-up per line: labour hours × blended hourly cost × the site-condition factor, plus materials, plus
   scaffold hire (our cost of owning the tube and fittings for the weeks it stands), plus transport and equipment.
   Then overhead on direct cost, a risk allowance on that, and the margin on top: price = cost ÷ (1 − margin). */

export const CONDITIONS = {
  STANDARD: { en: "Standard site", ar: "موقع عادي", factor: 1.0 },
  PLANT: { en: "Live plant, permit to work", ar: "مصنع عامل، تصريح عمل", factor: 1.15 },
  RESTRICTED: { en: "Restricted area (H2S, gate pass)", ar: "منطقة مقيدة (H2S، تصريح دخول)", factor: 1.3 },
  TURNAROUND: { en: "Turnaround, day and night shifts", ar: "إيقاف صيانة، ورديات ليل ونهار", factor: 1.25 },
  OFFSHORE: { en: "Offshore platform", ar: "منصة بحرية", factor: 1.45 },
} as const;
export type Condition = keyof typeof CONDITIONS;

export type LineKind = "SCAFFOLD" | "INS_PIPE" | "INS_AREA" | "FIREPROOF" | "WATERPROOF" | "EQUIPMENT" | "LUMP";
export const KINDS: Record<LineKind, { en: string; ar: string; unit: string }> = {
  SCAFFOLD: { en: "Scaffold", ar: "سقالة", unit: "m³" },
  INS_PIPE: { en: "Pipe insulation", ar: "عزل أنابيب", unit: "m²" },
  INS_AREA: { en: "Equipment insulation", ar: "عزل معدات", unit: "m²" },
  FIREPROOF: { en: "Fireproofing", ar: "حماية من الحريق", unit: "m²" },
  WATERPROOF: { en: "Waterproofing", ar: "عزل مائي", unit: "m²" },
  EQUIPMENT: { en: "Equipment hire", ar: "استئجار معدات", unit: "weeks" },
  LUMP: { en: "Lump sum", ar: "مبلغ مقطوع", unit: "lot" },
};

/** One take-off line. Which fields matter depends on the kind; the rest stay 0. */
export type EstLine = {
  kind: LineKind; desc: string;
  // scaffold: length × width × height × count, standing for `weeks`
  l?: number; w?: number; h?: number; count?: number; weeks?: number;
  // pipe insulation: metres of pipe, nominal size (inches), insulation thickness (mm)
  metres?: number; nps?: number; thk?: number;
  // area work: m²
  area?: number;
  // HOT | COLD for insulation, CEM | INT for fireproofing, PU | TORCH for waterproofing, MEWP | CRANE | HOIST for equipment
  system?: string;
  // lump sum cost, SAR
  cost?: number;
};

/** Productivity and cost norms. Labour in man-hours per unit; money in SAR per unit. */
export const NORMS = {
  scaffold: { erect: 0.6, dismantle: 0.25, consumables: 2.5, transport: 2.0, hirePerWeek: 3.8, tallAbove: 20, tallFactor: 1.1 },
  insulation: { HOT: { mh: 1.6, mat: 48 }, COLD: { mh: 3.2, mat: 115 } },
  fireproof: { CEM: { mh: 1.8, mat: 85 }, INT: { mh: 1.2, mat: 310 } },
  waterproof: { PU: { mh: 0.35, mat: 48 }, TORCH: { mh: 0.3, mat: 38 } },
  equipment: { MEWP: 3500, CRANE: 14500, HOIST: 5200 },
} as const;

/** Outside diameter (mm) of a nominal pipe size (inches), ASME B36.10. */
const OD: Record<number, number> = { 0.5: 21.3, 0.75: 26.7, 1: 33.4, 1.5: 48.3, 2: 60.3, 3: 88.9, 4: 114.3, 6: 168.3, 8: 219.1, 10: 273.1, 12: 323.9, 14: 355.6, 16: 406.4, 18: 457, 20: 508, 24: 610 };
export const NPS_SIZES = Object.keys(OD).map(Number).sort((a, b) => a - b);

export type LineCost = { qty: number; unit: string; manHours: number; labour: number; materials: number; hire: number; transport: number; equipment: number; total: number };

export function quantity(x: EstLine): number {
  switch (x.kind) {
    case "SCAFFOLD": return (x.l ?? 0) * (x.w ?? 0) * (x.h ?? 0) * Math.max(1, x.count ?? 1);
    case "INS_PIPE": {
      // outer surface of the finished insulation: π × (OD + 2 × thickness) × length
      const od = OD[x.nps ?? 0] ?? (x.nps ?? 0) * 25.4;
      return Math.PI * ((od + 2 * (x.thk ?? 0)) / 1000) * (x.metres ?? 0);
    }
    case "INS_AREA": case "FIREPROOF": case "WATERPROOF": return x.area ?? 0;
    case "EQUIPMENT": return x.weeks ?? 0;
    case "LUMP": return 1;
  }
}

export function lineCost(x: EstLine, labourRate: number, condition: Condition): LineCost {
  const f = CONDITIONS[condition].factor;
  const qty = quantity(x);
  let manHours = 0, materials = 0, hire = 0, transport = 0, equipment = 0;
  if (x.kind === "SCAFFOLD") {
    const n = NORMS.scaffold;
    manHours = qty * (n.erect + n.dismantle) * ((x.h ?? 0) > n.tallAbove ? n.tallFactor : 1);
    materials = qty * n.consumables;
    transport = qty * n.transport;
    hire = qty * n.hirePerWeek * (x.weeks ?? 0);
  } else if (x.kind === "INS_PIPE" || x.kind === "INS_AREA") {
    const n = NORMS.insulation[x.system === "COLD" ? "COLD" : "HOT"];
    manHours = qty * n.mh * (x.kind === "INS_PIPE" && (x.nps ?? 0) <= 2 ? 1.3 : 1); // small bore is slow
    materials = qty * n.mat;
  } else if (x.kind === "FIREPROOF") {
    const n = NORMS.fireproof[x.system === "INT" ? "INT" : "CEM"];
    manHours = qty * n.mh;
    materials = qty * n.mat;
  } else if (x.kind === "WATERPROOF") {
    const n = NORMS.waterproof[x.system === "TORCH" ? "TORCH" : "PU"];
    manHours = qty * n.mh;
    materials = qty * n.mat;
  } else if (x.kind === "EQUIPMENT") {
    equipment = qty * (NORMS.equipment[(x.system as keyof typeof NORMS.equipment) ?? "MEWP"] ?? NORMS.equipment.MEWP);
  } else {
    materials = x.cost ?? 0;
  }
  manHours *= f;
  const labour = manHours * labourRate;
  return { qty, unit: KINDS[x.kind].unit, manHours, labour, materials, hire, transport, equipment, total: labour + materials + hire + transport + equipment };
}

export type EstSettings = { labourRate: number; condition: Condition; overheadPct: number; riskPct: number; marginPct: number };

export function priceEstimate(lines: EstLine[], s: EstSettings) {
  const costs = lines.map((x) => lineCost(x, s.labourRate, s.condition));
  const sum = (k: keyof LineCost) => costs.reduce((a, c) => a + (c[k] as number), 0);
  const direct = sum("total");
  const overhead = direct * (s.overheadPct / 100);
  const risk = (direct + overhead) * (s.riskPct / 100);
  const cost = direct + overhead + risk;
  const price = s.marginPct < 100 ? cost / (1 - s.marginPct / 100) : cost;
  const manHours = sum("manHours");
  return {
    costs, direct, overhead, risk, cost, price, margin: price - cost, manHours,
    split: { labour: sum("labour"), materials: sum("materials"), hire: sum("hire"), transport: sum("transport"), equipment: sum("equipment") },
    /** 10-hour shifts for a crew of 8 */
    crewDays: manHours / 80,
  };
}

/** The client's own rate card price for the same take-off, where the card covers the line. Null when it does not. */
export function rateCardPrice(x: EstLine, rates: Record<string, number>): number | null {
  const q = quantity(x);
  const r = (code: string) => rates[code];
  if (x.kind === "SCAFFOLD") {
    if (r("SCF-ERECT") && r("SCF-DISM")) return q * (r("SCF-ERECT") + r("SCF-DISM") + (r("SCF-HIRE") ?? 0) * (x.weeks ?? 0));
    if (r("SCF-FACADE")) return q * (r("SCF-FACADE") + (r("SCF-HIRE") ?? 0) * (x.weeks ?? 0));
    return null;
  }
  if (x.kind === "INS_PIPE" || x.kind === "INS_AREA") { const v = r(x.system === "COLD" ? "INS-COLD" : "INS-HOT"); return v ? q * v : null; }
  if (x.kind === "FIREPROOF") { const v = r(x.system === "INT" ? "PFP-INT" : "PFP-CEM"); return v ? q * v : null; }
  if (x.kind === "WATERPROOF") { const v = x.system === "TORCH" ? r("WPF-TORCH") : r("WPF-PU") ?? r("WPF-PU-ROOF"); return v ? q * v : null; }
  return null;
}

/** Clean a line that came from the browser: known kind, finite non-negative numbers, short text. */
export function sanitizeLine(raw: unknown): EstLine | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.kind !== "string" || !(o.kind in KINDS)) return null;
  const num = (k: string, max = 1e7) => { const v = Number(o[k]); return Number.isFinite(v) && v >= 0 ? Math.min(v, max) : 0; };
  return {
    kind: o.kind as LineKind, desc: String(o.desc ?? "").slice(0, 160),
    l: num("l", 1000), w: num("w", 1000), h: num("h", 200), count: Math.max(1, Math.round(num("count", 500))), weeks: num("weeks", 260),
    metres: num("metres", 1e6), nps: num("nps", 48), thk: num("thk", 300), area: num("area", 1e6),
    system: typeof o.system === "string" ? o.system.slice(0, 12) : "", cost: num("cost", 1e8),
  };
}
