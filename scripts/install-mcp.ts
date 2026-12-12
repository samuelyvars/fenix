// Adds the Fenix MCP server to Claude Desktop's configuration (macOS), keeping everything else.
// Usage: npm run mcp:install. Restart Claude Desktop afterwards.

import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

/** Name shown in Claude. */
const NAME = "Fenix";

const config = join(homedir(), "Library/Application Support/Claude/claude_desktop_config.json");
const server = resolve(import.meta.dirname, "../packages/mcp/src/server.ts");

const data = existsSync(config) ? JSON.parse(readFileSync(config, "utf8")) : {};
if (existsSync(config)) {
  const backup = `${config}.${new Date().toISOString().replace(/[:.]/g, "-")}.bak`;
  copyFileSync(config, backup);
  console.log(`Backup: ${backup}`);
}
data.mcpServers ??= {};
// An absolute path to Node, since Claude Desktop does not see the shell's PATH. The first `node` on the PATH
// (a stable link such as /opt/homebrew/bin/node) rather than process.execPath, which points into a versioned
// folder that disappears when Node is upgraded.
const node = (process.env.PATH ?? "").split(":").map((d) => join(d, "node")).find((p) => existsSync(p)) ?? process.execPath;
delete data.mcpServers["fenix"]; // former name
data.mcpServers[NAME] = { command: node, args: [server] };
writeFileSync(config, `${JSON.stringify(data, null, 2)}\n`);
console.log(`Added "${NAME}" to ${config}:\n  ${node} ${server}\nRestart Claude Desktop to load it.`);
