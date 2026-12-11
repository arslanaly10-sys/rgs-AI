import { test } from "node:test";
import assert from "node:assert/strict";
import { docState, fmtKg, loadKg, parseLoad, shortages, tripBlockers, WEIGHT_KG } from "../src/lib/transport";
import { approvalRefusal, matchInvoice, parsePoLines, receivedTotals, statusAfterReceipt, totals } from "../src/lib/purchasing";

const DAY = 86_400_000;
const now = new Date("2026-12-11T10:00:00Z");
const at = (d: number) => new Date(now.getTime() + d * DAY);
const truck = { plate: "RGS 1021", status: "AVAILABLE", capacityKg: 7000, istimaraExpiry: at(200), sitePassExpiry: at(60) };

  test("grades a document by expiry", () => {
    assert.equal(docState(at(30), now), "OK");
    assert.equal(docState(at(10), now), "DUE");
    assert.equal(docState(at(-1), now), "EXPIRED");
    assert.equal(docState(null, now), "NONE");
  });
  test("lets a truck with good papers and a load that fits go", () => {
    assert.deepEqual(tripBlockers(truck, { aramcoSite: true, loadKg: 6999, now }), []);
  });
  test("stops a truck with an expired registration on any run", () => {
    const b = tripBlockers({ ...truck, istimaraExpiry: at(-5) }, { aramcoSite: false, loadKg: 100, now });
    assert.equal(b.length, 1);
    assert.ok(String(b[0].en).includes("istimara"));
  });
  test("needs a valid Aramco entry pass only for Aramco sites", () => {
    const lapsed = { ...truck, sitePassExpiry: at(-3) };
    assert.deepEqual(tripBlockers(lapsed, { aramcoSite: false, loadKg: 100, now }), []);
    assert.ok(String(tripBlockers(lapsed, { aramcoSite: true, loadKg: 100, now })[0].en).includes("entry pass"));
    assert.equal(tripBlockers({ ...truck, sitePassExpiry: null }, { aramcoSite: true, loadKg: 100, now }).length, 1);
  });
  test("refuses an overload and a truck already out", () => {
    assert.ok(String(tripBlockers(truck, { aramcoSite: false, loadKg: 7001, now })[0].en).includes("over the 7 t"));
    assert.equal(tripBlockers({ ...truck, status: "ON_ROAD" }, { aramcoSite: false, loadKg: 1, now }).length, 1);
    assert.equal(tripBlockers({ ...truck, status: "WORKSHOP" }, { aramcoSite: false, loadKg: 1, now }).length, 1);
  });
  test("weighs a load", () => {
    assert.equal(loadKg([{ qty: 100, weightKg: WEIGHT_KG["TB-600"] }, { qty: 1000, weightKg: WEIGHT_KG["CP-DBL"] }]), 3700);
    assert.equal(fmtKg(3700), "3.7 t");
    assert.equal(fmtKg(850), "850 kg");
  });
  test("reads the plan form: blanks skipped, same item merged, bad numbers refused", () => {
    assert.deepEqual(parseLoad([["TB-600", "10"], ["", ""], ["TB-600", "5"], ["CP-DBL", " "]]), [{ itemId: "TB-600", qty: 15 }]);
    assert.equal(parseLoad([["TB-600", "2.5"]]), null);
    assert.equal(parseLoad([["TB-600", "-1"]]), null);
    assert.equal(parseLoad([["", ""]]), null);
  });
  test("counts shortages and refuses receiving more than was sent", () => {
    assert.deepEqual(shortages([{ qty: 10, received: 8 }, { qty: 5, received: 5 }]), { short: 2, ok: true });
    assert.equal(shortages([{ qty: 10, received: 11 }]).ok, false);
    assert.equal(shortages([{ qty: 10, received: NaN }]).ok, false);
  });

  const lines = [{ qty: 2000, unitPriceSar: 24, receivedQty: 1500 }, { qty: 800, unitPriceSar: 27, receivedQty: 800 }];
  test("adds 15% VAT", () => {
    assert.deepEqual(totals(lines), { net: 69600, vat: 10440, gross: 80040 });
    assert.equal(receivedTotals(lines).gross, 66240);
  });
  const po = { status: "AWAITING_APPROVAL", requestedById: "u-sup", gross: 100_000, supplierApproved: true };
  const mgr = { id: "u-mgr", role: "RGS_MANAGER" }, admin = { id: "u-admin", role: "ADMIN" };
  test("lets a manager approve within the limit", () => {
    assert.equal(approvalRefusal(po, mgr), null);
    assert.equal(approvalRefusal({ ...po, gross: 250_000 }, mgr), null);
  });
  test("sends orders over 250k to the administrator", () => {
    assert.ok(String(approvalRefusal({ ...po, gross: 393_300 }, mgr)?.en).includes("over your approval limit"));
    assert.equal(approvalRefusal({ ...po, gross: 393_300 }, admin), null);
  });
  test("never lets anyone approve their own order, or one to an unapproved supplier", () => {
    assert.ok(String(approvalRefusal({ ...po, requestedById: "u-admin" }, admin)?.en).includes("someone else"));
    assert.ok(String(approvalRefusal({ ...po, supplierApproved: false }, admin)?.en).includes("approved vendor list"));
  });
  test("keeps storekeepers and supervisors from approving", () => {
    assert.ok(String(approvalRefusal(po, { id: "u-store", role: "STOREKEEPER" })?.en).includes("Only"));
    assert.ok(String(approvalRefusal({ ...po, status: "APPROVED" }, admin)?.en).includes("not waiting"));
  });
  test("moves to part received and received", () => {
    assert.equal(statusAfterReceipt([{ qty: 10, receivedQty: 0 }]), "APPROVED");
    assert.equal(statusAfterReceipt([{ qty: 10, receivedQty: 4 }, { qty: 2, receivedQty: 2 }]), "PART_RECEIVED");
    assert.equal(statusAfterReceipt([{ qty: 10, receivedQty: 10 }]), "RECEIVED");
  });
  test("matches the invoice to what arrived, not to what was ordered", () => {
    assert.deepEqual(matchInvoice(80040, lines), { status: "MISMATCH", due: 66240, diff: 13800 });
    assert.equal(matchInvoice(66240, lines).status, "MATCHED");
    assert.equal(matchInvoice(66240 * 1.009, lines).status, "MATCHED");
    assert.equal(matchInvoice(66240 * 1.02, lines).status, "MISMATCH");
    assert.equal(matchInvoice(100, [{ qty: 1, unitPriceSar: 100, receivedQty: 0 }]).status, "MISMATCH");
  });
  test("reads the raise form", () => {
    assert.deepEqual(parsePoLines([["TB-600", "", "10", "182"], ["", "", "", ""], ["", "Harness", "60", "420"], ["", "", "", ""]]), [
      { row: 0, itemId: "TB-600", description: "", qty: 10, unitPriceSar: 182 },
      { row: 2, itemId: null, description: "Harness", qty: 60, unitPriceSar: 420 },
    ]);
    assert.equal(parsePoLines([["", "", "10", "5"]]), null);
    assert.equal(parsePoLines([["TB-600", "", "10", "0"]]), null);
    assert.equal(parsePoLines([["", "", "", ""]]), null);
  });
