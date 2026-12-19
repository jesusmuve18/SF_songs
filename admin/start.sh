#!/bin/bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${PORT:-3456}"
URL="http://localhost:${PORT}"

# Sincronizar cambios hechos desde el móvil (silencioso si no hay conexión)
git -C "${SCRIPT_DIR}/.." pull --rebase --autostash >/dev/null 2>&1 || true

if command -v xdg-open >/dev/null 2>&1; then
    (sleep 1 && xdg-open "$URL" >/dev/null 2>&1) &
elif command -v open >/dev/null 2>&1; then
    (sleep 1 && open "$URL" >/dev/null 2>&1) &
fi

exec node "${SCRIPT_DIR}/server.js"

