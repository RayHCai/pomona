// Fixtures are whole codebases, one per folder in fixtures/, committed as they are.

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

export interface Fixture {
    /** Folder name in `fixtures/`. */
    id: string;
    /** sha256 over every file's path and bytes, so results name the exact fixture they used. */
    hash: string;
    /** The committed folder as loaded; a workspace's own copy once cloned. */
    dir: string;
    /** Every file, relative to `dir`, `/`-separated and sorted. */
    files: readonly string[];
}

const fixturesDir = join(import.meta.dirname, '..', 'fixtures');

/** Ids of every fixture, sorted. */
export function listFixtures(): string[] {
    return readdirSync(fixturesDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort();
}

/** Read a fixture. Clone it into a Workspace before changing anything in it. */
export function loadFixture(id: string): Fixture {
    if (!listFixtures().includes(id)) {
        throw new Error(`unknown fixture "${id}" (fixtures: ${listFixtures().join(', ')})`);
    }
    return readFixture(id, join(fixturesDir, id));
}

/** Read any directory as a fixture. */
export function readFixture(id: string, dir: string): Fixture {
    if (!existsSync(dir)) throw new Error(`fixture "${id}": ${dir} does not exist`);
    const files: string[] = [];
    for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
        if (entry.isDirectory()) continue;
        const path = relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/');
        // Symlinks don't survive a checkout on some Windows machines.
        if (!entry.isFile()) throw new Error(`fixture "${id}": ${path} is not a regular file`);
        files.push(path);
    }
    files.sort();

    const hash = createHash('sha256');
    for (const path of files) {
        hash.update(path).update('\0');
        hash.update(readFileSync(join(dir, path))).update('\0');
    }
    return { id, hash: hash.digest('hex'), dir, files };
}
