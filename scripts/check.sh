#!/usr/bin/env bash
# Everything that must pass before a push. Run `npm ci` first.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
export NEXT_TELEMETRY_DISABLED=1

./scripts/check-boundary.sh
npm run build -w @tgcv/shared
npm run typecheck
npm run lint
npm test
npm run build -w @tgcv/api
npm run build -w @tgcv/web
