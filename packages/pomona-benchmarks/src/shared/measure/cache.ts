// Drop the OS file cache before a cold-cache sample. Needs root, and never prompts:
// run `sudo -v` first, or give the command passwordless sudo.

import { exec } from './exec.ts';

export type CacheState = 'warm' | 'cold';

export async function dropFileCache(): Promise<void> {
    switch (process.platform) {
        case 'darwin':
            await exec('sudo', ['-n', 'purge']);
            return;
        case 'linux':
            await exec('sudo', ['-n', 'sh', '-c', 'sync && echo 3 > /proc/sys/vm/drop_caches']);
            return;
        default:
            throw new Error(`dropping the file cache isn't supported on ${process.platform}`);
    }
}
