// Small, dependency-free security primitives (Node crypto). Pure functions so they can be unit-tested.
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const DEV_SECRET = "rgs-demo-dev-secret-change-me-in-production-0000";
let warned = false;
export function sessionSecret(): string {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production" && process.env.RGS_ALLOW_DEV_SECRET !== "1") throw new Error("SESSION_SECRET (32+ chars) must be set in production");
  if (!warned) { warned = true; console.warn("[security] SESSION_SECRET not set — using the demo development secret"); }
  return DEV_SECRET;
}

const b64url = (b: Buffer) => b.toString("base64url");

/** Cookie value `<value>.<hmac>`; the cookie name is part of the MAC so a value can't be moved between cookies. */
export function signValue(name: string, value: string, secret = sessionSecret()): string {
  const mac = b64url(createHmac("sha256", secret).update(`${name}=${value}`).digest()).slice(0, 32);
  return `${value}.${mac}`;
}
export function unsignValue(name: string, signed: string | undefined, secret = sessionSecret()): string | null {
  if (!signed) return null;
  const i = signed.lastIndexOf(".");
  if (i <= 0) return null;
  const value = signed.slice(0, i);
  const want = Buffer.from(signValue(name, value, secret).slice(i + 1));
  const got = Buffer.from(signed.slice(i + 1));
  return want.length === got.length && timingSafeEqual(want, got) ? value : null;
}

/** PIN storage: `scrypt$<salt>$<hash>` (N=16384, r=8, p=1, 32-byte key). */
export function hashPin(pin: string, salt = randomBytes(16)): string {
  return `scrypt$${b64url(salt)}$${b64url(scryptSync(pin, salt, 32))}`;
}
export function verifyPin(pin: string, stored: string): boolean {
  const [alg, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const want = Buffer.from(hash, "base64url");
  const got = scryptSync(pin, Buffer.from(salt, "base64url"), want.length);
  return timingSafeEqual(want, got);
}

export const MAX_PIN_FAILS = 5;
export const LOCK_MINUTES = 15;
/** Next lockout state after a failed attempt. */
export function afterFailure(fails: number, now = new Date()): { loginFails: number; lockedUntil: Date | null } {
  const n = fails + 1;
  return n >= MAX_PIN_FAILS ? { loginFails: 0, lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60_000) } : { loginFails: n, lockedUntil: null };
}

/** Audit hash chain: each entry commits to the previous entry's hash and its own content. */
export type AuditFields = { at: Date; userName: string; userId?: string | null; badgeId?: string | null; deviceId?: string | null; tier: string; action: string; entity: string; entityId: string; detail?: unknown; ai?: boolean };
function canon(v: unknown): string {
  if (v === null || v === undefined) return "null";
  if (v instanceof Date) return JSON.stringify(v.toISOString());
  if (Array.isArray(v)) return `[${v.map(canon).join(",")}]`;
  if (typeof v === "object") return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v);
}
export function auditHash(prev: string | null, e: AuditFields): string {
  const body = canon({ at: e.at, userName: e.userName, userId: e.userId ?? null, badgeId: e.badgeId ?? null, deviceId: e.deviceId ?? null, tier: e.tier, action: e.action, entity: e.entity, entityId: e.entityId, detail: e.detail ?? null, ai: !!e.ai });
  return createHash("sha256").update(`${prev ?? "GENESIS"}|${body}`).digest("hex");
}
/** Returns the index of the first broken link, or -1 when the whole chain verifies. */
export function verifyChain(rows: (AuditFields & { prevHash: string | null; hash: string | null })[]): number {
  let prev: string | null = null;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.prevHash !== prev || r.hash !== auditHash(prev, r)) return i;
    prev = r.hash;
  }
  return -1;
}
