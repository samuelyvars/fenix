// Registers the local Fenix server with Codex, keeping the rest of the user's settings.
// Usage: npm run mcp:install. The ChatGPT desktop app shares Codex's MCP configuration.

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { basename, delimiter, join, resolve } from "node:path";
import { SERVER_NAME } from "../packages/mcp/src/info.ts";

const server = resolve(import.meta.dirname, "../packages/mcp/src/server.ts");
const path = (process.env.PATH ?? "").split(delimiter).filter(Boolean);
const findOnPath = (name: string) => path.map((d) => resolve(d, name)).find(existsSync);
// Absolute paths since GUI apps do not inherit the user's shell PATH. Use a stable Node link when available.
const node = findOnPath("node") ?? process.execPath;
const codex = findOnPath("codex") ?? [
  join(homedir(), ".local/bin/codex"),
  "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex",
  "/Applications/Codex.app/Contents/Resources/codex",
].find(existsSync);

if (!codex) {
  console.error("Codex CLI not found. Install or update ChatGPT for Mac or install the Codex CLI.");
  process.exit(1);
}

const bundled = "/Applications/Fenix.app/Contents/MacOS/fenix-mcp";
const args = existsSync(bundled)
  ? ["mcp", "add", SERVER_NAME, "--env", `FENIX_DB=${join(homedir(), "Library/Application Support/fr.fenix.desktop/fenix.db")}`, "--", bundled]
  : ["mcp", "add", SERVER_NAME, "--", node, server];
const result = spawnSync(codex, args, { stdio: "inherit" });
if (result.error || result.status !== 0) {
  console.error(result.error?.message ?? "Could not register the Fenix MCP server.");
  process.exit(result.status ?? 1);
}

const registered = spawnSync(codex, ["mcp", "get", SERVER_NAME, "--json"], { encoding: "utf8" });
if (registered.status !== 0 || !JSON.parse(registered.stdout).enabled) {
  console.error("The Fenix MCP registration could not be verified.");
  process.exit(1);
}

// Clear the earlier lowercase registration if it points to Fenix's embedded or source server.
const legacy = spawnSync(codex, ["mcp", "get", "fenix", "--json"], { encoding: "utf8" });
if (legacy.status === 0) {
  const { transport } = JSON.parse(legacy.stdout);
  const isBundled = transport?.type === "stdio" && transport.command?.endsWith("/Fenix.app/Contents/MacOS/fenix-mcp");
  const isSource = transport?.type === "stdio" && basename(transport.command ?? "") === "node" &&
    transport.args?.length === 1 && transport.args[0].endsWith("/packages/mcp/src/server.ts");
  if (isBundled || isSource) {
    const removed = spawnSync(codex, ["mcp", "remove", "fenix"], { stdio: "inherit" });
    if (removed.status !== 0) {
      console.error("Fenix was registered, but the old lowercase MCP entry could not be removed.");
      process.exit(1);
    }
  }
}
console.log("Fenix is registered in Codex. Restart the MCP servers in ChatGPT desktop Settings, then start a local chat.");
