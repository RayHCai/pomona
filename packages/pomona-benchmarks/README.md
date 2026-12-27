# Benchmarks

Deterministic benchmarks: take a fixed fixture, run a fixed set of operations on it, and
measure time, storage and compute. No model is involved; model-driven runs are evals.

```sh
just bench                                  # list suites and cases
just bench smoke                            # suite backend and baseline, side by side
just bench smoke --no-baseline              # suite backend only
just bench smoke --baseline-only            # baseline only
just bench smoke --trace run.trace.jsonl    # replay a recorded trace as a case
just bench report results/smoke/<stamp>.json
just bench --help                           # every option
```

Recordings (every raw sample, plus the machine they ran on) and logs go to `results/`,
which is gitignored.

## Every run

1. **Init:** generate each fixture fresh, give each backend its own copy, run its
   `init`, and snapshot the result.
2. **Cases:** per sample, restore the snapshot, run the case (timed), measure, then
   `verify`. Backends take turns, never run in parallel, and swap order each iteration.
3. **Save** the recording.
4. **Cleanup** every artifact, even after a failure, and check nothing is left.

## Measurement

- **Time:** `performance.now()` around `run`. `exec:<program>` phases show time spent in
  each external program; call `phase()` or `recordPhase()` for others.
- **Compute:** CPU and peak RSS of every process started with `exec()`, from
  `/usr/bin/time` (`-l` on macOS, GNU `-v` on Linux). The report has 10 ms resolution, and
  the wrapper adds about 1 ms per process to wall time; `--no-compute` turns it off.
- **Storage:** the drop in free space on a scratch volume (a sparse APFS image on macOS),
  since `du` miscounts cloned files. Linux and Windows have no volume helper yet, so
  storage is not measured there.
- **Cold cache:** `--cold` runs `sudo -n purge` (macOS) or drops caches (Linux) before
  every sample. Run `sudo -v` first.

## Adding a suite

1. Make `src/suites/<name>/`. Extend `BaseBackend` with the operations the suite needs
   (the Scion suite will use `Backend` from `src/types.ts`), and write the suite backend
   and baseline against it.
2. Write each `BenchmarkCase` once, against that interface, with a `verify` that fails a
   wrong result.
3. Start every process through `exec()` from `src/shared/measure/exec.ts`, so it counts.
4. Add the suite to `src/registry.ts`.

`src/suites/smoke` is the smallest example: `ls` against `find` on the `tiny` fixture.

`src/shared/` holds what evals will reuse: measurement helpers and the trace format.
