# Testing

What benchmarks and evals share: fixtures, private copies of them to run against, and
measurement. Import by file: `pomona-testing/fixtures`.

Suites, cases, graders and recordings stay in the package that uses them.

## Fixtures

Each folder in `fixtures/` is one whole codebase, committed as it is. The folder name is
its id, so name it after the codebase and not after what uses it.

```ts
import { loadFixture } from 'pomona-testing/fixtures';
import { Workspace } from 'pomona-testing/workspace';

const workspace = new Workspace();
try {
    const copy = workspace.clone(loadFixture('tiny-ts'), 'agent');
    copy.snapshot();
    // ...change files in copy.fixture.dir...
    copy.reset(); // back to the snapshot
} finally {
    workspace.remove(); // throws if anything is left
}
```

To add one, put the codebase in `fixtures/<id>/` and run this package's tests.

- **Codebase only.** The whole folder is copied to where an agent works, so prompts,
  graders and expected answers belong with the eval. A codebase that needs a planted bug
  gets it as a change after cloning.
- **Regular files only,** with names that work on Windows. The tests check this.
- **Small.** A fixture is part of every clone of this repo.
- **Line endings stay as committed** on every OS, because the root `.gitattributes` turns
  conversion off for fixtures. Don't add a `.gitattributes` that turns it back on. The tests
  check this.

### Changing a fixture

Any edit changes the fixture's hash. Results from before and after don't compare, and every
suite that uses it reports `STALE` until its answers are checked again:

1. Search the repo for the fixture's id to find the suites and tests that use it.
2. Check each `expected` against the new files and update the ones that changed. Don't just
   paste in what the run printed.
3. Run `just fixture-hash <id>` (or `npm run fixture-hash -- <id>`) and copy the hash into
   each suite's `fixtures`.
4. Run `npm test` and `just bench --fail-on-stale`.

A hash you didn't expect to change usually means a stray file in the fixture's folder.

## Measurement

| Import                         | What it does                                           |
| ------------------------------ | ------------------------------------------------------ |
| `pomona-testing/measure/meter` | `measure(fn)`: wall time, phases and process count     |
| `pomona-testing/measure/exec`  | `exec()`: run a program and record its time as a phase |
| `pomona-testing/measure/stats` | `summarize()`: median, p95 and min                     |
| `pomona-testing/environment`   | `captureEnvironment()`: the machine a result is from   |

`exec()` starts programs without a shell, so on Windows it can't run `.cmd` or `.bat` files,
which is what `npm` and `npx` are there. Run the tool's JavaScript file with
`process.execPath` instead.

## Platforms

Export one function per job and keep platform differences inside its module. Callers never
branch. Where the platforms differ, take an optional platform and look the
implementation up by OS, as `src/clone.ts` does:

```ts
export function cloneTree(from: string, to: string, platform = currentPlatform()): void {
    cloners[platform.os](from, to);
}

const cloners: Record<Os, (from: string, to: string) => void> = { darwin, linux, win32 };
```

`Record<Os, ...>` makes a missing OS a type error. A new metric keeps one unit and one
meaning everywhere, and returns `null` where it can't be measured.

The supported platforms are listed once, in `pomona-utils/platform`.
