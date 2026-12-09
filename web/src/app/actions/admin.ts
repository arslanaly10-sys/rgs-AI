"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { TagColor } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { audit } from "@/lib/audit";
import { recomputeAlerts } from "@/lib/alerts";
import { applyInspection } from "@/lib/inspections";
import { seed } from "@/lib/seed";

const INVITABLE = ["viewer", "approver", "requester", "finance", "site_inspector"];
const rgsAdmin = async () => {
  const s = await requireSession();
  if (!["ADMIN", "RGS_MANAGER"].includes(s.user.role)) throw new Error("RGS admin only");
  return s;
};

// ---------- users ----------
export async function inviteUser(form: FormData) {
  const s = await requireSession();
  const client = isClient(s);
  if (!(["ADMIN"].includes(s.user.role) || s.user.role === "CLIENT_ADMIN")) throw new Error("Admins only");
  const name = String(form.get("name")).trim();
  const email = String(form.get("email")).trim().toLowerCase();
  const clientRole = client ? String(form.get("clientRole")) : null;
  if (client && !INVITABLE.includes(clientRole ?? "")) throw new Error("Pick a role");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || name.length < 2) throw new Error("Name and a valid email are required");
  if (await prisma.user.findUnique({ where: { email } })) throw new Error("That email already has an account");
  const orgSites = client ? (await prisma.site.findMany({ where: { contract: { clientId: s.user.orgId } }, select: { id: true } })).map((x) => x.id) : [];
  if (client && form.getAll("siteIds").some((x) => !orgSites.includes(String(x)))) throw new Error("Site outside your contracts");
  const role = client ? (clientRole === "site_inspector" ? "CLIENT_INSPECTOR" : "CLIENT_REP") : (String(form.get("role")) as "SUPERVISOR");
  const n = await prisma.user.count();
  const prefix = client ? s.user.badgeId.split("-")[0] : "RGS";
  const u = await prisma.user.create({ data: { id: `u-new-${Date.now()}`, name, nameAr: name, email, role, clientRole, orgId: s.user.orgId, badgeId: `${prefix}-${9100 + n}`, pin: "1234", invitedBy: s.user.name, siteIds: client ? form.getAll("siteIds").map(String) : [], title: client ? clientRole ?? "" : role } });
  await prisma.outboxMessage.create({ data: { channel: "EMAIL", to: email, subject: "You have been invited to the RGS client portal", body: `Sign in with your company SSO (simulated). Badge ${u.badgeId} issued.` } });
  await audit(s, "USER_INVITED", "User", u.id, { email, role, clientRole });
  revalidatePath("/admin"); revalidatePath("/people");
}

export async function setUserActive(id: string, active: boolean) {
  const s = await requireSession();
  const u = await prisma.user.findUniqueOrThrow({ where: { id } });
  if (!(s.user.role === "ADMIN" || (s.user.role === "CLIENT_ADMIN" && u.orgId === s.user.orgId))) throw new Error("Not permitted");
  await prisma.user.update({ where: { id }, data: { active } });
  await audit(s, active ? "USER_REACTIVATED" : "USER_DEACTIVATED", "User", id);
  revalidatePath("/admin"); revalidatePath("/people");
}

export async function setClientRole(id: string, form: FormData) {
  const s = await requireSession();
  const u = await prisma.user.findUniqueOrThrow({ where: { id } });
  if (!(s.user.role === "CLIENT_ADMIN" && u.orgId === s.user.orgId) && s.user.role !== "ADMIN") throw new Error("Not permitted");
  const clientRole = String(form.get("clientRole"));
  if (!INVITABLE.includes(clientRole)) throw new Error("Pick a role");
  await prisma.user.update({ where: { id }, data: { clientRole, role: clientRole === "site_inspector" ? "CLIENT_INSPECTOR" : u.role === "CLIENT_ADMIN" ? "CLIENT_ADMIN" : "CLIENT_REP" } });
  await audit(s, "CLIENT_ROLE_CHANGED", "User", id, { clientRole });
  revalidatePath("/admin"); revalidatePath("/people");
}

// ---------- devices ----------
export async function setDeviceRegistered(id: string, registered: boolean) {
  const s = await rgsAdmin();
  await prisma.device.update({ where: { id }, data: { registered, mdm: registered } });
  await audit(s, registered ? "DEVICE_REGISTERED" : "DEVICE_REVOKED", "Device", id);
  await recomputeAlerts(prisma);
  revalidatePath("/admin/devices");
}

// ---------- offline / sync ----------
export async function setSiteOnline(siteId: string, online: boolean) {
  const s = await requireSession();
  if (isClient(s)) throw new Error("RGS only");
  await prisma.site.update({ where: { id: siteId }, data: { online } });
  const anyOffline = await prisma.site.count({ where: { online: false } });
  (await cookies()).set("rgs_offline", anyOffline ? "1" : "0", { httpOnly: true, sameSite: "lax", path: "/" });
  await audit(s, online ? "SITE_LINK_RESTORED" : "SITE_LINK_DOWN_SIMULATED", "Site", siteId);
  revalidatePath("/", "layout");
}

export async function syncSite(siteId: string) {
  const s = await requireSession();
  if (isClient(s)) throw new Error("RGS only");
  const site = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
  if (!site.online) throw new Error("Restore the link before syncing");
  const items = await prisma.offlineItem.findMany({ where: { siteId, syncedAt: null, conflict: false }, orderBy: { createdAt: "asc" } });
  let applied = 0, conflicts = 0;
  for (const it of items) {
    const p = it.payload as { scaffoldId: string; form: string; checklist: object; result: TagColor; notes: string; signedAt: string; inspectorId: string; deviceId: string | null };
    const newer = await prisma.inspection.findFirst({ where: { scaffoldId: p.scaffoldId, signedAt: { gt: new Date(p.signedAt) } } });
    if (newer) { await prisma.offlineItem.update({ where: { id: it.id }, data: { conflict: true } }); conflicts++; continue; }
    await applyInspection(p.scaffoldId, p, p.inspectorId, true);
    await prisma.offlineItem.update({ where: { id: it.id }, data: { syncedAt: new Date() } });
    applied++;
  }
  await audit(s, "OFFLINE_QUEUE_SYNCED", "Site", siteId, { applied, conflicts });
  await recomputeAlerts(prisma);
  revalidatePath("/admin/sync");
}

export async function resolveOffline(id: string, keepOffline: boolean) {
  const s = await requireSession();
  if (!["INSPECTOR", "RGS_MANAGER", "ADMIN", "SUPERVISOR"].includes(s.user.role)) throw new Error("Not permitted");
  const it = await prisma.offlineItem.findUniqueOrThrow({ where: { id } });
  const p = it.payload as { scaffoldId: string; form: string; checklist: object; result: TagColor; notes: string; signedAt: string; inspectorId: string; deviceId: string | null };
  // keeping the offline record adds it to the history but never overrides a newer online tag decision
  if (keepOffline) await prisma.inspection.create({ data: { scaffoldId: p.scaffoldId, inspectorId: p.inspectorId, form: p.form, checklist: p.checklist, result: p.result, notes: `${p.notes} [synced late — superseded by newer inspection]`, signedAt: new Date(p.signedAt), deviceId: p.deviceId, offline: true } });
  await prisma.offlineItem.update({ where: { id }, data: { syncedAt: new Date() } });
  await audit(s, keepOffline ? "OFFLINE_CONFLICT_KEPT_AS_HISTORY" : "OFFLINE_CONFLICT_DISCARDED", "Scaffold", p.scaffoldId, { offlineItem: id });
  revalidatePath("/admin/sync");
}

// ---------- PDPL ----------
export async function closeDataRequest(id: string) {
  const s = await requireSession();
  if (!["HR", "ADMIN"].includes(s.user.role)) throw new Error("HR / DPO only");
  const r = await prisma.dataRequest.update({ where: { id }, data: { status: "CLOSED" } });
  await audit(s, "DSR_CLOSED", "DataRequest", r.number);
  revalidatePath("/compliance");
}

// ---------- reset ----------
export async function resetDemo() {
  const s = await rgsAdmin();
  await seed(prisma);
  (await cookies()).set("rgs_offline", "0", { httpOnly: true, sameSite: "lax", path: "/" });
  await audit(s, "DEMO_RESET", "System", "seed");
  redirect("/");
}

export async function setUserSites(id: string, form: FormData) {
  const s = await requireSession();
  const u = await prisma.user.findUniqueOrThrow({ where: { id } });
  if (!(s.user.role === "CLIENT_ADMIN" && u.orgId === s.user.orgId)) throw new Error("Your own people only");
  const orgSites = (await prisma.site.findMany({ where: { contract: { clientId: s.user.orgId } }, select: { id: true } })).map((x) => x.id);
  const siteIds = form.getAll("siteIds").map(String).filter((x) => orgSites.includes(x));
  await prisma.user.update({ where: { id }, data: { siteIds } });
  await audit(s, "USER_SITES_CHANGED", "User", id, { siteIds });
  revalidatePath("/people");
}

export async function confirmAccessReview() {
  const s = await requireSession();
  if (s.user.role !== "CLIENT_ADMIN") throw new Error("Client admin only");
  const n = await prisma.user.count({ where: { orgId: s.user.orgId, active: true } });
  await prisma.setting.upsert({ where: { key: `access-review:${s.user.orgId}` }, update: { value: `${new Date().toISOString()}|${s.user.name}|${n}` }, create: { key: `access-review:${s.user.orgId}`, value: `${new Date().toISOString()}|${s.user.name}|${n}` } });
  await audit(s, "ACCESS_REVIEW_CONFIRMED", "Organization", s.user.orgId, { activeUsers: n });
  revalidatePath("/people");
}
