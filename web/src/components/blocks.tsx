import Link from "next/link";
import { Mail, Phone, MessageCircle } from "lucide-react";
import { RAG_STYLE, dimText, type Dim, type Rag, type SiteHealth } from "@/lib/health";
import { none } from "@/lib/i18n";

export function RagPill({ rag, lang, text }: { rag: Rag; lang: string; text?: string }) {
  const st = RAG_STYLE[rag];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${st.bg} ${st.text}`}>
      <span aria-hidden className="inline-block h-2 w-2 rounded-full" style={{ background: st.dot }} />
      {text ?? (lang === "ar" ? st.ar : st.en)}
    </span>
  );
}

const DIMS = [
  { k: "safety", en: "Safety", ar: "السلامة" },
  { k: "quality", en: "Quality", ar: "الجودة" },
  { k: "schedule", en: "Schedule", ar: "الجدول" },
  { k: "access", en: "Access & permits", ar: "الدخول والتصاريح" },
  { k: "scaffolds", en: "Scaffolds", ar: "السقالات" },
  { k: "commercial", en: "Commercial", ar: "التجاري" },
] as const;

/** Project × dimension matrix. Colour is always paired with a word and a number (never colour alone). */
export function HealthMatrix({ rows, lang }: { rows: SiteHealth[]; lang: string }) {
  const ar = lang === "ar";
  const dims = DIMS.filter((d) => d.k !== "commercial" || rows.some((r) => r.commercial));
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-white">
      <table className="w-full min-w-[860px] text-sm">
        <thead>
          <tr className="border-b border-line bg-surface/60 text-xs text-muted">
            <th className="px-3 py-2 text-start">{ar ? "المشروع" : "Project"}</th>
            <th className="px-3 py-2 text-start">{ar ? "الإجمالي" : "Overall"}</th>
            {dims.map((d) => <th key={d.k} className="px-3 py-2 text-start">{ar ? d.ar : d.en}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b border-line/60 align-top">
              <td className="px-3 py-2">
                <Link href={`/projects/${r.id}`} className="font-medium text-brand hover:underline">{r.code}</Link>
                <div className="text-xs text-muted">{ar ? r.nameAr : r.name}</div>
                <div className="text-[11px] text-muted">{ar ? r.clientAr : r.client}</div>
              </td>
              <td className="px-3 py-2"><RagPill rag={r.overall} lang={lang} /><div className="mt-1 text-xs text-muted">{r.progressPct}% {ar ? "منجز" : "complete"}</div></td>
              {dims.map((d) => {
                const v = r[d.k as keyof SiteHealth] as Dim | null;
                if (!v) return <td key={d.k} className="px-3 py-2 text-xs text-muted">{none(lang)}</td>;
                return (
                  <td key={d.k} className="px-3 py-2">
                    <RagPill rag={v.rag} lang={lang} text={dimText(v, lang).value} />
                    <div className="mt-1 max-w-48 text-[11px] leading-snug text-muted">{dimText(v, lang).why}</div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export type ContactP = { id: string; name: string; nameAr: string; title: string; email: string; phone: string; org: string; escalation: number };
export function ContactCard({ c, lang }: { c: ContactP; lang: string }) {
  const ar = lang === "ar";
  const wa = c.phone.replace(/[^0-9]/g, "");
  const initials = c.name.split(" ").map((x) => x[0]).slice(0, 2).join("");
  return (
    <div className="flex items-start gap-3 rounded-lg border border-line bg-white p-3">
      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand/10 text-sm font-semibold text-brand">{initials}</div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{ar ? c.nameAr : c.name}</span>
          {c.escalation > 0 && <span className="rounded bg-surface px-1.5 text-[11px] text-muted">{ar ? `مستوى ${c.escalation}` : `Level ${c.escalation}`}</span>}
        </div>
        <div className="text-xs text-muted">{c.title}, {c.org}</div>
        <div className="mt-1.5 flex flex-wrap gap-2 text-xs">
          <a href={`tel:${c.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1 rounded border border-line px-2 py-0.5 hover:bg-surface"><Phone className="h-3 w-3" /><span dir="ltr">{c.phone}</span></a>
          <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1 rounded border border-line px-2 py-0.5 hover:bg-surface"><Mail className="h-3 w-3" />{c.email}</a>
          <a href={`https://wa.me/${wa}`} className="inline-flex items-center gap-1 rounded border border-line px-2 py-0.5 hover:bg-surface"><MessageCircle className="h-3 w-3" />WhatsApp</a>
        </div>
      </div>
    </div>
  );
}

export function SiteChips({ sites, current, base, lang, param = "site" }: { sites: { id: string; code: string }[]; current?: string; base: string; lang: string; param?: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Link href={base} className={`rounded-full border px-3 py-1 text-xs ${!current ? "border-brand bg-brand text-white" : "border-line bg-white"}`}>{lang === "ar" ? "الكل" : "All"}</Link>
      {sites.map((s) => (
        <Link key={s.id} href={`${base}${base.includes("?") ? "&" : "?"}${param}=${s.id}`} className={`rounded-full border px-3 py-1 text-xs ${current === s.id ? "border-brand bg-brand text-white" : "border-line bg-white"}`}>{s.code}</Link>
      ))}
    </div>
  );
}
