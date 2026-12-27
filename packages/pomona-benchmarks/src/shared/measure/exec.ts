// Run an external command inside a sample. Every process a backend starts should go
// through here, so its CPU and memory count toward the sample.

import { spawn } from 'node:child_process';
import { basename } from 'node:path';
import { performance } from 'node:perf_hooks';
import { currentMeter } from './meter.ts';
import { type Rusage, timeWrapper } from './rusage.ts';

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

/**
 * Inside a meter that measures compute, the command runs under /usr/bin/time, which
 * costs one extra fork and exec (about 1 ms on macOS) within the timed part. Both
 * sides of a comparison pay it; pass --no-compute for timings without it.
 */
export async function exec(
    command: string,
    args: readonly string[],
    options: ExecOptions = {},
): Promise<ExecResult> {
    const meter = currentMeter();
    const wrapper = meter?.computeComplete ? timeWrapper() : null;
    const [file, argv] = wrapper
        ? [wrapper.path, [wrapper.flag, command, ...args]]
        : [command, [...args]];

    const start = performance.now();
    const raw = await spawnCollect(file, argv, options);
    meter?.addPhase(`exec:${basename(command)}`, performance.now() - start);

    let stderr = raw.stderr;
    let rusage: Rusage | null = null;
    if (wrapper) {
        const parsed = wrapper.parse(raw.stderr);
        if (parsed) ({ rusage, stderr } = parsed);
    }
    if (meter) meter.addProcess(rusage);

    const result = { code: raw.code, stdout: raw.stdout, stderr };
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
