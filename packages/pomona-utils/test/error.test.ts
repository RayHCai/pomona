import assert from 'node:assert/strict';
import { test } from 'node:test';
import { errorMessage } from '../src/error.ts';

test('errorMessage handles errors and other thrown values', () => {
    assert.equal(errorMessage(new Error('broken')), 'broken');
    assert.equal(errorMessage('broken'), 'broken');
    assert.equal(errorMessage(undefined), 'undefined');
});
