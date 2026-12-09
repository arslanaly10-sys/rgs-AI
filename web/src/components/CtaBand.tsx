import type { ReactNode } from "react";

/**
 * A closing call-to-action band: a bold headline, a short line, one primary and one
 * secondary action, and a few proof figures beside them. The pattern was studied on
 * cta.gallery; this is our own build in the portal's palette, with no copied styles.
 *
 * It holds no state, so server and client pages can both use it. The texture is plain
 * CSS (no WebGL), it mirrors in Arabic through logical properties, and on paper it
 * turns into a bordered white box so it prints in black ink.
 */
export type CtaStat = { value: string; label: string; tone?: "bad" };

const BTN = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
/** Class names for buttons and links placed in a CtaBand. */
export const ctaPrimary = `${BTN} bg-[#e8772e] text-white hover:bg-[#d2661f] print:hidden`;
export const ctaSecondary = `${BTN} border border-white/30 text-white hover:bg-white/10 print:hidden`;

export function CtaBand({ eyebrow, title, sub, stats, children, note, steps, id }: {
  eyebrow?: string;
  title: string;
  sub?: ReactNode;
  stats?: CtaStat[];
  /** The actions: style them with ctaPrimary and ctaSecondary. */
  children?: ReactNode;
  /** Numbered next steps under the actions. */
  steps?: string[];
  /** Small print: say here what is simulated or modelled. */
  note?: ReactNode;
  id?: string;
}) {
  return (
    <section id={id} aria-labelledby={id ? `${id}-title` : undefined}
      className="relative isolate overflow-hidden rounded-2xl bg-[#0b3a5b] px-6 py-8 text-white sm:px-10 sm:py-10 print:break-inside-avoid print:border print:border-slate-400 print:bg-white print:text-black">
      {/* Texture: a fine dot grid, plus a warm glow in the end corner. Decorative only. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 opacity-40 [background-image:radial-gradient(rgba(255,255,255,0.22)_1px,transparent_1px)] [background-size:18px_18px] [mask-image:linear-gradient(to_bottom,black,transparent)] print:hidden" />
      <div aria-hidden className="pointer-events-none absolute -end-24 -top-24 -z-10 h-72 w-72 rounded-full bg-[#e8772e] opacity-25 blur-3xl print:hidden" />
      <div className={`grid min-w-0 grid-cols-1 gap-8 ${stats?.length ? "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-center" : ""}`}>
        <div className="min-w-0">
          {eyebrow && <div className="text-xs font-semibold uppercase tracking-wider text-[#f3a56f] print:text-black">{eyebrow}</div>}
          <h2 id={id ? `${id}-title` : undefined} className="mt-2 text-balance text-2xl font-semibold leading-tight sm:text-3xl">{title}</h2>
          {sub && <div className="mt-3 max-w-xl text-sm leading-relaxed text-white/80 print:text-black">{sub}</div>}
          {children && <div className="mt-6 flex flex-wrap gap-3">{children}</div>}
          {steps && steps.length > 0 && (
            <ol className="mt-6 grid gap-2 text-sm text-white/85 sm:grid-cols-3 print:text-black">
              {steps.map((s, i) => (
                <li key={s} className="flex gap-2">
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-white/40 text-[11px] tabular-nums print:border-black">{i + 1}</span>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
        {stats && stats.length > 0 && (
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-white/15 bg-white/15 print:border-slate-400 print:bg-slate-400">
            {stats.map((s) => (
              <div key={s.label} className="min-w-0 bg-[#0b3a5b] p-4 print:bg-white">
                <dt className="text-xs text-white/70 print:text-black">{s.label}</dt>
                <dd className={`mt-1 break-words text-xl font-semibold tabular-nums sm:text-2xl ${s.tone === "bad" ? "text-red-300 print:text-black" : ""}`}><bdi dir="ltr">{s.value}</bdi></dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      {note && <p className="mt-6 border-t border-white/15 pt-4 text-xs text-white/60 print:border-slate-400 print:text-black">{note}</p>}
    </section>
  );
}
