import { test } from "node:test";
import assert from "node:assert/strict";
import { formatCount, parseCount } from "../src/lib/count";

test("count-up parses the first number and keeps prefix, suffix and format", () => {
  assert.deepEqual(parseCount("SAR 1,250,000"), { pre: "SAR ", value: 1250000, post: "", decimals: 0, grouped: true });
  assert.deepEqual(parseCount("87%"), { pre: "", value: 87, post: "%", decimals: 0, grouped: false });
  assert.deepEqual(parseCount("4.5 d"), { pre: "", value: 4.5, post: " d", decimals: 1, grouped: false });
  assert.equal(parseCount("12 / 15")?.post, " / 15");
});

test("nothing to count: zero, no digits, Arabic-Indic digits", () => {
  assert.equal(parseCount("0"), null);
  assert.equal(parseCount("—"), null);
  assert.equal(parseCount("Scripted fallback"), null);
  assert.equal(parseCount("٨٧٪"), null);
});

test("intermediate frames use the final value's format", () => {
  assert.equal(formatCount(1234.4, 0, true), "1,234");
  assert.equal(formatCount(3.14159, 1, false), "3.1");
  assert.equal(formatCount(12345, 0, false), "12345");
});
