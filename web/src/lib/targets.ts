// The owner's scorecard: ten figures the portal already works out, each against a target the owner sets.
// Green at or past the target, amber within a band the owner also sets, red beyond it.
export type Dir = "up" | "down";
export type Unit = "pct" | "sar" | "count" | "rate";
export type Metric = { key: string; en: string; ar: string; why: string; whyAr: string; unit: Unit; dir: Dir; href: string; target: number; amberBy: number };

export const METRICS: Metric[] = [
  { key: "tags", en: "Valid tags on scaffolds in use", ar: "بطاقات سارية على السقالات المستخدمة", why: "Share of scaffolds in use with a tag in date and no re-inspection due.", whyAr: "نسبة السقالات المستخدمة ببطاقة سارية ودون فحص مستحق.", unit: "pct", dir: "up", href: "/scaffolds", target: 98, amberBy: 3 },
  { key: "trir", en: "Recordable injury rate (TRIR)", ar: "معدل الإصابات المسجلة", why: "Recordable injuries per 200,000 hours worked, last 12 months.", whyAr: "الإصابات المسجلة لكل 200 ألف ساعة عمل، آخر 12 شهراً.", unit: "rate", dir: "down", href: "/hse", target: 0.5, amberBy: 0.25 },
  { key: "capa", en: "Overdue safety actions", ar: "إجراءات سلامة متأخرة", why: "Corrective actions from incidents past their due date.", whyAr: "إجراءات تصحيحية من الحوادث تجاوزت موعدها.", unit: "count", dir: "down", href: "/hse", target: 0, amberBy: 2 },
  { key: "margin", en: "Forecast margin, all contracts", ar: "الهامش المتوقع، كل العقود", why: "Margin at completion across every contract, from cost to date and the overrun on each cost line.", whyAr: "الهامش عند الإنجاز لكل العقود، من التكلفة حتى الآن وتجاوز كل بند.", unit: "pct", dir: "up", href: "/profit", target: 18, amberBy: 3 },
  { key: "overdue", en: "Money owed and overdue", ar: "مستحقات متأخرة", why: "Claims past their payment terms and still unpaid.", whyAr: "مستخلصات تجاوزت شروط الدفع ولم تُسدد.", unit: "sar", dir: "down", href: "/profit", target: 500_000, amberBy: 500_000 },
  { key: "cashLow", en: "Lowest cash in the next 12 weeks", ar: "أدنى رصيد نقدي خلال 12 أسبوعاً", why: "The lowest point of the 12-week cash forecast.", whyAr: "أدنى نقطة في توقعات النقد لـ12 أسبوعاً.", unit: "sar", dir: "up", href: "/profit", target: 2_000_000, amberBy: 1_000_000 },
  { key: "loss", en: "Stock loss found at counts", ar: "فاقد المخزون عند الجرد", why: "Value of material counted short against what the books expect.", whyAr: "قيمة المواد الناقصة في الجرد عن المتوقع.", unit: "sar", dir: "down", href: "/materials", target: 50_000, amberBy: 50_000 },
  { key: "winRate", en: "Quotes won, last 6 months", ar: "العروض الفائزة، آخر 6 أشهر", why: "Won quotes out of all quotes decided in the last 180 days.", whyAr: "العروض الفائزة من كل العروض المحسومة في آخر 180 يوماً.", unit: "pct", dir: "up", href: "/estimates", target: 35, amberBy: 10 },
  { key: "saudi", en: "Saudi share of the workforce", ar: "نسبة السعوديين في القوى العاملة", why: "Saudi nationals among active workers, for Nitaqat.", whyAr: "المواطنون السعوديون بين العمال النشطين، لنطاقات.", unit: "pct", dir: "up", href: "/workforce", target: 30, amberBy: 5 },
  { key: "designs", en: "Designs waiting over 3 days", ar: "تصاميم تنتظر أكثر من 3 أيام", why: "Submitted scaffold designs with no decision after 3 days.", whyAr: "تصاميم سقالات مقدمة دون قرار بعد 3 أيام.", unit: "count", dir: "down", href: "/designs", target: 0, amberBy: 1 },
];

export type Status = "GREEN" | "AMBER" | "RED";
/** How far short of the target (0 when met), in the metric's own unit. */
export const shortBy = (value: number, target: number, dir: Dir) => Math.max(0, dir === "up" ? target - value : value - target);
export function status(value: number, target: number, dir: Dir, amberBy: number): Status {
  const gap = shortBy(value, target, dir);
  return gap <= 1e-9 ? "GREEN" : gap <= amberBy + 1e-9 ? "AMBER" : "RED";
}

export function fmt(v: number, unit: Unit, ar = false): string {
  if (unit === "pct") return `${Math.round(v * 10) / 10}%`;
  if (unit === "rate") return v.toFixed(2);
  if (unit === "count") return String(Math.round(v));
  const a = Math.abs(v), s = v < 0 ? "-" : "";
  const n = a >= 1e6 ? `${(a / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, "")}${ar ? " مليون" : "m"}` : a >= 1e3 ? `${Math.round(a / 1e3)}${ar ? " ألف" : "k"}` : String(Math.round(a));
  return ar ? `${s}${n} ريال` : `SAR ${s}${n}`;
}

/** "2.1 points under", "SAR 120k over": the gap in plain words, or null when on target. */
export function gapText(value: number, target: number, m: Pick<Metric, "unit" | "dir">, ar = false): string | null {
  const g = shortBy(value, target, m.dir);
  if (g <= 1e-9) return null;
  const amount = m.unit === "pct" ? `${Math.round(g * 10) / 10} ${ar ? "نقطة" : g === 1 ? "point" : "points"}` : fmt(g, m.unit, ar);
  return ar ? `${m.dir === "up" ? "أقل من الهدف بـ" : "أعلى من الهدف بـ"} ${amount}` : `${amount} ${m.dir === "up" ? "under" : "over"} target`;
}

/** Parse what the owner typed: numbers with commas, a trailing %, or k and m for thousands and millions. */
export function parseAmount(raw: string): number | null {
  const s = raw.trim().toLowerCase().replace(/,/g, "").replace(/^sar\s*/, "").replace(/%$/, "");
  const m = s.match(/^(-?\d+(?:\.\d+)?)\s*(k|m)?$/);
  if (!m) return null;
  return Number(m[1]) * (m[2] === "k" ? 1e3 : m[2] === "m" ? 1e6 : 1);
}

/** Who may set targets: the administrator and RGS managers, which includes the general manager. */
export const TARGET_SETTERS = ["ADMIN", "RGS_MANAGER"];

export const STATUS_LABEL: Record<Status, { en: string; ar: string; tone: "good" | "warn" | "bad" }> = {
  GREEN: { en: "On target", ar: "على الهدف", tone: "good" },
  AMBER: { en: "Close", ar: "قريب", tone: "warn" },
  RED: { en: "Off target", ar: "بعيد عن الهدف", tone: "bad" },
};
