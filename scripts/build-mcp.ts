// Build a standalone local MCP executable for the Mac app. The official Node runtime is bundled
// into the executable so the installed app does not depend on Homebrew, a checkout or Node on PATH.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { build } from "esbuild";

const version = "26.15.0";
const root = resolve(import.meta.dirname, "..");
if (process.platform !== "darwin") {
  console.log("Bundled MCP is currently built for macOS only.");
  process.exit(0);
}
const builds = {
  arm64: { target: "aarch64-apple-darwin", sha256: "6de622de10ad1bd66a25d6d5d9cef09aafc9b9985a79e83dfa0d52f0c93be406" },
  x64: { target: "x86_64-apple-darwin", sha256: "4cb7bb2d4757f21159359588d340a77df31c6055af4948e0891de910474f7f06" },
} as const;
const architecture = process.arch as keyof typeof builds;
const platform = builds[architecture];
if (!platform) throw Error(`Unsupported Mac architecture: ${process.arch}`);
const cache = join(root, ".cache", "mcp-build", `node-${version}-${architecture}`);
const binaryDir = join(root, "apps/desktop/src-tauri/binaries");
const binary = join(binaryDir, `fenix-mcp-${platform.target}`);
mkdirSync(cache, { recursive: true });
mkdirSync(binaryDir, { recursive: true });
const dist = `node-v${version}-darwin-${architecture}`;
const archive = join(cache, `${dist}.tar.gz`);
const node = join(cache, dist, "bin", "node");
const run = (command: string, args: string[]) => execFileSync(command, args, { stdio: "inherit" });
if (!existsSync(archive) || createHash("sha256").update(readFileSync(archive)).digest("hex") !== platform.sha256) {
  const temporary = `${archive}.download`;
  run("curl", ["-fsSL", "--retry", "2", `https://nodejs.org/dist/v${version}/${dist}.tar.gz`, "-o", temporary]);
  if (createHash("sha256").update(readFileSync(temporary)).digest("hex") !== platform.sha256) throw Error("Official Node archive checksum mismatch.");
  renameSync(temporary, archive);
}
if (!existsSync(node)) run("tar", ["-xzf", archive, "-C", cache, `${dist}/bin/node`]);
const bundle = join(cache, "server.cjs");
await build({ entryPoints: [join(root, "packages/mcp/src/server.ts")], outfile: bundle, bundle: true, platform: "node", format: "cjs", target: "node26", logLevel: "warning" });
const config = join(cache, "sea.json");
writeFileSync(config, JSON.stringify({ main: bundle, output: binary, disableExperimentalSEAWarning: true, useCodeCache: false, execArgvExtension: "none" }));
run(node, ["--build-sea", config]);
run("codesign", ["--force", "--sign", "-", binary]);
console.log(`Built ${binary}`);
