"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { CtaBand, ctaPrimary, ctaSecondary } from "@/components/CtaBand";
import { DEFAULT_VALUE, valueCase, type ValueInputs } from "@/lib/value";

type Field = { k: keyof ValueInputs; en: string; ar: string; step?: number; unit?: string };
const GROUPS: { en: string; ar: string; fields: Field[] }[] = [
  { en: "Field time", ar: "وقت الميدان", fields: [
    { k: "sites", en: "Active sites", ar: "المواقع النشطة" }, { k: "scaffoldsPerSite", en: "Scaffolds per site", ar: "سقالات لكل موقع" },
    { k: "inspectionsPerScaffoldMonth", en: "Inspections per scaffold / month", ar: "فحوصات لكل سقالة شهرياً" }, { k: "minutesSavedPerInspection", en: "Minutes saved per inspection", ar: "دقائق موفرة لكل فحص" },
    { k: "supervisorRateSar", en: "Supervisor cost", ar: "تكلفة المشرف", unit: "SAR/h" }] },
  { en: "Client hire saving", ar: "توفير الإيجار للعميل", fields: [
    { k: "idleScaffoldDaysSavedPerMonth", en: "Idle scaffold-days avoided / month", ar: "أيام سقالات خاملة موفرة شهرياً" }, { k: "scaffoldDayRateSar", en: "Average hire rate", ar: "متوسط سعر الإيجار", unit: "SAR/day" }] },
  { en: "Cash", ar: "التحصيل", fields: [
    { k: "invoiceValueMonthSar", en: "Invoiced per month", ar: "المفوتر شهرياً", step: 100000, unit: "SAR" }, { k: "dsoDaysBefore", en: "Days to get paid — today", ar: "أيام التحصيل — حالياً" },
    { k: "dsoDaysAfter", en: "Days to get paid — with portal", ar: "أيام التحصيل — مع البوابة" }, { k: "costOfCapitalPct", en: "Cost of capital", ar: "تكلفة رأس المال", unit: "%" }] },
  { en: "Quality", ar: "الجودة", fields: [
    { k: "ncrsPerMonth", en: "NCRs per month", ar: "حالات عدم مطابقة شهرياً" }, { k: "reworkCostPerNcrSar", en: "Rework cost per NCR", ar: "تكلفة إعادة العمل", step: 500, unit: "SAR" }, { k: "ncrReductionPct", en: "NCR reduction", ar: "خفض عدم المطابقة", unit: "%" }] },
  { en: "Growth", ar: "النمو", fields: [
    { k: "tenderWinsExtraPerYear", en: "Extra tender wins / year", ar: "مناقصات إضافية سنوياً", step: 0.5 }, { k: "avgContractSar", en: "Average contract value", ar: "متوسط قيمة العقد", step: 500000, unit: "SAR" }, { k: "marginPct", en: "Net margin", ar: "صافي الهامش", unit: "%" }] },
  { en: "Cost", ar: "التكلفة", fields: [
    { k: "platformCostYearSar", en: "Platform cost / year (hosting, AI, support)", ar: "تكلفة المنصة سنوياً", step: 10000, unit: "SAR" }, { k: "implementationSar", en: "One-off implementation", ar: "تكلفة التنفيذ لمرة واحدة", step: 10000, unit: "SAR" }] },
];
const M = (n: number) => (Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(2)} M` : `${Math.round(n / 1000).toLocaleString("en-US")} k`);

export function ValueEditor({ initial, lang, canSave, measured, save }: { initial: ValueInputs; lang: string; canSave: boolean; measured: { hours: number; actions: number }; save: (f: FormData) => Promise<void> }) {
  const ar = lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const [v, setV] = useState<ValueInputs>(initial);
  const r = useMemo(() => valueCase(v), [v]);
  const max = Math.max(...r.lines.map((l) => l.sar), 1);
  const pays = r.net > 0 && Number.isFinite(r.paybackMonths);
  const changed = (Object.keys(DEFAULT_VALUE) as (keyof ValueInputs)[]).filter((k) => v[k] !== DEFAULT_VALUE[k]).length;
  return (
    <div className="space-y-6">
    <div className="grid gap-6 lg:grid-cols-5">
      <div className="space-y-4 lg:col-span-2">
        {GROUPS.map((g) => (
          <fieldset key={g.en} className="rounded-lg border border-line bg-white p-3">
            <legend className="px-1 text-xs font-semibold uppercase text-slate-500">{ar ? g.ar : g.en}</legend>
            <div className="grid grid-cols-2 gap-2">
              {g.fields.map((f) => (
                <label key={f.k} className="text-xs text-slate-600">{ar ? f.ar : f.en}{f.unit && <span className="text-slate-400"> ({f.unit})</span>}
                  <input type="number" min={0} step={f.step ?? 1} value={v[f.k]} onChange={(e) => setV({ ...v, [f.k]: Number(e.target.value) })}
                    className={`mt-0.5 block w-full rounded border px-2 py-1 text-sm tabular-nums ${v[f.k] !== DEFAULT_VALUE[f.k] ? "border-amber-300 bg-amber-50" : "border-line"}`} />
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setV(DEFAULT_VALUE)} className="rounded border border-line px-3 py-1.5 text-sm">{L("Reset to defaults", "إعادة الافتراضي")}</button>
          {canSave && <form action={save}><input type="hidden" name="inputs" value={JSON.stringify(v)} /><button className="rounded bg-brand px-3 py-1.5 text-sm text-white">{L("Save as board baseline", "حفظ كخط أساس للمجلس")}</button></form>}
        </div>
      </div>
      <div className="space-y-4 lg:col-span-3">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[[L("Annual benefit", "الفائدة السنوية"), `SAR ${M(r.benefit)}`], [L("Net of running cost", "الصافي بعد التشغيل"), `SAR ${M(r.net)}`], [L("Payback", "الاسترداد"), Number.isFinite(r.paybackMonths) ? `${r.paybackMonths} ${L("months", "شهر")}` : L("never", "لا يسترد")], [L("3-year net", "الصافي 3 سنوات"), `SAR ${M(r.threeYear)}`]].map(([k, val]) => (
            <div key={k} className="rounded-lg border border-line bg-white p-3"><div className="text-xs text-slate-500">{k}</div><div className={`text-xl font-semibold tabular-nums ${r.net < 0 ? "text-tred" : ""}`}>{val}</div></div>
          ))}
        </div>
        <div className="rounded-lg border border-line bg-white p-4">
          <div className="mb-3 text-sm font-semibold">{L("Where the value comes from (per year)", "مصادر القيمة (سنوياً)")}</div>
          <ul className="space-y-3">
            {r.lines.map((l) => (
              <li key={l.key} title={`${l.en}: SAR ${Math.round(l.sar).toLocaleString("en-US")}`}>
                <div className="flex justify-between text-sm"><span>{ar ? l.ar : l.en}</span><span className="tabular-nums">SAR {M(l.sar)}</span></div>
                <div className="mt-1 h-2 rounded bg-slate-100"><div className="h-2 rounded bg-brand" style={{ width: `${Math.max(1, (l.sar / max) * 100)}%` }} /></div>
                <div className="text-[11px] text-slate-500">{l.how}</div>
              </li>
            ))}
            <li className="border-t border-line pt-2 text-sm"><div className="flex justify-between"><span>{L("Less platform cost", "ناقص تكلفة المنصة")}</span><span className="tabular-nums text-tred">−SAR {M(v.platformCostYearSar)}</span></div></li>
          </ul>
        </div>
        <div className="rounded-lg border border-violet-200 bg-violet-50 p-3 text-sm">
          <b>{L("Measured in the portal so far:", "ما قيس في البوابة حتى الآن:")}</b> {measured.actions.toLocaleString("en-US")} {L("agent actions in the last 30 days, replacing about", "إجراء للوكلاء خلال 30 يوماً، تعادل حوالي")} {Math.round(measured.hours).toLocaleString("en-US")} {L("hours of manual work. The inputs above are assumptions for the board to challenge — amber means changed from the default.", "ساعة عمل يدوي. المدخلات أعلاه افتراضات للمجلس — البرتقالي يعني أنها عُدلت.")}
        </div>
        <p className="text-xs text-slate-500">ROI {r.roiPct}% {L("in year one", "في السنة الأولى")} · {L("Year-one net after implementation", "صافي السنة الأولى بعد التنفيذ")}: SAR {M(r.year1)}</p>
      </div>
    </div>
    <CtaBand id="decision"
      eyebrow={L("The decision", "القرار المطلوب")}
      title={pays
        ? L(`Approve a 90-day pilot at one site. On these inputs it pays back in ${r.paybackMonths} months.`, `اعتماد تجربة لمدة 90 يوماً في موقع واحد. بهذه المدخلات تسترد التكلفة خلال ${r.paybackMonths} شهراً.`)
        : L("On these inputs the case does not pay back. Change the assumptions before asking for a decision.", "بهذه المدخلات لا تسترد التكلفة. عدّل الافتراضات قبل طلب القرار.")}
      sub={pays
        ? L("The pilot proves the numbers before any wider rollout: one site, one client contract, measured against the baseline above.", "التجربة تثبت الأرقام قبل أي توسع: موقع واحد وعقد عميل واحد، تُقاس مقابل خط الأساس أعلاه.")
        : L("Platform and implementation cost outweigh the benefit with the figures entered.", "تكلفة المنصة والتنفيذ تفوق الفائدة بالأرقام المدخلة.")}
      stats={[
        { value: `SAR ${M(r.net)}`, label: L("Net a year", "الصافي سنوياً"), tone: r.net < 0 ? "bad" : undefined },
        { value: pays ? `${r.paybackMonths} ${L("mo", "شهر")}` : "—", label: L("Payback", "الاسترداد") },
        { value: `SAR ${M(r.threeYear)}`, label: L("3-year net", "الصافي 3 سنوات"), tone: r.threeYear < 0 ? "bad" : undefined },
        { value: `${r.roiPct}%`, label: L("Year-one ROI", "عائد السنة الأولى"), tone: r.roiPct < 0 ? "bad" : undefined },
      ]}
      steps={pays ? [L("Agree the inputs", "الاتفاق على المدخلات"), L("Run the 90-day pilot", "تنفيذ تجربة 90 يوماً"), L("Compare measured vs. modelled", "مقارنة المقاس بالمتوقع")] : undefined}
      note={L(`Modelled from the assumptions above (${changed} changed from the defaults), not audited results. Printing gives the board a one-page copy.`, `محسوب من الافتراضات أعلاه (${changed} معدلة عن الافتراضي)، وليس نتائج مدققة. الطباعة تعطي المجلس نسخة من صفحة واحدة.`)}>
      <button type="button" onClick={() => window.print()} className={ctaPrimary}>{L("Print for the board", "طباعة للمجلس")}</button>
      <Link href="/insights" className={ctaSecondary}>{L("See the live dashboards", "عرض اللوحات الحية")}</Link>
    </CtaBand>
    </div>
  );
}
