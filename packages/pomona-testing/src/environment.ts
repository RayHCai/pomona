// The machine a recording came from. File systems behave differently by OS, so results
// are only comparable within the same environment.

import { spawnSync } from 'node:child_process';
import { cpus, release, totalmem, version } from 'node:os';
import { currentPlatform, type Os, type PlatformId } from 'pomona-utils/platform';

export interface Environment {
    platform: PlatformId;
    os: { release: string; version: string };
    cpu: { model: string; cores: number };
    memoryBytes: number;
    node: string;
    /** The Pomona commit measured, and whether there were uncommitted changes on top. */
    pomona: { commit: string | null; dirty: boolean | null };
}

export function captureEnvironment(platform = currentPlatform()): Environment {
    const cpuList = cpus();
    const status = run('git', ['status', '--porcelain']);
    return {
        platform: platform.id,
        os: { release: release(), version: osVersions[platform.os]() },
        cpu: { model: cpuList[0]?.model.trim() ?? 'unknown', cores: cpuList.length },
        memoryBytes: totalmem(),
        node: process.version,
        pomona: {
            commit: run('git', ['rev-parse', 'HEAD']),
            dirty: status === null ? null : status !== '',
        },
    };
}

const osVersions: Record<Os, () => string> = {
    // os.version() is the Darwin kernel's build string.
    darwin: () => {
        const product = run('sw_vers', ['-productVersion']);
        return product ? `macOS ${product}` : version();
    },
    linux: version,
    win32: version,
};

/** Trimmed stdout, or null if the command is missing or fails. */
function run(command: string, args: string[]): string | null {
    // From this package, so git finds the Pomona repo wherever the caller was started.
    const result = spawnSync(command, args, { cwd: import.meta.dirname, encoding: 'utf8' });
    return result.status === 0 ? result.stdout.trim() : null;
}
