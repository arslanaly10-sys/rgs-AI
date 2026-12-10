"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ScaffoldStatus, TagColor } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { audit } from "@/lib/audit";
import { recomputeAlerts } from "@/lib/alerts";
import { CHECKLISTS } from "@/lib/checklists";
import { applyInspection } from "@/lib/inspections";
import { designNeeds, designProblem, nextRev } from "@/lib/design";


async function load(id: string) {
  const s = await requireSession();
  const sc = await prisma.scaffold.findUnique({ where: { id }, include: { site: true, designs: true } });
  if (!sc) throw new Error("Scaffold not found");
  if (!(await visibleSiteIds(s)).includes(sc.siteId)) throw new Error("Not permitted");
  return { s, sc };
}

const TRANSITIONS: Record<string, { from: ScaffoldStatus[]; to: ScaffoldStatus; roles: string[]; tag?: TagColor }> = {
  submitDesign: { from: ["REQUESTED"], to: "DESIGN_PENDING", roles: ["RGS_MANAGER", "SUPERVISOR", "ADMIN"] },
  startErection: { from: ["DESIGN_APPROVED"], to: "ERECTING", roles: ["SUPERVISOR", "RGS_MANAGER", "ADMIN"], tag: "RED" },
  haltErection: { from: ["ERECTING"], to: "DESIGN_PENDING", roles: ["SUPERVISOR", "RGS_MANAGER", "ADMIN", "INSPECTOR"], tag: "RED" },
  erectionComplete: { from: ["ERECTING"], to: "INSPECTION_PENDING", roles: ["SUPERVISOR", "RGS_MANAGER", "ADMIN"], tag: "RED" },
  startModification: { from: ["ACTIVE"], to: "MODIFICATION", roles: ["SUPERVISOR", "RGS_MANAGER", "ADMIN"], tag: "RED" },
  modificationComplete: { from: ["MODIFICATION"], to: "INSPECTION_PENDING", roles: ["SUPERVISOR", "RGS_MANAGER", "ADMIN"], tag: "RED" },
  requestDismantle: { from: ["ACTIVE", "INSPECTION_PENDING"], to: "DISMANTLE_REQUESTED", roles: ["SUPERVISOR", "RGS_MANAGER", "ADMIN"], tag: "RED" },
  confirmDismantled: { from: ["DISMANTLE_REQUESTED"], to: "DISMANTLED", roles: ["SUPERVISOR", "RGS_MANAGER", "ADMIN"], tag: "NONE" },
};

export async function transition(id: string, action: keyof typeof TRANSITIONS) {
  const { s, sc } = await load(id);
  const tr = TRANSITIONS[action];
  if (!tr.roles.includes(s.user.role)) throw new Error("Role not permitted");
  if (!tr.from.includes(sc.status)) throw new Error("Invalid state");
  if (action === "erectionComplete" && !sc.designApproved) throw new Error("Design not approved: halt erection first");
  // no erection without an approved design that covers the scaffold (design register)
  if (action === "startErection" || action === "erectionComplete") {
    const p = designProblem(sc, sc.designs, sc.site.offshore);
    if (p) throw new Error(`Erection blocked: ${p.en}`);
  }
  await prisma.scaffold.update({
    where: { id },
    data: {
      status: tr.to,
      designApproved: action === "haltErection" ? false : undefined,
      tagColor: tr.tag,
      inUse: tr.tag ? false : undefined,
      tagExpiresAt: tr.tag ? null : undefined,
      inspectionDue: action === "startModification" ? true : undefined,
      inspectionReason: action === "startModification" ? "Modification in progress: re-inspection required" : undefined,
      drawingRef: action === "submitDesign" ? `DWG-${sc.site.code}-${sc.tagNo.slice(-4)} rev ${nextRev(sc.designs)}` : undefined,
    },
  });
  if (action === "submitDesign") {
    const need = designNeeds(sc, sc.site.offshore);
    await prisma.scaffoldDesign.create({ data: { scaffoldId: id, rev: nextRev(sc.designs), drawingNo: `DWG-${sc.site.code}-${sc.tagNo.slice(-4)}`, category: need.category, reasons: need.reasons, type: sc.type, heightM: sc.heightM, loadClass: sc.loadClass, designedBy: s.user.name, status: "SUBMITTED", submittedAt: new Date() } });
    revalidatePath("/designs");
  }
  await audit(s, `SCAFFOLD_${action.replace(/([A-Z])/g, "_$1").toUpperCase()}`, "Scaffold", id, { from: sc.status, to: tr.to });
  await recomputeAlerts(prisma);
  revalidatePath(`/scaffolds/${id}`);
}

export async function signInspection(id: string, form: FormData) {
  const { s, sc } = await load(id);
  if (s.user.role !== "INSPECTOR") throw new Error("Only a certified scaffold inspector may sign an inspection (procedure §7).");
  const cl = CHECKLISTS[sc.type];
  const answers: Record<string, string> = {};
  for (const it of cl.items) answers[it.id] = String(form.get(it.id) ?? "NA");
  const failedCritical = cl.items.filter((i) => i.critical && answers[i.id] === "FAIL");
  const failedMinor = cl.items.filter((i) => !i.critical && answers[i.id] === "FAIL");
  const chosen = String(form.get("result") ?? "") as TagColor;
  // rule: any critical failure forces RED regardless of the inspector's choice
  const result: TagColor = failedCritical.length ? "RED" : chosen || (failedMinor.length ? "YELLOW" : "GREEN");
  const notes = String(form.get("notes") ?? "");
  const now = new Date();
  const offline = s.offline && sc.site.offshore;
  const payload = { form: cl.form, checklist: answers, result, notes, signedAt: now.toISOString(), inspectorId: s.user.id, deviceId: s.deviceId };
  if (offline) {
    await prisma.offlineItem.create({ data: { siteId: sc.siteId, kind: "INSPECTION", payload: { scaffoldId: id, tagNo: sc.tagNo, ...payload } } });
    await audit(s, "INSPECTION_QUEUED_OFFLINE", "Scaffold", id, { result });
    redirect(`/scaffolds/${id}?queued=1`);
  }
  await applyInspection(id, payload, s.user.id);
  await audit(s, "INSPECTION_SIGNED", "Scaffold", id, { form: cl.form, result, failedCritical: failedCritical.map((f) => f.id) });
  await recomputeAlerts(prisma);
  redirect(`/scaffolds/${id}?signed=1`);
}

export async function coSign(inspectionId: string) {
  const s = await requireSession();
  const insp = await prisma.inspection.findUnique({ where: { id: inspectionId }, include: { scaffold: true } });
  if (!insp) throw new Error("Not found");
  if (s.user.role !== "CLIENT_INSPECTOR" || s.tier !== "RESTRICTED" || !s.user.siteIds.includes(insp.scaffold.siteId)) throw new Error("Co-sign requires a client inspector badge registered for this site, at a site terminal.");
  await prisma.inspection.update({ where: { id: inspectionId }, data: { coSignedById: s.user.id, coSignedAt: new Date() } });
  await audit(s, "INSPECTION_CO_SIGNED", "Scaffold", insp.scaffoldId, { inspectionId });
  revalidatePath(`/scaffolds/${insp.scaffoldId}`);
}

export async function requestScaffold(form: FormData) {
  const s = await requireSession();
  const siteId = String(form.get("siteId"));
  if (!(await visibleSiteIds(s)).includes(siteId)) throw new Error("Not permitted");
  const site = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
  const count = await prisma.scaffold.count({ where: { siteId } });
  const tagNo = `${site.code}-SC-${String(count + 1).padStart(4, "0")}`;
  const location = String(form.get("location") ?? "");
  await prisma.scaffold.create({
    data: {
      id: tagNo.toLowerCase(), tagNo, siteId, type: String(form.get("type") ?? "BASE_SUPPORTED"), system: "RESABLOK",
      location, locationAr: location, heightM: Number(form.get("height") ?? 4), volumeM3: Number(form.get("height") ?? 4) * 12,
      loadClass: String(form.get("loadClass") ?? "Medium duty (2.0 kN/m²)"), status: "REQUESTED", requestedBy: s.user.id,
    },
  });
  if (isClient(s)) {
    const n = await prisma.clientRequest.count();
    await prisma.clientRequest.create({ data: { number: `REQ-${s.user.orgId.slice(0, 3).toUpperCase()}-${String(100 + n)}`, kind: "NEW_SCAFFOLD", orgId: s.user.orgId, siteId, scaffoldId: tagNo.toLowerCase(), description: String(form.get("description") ?? location), status: "OPEN", createdById: s.user.id } });
    await prisma.outboxMessage.create({ data: { channel: "EMAIL", to: "Ahmed Al-Harbi (RGS supervisor)", subject: `New scaffold request ${tagNo}`, body: `${s.user.name} (${s.user.org.name}) requested a scaffold at ${site.code}: ${location}` } });
  }
  await audit(s, "SCAFFOLD_REQUESTED", "Scaffold", tagNo.toLowerCase(), { siteId, location });
  redirect(`/scaffolds/${tagNo.toLowerCase()}`);
}

export async function clientScaffoldRequest(id: string, kind: "MODIFICATION" | "DISMANTLE" | "SAFETY_OBSERVATION", form: FormData) {
  const { s, sc } = await load(id);
  const n = await prisma.clientRequest.count();
  const prefix = kind === "SAFETY_OBSERVATION" ? "OBS" : "REQ";
  const number = `${prefix}-${s.user.orgId.slice(0, 3).toUpperCase()}-${String(100 + n)}`;
  const description = String(form.get("description") ?? "");
  await prisma.clientRequest.create({ data: { number, kind, orgId: s.user.orgId, siteId: sc.siteId, scaffoldId: id, description, status: "OPEN", createdById: s.user.id } });
  if (kind === "SAFETY_OBSERVATION") {
    await prisma.alert.create({ data: { severity: "WARNING", kind: "OBSERVATION", title: `Safety observation on ${sc.tagNo}`, titleAr: `ملاحظة سلامة على ${sc.tagNo}`, body: description, siteId: sc.siteId, scaffoldId: id, audience: ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "INSPECTOR", "CLIENT_ADMIN", "CLIENT_REP", "CLIENT_INSPECTOR"] } });
  }
  await prisma.outboxMessage.create({ data: { channel: kind === "SAFETY_OBSERVATION" ? "SMS" : "EMAIL", to: "Ahmed Al-Harbi (RGS supervisor)", subject: `${number}: ${kind.replaceAll("_", " ").toLowerCase()} on ${sc.tagNo}`, body: description } });
  await audit(s, `CLIENT_${kind}`, "Scaffold", id, { number });
  revalidatePath(`/scaffolds/${id}`);
}
