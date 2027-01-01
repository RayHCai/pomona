// Smoke suite: lists the fixture's files with system commands, against Node's own calls. It
// checks that cases, drivers, measurement, recordings, reports and trace replay all work,
// and measures nothing of interest.

import { basename } from 'node:path';
import type { Trace } from 'pomona-testing/trace';
import { NodeFsDriver } from '../drivers/node-fs.ts';
import { SystemDriver } from '../drivers/system.ts';
import type { BenchmarkCase, CaseContext, Suite, TraceCase } from '../types.ts';

const CASES: BenchmarkCase[] = [
    {
        name: 'list-root',
        fixture: 'tiny-ts',
        run: {
            unix: ({ fixture }) => new SystemDriver(fixture.dir).ls(),
            win32: ({ fixture }) => new SystemDriver(fixture.dir).dir(),
        },
        baseline: ({ fixture }) => new NodeFsDriver(fixture.dir).list(),
        expected: () => [
            '.gitignore',
            'README.md',
            'docs',
            'package.json',
            'src',
            'test',
            'tsconfig.json',
        ],
    },
    {
        name: 'list-each-dir',
        fixture: 'tiny-ts',
        params: { repeat: 3 },
        run: {
            unix: (ctx) => listEachDir(ctx, (path) => new SystemDriver(ctx.fixture.dir).ls(path)),
            win32: (ctx) => listEachDir(ctx, (path) => new SystemDriver(ctx.fixture.dir).dir(path)),
        },
        baseline: (ctx) => listEachDir(ctx, (path) => new NodeFsDriver(ctx.fixture.dir).list(path)),
        expected: () => {
            const once = [
                ['usage.md'],
                ['cli.ts', 'commands', 'format', 'store.ts', 'types.ts'],
                ['commands.test.ts', 'format.test.ts', 'store.test.ts'],
            ];
            return [...once, ...once, ...once];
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
        expected: () => [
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
        ],
    },
];

export const smoke: Suite = {
    name: 'smoke',
    description: 'Lists fixture files with system commands, to exercise the bench plumbing',
    fixtures: {
        'tiny-ts': 'bbca6b2180dca93a6e59c7af94c168d73f41d570e93d6502b0deaafb50f7f3a9',
    },
    cases: CASES,
    fromTrace,
};

type List = (path: string) => Promise<string[]>;

async function listEachDir({ params }: CaseContext, list: List): Promise<string[][]> {
    const out: string[][] = [];
    for (let i = 0; i < (params.repeat ?? 1); i++) {
        for (const dir of ['docs', 'src', 'test']) out.push(await list(dir));
    }
    return out;
}

/** Replays the trace's `ls` calls, each with `args.path` relative to the fixture. */
function fromTrace(trace: Trace): TraceCase {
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
    const replay = async (list: List) => {
        for (const path of paths) await list(path);
    };
    return {
        name: `trace:${basename(trace.path)}`,
        fixture: 'tiny-ts',
        run: {
            unix: ({ fixture }) => replay((path) => new SystemDriver(fixture.dir).ls(path)),
            win32: ({ fixture }) => replay((path) => new SystemDriver(fixture.dir).dir(path)),
        },
        baseline: ({ fixture }) => replay((path) => new NodeFsDriver(fixture.dir).list(path)),
    };
}
