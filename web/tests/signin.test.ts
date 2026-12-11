import { test } from "node:test";
import assert from "node:assert/strict";
import { base32, checkTotp, hashRecovery, newRecoveryCodes, otpauthUri, passwordProblem, seal, spendRecovery, totpAt, unbase32, unseal, DEMO_PASSWORD } from "../src/lib/twostep";
import { emailDomain, issuerProblem, tokenEmail, trimIssuer, newAttempt } from "../src/lib/sso";
import { createHash } from "node:crypto";

// RFC 6238 appendix B, SHA-1 secret "12345678901234567890"; six-digit codes are the last six of the published eight
const RFC = base32(Buffer.from("12345678901234567890"));
test("authenticator codes match the published RFC 6238 values", () => {
  assert.equal(RFC, "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  assert.equal(unbase32(RFC).toString(), "12345678901234567890");
  assert.equal(totpAt(RFC, Math.floor(59 / 30)), "287082");
  assert.equal(totpAt(RFC, Math.floor(1111111109 / 30)), "081804");
  assert.equal(totpAt(RFC, Math.floor(1234567890 / 30)), "005924");
  assert.equal(totpAt(RFC, Math.floor(2000000000 / 30)), "279037");
});

test("a code works within one step of drift, only once, and never after it is used", () => {
  const now = new Date(1234567890 * 1000), step = Math.floor(1234567890 / 30);
  assert.equal(checkTotp(RFC, "005924", now), step);
  assert.equal(checkTotp(RFC, "005 924", now), step, "spaces are ignored");
  assert.equal(checkTotp(RFC, totpAt(RFC, step - 1), now), step - 1, "previous step still accepted");
  assert.equal(checkTotp(RFC, totpAt(RFC, step - 2), now), null, "two steps old is refused");
  assert.equal(checkTotp(RFC, "005924", now, step), null, "replay of the same code is refused");
  assert.equal(checkTotp(RFC, "12345", now), null);
  assert.match(otpauthUri(RFC, "a@b.c"), /^otpauth:\/\/totp\/RGS%20Portal%3Aa%40b\.c\?secret=GEZD/);
});

test("recovery codes work once and only their hashes are kept", () => {
  const codes = newRecoveryCodes();
  assert.equal(codes.length, 10);
  assert.equal(new Set(codes).size, 10);
  const hashes = codes.map(hashRecovery);
  const left = spendRecovery(hashes, codes[3].toLowerCase());
  assert.equal(left?.length, 9);
  assert.equal(spendRecovery(left!, codes[3]), null);
  assert.equal(spendRecovery(hashes, "AAAA-BBBB"), null);
});

test("secrets at rest are encrypted, tamper-evident and tied to the server key", () => {
  const k = "x".repeat(40), sealed = seal("JBSWY3DPEHPK3PXP", k);
  assert.ok(!sealed.includes("JBSWY3DP"));
  assert.equal(unseal(sealed, k), "JBSWY3DPEHPK3PXP");
  assert.equal(unseal(sealed, "y".repeat(40)), null);
  const parts = sealed.split("."); parts[3] = parts[3].slice(0, -2) + (parts[3].endsWith("A") ? "BB" : "AA");
  assert.equal(unseal(parts.join("."), k), null);
  assert.equal(unseal(null), null);
});

test("password rules", () => {
  assert.ok(passwordProblem("short", "a@b.c"));
  assert.ok(passwordProblem("u-admin-is-my-password", "u-admin@demo.local"));
  assert.ok(passwordProblem(DEMO_PASSWORD + "", "z@demo.local") || DEMO_PASSWORD.length < 12);
  assert.equal(passwordProblem("correct horse battery", "u-admin@demo.local"), null);
});

test("company sign-in: only public https issuers, PKCE pair and email from the token", () => {
  assert.equal(issuerProblem("https://login.microsoftonline.com/abc/v2.0", false), null);
  assert.ok(issuerProblem("http://login.example.com", false));
  assert.ok(issuerProblem("https://127.0.0.1/", false));
  assert.ok(issuerProblem("https://intranet/", false));
  assert.ok(issuerProblem("http://localhost:9000", false), "plain http to this machine is refused in production");
  assert.equal(issuerProblem("http://localhost:9000", true), null);
  assert.equal(trimIssuer("https://accounts.google.com/.well-known/openid-configuration"), "https://accounts.google.com");
  const a = newAttempt();
  assert.equal(a.challenge, createHash("sha256").update(a.verifier).digest("base64url"));
  assert.equal(tokenEmail({ preferred_username: "Sara@Aramco.com" }), "sara@aramco.com");
  assert.equal(tokenEmail({ sub: "x" }), null);
  assert.equal(emailDomain("A@Sabic.COM"), "sabic.com");
});
