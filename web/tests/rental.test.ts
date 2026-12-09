import { test } from "node:test";
import assert from "node:assert/strict";
import { accrued, hireDays, tpiState, slipDays, burnPerDay, DAY } from "../src/lib/rental";

const now = new Date("2026-12-09T12:00:00Z");
const base = { dayRateSar: 1000, onHireFrom: new Date(now.getTime() - 10 * DAY), offHireAt: null, status: "ON_HIRE", chargeable: true };

test("hire days run to now, or stop at off-hire", () => {
  assert.equal(hireDays(base, now), 10);
  assert.equal(hireDays({ ...base, offHireAt: new Date(now.getTime() - 4 * DAY) }, now), 6);
  assert.equal(hireDays({ ...base, onHireFrom: null }, now), 0);
});
test("breakdown is free, standby half rate", () => {
  assert.equal(accrued(base, now), 10_000);
  assert.equal(accrued({ ...base, status: "STANDBY" }, now), 5_000);
  assert.equal(accrued({ ...base, status: "BREAKDOWN" }, now), 0);
  assert.equal(burnPerDay({ ...base, status: "OFF_HIRE" }), 0);
});
test("TPI and slip", () => {
  assert.equal(tpiState(new Date(now.getTime() - DAY), now), "EXPIRED");
  assert.equal(tpiState(new Date(now.getTime() + 5 * DAY), now), "DUE");
  assert.equal(tpiState(new Date(now.getTime() + 40 * DAY), now), "OK");
  assert.equal(slipDays({ plannedAt: now, forecastAt: new Date(now.getTime() + 2 * DAY), actualAt: null }), 2);
  assert.equal(slipDays({ plannedAt: now, forecastAt: new Date(now.getTime() + 2 * DAY), actualAt: now }), 0);
});
