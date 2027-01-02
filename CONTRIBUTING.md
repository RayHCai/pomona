# Contributing

1. Open an issue for bugs or feature requests.
2. Branch from `main`, open a PR, keep it small.
3. PRs are squash-merged once CI passes and review threads are resolved.

## Layout

| Path | What it is |
| --- | --- |
| `src/pomona_cli` | The `pomona` binary |
| `src/pomona_core` | Data layer (empty) |
| `src/pomona_bench` | `cargo bench` benchmarks (empty) |
| `packages/pomona-release` | Builds and publishes the npm packages |
| `packages/pomona-benchmarks` | `just bench` suites, runner and recordings |
| `packages/pomona-testing` | Fixtures, workspaces and measurement shared by benchmarks and evals |
| `packages/pomona-utils` | Helpers shared by the TypeScript packages, and the list of supported platforms |

## Development

You need [rustup](https://rustup.rs) and Node 22.18 or later. rustup picks up the
pinned toolchain from `rust-toolchain.toml`.

```sh
npm install
npm run build      # release binary in target/release/pomona
npm test           # Rust and npm packaging tests
npm run lint
npm run format
npm run typecheck
```

If you have [just](https://github.com/casey/just), `just` lists the same commands plus
`just ci`.

`just bench` (or `npm run bench --`) runs benchmark suites. See
[packages/pomona-benchmarks](packages/pomona-benchmarks/README.md).

## How the npm package works

The CLI is a Rust binary, and npm only delivers it. `pomona` has one optional
dependency per platform, `@pomona/pomona-<os>-<cpu>`, and npm installs the one that
matches. The Linux binaries are static musl builds, which also run on glibc systems.

`bin/pomona` starts out as a small JS launcher, so `npx pomona` works where install
scripts are blocked. When the postinstall script does run, it replaces the launcher
with the binary, which avoids starting Node on every call. Windows and Yarn keep the
launcher, because they run it through `node`. `POMONA_BINARY` makes the launcher run
another binary.

The published `package.json` files are generated and never committed.

## Releasing

Bump `version` in `Cargo.toml`, merge, then run the Release workflow. It is a dry run
unless you turn that off.

Each npm package needs a trusted publisher that points to this repository,
`release.yml` and the `release` environment, with direct `npm publish` allowed. npm
only accepts one for a package that already exists, so publish a new platform package
once by hand first.

## Coding agents

Contributions made with coding agents are welcome. [AGENTS.md](AGENTS.md) holds the
rules they follow here, and [REVIEW.md](REVIEW.md) the instructions for code review.
Codex, Cursor and most other agents read `AGENTS.md` directly; Claude Code reads it
through `CLAUDE.md`, which only imports it.

If you use an agent:

- You are responsible for every line. Read the whole change and be able to explain it
  without the agent.
- Say so in the PR. The attribution Claude Code adds to commits and PRs counts.
- Read what the agent writes for other people, such as issues, PR descriptions and
  review replies, before it is posted.

`.claude/settings.json` holds the shared Claude Code settings: a hook that formats each
file Claude edits, and rules that deny the usual npm publish commands. Personal
settings go in `.claude/settings.local.json`, which git ignores.

When agents keep making the same mistake, add a rule to `AGENTS.md`, or to an
`AGENTS.md` in the directory it applies to, next to a `CLAUDE.md` that contains
`@AGENTS.md`. Agents load these files into every session that works there, so keep the
bar high: a rule should be non-obvious, have come up more than once, and be specific
enough to act on. Describe the traps; agents can read the code's structure for
themselves.
