// Rental meter maths shared by the equipment page, the statement and tests.
export const DAY = 86_400_000;
export type HireItem = { dayRateSar: number; onHireFrom: Date | null; offHireAt: Date | null; status: string; chargeable: boolean };

/** Hire days counted from on-hire to off-hire (or now). Part days are counted as fractions so the meter can tick. */
export function hireDays(e: HireItem, now = new Date()) {
  if (!e.onHireFrom) return 0;
  const end = e.offHireAt && e.offHireAt < now ? e.offHireAt : now;
  return Math.max(0, (end.getTime() - e.onHireFrom.getTime()) / DAY);
}
/** Accrued cost to date. Breakdown days are never charged; standby is charged at 50 % (typical rental terms). */
export function accrued(e: HireItem, now = new Date()) {
  const d = hireDays(e, now);
  const factor = e.status === "BREAKDOWN" ? 0 : e.status === "STANDBY" ? 0.5 : 1;
  return Math.round(d * e.dayRateSar * factor);
}
export const burnPerDay = (e: HireItem) => (e.status === "ON_HIRE" ? e.dayRateSar : e.status === "STANDBY" ? e.dayRateSar / 2 : 0);
export function tpiState(expiry: Date, now = new Date()): "EXPIRED" | "DUE" | "OK" {
  const d = (expiry.getTime() - now.getTime()) / DAY;
  return d < 0 ? "EXPIRED" : d <= 14 ? "DUE" : "OK";
}
/** Days a milestone slipped (forecast or actual vs plan). Positive = late. */
export const slipDays = (m: { plannedAt: Date; forecastAt: Date; actualAt: Date | null }) => Math.round(((m.actualAt ?? m.forecastAt).getTime() - m.plannedAt.getTime()) / DAY);
