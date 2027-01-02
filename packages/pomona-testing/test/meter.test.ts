import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { devNull } from 'node:os';
import { test } from 'node:test';
import { exec } from '../src/measure/exec.ts';
import { measure, phase, recordPhase } from '../src/measure/meter.ts';

test('measure collects phases and processes from inside the sample', async () => {
    const { result, measurement } = await measure(async () => {
        await exec(process.execPath, ['--version']);
        recordPhase('parse', 2);
        recordPhase('parse', 3);
        return phase('work', async () => 'done');
    });
    assert.equal(result, 'done');
    assert.equal(measurement.processes, 1);
    assert.equal(measurement.phases.parse, 5);
    // no .exe on Windows
    assert.deepEqual(Object.keys(measurement.phases), ['exec:node', 'parse', 'work']);
    assert.ok(measurement.wallMs >= (measurement.phases['exec:node'] ?? Infinity));
});

test('exec and phase work outside a sample', async () => {
    const { code } = await exec(process.execPath, ['-e', 'process.exit(3)'], { check: false });
    assert.equal(code, 3);
    assert.equal(await phase('work', async () => 1), 1);
});

test('exec returns the result of a program that exits without reading its input', async () => {
    // More than a pipe holds, so the write is still pending when the program exits.
    const input = 'x'.repeat(10_000_000);
    const { code } = await exec(process.execPath, ['-e', 'process.exit(3)'], {
        input,
        check: false,
    });
    assert.equal(code, 3);
});

test('exec kills a program that runs past its timeout', async () => {
    const hang = ['-e', 'setTimeout(() => {}, 10_000)'];
    // `check: false` accepts any exit code, but a timeout isn't an exit.
    await assert.rejects(
        exec(process.execPath, hang, { timeoutMs: 200, check: false }),
        /timed out after 200 ms/,
    );
});

test('exec decodes output in the encoding it is given', async () => {
    const print = "process.stdout.write(Buffer.from('José', 'utf16le'))";
    const { stdout } = await exec(process.execPath, ['-e', print], { encoding: 'utf16le' });
    assert.equal(stdout, 'José');
});

test('exec rejects when the process is out of file descriptors', {
    skip: process.platform === 'win32' && 'needs ulimit',
}, () => {
    const url = new URL('../src/measure/exec.ts', import.meta.url).href;
    // writeSync, because console.log would need a descriptor to open stdout.
    const script = `
        import { openSync, writeSync } from 'node:fs';
        const { exec } = await import(${JSON.stringify(url)});
        try {
            for (;;) openSync(${JSON.stringify(devNull)}, 'r');
        } catch {}
        await exec(process.execPath, ['--version']).catch((error) => writeSync(1, error.code));
    `;
    // A low limit, set in a shell so that it applies only to this one process.
    const { status, stdout, stderr } = spawnSync(
        'sh',
        [
            ...['-c', 'ulimit -n 128 && exec "$0" "$@"'],
            ...[process.execPath, '--input-type=module', '-e', script],
        ],
        { encoding: 'utf8' },
    );
    assert.equal(status, 0, stderr);
    assert.equal(stdout, 'EMFILE');
});
