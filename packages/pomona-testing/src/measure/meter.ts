// Measures one sample. exec() and phase() add to whichever sample is being measured, so
// the code under test doesn't pass a meter around.

import { AsyncLocalStorage } from 'node:async_hooks';
import { performance } from 'node:perf_hooks';

export interface Measurement {
    wallMs: number;
    /** Named parts of wallMs. `exec:<cmd>` is time spent in that program. */
    phases: Record<string, number>;
    /** Processes started through exec(). */
    processes: number;
}

interface Meter {
    processes: number;
    phases: Map<string, number>;
}

const store = new AsyncLocalStorage<Meter>();

/** Run `fn` and measure it. */
export async function measure<T>(
    fn: () => Promise<T>,
): Promise<{ result: T; measurement: Measurement }> {
    const meter: Meter = { processes: 0, phases: new Map() };
    const start = performance.now();
    const result = await store.run(meter, fn);
    const wallMs = performance.now() - start;
    return {
        result,
        measurement: {
            wallMs,
            phases: Object.fromEntries(meter.phases),
            processes: meter.processes,
        },
    };
}

/**
 * Time `fn` as a named phase of the current sample. Phases with the same name add up.
 * Code whose tool reports its own breakdown can call `recordPhase` instead.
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
    const phases = store.getStore()?.phases;
    phases?.set(name, (phases.get(name) ?? 0) + ms);
}

/** Count a process towards the current sample. */
export function recordProcess(): void {
    const meter = store.getStore();
    if (meter) meter.processes++;
}
