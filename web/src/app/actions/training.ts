"use server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { audit } from "@/lib/audit";

const HR_ROLES = ["ADMIN", "RGS_MANAGER", "HR"];
const DAY = 86_400_000;

async function hr() {
  const s = await requireSession();
  if (!HR_ROLES.includes(s.user.role)) throw new Error("HR only");
  return s;
}
const refresh = () => { revalidatePath("/workforce/training"); revalidatePath("/workforce"); revalidatePath("/access"); };

/** OPEN → SUBMITTED → DONE. Closing a task renews the underlying document so eligibility and gate checks pick it up. */
export async function advanceRenewal(id: string) {
  const s = await hr();
  const t = await prisma.renewalTask.findUniqueOrThrow({ where: { id } });
  const next = t.status === "OPEN" ? "SUBMITTED" : t.status === "SUBMITTED" ? "DONE" : null;
  if (!next) return;
  await prisma.renewalTask.update({ where: { id }, data: { status: next } });
  if (next === "DONE") {
    const base = Math.max(Date.now(), t.dueAt.getTime());
    const year = new Date(base + 365 * DAY);
    if (t.kind === "IQAMA") await prisma.worker.update({ where: { id: t.workerId }, data: { iqamaExpiry: year } });
    if (t.kind === "MEDICAL") await prisma.worker.update({ where: { id: t.workerId }, data: { medicalExpiry: year, medicalStatus: "FIT" } });
    if (t.kind === "GATE_PASS") await prisma.worker.update({ where: { id: t.workerId }, data: { gatePassExpiry: year } });
    if (t.kind === "CERT" && t.certType)
      await prisma.certification.create({ data: { workerId: t.workerId, type: t.certType, number: `${t.certType.slice(0, 3)}-R${Date.now() % 1e6}`, issuedAt: new Date(), expiresAt: new Date(Date.now() + 2 * 365 * DAY) } });
  }
  await audit(s, `RENEWAL_${next}`, "RenewalTask", id, { workerId: t.workerId, kind: t.kind, certType: t.certType });
  refresh();
}

/** Open a renewal task for a gap found in the matrix (missing or expiring certificate). */
export async function openCertRenewal(workerId: string, certType: string) {
  const s = await hr();
  const dup = await prisma.renewalTask.findFirst({ where: { workerId, certType, status: { not: "DONE" } } });
  if (dup) return;
  const t = await prisma.renewalTask.create({ data: { workerId, kind: "CERT", certType, dueAt: new Date(Date.now() + 14 * DAY), owner: s.user.name, costSar: 900 } });
  await audit(s, "RENEWAL_OPENED", "RenewalTask", t.id, { workerId, certType });
  refresh();
}

export async function setRotation(workerId: string, form: FormData) {
  const s = await hr();
  const rotation = ["ON", "LEAVE", "OFF_ROTATION"].includes(String(form.get("rotation"))) ? String(form.get("rotation")) : "ON";
  const until = String(form.get("until") ?? "");
  await prisma.worker.update({ where: { id: workerId }, data: { rotation, rotationUntil: rotation === "ON" || !until ? null : new Date(until) } });
  await audit(s, "ROTATION_SET", "Worker", workerId, { rotation, until });
  refresh();
}
