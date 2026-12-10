import { test } from "node:test";
import assert from "node:assert/strict";
import { designNeeds, designProblem, loadKn, nextRev, newestFirst, licenceValid, median, RULES, type Design } from "../src/lib/design";

const sc = (o: Partial<{ type: string; heightM: number; loadClass: string }> = {}) => ({ type: "BASE_SUPPORTED", heightM: 10, loadClass: "Medium duty (2.0 kN/m²)", ...o });
const ok = (o: Partial<Design> = {}): Design => ({ rev: "A", category: "STANDARD", status: "APPROVED", heightM: 10, loadClass: "Medium duty (2.0 kN/m²)", type: "BASE_SUPPORTED", engineerId: null, submittedAt: new Date(0), decidedAt: new Date(1), ...o });

test("load class labels parse to kN/m²", () => {
  assert.equal(loadKn("Heavy duty (3.0 kN/m²)"), 3);
  assert.equal(loadKn("Class 3 (2.0 kN/m²)"), 2);
  assert.equal(loadKn("no number"), 0);
});

test("which scaffolds need an engineer", () => {
  assert.deepEqual(designNeeds(sc(), false), { category: "STANDARD", reasons: [] });
  assert.deepEqual(designNeeds(sc({ type: "UNDERHUNG" }), false).reasons, ["HANGING"]);
  assert.deepEqual(designNeeds(sc({ loadClass: "Heavy duty (3.0 kN/m²)" }), false).reasons, [], "heavy duty itself is standard");
  assert.deepEqual(designNeeds(sc({ loadClass: "Special duty (4.5 kN/m²)" }), false).reasons, ["HEAVY"]);
  assert.deepEqual(designNeeds(sc({ heightM: RULES.TALL_M }), false).reasons, [], "exactly at the limit is fine");
  assert.deepEqual(designNeeds(sc({ heightM: RULES.TALL_M + 0.1 }), false).reasons, ["TALL"]);
  assert.deepEqual(designNeeds(sc({ type: "MOBILE", heightM: 12.5 }), false).reasons, ["MOBILE_TALL"]);
  assert.deepEqual(designNeeds(sc({ heightM: 11 }), true).reasons, ["OFFSHORE_WIND"]);
  assert.deepEqual(designNeeds(sc({ heightM: 25 }), true).reasons, ["TALL"], "tall offshore is not counted twice");
});

test("no erection without a latest approved revision", () => {
  assert.equal(designProblem(sc(), [], false)?.code, "NO_DESIGN");
  assert.equal(designProblem(sc(), [ok({ status: "SUBMITTED" })], false)?.code, "WAITING");
  assert.equal(designProblem(sc(), [ok(), ok({ rev: "B", status: "REJECTED" })], false)?.code, "REJECTED", "an older approved rev does not cover a rejected newer one");
  assert.equal(designProblem(sc(), [ok({ status: "REJECTED" }), ok({ rev: "B" })], false), null);
});

test("the approved revision must cover the scaffold as built", () => {
  assert.equal(designProblem(sc({ heightM: 10.5 }), [ok()], false), null, "within tolerance");
  assert.equal(designProblem(sc({ heightM: 11 }), [ok()], false)?.code, "TOO_TALL");
  assert.equal(designProblem(sc({ loadClass: "Heavy duty (3.0 kN/m²)" }), [ok()], false)?.code, "TOO_HEAVY");
  assert.equal(designProblem(sc({ type: "MOBILE" }), [ok()], false)?.code, "TYPE_CHANGED");
  assert.equal(designProblem(sc({ type: "UNDERHUNG" }), [ok({ type: "UNDERHUNG" })], false)?.code, "NEEDS_ENGINEER", "a standard design for a hanging scaffold is not enough");
  assert.equal(designProblem(sc({ type: "UNDERHUNG" }), [ok({ type: "UNDERHUNG", category: "ENGINEERED", engineerId: "e1" })], false), null);
});

test("revisions run A, B, C and sort newest first", () => {
  assert.equal(nextRev([]), "A");
  assert.equal(nextRev([{ rev: "A" }, { rev: "C" }, { rev: "B" }]), "D");
  assert.deepEqual(newestFirst([{ rev: "A" }, { rev: "C" }, { rev: "B" }]).map((d) => d.rev), ["C", "B", "A"]);
});

test("engineer licences and turnaround", () => {
  const now = new Date("2026-12-10T00:00:00Z");
  assert.equal(licenceValid({ id: "e", sceExpiry: new Date("2026-12-11T00:00:00Z") }, now), true);
  assert.equal(licenceValid({ id: "e", sceExpiry: new Date("2026-12-09T00:00:00Z") }, now), false);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(median([]), 0);
});
