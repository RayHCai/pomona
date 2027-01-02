import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarize } from '../src/measure/stats.ts';

test('summarize gives median, nearest-rank p95 and min', () => {
    const values = Array.from({ length: 20 }, (_, i) => 20 - i); // 20..1, unsorted on purpose
    assert.deepEqual(summarize(values), { n: 20, median: 10.5, p95: 19, min: 1 });
    assert.deepEqual(summarize([3, 1, 2]), { n: 3, median: 2, p95: 3, min: 1 });
    assert.equal(summarize([]), null);
});
