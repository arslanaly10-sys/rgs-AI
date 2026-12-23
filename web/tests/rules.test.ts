// Unit tests for the deterministic rules. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { decideAccess, parseCredential, type AccessContext } from "../src/lib/access";
import { hireDays } from "../src/lib/commercial";
import { windState } from "../src/lib/hse";
import { code128B } from "../src/lib/code128";
import { holds, nitaqat } from "../src/lib/training";
import { signValue, unsignValue, hashPin, verifyPin, afterFailure, auditHash, verifyChain, MAX_PIN_FAILS } from "../src/lib/security";
import { parseTag, demoEpc } from "../src/lib/tags";

const DAY = 86_400_000;
const NOW = new Date("2026-12-09T08:00:00+03:00");
const d = (n: number) => new Date(NOW.getTime() + n * DAY);

function ctx(over: Partial<AccessContext> = {}, w: Record<string, unknown> = {}): AccessContext {
  return {
    worker: {
      id: "W-1", empNo: "RGS-E0001", name: "Test", nameAr: "", nationality: "SA", saudi: true, trade: "SCAFFOLDER",
      iqamaNo: "1", iqamaExpiry: d(200), passportNo: "P", medicalStatus: "FIT", medicalExpiry: d(100), medicalNotes: "",
      biometricOptIn: false, rfidUid: "04AA", gatePassNo: "GP-1", gatePassExpiry: d(60), inductionSites: ["abq"], rotation: "ON",
      rotationUntil: null, photo: null, basicSalarySar: 5000,
      certifications: [{ id: "c", workerId: "W-1", type: "H2S", number: "1", issuedAt: d(-300), expiresAt: d(65), source: "manual" }],
      ...w,
    } as AccessContext["worker"],
    zone: { id: "z", code: "Z", name: "", nameAr: "", siteId: "abq", level: "RESTRICTED", readerKind: "RFID", requiredCerts: ["H2S"], requiresPermit: true, maxOccupancy: 10, photo: null, site: { id: "abq", code: "ABQ-P3", requiredCerts: [] } } as unknown as AccessContext["zone"],
    onCrewToday: true, inside: false, occupancy: 2, musterActive: false, direction: "IN", now: NOW,
    permits: [{ number: "PTW-1", status: "ISSUED", validFrom: d(-0.2), validTo: d(0.5), suspendedReason: null } as unknown as AccessContext["permits"][number]],
    ...over,
  };
}
const codes = (r: ReturnType<typeof decideAccess>) => r.reasons.map((x) => x.code);

test("access: a fully valid worker is granted", () => assert.equal(decideAccess(ctx()).granted, true));
test("access: unknown card is denied", () => assert.deepEqual(codes(decideAccess(ctx({ worker: null }))), ["UNKNOWN_CARD"]));
test("access: exit is always allowed, even mid-muster", () => assert.equal(decideAccess(ctx({ direction: "OUT", musterActive: true, inside: true })).granted, true));
test("access: muster closes entry", () => assert.ok(codes(decideAccess(ctx({ musterActive: true }))).includes("MUSTER")));
test("access: anti-passback", () => assert.ok(codes(decideAccess(ctx({ inside: true }))).includes("ANTI_PASSBACK")));
test("access: expired gate pass", () => assert.ok(codes(decideAccess(ctx({}, { gatePassExpiry: d(-1) }))).includes("GATE_PASS_EXPIRED")));
test("access: gate pass expiring in < 7 days is a warning, not a denial", () => {
  const r = decideAccess(ctx({}, { gatePassExpiry: d(3) }));
  assert.equal(r.granted, true);
  assert.equal(r.warnings[0].code, "GATE_PASS_SOON");
});
test("access: missing induction, leave, medical, iqama", () => {
  const r = codes(decideAccess(ctx({}, { inductionSites: [], rotation: "LEAVE", medicalStatus: "UNFIT", iqamaExpiry: d(-1) })));
  for (const c of ["NOT_INDUCTED", "ON_LEAVE", "MEDICAL", "IQAMA"]) assert.ok(r.includes(c), c);
});
test("access: expired zone certificate", () => {
  const r = decideAccess(ctx({}, { certifications: [{ type: "H2S", expiresAt: d(-2) }] }));
  assert.deepEqual(codes(r), ["CERT_EXPIRED:H2S"]);
});
test("access: not on crew only matters outside GENERAL zones", () => {
  assert.ok(codes(decideAccess(ctx({ onCrewToday: false }))).includes("NOT_ON_CREW"));
  const z = { ...ctx().zone, level: "GENERAL", requiresPermit: false } as AccessContext["zone"];
  assert.equal(decideAccess(ctx({ onCrewToday: false, zone: z })).granted, true);
});
test("access: permit must be live and not suspended", () => {
  assert.ok(codes(decideAccess(ctx({ permits: [] }))).includes("NO_PERMIT"));
  const sus = [{ ...ctx().permits[0], status: "SUSPENDED", suspendedReason: "Wind" }] as AccessContext["permits"];
  assert.ok(codes(decideAccess(ctx({ permits: sus }))).includes("PERMIT_SUSPENDED"));
  const later = [{ ...ctx().permits[0], validFrom: d(1), validTo: d(2) }] as AccessContext["permits"];
  assert.ok(codes(decideAccess(ctx({ permits: later }))).includes("NO_PERMIT"));
});
test("access: occupancy cap", () => assert.ok(codes(decideAccess(ctx({ occupancy: 10 }))).includes("ZONE_FULL")));

test("credential parsing: QR, barcode, RFID", () => {
  assert.deepEqual(parseCredential("rgs-badge://w/rgs-e1007"), { kind: "QR", key: "RGS-E1007" });
  assert.deepEqual(parseCredential("RGS-E1150"), { kind: "BARCODE", key: "RGS-E1150" });
  assert.deepEqual(parseCredential("face://rgs-e1002"), { kind: "FACE", key: "RGS-E1002" });
  assert.deepEqual(parseCredential("thumb://RGS-E1003"), { kind: "FINGERPRINT", key: "RGS-E1003" });
  assert.deepEqual(parseCredential("finger://RGS-E1004"), { kind: "FINGERPRINT", key: "RGS-E1004" });
  assert.deepEqual(parseCredential("04:a1:b2:c3:d4:e5:f6"), { kind: "RFID", key: "04A1B2C3D4E5F6" });
});

test("hire days: clipped to the period and to now", () => {
  const from = new Date(2026, 10, 1), to = new Date(2026, 11, 1);
  assert.equal(hireDays(new Date(2026, 9, 20), null, from, to, new Date(2026, 11, 9)), 30);
  assert.equal(hireDays(new Date(2026, 10, 11), new Date(2026, 10, 21), from, to, new Date(2026, 11, 9)), 10);
  assert.equal(hireDays(null, null, from, to), 0);
  assert.equal(hireDays(new Date(2026, 10, 25), null, from, to, new Date(2026, 10, 20)), 0);
});

test("wind rule", () => {
  assert.equal(windState(5, 8, 12), "OK");
  assert.equal(windState(8, 10, 12), "CAUTION");
  assert.equal(windState(9, 12, 12), "STOP");
  assert.equal(windState(12.5, 11, 12), "STOP");
});

test("Code 128-B: known checksum for 'RGS-E1007'", () => {
  const bars = code128B("RGS-E1007");
  // start + 9 chars + check + stop: 11 symbols of 11 modules + stop's 13
  assert.equal(bars.reduce((a, b) => a + b, 0), 11 * 11 + 13);
  assert.throws(() => code128B("é"));
});

test("training: higher scaffolder level satisfies lower, expired does not count", () => {
  assert.equal(holds([{ type: "SCAFFOLDER_L3", expiresAt: d(10) }], "SCAFFOLDER_L1", NOW.getTime()), true);
  assert.equal(holds([{ type: "SCAFFOLDER_L1", expiresAt: d(-1) }], "SCAFFOLDER_L1", NOW.getTime()), false);
});
test("nitaqat banding", () => {
  assert.equal(nitaqat(10, 100).band.band, "Red");
  assert.equal(nitaqat(30, 100).band.band, "High green");
  assert.equal(nitaqat(30, 100).needForNext, 8);
  assert.equal(nitaqat(0, 0).pct, 0);
});

test("session cookie: signature binds value and cookie name", () => {
  const k = "x".repeat(40);
  const v = signValue("rgs_user", "u-mgr", k);
  assert.equal(unsignValue("rgs_user", v, k), "u-mgr");
  assert.equal(unsignValue("rgs_user", v.replace("u-mgr", "u-adm"), k), null);
  assert.equal(unsignValue("rgs_tier", v, k), null);
  assert.equal(unsignValue("rgs_user", "u-mgr", k), null);
  assert.equal(unsignValue("rgs_user", v, "y".repeat(40)), null);
});
test("PIN hashing and lockout", () => {
  const h = hashPin("1234");
  assert.ok(h.startsWith("scrypt$") && !h.includes("1234"));
  assert.equal(verifyPin("1234", h), true);
  assert.equal(verifyPin("1235", h), false);
  assert.notEqual(hashPin("1234"), h, "salted");
  let st = { loginFails: 0, lockedUntil: null as Date | null };
  for (let i = 0; i < MAX_PIN_FAILS; i++) st = afterFailure(st.loginFails, NOW);
  assert.ok(st.lockedUntil && st.lockedUntil > NOW);
});
test("audit chain detects edits, deletions and reordering", () => {
  const base = { userName: "A", tier: "COMMERCIAL", entity: "X", entityId: "1" };
  const rows: Parameters<typeof verifyChain>[0] = [];
  let prev: string | null = null;
  for (let i = 0; i < 4; i++) {
    const e = { ...base, at: d(i), action: `A${i}`, detail: { n: i } };
    const hash = auditHash(prev, e);
    rows.push({ ...e, prevHash: prev, hash });
    prev = hash;
  }
  assert.equal(verifyChain(rows), -1);
  assert.equal(verifyChain(rows.map((r, i) => (i === 2 ? { ...r, action: "TAMPERED" } : r))), 2);
  assert.equal(verifyChain(rows.filter((_, i) => i !== 1)), 1);
  assert.equal(auditHash(null, { ...base, at: NOW, action: "a", detail: { b: 1, a: 2 } }), auditHash(null, { ...base, at: NOW, action: "a", detail: { a: 2, b: 1 } }), "key order independent (JSONB)");
});

test("asset tag parsing: QR URL, barcode, RFID EPC, OCR text", () => {
  assert.deepEqual(parseTag("https://portal.example/t/ABQ-P3-SC-0004"), { kind: "QR", key: "ABQ-P3-SC-0004" });
  assert.deepEqual(parseTag("rgs-portal://t/JUB-U12-INS-0012"), { kind: "QR", key: "JUB-U12-INS-0012" });
  assert.deepEqual(parseTag("JUB-UB5-WPF-0003"), { kind: "BARCODE", key: "JUB-UB5-WPF-0003" });
  assert.deepEqual(parseTag("E2 80 11 70 00 00 02 0A", "RFID"), { kind: "RFID", key: "E28011700000020A" });
  assert.deepEqual(parseTag("TAG NO: dmp b4 pfp 0O07\nDO NOT REMOVE", "OCR"), { kind: "OCR", key: "DMP-B4-PFP-0007" });
  assert.deepEqual(parseTag("RGS · NGH GOSP2-SC-0011 · ARAMCO", "OCR"), { kind: "OCR", key: "NGH-GOSP2-SC-0011" });
});
test("demo EPC is stable, 96-bit hex", () => {
  assert.equal(demoEpc("ABQ-P3-SC-0004"), demoEpc("ABQ-P3-SC-0004"));
  assert.match(demoEpc("ABQ-P3-SC-0004"), /^E280[0-9A-F]{20}$/);
});
