import { test } from "node:test";
import assert from "node:assert/strict";
import { scanHash, verifyScanChain, type ScanFields } from "../src/lib/ledger";
import { cuiFor } from "../src/lib/cui";

const read = (i: number): ScanFields => ({ raw: `E280${i}`, method: i % 2 ? "PAPER_LOG" : "GATE_PORTAL", userName: "agent", tier: "RESTRICTED", purpose: "AUDIT", result: "FOUND", tagId: `t${i}`, at: new Date(1_700_000_000_000 + i * 1000), batchId: "b1" });

test("tag-read ledger: intact chain verifies, any edit is detected", () => {
  let prev: string | null = null;
  const rows = [0, 1, 2, 3].map((i) => { const f = read(i); const hash = scanHash(prev, f); const r = { ...f, prevHash: prev, hash }; prev = hash; return r; });
  assert.equal(verifyScanChain(rows), -1);
  const tampered = rows.map((r) => ({ ...r }));
  tampered[2].result = "UNKNOWN";
  assert.equal(verifyScanChain(tampered), 2);
  assert.equal(verifyScanChain([rows[0], rows[2]]), 1, "deleted read breaks the next link");
});

test("CUI: wet + in temperature window = risk; hot service is out of range", () => {
  const wet = new Set(["X-1-INS-0001", "X-1-INS-0002"]);
  const risk = cuiFor({ tagNo: "X-1-INS-0001", item: "Line 6in", detail: "at 80 °C" }, wet, false);
  assert.equal(risk.inWindow, true);
  assert.equal(risk.level, "RISK");
  assert.ok(risk.wetHours >= 48);
  const hot = cuiFor({ tagNo: "X-1-INS-0002", item: "Hot oil 260 °C", detail: "" }, wet, true);
  assert.equal(hot.level, "OUT_OF_RANGE");
  assert.match(hot.kind, /Battery-free/);
});
