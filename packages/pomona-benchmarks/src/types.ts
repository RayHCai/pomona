import type { Trace } from './shared/trace.ts';

/** A generated fixture repo, as one backend sees it. */
export interface Fixture {
    /** Id from the fixture registry, e.g. `tiny`. */
    id: string;
    /** sha256 over every file's path and bytes. Same spec, same hash. */
    hash: string;
    /**
     * This backend's own copy. The runner restores it from a snapshot before every
     * sample, so a case may change it freely.
     */
    dir: string;
    /** Every file, relative to `dir`, `/`-separated and sorted. */
    files: readonly string[];
}

/** What the runner needs from any backend. Each suite extends it with its own operations. */
export interface BaseBackend {
    readonly name: string;
    /**
     * Untimed setup, once per case. Whatever init leaves in `fixture.dir` becomes the
     * snapshot every sample starts from.
     */
    init(fixture: Fixture): Promise<void>;
    /** Remove everything init made outside `fixture.dir`. The runner deletes `fixture.dir` itself. */
    cleanup(): Promise<void>;
}

/** The version-control operations the Scion suite and its git baseline implement. */
export interface Backend extends BaseBackend {
    fork(name: string): Promise<void>;
    edit(fork: string, change: Change): Promise<void>;
    commit(fork: string, msg: string): Promise<void>;
    merge(from: string, into: string): Promise<MergeResult>;
    discard(fork: string): Promise<void>;
}

export type Change =
    | { kind: 'write'; path: string; content: string }
    | { kind: 'delete'; path: string }
    | { kind: 'rename'; from: string; to: string };

export interface MergeResult {
    clean: boolean;
    conflicts: string[];
}

export type Params = Readonly<Record<string, number>>;

export interface CaseContext {
    fixture: Fixture;
    params: Params;
    /** 0-based. Warmup samples count separately from timed ones. */
    iteration: number;
    warmup: boolean;
}

/**
 * One benchmark, written once against its suite's backend type so the baseline runs
 * the exact same workload.
 */
export interface BenchmarkCase<B extends BaseBackend = BaseBackend, T = unknown> {
    name: string;
    /** Fixture id. */
    fixture: string;
    params?: Params;
    /** The timed part. Its result goes to `verify`. */
    run(b: B, ctx: CaseContext): Promise<T>;
    /** Untimed. Throw if the result is wrong, so a fast but wrong backend can't win. */
    verify?(b: B, ctx: CaseContext, result: T): Promise<void>;
}

export interface Suite<B extends BaseBackend = BaseBackend> {
    /** Used on the command line: `just bench <name>`. */
    name: string;
    description: string;
    cases: readonly BenchmarkCase<B>[];
    /** Factories, so every case starts from a fresh instance. */
    backend: () => B;
    baseline: () => B;
    /** Turn a recorded trace into a case. Suites without it can't replay traces. */
    fromTrace?(trace: Trace): BenchmarkCase<B>;
}
