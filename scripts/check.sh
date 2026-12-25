#!/usr/bin/env bash
# Everything that must pass before a push. Run `pnpm install --frozen-lockfile` first.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
export NEXT_TELEMETRY_DISABLED=1

./scripts/check-boundary.sh apps/web
./scripts/check-boundary.sh packages/shared
pnpm --filter @tgcv/shared build
pnpm run typecheck
pnpm run lint
pnpm test
pnpm --filter @tgcv/api build
pnpm --filter @tgcv/web build
