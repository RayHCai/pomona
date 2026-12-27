// Every suite runs the same pipeline:
//   1. init     a fresh copy of each fixture, then each backend's own copy and its init
//   2. cases    per sample: reset from snapshot, run (timed), verify
//   3. save     write the recording
//   4. cleanup  delete every artifact, even after a failure, and check none are left
//
// Backends run one after the other, never in parallel, since parallel runs compete for
// CPU, disk and cache. After warmup, the order alternates each iteration.

import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { errorMessage } from 'pomona-utils/error';
import { createLogger, fileSink, type LogSink } from 'pomona-utils/log';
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
import { Meter, withMeter } from './shared/measure/meter.ts';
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
    /** Recordings and logs go to `<outDir>/<suite>/`. */
    outDir: string;
    /** Where log entries go besides the log file. Default: nowhere. */
    logSinks?: readonly LogSink[];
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
    const backendFactories = selectBackends(suite, options.backends);
    const startedAt = new Date();
    const stamp = startedAt.toISOString().replace(/[-:]/g, '').replace(/\..+/, '');
    mkdirSync(join(options.outDir, suite.name), { recursive: true });
    const logPath = join(options.outDir, suite.name, `${stamp}.log`);
    const log = createLogger({ sinks: [fileSink(logPath), ...(options.logSinks ?? [])] });

    const scratch = mkdtempSync(join(tmpdir(), 'pomona-bench-'));
    let ok = true;
    let saved: { recording: Recording; recordingPath: string } | null = null;
    try {
        const runDir = join(scratch, 'run');
        mkdirSync(join(runDir, 'cases'), { recursive: true });
        const environment = captureEnvironment();

        // 1. Init: one clean copy of each fixture for this run.
        const fixtures = new Map<string, Fixture>();
        for (const id of new Set(cases.map((c) => c.fixture))) {
            fixtures.set(id, generateFixture(fixtureSpec(id), join(runDir, 'fixtures', id)));
        }

        // 2. Cases.
        const records: CaseRecord[] = [];
        let backendNames: string[] = [];
        for (const [index, benchCase] of cases.entries()) {
            const backends = backendFactories.map((make) => make());
            backendNames = backends.map((b) => b.name);
            const caseDir = join(runDir, 'cases', String(index));
            const record: CaseRecord = {
                name: benchCase.name,
                fixture: benchCase.fixture,
                params: benchCase.params ?? {},
                ...(options.trace ? { trace: options.trace } : {}),
                samples: [],
            };
            records.push(record);
            log.info(`case ${benchCase.name}`);
            try {
                await runCase(
                    benchCase,
                    backends,
                    fixtures.get(benchCase.fixture) as Fixture,
                    caseDir,
                    record,
                    options,
                );
            } catch (error) {
                ok = false;
                record.error = errorMessage(error);
                log.error(`case ${benchCase.name} failed: ${record.error}`);
            } finally {
                for (const b of backends) {
                    await b.cleanup().catch((error: unknown) => {
                        ok = false;
                        log.error(`${b.name} cleanup failed: ${errorMessage(error)}`);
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
            },
            environment,
            fixtures: [...fixtures.values()].map(({ id, hash }) => ({ id, hash })),
            cases: records,
        };
        const recordingPath = saveRecording(options.outDir, recording, stamp);
        log.info(`recording: ${recordingPath}`);
        saved = { recording, recordingPath };
    } finally {
        // 4. Cleanup, whatever happened above.
        rmSync(scratch, { recursive: true, force: true });
        if (existsSync(scratch)) {
            ok = false;
            log.error(`cleanup left ${scratch} behind`);
        }
    }
    if (!saved) throw new Error('no recording was saved'); // the try block rethrows first
    return { ...saved, logPath, ok };
}

async function runCase(
    benchCase: BenchmarkCase,
    backends: BaseBackend[],
    cleanFixture: Fixture,
    caseDir: string,
    record: CaseRecord,
    options: RunOptions,
): Promise<void> {
    mkdirSync(caseDir);
    const workDir = (backend: BaseBackend) => join(caseDir, backend.name, 'work');
    const snapshotDir = (backend: BaseBackend) => join(caseDir, backend.name, 'snapshot');

    for (const backend of backends) {
        mkdirSync(join(caseDir, backend.name));
        cloneTree(cleanFixture.dir, workDir(backend));
        await backend.init({ ...cleanFixture, dir: workDir(backend) });
        cloneTree(workDir(backend), snapshotDir(backend));
    }

    const sample = async (backend: BaseBackend, iteration: number, warmup: boolean) => {
        rmSync(workDir(backend), { recursive: true, force: true });
        cloneTree(snapshotDir(backend), workDir(backend));

        const ctx: CaseContext = {
            fixture: { ...cleanFixture, dir: workDir(backend) },
            params: benchCase.params ?? {},
            iteration,
            warmup,
        };
        const meter = new Meter();
        const start = performance.now();
        const result = await withMeter(meter, () => benchCase.run(backend, ctx));
        const wallMs = performance.now() - start;
        await benchCase.verify?.(backend, ctx, result);

        const entry: Sample = {
            backend: backend.name,
            iteration,
            warmup,
            wallMs,
            phases: Object.fromEntries(meter.phases),
            processes: meter.processes,
        };
        record.samples.push(entry);
    };

    for (let i = 0; i < options.warmup; i++) {
        for (const backend of backends) await sample(backend, i, true);
    }
    for (let i = 0; i < options.iterations; i++) {
        const order = i % 2 === 0 ? backends : [...backends].reverse();
        for (const backend of order) await sample(backend, i, false);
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
