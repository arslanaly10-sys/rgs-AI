import { test } from "node:test";
import assert from "node:assert/strict";
import { nextSeq, nextRev } from "../src/lib/numbering";

test("NCR numbers skip the agent series that shares the prefix", () => {
  assert.equal(nextSeq("NCR-ABQ-", ["NCR-ABQ-0011", "NCR-ABQ-A0003", "NCR-ABQ-0003"]), "NCR-ABQ-0012");
  assert.equal(nextSeq("NCR-KHB-", []), "NCR-KHB-0001");
  assert.equal(nextSeq("NCR-JUB-", ["NCR-JSB-0009"]), "NCR-JUB-0001");
});

test("revisions step numerically or alphabetically", () => {
  assert.equal(nextRev("0"), "1");
  assert.equal(nextRev("9"), "10");
  assert.equal(nextRev("C"), "D");
  assert.equal(nextRev("Z"), "Z1");
});
