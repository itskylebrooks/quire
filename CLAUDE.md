# Working on Quire

- **Commits:** Conventional Commits, as in CONTRIBUTING.md's "Commits" section:
  `type(scope): imperative summary` (feat, fix, docs, style, refactor, perf, test, build, ci,
  chore), a body that says why when it isn't obvious.
- **Language:** American English in the interface, docs and code comments.
- **Product and reasons:** `docs/spec.md` says what Quire does, `docs/decisions.md` why; add to
  the decisions log when a choice is made.
- **Where things go:** `docs/architecture.md` (what each feature folder holds, the file names
  that always mean the same thing, which Supabase client runs as whom).
- **Checks before committing:** `pnpm check` (format, lint, types, unit tests, build) and the
  test layers in `docs/testing.md`. Don't run `pnpm build` while `pnpm dev` is running: they
  share `.next`.
