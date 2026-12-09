import Link from "next/link";
import { HeaderBackdrop, type Backdrop } from "@/components/HeaderBackdrop";
import clsx from "clsx";
import type { ReactNode } from "react";
import { none } from "@/lib/i18n";

export function PageHeader({ title, sub, actions, backdrop }: { title: string; sub?: string; actions?: ReactNode; backdrop?: Backdrop }) {
  return (
    <div
      data-anim="head"
      className={clsx(
        "mb-5 flex flex-wrap items-end justify-between gap-3",
        backdrop && "relative isolate overflow-hidden rounded-xl border border-line bg-white px-5 py-6 print:border-0 print:p-0",
      )}
    >
      {backdrop && <HeaderBackdrop kind={backdrop} />}
      <div className={clsx(backdrop && "relative max-w-2xl")}>
        <h1 className="text-xl font-semibold text-ink">{title}</h1>
        {sub && <p className="mt-0.5 text-sm text-muted">{sub}</p>}
      </div>
      {actions && <div className={clsx("flex flex-wrap gap-2", backdrop && "relative")}>{actions}</div>}
    </div>
  );
}

export function Card({ title, children, className, actions }: { title?: string; children: ReactNode; className?: string; actions?: ReactNode }) {
  return (
    <section data-anim="card" className={clsx("rounded-lg border border-line bg-white", className)}>
      {title && (
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
          {actions}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Kpi({ label, value, sub, tone = "neutral", href }: { label: string; value: string; sub?: string; tone?: "neutral" | "good" | "warn" | "bad"; href?: string }) {
  const body = (
    <div data-anim="item" className="rounded-lg border border-line bg-white p-4 transition-colors hover:border-brand/40">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div data-count className={clsx("tabular mt-1 text-2xl font-semibold", { "text-ink": tone === "neutral", "text-tgreen": tone === "good", "text-tyellow-ink": tone === "warn", "text-tred": tone === "bad" })}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

const TAG_STYLE: Record<string, string> = {
  GREEN: "bg-tgreen-strong text-white",
  YELLOW: "bg-tyellow text-ink",
  RED: "bg-tred text-white",
  NONE: "bg-gray-200 text-ink",
};
export function TagPill({ color, text }: { color: string; text: string }) {
  return <span className={clsx("inline-flex items-center rounded px-2 py-0.5 text-xs font-semibold", TAG_STYLE[color] ?? TAG_STYLE.NONE)}>{text}</span>;
}

/** Facts about one thing, laid out in a wrapping row with space between them (no "·" joins). */
export function Meta({ items, className = "" }: { items: ReactNode[]; className?: string }) {
  const shown = items.filter((x) => x !== null && x !== undefined && x !== false && x !== "");
  return <ul className={`flex flex-wrap gap-x-3 gap-y-0.5 ${className}`}>{shown.map((x, i) => <li key={i}>{x}</li>)}</ul>;
}

export function Pill({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "good" | "warn" | "bad" | "info" | "ai" | "restricted" }) {
  return (
    <span
      className={clsx("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", {
        "bg-gray-100 text-muted": tone === "neutral",
        "bg-green-50 text-green-800": tone === "good",
        "bg-amber-50 text-amber-800": tone === "warn",
        "bg-red-50 text-red-700": tone === "bad",
        "bg-blue-50 text-blue-800": tone === "info",
        "bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200": tone === "ai",
        "bg-purple-50 text-purple-800": tone === "restricted",
      })}
    >
      {children}
    </span>
  );
}

export function Btn({ children, href, variant = "primary", type = "submit", className, ...rest }: { children: ReactNode; href?: string; variant?: "primary" | "secondary" | "danger" | "ghost"; type?: "submit" | "button"; className?: string } & Record<string, unknown>) {
  const cls = clsx(
    "inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition disabled:opacity-50",
    {
      "bg-brand text-brand-ink hover:bg-brand/90": variant === "primary",
      "border border-line bg-white text-ink hover:bg-surface": variant === "secondary",
      "bg-tred text-white hover:bg-tred/90": variant === "danger",
      "text-brand hover:bg-surface": variant === "ghost",
    },
    className,
  );
  if (href) return <Link href={href} className={cls}>{children}</Link>;
  return <button type={type} className={cls} {...rest}>{children}</button>;
}

export function Table({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line text-start text-xs text-muted">
            {head.map((h, i) => (
              <th key={i} className="px-3 py-2 text-start font-medium whitespace-nowrap">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}
export const Td = ({ children, className }: { children: ReactNode; className?: string }) => <td className={clsx("px-3 py-2 align-top", className)}>{children}</td>;

export function Empty({ children }: { children: ReactNode }) {
  return <div className="py-8 text-center text-sm text-muted">{children}</div>;
}

export const fmtDate = (d: Date | null | undefined, lang: string = "en") =>
  d ? new Date(d).toLocaleDateString(lang === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", { day: "2-digit", month: "short", year: "numeric" }) : none(lang);
export const fmtDateTime = (d: Date | null | undefined, lang: string = "en") =>
  d ? new Date(d).toLocaleString(lang === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : none(lang);
export const sar = (n: number) => `SAR ${Math.round(n).toLocaleString("en-US")}`;
