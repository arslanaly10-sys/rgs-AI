import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Organization, Role, Tier, User } from "@prisma/client";
import { prisma } from "./db";
import { signValue, unsignValue } from "./security";
import { keepDemoCurrent } from "./demo-clock";

// Session = three HMAC-signed, httpOnly cookies (user, tier, device). A tampered or unsigned value is
// rejected. Production adds server-side session records, PKI/FIDO2 and idle timeout (see proposal §Security).
export const SESSION_COOKIES = ["rgs_user", "rgs_tier", "rgs_device"] as const;
const COOKIE_OPTS = { httpOnly: true, sameSite: "lax" as const, path: "/", secure: process.env.NODE_ENV === "production", maxAge: 12 * 3600 };

/** Set the signed session cookies (call from server actions / route handlers only). */
export async function setSessionCookies(userId: string, tier: Tier, deviceId: string) {
  const c = await cookies();
  c.set("rgs_user", signValue("rgs_user", userId), COOKIE_OPTS);
  c.set("rgs_tier", signValue("rgs_tier", tier), COOKIE_OPTS);
  c.set("rgs_device", signValue("rgs_device", deviceId), COOKIE_OPTS);
}

export type Session = {
  user: User & { org: Organization };
  tier: Tier;
  deviceId: string | null;
  lang: "en" | "ar";
  offline: boolean;
};

export const RGS_ROLES: Role[] = ["ADMIN", "RGS_MANAGER", "INSPECTOR", "SUPERVISOR", "HR", "STOREKEEPER"];
export const CLIENT_ROLES: Role[] = ["CLIENT_ADMIN", "CLIENT_REP", "CLIENT_INSPECTOR"];
export const isClient = (s: Session) => CLIENT_ROLES.includes(s.user.role);

export async function getLang(): Promise<"en" | "ar"> {
  const c = await cookies();
  return c.get("rgs_lang")?.value === "ar" ? "ar" : "en";
}

export async function getSession(): Promise<Session | null> {
  const c = await cookies();
  const id = unsignValue("rgs_user", c.get("rgs_user")?.value);
  if (!id) return null;
  const user = await prisma.user.findUnique({ where: { id }, include: { org: true } });
  if (!user || !user.active) return null;
  const tier = (unsignValue("rgs_tier", c.get("rgs_tier")?.value) === "RESTRICTED" ? "RESTRICTED" : "COMMERCIAL") as Tier;
  return {
    user,
    tier,
    deviceId: unsignValue("rgs_device", c.get("rgs_device")?.value),
    lang: c.get("rgs_lang")?.value === "ar" ? "ar" : "en",
    offline: c.get("rgs_offline")?.value === "1",
  };
}

export async function requireSession(): Promise<Session> {
  const s = await getSession();
  if (!s) redirect("/login");
  // roll the demo's "today" forward once a day; never let it block a signed-in page
  await keepDemoCurrent(prisma).catch((e) => console.error("keepDemoCurrent", e));
  return s;
}

/** Site ids the session may see. RGS staff see all; client users their organization's contracts, plus sites
 *  where their organization is the asset owner (owner view: progress, HSE and quality only, never commercials). */
export async function visibleSiteIds(s: Session): Promise<string[]> {
  const sites = await prisma.site.findMany({
    where: isClient(s) ? { OR: [{ contract: { clientId: s.user.orgId } }, { ownerId: s.user.orgId }] } : {},
    select: { id: true },
  });
  return sites.map((x) => x.id);
}

/** Sites the user may see commercially (contract party), i.e. excluding owner-only sites. */
export async function commercialSiteIds(s: Session): Promise<string[]> {
  if (!isClient(s)) return (await prisma.site.findMany({ select: { id: true } })).map((x) => x.id);
  if (s.user.clientRole === "owner_viewer") return [];
  return (await prisma.site.findMany({ where: { contract: { clientId: s.user.orgId } }, select: { id: true } })).map((x) => x.id);
}

/** Visible sites narrowed by the project switcher (cookie rgs_site). */
export async function scopedSiteIds(s: Session): Promise<string[]> {
  const all = await visibleSiteIds(s);
  const pick = (await cookies()).get("rgs_site")?.value;
  return pick && all.includes(pick) ? [pick] : all;
}
export async function selectedSite(): Promise<string> {
  return (await cookies()).get("rgs_site")?.value ?? "";
}

export function homeFor(role: Role) {
  if (role === "CLIENT_INSPECTOR") return "/scaffolds";
  return CLIENT_ROLES.includes(role) ? "/client" : "/";
}
