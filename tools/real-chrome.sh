#!/bin/sh
# Opens real Google Chrome with the repo's dedicated test profile and a local-only
# DevTools port, so Playwright can drive it (see docs/browser-auth.md).
# Usage: tools/real-chrome.sh [url ...]
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROFILE="$ROOT/profiles/chrome-test"
PORT="${REAL_CHROME_PORT:-9222}"

if curl -s "http://127.0.0.1:$PORT/json/version" >/dev/null 2>&1; then
  echo "Test Chrome already running on port $PORT."
  exit 0
fi
mkdir -p "$PROFILE"
chmod 700 "$PROFILE"
open -na "Google Chrome" --args \
  --user-data-dir="$PROFILE" \
  --remote-debugging-address=127.0.0.1 \
  --remote-debugging-port="$PORT" \
  --no-first-run --no-default-browser-check \
  "$@"
for _ in 1 2 3 4 5 6 7 8 9 10; do
  if curl -s "http://127.0.0.1:$PORT/json/version" >/dev/null 2>&1; then
    echo "Test Chrome ready on port $PORT (profile: profiles/chrome-test)."
    exit 0
  fi
  sleep 1
done
echo "Chrome started but port $PORT isn't answering." >&2
exit 1
