"use client";
import { useMemo, useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { CONDITIONS, KINDS, NPS_SIZES, priceEstimate, rateCardPrice, type Condition, type EstLine, type LineKind } from "@/lib/estimate";
import { saveEstimate } from "@/app/actions/estimates";

type State = { title: string; client: string; location: string; condition: Condition; lines: EstLine[]; labourRateSar: number; overheadPct: number; riskPct: number; marginPct: number };
type Learning = { ratio: number; jobs: string[]; implied: number } | null;

const SYSTEMS: Partial<Record<LineKind, { v: string; en: string; ar: string }[]>> = {
  INS_PIPE: [{ v: "HOT", en: "Hot", ar: "ساخن" }, { v: "COLD", en: "Cold", ar: "بارد" }],
  INS_AREA: [{ v: "HOT", en: "Hot", ar: "ساخن" }, { v: "COLD", en: "Cold", ar: "بارد" }],
  FIREPROOF: [{ v: "CEM", en: "Cementitious", ar: "إسمنتي" }, { v: "INT", en: "Intumescent", ar: "منتفخ" }],
  WATERPROOF: [{ v: "PU", en: "PU liquid", ar: "بولي يوريثان سائل" }, { v: "TORCH", en: "Torch-on", ar: "لفائف بالحرارة" }],
  EQUIPMENT: [{ v: "MEWP", en: "MEWP", ar: "منصة رفع" }, { v: "CRANE", en: "Crane", ar: "رافعة" }, { v: "HOIST", en: "Hoist", ar: "مصعد مواد" }],
};
const BLANK: Record<LineKind, EstLine> = {
  SCAFFOLD: { kind: "SCAFFOLD", desc: "", l: 10, w: 2, h: 12, count: 1, weeks: 6 },
  INS_PIPE: { kind: "INS_PIPE", desc: "", metres: 100, nps: 6, thk: 50, system: "HOT" },
  INS_AREA: { kind: "INS_AREA", desc: "", area: 100, system: "HOT" },
  FIREPROOF: { kind: "FIREPROOF", desc: "", area: 100, system: "CEM" },
  WATERPROOF: { kind: "WATERPROOF", desc: "", area: 100, system: "PU" },
  EQUIPMENT: { kind: "EQUIPMENT", desc: "", weeks: 4, system: "MEWP" },
  LUMP: { kind: "LUMP", desc: "", cost: 10000 },
};
const n0 = (v: number) => Math.round(v).toLocaleString("en-US");
const sarK = (v: number) => (Math.abs(v) >= 1e6 ? `SAR ${(v / 1e6).toFixed(2)}m` : `SAR ${n0(v)}`);

export function EstimateEditor({ id, lang, readOnly, initial, rates, rateSource, learning }: { id: string; lang: string; readOnly: boolean; initial: State; rates: Record<string, number>; rateSource: string | null; learning: Learning }) {
  const ar = lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const [st, setSt] = useState<State>(initial);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const p = useMemo(() => priceEstimate(st.lines, { labourRate: st.labourRateSar, condition: st.condition, overheadPct: st.overheadPct, riskPct: st.riskPct, marginPct: st.marginPct }), [st]);
  const card = st.lines.map((x) => rateCardPrice(x, rates));
  const covered = st.lines.map((_, i) => i).filter((i) => card[i] !== null);
  const cardTotal = covered.reduce((a, i) => a + (card[i] ?? 0), 0);
  const oursCovered = covered.reduce((a, i) => a + (p.costs[i].total * (p.cost / Math.max(1, p.direct))) / (1 - st.marginPct / 100), 0);

  const set = (patch: Partial<State>) => { setSt((s) => ({ ...s, ...patch })); setDirty(true); setSaved(null); };
  const setLine = (i: number, patch: Partial<EstLine>) => set({ lines: st.lines.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const save = () => start(async () => { await saveEstimate(id, JSON.stringify(st)); setDirty(false); setSaved(L("Saved", "تم الحفظ")); });

  const inp = "w-full rounded border border-line bg-white px-1.5 py-1 text-sm tabular-nums disabled:bg-slate-50";
  const num = (i: number, k: keyof EstLine, label: string, step = 1) => (
    <label className="block text-[11px] text-muted">{label}
      <input type="number" min={0} step={step} disabled={readOnly} value={Number(st.lines[i][k] ?? 0)} onChange={(e) => setLine(i, { [k]: Number(e.target.value) } as Partial<EstLine>)} className={inp} />
    </label>
  );

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_22rem]">
      <div className="space-y-4">
        <div className="rounded-lg border border-line bg-white p-4">
          <div className="grid gap-3 text-sm md:grid-cols-3">
            <label className="block text-xs text-muted md:col-span-2">{L("Scope", "النطاق")}<input disabled={readOnly} value={st.title} onChange={(e) => set({ title: e.target.value })} className={inp} /></label>
            <label className="block text-xs text-muted">{L("Client", "العميل")}<input disabled={readOnly} value={st.client} onChange={(e) => set({ client: e.target.value })} className={inp} /></label>
            <label className="block text-xs text-muted">{L("Location", "الموقع")}<input disabled={readOnly} value={st.location} onChange={(e) => set({ location: e.target.value })} className={inp} /></label>
            <label className="block text-xs text-muted md:col-span-2">{L("Site condition (multiplies labour hours)", "ظرف الموقع (يضاعف ساعات العمل)")}
              <select disabled={readOnly} value={st.condition} onChange={(e) => set({ condition: e.target.value as Condition })} className={inp}>
                {(Object.keys(CONDITIONS) as Condition[]).map((c) => <option key={c} value={c}>{CONDITIONS[c][ar ? "ar" : "en"]}, ×{CONDITIONS[c].factor.toFixed(2)}</option>)}
              </select>
            </label>
          </div>
          {learning && (
            <div className="mt-3 rounded-md border border-amber-300 bg-amber-50 p-2.5 text-sm text-amber-900">
              {ar
                ? <>تعلّم من الأعمال الجارية: في {CONDITIONS[st.condition].ar}، العمالة في {learning.jobs.join("، ")} أعلى بـ {Math.round((learning.ratio - 1) * 100)}% مما سعّرناه. الساعات الفعلية تعني معاملاً قدره <b>{learning.implied.toFixed(2)}</b> بدلاً من {CONDITIONS[st.condition].factor.toFixed(2)}. فكّر في رفع المخاطرة أو الهامش.</>
                : <>Learned from running jobs: under {CONDITIONS[st.condition].en.toLowerCase()}, labour on {learning.jobs.join(", ")} is running {Math.round((learning.ratio - 1) * 100)}% over what we priced. The hours point to a factor of <b>{learning.implied.toFixed(2)}</b>, not {CONDITIONS[st.condition].factor.toFixed(2)}. Consider more risk allowance or margin.</>}
              {!readOnly && <button type="button" onClick={() => set({ riskPct: Math.min(30, Math.round(st.riskPct + (learning.ratio - 1) * 100 * (p.split.labour / Math.max(1, p.direct)))) })} className="ms-2 rounded border border-amber-400 bg-white px-2 py-0.5 text-xs">{L("Add the labour gap to risk", "أضف فجوة العمالة إلى المخاطرة")}</button>}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-line bg-white">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5"><span className="text-sm font-semibold">{L("Take-off", "حصر الكميات")}</span><span className="text-xs text-muted">{st.lines.length} {L("lines", "بند")}</span></div>
          <div className="divide-y divide-line">
            {st.lines.map((x, i) => {
              const c = p.costs[i];
              return (
                <div key={i} className="grid gap-2 px-4 py-3 md:grid-cols-[9rem_1fr_9rem]">
                  <div>
                    <select disabled={readOnly} value={x.kind} onChange={(e) => { const k = e.target.value as LineKind; set({ lines: st.lines.map((y, j) => (j === i ? { ...BLANK[k], desc: y.desc } : y)) }); }} className={inp} aria-label={L("Kind", "النوع")}>
                      {(Object.keys(KINDS) as LineKind[]).map((k) => <option key={k} value={k}>{KINDS[k][ar ? "ar" : "en"]}</option>)}
                    </select>
                    {SYSTEMS[x.kind] && <select disabled={readOnly} value={x.system} onChange={(e) => setLine(i, { system: e.target.value })} className={`${inp} mt-1`} aria-label={L("System", "النظام")}>{SYSTEMS[x.kind]!.map((o) => <option key={o.v} value={o.v}>{ar ? o.ar : o.en}</option>)}</select>}
                  </div>
                  <div className="space-y-1.5">
                    <input disabled={readOnly} value={x.desc} placeholder={L("Description", "الوصف")} onChange={(e) => setLine(i, { desc: e.target.value })} className={inp} />
                    <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                      {x.kind === "SCAFFOLD" && <>{num(i, "l", L("Length m", "الطول م"), 0.5)}{num(i, "w", L("Width m", "العرض م"), 0.1)}{num(i, "h", L("Height m", "الارتفاع م"), 0.5)}{num(i, "count", L("How many", "العدد"))}{num(i, "weeks", L("Weeks up", "أسابيع"))}</>}
                      {x.kind === "INS_PIPE" && <>{num(i, "metres", L("Pipe m", "الأنابيب م"), 10)}
                        <label className="block text-[11px] text-muted">{L("Size in", "المقاس بوصة")}<select disabled={readOnly} value={x.nps} onChange={(e) => setLine(i, { nps: Number(e.target.value) })} className={inp}>{NPS_SIZES.map((n) => <option key={n} value={n}>{n}&quot;</option>)}</select></label>
                        {num(i, "thk", L("Thick mm", "السماكة مم"), 5)}</>}
                      {(x.kind === "INS_AREA" || x.kind === "FIREPROOF" || x.kind === "WATERPROOF") && num(i, "area", L("Area m²", "المساحة م²"), 10)}
                      {x.kind === "EQUIPMENT" && num(i, "weeks", L("Weeks", "أسابيع"))}
                      {x.kind === "LUMP" && num(i, "cost", L("Cost SAR", "التكلفة"), 1000)}
                    </div>
                  </div>
                  <div className="text-end text-xs">
                    <div className="tabular-nums text-sm font-medium">{sarK(c.total)}</div>
                    <div className="text-muted tabular-nums"><bdi dir="ltr">{n0(c.qty)} {KINDS[x.kind].unit}{c.manHours ? `, ${n0(c.manHours)} mh` : ""}</bdi></div>
                    {card[i] !== null && <div className="text-muted tabular-nums">{L("client rate", "سعر العميل")} {sarK(card[i]!)}</div>}
                    {!readOnly && <button type="button" onClick={() => set({ lines: st.lines.filter((_, j) => j !== i) })} className="mt-1 inline-flex items-center gap-1 text-muted hover:text-tred" aria-label={L("Remove line", "حذف البند")}><Trash2 className="h-3.5 w-3.5" aria-hidden />{L("Remove", "حذف")}</button>}
                  </div>
                </div>
              );
            })}
          </div>
          {!readOnly && <div className="flex flex-wrap gap-1.5 border-t border-line px-4 py-2.5">
            {(Object.keys(KINDS) as LineKind[]).map((k) => <button key={k} type="button" onClick={() => set({ lines: [...st.lines, { ...BLANK[k] }] })} className="inline-flex items-center gap-1 rounded border border-line px-2 py-1 text-xs hover:bg-slate-50"><Plus className="h-3 w-3" aria-hidden />{KINDS[k][ar ? "ar" : "en"]}</button>)}
          </div>}
        </div>
      </div>

      <div className="space-y-4 xl:sticky xl:top-4 xl:self-start">
        <div className="rounded-lg border border-line bg-white p-4 text-sm">
          <div className="mb-3 text-xs font-semibold text-muted">{L("Price build-up", "تكوين السعر")}</div>
          <dl className="space-y-1.5 tabular-nums">
            {([["labour", L("Labour", "العمالة")], ["materials", L("Materials", "المواد")], ["hire", L("Scaffold hire", "إيجار السقالات")], ["transport", L("Transport", "النقل")], ["equipment", L("Equipment", "المعدات")]] as const).map(([k, lab]) => (
              <div key={k} className="flex justify-between"><dt className="text-muted">{lab}</dt><dd>{sarK(p.split[k])}</dd></div>
            ))}
            <div className="flex justify-between border-t border-line pt-1.5 font-medium"><dt>{L("Direct cost", "التكلفة المباشرة")}</dt><dd>{sarK(p.direct)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">{L("Overhead", "المصاريف العامة")} {st.overheadPct}%</dt><dd>{sarK(p.overhead)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">{L("Risk", "المخاطرة")} {st.riskPct}%</dt><dd>{sarK(p.risk)}</dd></div>
            <div className="flex justify-between font-medium"><dt>{L("Total cost", "إجمالي التكلفة")}</dt><dd>{sarK(p.cost)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">{L("Margin", "الهامش")} {st.marginPct}%</dt><dd>{sarK(p.margin)}</dd></div>
            <div className="flex justify-between border-t border-line pt-2 text-lg font-semibold"><dt>{L("Price", "السعر")}</dt><dd>{sarK(p.price)}</dd></div>
          </dl>
          <div className="mt-2 text-xs text-muted">{L(`${n0(p.manHours)} man-hours, about ${n0(p.crewDays)} crew-days (8 people, 10-hour shifts).`, `${n0(p.manHours)} ساعة عمل، نحو ${n0(p.crewDays)} يوم طاقم (8 أشخاص، ورديات 10 ساعات).`)}</div>
          {cardTotal > 0 && (
            <div className="mt-3 rounded-md bg-slate-50 p-2.5 text-xs">
              {L(`On the ${covered.length} lines ${rateSource}'s rate card covers, the card pays ${sarK(cardTotal)}; we price them at ${sarK(oursCovered)}, `, `في ${covered.length} بنود يغطيها جدول أسعار ${rateSource}، يدفع الجدول ${sarK(cardTotal)}؛ ونسعّرها بـ ${sarK(oursCovered)}، `)}
              <b>{oursCovered > cardTotal ? L(`${Math.round((oursCovered / cardTotal - 1) * 100)}% above the card`, `أعلى من الجدول بـ ${Math.round((oursCovered / cardTotal - 1) * 100)}%`) : L(`${Math.round((1 - oursCovered / cardTotal) * 100)}% below the card`, `أقل من الجدول بـ ${Math.round((1 - oursCovered / cardTotal) * 100)}%`)}</b>.
            </div>
          )}
        </div>
        <div className="rounded-lg border border-line bg-white p-4 text-sm">
          <div className="mb-2 text-xs font-semibold text-muted">{L("Rates and allowances", "المعدلات والمخصصات")}</div>
          <div className="grid grid-cols-2 gap-2">
            {([["labourRateSar", L("Labour SAR/h", "العمالة ريال/ساعة"), 1], ["overheadPct", L("Overhead %", "المصاريف العامة %"), 0.5], ["riskPct", L("Risk %", "المخاطرة %"), 0.5], ["marginPct", L("Margin %", "الهامش %"), 0.5]] as const).map(([k, lab, step]) => (
              <label key={k} className="block text-[11px] text-muted">{lab}<input type="number" min={0} step={step} disabled={readOnly} value={st[k]} onChange={(e) => set({ [k]: Number(e.target.value) } as Partial<State>)} className={inp} /></label>
            ))}
          </div>
          {!readOnly && <div className="mt-3 flex items-center gap-3">
            <button type="button" onClick={save} disabled={pending || !dirty} className="rounded-md bg-brand px-3 py-1.5 text-sm font-medium text-brand-ink hover:bg-brand/90 disabled:opacity-50">{pending ? L("Saving", "جارٍ الحفظ") : L("Save estimate", "حفظ التقدير")}</button>
            <span className="text-xs text-muted" role="status">{dirty ? L("Unsaved changes", "تغييرات غير محفوظة") : saved}</span>
          </div>}
        </div>
      </div>
    </div>
  );
}
