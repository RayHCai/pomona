import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareDue, isDate } from '../src/format/date.ts';
import { table } from '../src/format/table.ts';

test('isDate accepts only real dates', () => {
    assert.equal(isDate('2024-02-29'), true);
    assert.equal(isDate('2025-02-29'), false);
    assert.equal(isDate('2025-3-1'), false);
});

test('compareDue puts missing dates last', () => {
    const dates = [null, '2025-06-01', '2025-03-01'];
    assert.deepEqual(dates.sort(compareDue), ['2025-03-01', '2025-06-01', null]);
});

test('table pads every column but the last', () => {
    assert.equal(table([['a', 'b'], ['long', 'c']]), 'a     b\nlong  c');
});
