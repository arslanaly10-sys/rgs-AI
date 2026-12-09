// Number parsing for the count-up animation (components/Motion.tsx). Pure, so it is unit-tested.
const NUM = /-?\d[\d,]*(?:\.\d+)?/;

/** Split "SAR 1,250.5k" into prefix, number, suffix and the formatting the number used. */
export function parseCount(text: string): { pre: string; value: number; post: string; decimals: number; grouped: boolean } | null {
  const m = NUM.exec(text);
  if (!m) return null;
  const raw = m[0];
  const value = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(value) || value === 0) return null;
  const dot = raw.indexOf(".");
  return { pre: text.slice(0, m.index), value, post: text.slice(m.index + raw.length), decimals: dot < 0 ? 0 : raw.length - dot - 1, grouped: raw.includes(",") };
}

export function formatCount(n: number, decimals: number, grouped: boolean): string {
  return n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: grouped });
}

