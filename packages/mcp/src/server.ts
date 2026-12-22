#!/usr/bin/env node
// Fenix MCP server for ChatGPT desktop (stdio).
// Reads the app's database; writes only the plan (planned sessions, goal races).
// Database: the app's (macOS), or FENIX_DB.

import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createDb, localToday, newerSchema, pendingMigrations } from "@fenix/core";
import { nodeSqliteDriver } from "@fenix/core/db/node";
import { INSTRUCTIONS, SERVER_NAME, SERVER_TITLE, SERVER_VERSION } from "./info.ts";
import { registerTools } from "./tools.ts";

async function main() {
  const path = process.env.FENIX_DB ?? join(homedir(), "Library/Application Support/fr.fenix.desktop/fenix.db");
  if (!existsSync(path)) {
    // stdout belongs to the protocol: messages go to stderr (ChatGPT desktop shows it in its MCP logs).
    console.error(`Fenix database not found at ${path}. Open the Fenix app once, or set FENIX_DB.`);
    process.exit(1);
  }

  const driver = nodeSqliteDriver(path);
  // Only the app changes the schema: it makes a backup first.
  const pending = await pendingMigrations(driver);
  if (pending === null || pending.length) {
    console.error("The Fenix database is not up to date with this version. Open the Fenix app once, then try again.");
    process.exit(1);
  }
  const server = new McpServer({ name: SERVER_NAME, title: SERVER_TITLE, version: SERVER_VERSION }, { instructions: INSTRUCTIONS });
  // ChatGPT desktop keeps this process running: if the app is updated and changes the schema meanwhile, the
  // old code would misread the new tables. It then answers with this until it is restarted.
  const check = async () => {
    if (await newerSchema(driver)) throw new Error("Fenix was updated since ChatGPT desktop started this server: quit and reopen ChatGPT desktop.");
  };
  registerTools(server, createDb(driver), { today: () => localToday(), check });
  await server.connect(new StdioServerTransport());
  console.error(`Fenix MCP server ready (${path})`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
