import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { loadRecording } from '../src/recording.ts';
import { renderReport } from '../src/report.ts';
import { type RunOptions, runBenchmarks } from '../src/runner.ts';
import { smoke } from '../src/suites/smoke/index.ts';
import type { Suite } from '../src/types.ts';

const out = mkdtempSync(join(tmpdir(), 'pomona-bench-test-'));
after(() => rmSync(out, { recursive: true, force: true }));

const options: RunOptions = {
    backends: 'both',
    iterations: 2,
    warmup: 1,
    outDir: out,
};

function scratchDirs(): string[] {
    return readdirSync(tmpdir()).filter(
        (name) => name.startsWith('pomona-bench-') && join(tmpdir(), name) !== out,
    );
}

test('runs every smoke case on both backends and records every sample', async () => {
    const before = scratchDirs();
    const result = await runBenchmarks(smoke, options);
    assert.equal(result.ok, true);
    assert.deepEqual(scratchDirs(), before, 'cleanup left a scratch directory behind');

    const recording = loadRecording(result.recordingPath);
    assert.deepEqual(recording.options.backends, ['ls', 'find']);
    assert.deepEqual(
        recording.cases.map((c) => c.name),
        ['list-root', 'list-each-dir', 'walk-tree'],
    );
    assert.equal(recording.fixtures[0]?.id, 'tiny');
    for (const record of recording.cases) {
        assert.equal(record.error, undefined);
        // (1 warmup + 2 timed) x 2 backends
        assert.equal(record.samples.length, 6);
        const timed = record.samples.filter((s) => !s.warmup);
        // the order alternates: ls first, then find first
        assert.deepEqual(
            timed.map((s) => s.backend),
            ['ls', 'find', 'find', 'ls'],
        );
        for (const sample of record.samples) {
            assert.ok(sample.wallMs > 0);
            assert.ok(sample.processes > 0);
            assert.ok(`exec:${sample.backend}` in sample.phases);
        }
    }
    assert.match(readFileSync(result.logPath, 'utf8'), /case walk-tree/);
    const report = renderReport(recording);
    assert.match(report, /PASS {2}walk-tree[\s\S]+wall[\s\S]+ratio is ls over find/);
    assert.match(report, /3 passed, 0 failed$/);
});

test('--no-baseline and --baseline-only run one side', async () => {
    const suiteOnly = await runBenchmarks(smoke, {
        ...options,
        backends: 'suite',
        cases: ['list-root'],
    });
    assert.deepEqual(suiteOnly.recording.options.backends, ['ls']);
    const baselineOnly = await runBenchmarks(smoke, {
        ...options,
        backends: 'baseline',
        cases: ['list-root'],
    });
    assert.deepEqual(baselineOnly.recording.options.backends, ['find']);
    assert.doesNotMatch(renderReport(baselineOnly.recording), /\bratio\b/);
});

test('replays a trace as a case', async () => {
    const trace = join(import.meta.dirname, 'data', 'smoke.trace.jsonl');
    const result = await runBenchmarks(smoke, { ...options, trace });
    assert.equal(result.ok, true);
    const [record] = result.recording.cases;
    assert.equal(record?.trace, trace);
    // three ls calls per sample
    assert.ok(record?.samples.every((s) => s.processes === 3));
});

test('a failed verify marks the case, keeps going, and still cleans up', async () => {
    const before = scratchDirs();
    const broken: Suite = {
        ...smoke,
        name: 'broken',
        cases: [
            {
                name: 'always-wrong',
                fixture: 'tiny',
                run: async () => 'fast',
                verify: async () => {
                    throw new Error('wrong answer');
                },
            },
            smoke.cases[0] as Suite['cases'][number],
        ],
    };
    const result = await runBenchmarks(broken, options);
    assert.equal(result.ok, false);
    assert.match(result.recording.cases[0]?.error ?? '', /wrong answer/);
    assert.equal(result.recording.cases[1]?.error, undefined);
    assert.deepEqual(scratchDirs(), before);
    const report = renderReport(result.recording);
    assert.match(report, /FAIL {2}always-wrong\n {2}error: wrong answer/);
    assert.match(report, /PASS {2}list-root/);
    assert.match(report, /1 passed, 1 failed$/);
});

test('rejects an unknown case', async () => {
    await assert.rejects(runBenchmarks(smoke, { ...options, cases: ['nope'] }), /no case "nope"/);
});
