"use server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { audit } from "@/lib/audit";
import { recomputeAlerts } from "@/lib/alerts";
import { decodeLines } from "@/lib/utilisation";
import type { ActionResult } from "@/components/ActionForm";

const guard = async () => {
  const s = await requireSession();
  if (isClient(s) || !["STOREKEEPER", "RGS_MANAGER", "ADMIN", "SUPERVISOR"].includes(s.user.role)) throw new Error("Stores staff only");
  return s;
};
const done = async () => { await recomputeAlerts(prisma); revalidatePath("/materials"); revalidatePath("/utilisation"); };

export async function createTransfer(form: FormData) {
  const s = await guard();
  const n = await prisma.transfer.count();
  const t = await prisma.transfer.create({ data: { number: `TRF-26-${String(420 + n).padStart(4, "0")}`, itemId: String(form.get("itemId")), fromId: String(form.get("fromId")), toId: String(form.get("toId")), qty: Number(form.get("qty")), status: "DISPATCHED", dispatchAt: new Date() } });
  await prisma.stock.updateMany({ where: { itemId: t.itemId, locationId: t.fromId }, data: { expectedQty: { decrement: t.qty } } });
  await audit(s, "TRANSFER_DISPATCHED", "Transfer", t.number, { qty: t.qty, from: t.fromId, to: t.toId });
  await done();
}

export async function receiveTransfer(id: string, form: FormData) {
  const s = await guard();
  const qty = Number(form.get("received"));
  const t = await prisma.transfer.update({ where: { id }, data: { status: "RECEIVED", receivedQty: qty, receivedAt: new Date() } });
  await prisma.stock.upsert({ where: { itemId_locationId: { itemId: t.itemId, locationId: t.toId } }, update: { expectedQty: { increment: t.qty } }, create: { itemId: t.itemId, locationId: t.toId, expectedQty: t.qty } });
  if (qty < t.qty) await prisma.outboxMessage.create({ data: { channel: "EMAIL", to: "Omar Al-Qahtani (RGS manager)", subject: `${t.number}: ${t.qty - qty} pcs short on receipt`, body: `Dispatched ${t.qty}, received ${qty}.` } });
  await audit(s, "TRANSFER_RECEIVED", "Transfer", t.number, { dispatched: t.qty, received: qty });
  await done();
}

export async function recordCount(stockId: string, form: FormData) {
  const s = await guard();
  const st = await prisma.stock.update({ where: { id: stockId }, data: { countedQty: Number(form.get("counted")), countedAt: new Date() } });
  await audit(s, "STOCK_COUNTED", "Stock", stockId, { expected: st.expectedQty, counted: st.countedQty });
  await done();
}

export async function runErpSync() {
  const s = await guard();
  const pending = await prisma.transfer.count({ where: { dispatchAt: { gte: new Date(Date.now() - 86_400_000) } } });
  const counts = await prisma.stock.count({ where: { countedAt: { gte: new Date(Date.now() - 86_400_000) } } });
  await prisma.erpSync.createMany({ data: [
    { direction: "OUTBOUND", entity: "Material transfers", records: pending, status: "OK", message: "Simulated Oracle ERP (Fusion SCM) REST call" },
    { direction: "OUTBOUND", entity: "Stock counts", records: counts, status: "OK", message: "Simulated" },
    { direction: "INBOUND", entity: "Item master & unit costs", records: await prisma.materialItem.count(), status: "OK", message: "Simulated" },
  ] });
  await audit(s, "ERP_SYNC_RUN", "ErpSync", "oracle", { transfers: pending, counts });
  await done();
}

export async function resolveConflict(id: string, keep: "PORTAL" | "ERP") {
  const s = await guard();
  const c = await prisma.erpSync.update({ where: { id }, data: { status: "OK", message: `Resolved by ${s.user.name}: kept ${keep === "PORTAL" ? "portal count" : "ERP figure"}` } });
  await audit(s, "ERP_CONFLICT_RESOLVED", "ErpSync", id, { keep, entity: c.entity });
  await done();
}

class Refused extends Error { constructor(en: string, public ar: string) { super(en); } }

/** Dispatch a suggested load from the utilisation page: one transfer per item, all or nothing. */
export async function dispatchLoad(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const s = await guard();
  try {
    const fromId = String(form.get("fromId") ?? ""), toId = String(form.get("toId") ?? "");
    const lines = decodeLines(String(form.get("lines") ?? ""));
    if (!lines || fromId === toId) throw new Refused("Nothing to send", "لا يوجد ما يُرسل");
    const locs = await prisma.location.findMany({ where: { id: { in: [fromId, toId] } } });
    if (locs.length !== 2) throw new Refused("Unknown location", "موقع غير معروف");
    const stock = await prisma.stock.findMany({ where: { locationId: fromId, itemId: { in: lines.map((l) => l.itemId) } }, include: { item: true } });
    for (const l of lines) {
      const st = stock.find((x) => x.itemId === l.itemId);
      const free = st ? (st.countedQty ?? st.expectedQty) - st.reservedQty : 0;
      if (!st || free < l.qty) {
        const code = st?.item.code ?? l.itemId;
        throw new Refused(`Only ${Math.max(0, free)} ${code} free to send. Recount or change the load.`, `المتاح من ${code} للإرسال ${Math.max(0, free)} فقط. أعد العدّ أو عدّل الحمولة.`);
      }
    }
    const taken = (await prisma.transfer.findMany({ select: { number: true } })).map((t) => Number(t.number.split("-").pop()) || 0);
    let n = Math.max(419, ...taken);
    const numbers: string[] = [];
    await prisma.$transaction(lines.flatMap((l) => {
      const number = `TRF-26-${String(++n).padStart(4, "0")}`;
      numbers.push(number);
      return [
        prisma.transfer.create({ data: { number, itemId: l.itemId, fromId, toId, qty: l.qty, status: "DISPATCHED", dispatchAt: new Date() } }),
        prisma.stock.updateMany({ where: { itemId: l.itemId, locationId: fromId }, data: { expectedQty: { decrement: l.qty } } }),
      ];
    }));
    await audit(s, "LOAD_DISPATCHED", "Transfer", numbers[0], { from: fromId, to: toId, transfers: numbers, pieces: lines.reduce((a, l) => a + l.qty, 0) });
    await done();
    const pcs = lines.reduce((a, l) => a + l.qty, 0);
    return { ok: s.lang === "ar" ? `تم الإرسال: ${numbers.length} نقل، ${pcs} قطعة.` : `Dispatched: ${numbers.length} transfers, ${pcs} pieces (${numbers[0]}${numbers.length > 1 ? ` to ${numbers.at(-1)}` : ""}).` };
  } catch (e) {
    if (e instanceof Refused) return { error: s.lang === "ar" ? e.ar : e.message };
    return { error: s.lang === "ar" ? "تعذّر الإرسال. حاول مرة أخرى." : "Could not dispatch. Try again." };
  }
}
