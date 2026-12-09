// Building blocks for the home dashboards: a health panel with the one number that matters,
// a ranked "needs you today" list, site tiles and quick actions. Server components; the
// trend chart inside is the client-side Trend from charts.tsx.
import Link from "next/link";
import clsx from "clsx";
import type { ReactNode } from "react";
import { ArrowRight, CheckCircle2, ChevronRight } from "lucide-react";
import { Trend } from "@/components/charts";

export type Tone = "critical" | "warn" | "info" | "good";
const DOT: Record<Tone, string> = { critical: "bg-tred", warn: "bg-tyellow", info: "bg-brand", good: "bg-tgreen" };
const COUNT: Record<Tone, string> = {
  critical: "bg-red-50 text-tred-ink ring-red-200",
  warn: "bg-amber-50 text-amber-800 ring-amber-200",
  info: "bg-slate-50 text-brand ring-slate-200",
  good: "bg-emerald-50 text-tgreen-strong ring-emerald-200",
};

/** Time-of-day greeting in Riyadh time (the server runs with TZ=Asia/Riyadh, but do not rely on it). */
export function greeting(ar: boolean, now = new Date()) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Riyadh" }).format(now));
  if (ar) return h < 12 ? "صباح الخير" : "مساء الخير";
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export function QuickActions({ items }: { items: { href: string; label: string; icon: ReactNode; primary?: boolean }[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((a) => (
        <Link
          key={a.href}
          href={a.href}
          className={clsx(
            "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors",
            a.primary ? "bg-brand text-white hover:bg-brand/90" : "bg-white text-ink ring-1 ring-line hover:ring-brand/40",
          )}
        >
          {a.icon}
          {a.label}
        </Link>
      ))}
    </div>
  );
}

export type Segment = { label: string; value: number; color: string };

/** Headline number, what it is made of (one stacked bar with a labelled legend) and its recent trend. */
export function HealthPanel({
  eyebrow, value, tone, caption, segments, trend, href, linkLabel, tableLabel,
}: {
  eyebrow: string; value: string; tone: "good" | "warn" | "bad"; caption: string;
  segments: Segment[]; trend?: { name: string; labels: string[]; values: number[]; note?: string };
  href: string; linkLabel: string; tableLabel: string;
}) {
  const total = segments.reduce((a, s) => a + s.value, 0) || 1;
  return (
    <section data-anim="card" className="rounded-xl border border-line bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="text-sm font-medium text-muted">{eyebrow}</div>
        <Link href={href} className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline">{linkLabel}<ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" /></Link>
      </div>
      <div className="mt-1 flex flex-wrap items-end gap-x-3 gap-y-1">
        <div data-count className={clsx("tabular text-5xl font-semibold tracking-tight", { "text-tgreen": tone === "good", "text-tyellow-ink": tone === "warn", "text-tred": tone === "bad" })}>{value}</div>
        <div className="pb-1.5 text-sm text-muted">{caption}</div>
      </div>
      {/* Part-to-whole: one bar, 2px surface gaps, every segment named in the legend with its count. */}
      <div className="mt-4 flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full" role="img" aria-label={segments.map((s) => `${s.label}: ${s.value}`).join(", ")}>
        {segments.filter((s) => s.value > 0).map((s) => (
          <div key={s.label} data-fill className="h-full first:rounded-s-full last:rounded-e-full" style={{ width: `${(s.value / total) * 100}%`, background: s.color }} title={`${s.label}: ${s.value}`} />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />{s.label}<span className="tabular font-medium text-ink">{s.value}</span></li>
        ))}
      </ul>
      {trend && (
        <div className="mt-5 border-t border-line pt-4">
          <div className="mb-1 flex items-baseline justify-between gap-2">
            <div className="text-xs font-medium text-muted">{trend.name}</div>
            {trend.note && <div className="text-xs text-muted">{trend.note}</div>}
          </div>
          <Trend name={trend.name} labels={trend.labels} values={trend.values} tableLabel={tableLabel} />
        </div>
      )}
    </section>
  );
}

export type TriageItem = { label: string; sub?: string; count: number; tone: Tone; href: string };

/** What to act on, most urgent first. Items with a zero count drop out; an empty list says so. */
export function Triage({ title, items, clear }: { title: string; items: TriageItem[]; clear: string }) {
  const order: Tone[] = ["critical", "warn", "info", "good"];
  const live = items.filter((i) => i.count > 0).sort((a, b) => order.indexOf(a.tone) - order.indexOf(b.tone));
  return (
    <section data-anim="card" className="rounded-xl border border-line bg-white p-5">
      <h2 className="text-sm font-semibold text-ink">{title}</h2>
      {live.length === 0 ? (
        <div className="mt-6 flex flex-col items-center gap-2 py-6 text-center text-sm text-muted"><CheckCircle2 className="h-6 w-6 text-tgreen" />{clear}</div>
      ) : (
        <ul className="mt-3 -mx-2">
          {live.map((i) => (
            <li key={i.label}>
              <Link href={i.href} className="group flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-surface">
                <span className={clsx("h-2 w-2 shrink-0 rounded-full", DOT[i.tone])} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-ink">{i.label}</span>
                  {i.sub && <span className="block truncate text-xs text-muted">{i.sub}</span>}
                </span>
                <span className={clsx("tabular min-w-8 rounded-full px-2 py-0.5 text-center text-xs font-semibold ring-1", COUNT[i.tone])}>{i.count}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted opacity-0 transition-opacity group-hover:opacity-100 rtl:rotate-180" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** One site at a glance: tag status bar, scaffolds and crew, and whether anything needs attention. */
export function SiteTile({
  href, code, name, client, offshore, segments, stats, issue, ok,
}: {
  href: string; code: string; name: string; client?: string; offshore?: string;
  segments: Segment[]; stats: { label: string; value: number | string }[]; issue?: string; ok: string;
}) {
  const total = segments.reduce((a, s) => a + s.value, 0) || 1;
  return (
    <Link data-anim="item" href={href} className="group block rounded-xl border border-line bg-white p-4 transition-colors hover:border-brand/40">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2"><span className="font-mono text-sm font-semibold text-brand">{code}</span>{offshore && <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-700">{offshore}</span>}</div>
          <div className="truncate text-sm text-ink">{name}</div>
          {client && <div className="truncate text-xs text-muted">{client}</div>}
        </div>
        {issue
          ? <span className="shrink-0 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-tred-ink ring-1 ring-red-200">{issue}</span>
          : <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-tgreen-strong ring-1 ring-emerald-200">{ok}</span>}
      </div>
      <div className="mt-3 flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full bg-surface" role="img" aria-label={segments.map((s) => `${s.label}: ${s.value}`).join(", ")}>
        {segments.filter((s) => s.value > 0).map((s) => <div key={s.label} className="h-full" style={{ width: `${(s.value / total) * 100}%`, background: s.color }} />)}
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2">
        {stats.map((s) => <div key={s.label}><dt className="text-[11px] text-muted">{s.label}</dt><dd className="tabular text-sm font-semibold text-ink">{s.value}</dd></div>)}
      </dl>
    </Link>
  );
}

export function SectionTitle({ children, action, first }: { children: ReactNode; action?: ReactNode; first?: boolean }) {
  return <div className={clsx("mb-3 flex items-end justify-between gap-2", first ? "mt-0" : "mt-8")}><h2 className="text-base font-semibold text-ink">{children}</h2>{action}</div>;
}

/** Key for the small tag-status bar on site tiles. */
export function TagKey({ items, note }: { items: Segment[]; note: string }) {
  return (
    <p className="-mt-1 mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
      {items.map((i) => <span key={i.label} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: i.color }} />{i.label}</span>)}
      <span>· {note}</span>
    </p>
  );
}
