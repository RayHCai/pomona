// Run an external command inside a sample. Every process a sample starts should go
// through here, so its time is recorded as a phase.

import { spawn } from 'node:child_process';
import { basename } from 'node:path';
import { performance } from 'node:perf_hooks';
import { recordPhase, recordProcess } from './meter.ts';

export interface ExecOptions {
    cwd?: string;
    env?: NodeJS.ProcessEnv;
    input?: string;
    /** Throw on a non-zero exit. Default true. */
    check?: boolean;
    /** Kill the program and throw after this long, even if `check` is false. Default 5 minutes. */
    timeoutMs?: number;
    /** What the program writes its output in. Default `utf8`. */
    encoding?: BufferEncoding;
}

export interface ExecResult {
    code: number;
    stdout: string;
    stderr: string;
}

const DEFAULT_TIMEOUT_MS = 5 * 60_000;

/** What a write fails with, depending on the platform, once the program has closed its stdin. */
const closedStdin = new Set(['EPIPE', 'ECONNRESET', 'EOF']);

export async function exec(
    command: string,
    args: readonly string[],
    options: ExecOptions = {},
): Promise<ExecResult> {
    const start = performance.now();
    const result = await spawnCollect(command, [...args], options);
    // Without Windows' .exe, so a phase has the same name on every platform.
    recordPhase(`exec:${basename(command).replace(/\.exe$/i, '')}`, performance.now() - start);
    recordProcess();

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
        let timer: NodeJS.Timeout | undefined;
        const fail = (error: Error) => {
            clearTimeout(timer);
            reject(error);
        };
        child.on('error', fail);
        // Out of file descriptors, Node makes no streams, whatever the types say, and
        // emits 'error' afterwards.
        if (!child.stdout) return;

        const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
        timer = setTimeout(() => {
            child.kill('SIGKILL');
            // A process the program started can outlive it and hold these open, so don't
            // wait for 'close'.
            child.stdin.destroy();
            child.stdout.destroy();
            child.stderr.destroy();
            reject(new Error(`${file} ${args.join(' ')} timed out after ${timeoutMs} ms`));
        }, timeoutMs);
        const encoding = options.encoding ?? 'utf8';
        const stdout: Buffer[] = [];
        const stderr: Buffer[] = [];
        child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
        child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
        // A program may exit without reading all its input. Its exit code says whether
        // that was a failure.
        child.stdin.on('error', (error: NodeJS.ErrnoException) => {
            if (!closedStdin.has(error.code ?? '')) fail(error);
        });
        child.on('close', (code, signal) => {
            clearTimeout(timer);
            resolve({
                code: code ?? (signal ? 128 : 1),
                stdout: Buffer.concat(stdout).toString(encoding),
                stderr: Buffer.concat(stderr).toString(encoding),
            });
        });
        child.stdin.end(options.input);
    });
}
