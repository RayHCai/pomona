// Every suite `just bench` knows. Add a suite here to make it runnable.

import { smoke } from './suites/smoke/index.ts';
import type { Suite } from './types.ts';

const all: Suite[] = [smoke];

/** Names the CLI uses as subcommands, so no suite may take them. */
const reserved = new Set(['report', 'help']);

export const suites: ReadonlyMap<string, Suite> = new Map(
    all.map((suite) => {
        if (reserved.has(suite.name)) throw new Error(`suite name "${suite.name}" is reserved`);
        return [suite.name, suite];
    }),
);
if (suites.size !== all.length) throw new Error('two suites share a name');
