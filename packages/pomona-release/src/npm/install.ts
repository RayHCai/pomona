// Published as `install.js`, the postinstall script. Replaces the JS launcher
// with the native binary to save Node's startup time on every call. This is
// only an optimization, so a failure leaves the launcher in place and never
// fails the install.

import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { resolveInstalledBinary } from './resolve.ts';

/** Whether bin/pomona has to stay a JS file because it is run through `node`. */
function needsLauncher(): boolean {
    // npm's .cmd shim on Windows, and Yarn everywhere.
    return process.platform === 'win32' || /\byarn\//.test(process.env.npm_config_user_agent ?? '');
}

function install(): void {
    const { version } = JSON.parse(readFileSync(join(__dirname, 'package.json'), 'utf8'));
    const binary = resolveInstalledBinary();
    const actual = execFileSync(binary, ['--version'], { encoding: 'utf8' }).trim();
    if (actual !== version) {
        throw new Error(`expected version ${version}, but ${binary} is ${actual}`);
    }

    const launcher = join(__dirname, 'bin', 'pomona');
    const temporary = `${launcher}.${process.pid}.tmp`;
    try {
        copyFileSync(binary, temporary);
        chmodSync(temporary, 0o755);
        renameSync(temporary, launcher);
    } finally {
        rmSync(temporary, { force: true });
    }
}

if (!needsLauncher()) {
    try {
        install();
    } catch (error) {
        console.warn(
            `pomona: keeping the JS launcher: ${error instanceof Error ? error.message : error}`,
        );
    }
}
