import { test } from "node:test";
import assert from "node:assert/strict";
import { triage, slaLeft } from "../src/lib/support";
import { DEFAULT_VALUE, valueCase } from "../src/lib/value";

test("triage routes by content and escalates safety", () => {
  assert.deepEqual(triage("Worker fell from platform 3 at C-102").priority, "P1");
  assert.equal(triage("Worker fell from platform 3").category, "HSE");
  assert.equal(triage("Invoice INV-RGS-26002 VAT looks wrong").category, "COMMERCIAL");
  assert.equal(triage("Cannot login with SSO").category, "PORTAL");
  assert.equal(triage("Need the scaffold urgent today", "P4").priority, "P2");
  assert.equal(triage("general question", "P4").priority, "P4");
  assert.equal(triage("فاتورة الشهر").category, "COMMERCIAL");
});
test("SLA hours left", () => {
  const now = new Date("2026-12-09T12:00:00Z");
  assert.equal(slaLeft({ createdAt: new Date("2026-12-09T10:00:00Z"), slaHours: 4, resolvedAt: null }, now), 2);
  assert.equal(slaLeft({ createdAt: new Date("2026-12-09T06:00:00Z"), slaHours: 4, resolvedAt: null }, now), -2);
});
test("value case is positive with defaults and responds to inputs", () => {
  const a = valueCase(DEFAULT_VALUE);
  assert.ok(a.benefit > DEFAULT_VALUE.platformCostYearSar);
  assert.ok(a.paybackMonths > 0 && a.paybackMonths < 24);
  const b = valueCase({ ...DEFAULT_VALUE, dsoDaysAfter: DEFAULT_VALUE.dsoDaysBefore });
  assert.equal(b.lines.find((l) => l.key === "cash")!.sar, 0);
  assert.equal(valueCase({ ...DEFAULT_VALUE, platformCostYearSar: 1e9 }).paybackMonths, Infinity);
});
