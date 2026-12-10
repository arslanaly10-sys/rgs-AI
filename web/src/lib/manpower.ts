/* The 4-week manpower plan. Pure functions: what each trade needs week by week, what we have (own workers who
   are on rotation, fit, with a valid iqama, plus confirmed subcontract crews), the gaps, and what to do about them.
   Weeks run Sunday to Thursday plus Saturday overtime, Friday off, starting at midnight Riyadh time. */
import { holds } from "./training";

const DAY = 86_400_000;
const RIYADH = 3 * 3_600_000; // UTC+3, no daylight saving

/** Hours one worker gives in a week: 6 days of 10 hours. */
export const HOURS_PER_WEEK = 60;
/** Our blended cost per labour hour (wage, iqama, GOSI, housing, transport), as used in estimating. */
export const OWN_RATE_SAR_HOUR = 42;
/** One foreman to this many workers before supervision is stretched. */
export const MAX_PER_FOREMAN = 12;

/** Midnight Riyadh time on the Sunday that starts the week holding `d`. */
export function weekStart(d: Date): Date {
  const local = new Date(d.getTime() + RIYADH);
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  return new Date(midnight - local.getUTCDay() * DAY - RIYADH);
}
export const weekStarts = (now: Date, n = 4) => Array.from({ length: n }, (_, i) => new Date(weekStart(now).getTime() + i * 7 * DAY));
export const weekEnd = (ws: Date) => new Date(ws.getTime() + 7 * DAY - 1);
const overlaps = (from: Date, to: Date, ws: Date) => from.getTime() <= weekEnd(ws).getTime() && to.getTime() >= ws.getTime();

export type PlanWorker = {
  id: string; trade: string; saudi: boolean; rotation: string; rotationUntil: Date | null;
  medicalStatus: string; medicalExpiry: Date; iqamaExpiry: Date; certifications: { type: string; expiresAt: Date }[];
};
export type PlanNeed = { siteId: string; trade: string; weekStart: Date; headcount: number };
export type PlanBooking = { siteId: string; trade: string; headcount: number; from: Date; to: Date; status: string; subcontractorId: string; rateSarHour: number };
export type PlanSite = { id: string; code: string; requiredCerts: string[] };

/** Can this worker work at all in the week? On leave for most of it, unfit, or iqama lapsed means no. */
export function availableInWeek(w: PlanWorker, ws: Date): boolean {
  const end = weekEnd(ws).getTime();
  // back from leave by Tuesday still gives most of the week
  if (w.rotation !== "ON" && (!w.rotationUntil || w.rotationUntil.getTime() > ws.getTime() + 2 * DAY)) return false;
  if (w.medicalStatus !== "FIT" || w.medicalExpiry.getTime() < end) return false;
  return w.iqamaExpiry.getTime() >= end;
}

/** Holds every certificate the site requires, valid to the end of the week. */
export const qualifiedFor = (w: PlanWorker, site: PlanSite, ws: Date) => site.requiredCerts.every((c) => holds(w.certifications, c, weekEnd(ws).getTime()));

export type TradeWeek = {
  trade: string; weekStart: Date; need: number; pool: number; own: number; ownSaudi: number;
  booked: number; requested: number; gap: number; surplus: number;
  sites: { siteId: string; code: string; need: number; qualifiedOwn: number; bookedHere: number; qualifiedShort: number; missingCert: string | null }[];
};

export function plan(input: { weeks: Date[]; trades: string[]; workers: PlanWorker[]; needs: PlanNeed[]; bookings: PlanBooking[]; sites: PlanSite[] }): TradeWeek[] {
  const out: TradeWeek[] = [];
  const live = input.bookings.filter((b) => b.status === "CONFIRMED" || b.status === "ON_SITE");
  for (const trade of input.trades) for (const ws of input.weeks) {
    const pool = input.workers.filter((w) => w.trade === trade && availableInWeek(w, ws));
    const needs = input.needs.filter((n) => n.trade === trade && n.weekStart.getTime() === ws.getTime() && n.headcount > 0);
    const need = needs.reduce((a, n) => a + n.headcount, 0);
    const inWeek = (b: PlanBooking) => b.trade === trade && overlaps(b.from, b.to, ws);
    const booked = live.filter(inWeek).reduce((a, b) => a + b.headcount, 0);
    const requested = input.bookings.filter((b) => b.status === "REQUESTED" && inWeek(b)).reduce((a, b) => a + b.headcount, 0);
    const sites = needs.map((n) => {
      const site = input.sites.find((s) => s.id === n.siteId)!;
      const qualifiedOwn = pool.filter((w) => qualifiedFor(w, site, ws)).length;
      const bookedHere = live.filter((b) => inWeek(b) && b.siteId === n.siteId).reduce((a, b) => a + b.headcount, 0);
      // the part of the shortfall caused by certificates, not by headcount: people we have but cannot send
      const qualifiedShort = Math.max(0, Math.min(n.headcount, pool.length + bookedHere) - qualifiedOwn - bookedHere);
      // the certificate that rules out the most of the pool, so the message names the real blocker
      const missingCert = qualifiedShort > 0 ? site.requiredCerts.map((c) => ({ c, without: pool.filter((w) => !holds(w.certifications, c, weekEnd(ws).getTime())).length })).sort((a, b) => b.without - a.without)[0]?.c ?? null : null;
      return { siteId: n.siteId, code: site.code, need: n.headcount, qualifiedOwn, bookedHere, qualifiedShort, missingCert };
    });
    const supply = pool.length + booked;
    out.push({ trade, weekStart: ws, need, pool: pool.length, own: Math.min(pool.length, need), ownSaudi: pool.filter((w) => w.saudi).length, booked, requested, gap: Math.max(0, need - supply), surplus: Math.max(0, pool.length - Math.max(0, need - booked)), sites });
  }
  return out;
}

export type SubDocs = { crExpiry: Date; gosiExpiry: Date; zakatExpiry: Date; insuranceExpiry: Date };
export const DOCS: { key: keyof SubDocs; en: string; ar: string }[] = [
  { key: "crExpiry", en: "Commercial registration", ar: "السجل التجاري" },
  { key: "gosiExpiry", en: "GOSI certificate", ar: "شهادة التأمينات" },
  { key: "zakatExpiry", en: "Zakat and tax certificate", ar: "شهادة الزكاة والضريبة" },
  { key: "insuranceExpiry", en: "Liability insurance", ar: "تأمين المسؤولية" },
];
/** Documents that lapse before `until`. A subcontractor with any of these cannot be booked past that date. */
export const lapsedDocs = (s: SubDocs, until: Date) => DOCS.filter((d) => s[d.key].getTime() < until.getTime());

export type SubScore = { manHours12m: number; recordables12m: number; ncrs12m: number; onTimePct: number; noShowPct: number };
/** 0 to 100. Safety counts most: TRIR per 200,000 hours, then quality (NCRs per 10,000 hours), punctuality and no-shows. */
export function scoreSub(s: SubScore) {
  const trir = s.manHours12m > 0 ? (s.recordables12m * 200_000) / s.manHours12m : 0;
  const ncrRate = s.manHours12m > 0 ? (s.ncrs12m * 10_000) / s.manHours12m : 0;
  const safety = Math.max(0, 40 - trir * 20);
  const quality = Math.max(0, 25 - ncrRate * 10);
  const time = 20 * Math.min(1, Math.max(0, (s.onTimePct - 70) / 30));
  const turnout = Math.max(0, 15 - s.noShowPct * 1.5);
  return { score: Math.round(safety + quality + time + turnout), trir, ncrRate };
}

/** Extra cost of a subcontract crew over our own labour for the same hours. */
export const premium = (headcount: number, weeks: number, rate: number) => headcount * weeks * HOURS_PER_WEEK * (rate - OWN_RATE_SAR_HOUR);

export type PlanSub = SubDocs & SubScore & { id: string; name: string; nameAr: string; trades: string[]; certs: string[]; status: string; statusReason: string; rateSarHour: number; aramcoApproved: boolean };
export type SubCheck = { sub: PlanSub; ok: boolean; why: { en: string; ar: string }[]; score: number };

/** Every subcontractor that supplies the trade, checked for this site and period, best first: the ones that can be
 *  booked, by score and then by rate, followed by the ones that cannot, with the reasons. */
export function rankSubs(subs: PlanSub[], trade: string, site: PlanSite, to: Date): SubCheck[] {
  return subs.filter((s) => s.trades.includes(trade)).map((sub) => {
    const why: { en: string; ar: string }[] = [];
    if (sub.status === "SUSPENDED") why.push({ en: `suspended (${sub.statusReason})`, ar: "موقوف" });
    for (const d of lapsedDocs(sub, to)) why.push({ en: `${d.en} lapses ${sub[d.key].getTime() < Date.now() ? "already" : "before the job ends"}`, ar: `${d.ar} ${sub[d.key].getTime() < Date.now() ? "منتهية" : "تنتهي قبل نهاية العمل"}` });
    const missing = site.requiredCerts.filter((c) => !sub.certs.includes(c));
    if (missing.length) why.push({ en: `crews lack ${missing.join(", ")} for ${site.code}`, ar: `طواقمه تفتقد ${missing.join("، ")} المطلوبة في ${site.code}` });
    return { sub, ok: why.length === 0, why, score: scoreSub(sub).score };
  }).sort((a, b) => Number(b.ok) - Number(a.ok) || b.score - a.score || a.sub.rateSarHour - b.sub.rateSarHour);
}
