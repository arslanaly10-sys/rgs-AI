// Web sign-in building blocks: authenticator-app codes (RFC 6238 TOTP), one-time recovery codes,
// password rules and encryption for secrets kept in the database. Pure Node crypto, unit-tested.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { sessionSecret } from "./security";

export const STEP_SECONDS = 30;
export const DIGITS = 6;
export const ISSUER = "RGS Portal";
export const PASSWORD_MIN = 12;
export const PENDING_MINUTES = 5;
/** The demo password every sample account starts with; shown on the sign-in page. */
export const DEMO_PASSWORD = "rgs-demo-2026";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32(buf: Buffer): string {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}
export function unbase32(s: string): Buffer {
  const clean = s.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    value = (value << 5) | ALPHABET.indexOf(ch); bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export const newTotpSecret = () => base32(randomBytes(20));
export const stepAt = (now: Date) => Math.floor(now.getTime() / 1000 / STEP_SECONDS);

/** The code an authenticator app shows for a time step (HMAC-SHA1, dynamic truncation). */
export function totpAt(secret: string, step: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", unbase32(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 10 ** DIGITS).padStart(DIGITS, "0");
}

/**
 * Check a code against the current step and one either side (phone clocks drift). Returns the step that
 * matched, or null. A step at or before lastStep is refused, so a code cannot be used twice.
 */
export function checkTotp(secret: string, code: string, now: Date, lastStep = 0): number | null {
  const c = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(c)) return null;
  const s = stepAt(now);
  for (const step of [s, s - 1, s + 1]) {
    if (step <= lastStep) continue;
    const want = Buffer.from(totpAt(secret, step)), got = Buffer.from(c);
    if (timingSafeEqual(want, got)) return step;
  }
  return null;
}

/** The link an authenticator app reads from the QR code. */
export function otpauthUri(secret: string, account: string): string {
  const label = encodeURIComponent(`${ISSUER}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(ISSUER)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
}

/** Ten one-time codes like `7KQ4-M2XD`; only their hashes are stored. */
export function newRecoveryCodes(n = 10): string[] {
  return Array.from({ length: n }, () => { const b = base32(randomBytes(5)); return `${b.slice(0, 4)}-${b.slice(4, 8)}`; });
}
export const hashRecovery = (code: string) => createHash("sha256").update(`rgs-recovery|${code.toUpperCase().replace(/[^A-Z2-7]/g, "")}`).digest("hex");
/** The stored hashes left after using a code, or null when the code is not one of them. */
export function spendRecovery(hashes: string[], code: string): string[] | null {
  const h = hashRecovery(code);
  return hashes.includes(h) ? hashes.filter((x) => x !== h) : null;
}

/** Password rule: long enough, not the email, not the demo password once someone changes it. */
export function passwordProblem(pw: string, email: string): { en: string; ar: string } | null {
  if (pw.length < PASSWORD_MIN) return { en: `Use at least ${PASSWORD_MIN} characters.`, ar: `استخدم ${PASSWORD_MIN} حرفاً على الأقل.` };
  if (pw.toLowerCase().includes(email.split("@")[0].toLowerCase())) return { en: "Do not use your email name in the password.", ar: "لا تستخدم اسم بريدك في كلمة المرور." };
  if (pw === DEMO_PASSWORD) return { en: "Choose a password of your own, not the demo one.", ar: "اختر كلمة مرور خاصة بك، لا كلمة العرض." };
  return null;
}

// Secrets at rest: AES-256-GCM with a key derived from the server secret. Format v1.<iv>.<tag>.<data>.
const key = (secret = sessionSecret()) => createHash("sha256").update(`rgs-at-rest|${secret}`).digest();
export function seal(plain: string, secret?: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(secret), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}
export function unseal(sealed: string | null | undefined, secret?: string): string | null {
  if (!sealed) return null;
  const [v, iv, tag, data] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || data === undefined) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", key(secret), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
  } catch { return null; }
}

/** Who must use two-step: everyone in an organization that requires it. */
export const needsTwoStep = (u: { totpOn: Date | null }, org: { requireTwoStep: boolean }) => org.requireTwoStep || !!u.totpOn;
