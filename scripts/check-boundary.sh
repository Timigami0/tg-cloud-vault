#!/usr/bin/env bash
# Fails if a server-only secret name appears in the web app.
# Usage: check-boundary.sh [dir]  (default: apps/web)
# Exit: 0 clean, 1 hit, 2 directory missing or scan error.
# Prints file:line only, never the matched line.
set -euo pipefail

dir="${1:-apps/web}"

if [[ ! -d "$dir" ]]; then
  echo "boundary: directory not found: $dir" >&2
  exit 2
fi

matches="$(mktemp)"
trap 'rm -f "$matches"' EXIT

status=0
grep -Rna --null \
  --exclude-dir=node_modules --exclude-dir=.next \
  -e TELEGRAM_BOT_TOKEN -e R2_SECRET_ACCESS_KEY -e DATABASE_URL \
  -e APP_PASSCODE -e SESSION_SECRET \
  -- "$dir" >"$matches" || status=$?

if [[ $status -gt 1 ]]; then
  echo "boundary: scan failed for $dir" >&2
  exit 2
fi

if [[ $status -eq 0 ]]; then
  echo "boundary: server secret name found in $dir:" >&2
  while IFS= read -r -d '' file && IFS= read -r rest; do
    echo "  $file:${rest%%:*}" >&2
  done <"$matches"
  exit 1
fi

echo "boundary: $dir is clean"
