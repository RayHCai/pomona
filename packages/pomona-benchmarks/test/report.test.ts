import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarize } from 'pomona-testing/measure/stats';
import { ratio } from '../src/report.ts';

test('ratio is run over baseline by median', () => {
    assert.equal(ratio(summarize([2, 2]), summarize([4, 4])), 0.5);
    assert.equal(ratio(summarize([2]), summarize([0])), null);
    assert.equal(ratio(null, summarize([1])), null);
});
