#!/bin/bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${PORT:-3456}"
URL="http://localhost:${PORT}"

if command -v xdg-open >/dev/null 2>&1; then
    (sleep 1 && xdg-open "$URL" >/dev/null 2>&1) &
elif command -v open >/dev/null 2>&1; then
    (sleep 1 && open "$URL" >/dev/null 2>&1) &
fi

exec node "${SCRIPT_DIR}/server.js"

