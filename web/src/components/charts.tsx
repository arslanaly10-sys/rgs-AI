"use client";
// Small SVG chart kit for the dashboards. Rules (see dataviz method):
// categorical slots in fixed order, status colours only for state (with a text label),
// thin marks with 2px surface gaps, one y-axis, hover tooltip on every mark, legend for
// >= 2 series, and a table view under each chart because several slot colours are below 3:1.
import { useState, type ReactNode } from "react";

import { SERIES, STATUS, TAG } from "@/lib/palette";
export { SERIES, STATUS, TAG };

const fmt = (n: number) => (Math.abs(n) >= 1000 ? n.toLocaleString("en-US", { maximumFractionDigits: 0 }) : n.toLocaleString("en-US", { maximumFractionDigits: 1 }));

function Tip({ x, y, children }: { x: number | string; y: number | string; children: ReactNode }) {
  return (
    <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md border border-line bg-white px-2 py-1 text-xs shadow-md" style={{ left: x, top: y, marginTop: -8 }}>
      {children}
    </div>
  );
}
const Swatch = ({ c }: { c: string }) => <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: c }} />;

export function Legend({ items }: { items: { label: string; color: string; value?: string }[] }) {
  return (
    <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      {items.map((i) => <li key={i.label} className="flex items-center gap-1.5"><Swatch c={i.color} /><span>{i.label}</span>{i.value && <span className="font-medium text-ink tabular">{i.value}</span>}</li>)}
    </ul>
  );
}

function TableView({ head, rows, label }: { head: string[]; rows: (string | number)[][]; label: string }) {
  return (
    <details className="mt-2 text-xs">
      <summary className="cursor-pointer text-muted hover:text-ink">{label}</summary>
      <table className="mt-1 w-full text-start">
        <thead><tr>{head.map((h) => <th key={h} className="border-b border-line px-1 py-0.5 text-start font-medium text-muted">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="border-b border-line/60 px-1 py-0.5 tabular">{typeof c === "number" ? fmt(c) : c}</td>)}</tr>)}</tbody>
      </table>
    </details>
  );
}

// ---------------------------------------------------------------- donut (part-to-whole, <= 6 slices)
export function Donut({ data, center, sub, unit = "", tableLabel = "View as table" }: { data: { label: string; value: number; color: string }[]; center?: string; sub?: string; unit?: string; tableLabel?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const total = data.reduce((a, d) => a + d.value, 0) || 1;
  const R = 70, r = 48, C = 90;
  let a0 = -Math.PI / 2;
  const gap = data.filter((d) => d.value > 0).length > 1 ? 0.025 : 0;
  const arcs = data.map((d) => {
    const span = (d.value / total) * Math.PI * 2;
    const s = a0 + gap / 2, e = a0 + span - gap / 2; a0 += span;
    if (d.value <= 0 || e <= s) return null;
    const large = e - s > Math.PI ? 1 : 0;
    const q = (n: number) => Math.round(n * 100) / 100;
    const p = (rad: number, ang: number) => `${q(C + rad * Math.cos(ang))} ${q(C + rad * Math.sin(ang))}`;
    const path = e - s >= Math.PI * 2 - 0.01
      ? `M ${p(R, 0)} A ${R} ${R} 0 1 1 ${p(R, Math.PI)} A ${R} ${R} 0 1 1 ${p(R, 0)} M ${p(r, 0)} A ${r} ${r} 0 1 0 ${p(r, Math.PI)} A ${r} ${r} 0 1 0 ${p(r, 0)} Z`
      : `M ${p(R, s)} A ${R} ${R} 0 ${large} 1 ${p(R, e)} L ${p(r, e)} A ${r} ${r} 0 ${large} 0 ${p(r, s)} Z`;
    const mid = (s + e) / 2;
    return { path, tx: q(C + (R + 6) * Math.cos(mid)), ty: q(C + (R + 6) * Math.sin(mid)) };
  });
  const h = hover != null ? data[hover] : null;
  return (
    <div>
      <div className="relative mx-auto w-[180px]">
        <svg viewBox="0 0 180 180" className="h-[180px] w-[180px]" role="img" aria-label={data.map((d) => `${d.label} ${d.value}`).join(", ")} onMouseLeave={() => setHover(null)}>
          {arcs.map((a, i) => a && <path data-arc key={i} d={a.path} fill={data[i].color} fillRule="evenodd" opacity={hover == null || hover === i ? 1 : 0.35} onMouseEnter={() => setHover(i)} className="cursor-default transition-opacity" />)}
          <text x={C} y={C - 2} textAnchor="middle" className="fill-ink text-[22px] font-semibold">{h ? fmt(h.value) : center}</text>
          <text x={C} y={C + 16} textAnchor="middle" className="fill-muted text-[10px]">{h ? `${h.label} · ${Math.round((h.value / total) * 100)}%` : sub}</text>
        </svg>
        {h && arcs[hover!] && <Tip x={arcs[hover!]!.tx} y={arcs[hover!]!.ty}><b>{h.label}</b> · {fmt(h.value)}{unit} ({Math.round((h.value / total) * 100)}%)</Tip>}
      </div>
      <Legend items={data.map((d) => ({ label: d.label, color: d.color, value: `${fmt(d.value)}${unit}` }))} />
      <TableView label={tableLabel} head={["", "#", "%"]} rows={data.map((d) => [d.label, d.value, `${Math.round((d.value / total) * 100)}%`])} />
    </div>
  );
}

// ---------------------------------------------------------------- columns (time or category), optional stack
export function Columns({ labels, series, stacked = false, unit = "", height = 180, width = 560, tableLabel = "View as table" }: { labels: string[]; series: { name: string; color: string; values: number[] }[]; stacked?: boolean; unit?: string; height?: number; width?: number; tableLabel?: string }) {
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);
  const totals = labels.map((_, i) => (stacked ? series.reduce((a, s) => a + s.values[i], 0) : Math.max(...series.map((s) => s.values[i]))));
  const max = niceMax(Math.max(1, ...totals));
  const W = width, H = height, L = Math.max(36, fmt(max).length * 6.5 + 10), B = 22, T = 8;
  const band = (W - L) / labels.length;
  const groupW = Math.min(band * 0.7, stacked ? 28 : 14 * series.length + 4);
  const barW = stacked ? groupW : (groupW - (series.length - 1) * 2) / series.length;
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const ticks = [0, max / 2, max];
  const every = Math.ceil(labels.length / Math.max(3, Math.floor((W - L) / 70)));
  return (
    <div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" onMouseLeave={() => setHover(null)}>
          {ticks.map((t) => <g key={t}><line x1={L} x2={W} y1={y(t)} y2={y(t)} stroke="#e7e7e7" /><text x={L - 6} y={y(t) + 3} textAnchor="end" className="fill-muted text-[10px]">{fmt(t)}</text></g>)}
          {labels.map((lab, i) => {
            const cx = L + band * i + band / 2;
            let acc = 0;
            return (
              <g key={lab} onMouseEnter={() => setHover({ i, x: cx, y: y(totals[i]) })}>
                <rect x={L + band * i} y={T} width={band} height={H - T - B} fill="transparent" />
                {series.map((s, k) => {
                  const v = s.values[i]; if (!v) return null;
                  const x = stacked ? cx - groupW / 2 : cx - groupW / 2 + k * (barW + 2);
                  const y0 = stacked ? y(acc + v) : y(v);
                  const hgt = stacked ? y(acc) - y(acc + v) : y(0) - y(v);
                  acc += stacked ? v : 0;
                  const top = !stacked || k === series.findLastIndex((ss) => ss.values[i] > 0);
                  return <path data-bar key={s.name} d={roundTop(x, y0, barW, Math.max(0, hgt - (stacked && k > 0 ? 2 : 0)), top ? 3 : 0)} fill={s.color} opacity={hover == null || hover.i === i ? 1 : 0.45} />;
                })}
                {i % every === 0 && <text x={cx} y={H - 6} textAnchor="middle" className="fill-muted text-[10px]">{lab}</text>}
              </g>
            );
          })}
          <line x1={L} x2={W} y1={y(0)} y2={y(0)} stroke="#c9ced6" />
        </svg>
        {hover && (
          <Tip x={`${(hover.x / W) * 100}%`} y={`${(hover.y / H) * 100}%`}>
            <div className="font-medium">{labels[hover.i]}</div>
            {series.map((s) => <div key={s.name} className="flex items-center gap-1.5"><Swatch c={s.color} />{s.name}: <b className="tabular">{fmt(s.values[hover.i])}{unit}</b></div>)}
          </Tip>
        )}
      </div>
      {series.length > 1 && <Legend items={series.map((s) => ({ label: s.name, color: s.color }))} />}
      <TableView label={tableLabel} head={["", ...series.map((s) => s.name)]} rows={labels.map((l, i) => [l, ...series.map((s) => s.values[i])])} />
    </div>
  );
}

// ---------------------------------------------------------------- lines (change over time, same unit)
export function Lines({ labels, series, unit = "", height = 180, tableLabel = "View as table" }: { labels: string[]; series: { name: string; color: string; values: number[] }[]; unit?: string; height?: number; tableLabel?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 560, H = height, L = 36, R = 10, B = 22, T = 10;
  const max = niceMax(Math.max(1, ...series.flatMap((s) => s.values)));
  const x = (i: number) => L + ((W - L - R) * i) / Math.max(1, labels.length - 1);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const every = Math.ceil(labels.length / 8);
  return (
    <div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
          onMouseMove={(e) => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W; setHover(Math.max(0, Math.min(labels.length - 1, Math.round(((px - L) / (W - L - R)) * (labels.length - 1))))); }}
          onMouseLeave={() => setHover(null)}>
          {[0, max / 2, max].map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#e7e7e7" /><text x={L - 6} y={y(t) + 3} textAnchor="end" className="fill-muted text-[10px]">{fmt(t)}</text></g>)}
          {labels.map((l, i) => i % every === 0 && <text key={i} x={x(i)} y={H - 6} textAnchor="middle" className="fill-muted text-[10px]">{l}</text>)}
          {hover != null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="#9aa5b1" strokeDasharray="3 3" />}
          {series.map((s) => <path data-line key={s.name} d={s.values.map((v, i) => `${i ? "L" : "M"} ${x(i)} ${y(v)}`).join(" ")} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" />)}
          {hover != null && series.map((s) => <circle key={s.name} cx={x(hover)} cy={y(s.values[hover])} r={4} fill={s.color} stroke="#fff" strokeWidth={2} />)}
        </svg>
        {hover != null && (
          <Tip x={`${(x(hover) / W) * 100}%`} y={`${(y(Math.max(...series.map((s) => s.values[hover]))) / H) * 100}%`}>
            <div className="font-medium">{labels[hover]}</div>
            {series.map((s) => <div key={s.name} className="flex items-center gap-1.5"><Swatch c={s.color} />{s.name}: <b className="tabular">{fmt(s.values[hover])}{unit}</b></div>)}
          </Tip>
        )}
      </div>
      {series.length > 1 && <Legend items={series.map((s) => ({ label: s.name, color: s.color }))} />}
      <TableView label={tableLabel} head={["", ...series.map((s) => s.name)]} rows={labels.map((l, i) => [l, ...series.map((s) => s.values[i])])} />
    </div>
  );
}

// ---------------------------------------------------------------- horizontal bars (ranking) with optional stack
export function Bars({ rows, unit = "", prefix = "", stackNames, colors, tableLabel = "View as table" }: { rows: { label: string; values: number[]; note?: string }[]; unit?: string; prefix?: string; stackNames?: string[]; colors: string[]; tableLabel?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const f = (n: number) => `${prefix}${fmt(n)}${unit}`;
  const max = Math.max(1, ...rows.map((r) => r.values.reduce((a, b) => a + b, 0)));
  return (
    <div>
      <ul className="space-y-2" onMouseLeave={() => setHover(null)}>
        {rows.map((r, i) => {
          const tot = r.values.reduce((a, b) => a + b, 0);
          return (
            <li key={r.label} onMouseEnter={() => setHover(i)} className="relative">
              <div className="mb-0.5 flex justify-between text-xs"><span className="text-ink">{r.label}</span><span className="tabular font-medium">{f(tot)}{r.note && <span className="ms-1 font-normal text-muted">{r.note}</span>}</span></div>
              <div className="flex h-2.5 gap-[2px] overflow-hidden rounded-full bg-surface" style={{ width: "100%" }}>
                {r.values.map((v, k) => v > 0 && <div data-fill key={k} style={{ width: `${(v / max) * 100}%`, background: colors[k] }} className={`h-full ${k === r.values.length - 1 || r.values.slice(k + 1).every((x) => !x) ? "rounded-e-full" : ""} ${hover == null || hover === i ? "" : "opacity-50"}`} />)}
              </div>
              {hover === i && stackNames && (
                <div className="absolute end-0 top-full z-10 mt-1 rounded-md border border-line bg-white px-2 py-1 text-xs shadow-md">
                  {stackNames.map((n, k) => <div key={n} className="flex items-center gap-1.5"><Swatch c={colors[k]} />{n}: <b className="tabular">{f(r.values[k])}</b></div>)}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {stackNames && stackNames.length > 1 && <Legend items={stackNames.map((n, k) => ({ label: n, color: colors[k] }))} />}
      <TableView label={tableLabel} head={["", ...(stackNames ?? ["Value"])]} rows={rows.map((r) => [r.label, ...r.values])} />
    </div>
  );
}

// ---------------------------------------------------------------- progress meter (single headline vs target)
export function Meter({ value, target, label, sub, good = true }: { value: number; target?: number; label: string; sub?: string; good?: boolean }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div>
      <div className="flex items-baseline justify-between"><span className="text-xs text-muted">{label}</span><span className="text-lg font-semibold tabular">{Math.round(value)}%</span></div>
      <div className="relative mt-1 h-2.5 rounded-full bg-surface">
        <div data-fill className="h-full rounded-full" style={{ width: `${pct}%`, background: good ? STATUS.good : STATUS.serious }} />
        {target != null && <div className="absolute -top-1 h-4.5 w-0.5 bg-ink" style={{ insetInlineStart: `${target}%` }} title={`target ${target}%`} />}
      </div>
      {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
    </div>
  );
}

function niceMax(v: number) { const p = Math.pow(10, Math.floor(Math.log10(v))); const m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; }
function roundTop(x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0) return "";
  const rr = Math.min(r, w / 2, h);
  return `M ${x} ${y + h} L ${x} ${y + rr} Q ${x} ${y} ${x + rr} ${y} L ${x + w - rr} ${y} Q ${x + w} ${y} ${x + w} ${y + rr} L ${x + w} ${y + h} Z`;
}
