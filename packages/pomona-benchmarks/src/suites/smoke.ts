// Smoke suite: lists the fixture's files with system commands, against Node's own calls. It
// checks that cases, drivers, measurement, recordings and reports all work,
// and measures nothing of interest.

import assert from 'node:assert/strict';
import { relative, resolve, sep } from 'node:path';
import { NodeFsDriver } from '../drivers/node-fs.ts';
import { SystemDriver } from '../drivers/system.ts';
import type { BenchmarkCase, CaseContext, Suite } from '../types.ts';

const CASES: BenchmarkCase[] = [
    {
        name: 'list-root',
        fixture: 'tiny-ts',
        run: {
            unix: ({ fixture }) => new SystemDriver(fixture.dir).ls(),
            win32: ({ fixture }) => new SystemDriver(fixture.dir).dir(),
        },
        baseline: ({ fixture }) => new NodeFsDriver(fixture.dir).list(),
        expected: (_ctx, result) => {
            assert.deepEqual(names(result as Listing), [
                '.gitignore',
                'README.md',
                'docs',
                'package.json',
                'src',
                'test',
                'tsconfig.json',
            ]);
        },
    },
    {
        name: 'list-each-dir',
        fixture: 'tiny-ts',
        // Passes over the directories in one sample, not the number of samples.
        params: { repeat: 3 },
        run: {
            unix: (ctx) => listEachDir(ctx, (path) => new SystemDriver(ctx.fixture.dir).ls(path)),
            win32: (ctx) => listEachDir(ctx, (path) => new SystemDriver(ctx.fixture.dir).dir(path)),
        },
        baseline: (ctx) => listEachDir(ctx, (path) => new NodeFsDriver(ctx.fixture.dir).list(path)),
        expected: (_ctx, result) => {
            const once = [
                ['usage.md'],
                ['cli.ts', 'commands', 'format', 'store.ts', 'types.ts'],
                ['commands.test.ts', 'format.test.ts', 'store.test.ts'],
            ];
            assert.deepEqual((result as Listing[]).map(names), [...once, ...once, ...once]);
        },
    },
    {
        name: 'walk-tree',
        fixture: 'tiny-ts',
        run: {
            unix: ({ fixture }) => new SystemDriver(fixture.dir).find(),
            win32: ({ fixture }) => new SystemDriver(fixture.dir).dirRecursive(),
        },
        baseline: ({ fixture }) => new NodeFsDriver(fixture.dir).walk(),
        expected: ({ fixture }, result) => {
            assert.deepEqual(files(fixture.dir, result as Listing), [
                '.gitignore',
                'README.md',
                'docs/usage.md',
                'package.json',
                'src/cli.ts',
                'src/commands/add.ts',
                'src/commands/done.ts',
                'src/commands/index.ts',
                'src/commands/list.ts',
                'src/format/date.ts',
                'src/format/table.ts',
                'src/store.ts',
                'src/types.ts',
                'test/commands.test.ts',
                'test/format.test.ts',
                'test/store.test.ts',
                'tsconfig.json',
            ]);
        },
    },
];

export const smoke: Suite = {
    name: 'smoke',
    description: 'Lists fixture files with system commands, to exercise the bench plumbing',
    fixtures: {
        'tiny-ts': 'bbca6b2180dca93a6e59c7af94c168d73f41d570e93d6502b0deaafb50f7f3a9',
    },
    cases: CASES,
};

/** What a command printed, or the paths Node returned. */
type Listing = string | string[];
type List = (path: string) => Promise<Listing>;

/** The names in a listing, sorted. */
function names(listing: Listing): string[] {
    const lines = typeof listing === 'string' ? listing.split(/\r?\n/) : listing;
    return lines.filter(Boolean).sort();
}

/** The paths in a listing of `dir`, relative to it, `/`-separated and sorted. */
function files(dir: string, listing: Listing): string[] {
    return names(listing)
        .map((path) => relative(dir, resolve(dir, path)).split(sep).join('/'))
        .sort();
}

async function listEachDir({ params }: CaseContext, list: List): Promise<Listing[]> {
    const out: Listing[] = [];
    for (let i = 0; i < (params.repeat ?? 1); i++) {
        for (const dir of ['docs', 'src', 'test']) out.push(await list(dir));
    }
    return out;
}
