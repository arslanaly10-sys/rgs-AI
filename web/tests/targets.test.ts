import { test } from "node:test";
import assert from "node:assert/strict";
import { METRICS, fmt, gapText, parseAmount, shortBy, status } from "../src/lib/targets";

test("status: green at or past the target, amber within the band, red beyond", () => {
  assert.equal(status(98, 98, "up", 3), "GREEN");
  assert.equal(status(99, 98, "up", 3), "GREEN");
  assert.equal(status(95, 98, "up", 3), "AMBER");
  assert.equal(status(94.9, 98, "up", 3), "RED");
  assert.equal(status(0.4, 0.5, "down", 0.25), "GREEN");
  assert.equal(status(0.75, 0.5, "down", 0.25), "AMBER");
  assert.equal(status(1.06, 0.5, "down", 0.25), "RED");
  assert.equal(status(1, 0, "down", 0), "RED", "a zero band means any miss is red");
});

test("shortBy is never negative", () => {
  assert.equal(shortBy(120, 100, "up"), 0);
  assert.equal(shortBy(80, 100, "up"), 20);
  assert.equal(shortBy(80, 100, "down"), 0);
  assert.equal(shortBy(130, 100, "down"), 30);
});

test("fmt and gapText speak plainly in both languages", () => {
  assert.equal(fmt(92, "pct"), "92%");
  assert.equal(fmt(1.064, "rate"), "1.06");
  assert.equal(fmt(979_228, "sar"), "SAR 979k");
  assert.equal(fmt(2_000_000, "sar"), "SAR 2m");
  assert.equal(fmt(1_500_000, "sar"), "SAR 1.5m");
  assert.equal(fmt(50_000, "sar", true), "50 ألف ريال");
  assert.equal(gapText(92, 95, { unit: "pct", dir: "up" }), "3 points under target");
  assert.equal(gapText(94, 95, { unit: "pct", dir: "up" }), "1 point under target");
  assert.equal(gapText(81_235, 50_000, { unit: "sar", dir: "down" }), "SAR 31k over target");
  assert.equal(gapText(96, 95, { unit: "pct", dir: "up" }), null);
  assert.match(gapText(92, 95, { unit: "pct", dir: "up" }, true)!, /أقل من الهدف/);
});

test("parseAmount accepts what an owner types", () => {
  assert.equal(parseAmount("1,500,000"), 1_500_000);
  assert.equal(parseAmount("250k"), 250_000);
  assert.equal(parseAmount("1.5m"), 1_500_000);
  assert.equal(parseAmount("SAR 2m"), 2_000_000);
  assert.equal(parseAmount(" 95% "), 95);
  assert.equal(parseAmount("0.5"), 0.5);
  assert.equal(parseAmount("lots"), null);
  assert.equal(parseAmount(""), null);
});

test("every metric has both languages, a page and a sane default", () => {
  assert.equal(new Set(METRICS.map((m) => m.key)).size, METRICS.length);
  for (const m of METRICS) {
    assert.ok(m.en && m.ar && m.why && m.whyAr, m.key);
    assert.ok(m.href.startsWith("/"), m.key);
    assert.ok(m.amberBy >= 0 && m.target >= 0, m.key);
    assert.doesNotMatch(`${m.en} ${m.why}`, /[–—·]/, m.key);
  }
});
