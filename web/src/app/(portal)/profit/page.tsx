import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { contractPnl, monthlyPnl, cashForecast, COST_CATS, COST_LABEL, OVERRUN_HINT } from "@/lib/pnl";
import { Card, Kpi, PageHeader, Pill } from "@/components/ui";
import { Columns, Lines } from "@/components/charts";
import { SERIES, STATUS } from "@/lib/palette";

export const dynamic = "force-dynamic";

const sarShort = (v: number) => {
  const a = Math.abs(v), sign = v < 0 ? "-" : "";
  return a >= 1_000_000 ? `${sign}SAR ${(a / 1_000_000).toFixed(2)}m` : a >= 1000 ? `${sign}SAR ${Math.round(a / 1000)}k` : `${sign}SAR ${Math.round(a)}`;
};
const sarFull = (v: number) => `SAR ${Math.round(v).toLocaleString("en-US")}`;
const pct = (v: number) => `${v.toFixed(1)}%`;

/** Profit per contract and the 12-week cash forecast. RGS management only. */
export default async function Profit() {
  const s = await requireSession();
  if (isClient(s) || !["ADMIN", "RGS_MANAGER"].includes(s.user.role)) notFound();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const locale = ar ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB";
  const tableLabel = L("View as table", "عرض كجدول");

  const [rows, monthly, cash] = await Promise.all([contractPnl(prisma), monthlyPnl(prisma, 4), cashForecast(prisma)]);
  const tot = (k: "claimed" | "cost" | "revenueAtCompletion" | "forecastMargin" | "budget") => rows.reduce((a, r) => a + r[k], 0);
  const marginToDate = tot("claimed") - tot("cost");
  const forecastPct = (tot("forecastMargin") / tot("revenueAtCompletion")) * 100;
  const budgetPct = ((tot("revenueAtCompletion") - tot("budget")) / tot("revenueAtCompletion")) * 100;
  const belowFloor = cash.balance.findIndex((b) => b < cash.floor);
  const overdue = cash.items.filter((i) => i.status === "OVERDUE");
  const day = (d: Date) => d.toLocaleDateString(locale, { day: "numeric", month: "short", timeZone: "Asia/Riyadh" });

  // what needs the owner's attention, worst first
  const attention: { tone: "bad" | "warn"; en: string; ar: string }[] = [];
  for (const r of [...rows].sort((a, b) => a.forecastMarginPct - b.forecastMarginPct)) {
    const top = r.overruns[0];
    const why = top ? { en: `${COST_LABEL[top.cat][0]} is ${sarShort(top.overSar)} (${Math.round(top.overPct)}%) over its budget so far: ${OVERRUN_HINT[top.cat][0]}.`, ar: `${COST_LABEL[top.cat][1]} أعلى من الميزانية بـ ${sarShort(top.overSar)} (${Math.round(top.overPct)}%) حتى الآن: ${OVERRUN_HINT[top.cat][1]}.` } : { en: "", ar: "" };
    if (r.forecastMargin < 0) attention.push({ tone: "bad", en: `${r.code} for ${r.client} is heading for a loss of ${sarShort(-r.forecastMargin)} at completion. ${why.en}`, ar: `${r.code} لـ ${r.client} متجه إلى خسارة ${sarShort(-r.forecastMargin)} عند الإنجاز. ${why.ar}` });
    else if (r.budgetMarginPct - r.forecastMarginPct >= 3) attention.push({ tone: "warn", en: `${r.code} for ${r.client} will finish at $<bdi dir="ltr">{pct(r.forecastMarginPct)}</bdi> margin against ${pct(r.budgetMarginPct)} budgeted, ${sarShort((r.budgetMarginPct - r.forecastMarginPct) / 100 * r.revenueAtCompletion)} less profit. ${why.en}`, ar: `${r.code} لـ ${r.client} سينتهي بهامش $<bdi dir="ltr">{pct(r.forecastMarginPct)}</bdi> مقابل ${pct(r.budgetMarginPct)} في الميزانية، أي ربح أقل بـ ${sarShort((r.budgetMarginPct - r.forecastMarginPct) / 100 * r.revenueAtCompletion)}. ${why.ar}` });
  }
  if (belowFloor >= 0) attention.push({ tone: "bad", en: `Cash falls below the ${sarShort(cash.floor)} minimum in the week of ${day(cash.rows[belowFloor].from)} and reaches ${sarShort(cash.low.sar)} in the week of ${day(cash.low.from)}.${overdue.length ? ` Collecting ${overdue.map((o) => `${o.label} from ${o.client} (${sarShort(o.amountSar)})`).join(", ")}, already overdue, is the quickest fix.` : ""}`, ar: `ينخفض النقد عن الحد الأدنى ${sarShort(cash.floor)} في أسبوع ${day(cash.rows[belowFloor].from)} ويصل إلى ${sarShort(cash.low.sar)} في أسبوع ${day(cash.low.from)}.${overdue.length ? ` أسرع حل هو تحصيل ${overdue.map((o) => `${o.label} من ${o.client} (${sarShort(o.amountSar)})`).join("، ")} المتأخر.` : ""}` });

  const forecastTone = (r: (typeof rows)[number]) => (r.forecastMargin < 0 ? "bad" : r.budgetMarginPct - r.forecastMarginPct >= 3 ? "warn" : "good");
  const monthLabels = monthly.keys.map((k) => new Date(`${k}-15T00:00:00Z`).toLocaleDateString(locale, { month: "short", year: "2-digit" }));
  // the current month is only partly claimed and costed, so the chart shows complete months
  const full = monthly.keys.length - 1;
  const weekLabels = cash.rows.map((r) => day(r.from));
  const earned = (cat: (typeof COST_CATS)[number]) => rows.reduce((a, r) => a + r.budgetByCat[cat] * (r.pctDone / 100), 0);
  const actual = (cat: (typeof COST_CATS)[number]) => rows.reduce((a, r) => a + r.costByCat[cat], 0);

  return (
    <div className="space-y-6">
      <PageHeader backdrop="waves"
        title={L("Profit and cash", "الربح والنقد")}
        sub={L("Margin on every contract today and at completion, where the money is leaking, and the cash position for the next 12 weeks. RGS management only.", "هامش كل عقد اليوم وعند الإنجاز، وأين يتسرب المال، والوضع النقدي للأسابيع الـ12 القادمة. لإدارة RGS فقط.")}
        actions={<Link href="/commercial" className="rounded-md border border-line bg-white px-3 py-1.5 text-sm">{L("Contracts and valuations", "العقود والمستخلصات")}</Link>} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6 [&>*]:h-full [&>a>div]:h-full">
        <Kpi label={L("Claimed to date", "المطالب به حتى الآن")} value={sarShort(tot("claimed"))} sub={L(`of ${sarShort(tot("revenueAtCompletion"))} in contracts`, `من ${sarShort(tot("revenueAtCompletion"))} قيمة العقود`)} />
        <Kpi label={L("Cost to date", "التكلفة حتى الآن")} value={sarShort(tot("cost"))} sub={sarFull(tot("cost"))} />
        <Kpi label={L("Margin to date", "الهامش حتى الآن")} value={pct((marginToDate / tot("claimed")) * 100)} sub={sarShort(marginToDate)} tone={marginToDate > 0 ? "good" : "bad"} />
        <Kpi label={L("Forecast margin at completion", "الهامش المتوقع عند الإنجاز")} value={pct(forecastPct)} sub={L(`${pct(budgetPct)} budgeted, ${sarShort(tot("forecastMargin"))}`, `${pct(budgetPct)} في الميزانية، ${sarShort(tot("forecastMargin"))}`)} tone={budgetPct - forecastPct >= 1 ? "warn" : "good"} />
        <Kpi label={L("Cash today", "النقد اليوم")} value={sarShort(cash.opening)} sub={L(`minimum ${sarShort(cash.floor)}`, `الحد الأدنى ${sarShort(cash.floor)}`)} />
        <Kpi label={L("Lowest cash, next 12 weeks", "أدنى نقد خلال 12 أسبوعاً")} value={sarShort(cash.low.sar)} sub={L(`week of ${day(cash.low.from)}`, `أسبوع ${day(cash.low.from)}`)} tone={cash.low.sar < cash.floor ? "bad" : "good"} />
      </div>

      {attention.length > 0 && (
        <Card title={L("Needs your attention", "يتطلب انتباهك")}>
          <ul className="space-y-2.5 text-sm">
            {attention.map((a, i) => (
              <li key={i} className="flex gap-2.5"><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: a.tone === "bad" ? STATUS.critical : STATUS.warning }} /><span>{ar ? a.ar : a.en}</span></li>
            ))}
          </ul>
        </Card>
      )}

      <Card title={L("Margin by contract", "الهامش حسب العقد")}>
        <div className="-mx-4 overflow-x-auto">
          <table className="w-full min-w-[920px] text-sm">
            <thead className="text-start text-xs text-muted">
              <tr className="border-b border-line">
                {[L("Contract", "العقد"), L("Claimed", "المطالب به"), L("Cost to date", "التكلفة"), L("Margin to date", "الهامش حتى الآن"), L("Budget", "الميزانية"), L("Forecast at completion", "المتوقع عند الإنجاز"), L("Biggest overrun", "أكبر تجاوز")].map((h) => <th key={h} className="px-4 py-2 text-start font-medium">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="px-4 py-3"><div className="font-medium">{r.code}</div><div className="text-xs text-muted">{r.client}{ar ? "، " : ", "}{r.sites.join(ar ? "، " : ", ")}</div></td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                    <div>{sarShort(r.claimed)}</div>
                    <div className="mt-1 flex items-center gap-2"><div className="h-1.5 w-20 overflow-hidden rounded-full bg-surface"><div className="h-full rounded-full" style={{ width: `${Math.min(100, r.pctDone)}%`, background: SERIES[0] }} /></div><span className="text-xs text-muted">{Math.round(r.pctDone)}%</span></div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums">{sarShort(r.cost)}</td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums"><div><bdi dir="ltr">{pct(r.marginToDatePct)}</bdi></div><div className="text-xs text-muted"><bdi dir="ltr">{sarShort(r.marginToDate)}</bdi></div></td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums">{pct(r.budgetMarginPct)}</td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums"><Pill tone={forecastTone(r)}><bdi dir="ltr">{pct(r.forecastMarginPct)}</bdi></Pill><div className="mt-1 text-xs text-muted"><bdi dir="ltr">{sarShort(r.forecastMargin)}</bdi></div></td>
                  <td className="px-4 py-3 text-xs">{r.overruns[0] ? <><div className="font-medium">{L(COST_LABEL[r.overruns[0].cat][0], COST_LABEL[r.overruns[0].cat][1])} +{sarShort(r.overruns[0].overSar)} ({Math.round(r.overruns[0].overPct)}%)</div><div className="text-muted">{L(OVERRUN_HINT[r.overruns[0].cat][0], OVERRUN_HINT[r.overruns[0].cat][1])}</div></> : <span className="text-muted">{L("Every cost line within budget", "كل البنود ضمن الميزانية")}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted">{L("Revenue is the work claimed in valuations. The forecast takes each cost line on its own: a line running over keeps its overrun rate to the end, a line running under finishes at budget, so savings are not counted before they happen.", "الإيراد هو قيمة الأعمال المطالب بها في المستخلصات. يحسب التوقع كل بند تكلفة على حدة: البند المتجاوز يستمر بنفس نسبة التجاوز، والبند الأقل ينتهي عند الميزانية، فلا تُحتسب الوفورات قبل حدوثها.")}</p>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={L("Claimed and cost by month", "المطالب به والتكلفة حسب الشهر")}>
          <Columns labels={monthLabels.slice(0, full)} width={520} height={200} tableLabel={tableLabel}
            series={[{ name: L("Claimed", "المطالب به"), color: SERIES[0], values: monthly.revenue.slice(0, full).map(Math.round) }, { name: L("Cost", "التكلفة"), color: SERIES[1], values: monthly.cost.slice(0, full).map(Math.round) }]} />
          <p className="mt-2 text-xs text-muted">{monthly.keys.slice(0, full).map((k, i) => `${monthLabels[i]}: ${pct(monthly.revenue[i] ? ((monthly.revenue[i] - monthly.cost[i]) / monthly.revenue[i]) * 100 : 0)}`).join(ar ? "، " : ", ")} {L("margin. The current month is left out until it is claimed.", "هامش. يُستبعد الشهر الحالي حتى تتم المطالبة به.")}</p>
        </Card>
        <Card title={L("Cost against budget for the work done, all contracts", "التكلفة مقابل ميزانية الأعمال المنجزة، كل العقود")}>
          <Columns labels={COST_CATS.map((c) => L(COST_LABEL[c][0], COST_LABEL[c][1]))} width={520} height={200} tableLabel={tableLabel}
            series={[{ name: L("Budget for work done", "ميزانية الأعمال المنجزة"), color: SERIES[0], values: COST_CATS.map((c) => Math.round(earned(c))) }, { name: L("Actual cost", "التكلفة الفعلية"), color: SERIES[1], values: COST_CATS.map((c) => Math.round(actual(c))) }]} />
        </Card>
      </div>

      <section aria-labelledby="cash-title" className="space-y-3">
        <h2 id="cash-title" className="text-lg font-semibold">{L("Cash, next 12 weeks", "النقد، الأسابيع الـ12 القادمة")}</h2>
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title={L("Money in and out by week", "الداخل والخارج أسبوعياً")}>
            <Columns labels={weekLabels} width={520} height={200} tableLabel={tableLabel}
              series={[{ name: L("Money in", "الداخل"), color: SERIES[2], values: cash.rows.map((r) => Math.round(r.cashIn)) }, { name: L("Money out", "الخارج"), color: SERIES[1], values: cash.rows.map((r) => Math.round(r.cashOut)) }]} />
            <p className="mt-2 text-xs text-muted">{L(`Out: payroll about ${sarShort(cash.payrollMonthly)} on the 27th, suppliers, hire and site costs about ${sarShort(cash.rows[0].suppliers + cash.rows[0].overhead)} a week, from the last 8 weeks of the ledger.`, `الخارج: رواتب نحو ${sarShort(cash.payrollMonthly)} يوم 27، والموردون والاستئجار ومصاريف المواقع نحو ${sarShort(cash.rows[0].suppliers + cash.rows[0].overhead)} أسبوعياً، من آخر 8 أسابيع في السجل.`)}</p>
          </Card>
          <Card title={L("Cash balance at the end of each week", "الرصيد النقدي في نهاية كل أسبوع")}>
            <Lines labels={weekLabels} height={200} tableLabel={tableLabel}
              series={[{ name: L("Cash balance", "الرصيد النقدي"), color: SERIES[0], values: cash.balance.map(Math.round) }, { name: L("Minimum to hold", "الحد الأدنى"), color: STATUS.critical, values: cash.balance.map(() => cash.floor) }]} />
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <Pill tone={cash.low.sar < cash.floor ? "bad" : "good"}>{L(`Lowest ${sarShort(cash.low.sar)}, week of ${day(cash.low.from)}`, `الأدنى ${sarShort(cash.low.sar)}، أسبوع ${day(cash.low.from)}`)}</Pill>
              <Pill>{L(`Minimum to hold ${sarShort(cash.floor)}`, `الحد الأدنى ${sarShort(cash.floor)}`)}</Pill>
              {belowFloor >= 0 && <Pill tone="warn">{L(`${cash.balance.filter((b) => b < cash.floor).length} of 12 weeks below the minimum`, `${cash.balance.filter((b) => b < cash.floor).length} من 12 أسبوعاً تحت الحد الأدنى`)}</Pill>}
            </div>
          </Card>
        </div>

        <Card title={L("Money expected in", "المبالغ المتوقع تحصيلها")} actions={<Link href="/billing" className="text-xs text-brand">{L("Invoices", "الفواتير")}</Link>}>
          <div className="-mx-4 overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="text-xs text-muted"><tr className="border-b border-line">{[L("Claim", "المستخلص"), L("Client", "العميل"), L("Net amount", "الصافي"), L("Expected", "المتوقع"), L("Status", "الحالة")].map((h) => <th key={h} className="px-4 py-2 text-start font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">
                {cash.items.filter((i) => i.due.getTime() < cash.rows[cash.rows.length - 1].from.getTime() + 7 * 86_400_000).map((i) => (
                  <tr key={i.label}>
                    <td className="px-4 py-2.5"><bdi className="font-medium">{i.label}</bdi></td>
                    <td className="px-4 py-2.5">{i.client}</td>
                    <td className="px-4 py-2.5 tabular-nums">{sarFull(i.amountSar)}</td>
                    <td className="px-4 py-2.5 tabular-nums">{day(i.due)}</td>
                    <td className="px-4 py-2.5"><div className="flex flex-wrap items-center gap-2"><Pill tone={i.status === "OVERDUE" ? "bad" : i.status === "FORECAST" ? "info" : "neutral"}>{i.status === "OVERDUE" ? L("Overdue", "متأخر") : i.status === "FORECAST" ? L("Forecast", "متوقع") : L("On terms", "ضمن المهلة")}</Pill><span className="text-xs text-muted">{ar ? i.noteAr : i.note}</span></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </section>
    </div>
  );
}
