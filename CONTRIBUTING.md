# Contributing

1. Open an issue for bugs or feature requests.
2. Branch from `main`, open a PR, keep it small.
3. PRs are squash-merged once CI passes and review threads are resolved.

## Layout

| Path | What it is |
| --- | --- |
| `src/pomona_cli` | The `pomona` binary |
| `src/pomona_core` | Data layer (empty for now) |
| `src/pomona_bench` | `cargo bench` benchmarks (empty for now) |
| `packages/pomona-release` | Builds and publishes the npm packages |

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

## How the npm package works

The CLI is a Rust binary, and npm only delivers it. `pomona` has one optional
dependency per platform, `@pomona/pomona-<os>-<cpu>`, and npm installs the one that
matches. The Linux binaries are static musl builds, which also run on glibc systems.

`bin/pomona` starts out as a small JS launcher, so `npx pomona` works where install
scripts are blocked. When the postinstall script does run, it replaces the launcher
with the binary, which avoids starting Node on every call. Windows and Yarn keep the
launcher, because they run it through `node`. `POMONA_BINARY` makes the launcher run
another binary.

The published `package.json` files are generated and never committed. To build the
packages for your own machine (here an Apple silicon Mac):

```sh
npm run build -- --target aarch64-apple-darwin
mkdir -p target/npm/aarch64-apple-darwin
cp target/aarch64-apple-darwin/release/pomona target/npm/aarch64-apple-darwin/
node packages/pomona-release/scripts/build-npm.ts --binaries target/npm --allow-missing
```

## Releasing

Bump `version` in `Cargo.toml`, merge, then run the Release workflow. It is a dry run
unless you turn that off.

Each npm package needs a trusted publisher that points to this repository,
`release.yml` and the `release` environment, with direct `npm publish` allowed. npm
only accepts one for a package that already exists, so publish a new platform package
once by hand first.
