// The daily briefing card shared by the client and RGS home pages: headline, status chips,
// the agents' last 24 hours, and the before / during / after lists from lib/briefing.
import Link from "next/link";
import { PenLine, Link2, Bot, Sparkles, CircleAlert, CircleCheck, Clock } from "lucide-react";
import type { Briefing } from "@/lib/briefing";
import { none } from "@/lib/i18n";
import { greeting } from "@/components/dash";

const toneCls = { bad: "bg-tred", warn: "bg-amber-500", good: "bg-tgreen", info: "bg-brand" } as const;

export function BriefingCard({ brief, lang, audience, title }: { brief: Briefing; lang: string; audience: "client" | "rgs"; title?: string }) {
  const ar = lang === "ar";
  const rgs = audience === "rgs";
  const L = (en: string, a: string) => (ar ? a : en);
  const s = { lang };
  const RAG_LABEL = { RED: L("action needed", "يتطلب إجراء"), AMBER: L("watch", "مراقبة"), GREEN: L("on track", "على المسار") } as const;
  const greet = title ?? `${greeting(ar)}. ${L("Here is your day.", "هذا يومكم.")}`;
  return (
    <section data-anim="card" aria-labelledby="brief-title" className="overflow-hidden rounded-xl border border-line bg-white">
      <div className="grid gap-6 border-b border-line bg-gradient-to-br from-brand/[0.04] to-transparent p-5 lg:grid-cols-[1fr_auto] lg:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-brand px-2 py-0.5 text-xs font-semibold text-white"><Sparkles className="h-3.5 w-3.5" aria-hidden />{L("Daily briefing", "الإحاطة اليومية")}</span>
            <span>{new Date().toLocaleDateString(ar ? "ar-SA-u-nu-latn" : "en-GB", { weekday: "long", day: "numeric", month: "long" })}</span>
          </div>
          <h2 id="brief-title" className="mt-2 text-xl font-semibold text-ink md:text-2xl">{greet}</h2>
          <p className="mt-1.5 max-w-3xl text-[15px] leading-relaxed text-ink/80">{ar ? brief.headlineAr : brief.headlineEn}</p>
          <ul className="mt-4 flex flex-wrap gap-2 text-sm">
            {brief.counts.red > 0 && <li><Link href={rgs ? "/command" : "/projects"} className="inline-flex items-center gap-1.5 rounded-full border border-tred/30 bg-tred/5 px-3 py-1 font-medium text-tred-ink hover:bg-tred/10"><CircleAlert className="h-4 w-4" aria-hidden />{brief.counts.red} {RAG_LABEL.RED}</Link></li>}
            {brief.counts.amber > 0 && <li><Link href={rgs ? "/command" : "/projects"} className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-50 px-3 py-1 font-medium text-tyellow-ink hover:bg-amber-100"><Clock className="h-4 w-4" aria-hidden />{brief.counts.amber} {RAG_LABEL.AMBER}</Link></li>}
            {brief.counts.green > 0 && <li><Link href={rgs ? "/command" : "/projects"} className="inline-flex items-center gap-1.5 rounded-full border border-tgreen/30 bg-tgreen/5 px-3 py-1 font-medium text-tgreen-strong hover:bg-tgreen/10"><CircleCheck className="h-4 w-4" aria-hidden />{brief.counts.green} {RAG_LABEL.GREEN}</Link></li>}
            <li><Link href="/signoffs" className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 font-medium text-ink hover:border-brand/40"><PenLine className="h-4 w-4" aria-hidden />{brief.counts.toSign} {rgs ? L("with clients to sign", "بانتظار توقيع العملاء") : L("to sign", "للتوقيع")}</Link></li>
            {brief.counts.lateDeps > 0 && <li><Link href="/dependencies" className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 font-medium text-ink hover:border-brand/40"><Link2 className="h-4 w-4" aria-hidden />{brief.counts.lateDeps} {rgs ? L("client dependencies late", "اعتماديات متأخرة من العملاء") : L("late on your side", "متأخر من جانبكم")}</Link></li>}
          </ul>
        </div>
        <Link href="/agents" className="flex items-center gap-4 rounded-xl border border-line bg-white p-4 hover:border-brand/40 lg:w-72">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand/10 text-brand"><Bot className="h-5 w-5" aria-hidden /></span>
          <span className="min-w-0">
            <span className="block text-xs text-muted">{L("Agents, last 24 h", "الوكلاء، آخر 24 ساعة")}</span>
            <span className="block text-lg font-semibold text-ink"><bdi dir="ltr" className="tabular">{brief.agents.actions}</bdi> {L("actions", "إجراء")}</span>
            <span className="block text-xs text-muted">{L(`about ${brief.agents.hours} h of work, ${brief.agents.escalated} handed to people`, `نحو ${brief.agents.hours} ساعة عمل، ${brief.agents.escalated} أحيلت لأشخاص`)}</span>
          </span>
        </Link>
      </div>
      <div className="grid divide-y divide-line md:grid-cols-3 md:divide-x md:divide-y-0 rtl:md:divide-x-reverse">
        {([["before", L("Before the work", "قبل العمل"), brief.before], ["during", L("During the work", "أثناء العمل"), brief.during], ["after", L("After the work: handover", "بعد العمل: التسليم"), brief.after]] as const).map(([k, label, items], idx) => (
          <div key={k} className="p-5">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink"><span className="grid h-6 w-6 place-items-center rounded-full bg-surface text-xs tabular text-muted">{idx + 1}</span>{label}</div>
            <ul className="space-y-2.5 text-sm">
              {items.length ? items.map((it, i) => <li key={i} className="flex gap-2.5"><span className={`mt-[7px] h-2 w-2 shrink-0 rounded-full ${toneCls[it.tone]}`} aria-hidden /><Link href={it.href} className="leading-snug hover:text-brand">{ar ? it.ar : it.en}</Link></li>) : <li className="text-muted">{none(s.lang)}</li>}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
