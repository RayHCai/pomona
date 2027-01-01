import type { Fixture } from 'pomona-testing/fixtures';
import type { Trace } from 'pomona-testing/trace';
import type { Family, Platform, PlatformKey } from 'pomona-utils/platform';

export type Params = Readonly<Record<string, number>>;

/** The two things a case can time: what it's about, and what that is compared against. */
export type Side = 'run' | 'baseline';

export interface CaseContext {
    platform: Platform;
    /**
     * This side's own copy. The runner restores it before every sample, so a case may
     * change it freely.
     */
    fixture: Fixture;
    params: Params;
    /** 0-based. Warmup samples count separately from timed ones. */
    iteration: number;
    warmup: boolean;
}

export type Run = (ctx: CaseContext) => Promise<unknown>;

/** One function for every platform, or one per family where the commands differ. */
export type PlatformRun = Run | Readonly<Record<Family, Run>>;

export interface BenchmarkCase {
    name: string;
    /** Fixture id: a folder in pomona-testing's `fixtures/`. */
    fixture: string;
    params?: Params;
    /**
     * Where this case doesn't run, and why: `{ win32: 'needs copy-on-write clones' }`.
     * A key is a family, an OS or one platform. Reports still list the case, as skipped.
     */
    skip?: Partial<Record<PlatformKey, string>>;
    /** The timed part. */
    run: PlatformRun;
    /** What `run` is compared against, timed the same way. Must give the same result. */
    baseline?: PlatformRun;
    /**
     * Returns the right answer, which the runner compares with `result` after every sample
     * of either side. Can also check side effects, such as edited files, and throw if
     * they're wrong. Untimed, and may be async.
     */
    expected(ctx: CaseContext, result: unknown): unknown;
}

/** A replayed trace. It has no known answer, so nothing checks its result. */
export type TraceCase = Omit<BenchmarkCase, 'expected'>;

export interface Suite {
    /** Used on the command line: `just bench <name>`. */
    name: string;
    description: string;
    /**
     * Every fixture the cases use, by id, with the hash their `expected` answers were checked
     * against. If a fixture's hash differs, its cases still run but are reported as stale.
     * `just fixture-hash` prints the current hashes.
     */
    fixtures: Readonly<Record<string, string>>;
    cases: readonly BenchmarkCase[];
    /** Turn a recorded trace into a case. Suites without it can't replay traces. */
    fromTrace?(trace: Trace): TraceCase;
}
