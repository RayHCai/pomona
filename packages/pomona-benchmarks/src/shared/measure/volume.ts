// Storage is measured as the drop in free space on a volume that holds nothing but this
// run. `du` can't be used: on APFS, btrfs, XFS (reflinks) and ReFS a cheap copy shares
// blocks with its source, and `du` counts every copy in full.

import { mkdirSync, rmSync, statfsSync } from 'node:fs';
import { join } from 'node:path';
import { exec } from './exec.ts';

export interface Volume {
    /** Directory to put the run in. */
    root: string;
    /** What it is, for the recording. */
    kind: string;
    /** Free bytes, after flushing pending writes. */
    freeBytes(): Promise<number>;
    detach(): Promise<void>;
}

/** Whether this OS has a volume helper yet. */
export function volumeSupported(): boolean {
    return process.platform === 'darwin';
}

/**
 * Make and mount a scratch volume under `dir`. macOS: a sparse APFS disk image, which
 * needs no root. Linux (loop device) and Windows (VHD) both need elevated rights and
 * aren't written yet.
 */
export async function createVolume(dir: string, sizeGiB = 4): Promise<Volume> {
    if (process.platform !== 'darwin') {
        throw new Error(`no storage volume helper for ${process.platform} yet`);
    }
    mkdirSync(dir, { recursive: true });
    const image = join(dir, 'volume.sparseimage');
    const mountPoint = join(dir, 'mnt');
    mkdirSync(mountPoint);
    await exec('hdiutil', [
        'create',
        '-quiet',
        '-type',
        'SPARSE',
        '-fs',
        'APFS',
        '-volname',
        'pomona-bench',
        '-size',
        `${sizeGiB}g`,
        image,
    ]);
    await exec('hdiutil', [
        'attach',
        '-quiet',
        '-nobrowse',
        '-noautoopen',
        '-owners',
        'off',
        '-mountpoint',
        mountPoint,
        image,
    ]);

    let attached = true;
    return {
        root: mountPoint,
        kind: 'apfs-sparse-image',
        async freeBytes() {
            await exec('sync', []);
            const stats = statfsSync(mountPoint);
            return stats.bavail * stats.bsize;
        },
        async detach() {
            if (attached) {
                const quiet = await exec('hdiutil', ['detach', '-quiet', mountPoint], {
                    check: false,
                });
                if (quiet.code !== 0) await exec('hdiutil', ['detach', '-force', mountPoint]);
                attached = false;
            }
            rmSync(dir, { recursive: true, force: true });
        },
    };
}
