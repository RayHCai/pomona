// Copy a directory tree as cheaply as the file system allows, for fixture copies and
// resets. Node's COPYFILE_FICLONE makes a full copy on macOS, so use the system cp:
// clonefile on APFS, reflinks on btrfs and XFS, a plain copy anywhere else.

import { spawnSync } from 'node:child_process';
import { cpSync } from 'node:fs';

export function cloneTree(from: string, to: string): void {
    const args =
        process.platform === 'darwin'
            ? ['-cR', from, to]
            : process.platform === 'linux'
              ? ['-a', '--reflink=auto', from, to]
              : null;
    if (!args) {
        cpSync(from, to, { recursive: true });
        return;
    }
    const result = spawnSync('cp', args, { encoding: 'utf8' });
    if (result.status !== 0) {
        throw new Error(
            `cp ${args.join(' ')} failed: ${result.stderr.trim() || result.error?.message}`,
        );
    }
}
