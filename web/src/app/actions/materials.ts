"use server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { audit } from "@/lib/audit";
import { recomputeAlerts } from "@/lib/alerts";

const guard = async () => {
  const s = await requireSession();
  if (isClient(s) || !["STOREKEEPER", "RGS_MANAGER", "ADMIN", "SUPERVISOR"].includes(s.user.role)) throw new Error("Stores staff only");
  return s;
};
const done = async () => { await recomputeAlerts(prisma); revalidatePath("/materials"); };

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
