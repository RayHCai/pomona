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
        return this.#cmd(['dir', '/b', '/a'], path);
    }

    /** Unix. Every file, one per line, as `./path`. */
    find(): Promise<string> {
        return this.#stdout('find', ['.', '-type', 'f']);
    }

    /** Windows. Every file, one per line, as an absolute path. */
    dirRecursive(): Promise<string> {
        return this.#cmd(['dir', '/s', '/b', '/a-d']);
    }

    /** `/u` makes cmd's own commands print UTF-16, not the console's code page. */
    #cmd(args: string[], path?: string): Promise<string> {
        return this.#stdout('cmd', ['/u', '/c', ...args], path, 'utf16le');
    }

    async #stdout(
        command: string,
        args: string[],
        path = '.',
        encoding: BufferEncoding = 'utf8',
    ): Promise<string> {
        const { stdout } = await exec(command, args, { cwd: join(this.#dir, path), encoding });
        return stdout;
    }
}
