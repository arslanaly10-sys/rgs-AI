// Document and NCR numbering rules, kept pure so they can be unit-tested.

/** Next number in a sequential series, ignoring other series that share the prefix (e.g. agent NCRs "A0001"). */
export function nextSeq(prefix: string, taken: string[], width = 4): string {
  const max = Math.max(0, ...taken.filter((t) => t.startsWith(prefix)).map((t) => t.slice(prefix.length)).filter((x) => /^\d+$/.test(x)).map(Number));
  return `${prefix}${String(max + 1).padStart(width, "0")}`;
}

/** Next revision: 0 → 1, A → B, anything else gets a suffix. */
export function nextRev(r: string): string {
  if (/^\d+$/.test(r)) return String(Number(r) + 1);
  if (/^[A-Y]$/.test(r)) return String.fromCharCode(r.charCodeAt(0) + 1);
  return `${r}1`;
}
