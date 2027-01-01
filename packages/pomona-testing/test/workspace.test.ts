import assert from 'node:assert/strict';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { loadFixture, readFixture } from '../src/fixtures.ts';
import { Workspace } from '../src/workspace.ts';

const fixture = loadFixture('tiny-ts');

function workspace(t: TestContext): Workspace {
    const created = new Workspace('pomona-workspace-test-');
    t.after(() => created.remove());
    return created;
}

const hashOf = (dir: string) => readFixture('copy', dir).hash;

test('clones are independent of each other and of the original', (t) => {
    const space = workspace(t);
    const a = space.clone(fixture, 'a');
    const b = space.clone(fixture, 'b');
    assert.equal(hashOf(a.fixture.dir), fixture.hash);
    writeFileSync(join(a.fixture.dir, 'README.md'), 'changed');
    assert.equal(hashOf(b.fixture.dir), fixture.hash);
    assert.equal(loadFixture('tiny-ts').hash, fixture.hash);
});

test('reset undoes edits, additions and deletions since the snapshot', (t) => {
    const copy = workspace(t).clone(fixture, 'a');
    const { dir } = copy.fixture;
    assert.throws(() => copy.reset(), /snapshot/);
    writeFileSync(join(dir, 'setup.txt'), 'kept');
    copy.snapshot();
    const before = hashOf(dir);

    writeFileSync(join(dir, 'README.md'), 'changed');
    mkdirSync(join(dir, 'extra'));
    writeFileSync(join(dir, 'extra', 'new.txt'), 'new');
    rmSync(join(dir, 'src'), { recursive: true });
    copy.reset();
    assert.equal(hashOf(dir), before);
    assert.ok(existsSync(join(dir, 'setup.txt')));
    assert.ok(!existsSync(join(dir, 'extra')));
});

test('remove deletes everything', () => {
    const space = new Workspace('pomona-workspace-test-');
    space.clone(fixture, 'a').snapshot();
    space.remove();
    assert.ok(!existsSync(space.dir));
});
