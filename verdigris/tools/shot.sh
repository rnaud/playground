#!/bin/bash
# Composited screenshot of a page with GPU WebGL (headless Chrome, ANGLE Metal).
# Usage: tools/shot.sh <url> <out.png> [width=1280] [height=720] [wait_ms=4000]
# Serve the repo root first on your own port, e.g. from the repo root:
#   python3 -m http.server 8130   (run in background)
# then url http://localhost:8130/verdigris/?...
URL="$1"; OUT="$2"; W="${3:-1280}"; H="${4:-720}"; WAIT="${5:-4000}"
PROFILE=$(mktemp -d)
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --use-angle=metal \
  --hide-scrollbars --mute-audio --no-first-run --user-data-dir="$PROFILE" \
  --window-size="$W,$H" --virtual-time-budget="$WAIT" \
  --screenshot="$OUT" "$URL" 2>/dev/null
rm -rf "$PROFILE"
ls -la "$OUT" 2>/dev/null || echo "screenshot failed"
