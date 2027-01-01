// The file-listing commands each platform comes with.

import { join, relative, sep } from 'node:path';
import { exec } from 'pomona-testing/measure/exec';

export class SystemDriver {
    readonly #dir: string;

    constructor(dir: string) {
        this.#dir = dir;
    }

    /** Unix. Names directly inside `path`, sorted. */
    ls(path = '.'): Promise<string[]> {
        return this.#execLines('ls', ['-A'], path);
    }

    /** Windows. Names directly inside `path`, sorted. */
    dir(path = '.'): Promise<string[]> {
        return this.#execLines('cmd', ['/c', 'dir', '/b', '/a'], path);
    }

    /** Unix. Every file, relative, `/`-separated and sorted. */
    async find(): Promise<string[]> {
        const lines = await this.#execLines('find', ['.', '-type', 'f']);
        return lines.map((line) => line.replace(/^\.\//, '')).sort();
    }

    /** Windows. Every file, relative, `/`-separated and sorted. */
    async dirRecursive(): Promise<string[]> {
        // With /s, dir prints absolute paths.
        const lines = await this.#execLines('cmd', ['/c', 'dir', '/s', '/b', '/a-d']);
        return lines.map((line) => relative(this.#dir, line).split(sep).join('/')).sort();
    }

    /** Run a command in `path` and return the lines it prints, sorted. */
    async #execLines(command: string, args: string[], path = '.'): Promise<string[]> {
        const { stdout } = await exec(command, args, { cwd: join(this.#dir, path) });
        return stdout.split(/\r?\n/).filter(Boolean).sort();
    }
}
