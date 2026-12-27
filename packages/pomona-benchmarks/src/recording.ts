// A recording keeps every raw sample, so stats can be recomputed and runs compared
// across commits. Recordings are gitignored.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Environment } from './environment.ts';
import type { Params } from './types.ts';

export const RECORDING_SCHEMA = 1;

export interface Recording {
    schema: typeof RECORDING_SCHEMA;
    suite: string;
    startedAt: string;
    finishedAt: string;
    options: {
        iterations: number;
        warmup: number;
        /** Backend names, suite backend first. */
        backends: string[];
        compute: boolean;
        storage: string | null;
    };
    environment: Environment;
    fixtures: { id: string; hash: string }[];
    cases: CaseRecord[];
}

export interface CaseRecord {
    name: string;
    fixture: string;
    params: Params;
    /** Set when the case is a replayed trace. */
    trace?: string;
    samples: Sample[];
    /** Set when a step failed; the case stopped there. */
    error?: string;
}

export interface Sample {
    backend: string;
    iteration: number;
    warmup: boolean;
    wallMs: number;
    /** Named parts of wallMs. `exec:<cmd>` is time spent in that program. */
    phases: Record<string, number>;
    /** Processes started through exec(). Compute covers only these. */
    processes: number;
    /** Null when compute wasn't measured or a process had no rusage report. */
    cpuUserMs: number | null;
    cpuSysMs: number | null;
    peakRssBytes: number | null;
    /** Drop in free space on the run's volume. Null without one. */
    storageBytes: number | null;
}

/** Write `<dir>/<suite>/<stamp>.json` and return its path. */
export function saveRecording(dir: string, recording: Recording, stamp: string): string {
    const target = join(dir, recording.suite);
    mkdirSync(target, { recursive: true });
    const path = join(target, `${stamp}.json`);
    writeFileSync(path, `${JSON.stringify(recording, null, 2)}\n`);
    return path;
}

export function loadRecording(path: string): Recording {
    const value = JSON.parse(readFileSync(path, 'utf8')) as Recording;
    if (value.schema !== RECORDING_SCHEMA) {
        throw new Error(`${path}: recording schema ${value.schema}, expected ${RECORDING_SCHEMA}`);
    }
    return value;
}
