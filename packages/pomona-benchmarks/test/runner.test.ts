import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { currentPlatform, platforms } from 'pomona-utils/platform';
import { loadRecording } from '../src/recording.ts';
import { renderReport } from '../src/report.ts';
import { type RunOptions, runBenchmarks } from '../src/runner.ts';
import { smoke } from '../src/suites/smoke.ts';
import type { BenchmarkCase, Suite } from '../src/types.ts';

const out = mkdtempSync(join(tmpdir(), 'pomona-bench-test-'));
after(() => rmSync(out, { recursive: true, force: true }));

const options: RunOptions = {
    sides: ['run', 'baseline'],
    iterations: 2,
    warmup: 1,
    outDir: out,
};

/** An `expected` that wants exactly `answer`. */
const is =
    (answer: unknown): BenchmarkCase['expected'] =>
    (_ctx, result) =>
        assert.equal(result, answer);

function scratchDirs(): string[] {
    return readdirSync(tmpdir()).filter(
        (name) => name.startsWith('pomona-bench-') && join(tmpdir(), name) !== out,
    );
}

test('runs both sides of every smoke case and records every sample', async () => {
    const before = scratchDirs();
    const result = await runBenchmarks(smoke, options);
    assert.equal(result.ok, true);
    assert.deepEqual(scratchDirs(), before, 'cleanup left a scratch directory behind');

    const recording = loadRecording(result.recordingPath);
    assert.deepEqual(recording.options.sides, ['run', 'baseline']);
    assert.deepEqual(
        recording.cases.map((c) => c.name),
        ['list-root', 'list-each-dir', 'walk-tree'],
    );
    assert.equal(recording.fixtures[0]?.id, 'tiny-ts');
    for (const record of recording.cases) {
        assert.equal(record.error, undefined);
        // (1 warmup + 2 timed) x 2 sides
        assert.equal(record.samples.length, 6);
        const timed = record.samples.filter((s) => !s.warmup);
        // the order alternates: run first, then baseline first
        assert.deepEqual(
            timed.map((s) => s.side),
            ['run', 'baseline', 'baseline', 'run'],
        );
        for (const sample of record.samples) {
            assert.ok(sample.wallMs > 0);
            // run starts system commands; the baseline stays in this process
            const phases = Object.keys(sample.phases);
            assert.equal(sample.processes > 0, sample.side === 'run');
            assert.equal(
                phases.some((name) => name.startsWith('exec:')),
                sample.side === 'run',
            );
        }
    }
    assert.match(readFileSync(result.logPath, 'utf8'), /case walk-tree/);
    const report = renderReport(recording);
    assert.match(report, /PASS {2}walk-tree[\s\S]+wall[\s\S]+ratio is run over baseline/);
    assert.match(report, /3 passed, 0 failed$/);
});

test('--no-baseline and --baseline-only run one side', async () => {
    const runOnly = await runBenchmarks(smoke, {
        ...options,
        sides: ['run'],
        cases: ['list-root'],
    });
    assert.deepEqual(runOnly.recording.options.sides, ['run']);
    const baselineOnly = await runBenchmarks(smoke, {
        ...options,
        sides: ['baseline'],
        cases: ['list-root'],
    });
    assert.deepEqual(baselineOnly.recording.options.sides, ['baseline']);
    assert.doesNotMatch(renderReport(baselineOnly.recording), /\bratio\b/);
});

test('a wrong result marks the case, keeps going, and still cleans up', async () => {
    const before = scratchDirs();
    const broken: Suite = {
        ...smoke,
        name: 'broken',
        cases: [
            {
                name: 'always-wrong',
                fixture: 'tiny-ts',
                run: async () => 'fast',
                expected: (_ctx, result) => assert.equal(result, 'right', 'wrong result'),
            },
            {
                name: 'bad-side-effect',
                fixture: 'tiny-ts',
                run: async () => 'done',
                expected: async () => {
                    throw new Error('file not edited');
                },
            },
            smoke.cases[0] as Suite['cases'][number],
        ],
    };
    const result = await runBenchmarks(broken, options);
    assert.equal(result.ok, false);
    assert.match(result.recording.cases[0]?.error ?? '', /run: wrong result/);
    assert.match(result.recording.cases[1]?.error ?? '', /run: file not edited/);
    assert.equal(result.recording.cases[2]?.error, undefined);
    assert.deepEqual(scratchDirs(), before);
    const report = renderReport(result.recording);
    assert.match(report, /FAIL {2}always-wrong\n {2}error: run: wrong result/);
    assert.match(report, /PASS {2}list-root/);
    assert.match(report, /1 passed, 2 failed$/);
});

test('a changed fixture makes a case stale, but a wrong result still fails', async () => {
    const suite: Suite = {
        ...smoke,
        name: 'stale',
        fixtures: { 'tiny-ts': 'an-older-hash' },
        cases: [
            { name: 'right', fixture: 'tiny-ts', run: async () => 1, expected: is(1) },
            { name: 'wrong', fixture: 'tiny-ts', run: async () => 1, expected: is(2) },
        ],
    };
    const right = await runBenchmarks(suite, { ...options, cases: ['right'] });
    assert.equal(right.ok, true);
    assert.equal(right.stale, true);
    assert.equal(right.recording.cases[0]?.samples.length, 3);

    const both = await runBenchmarks(suite, options);
    assert.equal(both.ok, false);
    const report = renderReport(loadRecording(both.recordingPath));
    assert.match(report, /^STALE right\n {2}stale: fixture tiny-ts changed \(an-older-has to /m);
    assert.match(report, /^FAIL {2}wrong\n {2}error: [\s\S]+? {2}stale: fixture tiny-ts changed/m);
    assert.match(report, /0 passed, 1 failed, 1 stale$/);

    const painted = renderReport(both.recording, (style, text) => `<${style}>${text}</>`);
    assert.match(painted, /^<yellow>STALE<\/> right\n {2}<yellow>stale:<\/> fixture/m);
    assert.match(painted, /^<red>FAIL <\/> wrong\n {2}<red>error:<\/> /m);
    assert.match(painted, /0 passed, <red>1 failed<\/>, <yellow>1 stale<\/>$/);
    assert.equal(painted.replaceAll(/<\/?\w*>/g, ''), report, 'color changed the text');
});

test('rejects a case whose fixture the suite does not list', async () => {
    const suite: Suite = { ...smoke, name: 'unlisted', fixtures: {} };
    await assert.rejects(runBenchmarks(suite, options), /"tiny-ts", which suite "unlisted"/);
});

test('skips a case by family, os or platform, and still reports it', async () => {
    const runsOn: string[] = [];
    const make = (name: string, skip: BenchmarkCase['skip']): BenchmarkCase => ({
        name,
        // A skipped case is never set up, so its missing fixture doesn't matter.
        fixture: name === 'everywhere' ? 'tiny-ts' : 'missing',
        ...(skip ? { skip } : {}),
        run: async ({ platform }) => {
            runsOn.push(platform.id);
        },
        expected: () => {},
    });
    const suite: Suite = {
        ...smoke,
        name: 'skips',
        cases: [
            make('no-windows', { win32: 'no copy-on-write clones' }),
            make('no-windows-x64', { 'win32-x64': 'needs arm64' }),
            make('everywhere', { unix: 'not used here' }),
        ],
    };
    const platform = platforms.find(({ id }) => id === 'win32-x64');
    assert.ok(platform);
    const result = await runBenchmarks(suite, { ...options, platform });
    assert.equal(result.ok, true);
    assert.deepEqual([...new Set(runsOn)], ['win32-x64']);
    assert.deepEqual(
        result.recording.cases.map((c) => c.skipped),
        ['no copy-on-write clones', 'needs arm64', undefined],
    );
    const report = renderReport(loadRecording(result.recordingPath));
    assert.match(report, /^SKIP {2}no-windows \(win32-x64: no copy-on-write clones\)$/m);
    assert.match(report, /PASS {2}everywhere/);
    assert.match(report, /1 passed, 0 failed, 2 skipped$/);
});

test('uses the runner for the platform family, and passes the result to expected', async () => {
    for (const id of ['linux-x64', 'win32-x64'] as const) {
        const platform = platforms.find((p) => p.id === id);
        assert.ok(platform);
        const seen: unknown[] = [];
        const suite: Suite = {
            name: 'families',
            description: '',
            fixtures: smoke.fixtures,
            cases: [
                {
                    name: 'family',
                    fixture: 'tiny-ts',
                    run: { unix: async () => 'unix', win32: async () => 'win32' },
                    expected: (ctx, result) => {
                        seen.push(result);
                        assert.equal(result, ctx.platform.family);
                    },
                },
            ],
        };
        const result = await runBenchmarks(suite, { ...options, platform });
        assert.equal(result.ok, true);
        assert.deepEqual([...new Set(seen)], [platform.family]);
    }
});

test('a case without a baseline runs alone, and is skipped when only baselines run', async () => {
    const suite: Suite = {
        name: 'no-baseline',
        description: '',
        fixtures: smoke.fixtures,
        cases: [
            {
                name: 'alone',
                fixture: 'tiny-ts',
                run: async () => 1,
                expected: is(1),
            },
        ],
    };
    const both = await runBenchmarks(suite, options);
    assert.equal(both.ok, true);
    assert.ok(both.recording.cases[0]?.samples.every((s) => s.side === 'run'));
    assert.doesNotMatch(renderReport(both.recording), /ratio is/);
    const only = await runBenchmarks(suite, { ...options, sides: ['baseline'] });
    assert.equal(only.recording.cases[0]?.skipped, 'no baseline');
});

test('a suite with every case skipped still passes', async () => {
    const { os } = currentPlatform();
    const cases = smoke.cases.map((c) => ({ ...c, skip: { [os]: 'not here' } }));
    const result = await runBenchmarks({ ...smoke, name: 'all-skipped', cases }, options);
    assert.equal(result.ok, true);
    assert.match(renderReport(result.recording), /0 passed, 0 failed, 3 skipped$/);
});

test('rejects an unknown case', async () => {
    await assert.rejects(runBenchmarks(smoke, { ...options, cases: ['nope'] }), /no case "nope"/);
});
