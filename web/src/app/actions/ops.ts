"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { audit } from "@/lib/audit";
import { evaluate } from "@/lib/eligibility";
import { recomputeAlerts } from "@/lib/alerts";

const DAY = 86_400_000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

// ---------------- crew ----------------
export type CrewResult = { ok: boolean; message: string; reasons?: { en: string; ar: string }[] } | null;

export async function addToCrew(_: CrewResult, form: FormData): Promise<CrewResult> {
  const s = await requireSession();
  if (!["SUPERVISOR", "RGS_MANAGER", "ADMIN"].includes(s.user.role)) return { ok: false, message: "Only supervisors can build crews." };
  const siteId = String(form.get("siteId"));
  const workerId = String(form.get("workerId"));
  const date = startOfDay(new Date(Date.now() + DAY)); // tomorrow's shift
  const site = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
  const w = await prisma.worker.findUniqueOrThrow({ where: { id: workerId }, include: { certifications: true } });
  const e = evaluate(w, site, date);
  if (e.status === "RED") {
    await audit(s, "CREW_ASSIGNMENT_BLOCKED", "Worker", w.id, { site: site.code, reasons: e.reasons.map((r) => r.en) });
    await prisma.outboxMessage.create({ data: { channel: "EMAIL", to: "Noura Al-Shehri (HR)", subject: `Blocked: ${w.name} for ${site.code}`, body: e.reasons.map((r) => r.en).join("; ") } });
    return { ok: false, message: `${w.name} (${w.empNo}) cannot be assigned to ${site.code}.`, reasons: e.reasons };
  }
  const exists = await prisma.crewAssignment.findFirst({ where: { siteId, workerId, date } });
  if (!exists) await prisma.crewAssignment.create({ data: { siteId, workerId, date, supervisorId: s.user.id } });
  await audit(s, e.status === "AMBER" ? "CREW_ASSIGNED_WITH_WARNING" : "CREW_ASSIGNED", "Worker", w.id, { site: site.code, reasons: e.reasons.map((r) => r.en) });
  revalidatePath("/workforce/crew");
  return { ok: true, message: `${w.name} added to tomorrow's ${site.code} crew.`, reasons: e.reasons };
}

export async function removeFromCrew(id: string) {
  const s = await requireSession();
  if (!["SUPERVISOR", "RGS_MANAGER", "ADMIN"].includes(s.user.role)) throw new Error("Not allowed for this role");
  const c = await prisma.crewAssignment.delete({ where: { id } });
  await audit(s, "CREW_REMOVED", "Worker", c.workerId, { siteId: c.siteId });
  revalidatePath("/workforce/crew");
}

// ---------------- biometric consent ----------------
export async function setBiometricConsent(workerId: string, give: boolean) {
  const s = await requireSession();
  if (!["HR", "ADMIN"].includes(s.user.role)) throw new Error("HR only");
  if (give) {
    await prisma.consent.create({ data: { workerId, purpose: "BIOMETRIC_ATTENDANCE", givenAt: new Date() } });
  } else {
    await prisma.consent.updateMany({ where: { workerId, purpose: "BIOMETRIC_ATTENDANCE", withdrawnAt: null }, data: { withdrawnAt: new Date() } });
  }
  await prisma.worker.update({ where: { id: workerId }, data: { biometricOptIn: give } });
  await audit(s, give ? "BIOMETRIC_CONSENT_GIVEN" : "BIOMETRIC_CONSENT_WITHDRAWN", "Worker", workerId);
  revalidatePath(`/workforce/${workerId}`);
}

// ---------------- daily site reports ----------------
export async function createReport(form: FormData) {
  const s = await requireSession();
  const siteId = String(form.get("siteId"));
  if (!(await visibleSiteIds(s)).includes(siteId) || isClient(s)) throw new Error("Not permitted");
  const r = await prisma.siteReport.create({
    data: {
      siteId, date: startOfDay(new Date()), supervisorId: s.user.id,
      erectedM3: Number(form.get("erected") || 0), dismantledM3: Number(form.get("dismantled") || 0), insulationM2: Number(form.get("insulation") || 0),
      manHours: Number(form.get("manHours") || 0), delayHours: Number(form.get("delayHours") || 0), delayReason: String(form.get("delayReason") ?? ""),
      notes: String(form.get("notes") ?? ""), photos: form.get("photo") && (form.get("photo") as File).size ? ["/demo/uploaded-photo.svg"] : [],
    },
  });
  await audit(s, "SITE_REPORT_SUBMITTED", "SiteReport", r.id, { siteId });
  redirect("/progress");
}

// ---------------- timesheets ----------------
export async function approveTimesheets(ids: string[]) {
  const s = await requireSession();
  if (!["SUPERVISOR", "RGS_MANAGER", "ADMIN"].includes(s.user.role)) throw new Error("Not permitted");
  await prisma.timeEntry.updateMany({ where: { id: { in: ids }, status: "PENDING" }, data: { status: "APPROVED" } });
  await audit(s, "TIMESHEETS_APPROVED", "TimeEntry", `${ids.length} entries`);
  revalidatePath("/progress/timesheets");
}
export async function approveOne(id: string) {
  const s = await requireSession();
  if (!["SUPERVISOR", "RGS_MANAGER", "ADMIN"].includes(s.user.role)) throw new Error("Not allowed for this role");
  await prisma.timeEntry.update({ where: { id }, data: { status: "APPROVED", flagReason: null } });
  await audit(s, "TIMESHEET_APPROVED", "TimeEntry", id);
  revalidatePath("/progress/timesheets");
}
export async function rejectOne(id: string) {
  const s = await requireSession();
  if (!["SUPERVISOR", "RGS_MANAGER", "ADMIN"].includes(s.user.role)) throw new Error("Not allowed for this role");
  await prisma.timeEntry.update({ where: { id }, data: { status: "REJECTED" } });
  await audit(s, "TIMESHEET_REJECTED", "TimeEntry", id);
  revalidatePath("/progress/timesheets");
}

// ---------------- variations ----------------
export async function rgsApproveVariation(id: string) {
  const s = await requireSession();
  if (!["RGS_MANAGER", "ADMIN"].includes(s.user.role)) throw new Error("RGS manager only");
  const v = await prisma.variation.update({ where: { id }, data: { status: "RGS_APPROVED" }, include: { contract: { include: { client: true } } } });
  const approver = await prisma.user.findFirst({ where: { orgId: v.contract.clientId, clientRole: "approver" } });
  await prisma.outboxMessage.create({ data: { channel: "EMAIL", to: `${approver?.name ?? v.contract.client.name} (${v.contract.client.name})`, subject: `${v.number} awaiting your approval`, body: `${v.title} — SAR ${v.amountSar.toLocaleString("en-US")}. Evidence attached in the RGS portal.` } });
  await audit(s, "VARIATION_APPROVED_RGS", "Variation", id, { amountSar: v.amountSar });
  revalidatePath("/progress/variations");
}

export async function clientDecision(id: string, approve: boolean, form: FormData) {
  const s = await requireSession();
  const v = await prisma.variation.findUniqueOrThrow({ where: { id }, include: { contract: true } });
  if (!["CLIENT_REP", "CLIENT_ADMIN"].includes(s.user.role) || v.contract.clientId !== s.user.orgId) throw new Error("Only the contract's client approver can decide");
  if (s.user.role === "CLIENT_REP" && s.user.clientRole !== "approver") throw new Error("Your client role cannot approve variations");
  await prisma.variation.update({ where: { id }, data: { status: approve ? "CLIENT_APPROVED" : "CLIENT_REJECTED", clientComment: String(form.get("comment") ?? "") || null } });
  await prisma.outboxMessage.create({ data: { channel: "WHATSAPP", to: "Omar Al-Qahtani (office)", subject: `${v.number} ${approve ? "approved" : "rejected"} by ${s.user.org.name}`, body: String(form.get("comment") ?? "") } });
  await audit(s, approve ? "VARIATION_APPROVED_CLIENT" : "VARIATION_REJECTED_CLIENT", "Variation", id);
  revalidatePath("/progress/variations");
}

// ---------------- client requests ----------------
export async function setRequestStatus(id: string, status: "ACCEPTED" | "CLOSED") {
  const s = await requireSession();
  if (isClient(s)) throw new Error("RGS only");
  const cur = await prisma.clientRequest.findUniqueOrThrow({ where: { id }, include: { site: true } });
  const r = await prisma.clientRequest.update({ where: { id }, data: { status, ...(status === "ACCEPTED" ? { acceptedAt: new Date(), workOrderNo: cur.workOrderNo ?? `WO-${cur.site.code.slice(0, 3)}-${2300 + Math.floor(Math.random() * 600)}` } : { closedAt: new Date() }) } });
  if (status === "CLOSED" && r.kind === "SAFETY_OBSERVATION") await prisma.alert.updateMany({ where: { kind: "OBSERVATION", scaffoldId: r.scaffoldId }, data: { resolved: true } });
  await audit(s, `REQUEST_${status}`, "ClientRequest", r.number);
  await recomputeAlerts(prisma);
  revalidatePath("/requests");
}

export async function createServiceRequest(form: FormData) {
  const s = await requireSession();
  const siteId = String(form.get("siteId") ?? "");
  if (!(await visibleSiteIds(s)).includes(siteId)) throw new Error("Not your site");
  const service = String(form.get("service") ?? "SCAFFOLDING") as "SCAFFOLDING" | "INSULATION" | "FIREPROOFING" | "WATERPROOFING";
  const description = String(form.get("description") ?? "").trim().slice(0, 1000);
  if (!description) return;
  const site = await prisma.site.findUniqueOrThrow({ where: { id: siteId }, include: { contract: true } });
  const n = await prisma.clientRequest.count();
  const urgent = form.get("urgent") === "on";
  const r = await prisma.clientRequest.create({ data: { number: `REQ-${site.code.slice(0, 3)}-${String(100 + n).padStart(4, "0")}`, kind: service === "SCAFFOLDING" ? "NEW_SCAFFOLD" : "NEW_WORK", service, orgId: isClient(s) ? s.user.orgId : site.contract.clientId, siteId, description, status: "OPEN", createdById: s.user.id, slaHours: urgent ? 24 : 72 } });
  await prisma.outboxMessage.create({ data: { channel: "EMAIL", to: "RGS planning desk", subject: `${r.number} — new ${service.toLowerCase()} request`, body: description } });
  await audit(s, "REQUEST_CREATED", "ClientRequest", r.number, { service });
  revalidatePath("/requests");
}

export async function commentRequest(id: string, form: FormData) {
  const s = await requireSession();
  const r = await prisma.clientRequest.findUniqueOrThrow({ where: { id } });
  if (!(await visibleSiteIds(s)).includes(r.siteId)) throw new Error("Not your site");
  const text = String(form.get("text") ?? "").trim().slice(0, 600);
  if (!text) return;
  const list = (r.comments as { by: string; org: string; at: string; text: string }[]) ?? [];
  list.push({ by: s.user.name, org: s.user.org.name, at: new Date().toISOString(), text });
  await prisma.clientRequest.update({ where: { id }, data: { comments: list } });
  await audit(s, "REQUEST_COMMENT", "ClientRequest", r.number);
  revalidatePath("/requests");
}
