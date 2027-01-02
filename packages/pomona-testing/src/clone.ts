// Copy a directory tree as cheaply as the file system allows, for fixture copies and
// resets. On every platform the copy keeps modification times, and symlinks stay as
// they were written.

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync } from 'node:fs';
import { currentPlatform, type Os } from 'pomona-utils/platform';

/** Copy the directory `from` to `to`, which must not exist yet. */
export function cloneTree(from: string, to: string, platform = currentPlatform()): void {
    // cp would copy into an existing directory instead of failing.
    if (existsSync(to)) throw new Error(`can't copy ${from}: ${to} already exists`);
    cloners[platform.os](from, to);
}

// Node's COPYFILE_FICLONE makes a full copy on macOS, so use the system cp where there
// is one: clonefile on APFS, reflinks on btrfs and XFS, a plain copy anywhere else.
const cloners: Record<Os, (from: string, to: string) => void> = {
    darwin: (from, to) => cp(['-cRp', from, to]),
    linux: (from, to) => cp(['-a', '--reflink=auto', from, to]),
    win32: (from, to) =>
        cpSync(from, to, { recursive: true, preserveTimestamps: true, verbatimSymlinks: true }),
};

function cp(args: string[]): void {
    const result = spawnSync('cp', args, { encoding: 'utf8' });
    if (result.status !== 0) {
        throw new Error(
            `cp ${args.join(' ')} failed: ${result.stderr?.trim() || result.error?.message}`,
        );
    }
}
