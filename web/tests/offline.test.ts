import { test } from "node:test";
import assert from "node:assert/strict";
import { checkQueued, cleanFields, isFieldPage, leavesPhone, MAX_AGE_DAYS, pageName, type Queued } from "../src/lib/offline-queue";
import { grade, CHECKLISTS } from "../src/lib/checklists";

const now = new Date("2026-12-10T09:00:00Z");
const q = (o: Partial<Queued> = {}): Queued => ({ clientId: "abcdef12-0000", userId: "u-insp", scaffoldId: "abq-p3-sc-0001", tagNo: "ABQ-P3-SC-0001", signedAt: "2026-12-10T06:30:00Z", fields: { result: "GREEN" }, ...o });

test("a waiting inspection is taken only from the person who signed it", () => {
  assert.equal(checkQueued(q(), "u-insp", now).ok, true);
  const other = checkQueued(q(), "u-sup", now);
  assert.equal(other.ok, false);
});

test("the phone's signing time is kept, within limits", () => {
  const v = checkQueued(q(), "u-insp", now);
  assert.ok(v.ok && v.signedAt.toISOString() === "2026-12-10T06:30:00.000Z");
  assert.equal(checkQueued(q({ signedAt: "2026-12-10T09:30:00Z" }), "u-insp", now).ok, false, "a phone clock half an hour fast is refused");
  assert.equal(checkQueued(q({ signedAt: "2026-12-10T09:05:00Z" }), "u-insp", now).ok, true, "a few minutes of clock drift is fine");
  assert.equal(checkQueued(q({ signedAt: new Date(now.getTime() - (MAX_AGE_DAYS + 1) * 86_400_000).toISOString() }), "u-insp", now).ok, false);
  assert.equal(checkQueued(q({ signedAt: "not a date" }), "u-insp", now).ok, false);
});

test("damaged records are refused", () => {
  assert.equal(checkQueued({ ...q(), clientId: "x" }, "u-insp", now).ok, false);
  assert.equal(checkQueued({ ...q(), fields: undefined } as unknown as Queued, "u-insp", now).ok, false);
});

test("form fields are kept small and the framework's own fields dropped", () => {
  const f = cleanFields([["$ACTION_ID_abc", "x"], ["notes", "n".repeat(5000)], ["result", "RED"], ["file", {} as unknown as string]]);
  assert.deepEqual(Object.keys(f).sort(), ["notes", "result"]);
  assert.equal(f.notes.length, 1000);
});

test("refused records stay on the phone; the rest leave", () => {
  assert.equal(leavesPhone({ clientId: "a", status: "REFUSED", en: "", ar: "" }), false);
  for (const st of ["APPLIED", "DUPLICATE", "CONFLICT"] as const) assert.equal(leavesPhone({ clientId: "a", status: st, en: "", ar: "" }), true);
});

test("only field pages are kept on the phone", () => {
  for (const p of ["/", "/today", "/scaffolds", "/scaffolds/abq-p3-sc-0001", "/scaffolds/abq-p3-sc-0001/inspect", "/tag/abq-p3-sc-0001", "/designs"]) assert.ok(isFieldPage(p), p);
  for (const p of ["/finance", "/workforce", "/admin/sync", "/scaffolds/x/y/z", "/login"]) assert.ok(!isFieldPage(p), p);
});

test("a critical failure is red whatever the inspector picked, on the phone or not", () => {
  const items = CHECKLISTS.BASE_SUPPORTED.items;
  const critical = items.find((i) => i.critical)!.id, minor = items.find((i) => !i.critical)!.id;
  const pass = (fails: string[]) => (id: string) => (fails.includes(id) ? "FAIL" : "PASS");
  assert.equal(grade("BASE_SUPPORTED", pass([critical]), "GREEN").result, "RED");
  assert.equal(grade("BASE_SUPPORTED", pass([minor]), "").result, "YELLOW");
  assert.equal(grade("BASE_SUPPORTED", pass([]), "").result, "GREEN");
  assert.equal(grade("BASE_SUPPORTED", pass([]), "PURPLE").result, "GREEN", "an unknown choice is ignored");
  assert.equal(grade("BASE_SUPPORTED", () => "MAYBE", "GREEN").answers[critical], "NA");
});

test("saved pages get plain names in both languages", () => {
  assert.equal(pageName("/scaffolds/abq-p3-sc-0007/inspect").en, "Inspect ABQ-P3-SC-0007");
  assert.equal(pageName("/scaffolds/abq-p3-sc-0007").ar, "السقالة ABQ-P3-SC-0007");
  assert.equal(pageName("/scaffolds?site=abq").en, "Scaffold tags at ABQ");
  assert.equal(pageName("/scaffolds").en, "Scaffold tags, all sites");
  assert.equal(pageName("/designs").ar, "سجل التصاميم");
});
