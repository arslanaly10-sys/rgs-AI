"use server";
// Trucks and delivery notes: plan a run (documents, weight and stock checked), receive it at the other end,
// keep the truck's papers current. Delivered runs post a transport cost to the job.
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { audit } from "@/lib/audit";
import { recomputeAlerts } from "@/lib/alerts";
import { nextSeq } from "@/lib/numbering";
import { fmtKg, loadKg, parseLoad, shortages, tripBlockers } from "@/lib/transport";
import type { ActionResult } from "@/components/ActionForm";

class Refused extends Error { constructor(en: string, public ar: string) { super(en); } }

const STAFF = ["STOREKEEPER", "RGS_MANAGER", "ADMIN", "SUPERVISOR"];
const guard = async () => {
  const s = await requireSession();
  if (isClient(s) || !STAFF.includes(s.user.role)) throw new Error("Transport staff only");
  return s;
};
const refresh = (id?: string) => { for (const p of ["/transport", "/materials", "/utilisation", "/profit"]) revalidatePath(p); if (id) revalidatePath(`/transport/${id}`); };

async function locWithClient(id: string) {
  return prisma.location.findUnique({ where: { id }, include: { site: { include: { contract: true } } } });
}

export async function planTrip(_: ActionResult, form: FormData): Promise<ActionResult> {
  const s = await guard();
  const ar = s.lang === "ar";
  try {
    const vehicleId = String(form.get("vehicleId") ?? ""), fromId = String(form.get("fromId") ?? ""), toId = String(form.get("toId") ?? "");
    if (fromId === toId) throw new Refused("Pick two different places.", "اختر مكانين مختلفين.");
    const lines = parseLoad([0, 1, 2, 3].map((i) => [String(form.get(`item${i}`) ?? ""), String(form.get(`qty${i}`) ?? "")]));
    if (!lines) throw new Refused("Add at least one item with a whole number of pieces.", "أضف صنفاً واحداً على الأقل بعدد صحيح من القطع.");
    const [from, to, v] = await Promise.all([locWithClient(fromId), locWithClient(toId), prisma.vehicle.findUnique({ where: { id: vehicleId } })]);
    if (!from || !to || !v) throw new Refused("Unknown truck or place.", "شاحنة أو مكان غير معروف.");
    const stock = await prisma.stock.findMany({ where: { locationId: fromId, itemId: { in: lines.map((l) => l.itemId) } }, include: { item: true } });
    for (const l of lines) {
      const st = stock.find((x) => x.itemId === l.itemId);
      const free = st ? (st.countedQty ?? st.expectedQty) - st.reservedQty : 0;
      if (!st || free < l.qty) {
        const code = st?.item.code ?? l.itemId;
        throw new Refused(`Only ${Math.max(0, free)} ${code} free at ${from.name}.`, `المتاح من ${code} في ${from.nameAr} ${Math.max(0, free)} فقط.`);
      }
    }
    const kg = loadKg(lines.map((l) => ({ qty: l.qty, weightKg: stock.find((x) => x.itemId === l.itemId)!.item.weightKg })));
    const aramcoSite = [from, to].some((x) => x.site?.contract.clientId === "aramco");
    const blockers = tripBlockers(v, { aramcoSite, loadKg: kg });
    if (blockers.length) throw new Refused(blockers.map((b) => b.en).join(" "), blockers.map((b) => b.ar).join(" "));

    const number = nextSeq("DN-26-", (await prisma.trip.findMany({ select: { number: true } })).map((t) => t.number));
    const taken = (await prisma.transfer.findMany({ select: { number: true } })).map((t) => t.number);
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      const t = await tx.trip.create({ data: { number, vehicleId, fromId, toId, status: "ON_ROAD", weightKg: kg, departedAt: now, createdById: s.user.id } });
      for (const l of lines) {
        const trf = nextSeq("TRF-26-", taken);
        taken.push(trf);
        await tx.transfer.create({ data: { number: trf, itemId: l.itemId, fromId, toId, qty: l.qty, status: "IN_TRANSIT", dispatchAt: now, tripId: t.id } });
        await tx.stock.updateMany({ where: { itemId: l.itemId, locationId: fromId }, data: { expectedQty: { decrement: l.qty } } });
      }
      await tx.vehicle.update({ where: { id: vehicleId }, data: { status: "ON_ROAD" } });
    });
    await audit(s, "TRIP_DISPATCHED", "Trip", number, { vehicle: v.plate, from: fromId, to: toId, kg, lines });
    await recomputeAlerts(prisma);
    refresh();
    return { ok: ar ? `صدر إشعار التسليم ${number}. ${v.plate} على الطريق بحمولة ${fmtKg(kg, ar)}.` : `Delivery note ${number} issued. ${v.plate} is on the road with ${fmtKg(kg, ar)}.` };
  } catch (e) {
    if (e instanceof Refused) return { error: ar ? e.ar : e.message };
    console.error(e);
    return { error: ar ? "تعذّر إصدار إشعار التسليم. حاول مرة أخرى." : "Could not issue the delivery note. Try again." };
  }
}

export async function receiveTrip(_: ActionResult, form: FormData): Promise<ActionResult> {
  const s = await guard();
  const ar = s.lang === "ar";
  try {
    const trip = await prisma.trip.findUnique({ where: { id: String(form.get("tripId") ?? "") }, include: { transfers: true, vehicle: true } });
    if (!trip) throw new Refused("Unknown delivery note.", "إشعار تسليم غير معروف.");
    if (trip.status !== "ON_ROAD") throw new Refused("This delivery note is already received.", "تم استلام إشعار التسليم هذا من قبل.");
    const receivedBy = String(form.get("receivedBy") ?? "").trim().slice(0, 80);
    if (!receivedBy) throw new Refused("Type the name of the person who received the load.", "اكتب اسم من استلم الحمولة.");
    const lines = trip.transfers.map((t) => ({ t, qty: t.qty, received: Number(String(form.get(`recv_${t.id}`) ?? "").trim() || NaN) }));
    const { short, ok } = shortages(lines);
    if (!ok) throw new Refused("Each received quantity must be a whole number from 0 up to what was sent.", "يجب أن تكون كل كمية مستلمة عدداً صحيحاً من 0 حتى الكمية المرسلة.");
    const [from, to] = await Promise.all([locWithClient(trip.fromId), locWithClient(trip.toId)]);
    const site = to?.site ?? from?.site ?? null;
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      for (const l of lines) {
        await tx.transfer.update({ where: { id: l.t.id }, data: { status: "RECEIVED", receivedQty: l.received, receivedAt: now } });
        if (l.received > 0) await tx.stock.upsert({ where: { itemId_locationId: { itemId: l.t.itemId, locationId: trip.toId } }, update: { expectedQty: { increment: l.received } }, create: { itemId: l.t.itemId, locationId: trip.toId, expectedQty: l.received } });
      }
      await tx.trip.update({ where: { id: trip.id }, data: { status: "DELIVERED", deliveredAt: now, receivedBy, costSar: trip.vehicle.tripCostSar } });
      await tx.vehicle.update({ where: { id: trip.vehicleId }, data: { status: "AVAILABLE" } });
      if (site) await tx.costEntry.create({ data: { contractId: site.contractId, siteId: site.id, date: now, category: "TRANSPORT", amountSar: trip.vehicle.tripCostSar, description: `Delivery ${trip.number}`, descriptionAr: `توصيل ${trip.number}`, source: trip.number } });
    });
    if (short) await prisma.outboxMessage.create({ data: { channel: "EMAIL", to: "Omar Al-Qahtani (RGS manager)", subject: `${trip.number}: ${short} pcs short on delivery`, body: `${trip.vehicle.plate}, ${trip.vehicle.driver}. Received by ${receivedBy}. Check the truck and the loading tally.` } });
    await audit(s, "TRIP_RECEIVED", "Trip", trip.number, { receivedBy, short, lines: lines.map((l) => ({ transfer: l.t.number, sent: l.qty, received: l.received })) });
    await recomputeAlerts(prisma);
    refresh(trip.id);
    const cost = site ? (ar ? ` سُجّلت تكلفة النقل على العقد.` : ` Transport cost posted to the job.`) : "";
    return { ok: short ? (ar ? `استُلمت ناقصة ${short} قطعة. أُبلغ المدير.${cost}` : `Received ${short} pieces short. The manager has been told.${cost}`) : (ar ? `استُلمت كاملة.${cost}` : `Received in full.${cost}`) };
  } catch (e) {
    if (e instanceof Refused) return { error: ar ? e.ar : e.message };
    console.error(e);
    return { error: ar ? "تعذّر تسجيل الاستلام. حاول مرة أخرى." : "Could not record the receipt. Try again." };
  }
}

/** Record renewed papers or send a truck to or back from the workshop. */
export async function updateVehicle(_: ActionResult, form: FormData): Promise<ActionResult> {
  const s = await guard();
  const ar = s.lang === "ar";
  if (!["STOREKEEPER", "RGS_MANAGER", "ADMIN"].includes(s.user.role)) return { error: ar ? "يحدّث بيانات الأسطول أمين المخزن أو المدير." : "Only the storekeeper or a manager can update the fleet." };
  const v = await prisma.vehicle.findUnique({ where: { id: String(form.get("vehicleId") ?? "") } });
  if (!v) return { error: ar ? "شاحنة غير معروفة." : "Unknown truck." };
  const date = (k: string) => { const raw = String(form.get(k) ?? ""); const d = raw ? new Date(`${raw}T12:00:00`) : null; return d && !isNaN(d.getTime()) ? d : null; };
  const istimara = date("istimara"), pass = date("pass");
  const status = String(form.get("status") ?? v.status);
  const soon = Date.now() + 5 * 365 * 86_400_000;
  if ((istimara && +istimara > soon) || (pass && +pass > soon)) return { error: ar ? "التاريخ بعيد جداً. تحقق منه." : "That date is too far ahead. Check it." };
  if (v.status === "ON_ROAD" && status !== "ON_ROAD") return { error: ar ? "الشاحنة على الطريق. استلم إشعار التسليم أولاً." : "The truck is on the road. Receive its delivery note first." };
  if (!["AVAILABLE", "WORKSHOP", "ON_ROAD"].includes(status)) return { error: ar ? "حالة غير معروفة." : "Unknown status." };
  await prisma.vehicle.update({ where: { id: v.id }, data: { istimaraExpiry: istimara ?? v.istimaraExpiry, sitePassExpiry: pass ?? v.sitePassExpiry, status } });
  await audit(s, "VEHICLE_UPDATED", "Vehicle", v.plate, { istimara: istimara?.toISOString().slice(0, 10), pass: pass?.toISOString().slice(0, 10), status });
  refresh();
  return { ok: ar ? `حُدّثت ${v.plate}.` : `${v.plate} updated.` };
}
