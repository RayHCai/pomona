// Every suite runs the same pipeline:
//   1. init     a fresh copy of each fixture, then each backend's own copy and its init
//   2. cases    per sample: reset from snapshot, run (timed), measure, verify
//   3. save     write the recording
//   4. cleanup  delete every artifact, even after a failure, and check none are left
//
// Backends run one after the other, never in parallel, since parallel runs compete for
// CPU, disk and cache. After warmup, the order alternates each iteration.

import { appendFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { cloneTree } from './clone.ts';
import { captureEnvironment } from './environment.ts';
import { fixtureSpec, generateFixture } from './fixtures.ts';
import {
    type CaseRecord,
    RECORDING_SCHEMA,
    type Recording,
    type Sample,
    saveRecording,
} from './recording.ts';
import { type CacheState, dropFileCache } from './shared/measure/cache.ts';
import { Meter, withMeter } from './shared/measure/meter.ts';
import { timeWrapper } from './shared/measure/rusage.ts';
import { createVolume, type Volume } from './shared/measure/volume.ts';
import { readTrace } from './shared/trace.ts';
import type { BaseBackend, BenchmarkCase, CaseContext, Fixture, Suite } from './types.ts';

export type BackendSelection = 'both' | 'suite' | 'baseline';

export interface RunOptions {
    backends: BackendSelection;
    iterations: number;
    warmup: number;
    /** Only these cases. Default: all. */
    cases?: readonly string[];
    /** Replay this trace as the only case. */
    trace?: string;
    cache: CacheState;
    /** Measure CPU and memory of each process through /usr/bin/time. */
    compute: boolean;
    /** Measure storage on a scratch volume, where this OS has a helper. */
    storage: boolean;
    /** Recordings and logs go to `<outDir>/<suite>/`. */
    outDir: string;
    /** Called with each log line, besides writing it to the log file. */
    onLog?: (line: string) => void;
}

export interface RunResult {
    recording: Recording;
    recordingPath: string;
    logPath: string;
    /** True when every case ran and verified, and cleanup left nothing behind. */
    ok: boolean;
}

export async function runBenchmarks(suite: Suite, options: RunOptions): Promise<RunResult> {
    const cases = selectCases(suite, options);
    const factories = selectBackends(suite, options.backends);
    const startedAt = new Date();
    const stamp = startedAt.toISOString().replace(/[-:]/g, '').replace(/\..+/, '');
    mkdirSync(join(options.outDir, suite.name), { recursive: true });
    const logPath = join(options.outDir, suite.name, `${stamp}.log`);
    const log = (line: string) => {
        appendFileSync(logPath, `${new Date().toISOString()} ${line}\n`);
        options.onLog?.(line);
    };

    if (options.cache === 'cold') await dropFileCache(); // fail early if it can't work
    if (options.compute && !timeWrapper())
        log(`no /usr/bin/time report on ${process.platform}; compute is not measured`);

    const scratch = mkdtempSync(join(tmpdir(), 'pomona-bench-'));
    let volume: Volume | null = null;
    let ok = true;
    let saved: { recording: Recording; recordingPath: string } | null = null;
    try {
        if (options.storage) {
            volume = await createVolume(join(scratch, 'volume'));
            log(`storage volume: ${volume.kind} at ${volume.root}`);
        }
        const runDir = join(volume?.root ?? scratch, 'run');
        mkdirSync(join(runDir, 'cases'), { recursive: true });
        const environment = captureEnvironment(runDir, options.cache);

        // 1. Init: one pristine copy of each fixture for this run.
        const fixtures = new Map<string, Fixture>();
        for (const id of new Set(cases.map((c) => c.fixture))) {
            fixtures.set(id, generateFixture(fixtureSpec(id), join(runDir, 'fixtures', id)));
        }

        // 2. Cases.
        const records: CaseRecord[] = [];
        let backendNames: string[] = [];
        for (const [index, benchmark] of cases.entries()) {
            const backends = factories.map((make) => make());
            backendNames = backends.map((b) => b.name);
            const caseDir = join(runDir, 'cases', String(index));
            const record: CaseRecord = {
                name: benchmark.name,
                fixture: benchmark.fixture,
                params: benchmark.params ?? {},
                ...(options.trace ? { trace: options.trace } : {}),
                samples: [],
            };
            records.push(record);
            log(`case ${benchmark.name}`);
            try {
                await runCase(
                    benchmark,
                    backends,
                    fixtures.get(benchmark.fixture) as Fixture,
                    caseDir,
                    record,
                    options,
                    volume,
                );
            } catch (error) {
                ok = false;
                record.error = error instanceof Error ? error.message : String(error);
                log(`case ${benchmark.name} failed: ${record.error}`);
            } finally {
                for (const b of backends) {
                    await b.cleanup().catch((error: unknown) => {
                        ok = false;
                        log(`${b.name} cleanup failed: ${String(error)}`);
                    });
                }
                rmSync(caseDir, { recursive: true, force: true });
            }
        }

        // 3. Save.
        const recording: Recording = {
            schema: RECORDING_SCHEMA,
            suite: suite.name,
            startedAt: startedAt.toISOString(),
            finishedAt: new Date().toISOString(),
            options: {
                iterations: options.iterations,
                warmup: options.warmup,
                backends: backendNames,
                compute: options.compute && timeWrapper() !== null,
                storage: volume?.kind ?? null,
            },
            environment,
            fixtures: [...fixtures.values()].map(({ id, hash }) => ({ id, hash })),
            cases: records,
        };
        const recordingPath = saveRecording(options.outDir, recording, stamp);
        log(`recording: ${recordingPath}`);
        saved = { recording, recordingPath };
    } finally {
        // 4. Cleanup, whatever happened above.
        if (volume) {
            await volume.detach().catch((error: unknown) => {
                ok = false;
                log(`detach failed: ${String(error)}`);
            });
        }
        rmSync(scratch, { recursive: true, force: true });
        if (existsSync(scratch)) {
            ok = false;
            log(`cleanup left ${scratch} behind`);
        }
    }
    if (!saved) throw new Error('no recording was saved'); // the try block rethrows first
    return { ...saved, logPath, ok };
}

async function runCase(
    benchmark: BenchmarkCase,
    backends: BaseBackend[],
    pristine: Fixture,
    caseDir: string,
    record: CaseRecord,
    options: RunOptions,
    volume: Volume | null,
): Promise<void> {
    mkdirSync(caseDir);
    const sides = backends.map((backend, i) => ({
        backend,
        work: join(caseDir, `work-${i}`),
        snapshot: join(caseDir, `snapshot-${i}`),
    }));

    for (const side of sides) {
        cloneTree(pristine.dir, side.work);
        await side.backend.init({ ...pristine, dir: side.work });
        cloneTree(side.work, side.snapshot);
    }

    const sample = async (side: (typeof sides)[number], iteration: number, warmup: boolean) => {
        rmSync(side.work, { recursive: true, force: true });
        cloneTree(side.snapshot, side.work);
        if (options.cache === 'cold') await dropFileCache();

        const ctx: CaseContext = {
            fixture: { ...pristine, dir: side.work },
            params: benchmark.params ?? {},
            iteration,
            warmup,
        };
        const meter = new Meter(options.compute);
        const freeBefore = volume ? await volume.freeBytes() : null;
        const start = performance.now();
        const result = await withMeter(meter, () => benchmark.run(side.backend, ctx));
        const wallMs = performance.now() - start;
        const freeAfter = volume ? await volume.freeBytes() : null;
        await benchmark.verify?.(side.backend, ctx, result);

        const compute = meter.computeComplete;
        const entry: Sample = {
            backend: side.backend.name,
            iteration,
            warmup,
            wallMs,
            phases: Object.fromEntries(meter.phases),
            processes: meter.processes,
            cpuUserMs: compute ? meter.cpuUserMs : null,
            cpuSysMs: compute ? meter.cpuSysMs : null,
            peakRssBytes: compute && meter.processes > 0 ? meter.peakRssBytes : null,
            storageBytes: freeBefore !== null && freeAfter !== null ? freeBefore - freeAfter : null,
        };
        record.samples.push(entry);
    };

    for (let i = 0; i < options.warmup; i++) {
        for (const side of sides) await sample(side, i, true);
    }
    for (let i = 0; i < options.iterations; i++) {
        const order = i % 2 === 0 ? sides : [...sides].reverse();
        for (const side of order) await sample(side, i, false);
    }
}

function selectCases(suite: Suite, options: RunOptions): BenchmarkCase[] {
    if (options.trace) {
        if (!suite.fromTrace) throw new Error(`suite "${suite.name}" can't replay traces`);
        return [suite.fromTrace(readTrace(options.trace))];
    }
    if (!options.cases?.length) return [...suite.cases];
    return options.cases.map((name) => {
        const found = suite.cases.find((c) => c.name === name);
        if (!found) {
            const known = suite.cases.map((c) => c.name).join(', ');
            throw new Error(`suite "${suite.name}" has no case "${name}" (cases: ${known})`);
        }
        return found;
    });
}

function selectBackends(suite: Suite, selection: BackendSelection): (() => BaseBackend)[] {
    if (selection === 'suite') return [suite.backend];
    if (selection === 'baseline') return [suite.baseline];
    return [suite.backend, suite.baseline];
}
