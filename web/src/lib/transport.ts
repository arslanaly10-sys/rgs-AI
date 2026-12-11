// Transport rules, kept pure so they can be unit-tested: truck documents, load weight, delivery shortages.

const DAY = 86_400_000;

/** Weight of one piece, in kg, for the demo item list (typical figures for these components). */
export const WEIGHT_KG: Record<string, number> = {
  "RB-STD-200": 9.5, "RB-STD-300": 14, "RB-LED-157": 6.5, "RB-LED-257": 10, "R70-DIA-257": 11,
  "TB-600": 26, "TB-300": 13, "CP-DBL": 1.1, "CP-SWV": 1.3, "BD-390": 20, "BP-STD": 1.5, "TO-BRD": 9,
};

export const VEHICLE_KIND: Record<string, { en: string; ar: string }> = {
  FLATBED: { en: "Flatbed truck", ar: "شاحنة مسطحة" },
  TRAILER: { en: "12 m trailer", ar: "مقطورة 12 م" },
  HIAB: { en: "Truck with crane (Hiab)", ar: "شاحنة برافعة (هياب)" },
  PICKUP: { en: "Pickup", ar: "بيك أب" },
};

export const VEHICLE_STATUS: Record<string, { en: string; ar: string; tone: "good" | "info" | "bad" }> = {
  AVAILABLE: { en: "Available", ar: "متاحة", tone: "good" },
  ON_ROAD: { en: "On the road", ar: "على الطريق", tone: "info" },
  WORKSHOP: { en: "In the workshop", ar: "في الورشة", tone: "bad" },
};

export const TRIP_STATUS: Record<string, { en: string; ar: string; tone: "info" | "good" | "warn" }> = {
  ON_ROAD: { en: "On the road", ar: "على الطريق", tone: "info" },
  DELIVERED: { en: "Delivered", ar: "تم التسليم", tone: "good" },
  SHORT: { en: "Delivered short", ar: "سُلّمت ناقصة", tone: "warn" },
};

export type DocState = "OK" | "DUE" | "EXPIRED" | "NONE";

/** A document is due when it expires within 14 days. */
export function docState(expiry: Date | null | undefined, now = new Date()): DocState {
  if (!expiry) return "NONE";
  const left = expiry.getTime() - now.getTime();
  return left < 0 ? "EXPIRED" : left < 14 * DAY ? "DUE" : "OK";
}

export type Problem = { en: string; ar: string };

/**
 * Why this truck cannot go on this run, if anything stops it. Expired registration stops every run;
 * an Aramco site needs a valid vehicle entry pass; it must not be out on another run or in the workshop;
 * and the load must fit.
 */
export function tripBlockers(
  v: { plate: string; status: string; capacityKg: number; istimaraExpiry: Date; sitePassExpiry: Date | null },
  opts: { aramcoSite: boolean; loadKg: number; now?: Date },
): Problem[] {
  const now = opts.now ?? new Date();
  const out: Problem[] = [];
  if (v.status === "ON_ROAD") out.push({ en: `${v.plate} is already out on a run.`, ar: `${v.plate} في رحلة أخرى الآن.` });
  if (v.status === "WORKSHOP") out.push({ en: `${v.plate} is in the workshop.`, ar: `${v.plate} في الورشة.` });
  if (docState(v.istimaraExpiry, now) === "EXPIRED") out.push({ en: `${v.plate} registration (istimara) has expired. Renew it first.`, ar: `انتهت استمارة ${v.plate}. جدّدها أولاً.` });
  if (opts.aramcoSite) {
    const p = docState(v.sitePassExpiry, now);
    if (p === "EXPIRED" || p === "NONE") out.push({ en: `${v.plate} has no valid Aramco vehicle entry pass, so the gate will turn it back.`, ar: `لا يحمل ${v.plate} تصريح دخول مركبات أرامكو ساري، وسترده البوابة.` });
  }
  if (opts.loadKg > v.capacityKg) out.push({ en: `The load is ${fmtKg(opts.loadKg)}, over the ${fmtKg(v.capacityKg)} this truck can carry. Split it or use a bigger truck.`, ar: `الحمولة ${fmtKg(opts.loadKg, true)}، أكثر من ${fmtKg(v.capacityKg, true)} التي تحملها هذه الشاحنة. قسّمها أو استخدم شاحنة أكبر.` });
  return out;
}

export const loadKg = (lines: { qty: number; weightKg: number }[]) => Math.round(lines.reduce((a, l) => a + l.qty * l.weightKg, 0));

export const fmtKg = (kg: number, ar = false) => (kg >= 1000 ? `${(Math.round(kg / 100) / 10).toLocaleString("en-US")} ${ar ? "طن" : "t"}` : `${Math.round(kg)} ${ar ? "كغ" : "kg"}`);

/** Lines of a delivery note as typed in the plan form: item and quantity pairs, blanks skipped, same item merged. */
export function parseLoad(pairs: [string, string][]): { itemId: string; qty: number }[] | null {
  const m = new Map<string, number>();
  for (const [itemId, raw] of pairs) {
    if (!itemId || !raw.trim()) continue;
    const q = Number(raw);
    if (!Number.isInteger(q) || q <= 0 || q > 100_000) return null;
    m.set(itemId, (m.get(itemId) ?? 0) + q);
  }
  return m.size ? [...m].map(([itemId, qty]) => ({ itemId, qty })) : null;
}

/** Received quantities on a delivery note: each between 0 and what was sent. */
export function shortages(lines: { qty: number; received: number }[]) {
  const short = lines.reduce((a, l) => a + Math.max(0, l.qty - l.received), 0);
  return { short, ok: lines.every((l) => Number.isInteger(l.received) && l.received >= 0 && l.received <= l.qty) };
}
