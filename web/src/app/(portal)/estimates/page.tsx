import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { contractPnl } from "@/lib/pnl";
import { CONDITIONS, type Condition } from "@/lib/estimate";
import { createEstimate } from "@/app/actions/estimates";
import { Btn, Card, Kpi, PageHeader, Pill, fmtDate } from "@/components/ui";
import { SERIES, STATUS } from "@/lib/palette";

export const dynamic = "force-dynamic";

const M = (v: number) => (Math.abs(v) >= 1e6 ? `SAR ${(v / 1e6).toFixed(2)}m` : `SAR ${Math.round(v / 1000)}k`);
const pct = (v: number) => `${v.toFixed(1)}%`;
const STATUS_LABEL: Record<string, [string, string]> = { DRAFT: ["Draft", "مسودة"], SENT: ["Sent", "مرسل"], WON: ["Won", "فوز"], LOST: ["Lost", "خسارة"] };
const STATUS_TONE: Record<string, "neutral" | "info" | "good" | "bad"> = { DRAFT: "neutral", SENT: "info", WON: "good", LOST: "bad" };

/** Estimates: every quote RGS has priced, how they turned out, and whether the won ones are making the margin we priced. */
export default async function Estimates() {
  const s = await requireSession();
  if (isClient(s) || !["ADMIN", "RGS_MANAGER"].includes(s.user.role)) notFound();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);

  const [ests, pnl, opps] = await Promise.all([
    prisma.estimate.findMany({ orderBy: { createdAt: "desc" }, include: { opportunity: { select: { number: true, bidDue: true } } } }),
    contractPnl(prisma),
    prisma.opportunity.findMany({ where: { stage: { notIn: ["WON", "LOST"] } }, include: { estimates: { select: { id: true } } }, orderBy: { bidDue: "asc" } }),
  ]);
  const open = ests.filter((e) => e.status === "DRAFT" || e.status === "SENT");
  const won = ests.filter((e) => e.status === "WON"), lost = ests.filter((e) => e.status === "LOST");
  const sum = (xs: typeof ests) => xs.reduce((a, e) => a + e.priceSar, 0);
  const winRate = won.length + lost.length ? (sum(won) / (sum(won) + sum(lost))) * 100 : 0;

  // the feedback loop: priced margin against what the running contract is forecast to deliver
  const byId = new Map(pnl.map((r) => [r.id, r]));
  const loop = won.filter((e) => e.contractId && byId.has(e.contractId)).map((e) => {
    const r = byId.get(e.contractId!)!;
    const earnedLabour = r.budgetByCat.LABOUR * (r.pctDone / 100);
    const labourRatio = earnedLabour > 0 ? r.costByCat.LABOUR / earnedLabour : 1;
    return { e, r, est: e.marginPct, del: r.forecastMarginPct, gap: r.forecastMarginPct - e.marginPct, labourRatio, pctDone: r.pctDone };
  }).sort((a, b) => a.gap - b.gap);
  const wEst = loop.reduce((a, x) => a + x.est * x.r.revenueAtCompletion, 0) / Math.max(1, loop.reduce((a, x) => a + x.r.revenueAtCompletion, 0));
  const wDel = loop.reduce((a, x) => a + x.del * x.r.revenueAtCompletion, 0) / Math.max(1, loop.reduce((a, x) => a + x.r.revenueAtCompletion, 0));
  const lo = Math.min(-5, ...loop.map((x) => Math.floor(x.del / 5) * 5)), hi = Math.max(20, ...loop.map((x) => Math.ceil(x.est / 5) * 5));
  const xp = (v: number) => ((v - lo) / (hi - lo)) * 100;
  const ticks = Array.from({ length: Math.round((hi - lo) / 5) + 1 }, (_, i) => lo + i * 5);

  // what the misses say about our labour norms: the condition factor that would have priced the hours we are actually using
  const lessons = (Object.keys(CONDITIONS) as Condition[]).map((c) => {
    const xs = loop.filter((x) => x.e.condition === c && x.pctDone >= 10);
    if (!xs.length) return null;
    const ratio = xs.reduce((a, x) => a + x.labourRatio, 0) / xs.length;
    return { c, ratio, used: CONDITIONS[c].factor, implied: CONDITIONS[c].factor * ratio, jobs: xs.map((x) => x.r.code) };
  }).filter((x): x is NonNullable<typeof x> => x !== null && Math.abs(x.ratio - 1) >= 0.05);
  // other cost lines running well over what the estimate allowed
  const otherMisses = loop.filter((x) => x.pctDone >= 10).flatMap((x) => (["MATERIALS", "EQUIPMENT", "TRANSPORT", "SUBCONTRACT"] as const).map((cat) => {
    const earned = x.r.budgetByCat[cat] * (x.pctDone / 100);
    return { code: x.r.code, cat, ratio: earned > 0 ? x.r.costByCat[cat] / earned : 1 };
  })).filter((m) => m.ratio >= 1.1).sort((a, b) => b.ratio - a.ratio);
  const CAT: Record<string, [string, string]> = { MATERIALS: ["Materials", "المواد"], EQUIPMENT: ["Equipment hire", "استئجار المعدات"], TRANSPORT: ["Transport", "النقل"], SUBCONTRACT: ["Subcontract", "مقاولو الباطن"] };

  const due = opps.filter((o) => o.estimates.length === 0);
  const sentWaiting = ests.filter((e) => e.status === "SENT");
  const expiring = sentWaiting.filter((e) => e.validUntil && e.validUntil.getTime() - Date.now() < 10 * 86_400_000);

  return (
    <div className="space-y-6">
      <PageHeader backdrop="dots"
        title={L("Estimates and quotes", "التقديرات وعروض الأسعار")}
        sub={L("Take-off to cost to priced quote, and what happened next. Won jobs are checked against the margin they are actually delivering, so the next estimate is priced on real productivity. RGS management only.", "من حصر الكميات إلى التكلفة إلى عرض السعر، وما حدث بعده. تُقارن الأعمال المكسوبة بالهامش الذي تحققه فعلاً، ليُسعَّر التقدير التالي على الإنتاجية الحقيقية. لإدارة RGS فقط.")}
        actions={<Link href="/crm" className="rounded-md border border-line bg-white px-3 py-1.5 text-sm">{L("Tenders & pipeline", "المناقصات وخط الفرص")}</Link>} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 [&>*]:h-full [&>a>div]:h-full">
        <Kpi label={L("Open quotes", "عروض مفتوحة")} value={M(sum(open))} sub={L(`${sentWaiting.length} sent, ${open.length - sentWaiting.length} in draft`, `${sentWaiting.length} مرسل، ${open.length - sentWaiting.length} مسودة`)} />
        <Kpi label={L("Win rate by value", "نسبة الفوز بالقيمة")} value={`${Math.round(winRate)}%`} sub={L(`${won.length} won, ${lost.length} lost`, `${won.length} فوز، ${lost.length} خسارة`)} tone={winRate >= 40 ? "good" : "warn"} />
        <Kpi label={L("Margin: priced vs delivering", "الهامش: المسعّر مقابل المتحقق")} value={ar ? `${pct(wEst)} ← ${pct(wDel)}` : `${pct(wEst)} → ${pct(wDel)}`} sub={L(`${loop.length} running contracts, weighted by value`, `${loop.length} عقود جارية، مرجحة بالقيمة`)} tone={wEst - wDel >= 2 ? "warn" : "good"} />
        <Kpi label={L("Tenders without a quote", "مناقصات بلا عرض سعر")} value={String(due.length)} sub={expiring.length ? L(`${expiring.length} sent quote expires within 10 days`, `${expiring.length} عرض مرسل ينتهي خلال 10 أيام`) : L("no quote expiring soon", "لا عروض تنتهي قريباً")} tone={due.length ? "warn" : "neutral"} />
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Card title={L("Did we price it right? Priced margin and the margin each job will finish at", "هل سعّرنا صحيحاً؟ الهامش المسعّر والهامش المتوقع عند الإنجاز")} className="xl:col-span-3">
          <div className="mb-3 flex flex-wrap gap-4 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border-2" style={{ borderColor: SERIES[0], background: "var(--surface, #fff)" }} />{L("Priced in the estimate", "في التقدير")}</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: SERIES[0] }} />{L("Forecast at completion", "المتوقع عند الإنجاز")}</span>
          </div>
          <div className="space-y-3" dir="ltr">
            {loop.map((x) => {
              const a = xp(x.est), b = xp(x.del), bad = x.del < 0, worse = x.gap <= -2;
              const tone = bad ? STATUS.critical : worse ? STATUS.warning : STATUS.good;
              return (
                <div key={x.e.id} className="grid grid-cols-[8.5rem_1fr_4.5rem] items-center gap-3 text-sm" title={`${x.r.code}: ${pct(x.est)} priced, ${pct(x.del)} forecast`}>
                  <Link href={`/estimates/${x.e.id}`} className="truncate hover:underline" ><span className="font-medium">{x.r.code}</span></Link>
                  <div className="relative h-6">
                    <div className="absolute inset-x-0 top-1/2 h-px bg-line" />
                    <div className="absolute top-0 bottom-0 w-px bg-slate-400" style={{ left: `${xp(0)}%` }} />
                    <div className="absolute top-1/2 h-0.5 -translate-y-1/2" style={{ left: `${Math.min(a, b)}%`, width: `${Math.abs(a - b)}%`, background: tone }} />
                    <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2" style={{ left: `${a}%`, borderColor: SERIES[0], background: "var(--surface, #fff)" }} />
                    <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white" style={{ left: `${b}%`, background: SERIES[0] }} />
                  </div>
                  <span className="text-end text-xs tabular-nums" style={{ color: x.gap < 0 ? "var(--color-tred, #b42318)" : undefined }}>{x.gap >= 0 ? "+" : ""}{x.gap.toFixed(1)} pt</span>
                </div>
              );
            })}
            <div className="grid grid-cols-[8.5rem_1fr_4.5rem] gap-3 text-[11px] text-muted">
              <span />
              <div className="relative h-4">{ticks.map((t) => <span key={t} className="absolute -translate-x-1/2 tabular-nums" style={{ left: `${xp(t)}%` }}>{t}%</span>)}</div>
              <span />
            </div>
          </div>
          <details className="mt-3 text-xs">
            <summary className="cursor-pointer text-muted">{L("View as table", "عرض كجدول")}</summary>
            <table className="mt-2 w-full"><thead><tr className="text-muted"><th className="text-start">{L("Contract", "العقد")}</th><th className="text-end">{L("Priced", "المسعّر")}</th><th className="text-end">{L("Forecast", "المتوقع")}</th><th className="text-end">{L("Done", "المنجز")}</th></tr></thead>
              <tbody>{loop.map((x) => <tr key={x.e.id}><td>{x.r.code}</td><td className="text-end tabular-nums">{pct(x.est)}</td><td className="text-end tabular-nums"><bdi dir="ltr">{pct(x.del)}</bdi></td><td className="text-end tabular-nums">{Math.round(x.pctDone)}%</td></tr>)}</tbody></table>
          </details>
        </Card>

        <Card title={L("Where our estimates miss", "أين تخطئ تقديراتنا")} className="xl:col-span-2">
          {lessons.length + otherMisses.length === 0 ? <p className="text-sm text-muted">{L("Labour on running jobs is within 5% of what we priced.", "العمالة في الأعمال الجارية ضمن 5% مما سعّرناه.")}</p> : (
            <ul className="space-y-3 text-sm">
              {lessons.map((x) => (
                <li key={x.c} className="flex gap-2.5">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: x.ratio > 1 ? STATUS.warning : STATUS.good }} />
                  <span>{ar
                    ? <>{CONDITIONS[x.c].ar}: العمالة الفعلية {x.ratio > 1 ? "أعلى" : "أقل"} بـ {Math.round(Math.abs(x.ratio - 1) * 100)}% من المسعّر ({x.jobs.join("، ")}). سعّرنا بمعامل {x.used.toFixed(2)}؛ الساعات الفعلية تعني <b>{x.implied.toFixed(2)}</b>.</>
                    : <>{CONDITIONS[x.c].en}: labour is running {Math.round(Math.abs(x.ratio - 1) * 100)}% {x.ratio > 1 ? "over" : "under"} what we priced ({x.jobs.join(", ")}). We priced it at a factor of {x.used.toFixed(2)}; the hours we are using point to <b>{x.implied.toFixed(2)}</b>.</>}</span>
                </li>
              ))}
              {otherMisses.map((m) => (
                <li key={m.code + m.cat} className="flex gap-2.5">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: STATUS.warning }} />
                  <span>{L(`${CAT[m.cat][0]} on ${m.code} is running ${Math.round((m.ratio - 1) * 100)}% over the estimate. Check the norm before the next quote with this scope.`, `${CAT[m.cat][1]} في ${m.code} أعلى من التقدير بـ ${Math.round((m.ratio - 1) * 100)}%. راجع المعيار قبل العرض التالي بنفس النطاق.`)}</span>
                </li>
              ))}
              <li className="rounded bg-slate-50 p-2 text-xs text-slate-600">{L("The estimate editor warns when a new quote uses a condition whose running jobs are over on labour.", "ينبّه محرر التقدير عند استخدام ظرف موقع أعمالُه الجارية تتجاوز العمالة.")}</li>
            </ul>
          )}
          {lost.length > 0 && (
            <div className="mt-4 border-t border-line pt-3">
              <div className="mb-2 text-xs font-semibold text-muted">{L("Why we lost", "لماذا خسرنا")}</div>
              <ul className="space-y-1.5 text-sm">
                {lost.map((e) => (
                  <li key={e.id}><span className="font-medium">{e.client}</span>, {M(e.priceSar)}: {e.lostReason}{e.winnerPriceSar ? L(` (winner ${M(e.winnerPriceSar)}, we were ${Math.round((e.priceSar / e.winnerPriceSar - 1) * 100)}% higher)`, ` (الفائز ${M(e.winnerPriceSar)}، كنا أعلى بـ ${Math.round((e.priceSar / e.winnerPriceSar - 1) * 100)}%)`) : ""}</li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      </div>

      <Card title={L("All estimates", "كل التقديرات")} actions={
        <form action={createEstimate} className="flex flex-wrap items-center gap-2 text-sm">
          <select name="opportunityId" className="max-w-64 rounded border border-line px-2 py-1" aria-label={L("Tender", "المناقصة")}>
            <option value="">{L("Blank estimate", "تقدير فارغ")}</option>
            {due.map((o) => <option key={o.id} value={o.id}>{o.number}: {o.title}</option>)}
          </select>
          <Btn className="!py-1">{L("New estimate", "تقدير جديد")}</Btn>
        </form>}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead><tr className="border-b border-line text-xs text-muted">
              {[L("Estimate", "التقدير"), L("Client and scope", "العميل والنطاق"), L("Site condition", "ظرف الموقع"), L("Price", "السعر"), L("Margin", "الهامش"), L("Status", "الحالة"), L("Date", "التاريخ")].map((h, i) => <th key={i} className={`px-3 py-2 font-medium ${i >= 3 && i <= 4 ? "text-end" : "text-start"}`}>{h}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-line">
              {ests.map((e) => (
                <tr key={e.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2"><Link href={`/estimates/${e.id}`} className="whitespace-nowrap font-mono text-xs hover:underline">{e.number}</Link>{e.opportunity && <div className="font-mono text-[11px] text-muted">{e.opportunity.number}</div>}</td>
                  <td className="px-3 py-2"><Link href={`/estimates/${e.id}`} className="font-medium hover:underline">{e.title}</Link><div className="text-xs text-muted">{e.client}</div></td>
                  <td className="px-3 py-2 text-xs">{CONDITIONS[e.condition as Condition]?.[ar ? "ar" : "en"] ?? e.condition}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-end tabular-nums">{M(e.priceSar)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{pct(e.marginPct)}</td>
                  <td className="px-3 py-2"><Pill tone={STATUS_TONE[e.status]}>{STATUS_LABEL[e.status]?.[ar ? 1 : 0] ?? e.status}</Pill></td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-muted">{fmtDate(e.decidedAt ?? e.sentAt ?? e.createdAt, s.lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
