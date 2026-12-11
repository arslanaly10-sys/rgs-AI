// The identity provider sends the person back here with a one-time code. Nothing is trusted until the ID token
// is verified and its email matches an active person in the organization that started the sign-in.
import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { appendAudit, audit } from "@/lib/audit";
import { getSession, homeFor, setSessionCookies } from "@/lib/session";
import { unseal } from "@/lib/twostep";
import { discover, emailDomain, finishSignIn, tokenEmail } from "@/lib/sso";
import { callbackUrl } from "@/app/actions/signin";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const jar = await cookies();
  const back = (why: string) => { jar.delete("rgs_sso"); return NextResponse.redirect(new URL(`/login?sso=${why}#signin`, req.url)); };
  const attempt = JSON.parse(unseal(jar.get("rgs_sso")?.value) ?? "null") as { orgId: string; state: string; nonce: string; verifier: string; exp: number } | null;
  const q = req.nextUrl.searchParams;
  if (!attempt || attempt.exp < Date.now()) return back("expired");
  if (q.get("state") !== attempt.state) return back("mismatch");
  if (q.get("error") || !q.get("code")) return back("cancelled");
  const org = await prisma.organization.findUnique({ where: { id: attempt.orgId } });
  const secret = unseal(org?.ssoSecret);
  if (!org?.ssoOn || !org.ssoIssuer || !org.ssoClientId || !secret) return back("off");
  let email: string | null = null, amr: unknown = null;
  try {
    const d = await discover(org.ssoIssuer);
    const claims = await finishSignIn(d, { clientId: org.ssoClientId, clientSecret: secret, redirectUri: await callbackUrl(), code: q.get("code")!, verifier: attempt.verifier, nonce: attempt.nonce });
    email = tokenEmail(claims); amr = claims.amr ?? null;
  } catch (e) {
    await appendAudit({ userName: "Unknown", tier: "COMMERCIAL", deviceId: "WEB-BROWSER", action: "SIGN_IN_SSO_FAILED", entity: "Organization", entityId: org.id, detail: { reason: (e as Error).message } });
    return back("failed");
  }
  const user = email && emailDomain(email) === org.ssoDomain ? await prisma.user.findFirst({ where: { email, orgId: org.id, active: true } }) : null;
  if (!user) {
    await appendAudit({ userName: email ?? "Unknown", tier: "COMMERCIAL", deviceId: "WEB-BROWSER", action: "SIGN_IN_SSO_NO_USER", entity: "Organization", entityId: org.id });
    return back("nouser");
  }
  jar.delete("rgs_sso");
  await setSessionCookies(user.id, "COMMERCIAL", "WEB-BROWSER");
  await audit(await getSession(), "SIGN_IN_SSO", "User", user.id, { org: org.id, amr });
  return NextResponse.redirect(new URL(homeFor(user.role), req.url));
}
