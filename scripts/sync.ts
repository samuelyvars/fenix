// Runs the health sync from the command line, outside the app.
// Same engine as the app (packages/core/src/sync); key read from ~/.config/garmin/connect-personal-api-key,
// token cached in .cache/token.jwt.
//
// Run: node scripts/sync.ts [path/to/database.db]
// Default database: the app's (~/Library/Application Support/fr.fenix.desktop/fenix.db).

import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { count } from "drizzle-orm";
import { createDb, createGarminClient, getSyncStates, migrate, runSync, schema } from "@fenix/core";
import { nodeSqliteDriver } from "@fenix/core/db/node";

const dbPath = process.argv[2] ?? join(homedir(), "Library/Application Support/fr.fenix.desktop/fenix.db");
const KEY_FILE = join(homedir(), ".config/garmin/connect-personal-api-key");
const TOKEN_FILE = ".cache/token.jwt";

const driver = nodeSqliteDriver(dbPath);
await migrate(driver);
const db = createDb(driver);

const client = createGarminClient({
  fetch: (url, init) => fetch(url, init),
  getApiKey: async () => readFileSync(KEY_FILE, "utf8"),
  tokenStore: {
    load: async () => (existsSync(TOKEN_FILE) ? readFileSync(TOKEN_FILE, "utf8").trim() || null : null),
    save: async (token) => {
      mkdirSync(".cache", { recursive: true, mode: 0o700 });
      writeFileSync(TOKEN_FILE, token, { mode: 0o600 });
      chmodSync(TOKEN_FILE, 0o600);
    },
  },
});

console.log(`Database: ${dbPath}`);
const t0 = Date.now();
const result = await runSync({
  db,
  client,
  onProgress: (p) => console.log(`${String(p.requests + 1).padStart(3)}  ${p.label.padEnd(18)} ${p.phase.padEnd(8)} ${p.start} → ${p.end}`),
});
console.log(`\nDone in ${Math.round((Date.now() - t0) / 1000)} s, ${result.requests} requests. History starts on ${result.historyStart}.`);
console.log("Rows written:", result.rows);
for (const [name, table] of Object.entries({ daily_summary: schema.dailySummary, sleep: schema.sleep, hrv: schema.hrv, body_battery: schema.bodyBattery, vo2max: schema.vo2max }))
  console.log(`  ${name.padEnd(14)} ${(await db.select({ n: count() }).from(table))[0]!.n} rows`);
console.table(await getSyncStates(db));
driver.close();
