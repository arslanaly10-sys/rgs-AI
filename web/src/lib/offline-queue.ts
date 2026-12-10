// Inspections signed on a phone with no signal wait on the phone and are sent when it is back in signal. This
// file holds what both sides agree on: the shape of a waiting inspection, where it is kept, and which ones the
// server will take. No browser or database code here, so it is shared and tested.

export const QUEUE_KEY = "rgs-inspection-queue";
export const QUEUE_EVENT = "rgs-queue-changed";
/** Cache names used by the service worker and the page. Bump the version to drop every saved copy. */
export const PAGE_CACHE = "rgs-pages-v1";
export const STATIC_CACHE = "rgs-static-v1";
/** Pages a field user may need with no signal. Only these are kept on the phone. */
export const FIELD_PAGES = [/^\/$/, /^\/today$/, /^\/scaffolds(\/[^/]+(\/inspect)?)?$/, /^\/tag\/[^/]+$/, /^\/designs$/, /^\/inspections$/];
export const isFieldPage = (path: string) => FIELD_PAGES.some((r) => r.test(path));

/** A signed inspection waiting on the phone. */
export type Queued = {
  clientId: string; // made on the phone; the server ignores a second copy
  userId: string; // who signed it; only that person's session may send it
  scaffoldId: string;
  tagNo: string;
  signedAt: string; // phone clock, ISO
  fields: Record<string, string>; // checklist answers, chosen result and notes
};

/** How long an inspection may wait on a phone before the server refuses it as too old to trust. */
export const MAX_AGE_DAYS = 7;
const DAY = 86_400_000;

export type Verdict = { ok: true; signedAt: Date } | { ok: false; en: string; ar: string };

/** Whether the server should take a waiting inspection, judged on its own fields. */
export function checkQueued(q: Partial<Queued>, userId: string, now = new Date()): Verdict {
  if (!q || typeof q.clientId !== "string" || q.clientId.length < 8 || q.clientId.length > 64 || typeof q.scaffoldId !== "string" || !q.fields || typeof q.fields !== "object") return { ok: false, en: "Damaged record", ar: "سجل تالف" };
  if (q.userId !== userId) return { ok: false, en: "Signed by someone else on this phone", ar: "وقّعه شخص آخر على هذا الهاتف" };
  const t = new Date(String(q.signedAt));
  if (Number.isNaN(t.getTime())) return { ok: false, en: "No signing time", ar: "لا يوجد وقت توقيع" };
  if (t.getTime() > now.getTime() + 10 * 60_000) return { ok: false, en: "Signing time is in the future: check the phone's clock", ar: "وقت التوقيع في المستقبل: تحقق من ساعة الهاتف" };
  if (now.getTime() - t.getTime() > MAX_AGE_DAYS * DAY) return { ok: false, en: `Signed more than ${MAX_AGE_DAYS} days ago: inspect again`, ar: `وُقّع قبل أكثر من ${MAX_AGE_DAYS} أيام: أعد الفحص` };
  return { ok: true, signedAt: t };
}

/** Plain form fields only, short strings, so a waiting record cannot grow without bound. */
export function cleanFields(fd: Iterable<[string, unknown]>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of fd) if (typeof v === "string" && !k.startsWith("$ACTION") && Object.keys(out).length < 60) out[k.slice(0, 40)] = v.slice(0, 1000);
  return out;
}

export type SyncResult = { clientId: string; status: "APPLIED" | "DUPLICATE" | "CONFLICT" | "REFUSED"; en: string; ar: string };
/** After a send: which records leave the phone. Refused ones stay so the inspector sees why. */
export const leavesPhone = (r: SyncResult) => r.status !== "REFUSED";

/** A plain name for a saved page, in both languages, for the no-signal page's list. */
export function pageName(path: string): { en: string; ar: string } {
  const [p, q = ""] = path.split("?");
  const site = new URLSearchParams(q).get("site");
  const tag = (s: string) => s.toUpperCase();
  let m: RegExpMatchArray | null;
  if ((m = p.match(/^\/scaffolds\/([^/]+)\/inspect$/))) return { en: `Inspect ${tag(m[1])}`, ar: `فحص ${tag(m[1])}` };
  if ((m = p.match(/^\/scaffolds\/([^/]+)$/))) return { en: `Scaffold ${tag(m[1])}`, ar: `السقالة ${tag(m[1])}` };
  if ((m = p.match(/^\/tag\/([^/]+)$/))) return { en: `Tag ${tag(m[1])}`, ar: `البطاقة ${tag(m[1])}` };
  if (p === "/scaffolds") return site ? { en: `Scaffold tags at ${tag(site)}`, ar: `بطاقات السقالات في ${tag(site)}` } : { en: "Scaffold tags, all sites", ar: "بطاقات السقالات، كل المواقع" };
  const fixed: Record<string, { en: string; ar: string }> = {
    "/": { en: "Home", ar: "الرئيسية" },
    "/today": { en: "Today", ar: "اليوم" },
    "/designs": { en: "Design register", ar: "سجل التصاميم" },
    "/inspections": { en: "Inspections", ar: "الفحوصات" },
  };
  return fixed[p] ?? { en: path, ar: path };
}
