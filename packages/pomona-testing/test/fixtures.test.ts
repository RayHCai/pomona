import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { listFixtures, loadFixture, readFixture } from '../src/fixtures.ts';

const temporary = mkdtempSync(join(tmpdir(), 'pomona-fixtures-'));
after(() => rmSync(temporary, { recursive: true, force: true }));

for (const id of listFixtures()) {
    const fixture = loadFixture(id);

    test(`${id}: paths work on every platform`, () => {
        const lower = fixture.files.map((path) => path.toLowerCase());
        assert.equal(new Set(lower).size, lower.length, 'two paths differ only by case');
        for (const path of fixture.files) {
            assert.ok(path.length <= 150, `${path} is too long for Windows once cloned`);
            for (const name of path.split('/')) {
                assert.doesNotMatch(name, /[<>:"\\|?*]|[. ]$/, `${path}: not a Windows name`);
                assert.doesNotMatch(name, /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i, path);
            }
        }
    });
}

test('git never converts line endings in a fixture, so hashes match on every OS', () => {
    // A fixture's own .gitattributes would override the rule in the root one.
    for (const id of listFixtures()) {
        const { dir, files } = loadFixture(id);
        const output = execFileSync('git', ['check-attr', '-z', '--stdin', 'text'], {
            cwd: dir,
            input: files.join('\0'),
            encoding: 'utf8',
        });
        // path, attribute, value, repeated
        const values = output.split('\0').filter((_, i) => i % 3 === 2);
        assert.equal(values.length, files.length);
        for (const [i, value] of values.entries()) {
            assert.equal(value, 'unset', `${id}/${files[i]}: needs -text in .gitattributes`);
        }
    }
});

test('fixture-hash prints hashes, and fails on an unknown id', () => {
    const script = join(import.meta.dirname, '..', 'src', 'fixture-hash.ts');
    const run = (...args: string[]) =>
        execFileSync(process.execPath, [script, ...args], { encoding: 'utf8', stdio: 'pipe' });
    assert.equal(run('tiny-ts'), `tiny-ts  ${loadFixture('tiny-ts').hash}\n`);
    assert.equal(run().trimEnd().split('\n').length, listFixtures().length);
    assert.throws(() => run('nope'), /unknown fixture "nope"/);
});

test('the hash follows the content, not the location', () => {
    const original = loadFixture('tiny-ts');
    const dir = join(temporary, 'copy');
    cpSync(original.dir, dir, { recursive: true });
    assert.equal(readFixture('copy', dir).hash, original.hash);
    writeFileSync(join(dir, 'README.md'), 'changed');
    assert.notEqual(readFixture('copy', dir).hash, original.hash);
});

test('an unknown fixture error names the known ones', () => {
    assert.throws(() => loadFixture('nope'), /unknown fixture "nope" \(fixtures: .*tiny-ts/);
});
