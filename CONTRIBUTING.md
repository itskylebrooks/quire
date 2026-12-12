# Contributing to Quire

Thanks for wanting to help. Quire is one person's project with a narrow idea of what it is, so
a short note before any larger change saves us both time: open an issue and say what you'd
like to do. Bug fixes, translations and small improvements can go straight to a pull request.

## What fits

[docs/spec.md](docs/spec.md) says what Quire does and [docs/decisions.md](docs/decisions.md)
why. Some things are settled and a pull request won't change them: no ads, no AI features, no
video, no ranking by what a reader did.

## Your contribution and its rights

Quire is open source under the AGPL-3.0 ([LICENSE](LICENSE)). Opening a pull request means you
agree to this:

- Your contribution is licensed under the AGPL-3.0, like the rest of Quire.
- You also grant Kyle Brooks, the copyright holder of Quire, a perpetual, irrevocable,
  worldwide, royalty-free right to use, copy, modify, publish and distribute your
  contribution, to sublicense it, and to license it under other terms as well. What was
  published under the AGPL stays available under it.
- You keep the copyright in what you wrote.
- The contribution is your own work, or you have the right to submit it under these terms, and
  it brings in no code under a license that conflicts with them.

If you can't agree to this, please open an issue describing the change instead of a pull
request.

## Working on the code

The README's [Getting started](README.md#getting-started) sets everything up locally. Before
opening a pull request:

- `pnpm check` passes (formatting, lint, types, unit tests, build), and the test layers that
  cover your change do too ([docs/testing.md](docs/testing.md)).
- Text in the interface, docs and comments is in American English; new interface text goes
  into all six message files ([docs/languages.md](docs/languages.md)).
- A choice that shapes the product gets a line in [docs/decisions.md](docs/decisions.md).

## Commits

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org):

```text
type(scope): what changed, in the imperative

Why it changed, when that isn't obvious. Wrapped at 100 columns.
```

- **Types:** `feat` (something new for people using Quire), `fix` (a bug), `docs`, `style`
  (formatting only), `refactor`, `perf`, `test`, `build` (dependencies, tooling), `ci`, `chore`.
- **Scope** (optional): the area, usually a folder under `src/features` or `db` for migrations,
  e.g. `feat(editor): heading buttons in the top bar`, `fix(db): keep three pins at most`.
- **Subject:** lowercase, no period, up to about 72 characters.
- **Breaking changes:** `feat(api)!: …`, with a `BREAKING CHANGE:` line in the body.
