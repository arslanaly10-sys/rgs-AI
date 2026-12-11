"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { appendAudit, audit } from "@/lib/audit";
import { getLang, getSession, homeFor, setSessionCookies } from "@/lib/session";
import { afterFailure, hashPin, signValue, unsignValue, verifyPin } from "@/lib/security";
import { checkTotp, hashRecovery, needsTwoStep, newRecoveryCodes, newTotpSecret, PENDING_MINUTES, seal, unseal, spendRecovery } from "@/lib/twostep";
import type { ActionResult } from "@/components/ActionForm";

// A slow, fixed-cost check for unknown emails, so response time does not reveal which emails exist.
const DUMMY = hashPin("not-a-real-password");
const PENDING = "rgs_pending";
const pendingOpts = { httpOnly: true, sameSite: "lax" as const, path: "/", secure: process.env.NODE_ENV === "production", maxAge: PENDING_MINUTES * 60 };

const say = async (en: string, ar: string) => ((await getLang()) === "ar" ? ar : en);
const deviceFor = (orgType: string) => (orgType === "RGS" ? "LAP-OFF-14" : "WEB-BROWSER");
const until = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/** The person half way through signing in (password accepted, two-step still to do), if any. */
export async function pendingUser() {
  const raw = unsignValue(PENDING, (await cookies()).get(PENDING)?.value);
  if (!raw) return null;
  const [id, exp] = raw.split("|");
  if (!id || Number(exp) < Date.now()) return null;
  return prisma.user.findUnique({ where: { id }, include: { org: true } });
}

async function finish(userId: string, how: Record<string, unknown>) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { org: true } });
  (await cookies()).delete(PENDING);
  await setSessionCookies(user.id, "COMMERCIAL", deviceFor(user.org.type));
  await audit(await getSession(), "SIGN_IN_PASSWORD", "User", user.id, how);
  return homeFor(user.role);
}

const failed = (u: { id: string; name: string; badgeId: string }, action: string) =>
  appendAudit({ userId: u.id, userName: u.name, badgeId: u.badgeId, deviceId: "WEB-BROWSER", tier: "COMMERCIAL", action, entity: "User", entityId: u.id });

/** Step 1: email and password. Wrong details lock the account for 15 minutes after five tries. */
export async function passwordSignIn(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  const user = email ? await prisma.user.findUnique({ where: { email }, include: { org: true } }) : null;
  const wrong = await say("Email or password not recognised.", "البريد أو كلمة المرور غير صحيحة.");
  if (!user || !user.active || !user.passwordHash) { verifyPin(password, DUMMY); return { error: wrong }; }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await failed(user, "SIGN_IN_LOCKED");
    return { error: await say(`This account is locked after repeated failed tries until ${until(user.lockedUntil)}.`, `الحساب مقفل بعد محاولات فاشلة متكررة حتى ${until(user.lockedUntil)}.`) };
  }
  if (!verifyPin(password, user.passwordHash)) {
    await prisma.user.update({ where: { id: user.id }, data: afterFailure(user.loginFails) });
    await failed(user, "SIGN_IN_FAILED");
    return { error: wrong };
  }
  if (user.loginFails) await prisma.user.update({ where: { id: user.id }, data: { loginFails: 0, lockedUntil: null } });
  if (!needsTwoStep(user, user.org)) redirect(await finish(user.id, { twoStep: "none" }));
  // two-step: remember who passed step 1 for five minutes; start an enrolment if they have no app yet
  if (!user.totpOn) await prisma.user.update({ where: { id: user.id }, data: { totpPending: seal(newTotpSecret()) } });
  (await cookies()).set(PENDING, signValue(PENDING, `${user.id}|${Date.now() + PENDING_MINUTES * 60_000}`), pendingOpts);
  redirect("/login/two-step");
}

/** Step 2: the six-digit code from the authenticator app, or a one-time recovery code. */
export async function twoStepVerify(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await pendingUser();
  if (!user || !user.totpOn) redirect("/login");
  if (user.lockedUntil && user.lockedUntil > new Date()) return { error: await say(`Too many wrong codes. Locked until ${until(user.lockedUntil)}.`, `رموز خاطئة كثيرة. مقفل حتى ${until(user.lockedUntil)}.`) };
  const code = String(fd.get("code") ?? "").trim();
  const recovery = String(fd.get("recovery") ?? "").trim();
  if (recovery) {
    const left = spendRecovery(user.recoveryHashes, recovery);
    if (left) {
      await prisma.user.update({ where: { id: user.id }, data: { recoveryHashes: left, loginFails: 0, lockedUntil: null } });
      redirect(await finish(user.id, { twoStep: "recovery", recoveryLeft: left.length }));
    }
  } else {
    const secret = unseal(user.totpSecret);
    const step = secret ? checkTotp(secret, code, new Date(), user.totpLastStep) : null;
    if (step) {
      await prisma.user.update({ where: { id: user.id }, data: { totpLastStep: step, loginFails: 0, lockedUntil: null } });
      redirect(await finish(user.id, { twoStep: "app" }));
    }
  }
  await prisma.user.update({ where: { id: user.id }, data: afterFailure(user.loginFails) });
  await failed(user, "TWO_STEP_FAILED");
  return { error: await say("That code did not work. Codes change every 30 seconds and each works once.", "الرمز غير صحيح. تتغير الرموز كل 30 ثانية ويصلح كل رمز مرة واحدة.") };
}

export type EnrolResult = { error?: string; codes?: string[]; next?: boolean } | null;

const issuedAt = async () => { const raw = unsignValue(PENDING, (await cookies()).get(PENDING)?.value); return raw ? Number(raw.split("|")[1]) - PENDING_MINUTES * 60_000 : 0; };

/**
 * First sign-in where two-step is required: confirm the app with a code and get recovery codes once. Cookies
 * are left alone here so the page does not redraw before the codes are read; Continue finishes the sign-in.
 */
export async function twoStepEnrol(_: EnrolResult, fd: FormData): Promise<EnrolResult> {
  const user = await pendingUser();
  if (!user || user.totpOn) redirect("/login");
  const secret = unseal(user.totpPending);
  const step = secret ? checkTotp(secret, String(fd.get("code") ?? ""), new Date()) : null;
  if (!step) {
    await prisma.user.update({ where: { id: user.id }, data: afterFailure(user.loginFails) });
    return { error: await say("That code did not match. Check the app shows RGS Portal and try the newest code.", "الرمز غير مطابق. تأكد أن التطبيق يعرض بوابة RGS وجرّب أحدث رمز.") };
  }
  const codes = newRecoveryCodes();
  // the marker ties the finished set-up to this sign-in attempt, so Continue cannot be used by anyone else
  await prisma.user.update({ where: { id: user.id }, data: { totpSecret: user.totpPending, totpPending: seal(`enrolled:${await issuedAt()}`), totpOn: new Date(), totpLastStep: step, recoveryHashes: codes.map(hashRecovery), loginFails: 0, lockedUntil: null } });
  return { codes, next: true };
}

export async function finishEnrol() {
  const user = await pendingUser();
  if (!user || unseal(user.totpPending) !== `enrolled:${await issuedAt()}`) redirect("/login");
  await prisma.user.update({ where: { id: user.id }, data: { totpPending: null } });
  redirect(await finish(user.id, { twoStep: "enrolled" }));
}

export async function cancelSignIn() {
  (await cookies()).delete(PENDING);
  redirect("/login");
}

/**
 * Demo only: the codes the sample accounts' authenticator apps would show right now, so visitors can try
 * two-step without a phone. A real deployment has no such list; each person's code is on their own phone.
 */
export async function demoCodes() {
  const { totpAt, stepAt, STEP_SECONDS } = await import("@/lib/twostep");
  const users = await prisma.user.findMany({ where: { totpOn: { not: null }, email: { endsWith: "@demo.local" } }, orderBy: [{ orgId: "desc" }, { role: "asc" }], select: { email: true, name: true, nameAr: true, totpSecret: true } });
  const now = new Date(), step = stepAt(now);
  return {
    secondsLeft: STEP_SECONDS - (Math.floor(now.getTime() / 1000) % STEP_SECONDS),
    codes: users.flatMap((u) => { const s = unseal(u.totpSecret); return s ? [{ email: u.email, name: u.name, nameAr: u.nameAr, code: totpAt(s, step) }] : []; }),
  };
}

/** Where the identity provider sends people back to; the same address goes into the provider's app settings. */
export async function callbackUrl() {
  const { headers } = await import("next/headers");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}/api/sso/callback`;
}

/** Company sign-in: the email's domain picks the organization, which must have connected its provider. */
export async function ssoStart(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const { authorizeUrl, discover, emailDomain, newAttempt } = await import("@/lib/sso");
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const domain = emailDomain(email);
  if (!domain) return { error: await say("Type your work email.", "أدخل بريد العمل.") };
  const org = await prisma.organization.findFirst({ where: { ssoDomain: domain } });
  if (!org) return { error: await say(`No organization signs in with ${domain} addresses here. Use your password.`, `لا توجد جهة تسجّل الدخول بعناوين ${domain} هنا. استخدم كلمة المرور.`) };
  const secret = unseal(org.ssoSecret);
  if (!org.ssoOn || !org.ssoIssuer || !org.ssoClientId || !secret) return { error: await say(`${org.name} has not connected its company sign-in yet. Use your password, or ask your administrator to connect it under Sign-in and security.`, `${org.nameAr} لم تربط تسجيل الدخول الموحد بعد. استخدم كلمة المرور، أو اطلب من المسؤول ربطه من صفحة الدخول والأمان.`) };
  let url: string;
  try {
    const d = await discover(org.ssoIssuer);
    const a = newAttempt();
    (await cookies()).set("rgs_sso", seal(JSON.stringify({ orgId: org.id, state: a.state, nonce: a.nonce, verifier: a.verifier, exp: Date.now() + 10 * 60_000 })), { ...pendingOpts, maxAge: 600 });
    url = authorizeUrl(d, { clientId: org.ssoClientId, redirectUri: await callbackUrl(), state: a.state, nonce: a.nonce, challenge: a.challenge, loginHint: email });
  } catch (e) {
    return { error: await say(`Could not reach ${org.name}'s sign-in service: ${(e as Error).message}`, `تعذر الوصول إلى خدمة الدخول لدى ${org.nameAr}: ${(e as Error).message}`) };
  }
  redirect(url);
}
