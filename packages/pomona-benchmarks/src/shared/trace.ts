// The one contract shared with evals/: evals write traces, benchmarks replay them.
// Move this to a shared package once evals/ exists.
//
// A trace is JSONL, one tool call per line:
//   {"ts":"2026-12-20T10:00:00.000Z","tool":"ls","args":{"path":"src"},"exit":0}

import { readFileSync } from 'node:fs';

export interface TraceEvent {
    /** ISO 8601 time the call started. */
    ts: string;
    tool: string;
    args: Record<string, unknown>;
    /** Exit status, or null if the call never finished. */
    exit: number | null;
}

export interface Trace {
    path: string;
    events: TraceEvent[];
}

export function readTrace(path: string): Trace {
    return parseTrace(readFileSync(path, 'utf8'), path);
}

export function parseTrace(text: string, path = '<trace>'): Trace {
    const events: TraceEvent[] = [];
    for (const [index, line] of text.split('\n').entries()) {
        if (line.trim() === '') continue;
        const where = `${path}:${index + 1}`;
        let value: unknown;
        try {
            value = JSON.parse(line);
        } catch {
            throw new Error(`${where}: not valid JSON`);
        }
        events.push(toEvent(value, where));
    }
    return { path, events };
}

export function formatTrace(events: readonly TraceEvent[]): string {
    return events.map((event) => `${JSON.stringify(event)}\n`).join('');
}

function toEvent(value: unknown, where: string): TraceEvent {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new Error(`${where}: expected an object`);
    }
    const { ts, tool, args, exit } = value as Record<string, unknown>;
    if (typeof ts !== 'string' || Number.isNaN(Date.parse(ts))) {
        throw new Error(`${where}: "ts" must be an ISO 8601 time`);
    }
    if (typeof tool !== 'string' || tool === '') {
        throw new Error(`${where}: "tool" must be a non-empty string`);
    }
    if (typeof args !== 'object' || args === null || Array.isArray(args)) {
        throw new Error(`${where}: "args" must be an object`);
    }
    if (exit !== null && !Number.isInteger(exit)) {
        throw new Error(`${where}: "exit" must be an integer or null`);
    }
    return { ts, tool, args: args as Record<string, unknown>, exit: exit as number | null };
}
