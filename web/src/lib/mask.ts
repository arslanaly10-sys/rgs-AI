import type { Session } from "./session";
import { none } from "@/lib/i18n";

/** Personal identifiers are visible only to RGS HR/admin/manager inside the restricted tier. */
export function canSeePII(s: Session) {
  return s.tier === "RESTRICTED" && ["HR", "ADMIN", "RGS_MANAGER", "SUPERVISOR"].includes(s.user.role);
}
/** Clinical medical detail: HR only, restricted tier. */
export function canSeeMedicalDetail(s: Session) {
  return s.tier === "RESTRICTED" && ["HR", "ADMIN"].includes(s.user.role);
}
export function maskId(v: string, s: Session) {
  if (!v || v === "\u2014") return none(s.lang);
  if (canSeePII(s)) return v;
  return v.length <= 4 ? "••••" : "•".repeat(v.length - 4) + v.slice(-4);
}
