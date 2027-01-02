import assert from 'node:assert/strict';
import {
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    readlinkSync,
    rmSync,
    statSync,
    symlinkSync,
    utimesSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { currentPlatform, platforms } from 'pomona-utils/platform';
import { cloneTree } from '../src/clone.ts';

const temporary = mkdtempSync(join(tmpdir(), 'pomona-clone-'));
after(() => rmSync(temporary, { recursive: true, force: true }));

const from = join(temporary, 'from');
const old = new Date('2020-01-02T03:04:05Z');
mkdirSync(join(from, 'sub'), { recursive: true });
writeFileSync(join(from, 'sub', 'file.txt'), 'hello');
utimesSync(join(from, 'sub', 'file.txt'), old, old);
const symlinks = trySymlink();

/** Windows allows symlinks only in developer mode or as an administrator. */
function trySymlink(): boolean {
    try {
        symlinkSync('file.txt', join(from, 'sub', 'link'));
        return true;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EPERM') return false;
        throw error;
    }
}

// The Windows copy uses only Node, so it can be checked from any platform.
const windows = platforms.find(({ os }) => os === 'win32');
for (const platform of new Set([currentPlatform(), windows])) {
    test(`the ${platform?.os} copy keeps content, times and relative symlinks`, () => {
        const to = join(temporary, `to-${platform?.id}`);
        cloneTree(from, to, platform);
        assert.equal(readFileSync(join(to, 'sub', 'file.txt'), 'utf8'), 'hello');
        assert.equal(statSync(join(to, 'sub', 'file.txt')).mtimeMs, old.getTime());
        if (symlinks) assert.equal(readlinkSync(join(to, 'sub', 'link')), 'file.txt');
    });
}

test('refuses to copy onto something that exists', () => {
    const to = join(temporary, 'existing');
    mkdirSync(to);
    assert.throws(() => cloneTree(from, to), /already exists/);
    assert.deepEqual(readdirSync(to), []);
});
