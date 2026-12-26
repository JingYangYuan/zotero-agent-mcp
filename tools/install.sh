#!/bin/bash
# Install the unified zotero-agent-zotero.xpi into the local Zotero profile.
# Installs as zotero-agent-mcp@yjy.dev.xpi (preserving existing prefs/upgrade identity)
# and removes the legacy standalone agent-zotero@yjy.dev.xpi if present.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROFILE="$HOME/Library/Application Support/Zotero/Profiles/9x3rvg9b.default"
XPI="$ROOT/build/zotero-agent-zotero.xpi"

if [ ! -f "$XPI" ]; then
  echo "ERROR: $XPI not found — run 'bash tools/build.sh' first" >&2
  exit 1
fi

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
if [ -f "$PROFILE/extensions/agent-zotero@yjy.dev.xpi" ]; then
  rm -f "$PROFILE/extensions/agent-zotero@yjy.dev.xpi"
  echo "Removed legacy standalone $PROFILE/extensions/agent-zotero@yjy.dev.xpi"
fi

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

NO_LAUNCH=0
if [ "${1:-}" = "--no-launch" ]; then
  NO_LAUNCH=1
fi
echo "Installed unified plugin to $PROFILE/extensions/zotero-agent-mcp@yjy.dev.xpi"
if command -v shasum >/dev/null 2>&1; then
  echo "SHA256 src: $(shasum -a 256 "$XPI" | awk '{print $1}')"
  echo "SHA256 dst: $(shasum -a 256 "$PROFILE/extensions/zotero-agent-mcp@yjy.dev.xpi" | awk '{print $1}')"
fi
if [ "$NO_LAUNCH" -eq 0 ] && command -v open >/dev/null 2>&1; then
  open -a Zotero || true
  echo "Launched Zotero."
fi
