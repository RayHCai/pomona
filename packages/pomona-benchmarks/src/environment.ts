// The machine a recording came from. File systems behave differently by OS, so results
// are only comparable within the same environment.

import { spawnSync } from 'node:child_process';
import { arch, cpus, platform, release, totalmem, version } from 'node:os';

export interface Environment {
    os: { platform: string; release: string; version: string };
    arch: string;
    cpu: { model: string; cores: number };
    memoryBytes: number;
    node: string;
    git: string | null;
    pomona: { commit: string | null; dirty: boolean | null };
}

export function captureEnvironment(): Environment {
    const cpuList = cpus();
    const status = run('git', ['status', '--porcelain']);
    return {
        os: { platform: platform(), release: release(), version: osVersion() },
        arch: arch(),
        cpu: { model: cpuList[0]?.model.trim() ?? 'unknown', cores: cpuList.length },
        memoryBytes: totalmem(),
        node: process.version,
        git: run('git', ['--version'])?.replace(/^git version /, '') ?? null,
        pomona: {
            commit: run('git', ['rev-parse', 'HEAD']),
            dirty: status === null ? null : status !== '',
        },
    };
}

function osVersion(): string {
    if (process.platform === 'darwin') {
        const product = run('sw_vers', ['-productVersion']);
        if (product) return `macOS ${product}`;
    }
    return version();
}

/** Trimmed stdout, or null if the command is missing or fails. */
function run(command: string, args: string[]): string | null {
    const result = spawnSync(command, args, { encoding: 'utf8' });
    return result.status === 0 ? result.stdout.trim() : null;
}
