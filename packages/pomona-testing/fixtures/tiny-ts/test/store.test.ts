import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileStore, nextId } from '../src/store.ts';

test('fileStore starts empty and reads back what it saved', (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'tasks-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const store = fileStore(join(dir, 'tasks.json'));
    assert.deepEqual(store.load(), []);
    const tasks = [{ id: 1, title: 'One', due: null, done: false }];
    store.save(tasks);
    assert.deepEqual(store.load(), tasks);
});

test('nextId never reuses the highest id', () => {
    assert.equal(nextId([]), 1);
    assert.equal(nextId([{ id: 4, title: '', due: null, done: true }]), 5);
});
