import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { DOCS, HOURS_PER_WEEK, OWN_RATE_SAR_HOUR, scoreSub } from "@/lib/manpower";
import { TRADE_LABEL } from "@/lib/training";
import { certEn, certAr } from "@/lib/eligibility";
import { bookSubcontractor, setBookingStatus } from "@/app/actions/manpower";
import { Btn, Card, Kpi, PageHeader, Pill, fmtDate } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";

export const dynamic = "force-dynamic";

const DAY = 86_400_000;
const STATUS_LABEL: Record<string, [string, string]> = { REQUESTED: ["Requested", "مطلوب"], CONFIRMED: ["Confirmed", "مؤكد"], ON_SITE: ["On site", "في الموقع"], RELEASED: ["Released", "منتهٍ"], CANCELLED: ["Cancelled", "ملغى"] };
const STATUS_TONE: Record<string, "neutral" | "info" | "good" | "warn" | "bad"> = { REQUESTED: "warn", CONFIRMED: "info", ON_SITE: "good", RELEASED: "neutral", CANCELLED: "neutral" };
const SUB_LABEL: Record<string, [string, string]> = { APPROVED: ["Approved", "معتمد"], PROBATION: ["On probation", "تحت المراقبة"], SUSPENDED: ["Suspended", "موقوف"] };
const SUB_TONE: Record<string, "good" | "warn" | "bad"> = { APPROVED: "good", PROBATION: "warn", SUSPENDED: "bad" };
const NEXT: Record<string, { to: string; en: string; ar: string }[]> = {
  REQUESTED: [{ to: "CONFIRMED", en: "Confirm and raise PO", ar: "تأكيد وإصدار أمر شراء" }, { to: "CANCELLED", en: "Cancel", ar: "إلغاء" }],
  CONFIRMED: [{ to: "ON_SITE", en: "Crew arrived", ar: "وصل الطاقم" }, { to: "CANCELLED", en: "Cancel", ar: "إلغاء" }],
  ON_SITE: [{ to: "RELEASED", en: "Release", ar: "إنهاء" }],
};

/** Approved subcontractors and labour suppliers: compliance papers, scorecard, and every booking. RGS management only. */
export default async function Subcontractors() {
  const s = await requireSession();
  if (isClient(s) || !["ADMIN", "RGS_MANAGER"].includes(s.user.role)) notFound();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const tl = (t: string) => TRADE_LABEL[t]?.[ar ? "ar" : "en"] ?? t;
  const sep = ar ? "، " : ", ";
  const now = Date.now();

  const [subs, bookings, sites] = await Promise.all([
    prisma.subcontractor.findMany({ orderBy: { name: "asc" } }),
    prisma.subcontractBooking.findMany({ include: { subcontractor: true, site: { select: { code: true } } }, orderBy: [{ from: "desc" }] }),
    prisma.site.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true } }),
  ]);
  const live = bookings.filter((b) => b.status === "CONFIRMED" || b.status === "ON_SITE");
  const weeksOf = (b: { from: Date; to: Date }) => Math.max(1, Math.round((b.to.getTime() - b.from.getTime() + DAY) / (7 * DAY)));
  const value = (b: (typeof bookings)[number]) => b.headcount * weeksOf(b) * HOURS_PER_WEEK * b.rateSarHour;
  const toDate = (b: (typeof bookings)[number]) => {
    if (b.status !== "ON_SITE" && b.status !== "RELEASED") return 0;
    const end = Math.min(now, b.to.getTime());
    return Math.max(0, (end - b.from.getTime()) / (7 * DAY)) * b.headcount * HOURS_PER_WEEK * b.rateSarHour;
  };
  const committed = live.reduce((a, b) => a + value(b), 0);
  const spent = bookings.reduce((a, b) => a + toDate(b), 0);
  const expiring = subs.flatMap((x) => DOCS.filter((d) => x[d.key].getTime() - now < 30 * DAY).map((d) => ({ x, d, days: Math.round((x[d.key].getTime() - now) / DAY) }))).sort((a, b) => a.days - b.days);
  const onSite = bookings.filter((b) => b.status === "ON_SITE").reduce((a, b) => a + b.headcount, 0);
  const M = (v: number) => (v >= 1e6 ? `SAR ${(v / 1e6).toFixed(2)}m` : `SAR ${Math.round(v / 1000)}k`);

  return (
    <div className="space-y-6">
      <PageHeader backdrop="radar"
        title={L("Subcontractors and labour supply", "مقاولو الباطن وتوريد العمالة")}
        sub={L("Who we can call on, whether their papers are in date, how they performed on our jobs, and every crew booked. A subcontractor whose registration, GOSI, Zakat certificate or insurance lapses cannot be booked past that date. RGS management only.", "من يمكن الاستعانة بهم، وهل مستنداتهم سارية، وأداؤهم في أعمالنا، وكل طاقم محجوز. لا يمكن حجز مقاول باطن بعد انتهاء سجله أو شهادة التأمينات أو الزكاة أو التأمين. لإدارة RGS فقط.")}
        actions={<Link href="/manpower" className="rounded-md border border-line bg-white px-3 py-1.5 text-sm">{L("Manpower plan", "خطة القوى العاملة")}</Link>} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 [&>*]:h-full [&>a>div]:h-full">
        <Kpi label={L("Subcontract workers on site", "عمال الباطن في المواقع")} value={String(onSite)} sub={L(`${live.length} live bookings`, `${live.length} حجوزات قائمة`)} />
        <Kpi label={L("Committed on live bookings", "الملتزم به في الحجوزات القائمة")} value={M(committed)} sub={L(`${M(spent)} worked to date, all bookings`, `${M(spent)} منفذ حتى الآن`)} />
        <Kpi label={L("Papers lapsed or lapsing in 30 days", "مستندات منتهية أو تنتهي خلال 30 يوماً")} value={String(expiring.length)} tone={expiring.some((e) => e.days < 0) ? "bad" : expiring.length ? "warn" : "good"} sub={expiring[0] ? `${expiring[0].x.name.replace(" (sample)", "")}, ${L(expiring[0].d.en, expiring[0].d.ar).toLowerCase()}` : undefined} />
        <Kpi label={L("Approved to work", "معتمدون للعمل")} value={`${subs.filter((x) => x.status !== "SUSPENDED").length} / ${subs.length}`} sub={L(`${subs.filter((x) => x.status === "PROBATION").length} on probation, ${subs.filter((x) => x.status === "SUSPENDED").length} suspended`, `${subs.filter((x) => x.status === "PROBATION").length} تحت المراقبة، ${subs.filter((x) => x.status === "SUSPENDED").length} موقوف`)} />
      </div>

      <Card title={L("Register and scorecard", "السجل وبطاقة الأداء")}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1080px] text-sm">
            <thead><tr className="border-b border-line text-xs text-muted">
              {[L("Subcontractor", "مقاول الباطن"), L("Supplies", "يوفر"), L("Papers", "المستندات"), L("Score", "التقييم"), L("Last 12 months on our jobs", "آخر 12 شهراً في أعمالنا"), L("Rate", "السعر")].map((h, i) => <th key={i} className={`px-2 py-2 font-medium ${i >= 3 && i !== 4 ? "text-end" : "text-start"}`}>{h}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-line">
              {subs.map((x) => {
                const sc = scoreSub(x);
                return (
                  <tr key={x.id} className="align-top">
                    <td className="px-2 py-2.5">
                      <div className="font-medium">{ar ? x.nameAr : x.name}</div>
                      <div className="text-xs text-muted">{x.kind === "LABOUR_SUPPLY" ? L("Labour supply", "توريد عمالة") : L("Specialist", "متخصص")}, CR {x.crNo}{x.aramcoApproved ? L(", Aramco approved", "، معتمد من أرامكو") : ""}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1"><Pill tone={SUB_TONE[x.status]}>{SUB_LABEL[x.status][ar ? 1 : 0]}</Pill>{x.statusReason && <span className="text-xs text-muted">{x.statusReason}</span>}</div>
                    </td>
                    <td className="px-2 py-2.5 text-xs">{x.trades.map(tl).join(sep)}<div className="mt-0.5 text-muted">{L("Crews hold", "الطواقم تحمل")}: {x.certs.map((c) => (ar ? certAr(c) : certEn(c))).join(sep)}</div><div className="text-muted">{L(`Saudi ${x.saudiPct}%`, `سعوديون ${x.saudiPct}%`)}</div></td>
                    <td className="min-w-[17rem] px-2 py-2.5 text-xs">
                      <ul className="space-y-0.5">{DOCS.map((d) => {
                        const left = Math.round((x[d.key].getTime() - now) / DAY);
                        return <li key={d.key} className="flex items-baseline gap-1.5 whitespace-nowrap"><span className="h-1.5 w-1.5 shrink-0 translate-y-[-1px] rounded-full" style={{ background: left < 0 ? "var(--status-critical)" : left < 30 ? "var(--status-warning)" : "var(--status-good)" }} />{ar ? d.ar : d.en}: <span className={left < 0 ? "font-medium text-tred" : left < 30 ? "font-medium" : "text-muted"}>{left < 0 ? L(`lapsed ${-left} days ago`, `منتهية منذ ${-left} يوم`) : left < 30 ? L(`${left} days left`, `باقي ${left} يوم`) : fmtDate(x[d.key], s.lang)}</span></li>;
                      })}</ul>
                    </td>
                    <td className="px-2 py-2.5 text-end"><span className="text-lg font-semibold tabular-nums">{sc.score}</span><span className="text-xs text-muted"> / 100</span></td>
                    <td className="px-2 py-2.5 text-xs tabular-nums">
                      <div>{L(`${Math.round(x.manHours12m).toLocaleString("en-US")} hours`, `${Math.round(x.manHours12m).toLocaleString("en-US")} ساعة`)}</div>
                      <div className={x.recordables12m ? "font-medium text-tred" : ""}>{L(`TRIR ${sc.trir.toFixed(2)} (${x.recordables12m} recordable)`, `TRIR ${sc.trir.toFixed(2)} (${x.recordables12m} حالة مسجلة)`)}</div>
                      <div>{L(`${x.ncrs12m} NCRs, ${x.onTimePct}% on time, ${x.noShowPct}% no-shows`, `${x.ncrs12m} عدم مطابقة، ${x.onTimePct}% في الموعد، ${x.noShowPct}% غياب`)}</div>
                    </td>
                    <td className="px-2 py-2.5 text-end tabular-nums">SAR {x.rateSarHour}/h<div className="whitespace-nowrap text-xs text-muted">{(() => { const d = Math.round((x.rateSarHour / OWN_RATE_SAR_HOUR - 1) * 100); return d >= 0 ? L(`${d}% above own crews`, `أعلى من طواقمنا بـ ${d}%`) : L(`${-d}% below own crews`, `أقل من طواقمنا بـ ${-d}%`); })()}</div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted">{L("Score out of 100: safety 40 (TRIR per 200,000 hours), quality 25 (NCRs per 10,000 hours), punctuality 20, turnout 15.", "التقييم من 100: السلامة 40 (معدل الحوادث لكل 200,000 ساعة)، الجودة 25 (عدم المطابقة لكل 10,000 ساعة)، الالتزام بالموعد 20، الحضور 15.")}</p>
      </Card>

      <Card title={L("Bookings", "الحجوزات")}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead><tr className="border-b border-line text-xs text-muted">
              {[L("Booking", "الحجز"), L("Subcontractor", "مقاول الباطن"), L("Site and trade", "الموقع والمهنة"), L("People", "العدد"), L("Dates", "التواريخ"), L("Value", "القيمة"), L("Status", "الحالة"), ""].map((h, i) => <th key={i} className={`px-2 py-2 font-medium ${i === 3 || i === 5 ? "text-end" : "text-start"}`}>{h}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-line">
              {bookings.map((b) => (
                <tr key={b.id} className="align-top">
                  <td className="px-2 py-2 font-mono text-xs">{b.number}{b.poNo && <div className="text-muted">{b.poNo}</div>}</td>
                  <td className="px-2 py-2">{ar ? b.subcontractor.nameAr : b.subcontractor.name}<div className="text-xs text-muted">{L("by", "بواسطة")} {b.requestedBy}</div></td>
                  <td className="px-2 py-2">{b.site.code}<div className="text-xs text-muted">{tl(b.trade)}</div></td>
                  <td className="px-2 py-2 text-end tabular-nums">{b.headcount}</td>
                  <td className="whitespace-nowrap px-2 py-2 text-xs">{fmtDate(b.from, s.lang)}<div className="text-muted">{L("to", "إلى")} {fmtDate(b.to, s.lang)}</div></td>
                  <td className="whitespace-nowrap px-2 py-2 text-end tabular-nums">{M(value(b))}<div className="text-xs text-muted">SAR {b.rateSarHour}/h</div></td>
                  <td className="px-2 py-2"><Pill tone={STATUS_TONE[b.status]}>{STATUS_LABEL[b.status][ar ? 1 : 0]}</Pill></td>
                  <td className="px-2 py-2"><div className="flex flex-wrap gap-1">{(NEXT[b.status] ?? []).map((n) => (
                    <form key={n.to} action={setBookingStatus.bind(null, b.id)}><input type="hidden" name="status" value={n.to} /><Btn variant={n.to === "CANCELLED" ? "ghost" : "secondary"} className="!px-2 !py-0.5 text-xs">{ar ? n.ar : n.en}</Btn></form>
                  ))}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ActionForm action={bookSubcontractor} className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-3 text-sm">
          <span className="w-full text-xs font-semibold text-muted">{L("New booking (checked against the subcontractor's papers and the site's required certificates)", "حجز جديد (يُتحقق من مستندات المقاول وشهادات الموقع المطلوبة)")}</span>
          <select name="subcontractorId" className="rounded border border-line px-2 py-1" aria-label={L("Subcontractor", "مقاول الباطن")}>{subs.filter((x) => x.status !== "SUSPENDED").map((x) => <option key={x.id} value={x.id}>{ar ? x.nameAr : x.name}</option>)}</select>
          <select name="siteId" className="rounded border border-line px-2 py-1" aria-label={L("Site", "الموقع")}>{sites.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</select>
          <select name="trade" className="rounded border border-line px-2 py-1" aria-label={L("Trade", "المهنة")}>{Object.keys(TRADE_LABEL).map((t) => <option key={t} value={t}>{tl(t)}</option>)}</select>
          <input name="headcount" type="number" min={1} max={200} required placeholder={L("People", "العدد")} className="w-20 rounded border border-line px-2 py-1" />
          <label className="text-xs text-muted">{L("From", "من")}<input name="from" type="date" required className="block rounded border border-line px-2 py-1 text-sm text-ink" /></label>
          <input name="weeks" type="number" min={1} max={26} defaultValue={2} className="w-16 rounded border border-line px-2 py-1" aria-label={L("Weeks", "أسابيع")} />
          <Btn>{L("Request", "طلب")}</Btn>
        </ActionForm>
      </Card>
    </div>
  );
}
