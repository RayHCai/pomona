import assert from 'node:assert/strict';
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
