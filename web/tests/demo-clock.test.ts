import { test } from "node:test";
import assert from "node:assert/strict";
import { daysToFill, rollPermitWindow } from "../src/lib/demo-clock";

const day = (y: number, m: number, d: number, h = 0) => new Date(y, m - 1, d, h);

test("daysToFill: nothing when the roster already covers today", () => {
  assert.deepEqual(daysToFill(day(2026, 12, 23), day(2026, 12, 23, 9)), []);
});
test("daysToFill: each missing day up to today", () => {
  assert.deepEqual(daysToFill(day(2026, 12, 21), day(2026, 12, 23, 9)).map((d) => d.getDate()), [22, 23]);
});
test("daysToFill: a long gap fills only the last four days", () => {
  assert.deepEqual(daysToFill(day(2026, 12, 1), day(2026, 12, 23, 9)).map((d) => d.getDate()), [20, 21, 22, 23]);
});
test("daysToFill: no roster at all, nothing to copy", () => {
  assert.deepEqual(daysToFill(null, day(2026, 12, 23)), []);
});
test("rollPermitWindow: a day-and-night permit moves to today and keeps its length", () => {
  const w = rollPermitWindow({ validFrom: day(2026, 12, 11), validTo: new Date(day(2026, 12, 12).getTime() - 60_000) }, day(2026, 12, 23, 14));
  assert.equal(w.validFrom.getTime(), day(2026, 12, 23).getTime());
  assert.equal(w.validTo.getTime(), day(2026, 12, 24).getTime() - 60_000);
});
