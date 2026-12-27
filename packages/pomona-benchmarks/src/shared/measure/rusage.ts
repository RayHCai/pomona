// Per-process CPU and memory from the OS, via /usr/bin/time. Node can't report a
// child's rusage itself.

import { spawnSync } from 'node:child_process';

export interface Rusage {
    userMs: number;
    sysMs: number;
    peakRssBytes: number;
}

export interface TimeWrapper {
    path: string;
    /** Flag that turns on the full report: `-l` on macOS, `-v` for GNU time. */
    flag: string;
    parse(stderr: string): { rusage: Rusage; stderr: string } | null;
}

let detected: TimeWrapper | null | undefined;

/** The wrapper for this OS, or null where there is none (Windows, Linux without GNU time). */
export function timeWrapper(): TimeWrapper | null {
    if (detected !== undefined) return detected;
    detected = null;
    if (process.platform === 'darwin') {
        detected = { path: '/usr/bin/time', flag: '-l', parse: parseBsdTime };
    } else if (process.platform === 'linux') {
        const probe = spawnSync('/usr/bin/time', ['--version'], { encoding: 'utf8' });
        if (probe.status === 0 && /GNU/.test(`${probe.stdout}${probe.stderr}`)) {
            detected = { path: '/usr/bin/time', flag: '-v', parse: parseGnuTime };
        }
    }
    return detected;
}

/**
 * macOS `time -l`. The report is appended to the command's own stderr and starts with
 * `<real> real <user> user <sys> sys`. Times have 10 ms resolution; RSS is in bytes.
 */
export function parseBsdTime(stderr: string): { rusage: Rusage; stderr: string } | null {
    const header = /^\s*[\d.]+ real\s+([\d.]+) user\s+([\d.]+) sys\s*$/gm;
    let match: RegExpExecArray | null = null;
    for (let next = header.exec(stderr); next; next = header.exec(stderr)) match = next;
    if (!match) return null;
    const report = stderr.slice(match.index);
    const rss = /^\s*(\d+)\s+maximum resident set size\s*$/m.exec(report);
    if (!rss) return null;
    return {
        rusage: {
            userMs: Number(match[1]) * 1000,
            sysMs: Number(match[2]) * 1000,
            peakRssBytes: Number(rss[1]),
        },
        stderr: stderr.slice(0, match.index),
    };
}

/** GNU `time -v`. The report starts with a tab and `Command being timed:`; RSS is in KiB. */
export function parseGnuTime(stderr: string): { rusage: Rusage; stderr: string } | null {
    let start = stderr.lastIndexOf('\tCommand being timed:');
    if (start === -1) return null;
    const exited = stderr.lastIndexOf('Command exited with non-zero status', start);
    if (exited !== -1 && !stderr.slice(exited, start).trim().includes('\n')) start = exited;
    const report = stderr.slice(start);
    const user = /User time \(seconds\): ([\d.]+)/.exec(report);
    const sys = /System time \(seconds\): ([\d.]+)/.exec(report);
    const rss = /Maximum resident set size \(kbytes\): (\d+)/.exec(report);
    if (!user || !sys || !rss) return null;
    return {
        rusage: {
            userMs: Number(user[1]) * 1000,
            sysMs: Number(sys[1]) * 1000,
            peakRssBytes: Number(rss[1]) * 1024,
        },
        stderr: stderr.slice(0, start),
    };
}
