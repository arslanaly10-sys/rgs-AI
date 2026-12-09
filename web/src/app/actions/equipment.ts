"use server";
// Access equipment: RGS sets status / off-hires; the client can ask for an off-hire. The rental meter agent records
// every change with an undo so hire disputes are settled by the ledger, not by memory.
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession, isClient, visibleSiteIds } from "@/lib/session";
import { audit } from "@/lib/audit";
import { agentCanRun, recordAction } from "@/lib/agents";
import { accrued, burnPerDay } from "@/lib/rental";

const STATUSES = ["ON_HIRE", "STANDBY", "BREAKDOWN", "OFF_HIRE", "IN_YARD"];
const RGS_EQ = ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "STOREKEEPER"];

async function load(id: string) {
  const s = await requireSession();
  const e = await prisma.equipment.findUniqueOrThrow({ where: { id } });
  if (isClient(s) && (!e.siteId || !(await visibleSiteIds(s)).includes(e.siteId))) throw new Error("Not on your sites");
  return { s, e };
}

export async function setEquipmentStatus(id: string, form: FormData) {
  const { s, e } = await load(id);
  if (isClient(s) || !RGS_EQ.includes(s.user.role)) throw new Error("RGS site team only");
  const status = String(form.get("status") ?? "");
  if (!STATUSES.includes(status) || status === e.status) throw new Error("Pick a new status");
  const now = new Date();
  const data = {
    status,
    offHireAt: status === "OFF_HIRE" || status === "IN_YARD" ? now : null,
    onHireFrom: status === "ON_HIRE" && !e.onHireFrom ? now : e.onHireFrom,
    hoursToday: status === "ON_HIRE" ? e.hoursToday : 0,
  };
  await prisma.equipment.update({ where: { id }, data });
  await audit(s, "EQUIPMENT_STATUS", "Equipment", id, { from: e.status, to: status });
  if (await agentCanRun("rental-meter")) {
    const before = burnPerDay(e), after = burnPerDay({ ...e, ...data });
    await recordAction({
      agentId: "rental-meter", siteId: e.siteId ?? undefined, trigger: "EVENT", live: true,
      title: `${e.make} (${e.regNo}) ${e.status.replaceAll("_", " ").toLowerCase()} → ${status.replaceAll("_", " ").toLowerCase()} — burn SAR ${before.toLocaleString("en-US")} → ${after.toLocaleString("en-US")}/day`,
      titleAr: `${e.regNo}: تغيرت الحالة — تكلفة يومية ${after} ريال`,
      detail: status === "BREAKDOWN" ? "Breakdown days are not charged to the client; supplier notified to replace within 24 h." : `Accrued to date SAR ${accrued(e).toLocaleString("en-US")}. Hire ledger and next valuation updated.`,
      entity: "Equipment", entityRef: e.id, href: "/equipment",
      undo: [{ model: "equipment", id: e.id, op: "update", data: { status: e.status, offHireAt: e.offHireAt, onHireFrom: e.onHireFrom, hoursToday: e.hoursToday } }],
    });
  }
  revalidatePath("/equipment");
}

export async function requestOffHire(id: string, form: FormData) {
  const { s, e } = await load(id);
  if (!isClient(s) || s.user.clientRole === "owner_viewer" || s.user.clientRole === "viewer") throw new Error("Client team only");
  if (!["ON_HIRE", "STANDBY", "BREAKDOWN"].includes(e.status)) throw new Error("Already off hire");
  const reason = String(form.get("reason") ?? "").trim().slice(0, 300) || "No longer needed";
  const msg = await prisma.outboxMessage.create({ data: { channel: "EMAIL", to: "RGS equipment coordinator", subject: `Off-hire request: ${e.make} ${e.regNo} from ${s.user.org.name}`, body: `${s.user.name}: ${reason}` } });
  await audit(s, "EQUIPMENT_OFFHIRE_REQUEST", "Equipment", id, { reason });
  if (await agentCanRun("rental-meter")) {
    await recordAction({
      agentId: "rental-meter", siteId: e.siteId ?? undefined, trigger: "EVENT", live: true,
      title: `Off-hire requested by ${s.user.name} for ${e.make} (${e.regNo}) — hire stops at 17:00 today unless RGS replies`,
      titleAr: `طلب إنهاء إيجار ${e.regNo} — يتوقف الإيجار الساعة 17:00 اليوم`,
      detail: `Reason: ${reason}. Saves about SAR ${Math.round(burnPerDay(e)).toLocaleString("en-US")} a day.`,
      entity: "Equipment", entityRef: e.id, href: "/equipment",
      undo: [{ model: "outboxMessage", id: msg.id, op: "delete" }],
    });
  }
  revalidatePath("/equipment");
}
