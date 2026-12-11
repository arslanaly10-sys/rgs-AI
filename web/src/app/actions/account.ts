"use server";
// A person's own sign-in (two-step and password) and, for administrators, their organization's sign-in rules
// and company sign-in connection. Every change asks for proof first and is written to the audit trail.
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession, type Session } from "@/lib/session";
import { audit } from "@/lib/audit";
import { hashPin, verifyPin } from "@/lib/security";
import { checkTotp, hashRecovery, newRecoveryCodes, newTotpSecret, passwordProblem, seal, unseal } from "@/lib/twostep";
import { discover, issuerProblem, trimIssuer } from "@/lib/sso";
import type { ActionResult } from "@/components/ActionForm";
import type { EnrolResult } from "./signin";

class Refused extends Error { constructor(en: string, public ar: string) { super(en); } }
const say = (s: Session, e: unknown): ActionResult => (e instanceof Refused ? { error: s.lang === "ar" ? e.ar : e.message } : { error: s.lang === "ar" ? "تعذّر الحفظ. حاول مرة أخرى." : "Could not save. Try again." });
const ok = (s: Session, en: string, ar: string): ActionResult => ({ ok: s.lang === "ar" ? ar : en });

async function me() {
  const s = await requireSession();
  const u = await prisma.user.findUniqueOrThrow({ where: { id: s.user.id }, include: { org: true } });
  return { s, u };
}
/** A fresh app code, checked against replay; moves the last used step on. */
async function proveCode(u: { id: string; totpSecret: string | null; totpLastStep: number }, code: string) {
  const secret = unseal(u.totpSecret);
  const step = secret ? checkTotp(secret, code, new Date(), u.totpLastStep) : null;
  if (!step) throw new Refused("That code did not work. Use the newest code from your app; each works once.", "الرمز غير صحيح. استخدم أحدث رمز من التطبيق؛ يصلح كل رمز مرة واحدة.");
  await prisma.user.update({ where: { id: u.id }, data: { totpLastStep: step } });
}

/** Start setting up (or replacing) the authenticator app: a new secret waits until a code confirms it. */
export async function startEnrol() {
  const { s } = await me();
  await prisma.user.update({ where: { id: s.user.id }, data: { totpPending: seal(newTotpSecret()) } });
  revalidatePath("/account");
}

export async function cancelEnrol() {
  const { s } = await me();
  await prisma.user.update({ where: { id: s.user.id }, data: { totpPending: null } });
  revalidatePath("/account");
}

export async function confirmEnrol(_: EnrolResult, fd: FormData): Promise<EnrolResult> {
  const { s, u } = await me();
  const secret = unseal(u.totpPending);
  const step = secret ? checkTotp(secret, String(fd.get("code") ?? ""), new Date()) : null;
  if (!step) return { error: s.lang === "ar" ? "الرمز غير مطابق. جرّب أحدث رمز يظهر في التطبيق." : "That code did not match. Try the newest code the app shows." };
  const codes = newRecoveryCodes();
  const replaced = !!u.totpOn;
  await prisma.user.update({ where: { id: u.id }, data: { totpSecret: u.totpPending, totpPending: null, totpOn: new Date(), totpLastStep: step, recoveryHashes: codes.map(hashRecovery) } });
  await audit(s, replaced ? "TWO_STEP_REPLACED" : "TWO_STEP_ON", "User", u.id);
  revalidatePath("/account");
  return { codes };
}

/** New recovery codes; the old ones stop working. Needs a current app code. */
export async function freshRecoveryCodes(_: EnrolResult, fd: FormData): Promise<EnrolResult> {
  const { s, u } = await me();
  try {
    await proveCode(u, String(fd.get("code") ?? ""));
    const codes = newRecoveryCodes();
    await prisma.user.update({ where: { id: u.id }, data: { recoveryHashes: codes.map(hashRecovery) } });
    await audit(s, "RECOVERY_CODES_NEW", "User", u.id);
    revalidatePath("/account");
    return { codes };
  } catch (e) { return say(s, e) as EnrolResult; }
}

/** Turn two-step off, only where the organization does not require it. Needs a current app code. */
export async function twoStepOff(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const { s, u } = await me();
  try {
    if (u.org.requireTwoStep) throw new Refused(`${u.org.name} requires two-step sign-in, so it cannot be turned off.`, `${u.org.nameAr} تشترط التحقق بخطوتين، فلا يمكن إيقافه.`);
    await proveCode(u, String(fd.get("code") ?? ""));
    await prisma.user.update({ where: { id: u.id }, data: { totpSecret: null, totpOn: null, totpPending: null, recoveryHashes: [] } });
    await audit(s, "TWO_STEP_OFF", "User", u.id);
    revalidatePath("/account");
    return ok(s, "Two-step sign-in is off.", "أُوقف التحقق بخطوتين.");
  } catch (e) { return say(s, e); }
}

export async function changePassword(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const { s, u } = await me();
  try {
    const current = String(fd.get("current") ?? ""), next = String(fd.get("next") ?? ""), again = String(fd.get("again") ?? "");
    if (!u.passwordHash || !verifyPin(current, u.passwordHash)) throw new Refused("Your current password is not right.", "كلمة المرور الحالية غير صحيحة.");
    if (next !== again) throw new Refused("The two new passwords are different.", "كلمتا المرور الجديدتان مختلفتان.");
    const p = passwordProblem(next, u.email);
    if (p) throw new Refused(p.en, p.ar);
    await prisma.user.update({ where: { id: u.id }, data: { passwordHash: hashPin(next), passwordSetAt: new Date() } });
    await audit(s, "PASSWORD_CHANGED", "User", u.id);
    revalidatePath("/account");
    return ok(s, "Password changed.", "تم تغيير كلمة المرور.");
  } catch (e) { return say(s, e); }
}

/** RGS admins look after every organization; a client admin only their own. */
async function orgAdmin(orgId: string) {
  const s = await requireSession();
  const allowed = s.user.role === "ADMIN" || (s.user.role === "CLIENT_ADMIN" && s.user.orgId === orgId);
  if (!allowed) throw new Error("Not allowed");
  const org = await prisma.organization.findUnique({ where: { id: orgId } });
  if (!org) throw new Error("Not found");
  return { s, org };
}

export async function setRequireTwoStep(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const { s, org } = await orgAdmin(String(fd.get("orgId") ?? ""));
  const on = fd.get("require") === "on";
  await prisma.organization.update({ where: { id: org.id }, data: { requireTwoStep: on } });
  await audit(s, on ? "ORG_TWO_STEP_REQUIRED" : "ORG_TWO_STEP_OPTIONAL", "Organization", org.id);
  revalidatePath("/security");
  return on
    ? ok(s, `${org.name} now requires two-step. People without the app set it up at their next password sign-in.`, `${org.nameAr} تشترط الآن التحقق بخطوتين. من لم يُعدّ التطبيق يُعدّه عند دخوله التالي بكلمة المرور.`)
    : ok(s, `Two-step is now a personal choice at ${org.name}. Anyone who set it up keeps it.`, `أصبح التحقق بخطوتين اختيارياً في ${org.nameAr}. من أعدّه يبقى عليه.`);
}

/** Save the organization's identity provider. The secret is encrypted and never shown again. */
export async function saveSso(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const { s, org } = await orgAdmin(String(fd.get("orgId") ?? ""));
  try {
    const issuer = trimIssuer(String(fd.get("issuer") ?? ""));
    const clientId = String(fd.get("clientId") ?? "").trim().slice(0, 200);
    const secret = String(fd.get("secret") ?? "").trim();
    const on = fd.get("on") === "on";
    const domain = s.user.role === "ADMIN" ? String(fd.get("domain") ?? "").trim().toLowerCase() || null : org.ssoDomain;
    if (domain && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) throw new Refused("The email domain should look like company.com.", "يجب أن يكون نطاق البريد مثل company.com.");
    if (domain && (await prisma.organization.findFirst({ where: { ssoDomain: domain, id: { not: org.id } } }))) throw new Refused(`${domain} already belongs to another organization.`, `النطاق ${domain} مسجل لجهة أخرى.`);
    const p = issuer ? issuerProblem(issuer) : null;
    if (p) throw new Refused(p.en, p.ar);
    if (on && (!domain || !issuer || !clientId || (!secret && !org.ssoSecret))) throw new Refused("To switch it on, fill in the domain, issuer, client ID and secret.", "للتشغيل، أدخل النطاق والمُصدر ومعرّف التطبيق والسر.");
    let note: string | null = org.ssoCheckNote, checked: Date | null = org.ssoCheckedAt;
    if (issuer) {
      try { await discover(issuer); note = "OK"; } catch (e) { note = (e as Error).message; }
      checked = new Date();
      if (on && note !== "OK") throw new Refused(`Saved nothing: the provider could not be reached (${note}).`, `لم يُحفظ شيء: تعذر الوصول إلى مزود الهوية (${note}).`);
    }
    await prisma.organization.update({ where: { id: org.id }, data: { ssoDomain: domain, ssoIssuer: issuer || null, ssoClientId: clientId || null, ...(secret ? { ssoSecret: seal(secret) } : {}), ssoOn: on, ssoCheckedAt: checked, ssoCheckNote: note } });
    await audit(s, "SSO_SETTINGS_SAVED", "Organization", org.id, { issuer, clientId, on, secretChanged: !!secret });
    revalidatePath("/security");
    return ok(s, on ? `Company sign-in is on for ${domain} addresses.` : "Saved. Company sign-in is off.", on ? `دخول الشركة مفعّل لعناوين ${domain}.` : "حُفظ. دخول الشركة متوقف.");
  } catch (e) { return say(s, e); }
}
