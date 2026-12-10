import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { plan, premium, rankSubs, weekStarts, weekEnd, HOURS_PER_WEEK, MAX_PER_FOREMAN, OWN_RATE_SAR_HOUR, type TradeWeek } from "@/lib/manpower";
import { TRADE_LABEL } from "@/lib/training";
import { certEn, certAr } from "@/lib/eligibility";
import { bookSubcontractor, setNeed } from "@/app/actions/manpower";
import { Btn, Card, Kpi, PageHeader } from "@/components/ui";
import { Columns } from "@/components/charts";
import { ActionForm } from "@/components/ActionForm";
import { SERIES, STATUS } from "@/lib/palette";

export const dynamic = "force-dynamic";

const DAY = 86_400_000;
const TRADES = Object.keys(TRADE_LABEL);
const k = (v: number) => (Math.abs(v) >= 1e6 ? `SAR ${(v / 1e6).toFixed(2)}m` : `SAR ${Math.round(v / 1000)}k`);

type Todo = { tone: "bad" | "warn" | "info"; en: string; ar: string; form?: { subId: string; trade: string; siteId: string; headcount: number; from: string; weeks: number }; href?: { to: string; en: string; ar: string } };

/** The next four weeks of manpower: what each trade needs, what we have, the gaps and what to do about them. */
export default async function Manpower() {
  const s = await requireSession();
  if (isClient(s) || !["ADMIN", "RGS_MANAGER", "SUPERVISOR", "HR"].includes(s.user.role)) notFound();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const mgmt = ["ADMIN", "RGS_MANAGER"].includes(s.user.role);
  const locale = ar ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB";
  const day = (d: Date) => d.toLocaleDateString(locale, { day: "numeric", month: "short", timeZone: "Asia/Riyadh" });
  const tl = (t: string) => TRADE_LABEL[t]?.[ar ? "ar" : "en"] ?? t;
  const sep = ar ? "، " : ", ";

  const now = new Date();
  const weeks = weekStarts(now, 4);
  const [workers, needs, bookings, sites, subs] = await Promise.all([
    prisma.worker.findMany({ include: { certifications: { select: { type: true, expiresAt: true } } } }),
    prisma.manpowerNeed.findMany({ where: { weekStart: { in: weeks } } }),
    prisma.subcontractBooking.findMany({ where: { status: { not: "CANCELLED" } }, include: { subcontractor: { select: { name: true } } } }),
    prisma.site.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true, requiredCerts: true } }),
    prisma.subcontractor.findMany(),
  ]);
  const rows = plan({ weeks, trades: TRADES, workers, needs, bookings, sites });
  const cell = (t: string, i: number) => rows.find((r) => r.trade === t && r.weekStart.getTime() === weeks[i].getTime())!;
  const perWeek = weeks.map((_, i) => rows.filter((r) => r.weekStart.getTime() === weeks[i].getTime()));
  const sum = (xs: TradeWeek[], f: (r: TradeWeek) => number) => xs.reduce((a, r) => a + f(r), 0);
  const need = perWeek.map((w) => sum(w, (r) => r.need));
  const peak = need.indexOf(Math.max(...need));
  const gapWeeks = perWeek.map((w) => sum(w, (r) => r.gap));
  const subCover = perWeek.map((w) => sum(w, (r) => Math.min(r.booked, Math.max(0, r.need - r.own))));
  const livePremium = bookings.filter((b) => (b.status === "CONFIRMED" || b.status === "ON_SITE")).reduce((a, b) => {
    const wks = weeks.filter((ws) => b.from.getTime() <= weekEnd(ws).getTime() && b.to.getTime() >= ws.getTime()).length;
    return a + premium(b.headcount, wks, b.rateSarHour);
  }, 0);
  const siteCode = new Map(sites.map((x) => [x.id, x.code]));

  // ---------- what to do, most urgent first ----------
  const todo: Todo[] = [];
  for (const t of TRADES) {
    const gaps = weeks.map((_, i) => cell(t, i).gap);
    const idx = gaps.map((g, i) => (g > 0 ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) continue;
    const future = idx.filter((i) => i > 0);
    if (!future.length) {
      todo.push({ tone: "warn", en: `${tl(t)}: ${gaps[0]} short this week, covered with overtime. Nothing is short from next week.`, ar: `${tl(t)}: نقص ${gaps[0]} هذا الأسبوع يُغطى بالعمل الإضافي. لا نقص من الأسبوع القادم.` });
      continue;
    }
    const startI = future[0];
    const span = future;
    const head = Math.max(...span.map((i) => gaps[i]));
    // the site needing most of this trade in the first gap week gets the crew
    const siteRow = [...cell(t, startI).sites].sort((a, b) => b.need - a.need)[0];
    const site = sites.find((x) => x.id === siteRow?.siteId) ?? sites[0];
    const from = weeks[startI];
    const to = new Date(from.getTime() + span.length * 7 * DAY - DAY);
    const ranked = rankSubs(subs, t, site, to);
    const best = ranked.find((r) => r.ok);
    const weeksTxt = idx.map((i) => `${gaps[i]} (${L("week of", "أسبوع")} ${day(weeks[i])})`).join(sep);
    const base = { en: `${tl(t)}: short ${weeksTxt}${idx.includes(0) ? ". This week's gap is being covered with overtime" : ""}.`, ar: `${tl(t)}: نقص ${weeksTxt}${idx.includes(0) ? ". يُغطى نقص هذا الأسبوع بالعمل الإضافي" : ""}.` };
    if (best) {
      const p = premium(head, span.length, best.sub.rateSarHour);
      todo.push({ tone: "bad", en: `${base.en} Book ${head} from ${best.sub.name} for ${site.code} at SAR ${best.sub.rateSarHour}/h (score ${best.score}${best.sub.aramcoApproved ? ", Aramco approved" : ""}): SAR ${Math.round(p).toLocaleString("en-US")} more than our own crews for the same hours.${ranked.filter((r) => !r.ok).map((r) => ` ${r.sub.name} is out: ${r.why.map((w) => w.en).join(", ")}.`).join("")}`,
        ar: `${base.ar} احجز ${head} من ${best.sub.nameAr} لموقع ${site.code} بسعر ${best.sub.rateSarHour} ريال/ساعة (التقييم ${best.score}): أعلى بـ ${Math.round(p).toLocaleString("en-US")} ريال من طواقمنا لنفس الساعات.${ranked.filter((r) => !r.ok).map((r) => ` ${r.sub.nameAr} مستبعد: ${r.why.map((w) => w.ar).join("، ")}.`).join("")}`,
        form: { subId: best.sub.id, trade: t, siteId: site.id, headcount: head, from: from.toISOString(), weeks: span.length } });
    } else {
      todo.push({ tone: "bad", en: `${base.en} No subcontractor can be booked: ${ranked.length ? ranked.map((r) => `${r.sub.name} (${r.why.map((w) => w.en).join(", ")})`).join("; ") : "none on the register supplies this trade"}. Chase the lapsed document, or move work.`,
        ar: `${base.ar} لا يمكن حجز أي مقاول باطن: ${ranked.length ? ranked.map((r) => `${r.sub.nameAr} (${r.why.map((w) => w.ar).join("، ")})`).join("؛ ") : "لا يوجد مورد لهذه المهنة"}. تابع المستند المنتهي أو أعد توزيع العمل.`,
        href: { to: "/subcontractors", en: "Subcontractors", ar: "مقاولو الباطن" } });
    }
  }
  // certificates: people we have but cannot send to a site
  for (const site of sites) {
    const byWeek = weeks.map((_, i) => perWeek[i].flatMap((r) => r.sites.filter((x) => x.siteId === site.id).map((x) => ({ ...x, trade: r.trade }))));
    const short = byWeek.map((xs) => xs.reduce((a, x) => a + x.qualifiedShort, 0));
    const wi = short.indexOf(Math.max(...short));
    if (short[wi] < 3) continue;
    const certs = [...new Set(byWeek[wi].filter((x) => x.qualifiedShort > 0).map((x) => x.missingCert).filter(Boolean))] as string[];
    const trades = byWeek[wi].filter((x) => x.qualifiedShort > 0).map((x) => `${x.qualifiedShort} ${tl(x.trade).toLowerCase()}`);
    todo.push({ tone: "warn", en: `${site.code} requires ${certs.map(certEn).join(" and ")}. In the week of ${day(weeks[wi])}, ${short[wi]} of the people planned there are available but hold no valid certificate (${trades.join(", ")}). A one-day course before ${day(weeks[wi])} fixes it for good; subcontract crews must arrive certified.`,
      ar: `${site.code} يتطلب ${certs.map(certAr).join(" و")}. في أسبوع ${day(weeks[wi])}، ${short[wi]} من المخطط لهم متاحون لكن بلا شهادة سارية. دورة ليوم واحد قبل ${day(weeks[wi])} تحل المشكلة نهائياً.`,
      href: { to: "/workforce/training", en: "Training and renewals", ar: "التدريب والتجديد" } });
  }
  // supervision
  for (const site of sites) for (let i = 0; i < 4; i++) {
    const here = needs.filter((n) => n.siteId === site.id && n.weekStart.getTime() === weeks[i].getTime());
    const foremen = here.filter((n) => n.trade === "SCAFFOLD_FOREMAN").reduce((a, n) => a + n.headcount, 0);
    const crew = here.filter((n) => n.trade !== "SCAFFOLD_FOREMAN").reduce((a, n) => a + n.headcount, 0);
    if (crew > 0 && crew / Math.max(1, foremen) > MAX_PER_FOREMAN) {
      const add = Math.ceil(crew / MAX_PER_FOREMAN) - foremen;
      const spare = cell("SCAFFOLD_FOREMAN", i).surplus;
      todo.push({ tone: "warn", en: `${site.code}, week of ${day(weeks[i])}: ${crew} workers under ${foremen} ${foremen === 1 ? "foreman" : "foremen"}, more than ${MAX_PER_FOREMAN} each. Plan ${add} more; ${spare} foremen are free that week.`, ar: `${site.code}، أسبوع ${day(weeks[i])}: ${crew} عاملاً تحت ${foremen} رؤساء عمال، أكثر من ${MAX_PER_FOREMAN} لكل منهم. خطط لـ ${add} إضافيين؛ ${spare} متاحون ذلك الأسبوع.` });
      break;
    }
  }
  // spare capacity
  for (const t of TRADES) {
    const i = weeks.findIndex((_, j) => j > 0 && cell(t, j).surplus >= 8);
    if (i < 0) continue;
    const c = cell(t, i);
    todo.push({ tone: "info", en: `${tl(t)}: ${c.surplus} more available than planned in the week of ${day(weeks[i])}. Bring leave forward, release subcontract crews first, or offer the hours to a client with open work.`, ar: `${tl(t)}: ${c.surplus} متاحون أكثر من المخطط في أسبوع ${day(weeks[i])}. قدّم الإجازات، وأنهِ طواقم الباطن أولاً، أو اعرض الساعات على عميل لديه أعمال.` });
  }

  const tone = (r: TradeWeek) => (r.gap > 0 ? "bad" : r.booked > 0 && r.need > r.own ? "warn" : "ok");
  const color = { bad: STATUS.critical, warn: STATUS.warning, ok: STATUS.good, info: STATUS.neutral };

  return (
    <div className="space-y-6">
      <PageHeader backdrop="topography"
        title={L("Manpower plan, next 4 weeks", "خطة القوى العاملة، الأسابيع الأربعة القادمة")}
        sub={L("What every site needs by trade, week by week, against the people we actually have: on rotation, fit, iqama valid, certified for the site. Gaps are filled from approved subcontractors whose papers are in date.", "ما يحتاجه كل موقع حسب المهنة أسبوعاً بأسبوع، مقابل من لدينا فعلاً: على رأس العمل ولائقون وإقاماتهم سارية ومعتمدون للموقع. تُسد الفجوات من مقاولي باطن معتمدين ومستنداتهم سارية.")}
        actions={<Link href="/subcontractors" className="rounded-md border border-line bg-white px-3 py-1.5 text-sm">{L("Subcontractors", "مقاولو الباطن")}</Link>} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 [&>*]:h-full [&>a>div]:h-full">
        <Kpi label={L("Planned headcount at peak", "العدد المخطط في الذروة")} value={String(need[peak])} sub={L(`week of ${day(weeks[peak])}`, `أسبوع ${day(weeks[peak])}`)} />
        <Kpi label={L("Own workers available this week", "عمالنا المتاحون هذا الأسبوع")} value={String(sum(perWeek[0], (r) => r.pool))} sub={L(`of ${workers.length}: ${workers.length - sum(perWeek[0], (r) => r.pool)} on leave, unfit or with a lapsed iqama`, `من ${workers.length}: ${workers.length - sum(perWeek[0], (r) => r.pool)} في إجازة أو غير لائقين أو إقامتهم منتهية`)} />
        <Kpi label={L("Still short", "النقص المتبقي")} value={L(`${Math.max(...gapWeeks)} people`, `${Math.max(...gapWeeks)} أشخاص`)} sub={L(`worst week ${day(weeks[gapWeeks.indexOf(Math.max(...gapWeeks))])}, after subcontract crews`, `أسوأ أسبوع ${day(weeks[gapWeeks.indexOf(Math.max(...gapWeeks))])}، بعد طواقم الباطن`)} tone={Math.max(...gapWeeks) > 0 ? "bad" : "good"} />
        <Kpi label={L("Subcontract premium, 4 weeks", "علاوة مقاولي الباطن، 4 أسابيع")} value={k(livePremium)} sub={L(`over our own SAR ${OWN_RATE_SAR_HOUR}/h for the same hours`, `فوق تكلفتنا ${OWN_RATE_SAR_HOUR} ريال/ساعة لنفس الساعات`)} tone={livePremium > 0 ? "warn" : "neutral"} />
      </div>

      {todo.length > 0 && (
        <Card title={L("What to do", "ما يجب فعله")}>
          <ul className="space-y-3 text-sm">
            {todo.map((t, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: color[t.tone] }} />
                <div className="min-w-0 flex-1">
                  <div>{ar ? t.ar : t.en}{t.href && <> <Link href={t.href.to} className="underline">{ar ? t.href.ar : t.href.en}</Link></>}</div>
                  {t.form && mgmt && (
                    <ActionForm action={bookSubcontractor} className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                      <input type="hidden" name="subcontractorId" value={t.form.subId} /><input type="hidden" name="trade" value={t.form.trade} /><input type="hidden" name="siteId" value={t.form.siteId} /><input type="hidden" name="from" value={t.form.from} />
                      <label className="inline-flex items-center gap-1">{L("People", "العدد")}<input name="headcount" type="number" min={1} max={200} defaultValue={t.form.headcount} className="w-16 rounded border border-line px-1.5 py-0.5" /></label>
                      <label className="inline-flex items-center gap-1">{L("Weeks", "أسابيع")}<input name="weeks" type="number" min={1} max={26} defaultValue={t.form.weeks} className="w-14 rounded border border-line px-1.5 py-0.5" /></label>
                      <span className="text-muted">{L(`from ${day(new Date(t.form.from))}, ${siteCode.get(t.form.siteId)}`, `من ${day(new Date(t.form.from))}، ${siteCode.get(t.form.siteId)}`)}</span>
                      <Btn className="!px-2 !py-0.5 text-xs">{L("Request the booking", "طلب الحجز")}</Btn>
                    </ActionForm>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-4 xl:grid-cols-5">
        <Card title={L("Need and cover by trade", "الاحتياج والتغطية حسب المهنة")} className="xl:col-span-3">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr className="border-b border-line text-xs text-muted">
                <th className="px-2 py-2 text-start font-medium">{L("Trade", "المهنة")}</th>
                {weeks.map((w, i) => <th key={i} className="px-2 py-2 text-end font-medium">{i === 0 ? L("This week", "هذا الأسبوع") : day(w)}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-line">
                {TRADES.map((t) => (
                  <tr key={t}>
                    <td className="px-2 py-2">{tl(t)}<div className="text-[11px] text-muted">{L(`${workers.filter((w) => w.trade === t).length} on payroll`, `${workers.filter((w) => w.trade === t).length} على الرواتب`)}</div></td>
                    {weeks.map((_, i) => {
                      const r = cell(t, i), st = tone(r);
                      return (
                        <td key={i} className="px-2 py-2 text-end tabular-nums" title={`${r.need} needed, ${r.pool} own available, ${r.booked} subcontract`}>
                          <div className="font-medium">{r.need} <span className="text-xs font-normal text-muted">/ {r.pool + r.booked}</span></div>
                          <div className="inline-flex items-center gap-1 text-[11px]" style={{ color: st === "ok" ? undefined : color[st] }}>
                            <span className="h-1.5 w-1.5 rounded-full" style={{ background: color[st] }} />
                            {st === "bad" ? L(`${r.gap} short`, `نقص ${r.gap}`) : st === "warn" ? L(`${r.booked} subcontract`, `${r.booked} باطن`) : r.surplus ? L(`${r.surplus} spare`, `${r.surplus} فائض`) : L("covered", "مغطى")}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted">{L("Needed / available (own plus confirmed subcontract). Available means on rotation by Tuesday, fit for work, iqama valid to the end of the week.", "المطلوب / المتاح (عمالنا مع طواقم الباطن المؤكدة). المتاح يعني العودة للعمل بحلول الثلاثاء، ولائق طبياً، وإقامة سارية حتى نهاية الأسبوع.")}</p>
        </Card>

        <Card title={L("Headcount by week, all trades", "العدد أسبوعياً، كل المهن")} className="xl:col-span-2">
          <Columns stacked labels={weeks.map((w, i) => (i === 0 ? L("This week", "هذا الأسبوع") : day(w)))} width={420} height={210} tableLabel={L("View as table", "عرض كجدول")}
            series={[
              { name: L("Our crews", "طواقمنا"), color: SERIES[0], values: perWeek.map((w) => sum(w, (r) => r.own)) },
              { name: L("Subcontract", "مقاولو الباطن"), color: SERIES[3], values: subCover },
              { name: L("Still short", "نقص متبقٍ"), color: STATUS.critical, values: gapWeeks },
            ]} />
          <p className="mt-2 text-xs text-muted">{L(`A week is ${HOURS_PER_WEEK} hours a head: six 10-hour days, Friday off.`, `الأسبوع ${HOURS_PER_WEEK} ساعة للفرد: ستة أيام من 10 ساعات، والجمعة عطلة.`)}</p>
        </Card>
      </div>

      <Card title={L("The plan by site", "الخطة حسب الموقع")}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead><tr className="border-b border-line text-xs text-muted">
              <th className="px-2 py-2 text-start font-medium">{L("Site and trade", "الموقع والمهنة")}</th>
              {weeks.map((w, i) => <th key={i} className="px-2 py-2 text-end font-medium">{i === 0 ? L("This week", "هذا الأسبوع") : day(w)}</th>)}
              <th className="px-2 py-2 text-start font-medium">{L("Note", "ملاحظة")}</th>
            </tr></thead>
            <tbody>
              {sites.map((site) => {
                const trades = TRADES.filter((t) => needs.some((n) => n.siteId === site.id && n.trade === t));
                if (!trades.length) return null;
                return trades.map((t, j) => (
                  <tr key={site.id + t} className={j === 0 ? "border-t border-line" : ""}>
                    <td className="px-2 py-1.5">{j === 0 && <div className="font-medium">{site.code} <span className="text-xs font-normal text-muted">{L("requires", "يتطلب")} {site.requiredCerts.map((c) => (ar ? certAr(c) : certEn(c))).join(sep)}</span></div>}<span className="text-xs">{tl(t)}</span></td>
                    {weeks.map((w, i) => {
                      const n = needs.find((x) => x.siteId === site.id && x.trade === t && x.weekStart.getTime() === w.getTime());
                      const b = bookings.filter((x) => (x.status === "CONFIRMED" || x.status === "ON_SITE") && x.siteId === site.id && x.trade === t && x.from.getTime() <= weekEnd(w).getTime() && x.to.getTime() >= w.getTime()).reduce((a, x) => a + x.headcount, 0);
                      return <td key={i} className="px-2 py-1.5 text-end tabular-nums">{n?.headcount ?? 0}{b > 0 && <span className="ms-1 whitespace-nowrap text-[11px] text-muted"><bdi>({L(`${b} sub`, `${b} باطن`)})</bdi></span>}</td>;
                    })}
                    <td className="px-2 py-1.5 text-xs text-muted">{needs.filter((x) => x.siteId === site.id && x.trade === t && x.note).map((x) => x.note).join(". ")}</td>
                  </tr>
                ));
              })}
            </tbody>
          </table>
        </div>
        <ActionForm action={setNeed} className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-3 text-sm">
          <span className="w-full text-xs font-semibold text-muted">{L("Change the plan", "تعديل الخطة")}</span>
          <select name="siteId" className="rounded border border-line px-2 py-1" aria-label={L("Site", "الموقع")}>{sites.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</select>
          <select name="trade" className="rounded border border-line px-2 py-1" aria-label={L("Trade", "المهنة")}>{TRADES.map((t) => <option key={t} value={t}>{tl(t)}</option>)}</select>
          <select name="weekStart" className="rounded border border-line px-2 py-1" aria-label={L("Week", "الأسبوع")}>{weeks.map((w, i) => <option key={i} value={w.toISOString()}>{L("Week of", "أسبوع")} {day(w)}</option>)}</select>
          <input name="headcount" type="number" min={0} max={500} required placeholder={L("People", "العدد")} className="w-24 rounded border border-line px-2 py-1" />
          <input name="note" placeholder={L("Why (optional)", "السبب (اختياري)")} className="min-w-48 flex-1 rounded border border-line px-2 py-1" />
          <Btn>{L("Save", "حفظ")}</Btn>
        </ActionForm>
      </Card>
    </div>
  );
}
