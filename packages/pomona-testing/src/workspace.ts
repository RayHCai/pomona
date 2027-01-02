// A temporary directory holding private copies of fixtures, for anything that runs
// against a fixture and may change it.
//
//   const workspace = new Workspace();
//   try {
//       const copy = workspace.clone(loadFixture('tiny-ts'), 'agent');
//       copy.snapshot();
//       // ...change files in copy.fixture.dir...
//       copy.reset();
//   } finally {
//       workspace.remove();
//   }

import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cloneTree } from './clone.ts';
import type { Fixture } from './fixtures.ts';

export class Workspace {
    readonly dir: string;

    constructor(prefix = 'pomona-') {
        // The real path, because tools report it instead of macOS's /var symlink.
        this.dir = realpathSync.native(mkdtempSync(join(tmpdir(), prefix)));
    }

    /** Copy a fixture in. `name` tells apart the copies in this workspace. */
    clone(fixture: Fixture, name: string): WorkingCopy {
        const root = join(this.dir, name);
        mkdirSync(root);
        const dir = join(root, 'work');
        cloneTree(fixture.dir, dir);
        return new WorkingCopy({ ...fixture, dir }, join(root, 'snapshot'));
    }

    /** Delete every copy. Throws if anything is left behind. */
    remove(): void {
        removeTree(this.dir);
        if (existsSync(this.dir)) throw new Error(`cleanup left ${this.dir} behind`);
    }
}

export class WorkingCopy {
    /** The fixture, with `dir` pointing at this copy. */
    readonly fixture: Fixture;
    readonly #snapshotDir: string;

    constructor(fixture: Fixture, snapshotDir: string) {
        this.fixture = fixture;
        this.#snapshotDir = snapshotDir;
    }

    /** Remember the copy as it is now, for `reset`. Replaces any earlier snapshot. */
    snapshot(): void {
        removeTree(this.#snapshotDir);
        cloneTree(this.fixture.dir, this.#snapshotDir);
    }

    /** Put the copy back to its last snapshot. */
    reset(): void {
        if (!existsSync(this.#snapshotDir)) throw new Error('reset() needs a snapshot() first');
        removeTree(this.fixture.dir);
        cloneTree(this.#snapshotDir, this.fixture.dir);
    }
}

function removeTree(dir: string): void {
    // Windows refuses to delete a file that another process still has open, so retry.
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
