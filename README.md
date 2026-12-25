# tg-cloud-vault

Personal and family cloud storage web app backed by the Telegram Bot API.
See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [tasks/BACKLOG.md](tasks/BACKLOG.md).

## Check

Needs Node 22 (see `.nvmrc`).

```sh
npm ci
./scripts/check.sh
```

`check.sh` runs the secret boundary gate on `apps/web` and `packages/shared`, typecheck, lint, tests and the builds.
