# tg-cloud-vault

Personal and family cloud storage web app backed by the Telegram Bot API.
See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [tasks/BACKLOG.md](tasks/BACKLOG.md).

## Check

Needs Node 22 (see `.nvmrc`) and pnpm (the version in `package.json`, via corepack).

```sh
corepack enable
pnpm install --frozen-lockfile
./scripts/check.sh
```

`check.sh` runs the secret boundary gate on `apps/web` and `packages/shared`, typecheck, lint, tests and the builds.

Tests need a real Postgres with pgvector. Set `TEST_DATABASE_URL` to a server whose user may create
databases, or leave it unset and the tests start a throwaway cluster from the local install
(Debian/Ubuntu: `postgresql-16-pgvector`; other layouts: set `PG_BIN` to the directory with `initdb`).
