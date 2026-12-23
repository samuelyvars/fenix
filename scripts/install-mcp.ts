// Registers the local Fenix server in Claude Desktop's configuration (macOS), keeping everything else.
// Usage: npm run mcp:install. Restart Claude Desktop afterwards.

import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, delimiter, dirname, join, resolve } from "node:path";
import { SERVER_NAME } from "../packages/mcp/src/info.ts";

type Entry = { command?: string; args?: string[]; env?: Record<string, string> };

if (process.platform === "win32") {
  console.error("On Windows, connect Claude Desktop from Fenix: Settings, Fenix MCP.");
  process.exit(1);
}

const config = join(homedir(), "Library/Application Support/Claude/claude_desktop_config.json");
const server = resolve(import.meta.dirname, "../packages/mcp/src/server.ts");
const bundled = "/Applications/Fenix.app/Contents/MacOS/fenix-mcp";
// An absolute path, since GUI apps do not inherit the shell's PATH. Use a stable Node link when available.
const node = (process.env.PATH ?? "").split(delimiter).filter(Boolean).map((d) => resolve(d, "node")).find(existsSync) ?? process.execPath;

const entry: Entry = existsSync(bundled)
  ? { command: bundled, args: [], env: { FENIX_DB: join(homedir(), "Library/Application Support/fr.fenix.desktop/fenix.db") } }
  : { command: node, args: [server] };

/** Whether an entry points to Fenix's embedded or source server. */
const isOurs = (e: Entry) =>
  !!e.command?.endsWith("/Fenix.app/Contents/MacOS/fenix-mcp") ||
  (basename(e.command ?? "") === "node" && e.args?.length === 1 && e.args[0]!.endsWith("/packages/mcp/src/server.ts"));

const data = existsSync(config) ? JSON.parse(readFileSync(config, "utf8")) : {};
const servers: Record<string, Entry> = (data.mcpServers ??= {});
if (servers[SERVER_NAME] && !isOurs(servers[SERVER_NAME])) {
  console.error(`An unrelated Claude MCP server already uses the name ${SERVER_NAME}. Rename it first.`);
  process.exit(1);
}
if (existsSync(config)) {
  const backup = `${config}.${new Date().toISOString().replace(/[:.]/g, "-")}.bak`;
  copyFileSync(config, backup);
  console.log(`Backup: ${backup}`);
}
servers[SERVER_NAME] = entry;
// Clear the earlier lowercase registration.
if (servers.fenix && isOurs(servers.fenix)) delete servers.fenix;
mkdirSync(dirname(config), { recursive: true });
writeFileSync(config, `${JSON.stringify(data, null, 2)}\n`);
console.log(`${SERVER_NAME} is registered in Claude Desktop. Quit and reopen Claude to load it.`);
