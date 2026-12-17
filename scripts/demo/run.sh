#!/usr/bin/env bash
# Demo app: a separate build ("Fenix Demo", fr.fenix.test) with a fictional runner, in its own home
# folder (.demo/), never synced with Garmin. Claude's messages come from scripts/demo/claude:
# Settings → "Write now" fills them in. Use it to check a change on screen or take screenshots.
#   npm run demo            build, seed, open
#   npm run demo -- keep    seed again and open the last build
set -euo pipefail
cd "$(dirname "$0")/../.."
ROOT="$PWD"
HOME_DIR="$ROOT/.demo"
DATA="$HOME_DIR/Library/Application Support/fr.fenix.test"
APP="$ROOT/apps/desktop/src-tauri/target/debug/bundle/macos/Fenix Demo.app/Contents/MacOS/fenix"

if [ "${1:-}" != keep ]; then
  VITE_DEMO=1 npm run tauri -w @fenix/desktop -- build --debug --bundles app --config "$ROOT/scripts/demo/tauri.demo.json"
fi
pkill -f "$APP" 2>/dev/null || true

mkdir -p "$DATA" "$HOME_DIR/.local/bin"
rm -f "$DATA"/fenix.db*
ln -sf "$ROOT/scripts/demo/claude" "$HOME_DIR/.local/bin/claude"
node scripts/demo/seed.ts "$DATA/fenix.db"

HOME="$HOME_DIR" "$APP" > "$HOME_DIR/app.log" 2>&1 &
echo "Fenix Demo is running (pid $!). Log: .demo/app.log"
