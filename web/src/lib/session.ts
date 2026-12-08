import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Organization, Role, Tier, User } from "@prisma/client";
import { prisma } from "./db";

// DEMO ONLY: the session is an unsigned cookie holding a user id. The real build uses
// badge + PIN / PKI / FIDO2 authentication with server-side sessions (see proposal §Security).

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
  const id = c.get("rgs_user")?.value;
  if (!id) return null;
  const user = await prisma.user.findUnique({ where: { id }, include: { org: true } });
  if (!user || !user.active) return null;
  const tier = (c.get("rgs_tier")?.value === "RESTRICTED" ? "RESTRICTED" : "COMMERCIAL") as Tier;
  return {
    user,
    tier,
    deviceId: c.get("rgs_device")?.value ?? null,
    lang: c.get("rgs_lang")?.value === "ar" ? "ar" : "en",
    offline: c.get("rgs_offline")?.value === "1",
  };
}

export async function requireSession(): Promise<Session> {
  const s = await getSession();
  if (!s) redirect("/login");
  return s;
}

/** Site ids the session may see. RGS staff see all; client users only their organization's contracts. */
export async function visibleSiteIds(s: Session): Promise<string[]> {
  const sites = await prisma.site.findMany({
    where: isClient(s) ? { contract: { clientId: s.user.orgId } } : {},
    select: { id: true },
  });
  return sites.map((x) => x.id);
}

export function homeFor(role: Role) {
  return role === "CLIENT_INSPECTOR" ? "/scaffolds" : "/";
}
