import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { type FixtureSpec, fixtureSpec, generateFixture } from '../src/fixtures.ts';

const temporary = mkdtempSync(join(tmpdir(), 'pomona-fixtures-'));
after(() => rmSync(temporary, { recursive: true, force: true }));

test('the same spec always gives the same bytes', () => {
    const spec = fixtureSpec('tiny');
    const a = generateFixture(spec, join(temporary, 'a'));
    const b = generateFixture(spec, join(temporary, 'b'));
    assert.equal(a.hash, b.hash);
    assert.deepEqual(a.files, b.files);
    assert.equal(a.files.length, 1 + 4 * 8 + 3 * 5);
    assert.ok(a.files.includes('node_modules/pkg0/lib0.js'));
    assert.deepEqual(readdirSync(join(temporary, 'a')).sort(), [
        'README.md',
        'node_modules',
        'src',
    ]);
});

test('a different seed gives a different hash', () => {
    const spec: FixtureSpec = { ...fixtureSpec('tiny'), seed: 2 };
    const a = generateFixture(fixtureSpec('tiny'), join(temporary, 'c'));
    const b = generateFixture(spec, join(temporary, 'd'));
    assert.notEqual(a.hash, b.hash);
});
