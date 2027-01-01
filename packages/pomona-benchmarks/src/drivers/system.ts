// The file-listing commands each platform comes with. Each returns what the command printed.

import { join } from 'node:path';
import { exec } from 'pomona-testing/measure/exec';

export class SystemDriver {
    readonly #dir: string;

    constructor(dir: string) {
        this.#dir = dir;
    }

    /** Unix. Names directly inside `path`, one per line. */
    ls(path = '.'): Promise<string> {
        return this.#stdout('ls', ['-A'], path);
    }

    /** Windows. Names directly inside `path`, one per line. */
    dir(path = '.'): Promise<string> {
        return this.#stdout('cmd', ['/c', 'dir', '/b', '/a'], path);
    }

    /** Unix. Every file, one per line, as `./path`. */
    find(): Promise<string> {
        return this.#stdout('find', ['.', '-type', 'f']);
    }

    /** Windows. Every file, one per line, as an absolute path. */
    dirRecursive(): Promise<string> {
        return this.#stdout('cmd', ['/c', 'dir', '/s', '/b', '/a-d']);
    }

    async #stdout(command: string, args: string[], path = '.'): Promise<string> {
        const { stdout } = await exec(command, args, { cwd: join(this.#dir, path) });
        return stdout;
    }
}
