// Scaffold design rules: which scaffolds need an engineered design, and whether a scaffold may be erected or
// stay standing on the design it has. Pure, shared by the register, the scaffold page, the actions and tests.

export const DAY = 86_400_000;

/** RGS thresholds for an engineered design, set to meet the client's scaffold standard. Change them to match the procedure. */
export const RULES = {
  TALL_M: 20,
  MOBILE_TALL_M: 12,
  OFFSHORE_TALL_M: 10,
  /** above heavy duty (3.0 kN/m²), i.e. special duty */
  HEAVY_KN: 3.0,
  /** a design covers the scaffold if it is no more than this much taller */
  HEIGHT_TOLERANCE_M: 0.5,
  /** an engineer licence this close to expiry is flagged */
  LICENCE_WARN_DAYS: 30,
  /** a design waiting longer than this is holding work up */
  SLOW_DAYS: 3,
};

export const LOADS = ["Light duty (1.5 kN/m²)", "Medium duty (2.0 kN/m²)", "Heavy duty (3.0 kN/m²)", "Special duty (4.5 kN/m²)"];
export const TYPES = ["BASE_SUPPORTED", "MOBILE", "UNDERHUNG"];

export type Reason = "HANGING" | "HEAVY" | "TALL" | "MOBILE_TALL" | "OFFSHORE_WIND";
export const REASON: Record<Reason, { en: string; ar: string }> = {
  HANGING: { en: "hanging (underhung)", ar: "معلقة" },
  HEAVY: { en: `special duty, over ${RULES.HEAVY_KN.toFixed(1)} kN/m²`, ar: `حمل خاص، أكثر من ${RULES.HEAVY_KN.toFixed(1)} كن/م²` },
  TALL: { en: `over ${RULES.TALL_M} m`, ar: `أعلى من ${RULES.TALL_M} م` },
  MOBILE_TALL: { en: `mobile tower over ${RULES.MOBILE_TALL_M} m`, ar: `برج متحرك أعلى من ${RULES.MOBILE_TALL_M} م` },
  OFFSHORE_WIND: { en: `offshore over ${RULES.OFFSHORE_TALL_M} m, wind load`, ar: `بحري أعلى من ${RULES.OFFSHORE_TALL_M} م، حمل الرياح` },
};

/** kN/m² from a load-class label such as "Heavy duty (3.0 kN/m²)". */
export function loadKn(loadClass: string) {
  const m = /([\d.]+)\s*kN/i.exec(loadClass);
  return m ? Number(m[1]) : 0;
}

export type Shape = { type: string; heightM: number; loadClass: string };

/** Engineered or standard, and why. */
export function designNeeds(sc: Shape, offshore: boolean): { category: "STANDARD" | "ENGINEERED"; reasons: Reason[] } {
  const r: Reason[] = [];
  if (sc.type === "UNDERHUNG") r.push("HANGING");
  if (loadKn(sc.loadClass) > RULES.HEAVY_KN) r.push("HEAVY");
  if (sc.heightM > RULES.TALL_M) r.push("TALL");
  else if (sc.type === "MOBILE" && sc.heightM > RULES.MOBILE_TALL_M) r.push("MOBILE_TALL");
  if (offshore && sc.heightM > RULES.OFFSHORE_TALL_M && !r.includes("TALL")) r.push("OFFSHORE_WIND");
  return { category: r.length ? "ENGINEERED" : "STANDARD", reasons: r };
}

export type Design = { rev: string; category: string; status: string; heightM: number; loadClass: string; type: string; engineerId: string | null; submittedAt: Date; decidedAt: Date | null };
export type Problem = { code: "NO_DESIGN" | "WAITING" | "REJECTED" | "NEEDS_ENGINEER" | "TOO_TALL" | "TOO_HEAVY" | "TYPE_CHANGED"; en: string; ar: string };

/** Revisions newest first: rev B before rev A. */
export const newestFirst = <T extends { rev: string }>(ds: T[]) => [...ds].sort((a, b) => b.rev.localeCompare(a.rev));
export const nextRev = (ds: { rev: string }[]) => (ds.length ? String.fromCharCode(Math.max(...ds.map((d) => d.rev.charCodeAt(0))) + 1) : "A");

/**
 * What stops this scaffold being erected, or standing, on the design it has. Null when the latest revision is
 * approved, of the right category, and covers the scaffold's height, load and type.
 */
export function designProblem(sc: Shape, designs: Design[], offshore: boolean): Problem | null {
  const [latest] = newestFirst(designs);
  if (!latest) return { code: "NO_DESIGN", en: "No design on file", ar: "لا يوجد تصميم مسجل" };
  if (latest.status === "SUBMITTED") return { code: "WAITING", en: `Rev ${latest.rev} is waiting for approval`, ar: `المراجعة ${latest.rev} بانتظار الاعتماد` };
  if (latest.status === "REJECTED") return { code: "REJECTED", en: `Rev ${latest.rev} was rejected; a new revision is needed`, ar: `رُفضت المراجعة ${latest.rev}؛ يلزم إصدار مراجعة جديدة` };
  const need = designNeeds(sc, offshore);
  if (need.category === "ENGINEERED" && (latest.category !== "ENGINEERED" || !latest.engineerId)) {
    return { code: "NEEDS_ENGINEER", en: `Needs an engineered design (${need.reasons.map((r) => REASON[r].en).join(", ")}); rev ${latest.rev} is a standard one`, ar: `يحتاج تصميماً هندسياً (${need.reasons.map((r) => REASON[r].ar).join("، ")})؛ المراجعة ${latest.rev} قياسية` };
  }
  if (sc.heightM > latest.heightM + RULES.HEIGHT_TOLERANCE_M) return { code: "TOO_TALL", en: `${sc.heightM} m high, rev ${latest.rev} covers ${latest.heightM} m`, ar: `الارتفاع ${sc.heightM} م والمراجعة ${latest.rev} تغطي ${latest.heightM} م` };
  if (loadKn(sc.loadClass) > loadKn(latest.loadClass)) return { code: "TOO_HEAVY", en: `Load ${sc.loadClass}, rev ${latest.rev} covers ${latest.loadClass}`, ar: `الحمل ${sc.loadClass} والمراجعة ${latest.rev} تغطي ${latest.loadClass}` };
  if (sc.type !== latest.type) return { code: "TYPE_CHANGED", en: `Built as ${sc.type.toLowerCase().replace("_", " ")}, rev ${latest.rev} is for ${latest.type.toLowerCase().replace("_", " ")}`, ar: `نوع السقالة تغير عن المراجعة ${latest.rev}` };
  return null;
}

export type Engineer = { id: string; sceExpiry: Date };
export const licenceDays = (e: Engineer, now = new Date()) => Math.floor((e.sceExpiry.getTime() - now.getTime()) / DAY);
export const licenceValid = (e: Engineer, now = new Date()) => e.sceExpiry.getTime() > now.getTime();

/** Days from submission to decision, or to now while waiting. */
export const waitDays = (d: { submittedAt: Date; decidedAt: Date | null }, now = new Date()) => ((d.decidedAt ?? now).getTime() - d.submittedAt.getTime()) / DAY;

export function median(xs: number[]) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
