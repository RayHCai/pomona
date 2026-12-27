// The machine a recording came from. File systems behave differently by OS, so results
// are only comparable within the same environment.

import { spawnSync } from 'node:child_process';
import { arch, cpus, platform, release, totalmem, version } from 'node:os';
import type { CacheState } from './shared/measure/cache.ts';

export interface Environment {
    os: { platform: string; release: string; version: string };
    arch: string;
    cpu: { model: string; cores: number };
    memoryBytes: number;
    /** File system the run's files live on, e.g. apfs, ext4, btrfs, ntfs. */
    fileSystem: string | null;
    disk: 'ssd' | 'hdd' | null;
    node: string;
    git: string | null;
    pomona: { commit: string | null; dirty: boolean | null };
    cache: CacheState;
}

export function captureEnvironment(runDir: string, cache: CacheState): Environment {
    const cpuList = cpus();
    const status = run('git', ['status', '--porcelain']);
    return {
        os: { platform: platform(), release: release(), version: osVersion() },
        arch: arch(),
        cpu: { model: cpuList[0]?.model.trim() ?? 'unknown', cores: cpuList.length },
        memoryBytes: totalmem(),
        fileSystem: fileSystem(runDir),
        disk: diskType(),
        node: process.version,
        git: run('git', ['--version'])?.replace(/^git version /, '') ?? null,
        pomona: {
            commit: run('git', ['rev-parse', 'HEAD']),
            dirty: status === null ? null : status !== '',
        },
        cache,
    };
}

function osVersion(): string {
    if (process.platform === 'darwin') {
        const product = run('sw_vers', ['-productVersion']);
        if (product) return `macOS ${product}`;
    }
    return version();
}

function fileSystem(dir: string): string | null {
    if (process.platform === 'linux') return run('stat', ['-f', '-c', '%T', dir]);
    if (process.platform === 'darwin') {
        // `mount` lines look like: /dev/disk3s1 on /System/Volumes/Data (apfs, local, ...)
        let best: { point: string; type: string } | null = null;
        for (const line of (run('mount', []) ?? '').split('\n')) {
            const match = / on (.+) \(([^,)]+)/.exec(line);
            if (!match) continue;
            const [, point = '', type = ''] = match;
            const inside =
                dir === point || dir.startsWith(point.endsWith('/') ? point : `${point}/`);
            if (inside && (!best || point.length > best.point.length)) best = { point, type };
        }
        return best?.type ?? null;
    }
    return null;
}

function diskType(): 'ssd' | 'hdd' | null {
    if (process.platform === 'darwin') {
        const info = run('diskutil', ['info', '/']);
        const solid = info && /Solid State:\s+(Yes|No)/.exec(info);
        return solid ? (solid[1] === 'Yes' ? 'ssd' : 'hdd') : null;
    }
    if (process.platform === 'linux') {
        const source = run('findmnt', ['-n', '-o', 'SOURCE', '/']);
        const rota = source && run('lsblk', ['-d', '-n', '-o', 'ROTA', source]);
        return rota === '0' ? 'ssd' : rota === '1' ? 'hdd' : null;
    }
    return null;
}

/** Trimmed stdout, or null if the command is missing or fails. */
function run(command: string, args: string[]): string | null {
    const result = spawnSync(command, args, { encoding: 'utf8' });
    return result.status === 0 ? result.stdout.trim() : null;
}
