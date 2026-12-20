// Published as `bin/pomona`. Runs the native binary where install scripts are
// blocked; otherwise install.ts replaces this file with the binary itself.

import { spawnSync } from 'node:child_process';
import { resolveBinary } from './resolve.ts';

function launch(): void {
    const { error, signal, status } = spawnSync(resolveBinary(), process.argv.slice(2), {
        stdio: 'inherit',
    });
    if (error) throw error;
    // Die the same way the binary did, so the caller sees the signal.
    if (signal) process.kill(process.pid, signal);
    process.exitCode = status ?? 1;
}

try {
    launch();
} catch (error) {
    console.error(`pomona: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
}
