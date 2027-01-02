import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { currentPlatform } from 'pomona-utils/platform';
import { SystemDriver } from '../src/drivers/system.ts';

const temporary = realpathSync.native(mkdtempSync(join(tmpdir(), 'pomona-system-test-')));
after(() => rmSync(temporary, { recursive: true, force: true }));

test('lists names and paths that are not ASCII', async () => {
    const dir = join(temporary, 'José');
    mkdirSync(dir);
    writeFileSync(join(dir, '日本.txt'), '');

    const driver = new SystemDriver(dir);
    const windows = currentPlatform().family === 'win32';
    const names = await (windows ? driver.dir() : driver.ls());
    assert.equal(names.trim(), '日本.txt');
    const paths = await (windows ? driver.dirRecursive() : driver.find());
    assert.equal(resolve(dir, paths.trim()), join(dir, '日本.txt'));
});
