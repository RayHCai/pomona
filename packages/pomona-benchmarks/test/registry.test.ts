import assert from 'node:assert/strict';
import { test } from 'node:test';
import { suites } from '../src/registry.ts';

test('suite names are unique and never shadowed by a subcommand', () => {
    const names = suites.map((suite) => suite.name);
    assert.deepEqual(names, [...new Set(names)]);
    for (const subcommand of ['report', 'help']) {
        assert.ok(!names.includes(subcommand), `"${subcommand}" is a subcommand`);
    }
});
