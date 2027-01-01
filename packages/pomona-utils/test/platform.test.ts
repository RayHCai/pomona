import assert from 'node:assert/strict';
import { test } from 'node:test';
import { currentPlatform, platforms } from '../src/platform.ts';

test('every id is its os and cpu', () => {
    for (const { id, os, cpu } of platforms) assert.equal(id, `${os}-${cpu}`);
});

test('currentPlatform is the running platform', () => {
    const { os, cpu } = currentPlatform();
    assert.deepEqual([os, cpu], [process.platform, process.arch]);
});
