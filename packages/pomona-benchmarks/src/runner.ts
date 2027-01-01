// Every suite runs the same pipeline:
//   1. load     read each fixture the cases need, and compare its hash with the suite's
//   2. cases    each in its own workspace: copy the fixture for each side (run and
//               baseline); then per sample: reset the copy, run (timed), check the result
//               against `expected`; then delete the workspace, even after a failure, and
//               check nothing is left
//   3. save     write the recording
//
// A case whose fixture has changed still runs, and is recorded as stale.
//
// Cases that skip this platform are recorded with their reason and never set up.
//
// The sides run one after the other, never in parallel, since parallel runs compete for
// CPU, disk and cache. After warmup, the order alternates each iteration.

import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { captureEnvironment } from 'pomona-testing/environment';
import { type Fixture, loadFixture } from 'pomona-testing/fixtures';
import { measure } from 'pomona-testing/measure/meter';
import { readTrace } from 'pomona-testing/trace';
import { type WorkingCopy, Workspace } from 'pomona-testing/workspace';
import { errorMessage } from 'pomona-utils/error';
import { createLogger, fileSink, type LogSink } from 'pomona-utils/log';
import { currentPlatform, type Platform } from 'pomona-utils/platform';
import { type CaseRecord, RECORDING_SCHEMA, type Recording, saveRecording } from './recording.ts';
import type {
    BenchmarkCase,
    CaseContext,
    PlatformRun,
    Run,
    Side,
    Suite,
    TraceCase,
} from './types.ts';

export interface RunOptions {
    /** Which sides to time, in order. */
    sides: readonly Side[];
    iterations: number;
    warmup: number;
    /** Only these cases. Default: all. */
    cases?: readonly string[];
    /** Replay this trace as the only case. */
    trace?: string;
    /** Recordings and logs go to `<outDir>/<suite>/`. */
    outDir: string;
    /** Decides which cases are skipped, and is passed to the rest. Default: this machine's. */
    platform?: Platform;
    /** Where log entries go besides the log file. Default: nowhere. */
    logSinks?: readonly LogSink[];
}

export interface RunResult {
    recording: Recording;
    recordingPath: string;
    logPath: string;
    /** True when no case failed and cleanup left nothing behind. Skipped cases don't count. */
    ok: boolean;
    /** True when a case that ran has a fixture whose hash isn't the suite's. Doesn't affect `ok`. */
    stale: boolean;
}

export async function runBenchmarks(suite: Suite, options: RunOptions): Promise<RunResult> {
    const platform = options.platform ?? currentPlatform();
    const cases = selectCases(suite, options);
    const environment = captureEnvironment(platform);

    const fixtures = new Map<string, Fixture>();
    for (const benchCase of cases) {
        const { fixture } = benchCase;
        if (skipReason(benchCase, platform) === undefined && !fixtures.has(fixture)) {
            if (suite.fixtures[fixture] === undefined) {
                throw new Error(
                    `case "${benchCase.name}" uses fixture "${fixture}", which suite "${suite.name}" doesn't list in its fixtures`,
                );
            }
            fixtures.set(fixture, loadFixture(fixture));
        }
    }

    const startedAt = new Date();
    const stamp = startedAt.toISOString().replace(/[-:]/g, '').replace(/\..+/, '');
    mkdirSync(join(options.outDir, suite.name), { recursive: true });
    const logPath = join(options.outDir, suite.name, `${stamp}.log`);
    const log = createLogger({ sinks: [fileSink(logPath), ...(options.logSinks ?? [])] });

    let ok = true;
    const records: CaseRecord[] = [];
    for (const benchCase of cases) {
        const record: CaseRecord = {
            name: benchCase.name,
            fixture: benchCase.fixture,
            params: benchCase.params ?? {},
            ...(options.trace ? { trace: options.trace } : {}),
            samples: [],
        };
        records.push(record);
        const skipped = skipReason(benchCase, platform);
        if (skipped !== undefined) {
            record.skipped = skipped;
            log.info(`case ${benchCase.name} skipped on ${platform.id}: ${skipped}`);
            continue;
        }

        const sides = options.sides.filter((side) => benchCase[side] !== undefined);
        if (sides.length === 0) {
            record.skipped = 'no baseline';
            log.info(`case ${benchCase.name} skipped: no baseline`);
            continue;
        }

        const fixture = fixtures.get(benchCase.fixture) as Fixture;
        const workspace = new Workspace('pomona-bench-');
        log.info(`case ${benchCase.name}`);
        const expectedHash = suite.fixtures[fixture.id] as string;
        if (fixture.hash !== expectedHash) {
            record.stale = { expected: expectedHash, actual: fixture.hash };
            log.warn(`case ${benchCase.name} is stale: fixture ${fixture.id} changed`);
        }
        try {
            await runCase(benchCase, sides, fixture, workspace, record, options, platform);
        } catch (error) {
            ok = false;
            record.error = errorMessage(error);
            log.error(`case ${benchCase.name} failed: ${record.error}`);
        } finally {
            try {
                workspace.remove();
            } catch (error) {
                ok = false;
                log.error(errorMessage(error));
            }
        }
    }

    const recording: Recording = {
        schema: RECORDING_SCHEMA,
        suite: suite.name,
        startedAt: startedAt.toISOString(),
        finishedAt: new Date().toISOString(),
        options: {
            iterations: options.iterations,
            warmup: options.warmup,
            sides: [...options.sides],
        },
        environment,
        fixtures: [...fixtures.values()].map(({ id, hash }) => ({ id, hash })),
        cases: records,
    };
    const recordingPath = saveRecording(options.outDir, recording, stamp);
    log.info(`recording: ${recordingPath}`);
    const stale = records.some((record) => record.stale !== undefined);
    return { recording, recordingPath, logPath, ok, stale };
}

/** Why a case doesn't run on `platform`, or undefined if it does. */
export function skipReason(
    { skip }: Pick<BenchmarkCase, 'skip'>,
    platform: Platform,
): string | undefined {
    return skip?.[platform.id] ?? skip?.[platform.os] ?? skip?.[platform.family];
}

/** The function to time on `platform`. */
function resolveRun(run: PlatformRun, platform: Platform): Run {
    return typeof run === 'function' ? run : run[platform.family];
}

async function runCase(
    benchCase: BenchmarkCase | TraceCase,
    sideNames: readonly Side[],
    fixture: Fixture,
    workspace: Workspace,
    record: CaseRecord,
    options: RunOptions,
    platform: Platform,
): Promise<void> {
    const sides: { side: Side; run: Run; copy: WorkingCopy }[] = [];
    for (const side of sideNames) {
        const run = benchCase[side];
        if (!run) continue;
        const copy = workspace.clone(fixture, side);
        copy.snapshot();
        sides.push({ side, run: resolveRun(run, platform), copy });
    }

    const sample = async (
        { side, run, copy }: (typeof sides)[number],
        iteration: number,
        warmup: boolean,
    ) => {
        copy.reset();
        const ctx: CaseContext = {
            platform,
            fixture: copy.fixture,
            params: benchCase.params ?? {},
            iteration,
            warmup,
        };
        const { result, measurement } = await measure(() => run(ctx));
        if ('expected' in benchCase) {
            assert.deepEqual(
                result,
                await benchCase.expected(ctx, result),
                `${side}: wrong result`,
            );
        }
        record.samples.push({ side, iteration, warmup, ...measurement });
    };

    for (let i = 0; i < options.warmup; i++) {
        for (const side of sides) await sample(side, i, true);
    }
    for (let i = 0; i < options.iterations; i++) {
        const order = i % 2 === 0 ? sides : [...sides].reverse();
        for (const side of order) await sample(side, i, false);
    }
}

function selectCases(suite: Suite, options: RunOptions): (BenchmarkCase | TraceCase)[] {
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
