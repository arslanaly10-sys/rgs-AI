import Link from "next/link";
import type { ReactNode } from "react";
import { ctaPrimary, ctaSecondary } from "@/components/CtaBand";

/**
 * The first thing a person sees after signing in: a navy band over a site photo, a large greeting, the day's
 * few numbers that matter in glass tiles, and the main actions (one orange). Design DNA: navy bands invert to
 * white text; the orange is the one call to action. The photo is decorative and fades into the navy on the
 * text side (mirrored in Arabic), so the text always sits on navy. Prints as a plain bordered box.
 */
export type HeroStat = { value: string; label: string; sub?: string; tone?: "good" | "warn" | "bad"; href?: string };
export type HeroAction = { href: string; label: string; icon?: ReactNode; primary?: boolean };

const DOT = { good: "bg-emerald-400", warn: "bg-amber-300", bad: "bg-red-400" } as const;

export function HomeHero({ eyebrow, title, sub, photo, stats, actions, aside }: {
  eyebrow: string;
  title: string;
  sub?: ReactNode;
  photo: string;
  stats: HeroStat[];
  actions?: HeroAction[];
  /** Small print under the actions, such as the organisation or the date. */
  aside?: ReactNode;
}) {
  return (
    <section data-band="dark" data-anim="head" aria-labelledby="home-title"
      className="relative isolate mb-5 overflow-hidden rounded-2xl bg-brand text-white shadow-xl shadow-brand/30 print:border print:border-slate-400 print:bg-white print:text-black print:shadow-none">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo} alt="" aria-hidden className="pointer-events-none absolute inset-y-0 end-0 -z-20 h-full w-full object-cover opacity-45 sm:w-3/4 print:hidden" />
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-r from-brand from-35% via-brand/85 to-brand/30 rtl:bg-gradient-to-l print:hidden" />
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 opacity-30 [background-image:radial-gradient(color-mix(in_srgb,var(--brand-ink)_22%,transparent)_1px,transparent_1px)] [background-size:18px_18px] [mask-image:linear-gradient(to_bottom,black,transparent_70%)] print:hidden" />
      <div aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-accent via-accent/70 to-transparent rtl:bg-gradient-to-l print:hidden" />

      <div className={`grid min-w-0 gap-8 px-6 py-8 sm:px-10 sm:py-10 ${stats.length > 4 ? "xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]" : "lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"} lg:items-end`}>
        <div className="min-w-0">
          <p className="text-sm font-medium text-orange-200 print:text-black">{eyebrow}</p>
          <h1 id="home-title" className="mt-2 text-balance text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">{title}</h1>
          {sub && <div className="mt-3 max-w-xl text-[15px] leading-relaxed text-white/85 print:text-black">{sub}</div>}
          {actions && actions.length > 0 && (
            <div className="mt-6 flex flex-wrap gap-3">
              {actions.map((a) => <Link key={a.href} href={a.href} className={a.primary ? ctaPrimary : ctaSecondary}>{a.icon}{a.label}</Link>)}
            </div>
          )}
          {aside && <div className="mt-4 text-xs text-white/70 print:text-black">{aside}</div>}
        </div>

        <ul className={`grid min-w-0 grid-cols-2 gap-3 ${stats.length > 4 ? "sm:grid-cols-3" : ""}`}>
          {stats.map((s) => {
            const body = (
              <>
                <div className="flex items-center gap-2 text-[13px] leading-snug text-white/80 print:text-black">
                  {s.tone && <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${DOT[s.tone]}`} />}
                  <span>{s.label}</span>
                </div>
                <div data-count className={`tabular mt-1.5 font-semibold tracking-tight ${stats.length > 4 ? "text-2xl" : "text-3xl"}`}>{s.value}</div>
                {s.sub && <div className="mt-0.5 text-xs text-white/70 print:text-black">{s.sub}</div>}
              </>
            );
            const box = "block h-full rounded-xl bg-white/[0.08] p-4 ring-1 ring-white/15 backdrop-blur-sm transition print:bg-white print:ring-slate-300";
            return (
              <li key={s.label} className="min-w-0">
                {s.href ? <Link href={s.href} className={`${box} hover:bg-white/[0.14] hover:ring-white/30`}>{body}</Link> : <div className={box}>{body}</div>}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
