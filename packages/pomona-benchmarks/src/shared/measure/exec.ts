// Run an external command inside a sample. Every process a backend starts should go
// through here, so its time is recorded as a phase of the sample.

import { spawn } from 'node:child_process';
import { basename } from 'node:path';
import { performance } from 'node:perf_hooks';
import { currentMeter } from './meter.ts';

export interface ExecOptions {
    cwd?: string;
    env?: NodeJS.ProcessEnv;
    input?: string;
    /** Throw on a non-zero exit. Default true. */
    check?: boolean;
}

export interface ExecResult {
    code: number;
    stdout: string;
    stderr: string;
}

export async function exec(
    command: string,
    args: readonly string[],
    options: ExecOptions = {},
): Promise<ExecResult> {
    const meter = currentMeter();
    const start = performance.now();
    const result = await spawnCollect(command, [...args], options);
    meter?.addPhase(`exec:${basename(command)}`, performance.now() - start);
    meter?.addProcess();

    if (options.check !== false && result.code !== 0) {
        throw new Error(
            `${command} ${args.join(' ')} exited with ${result.code}\n${result.stderr.trim()}`,
        );
    }
    return result;
}

function spawnCollect(file: string, args: string[], options: ExecOptions): Promise<ExecResult> {
    return new Promise((resolve, reject) => {
        const child = spawn(file, args, {
            cwd: options.cwd,
            env: options.env ?? process.env,
        });
        const stdout: Buffer[] = [];
        const stderr: Buffer[] = [];
        child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
        child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
        child.on('error', reject);
        child.on('close', (code, signal) =>
            resolve({
                code: code ?? (signal ? 128 : 1),
                stdout: Buffer.concat(stdout).toString('utf8'),
                stderr: Buffer.concat(stderr).toString('utf8'),
            }),
        );
        child.stdin.end(options.input);
    });
}
