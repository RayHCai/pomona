// A recording keeps every raw sample, so stats can be recomputed and runs compared
// over time. They are not committed.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Environment } from 'pomona-testing/environment';
import type { Measurement } from 'pomona-testing/measure/meter';
import type { Params, Side } from './types.ts';

export const RECORDING_SCHEMA = 3;

export interface Recording {
    schema: typeof RECORDING_SCHEMA;
    suite: string;
    startedAt: string;
    finishedAt: string;
    options: {
        iterations: number;
        warmup: number;
        /** The sides asked for, `run` first. A case without a baseline has only `run` samples. */
        sides: Side[];
    };
    environment: Environment;
    fixtures: { id: string; hash: string }[];
    cases: CaseRecord[];
}

export interface CaseRecord {
    name: string;
    fixture: string;
    params: Params;
    samples: Sample[];
    /** Why the case didn't run. Set only when it was skipped. */
    skipped?: string;
    /** Set when the fixture's hash isn't the one the suite's answers were checked against. */
    stale?: { expected: string; actual: string };
    /** Set when a step failed; the case stopped there. */
    error?: string;
    /** Set when the case's workspace couldn't be deleted. Its samples are still good. */
    cleanupError?: string;
}

export interface Sample extends Measurement {
    side: Side;
    iteration: number;
    warmup: boolean;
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
