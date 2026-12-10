import { test } from "node:test";
import assert from "node:assert/strict";
import { weekStart, availableInWeek, plan, scoreSub, lapsedDocs, rankSubs, premium, HOURS_PER_WEEK, OWN_RATE_SAR_HOUR, type PlanWorker, type PlanSub } from "../src/lib/manpower";

const DAY = 86_400_000;
const far = new Date("2030-01-01T00:00:00Z");
const worker = (o: Partial<PlanWorker> = {}): PlanWorker => ({ id: "w", trade: "SCAFFOLDER", saudi: false, rotation: "ON", rotationUntil: null, medicalStatus: "FIT", medicalExpiry: far, iqamaExpiry: far, certifications: [{ type: "WORK_AT_HEIGHT", expiresAt: far }, { type: "H2S", expiresAt: far }], ...o });

test("manpower: weeks start at midnight Riyadh on Sunday", () => {
  // Thursday 10 Dec 2026, 15:00 Riyadh
  const ws = weekStart(new Date("2026-12-10T12:00:00Z"));
  assert.equal(ws.toISOString(), "2026-12-05T21:00:00.000Z"); // Sunday 6 Dec, 00:00 Riyadh
  // Saturday 23:30 Riyadh still belongs to the week that started the Sunday before
  assert.equal(weekStart(new Date("2026-12-12T20:30:00Z")).toISOString(), "2026-12-05T21:00:00.000Z");
  // Sunday 00:30 Riyadh starts a new week
  assert.equal(weekStart(new Date("2026-12-12T21:30:00Z")).toISOString(), "2026-12-12T21:00:00.000Z");
});

test("manpower: leave, fitness and iqama decide availability", () => {
  const ws = new Date("2026-12-12T21:00:00Z");
  assert.equal(availableInWeek(worker(), ws), true);
  assert.equal(availableInWeek(worker({ rotation: "LEAVE", rotationUntil: new Date(ws.getTime() + 5 * DAY) }), ws), false);
  assert.equal(availableInWeek(worker({ rotation: "LEAVE", rotationUntil: new Date(ws.getTime() + 1 * DAY) }), ws), true); // back by Monday
  assert.equal(availableInWeek(worker({ medicalStatus: "UNFIT" }), ws), false);
  assert.equal(availableInWeek(worker({ iqamaExpiry: new Date(ws.getTime() + 3 * DAY) }), ws), false); // lapses mid-week
});

test("manpower: gaps count confirmed crews, not requested ones, and blame certificates only for people we have", () => {
  const ws = new Date("2026-12-12T21:00:00Z");
  const site = { id: "s", code: "S-1", requiredCerts: ["WORK_AT_HEIGHT", "CSE"] };
  const workers = [worker({ id: "a" }), worker({ id: "b" }), worker({ id: "c", certifications: [...worker().certifications, { type: "CSE", expiresAt: far }] })];
  const booking = (status: string, headcount: number) => ({ siteId: "s", trade: "SCAFFOLDER", headcount, from: ws, to: new Date(ws.getTime() + 6 * DAY), status, subcontractorId: "x", rateSarHour: 50 });
  const [r] = plan({ weeks: [ws], trades: ["SCAFFOLDER"], workers, sites: [site], needs: [{ siteId: "s", trade: "SCAFFOLDER", weekStart: ws, headcount: 8 }], bookings: [booking("CONFIRMED", 2), booking("REQUESTED", 4)] });
  assert.equal(r.pool, 3);
  assert.equal(r.booked, 2);
  assert.equal(r.requested, 4);
  assert.equal(r.gap, 3); // 8 - 3 own - 2 booked
  // 5 people available (3 own + 2 booked), 1 own holds CSE, the booked crew counts as qualified: 2 own cannot go
  assert.equal(r.sites[0].qualifiedShort, 2);
  assert.equal(r.sites[0].missingCert, "CSE");
});

test("manpower: subcontractor score puts safety first", () => {
  const base = { manHours12m: 100_000, recordables12m: 0, ncrs12m: 0, onTimePct: 100, noShowPct: 0 };
  assert.equal(scoreSub(base).score, 100);
  assert.ok(Math.abs(scoreSub({ ...base, recordables12m: 1 }).trir - 2) < 1e-9);
  assert.ok(scoreSub({ ...base, recordables12m: 1 }).score < scoreSub({ ...base, ncrs12m: 2, noShowPct: 5 }).score);
});

test("manpower: a subcontractor cannot be booked past a lapsed paper, when suspended, or without the site's certificates", () => {
  const now = Date.now();
  const sub = (o: Partial<PlanSub>): PlanSub => ({ id: "x", name: "X", nameAr: "X", trades: ["SCAFFOLDER"], certs: ["WORK_AT_HEIGHT", "CSE"], status: "APPROVED", statusReason: "", rateSarHour: 50, aramcoApproved: false, crExpiry: far, gosiExpiry: far, zakatExpiry: far, insuranceExpiry: far, manHours12m: 50_000, recordables12m: 0, ncrs12m: 0, onTimePct: 95, noShowPct: 1, ...o });
  const site = { id: "s", code: "S-1", requiredCerts: ["WORK_AT_HEIGHT", "CSE"] };
  const to = new Date(now + 20 * DAY);
  assert.deepEqual(lapsedDocs(sub({ gosiExpiry: new Date(now + 10 * DAY) }), to).map((d) => d.key), ["gosiExpiry"]);
  const ranked = rankSubs([sub({ id: "gosi", gosiExpiry: new Date(now + 10 * DAY) }), sub({ id: "susp", status: "SUSPENDED", statusReason: "LTI" }), sub({ id: "nocse", certs: ["WORK_AT_HEIGHT"] }), sub({ id: "ok" }), sub({ id: "other", trades: ["INSULATOR"] })], "SCAFFOLDER", site, to);
  assert.deepEqual(ranked.map((r) => [r.sub.id, r.ok]), [["ok", true], ["gosi", false], ["susp", false], ["nocse", false]]);
});

test("manpower: premium is the extra over our own hourly cost", () => {
  assert.equal(premium(10, 2, OWN_RATE_SAR_HOUR + 10), 10 * 2 * HOURS_PER_WEEK * 10);
});
