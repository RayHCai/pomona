# packages/pomona-release

This package builds and publishes the npm packages that deliver the `pomona`
binary. [CONTRIBUTING.md](../../CONTRIBUTING.md#how-the-npm-package-works)
explains how they work; these are the rules that are easy to get wrong.

## Two runtimes

- `scripts/` and `test/` run in this repository, on Node 22.18 or later; CI uses
  the version in `.nvmrc`. Node runs the TypeScript directly, with no build
  step.
- `src/npm/` runs on users' machines. esbuild bundles it, together with
  `src/platform.ts`, into CommonJS for Node 18, the oldest version the published
  package accepts. That code must work on Node 18: use `__dirname` and
  `__filename` rather than `import.meta`, and no APIs added after Node 18. Keep
  it free of dependencies, because where the launcher stays in place it starts
  before every `pomona` call.
- Node strips the types without compiling anything, so only erasable syntax
  works: no `enum`, `namespace` or constructor parameter properties,
  `import type` for type-only imports, and `.ts` extensions in relative imports.

## Rules

- The launcher (`src/npm/launcher.ts`) stays in place wherever postinstall
  can't replace it: on Windows, under Yarn, and when install scripts are
  blocked. It must print nothing of its own on success, pass arguments through
  unchanged, and exit the way the binary did, signals included.
- Postinstall (`src/npm/install.ts`) is only an optimization and must never
  fail the install: on any error it warns and keeps the launcher.
- `scripts/build-npm.ts` generates the published `package.json` files into
  `dist/`. They are never committed: change the generator, not its output.
- The version comes from `[workspace.package]` in the root `Cargo.toml`. Don't
  add it to any file in this package.
- `scripts/upload-npm.ts` publishes for real unless it gets `--dry-run`. Only
  the Release workflow runs it for real.

## Tests

Run them from the repository root with `npm test -w pomona-release`, and add
cases to `test/build-npm.test.ts`. They use `node:test` and a shell script in
place of the binary, so they need a Unix shell. Start Node through the file's
`node()` helper, which keeps the developer's `POMONA_BINARY` and
`npm_config_user_agent` out of the tests.
