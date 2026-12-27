// Smoke suite: lists the fixture with `ls` and `find`. It checks that cases, backends,
// measurement, recordings, reports and trace replay all work, and measures nothing of
// interest.

import assert from 'node:assert/strict';
import { basename, join } from 'node:path';
import type { Trace } from '../../shared/trace.ts';
import type { BenchmarkCase, Suite } from '../../types.ts';
import { findBackend, type ListBackend, lsBackend } from './backends.ts';

/** Top-level names in the fixture, from its file list. */
function topLevel(files: readonly string[]): string[] {
    return [...new Set(files.map((f) => f.split('/')[0] as string))].sort();
}

const listRoot: BenchmarkCase<ListBackend, string[]> = {
    name: 'list-root',
    fixture: 'tiny',
    run: (b, { fixture }) => b.list(fixture.dir),
    async verify(_b, { fixture }, result) {
        assert.deepEqual(result, topLevel(fixture.files));
    },
};

const listEachDir: BenchmarkCase<ListBackend, string[][]> = {
    name: 'list-each-dir',
    fixture: 'tiny',
    params: { repeat: 3 },
    async run(b, { fixture, params }) {
        const out: string[][] = [];
        for (let i = 0; i < (params.repeat ?? 1); i++) {
            for (const dir of topLevel(fixture.files)) {
                if (fixture.files.some((f) => f.startsWith(`${dir}/`))) {
                    out.push(await b.list(join(fixture.dir, dir)));
                }
            }
        }
        return out;
    },
    async verify(_b, _ctx, result) {
        assert.ok(result.length > 0 && result.every((names) => names.length > 0));
    },
};

const walkTree: BenchmarkCase<ListBackend, string[]> = {
    name: 'walk-tree',
    fixture: 'tiny',
    run: (b, { fixture }) => b.walk(fixture.dir),
    async verify(_b, { fixture }, result) {
        assert.deepEqual(result, fixture.files);
    },
};

/** Replays the trace's `ls` calls, each with `args.path` relative to the fixture. */
function fromTrace(trace: Trace): BenchmarkCase<ListBackend> {
    const paths = trace.events.map((event, i) => {
        if (event.tool !== 'ls') {
            throw new Error(
                `${trace.path}: event ${i + 1}: smoke replays only "ls", not "${event.tool}"`,
            );
        }
        const path = event.args.path ?? '.';
        if (typeof path !== 'string')
            throw new Error(`${trace.path}: event ${i + 1}: args.path must be a string`);
        return path;
    });
    return {
        name: `trace:${basename(trace.path)}`,
        fixture: 'tiny',
        async run(b, { fixture }) {
            for (const path of paths) await b.list(join(fixture.dir, path));
        },
    };
}

export const smoke: Suite<ListBackend> = {
    name: 'smoke',
    description: 'Lists fixture files with ls against find, to exercise the bench plumbing',
    cases: [listRoot, listEachDir, walkTree],
    backend: lsBackend,
    baseline: findBackend,
    fromTrace,
};
