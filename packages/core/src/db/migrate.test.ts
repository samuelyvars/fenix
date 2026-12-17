import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb, writeAll } from "./driver.ts";
import { plannedSession } from "./schema.ts";
import { migrate, pendingMigrations, schemaVersion, tableCounts } from "./migrate.ts";
import { nodeSqliteDriver } from "./node-driver.ts";
import { getSetting, setSetting, deleteSetting } from "./settings.ts";

test("migrations are applied only once", async () => {
  const driver = nodeSqliteDriver(":memory:");
  const first = await migrate(driver);
  assert.ok(first.length >= 1);
  assert.deepEqual(await migrate(driver), []);
  assert.equal(await schemaVersion(driver), first.at(-1));
  const tables = (await tableCounts(driver)).map((t) => t.table);
  for (const t of ["settings", "sync_state", "raw_payload"]) assert.ok(tables.includes(t), `missing table ${t}`);
  assert.ok(!tables.includes("__migrations"));
  driver.close();
});

test("pending migrations: null on an empty database, then what is left to apply", async () => {
  const driver = nodeSqliteDriver(":memory:");
  const step = (id: string) => ({ id, statements: [`CREATE TABLE t_${id} (x INTEGER)`] });
  assert.equal(await pendingMigrations(driver, [step("a")]), null);
  await migrate(driver, [step("a")]);
  assert.deepEqual(await pendingMigrations(driver, [step("a")]), []);
  assert.deepEqual(await pendingMigrations(driver, [step("a"), step("b")]), ["b"]);
  driver.close();
});

test("reading / writing settings", async () => {
  const driver = nodeSqliteDriver(":memory:");
  await migrate(driver);
  const db = createDb(driver);
  assert.equal(await getSetting(db, "apiKeyExpiresOn"), null);
  await setSetting(db, "apiKeyExpiresOn", "2027-12-11");
  await setSetting(db, "apiKeyExpiresOn", "2027-12-12");
  assert.equal(await getSetting(db, "apiKeyExpiresOn"), "2027-12-12");
  await setSetting(db, "lastConnectionCheck", { at: "2026-12-11T15:00:00Z", ok: true, message: "OK" });
  assert.deepEqual(await getSetting(db, "lastConnectionCheck"), { at: "2026-12-11T15:00:00Z", ok: true, message: "OK" });
  await deleteSetting(db, "apiKeyExpiresOn");
  assert.equal(await getSetting(db, "apiKeyExpiresOn"), null);
  driver.close();
});

test("writes in a batch go in together, or not at all", async () => {
  const driver = nodeSqliteDriver(":memory:");
  await migrate(driver);
  const db = createDb(driver);
  const session = (id: number) => ({ id, date: "2026-06-30", kind: "easy" as const, sport: "road" as const, title: `Run ${id}` });
  await writeAll(db, [db.insert(plannedSession).values(session(1)), db.insert(plannedSession).values(session(2))]);
  await assert.rejects(writeAll(db, [db.delete(plannedSession), db.insert(plannedSession).values(session(3)), db.insert(plannedSession).values(session(3))]));
  assert.deepEqual((await db.select().from(plannedSession)).map((s) => s.id), [1, 2], "the failed batch left nothing behind");
  await writeAll(db, []);
});
