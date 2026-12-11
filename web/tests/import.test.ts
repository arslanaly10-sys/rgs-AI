import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv, parseXlsx, readSheet, toCsv, writeXlsx } from "../src/lib/sheet";
import { checkRows, templateRows, type Existing } from "../src/lib/scaffold-import";

const sites = [{ id: "abq", code: "ABQ-P3" }, { id: "jub", code: "JUB-U12" }];
const old: Existing = { tagNo: "ABQ-P3-SC-0001", siteId: "abq", type: "BASE_SUPPORTED", system: "RESABLOK", location: "Rack 1", locationAr: "رف 1", heightM: 8, volumeM3: 60, loadClass: "Medium duty (2.0 kN/m²)", permitNo: null, workOrderNo: null };

test("CSV: quotes, commas inside quotes, semicolons and a byte-order mark", () => {
  assert.deepEqual(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\n\n'), [["a", "b"], ["x, y", 'say "hi"']]);
  assert.deepEqual(parseCsv("a;b\n1;2"), [["a", "b"], ["1", "2"]]);
  assert.deepEqual(parseCsv(toCsv([["t", "n"], ["a,b", 3]])), [["t", "n"], ["a,b", "3"]]);
});

test("Excel: what we write reads back, numbers and Arabic included", () => {
  const rows = templateRows("ABQ-P3");
  const back = parseXlsx(writeXlsx(rows));
  assert.deepEqual(back, rows.map((r) => r.map(String)));
  assert.deepEqual(readSheet("t.xlsx", writeXlsx(rows))[1][5], "رف الأنابيب 4، الجهة الشرقية");
  assert.throws(() => readSheet("old.xls", new Uint8Array([1, 2, 3])), /xls/);
  assert.throws(() => parseXlsx(new Uint8Array([0x50, 0x4b, 1, 2])), /readable/);
});

test("the template passes its own checks", () => {
  const { results, missing } = checkRows(templateRows("ABQ-P3").map((r) => r.map(String)), sites, []);
  assert.deepEqual(missing, []);
  assert.deepEqual(results.map((r) => r.action), ["NEW", "NEW"]);
  assert.equal(results[1].clean!.type, "MOBILE");
  assert.equal(results[1].clean!.locationAr, "Compressor house, bay 2", "Arabic location falls back to the English one");
});

test("rows are checked one by one: unknown site, bad numbers, duplicates, moving sites", () => {
  const head = ["Tag", "Site", "Type", "System", "Location", "Height (m)", "Volume", "Load class", "Status"];
  const rows = [head,
    ["abq-p3-sc-0001", "ABQ P3", "base", "resablok", "Rack 1", "8", "60", "2.0", ""],
    ["ABQ-P3-SC-0001", "ABQ-P3", "base", "resablok", "Rack 1", "8", "60", "medium", ""],
    ["X-1", "NOPE", "ladder", "wood", "", "-3", "abc", "huge", "Green"],
    ["JUB-U12-SC-0001", "jub-u12", "hanging", "tube and coupler", "Pipe bridge", "12", "40", "3 kN/m2", "Requested"],
    ["ABQ-P3-SC-0001b", "ABQ-P3", "Mobile", "R70", "Bay", "4", "10", "Light", "Dismantled"],
    ["ABQ-P3-SC-0001", "JUB-U12", "base", "resablok", "Rack 1", "9", "60", "medium", ""],
  ];
  const { results } = checkRows(rows, sites, [old]);
  assert.equal(results[0].action, "SAME", "same values, lower-case tag, site code without hyphen");
  assert.ok(results[1].problems.some((p) => /line 2/.test(p.en)), "duplicate of line 2");
  assert.equal(results[2].action, "ERROR");
  assert.equal(results[2].problems.length, 8);
  assert.equal(results[3].clean!.type, "UNDERHUNG");
  assert.equal(results[3].clean!.system, "TUBE_COUPLER");
  assert.equal(results[3].clean!.loadClass, "Heavy duty (3.0 kN/m²)");
  assert.equal(results[4].action, "NEW", "a lower-case letter in a tag is capitalised");
  assert.equal(results[4].clean!.status, "Dismantled");
  assert.ok(results[5].problems.some((p) => /another site/.test(p.en)));
});

test("an update lists exactly what changes; missing columns stop the import", () => {
  const head = ["Tag number", "Site code", "Type", "System", "Location", "Height m", "Volume m3", "Load class"];
  const { results } = checkRows([head, ["ABQ-P3-SC-0001", "ABQ-P3", "Base supported", "Resablok", "Rack 1", "9.5", "60", "Medium duty (2.0 kN/m²)"]], sites, [old]);
  assert.equal(results[0].action, "UPDATE");
  assert.deepEqual(results[0].changes, ["heightM"]);
  const m = checkRows([["Tag", "Site"], ["A-1", "ABQ-P3"]], sites, []);
  assert.deepEqual(m.missing.map((x) => x.en), ["Type", "System", "Location", "Height m", "Volume m3", "Load class"]);
});
