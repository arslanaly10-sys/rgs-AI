import { test } from "node:test";
import assert from "node:assert/strict";
import { utilisation, suggestMoves, loads, encodeLines, decodeLines, kitAdvice, NORMS, SPARE, type Kit } from "../src/lib/utilisation";

const items = [
  { id: "std", code: "RB-STD-200", unitCostSar: 185 },
  { id: "brd", code: "BD-390", unitCostSar: 95 },
];
const locations = [
  { id: "yard-dmm", kind: "YARD", siteId: null },
  { id: "loc-a", kind: "SITE", siteId: "abq" },
  { id: "loc-n", kind: "SITE", siteId: "ngh" },
  { id: "loc-s", kind: "SITE", siteId: "saf" },
];
const per = NORMS.RESABLOK["RB-STD-200"]; // pieces per 100 m³

test("standing scaffolds use material, planned ones hold it, and a spare is kept", () => {
  const [a] = utilisation({
    siteIds: ["abq"], items, locations, inTransit: [],
    scaffolds: [{ siteId: "abq", system: "RESABLOK", status: "ACTIVE", volumeM3: 100 }, { siteId: "abq", system: "RESABLOK", status: "DESIGN_PENDING", volumeM3: 50 }, { siteId: "abq", system: "RESABLOK", status: "DISMANTLED", volumeM3: 900 }],
    stock: [{ itemId: "std", locationId: "loc-a", expectedQty: 200, countedQty: null }],
  });
  const l = a.lines.find((x) => x.itemId === "std")!;
  assert.equal(l.inUse, per);
  assert.equal(l.planned, per / 2);
  assert.equal(l.spare, Math.round(per * SPARE));
  assert.equal(l.balance, 200 - per - per / 2 - Math.round(per * SPARE));
  assert.equal(a.standingM3, 100);
  assert.equal(a.plannedM3, 50); // dismantled volume counts for nothing
});

test("a count beats the book figure, and the gap is a loss", () => {
  const [a] = utilisation({ siteIds: ["abq"], items, locations, inTransit: [], scaffolds: [], stock: [{ itemId: "std", locationId: "loc-a", expectedQty: 100, countedQty: 90 }] });
  assert.equal(a.lines[0].onSite, 90);
  assert.equal(a.value.loss, 10 * 185);
  assert.equal(a.value.idle, 90 * 185);
});

test("a site with scaffolds but no stock location shows everything as short", () => {
  const [k] = utilisation({ siteIds: ["khb"], items, locations, inTransit: [], stock: [], scaffolds: [{ siteId: "khb", system: "RESABLOK", status: "ACTIVE", volumeM3: 100 }] });
  assert.equal(k.locationId, null);
  assert.ok(k.value.short > 0);
  assert.equal(k.utilisation, 0);
});

test("material on the way counts toward the site", () => {
  const [a] = utilisation({ siteIds: ["abq"], items, locations, scaffolds: [{ siteId: "abq", system: "RESABLOK", status: "ACTIVE", volumeM3: 100 }], stock: [], inTransit: [{ itemId: "std", fromId: "yard-dmm", toId: "loc-a", qty: 50 }] });
  assert.equal(a.lines.find((x) => x.itemId === "std")!.incoming, 50);
});

test("shortages are filled from idle site stock first, then the yard, and offshore sites do not lend", () => {
  const scaffolds = [{ siteId: "abq", system: "RESABLOK", status: "ACTIVE", volumeM3: 1000 }];
  const stock = [
    { itemId: "std", locationId: "loc-a", expectedQty: 0, countedQty: null },
    { itemId: "std", locationId: "loc-n", expectedQty: 100, countedQty: null },
    { itemId: "std", locationId: "loc-s", expectedQty: 5000, countedQty: null },
  ];
  const use = utilisation({ siteIds: ["abq", "ngh", "saf"], items, locations, scaffolds, stock, inTransit: [] });
  const need = per * 10 + Math.round(per * 10 * SPARE);
  const moves = suggestMoves(use, new Map([["yard-dmm", new Map([["std", 10_000]])]]), new Set(["saf"]));
  const intoA = moves.filter((m) => m.toId === "loc-a" && m.itemId === "std").sort((x, y) => x.kind.localeCompare(y.kind));
  assert.deepEqual(intoA.map((m) => [m.kind, m.fromId, m.qty]), [["SITE_TO_SITE", "loc-n", 100], ["YARD_TO_SITE", "yard-dmm", need - 100]]);
  assert.ok(!moves.some((m) => m.fromId === "loc-s" && m.kind !== "RETURN_TO_YARD"));
  assert.ok(moves.some((m) => m.fromId === "loc-s" && m.kind === "RETURN_TO_YARD" && m.qty === 5000));
});

test("moves group into loads, and load lines survive the form", () => {
  const g = loads([
    { itemId: "std", code: "RB-STD-200", fromId: "loc-n", toId: "loc-a", qty: 10, valueSar: 1850, kind: "SITE_TO_SITE" },
    { itemId: "brd", code: "BD-390", fromId: "loc-n", toId: "loc-a", qty: 5, valueSar: 475, kind: "SITE_TO_SITE" },
    { itemId: "std", code: "RB-STD-200", fromId: "loc-s", toId: "yard-jub", qty: 900, valueSar: 166_500, kind: "RETURN_TO_YARD" },
  ]);
  assert.equal(g.length, 2);
  assert.equal(g[0].kind, "SITE_TO_SITE"); // returns go last even when bigger
  assert.equal(g[0].pieces, 15);
  assert.deepEqual(decodeLines(encodeLines(g[0].lines)), [{ itemId: "std", qty: 10 }, { itemId: "brd", qty: 5 }]);
  assert.equal(decodeLines("std:-4"), null);
  assert.equal(decodeLines(""), null);
});

test("rented kit with an idle twin of our own is swapped; standby and short shifts are flagged", () => {
  const base = { make: "m", regNo: "r", siteId: "jub", supplier: "", hoursToday: 8 };
  const kit: Kit[] = [
    { ...base, id: "rent-boom", kind: "MEWP_BOOM", owned: false, status: "ON_HIRE", dayRateSar: 1150 },
    { ...base, id: "own-boom", kind: "MEWP_BOOM", owned: true, status: "IN_YARD", dayRateSar: 850, siteId: null },
    { ...base, id: "hoist", kind: "HOIST", owned: false, status: "STANDBY", dayRateSar: 1600 },
    { ...base, id: "crane", kind: "CRANE", owned: false, status: "ON_HIRE", dayRateSar: 3800, hoursToday: 4 },
    { ...base, id: "busy", kind: "GONDOLA", owned: false, status: "ON_HIRE", dayRateSar: 650, hoursToday: 9 },
  ];
  const a = kitAdvice(kit);
  assert.deepEqual(a.map((x) => [x.id, x.why]), [["crane", "UNDERUSED"], ["hoist", "STANDBY"], ["rent-boom", "SWAP_FOR_OWN"]]);
  assert.equal(a.find((x) => x.id === "rent-boom")!.ownId, "own-boom");
  assert.equal(a.find((x) => x.id === "hoist")!.savePerDay, 800);
});
