// Collects everything measured inside one sample. The runner opens a meter around the
// timed part; exec() and phase() add to whichever meter is open, so backends don't
// pass it around.

import { AsyncLocalStorage } from 'node:async_hooks';
import { performance } from 'node:perf_hooks';
import type { Rusage } from './rusage.ts';

export class Meter {
    /** False once any process ran without a usable rusage report. */
    computeComplete: boolean;
    cpuUserMs = 0;
    cpuSysMs = 0;
    peakRssBytes = 0;
    processes = 0;
    readonly phases = new Map<string, number>();

    constructor(measureCompute: boolean) {
        this.computeComplete = measureCompute;
    }

    addProcess(rusage: Rusage | null): void {
        this.processes++;
        if (!rusage) {
            this.computeComplete = false;
            return;
        }
        this.cpuUserMs += rusage.userMs;
        this.cpuSysMs += rusage.sysMs;
        this.peakRssBytes = Math.max(this.peakRssBytes, rusage.peakRssBytes);
    }

    addPhase(name: string, ms: number): void {
        this.phases.set(name, (this.phases.get(name) ?? 0) + ms);
    }
}

const store = new AsyncLocalStorage<Meter>();

export function withMeter<T>(meter: Meter, fn: () => Promise<T>): Promise<T> {
    return store.run(meter, fn);
}

export function currentMeter(): Meter | undefined {
    return store.getStore();
}

/**
 * Time `fn` as a named phase of the current sample. Phases with the same name add up.
 * A backend whose tool reports its own breakdown (e.g. POMONA_TIMINGS) can call
 * `recordPhase` instead.
 */
export async function phase<T>(name: string, fn: () => Promise<T>): Promise<T> {
    const start = performance.now();
    try {
        return await fn();
    } finally {
        recordPhase(name, performance.now() - start);
    }
}

export function recordPhase(name: string, ms: number): void {
    currentMeter()?.addPhase(name, ms);
}
