"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getSession, homeFor, setSessionCookies } from "@/lib/session";
import { appendAudit } from "@/lib/audit";
import { verifyPin, afterFailure } from "@/lib/security";

const opts = { httpOnly: true, sameSite: "lax" as const, path: "/" };

export async function webLogin(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { org: true } });
  if (!user || !user.active) return;
  const c = await cookies();
  await setSessionCookies(user.id, "COMMERCIAL", user.org.type === "RGS" ? "LAP-OFF-14" : "WEB-BROWSER");
  await audit(await getSession(), "SIGN_IN_WEB", "User", user.id);
  redirect(homeFor(user.role));
}

export type KioskResult = { ok: false; error: string } | { ok: true };

export async function kioskLogin(_: KioskResult | null, form: FormData): Promise<KioskResult> {
  const badge = String(form.get("badge") ?? "").trim().toUpperCase();
  const pin = String(form.get("pin") ?? "");
  const deviceId = String(form.get("device") ?? "");
  const device = await prisma.device.findUnique({ where: { id: deviceId } });
  if (!device || !device.registered || !device.mdm) {
    await appendAudit({ userName: "System", badgeId: badge || null, deviceId, tier: "RESTRICTED", action: "DEVICE_BLOCKED", entity: "Device", entityId: deviceId, detail: { reason: "Not in device registry" } });
    return { ok: false, error: "This device is not registered. Access refused at network and application layers." };
  }
  // rate limit per terminal: 10 failed sign-ins in 10 minutes blocks the terminal for the rest of that window
  const recentFails = await prisma.auditLog.count({ where: { deviceId, action: "SIGN_IN_FAILED", at: { gte: new Date(Date.now() - 10 * 60_000) } } });
  if (recentFails >= 10) return { ok: false, error: "Too many failed sign-ins on this terminal. Try again in 10 minutes or call the site supervisor." };
  const user = await prisma.user.findUnique({ where: { badgeId: badge } });
  if (user?.lockedUntil && user.lockedUntil > new Date()) {
    await appendAudit({ userId: user.id, userName: user.name, badgeId: badge, deviceId, tier: "RESTRICTED", action: "SIGN_IN_LOCKED", entity: "User", entityId: user.id });
    return { ok: false, error: `Badge locked after repeated wrong PINs until ${user.lockedUntil.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.` };
  }
  if (!user || !user.active || !verifyPin(pin, user.pin)) {
    if (user) await prisma.user.update({ where: { id: user.id }, data: afterFailure(user.loginFails) });
    await appendAudit({ userName: "Unknown", badgeId: badge, deviceId, tier: "RESTRICTED", action: "SIGN_IN_FAILED", entity: "Device", entityId: deviceId });
    return { ok: false, error: "Badge or PIN not recognised." };
  }
  if (user.loginFails) await prisma.user.update({ where: { id: user.id }, data: { loginFails: 0, lockedUntil: null } });
  if (user.role === "CLIENT_REP" || user.role === "CLIENT_ADMIN") {
    return { ok: false, error: "Client representatives use the web portal. Site terminals are for RGS staff and registered client inspectors." };
  }
  if (user.role === "CLIENT_INSPECTOR" && (!device.siteId || !user.siteIds.includes(device.siteId))) {
    return { ok: false, error: "Badge is not registered for this site." };
  }
  await setSessionCookies(user.id, "RESTRICTED", device.id);
  await prisma.device.update({ where: { id: device.id }, data: { lastSeen: new Date() } });
  await audit(await getSession(), "SIGN_IN_BADGE", "Device", device.id);
  redirect(device.kind === "TERMINAL" ? "/kiosk/home" : homeFor(user.role));
}

/** Presenter shortcut: switch user while keeping the tier rules. */
export async function switchUser(userId: string, tier: "COMMERCIAL" | "RESTRICTED") {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return;
  const restrictedAllowed = !["CLIENT_REP", "CLIENT_ADMIN"].includes(user.role);
  const t = tier === "RESTRICTED" && restrictedAllowed ? "RESTRICTED" : "COMMERCIAL";
  const dev = t === "RESTRICTED" ? (user.role === "CLIENT_INSPECTOR" ? "TERM-ABQ-01" : user.role === "INSPECTOR" ? "TAB-ABQ-01" : "TERM-ABQ-01") : user.orgId === "rgs" ? "LAP-OFF-14" : "WEB-BROWSER";
  await setSessionCookies(user.id, t, dev);
  await audit(await getSession(), "ROLE_SWITCH_DEMO", "User", user.id, { tier: t });
  redirect(homeFor(user.role));
}

export async function logout() {
  const s = await getSession();
  if (s) await audit(s, "SIGN_OUT", "User", s.user.id);
  const c = await cookies();
  c.delete("rgs_user");
  c.delete("rgs_tier");
  c.delete("rgs_device");
  redirect("/login");
}

export async function setLang(lang: "en" | "ar") {
  (await cookies()).set("rgs_lang", lang, { ...opts, httpOnly: false });
}

export async function setDemoGuide(step: number) {
  (await cookies()).set("rgs_guide", String(step), { ...opts, httpOnly: false });
}

export async function goToStep(i: number) {
  const { GUIDE } = await import("@/lib/guide");
  const c = await cookies();
  if (i < 0 || i >= GUIDE.length) {
    c.set("rgs_guide", "-1", { ...opts, httpOnly: false });
    return;
  }
  const st = GUIDE[i];
  c.set("rgs_guide", String(i), { ...opts, httpOnly: false });
  await setSessionCookies(st.user, st.tier as "COMMERCIAL" | "RESTRICTED", st.device);
  redirect(st.href);
}

/** Project switcher. */
export async function setSite(form: FormData) {
  const s = await getSession();
  if (!s) return;
  const site = String(form.get("site") ?? "");
  const { visibleSiteIds } = await import("@/lib/session");
  const c = await cookies();
  if (site && (await visibleSiteIds(s)).includes(site)) c.set("rgs_site", site, { ...opts, httpOnly: false });
  else c.delete("rgs_site");
}
