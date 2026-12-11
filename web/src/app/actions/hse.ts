"use server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession, isClient, visibleSiteIds } from "@/lib/session";
import { audit } from "@/lib/audit";
import { INC_KIND } from "@/lib/services";
import { windState } from "@/lib/hse";

const RGS_HSE = ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "INSPECTOR"];
const CLIENT_KINDS = ["NEAR_MISS", "UNSAFE_CONDITION", "UNSAFE_ACT"];

async function siteOk(siteId: string) {
  const s = await requireSession();
  if (!(await visibleSiteIds(s)).includes(siteId)) throw new Error("Not your site");
  return s;
}
const refresh = () => { revalidatePath("/hse"); revalidatePath("/permits"); revalidatePath("/insights"); };

export async function reportIncident(form: FormData) {
  const siteId = String(form.get("siteId"));
  const s = await siteOk(siteId);
  let kind = String(form.get("kind") ?? "NEAR_MISS");
  if (!INC_KIND[kind] || (isClient(s) && !CLIENT_KINDS.includes(kind))) kind = "NEAR_MISS";
  const severity = ["LOW", "MEDIUM", "HIGH"].includes(String(form.get("severity"))) ? String(form.get("severity")) : "MEDIUM";
  const title = String(form.get("title") ?? "").trim().slice(0, 160);
  if (!title) return;
  const site = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
  const n = await prisma.incident.count();
  const inc = await prisma.incident.create({
    data: {
      id: `inc-${Date.now()}`, number: `HSE-${site.code.slice(0, 3)}-${String(n + 1).padStart(4, "0")}`, siteId, at: new Date(), kind, severity, title,
      description: String(form.get("description") ?? "").slice(0, 2000), immediateAction: String(form.get("immediate") ?? "").slice(0, 500),
      reportedById: s.user.id, status: "OPEN", clientNotified: severity !== "LOW" || isClient(s),
    },
  });
  if (INC_KIND[kind].recordable || severity === "HIGH") {
    await prisma.alert.create({ data: { severity: "CRITICAL", kind: "INCIDENT", title: `${INC_KIND[kind].en}: ${title}`, titleAr: `${INC_KIND[kind].ar}: ${title}`, body: `${inc.number} at ${site.code}. Investigation and CAPA required.`, bodyAr: `${inc.number} في ${site.code}. يلزم التحقيق وإجراءات تصحيحية ووقائية.`, siteId, audience: ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "CLIENT_ADMIN", "CLIENT_REP"] } });
  }
  if (severity !== "LOW") await prisma.outboxMessage.create({ data: { channel: "WHATSAPP", to: "HSE manager + client HSE focal point", subject: `${inc.number} ${INC_KIND[kind].en}`, body: `${site.code}: ${title}` } });
  await audit(s, "INCIDENT_REPORTED", "Incident", inc.number, { kind, severity });
  refresh();
}

export async function investigate(id: string, form: FormData) {
  const s = await requireSession();
  if (!["ADMIN", "RGS_MANAGER", "SUPERVISOR"].includes(s.user.role)) throw new Error("Not allowed");
  const root = String(form.get("rootCause") ?? "").trim().slice(0, 1000);
  const action = String(form.get("action") ?? "").trim().slice(0, 300);
  const owner = String(form.get("owner") ?? "").trim().slice(0, 80) || s.user.name;
  const due = Number(form.get("dueDays") ?? 7);
  const inc = await prisma.incident.update({ where: { id }, data: { ...(root ? { rootCause: root } : {}), status: "INVESTIGATING" } });
  if (action) await prisma.capa.create({ data: { incidentId: id, action, owner, dueAt: new Date(Date.now() + Math.max(1, due) * 86_400_000) } });
  await audit(s, "INCIDENT_INVESTIGATION", "Incident", inc.number, { root: !!root, action });
  refresh();
}

export async function closeCapa(id: string) {
  const s = await requireSession();
  if (!["ADMIN", "RGS_MANAGER", "SUPERVISOR"].includes(s.user.role)) throw new Error("Not allowed");
  const c = await prisma.capa.update({ where: { id }, data: { status: "DONE", closedAt: new Date() } });
  await audit(s, "CAPA_CLOSED", "Incident", c.incidentId, { action: c.action });
  refresh();
}

export async function closeIncident(id: string) {
  const s = await requireSession();
  if (!["ADMIN", "RGS_MANAGER"].includes(s.user.role)) throw new Error("HSE manager closes incidents");
  const inc = await prisma.incident.findUniqueOrThrow({ where: { id }, include: { actions: true } });
  if (!inc.rootCause || inc.actions.some((a) => a.status !== "DONE")) throw new Error("Root cause and all actions must be complete");
  await prisma.incident.update({ where: { id }, data: { status: "CLOSED" } });
  await audit(s, "INCIDENT_CLOSED", "Incident", inc.number);
  refresh();
}

export async function recordToolbox(form: FormData) {
  const siteId = String(form.get("siteId"));
  const s = await siteOk(siteId);
  if (!RGS_HSE.includes(s.user.role)) throw new Error("Supervisors record toolbox talks");
  const topic = String(form.get("topic") ?? "").trim().slice(0, 200);
  if (!topic) return;
  const d = new Date(); d.setHours(0, 0, 0, 0);
  // attendance = today's crew members who badged in (kiosk/RFID) — the demo takes today's roster
  const crew = await prisma.crewAssignment.findMany({ where: { siteId, date: d } });
  await prisma.toolboxTalk.create({ data: { siteId, date: new Date(), topic, topicAr: topic, conductedBy: s.user.name, attendeeIds: crew.map((c) => c.workerId) } });
  await audit(s, "TOOLBOX_TALK", "Site", siteId, { topic, attendees: crew.length });
  refresh();
}

/** Wind reading (sensor feed or manual). Above the site limit: suspend work-at-height permits and flag post-weather inspections. */
export async function recordWind(siteId: string, form: FormData) {
  const s = await siteOk(siteId);
  if (isClient(s) && s.user.role !== "CLIENT_INSPECTOR") throw new Error("Not allowed");
  const speed = Math.max(0, Number(form.get("speed") ?? 0));
  const gust = Math.max(speed, Number(form.get("gust") ?? speed));
  const site = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
  const state = windState(speed, gust, site.windLimitMs);
  let action: string | null = null;
  if (state === "STOP") {
    const permits = await prisma.permit.updateMany({ where: { siteId, type: "WORK_AT_HEIGHT", status: "ISSUED" }, data: { status: "SUSPENDED", suspendedReason: `Wind gust ${gust} m/s above ${site.windLimitMs} m/s limit` } });
    const scs = await prisma.scaffold.updateMany({ where: { siteId, inUse: true }, data: { inspectionDue: true, inspectionReason: `Wind gust ${gust} m/s recorded: post-weather inspection before use` } });
    action = `Stop work at height: ${permits.count} permit(s) suspended, ${scs.count} scaffold(s) flagged for post-weather inspection`;
    await prisma.alert.create({ data: { severity: "CRITICAL", kind: "WIND", title: `Wind stop-work at ${site.code}`, titleAr: `إيقاف العمل بسبب الرياح في ${site.code}`, body: action, siteId, audience: ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "INSPECTOR", "CLIENT_REP", "CLIENT_ADMIN", "CLIENT_INSPECTOR"] } });
    await prisma.outboxMessage.create({ data: { channel: "SMS", to: `${site.code} supervisors & crews`, subject: "STOP WORK AT HEIGHT", body: action } });
  }
  await prisma.windReading.create({ data: { siteId, at: new Date(), speedMs: speed, gustMs: gust, source: "MANUAL", action } });
  await audit(s, "WIND_READING", "Site", siteId, { speed, gust, state });
  refresh();
  revalidatePath("/scaffolds");
}

// ---------------------------------------------------------------- permits
export async function requestPermit(form: FormData) {
  const siteId = String(form.get("siteId"));
  const s = await siteOk(siteId);
  if (!["ADMIN", "RGS_MANAGER", "SUPERVISOR"].includes(s.user.role)) throw new Error("RGS supervisors request permits");
  const site = await prisma.site.findUniqueOrThrow({ where: { id: siteId }, include: { contract: { include: { client: true } } } });
  const type = String(form.get("type") ?? "COLD_WORK");
  const d = new Date(); d.setHours(0, 0, 0, 0);
  const p = await prisma.permit.create({
    data: {
      id: `pt-${Date.now()}`, number: `PTW-${site.code.slice(0, 3)}-${Math.floor(70000 + Math.random() * 9999)}`, siteId, type, description: String(form.get("description") ?? "").slice(0, 300),
      issuer: `${site.contract.client.name} operations`, receiverId: s.user.id, validFrom: d, validTo: new Date(d.getTime() + 24 * 3600000 - 60000),
      status: "REQUESTED", gasTestRequired: ["HOT_WORK", "CONFINED_SPACE"].includes(type) || form.get("gas") === "on", zoneId: String(form.get("zoneId") ?? "") || null,
    },
  });
  await audit(s, "PERMIT_REQUESTED", "Permit", p.number, { type });
  refresh();
}

export async function permitAction(id: string, action: "ISSUE" | "GAS" | "SUSPEND" | "RESUME" | "CLOSE") {
  const s = await requireSession();
  const p = await prisma.permit.findUniqueOrThrow({ where: { id } });
  if (!(await visibleSiteIds(s)).includes(p.siteId)) throw new Error("Not your site");
  const client = isClient(s);
  const issuer = client && ["CLIENT_INSPECTOR", "CLIENT_ADMIN", "CLIENT_REP"].includes(s.user.role);
  const rgs = ["ADMIN", "RGS_MANAGER", "SUPERVISOR"].includes(s.user.role);
  const site = await prisma.site.findUniqueOrThrow({ where: { id: p.siteId } });
  if (action === "GAS" && (issuer || rgs)) {
    await prisma.permit.update({ where: { id }, data: { gasTestAt: new Date(), gasReading: "O₂ 20.9 %, LEL 0 %, H₂S 0 ppm, CO 0 ppm" } });
  } else if (action === "ISSUE" && issuer) {
    if (p.gasTestRequired && !p.gasTestAt) throw new Error("Gas test required before issue");
    if (p.type === "WORK_AT_HEIGHT") {
      const last = await prisma.windReading.findFirst({ where: { siteId: p.siteId }, orderBy: { at: "desc" } });
      if (last && windState(last.speedMs, last.gustMs, site.windLimitMs) === "STOP") throw new Error("Wind above limit");
    }
    await prisma.permit.update({ where: { id }, data: { status: "ISSUED", issuer: `${s.user.name} (${s.user.org.name})`, suspendedReason: null } });
  } else if (action === "SUSPEND" && (issuer || rgs)) {
    await prisma.permit.update({ where: { id }, data: { status: "SUSPENDED", suspendedReason: `Suspended by ${s.user.name}` } });
  } else if (action === "RESUME" && issuer) {
    if (p.type === "WORK_AT_HEIGHT") {
      const last = await prisma.windReading.findFirst({ where: { siteId: p.siteId }, orderBy: { at: "desc" } });
      if (last && windState(last.speedMs, last.gustMs, site.windLimitMs) === "STOP") throw new Error("Wind still above limit");
    }
    await prisma.permit.update({ where: { id }, data: { status: "ISSUED", suspendedReason: null } });
  } else if (action === "CLOSE" && (rgs || issuer)) {
    await prisma.permit.update({ where: { id }, data: { status: "CLOSED" } });
  } else throw new Error("Not allowed");
  await audit(s, `PERMIT_${action}`, "Permit", p.number);
  refresh();
  revalidatePath("/access");
}
