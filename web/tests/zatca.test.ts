import { test } from "node:test";
import assert from "node:assert/strict";
import { zatcaQr, decodeZatcaQr, invoiceAmounts, agingBucket } from "../src/lib/zatca";

test("ZATCA QR round-trips the five TLV fields, Arabic included", () => {
  const at = new Date("2026-12-09T10:15:00Z");
  const b64 = zatcaQr({ seller: "شركة ريسا الخليج", vat: "300000000000003", at, total: 1150, vatAmount: 150 });
  const d = decodeZatcaQr(b64);
  assert.equal(d[1], "شركة ريسا الخليج");
  assert.equal(d[2], "300000000000003");
  assert.equal(d[3], "2026-12-09T10:15:00Z");
  assert.equal(d[4], "1150.00");
  assert.equal(d[5], "150.00");
});

test("VAT is 15 % and totals round to halalas", () => {
  assert.deepEqual(invoiceAmounts(1000.005), { taxable: 1000.01, vat: 150, total: 1150.01 });
});

test("aging buckets", () => {
  assert.equal(agingBucket(-3), "CURRENT");
  assert.equal(agingBucket(12), "1-30");
  assert.equal(agingBucket(45), "31-60");
  assert.equal(agingBucket(91), "90+");
});
