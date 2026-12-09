"use client";
// Ticking hire meter: accrued SAR grows by the per-second burn rate while the item is on hire.
import { useEffect, useState } from "react";

export function LiveMeter({ base, perDay, label }: { base: number; perDay: number; label?: string }) {
  const [t0] = useState(() => Date.now());
  const [now, setNow] = useState(t0);
  useEffect(() => {
    if (!perDay) return;
    const h = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(h);
  }, [perDay]);
  const v = base + ((now - t0) / 86_400_000) * perDay;
  return (
    <span className="tabular-nums" aria-label={label}>
      SAR {v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      {perDay > 0 && <span className="ms-1 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500 align-middle" aria-hidden />}
    </span>
  );
}
