# Benchmarks

Deterministic benchmarks: take a fixed fixture, run a fixed set of operations on it, and
measure wall time. No model is involved.

```sh
just bench                                  # run every suite
just bench --list                           # list suites and cases
just bench smoke                            # suite backend and baseline, side by side
just bench smoke --no-baseline              # suite backend only
just bench smoke --baseline-only            # baseline only
just bench smoke --trace run.trace.jsonl    # replay a recorded trace as a case
just bench smoke --iterations 30            # more timed samples (default 10)
just bench report results/smoke/<stamp>.json
just bench --help                           # every option
```

Recordings (every raw sample, plus the machine they ran on) and logs go to `results/`,
which is gitignored.

Defaults:

| Option         | Default                                                           |
| -------------- | ----------------------------------------------------------------- |
| `--iterations` | 10 timed samples per backend and case                             |
| `--warmup`     | 1 sample per backend and case, recorded but left out of the table |
| `--case`       | every case in the suite                                           |
| `--out`        | `results/` in this package                                        |

Both backends run unless you pass `--no-baseline` or `--baseline-only`.

## Every run

1. **Init:** generate each fixture fresh, give each backend its own copy, run its
   `init`, and snapshot the result.
2. **Cases:** per sample, restore the snapshot, run the case (timed), then `verify`.
   Backends take turns, never run in parallel, and swap order each iteration.
3. **Save** the recording.
4. **Cleanup** every artifact, even after a failure, and check nothing is left.

## Measurement

Wall time only, the same way on every platform: `performance.now()` around `run`.
`exec:<program>` phases show how much of it each external program took; call `phase()` or
`recordPhase()` for others.

## Adding a suite

1. Make `src/suites/<name>/`. Extend `BaseBackend` with the operations the suite needs,
   and write the suite backend and baseline against it.
2. Write each `BenchmarkCase` once, against that interface, with a `verify` that fails a
   wrong result.
3. Start every process through `exec()` from `src/shared/measure/exec.ts`, so its
   time shows up as a phase.
4. Add the suite to `src/registry.ts`.

`src/suites/smoke` is the smallest example: `ls` against `find` on the `tiny` fixture.

`src/shared/` holds the measurement helpers and the trace format.
