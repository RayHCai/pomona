// Two ways to list files: `ls` stands in for a suite's backend and `find` for its
// baseline. The pairing means nothing; it is there to drive the plumbing end to end.

import { posix, relative, sep } from 'node:path';
import { exec } from '../../shared/measure/exec.ts';
import type { BaseBackend, Fixture } from '../../types.ts';

export interface ListBackend extends BaseBackend {
    /** Names directly inside `dir`, sorted. */
    list(dir: string): Promise<string[]>;
    /** Every file under `dir`, relative to it, `/`-separated and sorted. */
    walk(dir: string): Promise<string[]>;
}

export function lsBackend(): ListBackend {
    return {
        name: 'ls',
        async init(_fixture: Fixture) {},
        async cleanup() {},
        async list(dir) {
            const { stdout } = await exec('ls', ['-1A', dir]);
            return lines(stdout).sort();
        },
        async walk(dir) {
            // -p marks directories with a trailing slash; each subdirectory's section starts
            // with a blank line and "<path>:".
            const { stdout } = await exec('ls', ['-1RAp', dir]);
            const files: string[] = [];
            let current = dir;
            let lastBlank = true;
            for (const line of stdout.split('\n')) {
                if (line === '') {
                    lastBlank = true;
                    continue;
                }
                if (lastBlank && line.endsWith(':')) current = line.slice(0, -1);
                else if (!line.endsWith('/'))
                    files.push(toPosix(relative(dir, `${current}/${line}`)));
                lastBlank = false;
            }
            return files.sort();
        },
    };
}

export function findBackend(): ListBackend {
    return {
        name: 'find',
        async init(_fixture: Fixture) {},
        async cleanup() {},
        async list(dir) {
            const { stdout } = await exec('find', [dir, '-mindepth', '1', '-maxdepth', '1']);
            return lines(stdout)
                .map((path) => posix.basename(toPosix(path)))
                .sort();
        },
        async walk(dir) {
            const { stdout } = await exec('find', [dir, '-type', 'f']);
            return lines(stdout)
                .map((path) => toPosix(relative(dir, path)))
                .sort();
        },
    };
}

function lines(text: string): string[] {
    return text.split('\n').filter((line) => line !== '');
}

function toPosix(path: string): string {
    return sep === '/' ? path : path.split(sep).join('/');
}
