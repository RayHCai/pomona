// Node's own file system calls, with no process to start.

import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

export class NodeFsDriver {
    readonly #dir: string;

    constructor(dir: string) {
        this.#dir = dir;
    }

    /** Names directly inside `path`, in no set order. */
    list(path = '.'): Promise<string[]> {
        return readdir(join(this.#dir, path));
    }

    /** Every file, as an absolute path, in no set order. */
    async walk(): Promise<string[]> {
        const entries = await readdir(this.#dir, { recursive: true, withFileTypes: true });
        return entries
            .filter((entry) => entry.isFile())
            .map((entry) => join(entry.parentPath, entry.name));
    }
}
