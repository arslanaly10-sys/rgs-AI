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

import { runtimeDbUrl } from "../src/lib/db";
test("pooled Neon URLs get pgbouncer flags, others unchanged", () => {
  assert.equal(runtimeDbUrl("postgresql://u:p@localhost:5432/rgs", ""), "postgresql://u:p@localhost:5432/rgs");
  assert.equal(runtimeDbUrl("postgresql://u:p@ep-x-pooler.eu-central-1.aws.neon.tech/db?sslmode=require", ""), "postgresql://u:p@ep-x-pooler.eu-central-1.aws.neon.tech/db?sslmode=require&pgbouncer=true&connection_limit=1");
  assert.equal(runtimeDbUrl("postgresql://u:p@ep-x-pooler.neon.tech/db?pgbouncer=true", ""), "postgresql://u:p@ep-x-pooler.neon.tech/db?pgbouncer=true&connection_limit=1");
  assert.equal(runtimeDbUrl("postgresql://u:p@ep-x-pooler.neon.tech/db?sslmode=require", "rgs_portal"), "postgresql://u:p@ep-x-pooler.neon.tech/db?sslmode=require&schema=rgs_portal&pgbouncer=true&connection_limit=1");
  assert.equal(runtimeDbUrl("postgresql://u:p@localhost:5432/rgs", ""), "postgresql://u:p@localhost:5432/rgs");
});
