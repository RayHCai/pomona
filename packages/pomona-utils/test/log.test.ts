import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
    createLogger,
    fileSink,
    formatJson,
    formatText,
    formatTimestamped,
    type LogEntry,
    streamSink,
} from '../src/log.ts';

const entry: LogEntry = {
    time: new Date('2026-01-02T03:04:05.678Z'),
    level: 'warn',
    message: 'slow',
    fields: { ms: 12 },
};

test('drops entries below the level, info by default', () => {
    const levels: string[] = [];
    const sinks = [(e: LogEntry) => levels.push(e.level)];
    for (const log of [createLogger({ sinks }), createLogger({ sinks, level: 'error' })]) {
        log.debug('d');
        log.info('i');
        log.warn('w');
        log.error('e');
    }
    assert.deepEqual(levels, ['info', 'warn', 'error', 'error']);
});

test('formats for a terminal, a log file and production', () => {
    assert.equal(formatText(entry), 'warn: slow {"ms":12}');
    assert.equal(formatText({ ...entry, level: 'info', fields: {} }), 'slow');
    assert.equal(formatTimestamped(entry), '2026-01-02T03:04:05.678Z warn slow {"ms":12}');
    assert.deepEqual(JSON.parse(formatJson({ ...entry, fields: { ms: 12, level: 'fake' } })), {
        time: '2026-01-02T03:04:05.678Z',
        level: 'warn',
        message: 'slow',
        ms: 12,
    });
});

test('writes every entry to every sink', (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'pomona-utils-test-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const path = join(dir, 'test.log');
    let written = '';
    const stream = { write: (text: string) => (written += text) };
    const log = createLogger({ sinks: [streamSink(stream), fileSink(path)] });
    log.info('one');
    log.error('two');
    assert.equal(written, 'one\nerror: two\n');
    assert.match(readFileSync(path, 'utf8'), /^\S+Z info one\n\S+Z error two\n$/);
});
