import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseBsdTime, parseGnuTime } from '../src/shared/measure/rusage.ts';

test('parses macOS time -l and strips it from stderr', () => {
    const stderr = [
        'ls: warning from the command itself',
        '        0.03 real         0.01 user         0.02 sys',
        '             1425408  maximum resident set size',
        '                   0  average shared memory size',
        '            11463387  instructions retired',
        '',
    ].join('\n');
    assert.deepEqual(parseBsdTime(stderr), {
        rusage: { userMs: 10, sysMs: 20, peakRssBytes: 1425408 },
        stderr: 'ls: warning from the command itself\n',
    });
    assert.equal(parseBsdTime('no report here'), null);
});

test('parses GNU time -v, including a non-zero exit', () => {
    const report = [
        'Command exited with non-zero status 2',
        '\tCommand being timed: "ls missing"',
        '\tUser time (seconds): 0.05',
        '\tSystem time (seconds): 0.01',
        '\tMaximum resident set size (kbytes): 2048',
        '\tExit status: 2',
        '',
    ].join('\n');
    const parsed = parseGnuTime(`ls: cannot access 'missing'\n${report}`);
    assert.deepEqual(parsed?.rusage, { userMs: 50, sysMs: 10, peakRssBytes: 2048 * 1024 });
    assert.equal(parsed?.stderr, "ls: cannot access 'missing'\n");
});
