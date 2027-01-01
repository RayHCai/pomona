// Node's own file system calls, with no process to start.

import { readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

export class NodeFsDriver {
    readonly #dir: string;

    constructor(dir: string) {
        this.#dir = dir;
    }

    /** Names directly inside `path`, sorted. */
    async list(path = '.'): Promise<string[]> {
        return (await readdir(join(this.#dir, path))).sort();
    }

    /** Every file, relative, `/`-separated and sorted. */
    async walk(): Promise<string[]> {
        const entries = await readdir(this.#dir, { recursive: true, withFileTypes: true });
        return entries
            .filter((entry) => entry.isFile())
            .map((entry) => relative(this.#dir, join(entry.parentPath, entry.name)))
            .map((path) => path.split(sep).join('/'))
            .sort();
    }
}
