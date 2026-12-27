# Dev shortcuts. CI runs the npm scripts in package.json; keep the two in step.

set windows-shell := ["bash", "-cu"]

[private]
default:
    @{{ just_executable() }} --list --justfile {{ justfile() }}

# Install npm dependencies
install:
    npm install

# Build the release binary into target/release/pomona
[positional-arguments]
build *args:
    cargo build --release "$@"

# Rust and npm packaging tests
test:
    cargo test --workspace
    cargo build --release
    npm run test --workspaces --if-present

# fmt check, clippy and biome
lint:
    cargo fmt --check
    cargo clippy --workspace --all-targets -- -D warnings
    npx --no-install biome ci .

# Format Rust and TS
format:
    cargo fmt
    npx --no-install biome check --write .

# Type-check the TS packages
typecheck:
    npm run typecheck --workspaces --if-present

# Run every benchmark suite, or one by name; `just bench --list` lists them, `--help` shows options
[positional-arguments]
bench *args:
    @node packages/pomona-benchmarks/src/cli.ts "$@"

# Everything CI's check job runs
ci: lint typecheck test
