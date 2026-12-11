import { test } from "node:test";
import assert from "node:assert/strict";
import { SAMPLE_AR_COUNT, tx } from "../src/lib/sample-ar";

test("sample records read in Arabic on Arabic screens and stay as written in English", () => {
  assert.equal(tx("Gas test cover for night shift", true), "تغطية فحص الغاز للوردية الليلية");
  assert.equal(tx("Gas test cover for night shift", false), "Gas test cover for night shift");
  assert.equal(tx("Gate pass GP-228298 expired", true), "انتهى تصريح البوابة GP-228298");
  assert.equal(tx("Photo inspector agent (uploaded by Dana Khalil)", true), "وكيل فحص الصور (رفعها Dana Khalil)");
});

test("text people typed is left alone", () => {
  assert.equal(tx("Please move the barricade", true), "Please move the barricade");
  assert.equal(tx("", true), "");
});

test("the list is substantial and keeps codes as written", () => {
  assert.ok(SAMPLE_AR_COUNT > 150);
  assert.match(tx("Re-insulate E-301A after hydrotest", true), /E-301A/);
  assert.match(tx("Prioritise C-102 platform 4 over K-201", true), /C-102.*K-201/);
});
