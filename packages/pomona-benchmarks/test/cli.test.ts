import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { runBenchmarks } from '../src/runner.ts';
import { smoke } from '../src/suites/smoke.ts';

const cli = join(import.meta.dirname, '..', 'src', 'cli.ts');
const out = mkdtempSync(join(tmpdir(), 'pomona-bench-cli-test-'));
after(() => rmSync(out, { recursive: true, force: true }));

function bench(...args: string[]) {
    return spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
}

test('report prints a saved recording and rejects options meant for a run', async () => {
    const { recordingPath } = await runBenchmarks(smoke, {
        sides: ['run'],
        iterations: 1,
        warmup: 0,
        cases: ['list-root'],
        outDir: out,
    });

    const report = bench('report', recordingPath);
    assert.equal(report.status, 0, report.stderr);
    assert.match(report.stdout, /list-root/);

    const withRunOption = bench('report', recordingPath, '--iterations', '5');
    assert.equal(withRunOption.status, 2);
    assert.match(withRunOption.stderr, /--iterations/);
    assert.equal(withRunOption.stdout, '');
});

test('report takes exactly one recording', () => {
    for (const args of [[], ['a.json', 'b.json']]) {
        const { status, stderr } = bench('report', ...args);
        assert.equal(status, 2);
        assert.match(stderr, /report takes one recording path/);
    }
});

test('runs the named suite with its options', () => {
    const { status, stdout, stderr } = bench(
        ...['smoke', '--case', 'list-root', '--iterations', '1', '--warmup', '0'],
        ...['--quiet', '--out', out],
    );
    assert.equal(status, 0, stderr);
    assert.match(stdout, /list-root/);
    assert.doesNotMatch(stdout, /walk-tree/);
});

test('rejects an unknown suite and lists the known ones', () => {
    const { status, stderr } = bench('nope');
    assert.equal(status, 2);
    assert.match(stderr, /unknown suite "nope"/);
    assert.match(stderr, /smoke/);
});

test('every way of asking for help prints the usage', () => {
    for (const args of [['help'], ['--help'], ['smoke', '-h'], ['report', '--help']]) {
        const { status, stdout } = bench(...args);
        assert.equal(status, 0);
        assert.match(stdout, /^Usage:/);
    }
});

/** Run one smoke case after `change`, a statement that edits the `smoke` suite. */
function benchChanged(name: string, change: string, ...args: string[]) {
    const preload = join(out, `${name}.mjs`);
    const suite = new URL('../src/suites/smoke.ts', import.meta.url).href;
    writeFileSync(preload, `import { smoke } from ${JSON.stringify(suite)};\n${change}\n`);
    return spawnSync(
        process.execPath,
        [
            ...['--import', pathToFileURL(preload).href, cli, 'smoke', '--case', 'list-root'],
            ...['--iterations', '1', '--warmup', '0', '--quiet', '--out', out, ...args],
        ],
        { encoding: 'utf8' },
    );
}

test('a stale case exits 1 only with --fail-on-stale', () => {
    const change = "smoke.fixtures['tiny-ts'] = 'an-older-hash';";
    const allowed = benchChanged('stale', change);
    assert.match(allowed.stdout, /1 stale/);
    assert.equal(allowed.status, 0, allowed.stderr);
    const rejected = benchChanged('stale', change, '--fail-on-stale');
    assert.match(rejected.stdout, /1 stale/);
    assert.equal(rejected.status, 1, rejected.stderr);
});

test('a failed case exits 1', () => {
    const change = "smoke.cases[0].expected = () => { throw new Error('wrong'); };";
    const { status, stdout, stderr } = benchChanged('failed', change);
    assert.match(stdout, /0 passed, 1 failed/);
    assert.equal(status, 1, stderr);
});
