// Training matrix (required certificates by trade) and Nitaqat-style Saudization banding.
// Nitaqat bands depend on the activity code and entity size on Qiwa; the bands below are an
// illustrative configuration for a large construction-services entity, editable per contract.
export const TRADE_REQ: Record<string, string[]> = {
  SCAFFOLD_FOREMAN: ["WORK_AT_HEIGHT", "H2S", "SCAFFOLDER_L3", "PERMIT_RECEIVER"],
  SCAFFOLDER: ["WORK_AT_HEIGHT", "H2S", "SCAFFOLDER_L1"],
  INSULATOR: ["WORK_AT_HEIGHT", "H2S", "INSULATION_TECH"],
  FIREPROOFING_APPLICATOR: ["WORK_AT_HEIGHT", "H2S", "PFP_APPLICATOR"],
  WATERPROOFING_APPLICATOR: ["WORK_AT_HEIGHT", "H2S", "HOT_WORK_SAFETY"],
  HELPER: ["WORK_AT_HEIGHT", "H2S"],
  RIGGER: ["WORK_AT_HEIGHT", "H2S", "RIGGER_L2"],
};
export const TRADE_LABEL: Record<string, { en: string; ar: string }> = {
  SCAFFOLD_FOREMAN: { en: "Scaffold foreman", ar: "رئيس عمال سقالات" },
  SCAFFOLDER: { en: "Scaffolder", ar: "مركّب سقالات" },
  INSULATOR: { en: "Insulator", ar: "فني عزل" },
  FIREPROOFING_APPLICATOR: { en: "Fireproofing applicator", ar: "فني مقاومة حريق" },
  WATERPROOFING_APPLICATOR: { en: "Waterproofing applicator", ar: "فني عزل مائي" },
  HELPER: { en: "Helper", ar: "مساعد" },
  RIGGER: { en: "Rigger", ar: "فني رفع" },
};
export const MATRIX_CERTS = ["WORK_AT_HEIGHT", "H2S", "SCAFFOLDER_L1", "SCAFFOLDER_L3", "PERMIT_RECEIVER", "INSULATION_TECH", "PFP_APPLICATOR", "HOT_WORK_SAFETY", "RIGGER_L2", "CSE", "OFFSHORE_BOSIET"];

/** Higher scaffolder levels satisfy lower ones. */
export function holds(have: { type: string; expiresAt: Date }[], req: string, now = Date.now()) {
  const ok = (t: string) => have.some((c) => c.type === t && c.expiresAt.getTime() > now);
  if (req === "SCAFFOLDER_L1") return ok("SCAFFOLDER_L1") || ok("SCAFFOLDER_L2") || ok("SCAFFOLDER_L3");
  if (req === "SCAFFOLDER_L2") return ok("SCAFFOLDER_L2") || ok("SCAFFOLDER_L3");
  return ok(req);
}

export const NITAQAT_BANDS = [
  { band: "Red", en: "Red", ar: "أحمر", min: 0, color: "#d63b3b" },
  { band: "Low green", en: "Low green", ar: "أخضر منخفض", min: 0.12, color: "#7cc576" },
  { band: "Mid green", en: "Mid green", ar: "أخضر متوسط", min: 0.2, color: "#3ea55a" },
  { band: "High green", en: "High green", ar: "أخضر مرتفع", min: 0.28, color: "#1f9d55" },
  { band: "Platinum", en: "Platinum", ar: "بلاتيني", min: 0.38, color: "#6a7a8c" },
];
export function nitaqat(saudi: number, total: number) {
  const pct = total ? saudi / total : 0;
  const idx = NITAQAT_BANDS.reduce((acc, b, i) => (pct >= b.min ? i : acc), 0);
  const next = NITAQAT_BANDS[idx + 1];
  const needForNext = next ? Math.max(0, Math.ceil(next.min * total - saudi) + 0) : 0;
  return { pct, band: NITAQAT_BANDS[idx], next, needForNext };
}
