// Company sign-in (OpenID Connect, authorization code flow with PKCE). Each client organization connects its
// own identity provider, for example Microsoft Entra ID or Google Workspace, from Sign-in and security.
import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";

export type Discovery = { issuer: string; authorization_endpoint: string; token_endpoint: string; jwks_uri: string };

/** Only https addresses on public names; plain http is allowed for a provider on this machine while developing. */
export function issuerProblem(raw: string, dev = process.env.NODE_ENV !== "production"): { en: string; ar: string } | null {
  let u: URL;
  try { u = new URL(raw); } catch { return { en: "The issuer must be a full web address.", ar: "يجب أن يكون عنوان المُصدر عنواناً كاملاً." }; }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  if (u.protocol === "http:" && local && dev) return null;
  if (u.protocol !== "https:") return { en: "The issuer must start with https://.", ar: "يجب أن يبدأ عنوان المُصدر بـ https://." };
  if (local || /^\d+\.\d+\.\d+\.\d+$/.test(u.hostname) || u.hostname.startsWith("[") || !u.hostname.includes(".")) return { en: "The issuer must be a public web address, not a machine or IP address.", ar: "يجب أن يكون المُصدر عنواناً عاماً، لا جهازاً أو عنوان IP." };
  return null;
}

export const trimIssuer = (s: string) => s.trim().replace(/\/+$/, "").replace(/\/\.well-known\/openid-configuration$/, "");

/** Read the provider's published settings and check they belong to the issuer we were given. */
export async function discover(issuer: string, fetcher: typeof fetch = fetch): Promise<Discovery> {
  const res = await fetcher(`${trimIssuer(issuer)}/.well-known/openid-configuration`, { cache: "no-store", signal: AbortSignal.timeout(8000), redirect: "error" });
  if (!res.ok) throw new Error(`The provider answered ${res.status}.`);
  const d = (await res.json()) as Partial<Discovery>;
  if (!d.authorization_endpoint || !d.token_endpoint || !d.jwks_uri || !d.issuer) throw new Error("The provider's settings are missing the sign-in, token or key addresses.");
  if (trimIssuer(d.issuer) !== trimIssuer(issuer)) throw new Error(`The provider says its issuer is ${d.issuer}, not the address entered.`);
  return d as Discovery;
}

const b64 = (b: Buffer) => b.toString("base64url");
/** One sign-in attempt: state (ties the answer to this browser), nonce (ties the token to it) and PKCE. */
export function newAttempt() {
  const verifier = b64(randomBytes(32));
  return { state: b64(randomBytes(16)), nonce: b64(randomBytes(16)), verifier, challenge: b64(createHash("sha256").update(verifier).digest()) };
}

export function authorizeUrl(d: Discovery, o: { clientId: string; redirectUri: string; state: string; nonce: string; challenge: string; loginHint?: string }) {
  const u = new URL(d.authorization_endpoint);
  const q = { response_type: "code", client_id: o.clientId, redirect_uri: o.redirectUri, scope: "openid email profile", state: o.state, nonce: o.nonce, code_challenge: o.challenge, code_challenge_method: "S256", ...(o.loginHint ? { login_hint: o.loginHint } : {}) };
  for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
  return u.toString();
}

/** Swap the one-time code for tokens and check the ID token: signature, issuer, audience, nonce and age. */
export async function finishSignIn(d: Discovery, o: { clientId: string; clientSecret: string; redirectUri: string; code: string; verifier: string; nonce: string }, fetcher: typeof fetch = fetch): Promise<JWTPayload> {
  const res = await fetcher(d.token_endpoint, {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(8000), redirect: "error",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ grant_type: "authorization_code", code: o.code, redirect_uri: o.redirectUri, client_id: o.clientId, client_secret: o.clientSecret, code_verifier: o.verifier }),
  });
  const body = (await res.json().catch(() => ({}))) as { id_token?: string; error?: string; error_description?: string };
  if (!res.ok || !body.id_token) throw new Error(body.error_description || body.error || `The provider answered ${res.status}.`);
  const { payload } = await jwtVerify(body.id_token, createRemoteJWKSet(new URL(d.jwks_uri)), { issuer: d.issuer, audience: o.clientId, maxTokenAge: "10m", clockTolerance: 60 });
  if (payload.nonce !== o.nonce) throw new Error("The sign-in answer does not belong to this attempt.");
  return payload;
}

/** The person's email from the token: email, or the sign-in name Microsoft sends instead. */
export function tokenEmail(p: JWTPayload): string | null {
  const v = [p.email, p.preferred_username, p.upn].find((x) => typeof x === "string" && x.includes("@")) as string | undefined;
  return v ? v.trim().toLowerCase() : null;
}
export const emailDomain = (email: string) => email.trim().toLowerCase().split("@")[1] ?? "";
