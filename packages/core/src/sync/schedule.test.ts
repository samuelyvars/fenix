import { test } from "node:test";
import assert from "node:assert/strict";
import { syncDue } from "./schedule.ts";

const MIN = 60_000;

test("sync is due every 30 minutes, 5 after a failure", () => {
  const now = 1_000 * MIN;
  assert.equal(syncDue(now, null, true), true);
  assert.equal(syncDue(now, now - 29 * MIN, true), false);
  assert.equal(syncDue(now, now - 30 * MIN, true), true);
  assert.equal(syncDue(now, now - 4 * MIN, false), false);
  assert.equal(syncDue(now, now - 5 * MIN, false), true);
  assert.equal(syncDue(now, now - 8 * 60 * MIN, true), true); // after a night asleep
  assert.equal(syncDue(now, now + 60 * MIN, true), true); // clock set back
});
