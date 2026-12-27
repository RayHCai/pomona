import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { formatTrace, parseTrace, readTrace } from '../src/shared/trace.ts';

test('reads a JSONL trace and writes it back unchanged', () => {
    const path = join(import.meta.dirname, 'data', 'smoke.trace.jsonl');
    const trace = readTrace(path);
    assert.equal(trace.events.length, 3);
    assert.deepEqual(trace.events[1], {
        ts: '2026-12-20T10:00:01.250Z',
        tool: 'ls',
        args: { path: 'src' },
        exit: 0,
    });
    assert.deepEqual(parseTrace(formatTrace(trace.events)).events, trace.events);
});

test('reports the line of a bad event', () => {
    const good = '{"ts":"2026-12-20T10:00:00Z","tool":"ls","args":{},"exit":null}';
    assert.throws(
        () => parseTrace(`${good}\n\n{"ts":"x","tool":"ls","args":{},"exit":0}`, 't.jsonl'),
        /t\.jsonl:3: "ts"/,
    );
    assert.throws(() => parseTrace(`${good}\nnot json`, 't.jsonl'), /t\.jsonl:2: not valid JSON/);
    assert.throws(
        () => parseTrace('{"ts":"2026-12-20T10:00:00Z","tool":"ls","args":[],"exit":0}'),
        /"args"/,
    );
});
