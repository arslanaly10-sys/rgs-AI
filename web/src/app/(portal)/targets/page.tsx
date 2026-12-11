import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { scorecard, type Row } from "@/lib/scorecard";
import { fmt, gapText, STATUS_LABEL, TARGET_SETTERS, type Status } from "@/lib/targets";
import { setTarget } from "@/app/actions/targets";
import { ActionForm } from "@/components/ActionForm";
import { Btn, Kpi, PageHeader, Pill, fmtDate } from "@/components/ui";

const ICON = { GREEN: CheckCircle2, AMBER: AlertTriangle, RED: XCircle };
const ORDER: Record<Status, number> = { RED: 0, AMBER: 1, GREEN: 2 };
const plain = (v: number) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100));

function Card({ r, ar, edit }: { r: Row; ar: boolean; edit: boolean }) {
  const L = (en: string, a: string) => (ar ? a : en), st = STATUS_LABEL[r.status], Icon = ICON[r.status];
  const gap = gapText(r.value, r.target, r, ar);
  const amberAmt = r.unit === "pct" ? `${plain(r.amberBy)} ${ar ? "نقطة" : r.amberBy === 1 ? "point" : "points"}` : fmt(r.amberBy, r.unit, ar);
  const field = "mt-1 w-full rounded-md border border-line bg-white px-2.5 py-1.5 text-sm";
  return (
    <section className={`rounded-xl border bg-white p-4 ${r.status === "RED" ? "border-red-200" : r.status === "AMBER" ? "border-amber-200" : "border-line"}`}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-sm font-semibold">{ar ? r.ar : r.en}</h2>
        <Pill tone={st.tone}><Icon className="h-3.5 w-3.5" />{ar ? st.ar : st.en}</Pill>
      </div>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <bdi dir="ltr" className="text-3xl font-semibold tabular">{fmt(r.value, r.unit, ar)}</bdi>
        <span className="text-sm text-muted">{L("target", "الهدف")} <bdi dir="ltr" className="tabular">{fmt(r.target, r.unit, ar)}</bdi>{r.dir === "up" ? L(" or more", " أو أكثر") : L(" or less", " أو أقل")}</span>
      </div>
      <p className="mt-1 text-sm">{gap ? `${gap}.` : L("Target met.", "تحقق الهدف.")}{r.status === "AMBER" && L(` Amber allows a gap up to ${amberAmt}.`, ` يسمح الأصفر بفارق حتى ${amberAmt}.`)}</p>
      <p className="mt-2 text-xs text-muted">{ar ? r.whyAr : r.why} <Link href={r.href} className="underline">{L("See the detail", "التفاصيل")}</Link></p>
      <p className="mt-1 text-xs text-muted">{r.setBy ? L(`Set by ${r.setBy} on ${fmtDate(r.setAt, "en")}.`, `حدده ${r.setByAr ?? r.setBy} في ${fmtDate(r.setAt, "ar")}.`) : L("Starting target, not set by anyone yet.", "هدف مبدئي، لم يحدده أحد بعد.")}{r.note && <> {L("Why: ", "السبب: ")}{ar ? r.noteAr : r.note}</>}</p>
      {edit && (
        <details className="mt-3 border-t border-line pt-3">
          <summary className="cursor-pointer text-xs font-medium text-brand">{L("Change the target", "تغيير الهدف")}</summary>
          <ActionForm action={setTarget} className="mt-2 grid gap-2 sm:grid-cols-2">
            <input type="hidden" name="key" value={r.key} />
            <label className="text-xs text-muted">{L(r.dir === "up" ? "Target, at least" : "Target, at most", r.dir === "up" ? "الهدف، على الأقل" : "الهدف، على الأكثر")}{r.unit === "sar" && L(" (SAR, 250k or 1.5m work)", " (ريال)")}
              <input name="value" required defaultValue={plain(r.target)} dir="ltr" inputMode="decimal" className={field} />
            </label>
            <label className="text-xs text-muted">{L("Amber for a gap up to", "أصفر لفارق حتى")}
              <input name="amberBy" required defaultValue={plain(r.amberBy)} dir="ltr" inputMode="decimal" className={field} />
            </label>
            <label className="text-xs text-muted sm:col-span-2">{L("Why this target (optional)", "سبب الهدف (اختياري)")}
              <input name="note" defaultValue={r.note} maxLength={200} className={field} />
            </label>
            <div className="sm:col-span-2"><Btn>{L("Save target", "حفظ الهدف")}</Btn></div>
          </ActionForm>
        </details>
      )}
    </section>
  );
}

export default async function Targets() {
  const s = await requireSession();
  if (isClient(s) || !["ADMIN", "RGS_MANAGER", "SUPERVISOR"].includes(s.user.role)) notFound();
  const ar = s.lang === "ar", L = (en: string, a: string) => (ar ? a : en);
  const rows = (await scorecard(prisma)).sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  const n = (st: Status) => rows.filter((r) => r.status === st).length;
  const edit = TARGET_SETTERS.includes(s.user.role);
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title={L("Targets", "الأهداف")} sub={L("The figures the owner watches, each against the target the owner set. Worst first.", "المؤشرات التي يتابعها المالك، كل منها مقابل الهدف الذي حدده. الأسوأ أولاً.")} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Kpi label={L("Off target", "بعيدة عن الهدف")} value={String(n("RED"))} tone={n("RED") ? "bad" : "neutral"} />
        <Kpi label={L("Close to target", "قريبة من الهدف")} value={String(n("AMBER"))} tone={n("AMBER") ? "warn" : "neutral"} />
        <Kpi label={L("On target", "على الهدف")} value={String(n("GREEN"))} tone="good" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">{rows.map((r) => <Card key={r.key} r={r} ar={ar} edit={edit} />)}</div>
      <p className="mt-4 text-xs text-muted">{edit ? L("Green means at or past the target; amber means short of it by no more than the amber gap; red is further off. Changes are kept in the audit trail.", "الأخضر يعني تحقق الهدف أو تجاوزه؛ الأصفر يعني نقصاً لا يتجاوز فارق الأصفر؛ الأحمر أبعد من ذلك. تُحفظ التغييرات في سجل التدقيق.") : L("Only the administrator and RGS managers can change targets.", "يغيّر الأهداف المسؤول ومديرو RGS فقط.")}</p>
    </div>
  );
}
