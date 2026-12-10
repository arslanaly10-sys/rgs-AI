"use server";
// Manpower plan and subcontract bookings. Planners (RGS management, supervisors, HR) change the plan; booking
// and paying a subcontractor is RGS management only.
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { audit } from "@/lib/audit";
import { nextSeq } from "@/lib/numbering";
import { lapsedDocs, weekStart } from "@/lib/manpower";
import { TRADE_LABEL } from "@/lib/training";
import type { ActionResult } from "@/components/ActionForm";

/** A refusal the person can act on, in both languages. */
class Refused extends Error { constructor(en: string, public ar: string) { super(en); } }
const say = (lang: string, e: unknown): ActionResult => (e instanceof Refused ? { error: lang === "ar" ? e.ar : e.message } : { error: lang === "ar" ? "تعذّر الحفظ. حاول مرة أخرى." : "Could not save. Try again." });

const DAY = 86_400_000;

async function as(roles: string[]) {
  const s = await requireSession();
  if (!roles.includes(s.user.role)) throw new Error("Not allowed");
  return s;
}
const PLANNERS = ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "HR"];
const MGMT = ["ADMIN", "RGS_MANAGER"];
const refresh = () => { revalidatePath("/manpower"); revalidatePath("/subcontractors"); };

export async function setNeed(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const s = await as(PLANNERS);
  try {
    const siteId = String(form.get("siteId") ?? "");
    const trade = String(form.get("trade") ?? "");
    const ws = new Date(String(form.get("weekStart") ?? ""));
    const headcount = Math.round(Number(form.get("headcount")));
    if (!(trade in TRADE_LABEL) || Number.isNaN(ws.getTime()) || !Number.isFinite(headcount) || headcount < 0 || headcount > 500) throw new Refused("Check the trade, week and headcount", "تحقق من المهنة والأسبوع والعدد");
    if (weekStart(ws).getTime() !== ws.getTime()) throw new Refused("Week must start on a Sunday", "يجب أن يبدأ الأسبوع يوم الأحد");
    if (!(await prisma.site.findUnique({ where: { id: siteId } }))) throw new Refused("Unknown site", "موقع غير معروف");
    const note = String(form.get("note") ?? "").slice(0, 200);
    await prisma.manpowerNeed.upsert({
      where: { siteId_trade_weekStart: { siteId, trade, weekStart: ws } },
      create: { siteId, trade, weekStart: ws, headcount, note, updatedBy: s.user.name },
      update: { headcount, updatedBy: s.user.name, ...(note ? { note } : {}) },
    });
    await audit(s, "MANPOWER_PLANNED", "ManpowerNeed", `${siteId}:${trade}:${ws.toISOString()}`, { headcount });
    refresh();
    return { ok: s.lang === "ar" ? "تم حفظ الخطة." : "Plan saved." };
  } catch (e) { return say(s.lang, e); }
}

export async function bookSubcontractor(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const s = await as(MGMT);
  try {
    const sub = await prisma.subcontractor.findUnique({ where: { id: String(form.get("subcontractorId") ?? "") } });
    if (!sub) throw new Refused("Choose a subcontractor", "اختر مقاول باطن");
    const trade = String(form.get("trade") ?? "");
    const siteId = String(form.get("siteId") ?? "");
    const headcount = Math.round(Number(form.get("headcount")));
    const raw = String(form.get("from") ?? "");
    // a date picker gives a bare day: read it as midnight in Riyadh
    const from = new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00+03:00` : raw);
    const weeks = Math.min(26, Math.max(1, Math.round(Number(form.get("weeks") ?? 1))));
    if (!Number.isFinite(headcount) || headcount < 1 || headcount > 200 || Number.isNaN(from.getTime())) throw new Refused("Check the headcount and start date", "تحقق من العدد وتاريخ البدء");
    if (!sub.trades.includes(trade)) throw new Refused(`${sub.name} does not supply ${TRADE_LABEL[trade]?.en.toLowerCase() ?? "that trade"}s`, `${sub.nameAr} لا يوفر ${TRADE_LABEL[trade]?.ar ?? "هذه المهنة"}`);
    if (sub.status === "SUSPENDED") throw new Refused(`${sub.name} is suspended: ${sub.statusReason}`, `${sub.nameAr} موقوف`);
    const to = new Date(from.getTime() + weeks * 7 * DAY - DAY);
    const lapsed = lapsedDocs(sub, to);
    if (lapsed.length) throw new Refused(`${sub.name} cannot be booked to that date: ${lapsed.map((d) => d.en.toLowerCase()).join(", ")} ${sub[lapsed[0].key].getTime() < Date.now() ? "has already lapsed" : "lapses first"}. Ask them for the renewed certificate.`, `لا يمكن حجز ${sub.nameAr} حتى ذلك التاريخ: ${lapsed.map((d) => d.ar).join("، ")} ${sub[lapsed[0].key].getTime() < Date.now() ? "منتهية" : "تنتهي قبله"}. اطلب الشهادة المجددة.`);
    const site = await prisma.site.findUnique({ where: { id: siteId } });
    if (!site) throw new Refused("Choose a site", "اختر موقعاً");
    const missing = site.requiredCerts.filter((c) => !sub.certs.includes(c));
    if (missing.length) throw new Refused(`${site.code} requires ${missing.join(", ")}, which ${sub.name}'s crews do not hold`, `${site.code} يتطلب ${missing.join("، ")} وطواقم ${sub.nameAr} لا تحملها`);
    const yy = String(new Date().getFullYear()).slice(2);
    const taken = (await prisma.subcontractBooking.findMany({ select: { number: true } })).map((b) => b.number);
    const b = await prisma.subcontractBooking.create({ data: {
      number: nextSeq(`SCB-${yy}-`, taken, 3), subcontractorId: sub.id, siteId, trade, headcount, from, to, rateSarHour: sub.rateSarHour, requestedBy: s.user.name,
    } });
    await audit(s, "SUBCONTRACT_REQUESTED", "SubcontractBooking", b.id, { number: b.number, sub: sub.name, headcount });
    refresh();
    return { ok: s.lang === "ar" ? `تم طلب ${b.number}. أكّده في صفحة مقاولي الباطن.` : `${b.number} requested. Confirm it on the Subcontractors page to raise the PO.` };
  } catch (e) { return say(s.lang, e); }
}

const NEXT: Record<string, string[]> = { REQUESTED: ["CONFIRMED", "CANCELLED"], CONFIRMED: ["ON_SITE", "CANCELLED"], ON_SITE: ["RELEASED"] };

export async function setBookingStatus(id: string, form: FormData) {
  const s = await as(MGMT);
  const status = String(form.get("status") ?? "");
  const b = await prisma.subcontractBooking.findUniqueOrThrow({ where: { id }, include: { subcontractor: true } });
  if (!NEXT[b.status]?.includes(status)) throw new Error(`A ${b.status.toLowerCase()} booking cannot become ${status.toLowerCase()}`);
  if (status === "CONFIRMED" && b.subcontractor.status === "SUSPENDED") throw new Error(`${b.subcontractor.name} is suspended`);
  const yy = String(new Date().getFullYear()).slice(2);
  await prisma.subcontractBooking.update({ where: { id }, data: {
    status,
    ...(status === "CONFIRMED" && !b.poNo ? { poNo: `PO-${yy}-${b.number.slice(-3)}` } : {}),
    ...(status === "RELEASED" ? { to: new Date(Math.min(b.to.getTime(), Date.now())) } : {}),
  } });
  await audit(s, `SUBCONTRACT_${status}`, "SubcontractBooking", id, { number: b.number });
  refresh();
}
