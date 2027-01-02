import assert from 'node:assert/strict';
import { test } from 'node:test';
import { add } from '../src/commands/add.ts';
import { done } from '../src/commands/done.ts';
import { list } from '../src/commands/list.ts';
import { memoryStore } from '../src/store.ts';
import { UsageError } from '../src/types.ts';

test('add gives each task the next id', () => {
    const store = memoryStore();
    assert.equal(add(['Buy', 'milk'], store), 'Added 1: Buy milk');
    assert.equal(add(['Call Sam', '--due', '2025-03-01'], store), 'Added 2: Call Sam');
    assert.deepEqual(store.load()[1], { id: 2, title: 'Call Sam', due: '2025-03-01', done: false });
});

test('add rejects an empty title and a bad date', () => {
    assert.throws(() => add([], memoryStore()), UsageError);
    assert.throws(() => add(['x', '--due', '2025-02-30'], memoryStore()), UsageError);
});

test('list hides finished tasks and sorts by due date', () => {
    const store = memoryStore();
    add(['Someday'], store);
    add(['Later', '--due', '2025-06-01'], store);
    add(['Soon', '--due', '2025-03-01'], store);
    done(['2'], store);
    assert.equal(list([], store), 'ID  DUE         TITLE\n3   2025-03-01  Soon\n1   -           Someday');
    assert.match(list(['--all'], store), /Later \(done\)/);
});

test('done rejects an unknown id', () => {
    assert.throws(() => done(['7'], memoryStore()), /there is no task 7/);
});
