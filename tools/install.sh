#!/bin/bash
# Install the built xpi into the local Zotero profile (Zotero must be closed).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROFILE="$HOME/Library/Application Support/Zotero/Profiles/9x3rvg9b.default"
XPI="$ROOT/build/zotero-agent-mcp.xpi"

if pgrep -f "Zotero.app/Contents/MacOS" >/dev/null 2>&1; then
  echo "Zotero is running — quitting it first..."
  osascript -e 'quit app "Zotero"' || true
  for _ in $(seq 1 30); do
    pgrep -f "Zotero.app/Contents/MacOS" >/dev/null 2>&1 || break
    sleep 0.5
  done
  if pgrep -f "Zotero.app/Contents/MacOS" >/dev/null 2>&1; then
    echo "ERROR: Zotero did not exit cleanly within 15s" >&2
    exit 1
  fi
fi

cp "$XPI" "$PROFILE/extensions/zotero-agent-mcp@yjy.dev.xpi"

# Zotero 10/11 set extensions.startupScanScopes=0 by default; clear the cached
# app build/version lines so Zotero rescans extensions/ on next startup.
if [ -f "$PROFILE/prefs.js" ]; then
  PY="$(command -v python3 || command -v python || true)"
  if [ -n "$PY" ]; then
    "$PY" - "$PROFILE/prefs.js" <<'PYEOF'
import pathlib, sys
p = pathlib.Path(sys.argv[1])
lines = p.read_text(encoding="utf-8").splitlines(keepends=True)
filtered = [l for l in lines if "extensions.lastAppBuildId" not in l and "extensions.lastAppVersion" not in l]
if len(filtered) != len(lines):
    p.write_text("".join(filtered), encoding="utf-8")
PYEOF
  fi
fi

echo "Installed to $PROFILE/extensions/zotero-agent-mcp@yjy.dev.xpi"
