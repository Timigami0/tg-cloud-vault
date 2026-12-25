# Repo rules

- Tasks come from `tasks/BACKLOG.md`.
- One branch per task, or per small batch of related tasks.
- Tests first.
- Use pnpm (`pnpm install --frozen-lockfile`), never npm or yarn.
- Run `./scripts/check.sh` before every push.
- Merge only after green CI. Use merge commits. Never rebase, never force-push, never push to main.
- No secrets in the repo. `apps/web` never holds server secrets.
- Update `docs/FEATURE_MAP.md` with each feature.
- New dependencies and design changes need the owner's (timigami0) approval.
- A task counts as done only with evidence: the test name plus the command or CI run that passed.
