import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

const module = new URL('../src/cli.ts', import.meta.url).href;

/** Run a program whose `main` has this body, in its own process because it sets the exit code. */
function runMain(body: string) {
    const program = `
        import { parseArgs } from 'node:util';
        import { runCli, UsageError } from ${JSON.stringify(module)};
        await runCli('tool', async () => { ${body} });
    `;
    const { status, stderr } = spawnSync(
        process.execPath,
        ['--input-type=module', '--eval', program],
        { encoding: 'utf8' },
    );
    return { status, stderr };
}

test('runCli exits with the code main returns', () => {
    assert.equal(runMain('return 0;').status, 0);
    assert.equal(runMain('return 3;').status, 3);
});

test('runCli exits 2 for usage mistakes and 1 for other errors', () => {
    const usage = runMain(`throw new UsageError('bad flag');`);
    assert.equal(usage.status, 2);
    assert.match(usage.stderr, /^tool: bad flag$/m);

    const unknownOption = runMain(`parseArgs({ args: ['--nope'], options: {} }); return 0;`);
    assert.equal(unknownOption.status, 2);
    assert.match(unknownOption.stderr, /^tool: .*--nope/m);

    const failure = runMain(`throw new Error('broken');`);
    assert.equal(failure.status, 1);
    assert.match(failure.stderr, /^tool: broken$/m);
});
