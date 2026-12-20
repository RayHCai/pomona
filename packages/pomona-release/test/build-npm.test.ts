import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { currentPlatform } from '../src/platform.ts';

const releaseDir = join(import.meta.dirname, '..');
const repoDir = join(releaseDir, '../..');
const platform = currentPlatform();
const platformDir = platform.package.replace('@pomona/', '');

const temporary = mkdtempSync(join(tmpdir(), 'pomona-release-'));
const dist = join(temporary, 'dist');
const modules = join(temporary, 'node_modules');
const root = join(modules, 'pomona');
const launcher = join(root, 'bin', 'pomona');
const binary = join(dist, platformDir, 'bin', platform.binary);

// Stands in for the CLI, so these tests cover only the packaging. Needs a Unix shell.
const version = /^version = "(.+)"$/m.exec(readFileSync(join(repoDir, 'Cargo.toml'), 'utf8'))?.[1];
const standIn = `#!/bin/sh
[ "$1" = --version ] && echo "${version}" && exit 0
exit 2
`;

// The launcher and postinstall must not see the developer's own settings.
const { POMONA_BINARY: _, npm_config_user_agent: __, ...env } = process.env;

function node(script: string, args: string[] = [], extraEnv: NodeJS.ProcessEnv = {}) {
    return spawnSync(process.execPath, [script, ...args], {
        encoding: 'utf8',
        env: { ...env, ...extraEnv },
    });
}

before(() => {
    const binaries = join(temporary, 'binaries');
    mkdirSync(join(binaries, platform.target), { recursive: true });
    writeFileSync(join(binaries, platform.target, platform.binary), standIn);
    execFileSync(process.execPath, [
        join(releaseDir, 'scripts/build-npm.ts'),
        ...['--binaries', binaries, '--out', dist, '--allow-missing'],
    ]);
});

beforeEach(() => {
    rmSync(modules, { recursive: true, force: true });
    cpSync(join(dist, 'pomona'), root, { recursive: true });
    cpSync(join(dist, platformDir), join(modules, platform.package), { recursive: true });
});

after(() => rmSync(temporary, { recursive: true, force: true }));

test('the launcher runs the platform binary and passes on its exit code', () => {
    const ok = node(launcher, ['--version']);
    assert.deepEqual([ok.status, ok.stdout, ok.stderr], [0, `${version}\n`, '']);
    assert.equal(node(launcher, ['no-such-command']).status, 2);
});

test('without the platform package, the launcher names it and postinstall still succeeds', () => {
    rmSync(join(modules, '@pomona'), { recursive: true });
    const before = readFileSync(launcher);

    const install = node(join(root, 'install.js'));
    assert.equal(install.status, 0);
    assert.deepEqual(readFileSync(launcher), before);

    const run = node(launcher);
    assert.equal(run.status, 1);
    assert.match(run.stderr, new RegExp(`${platform.package} is not installed`));

    assert.equal(node(launcher, ['--version'], { POMONA_BINARY: binary }).status, 0);
});

test('postinstall replaces the launcher with the binary', {
    skip: process.platform === 'win32',
}, () => {
    const install = node(join(root, 'install.js'));
    assert.deepEqual([install.status, install.stderr], [0, '']);
    assert.deepEqual(readFileSync(launcher), readFileSync(binary));
    assert.equal(spawnSync(launcher, ['--version'], { env }).status, 0);
});

test('postinstall keeps the launcher under Yarn, which runs it through node', () => {
    const before = readFileSync(launcher);
    const install = node(join(root, 'install.js'), [], {
        npm_config_user_agent: 'yarn/4.5.0 npm/? node/v24.0.0',
    });
    assert.equal(install.status, 0);
    assert.deepEqual(readFileSync(launcher), before);
});
