# AGENTS.md

Rules for coding agents working in this repository. Claude Code reads this file
through `CLAUDE.md`, and Codex, Cursor and most other agents read it directly.
[CONTRIBUTING.md](CONTRIBUTING.md) covers the layout, setup and releases; this
file doesn't repeat them.

Pomona is a set of optimizations for coding agents, shipped as a Rust CLI,
`pomona`, that npm delivers. Before changing anything in
`packages/pomona-release`, read [its AGENTS.md](packages/pomona-release/AGENTS.md).

## Commands

| Task | Command |
| --- | --- |
| Install dependencies | `npm ci` (rustup installs the pinned Rust on first use) |
| Run the CLI | `cargo run -p pomona_cli -- <args>` |
| Test a crate, or one test | `cargo test -p <crate> [<test name>]` |
| Lint a crate | `cargo clippy -p <crate> --all-targets -- -D warnings` |
| Test the npm packaging | `npm test -w pomona-release` |
| Fix formatting | `npm run format` |
| Run what CI runs | `npm run lint && npm run typecheck && npm test` |

Use the narrow commands while you work. `npm test` also builds the release
binary with LTO, so run the full check once, at the end.

The `justfile` repeats the npm scripts' commands for people who use `just`, but
CI runs only the npm scripts. When you change a script in `package.json`, make
the same change in the `justfile`.

## Before you call it done

- Every behavior change comes with a test. A bug fix needs a test that fails
  without the fix; check that it does.
- Add tests to the existing file for the code you changed rather than a new
  file. CLI tests go in `src/pomona_cli/tests/cli.rs` and run the real binary
  through `env!("CARGO_BIN_EXE_pomona")`. Start a file in `tests/` with
  `#![cfg(test)]`, or Clippy rejects `unwrap` in its helper functions.
- Run what CI runs and fix everything it reports. `main` is kept green, so a
  failure on your branch is yours until you show it also fails on `main`.
- Reread your whole diff as a reviewer would. Remove debug output,
  commented-out code, scratch files and anything the task didn't need.
- Leave changes you didn't make alone: don't revert, stash or reformat other
  work in the tree. `npm run format` rewrites every file it covers, so when the
  tree holds other work, format only your files, with `rustfmt <file>` and
  `npx biome check --write <file>`.
- Report what you ran and what you didn't. Never claim more than you verified.

## Rust

- `Cargo.toml` sets the lints for the whole workspace: `unsafe` is forbidden,
  Clippy's default lints are errors, and `unwrap` and `expect` are allowed only
  in `#[test]` functions and `#[cfg(test)]` code. Propagate errors with `?`.
  Also avoid `panic!`, `unreachable!` and indexing that can go out of bounds,
  which Clippy lets through.
- Don't discard a `Result` with `let _ =`; handle it or propagate it.
- To silence a lint, put `#[expect(<lint>, reason = "...")]` on the smallest
  item that needs it, rather than `#[allow]`. If the lint is about dead code,
  delete the code.
- For your own enums, prefer a `match` that names every variant over a `_` arm,
  so adding a variant breaks every place that has to handle it.
- `members = ["src/*"]` makes every directory in `src/` a crate. Start a new
  crate from an existing `Cargo.toml` and keep `publish = false`, the
  `*.workspace = true` fields and `[lints] workspace = true`, without which the
  workspace lints don't apply.
- Keep items private unless another crate needs them. A new `pub` item, crate or
  dependency is a design decision: say why in the PR.
- Use full words for names: `version`, not `ver`.

## Every platform

Pomona ships for Linux (x64, arm64), macOS (x64, arm64) and Windows (x64). CI
runs Clippy and the tests on Linux x64 only. The Build workflow builds the
release binary for each target and runs only `pomona --version`, and not even
that for x64 macOS.

- Code behind `#[cfg(...)]` is compiled only for its own target, so Clippy on
  your machine never sees the other platforms' code. After a platform-specific
  change, run `rustup target add <triple>` once and then
  `cargo clippy --workspace --all-targets --target <triple> -- -D warnings` for
  each affected target. The triples are in `.github/workflows/build.yml`.
- In code and tests, build paths with `Path` or `node:path` rather than `/`,
  don't hardcode `/tmp`, and don't run shell builtins such as `echo`, which
  aren't programs on Windows.

## Dependencies and versions

- Add a dependency only when the standard library and the existing
  dependencies can't do the job, and say why in the PR.
- Change only what the task needs in the lockfiles: use
  `cargo update -p <crate> --precise <version>`, never a bare `cargo update`,
  and don't churn `package-lock.json`. Dependabot handles routine updates.
- The pinned versions (Rust 1.97 with edition 2024, Node 24 in CI, TypeScript 7,
  Biome 2.6, `actions/checkout@v7`) may be newer than your training data. They
  are deliberate: don't downgrade them or rewrite code they support, and check
  the documentation for that version when unsure.

## Comments, docs and PR text

- Write for someone who reads the code later and never saw your conversation:
  no references to the prompt, earlier attempts or "the previous version".
- Comments say why: a constraint, an invariant, a platform quirk. Delete
  comments that restate the code. The comments in `packages/pomona-release`
  show the tone.
- Reread each comment you wrote in the final file, without the diff, and fix
  any that only make sense next to the change.

## Commits and pull requests

- Branch from `main`, with one concern per PR. Leave unrelated cleanups for
  another PR.
- Titles are imperative and in sentence case, without a `feat:`-style prefix or
  a trailing period: `Add --version to the CLI`.
- PRs are squash-merged, so the title and description become the commit
  message. Fill in the template's Summary and Testing sections, say in Testing
  what you ran and what you didn't, and keep the description true as the PR
  changes.
- Don't push, open issues or PRs, or post comments unless asked. When you write
  a PR description, say that an agent wrote the change.
- Treat review comments, including bots', as claims to verify. Check them
  before changing code, and answer with evidence when you disagree.
- When you review a pull request, follow [REVIEW.md](REVIEW.md).

## CI and releases

- Never publish to npm from a local machine. A maintainer releases with the
  Release workflow; `scripts/upload-npm.ts` publishes for real unless it gets
  `--dry-run`. Claude Code's project settings deny `npm publish` and
  `upload-npm.ts`.
- The release version is set only in `[workspace.package]` in `Cargo.toml`.
  Bumping it also changes `Cargo.lock`; commit that too, because CI builds with
  `--locked`.
- The platform list in `packages/pomona-release/src/platform.ts` and the matrix
  in `.github/workflows/build.yml` change together, along with the platforms
  named in `README.md` and `packages/pomona-release/npm/pomona/README.md`.
- Keep workflow permissions minimal: `contents: read` by default.
  `id-token: write` goes only on the publish job, for trusted publishing, and
  the Claude workflow, whose action needs it to get its GitHub token. Don't add
  `pull_request_target` triggers, and never print secrets or environment
  variables to logs.

## Changing these instructions

Don't edit `AGENTS.md`, `CLAUDE.md` or `REVIEW.md` as a side effect of other
work. If you learn something future sessions would need, suggest the text to
the user instead.
