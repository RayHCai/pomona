# Benchmarks

Deterministic benchmarks: take a fixed fixture, run a fixed set of operations on it, and
measure wall time. No model is involved.

```sh
just bench                                  # run every suite
just bench --list                           # list suites and cases
just bench smoke                            # run and baseline, side by side
just bench smoke --no-baseline              # each case's run only
just bench smoke --baseline-only            # each case's baseline only
just bench smoke --case list-root,walk-tree # only these cases
just bench smoke --iterations 30            # more timed samples (default 10)
just bench smoke --fail-on-stale            # exit 1 if a fixture changed; CI uses this
just bench report results/smoke/<stamp>.json
just bench --help                           # every option
```

Recordings (every raw sample, plus the machine they ran on) and logs go to `results/`,
which is gitignored.

Defaults:

| Option         | Default                                                        |
| -------------- | -------------------------------------------------------------- |
| `--iterations` | 10 timed samples per side and case                             |
| `--warmup`     | 1 sample per side and case, recorded but left out of the table |
| `--case`       | every case in the suite                                        |
| `--out`        | `results/` in this package                                     |

Both sides, `run` and `baseline`, run unless you pass `--no-baseline` or `--baseline-only`.

## Every run

1. **Load** each fixture the cases need, and compare its hash with the suite's.
2. **Cases:** give each side its own copy of the fixture. Then per sample, restore the
   copy, run the side (timed), and pass its raw result to `expected` to check (untimed).
   The sides take turns, never run in parallel, and swap order each iteration. Every copy
   is deleted after the case, even after a failure, and the runner checks nothing is left.
3. **Save** the recording.

## Stale cases

A suite's `fixtures` lists each fixture it uses, with the hash its `expected` answers were
checked against. When a fixture has changed since, its cases still run:

- `STALE`: the answers still match, but nobody has checked them against the new files. Exits
  0, or 1 with `--fail-on-stale`.
- `FAIL`: an answer is wrong, or the case's copies couldn't be deleted. Always exits 1.

To clear it, follow
[Changing a fixture](../pomona-testing/README.md#changing-a-fixture).

## Measurement

Wall time only, the same way on every platform, by `measure()` from `pomona-testing`.
`exec:<program>` phases show how much of it each external program took; call `phase()` or
`recordPhase()` for others.

## Platforms

Suites run on macOS, Linux and Windows. A case that can't run somewhere says so, with the
reason:

```ts
const cloneTree: BenchmarkCase = {
    name: 'clone-tree',
    fixture: 'tiny-ts',
    skip: { win32: 'needs copy-on-write clones' },
    run: ({ fixture }) => new CloneDriver(fixture.dir).clone(),
    expected: ({ fixture }) => assert.ok(existsSync(join(fixture.dir, 'clone'))),
};
```

A key is a family (`unix`), an OS (`darwin`) or one platform (`linux-arm64`). A
skipped case is never set up, shows as `SKIP` in the report and `just bench --list`, and
doesn't fail the run.

Pomona's own commands should give the same output everywhere, so most cases need one `run`
and one `expected`. Two exceptions:

- **Different commands, same answer:** give `run` or `baseline` one function per family,
  `{ unix, win32 }`, and keep the one `expected`. Use what each platform comes with; don't
  write a stand-in for a missing tool.
- **Different answers:** write a case for each, and `skip` it where the other applies.

## Drivers

A driver is a class of helper methods for one feature or tool, such as `SystemDriver` in
`src/drivers/system.ts`. Cases call drivers instead of building commands themselves. A case
can use several, in `run` and in `baseline`.

## Adding a suite

1. Write `src/suites/<name>.ts`: one `CASES` list, then any helpers only that suite needs.
   Fixtures come from [pomona-testing](../pomona-testing/README.md).
2. Put helpers for a feature in `src/drivers/<feature>.ts`. Start every process through
   `exec()` from `pomona-testing/measure/exec`, so its time shows up as a phase.
3. Return raw output from `run` and `baseline`, and give every case an `expected`. It gets
   the result of each sample of both sides as its second argument, parses it, and throws if
   it's wrong, usually through `assert`. It isn't timed, so parsing and sorting that only
   the check needs go there. It can also check side effects such as edited files.
4. List every fixture the cases use in the suite's `fixtures`, with its hash from
   `just fixture-hash`.
5. Add the suite to `src/registry.ts`.

`src/suites/smoke.ts` is the smallest example: system commands against Node's own calls on
the `tiny-ts` fixture.
