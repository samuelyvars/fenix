#!/bin/bash
# Builds the release app and installs it in /Applications (or the folder in INSTALL_DIR).
# Usage: npm run app:install
set -euo pipefail
cd "$(dirname "$0")/.."

NAME="Fenix.app"
DEST="${INSTALL_DIR:-/Applications}"
BUILT="apps/desktop/src-tauri/target/release/bundle/macos/$NAME"

npm run tauri -w @fenix/desktop -- build --bundles app
[ -d "$BUILT" ] || { echo "Build not found: $BUILT" >&2; exit 1; }

# Quit the running copy (only its windows close otherwise: it stays in the menu bar).
PIDS="$(pgrep -f 'Garmin \+\.app/Contents/MacOS/fenix' || true)"
if [ -n "$PIDS" ]; then
  kill $PIDS
  for _ in $(seq 1 20); do pgrep -f 'Garmin \+\.app/Contents/MacOS/fenix' >/dev/null || break; sleep 0.25; done
fi

# Copy next to the old one, then swap, so a failed copy leaves the old app in place.
rm -rf "$DEST/.$NAME.new"
ditto "$BUILT" "$DEST/.$NAME.new"
rm -rf "${DEST:?}/$NAME"
mv "$DEST/.$NAME.new" "$DEST/$NAME"
open "$DEST/$NAME"
echo "Installed in $DEST/$NAME"
