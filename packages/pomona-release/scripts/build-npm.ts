// Assembles the publishable npm packages in dist/ from prebuilt binaries:
//
//   node scripts/build-npm.ts --binaries <dir> [--out <dir>] [--allow-missing]
//
// <dir> holds <rust target>/pomona[.exe]. --allow-missing skips platforms without
// a binary, for local runs.

import {
    chmodSync,
    copyFileSync,
    existsSync,
    mkdirSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { buildSync } from 'esbuild';
import { type Platform, platforms } from '../src/platform.ts';

const releaseDir = join(import.meta.dirname, '..');
const repoDir = join(releaseDir, '../..');

const { values: options } = parseArgs({
    options: {
        binaries: { type: 'string' },
        out: { type: 'string', default: join(releaseDir, 'dist') },
        'allow-missing': { type: 'boolean', default: false },
    },
});
if (!options.binaries) throw new Error('--binaries <dir> is required');
const binariesDir = resolve(options.binaries);
const outDir = resolve(options.out);

const version = workspaceVersion();
const shared = {
    version,
    license: 'MIT',
    // npm provenance requires this to match the repository that publishes.
    repository: { type: 'git', url: 'git+https://github.com/RayHCai/pomona.git' },
};

const binaryPath = ({ target, binary }: Platform) => join(binariesDir, target, binary);
const available = platforms.filter((platform) => existsSync(binaryPath(platform)));
const missing = platforms.filter((platform) => !available.includes(platform));
if (available.length === 0 || (missing.length > 0 && !options['allow-missing'])) {
    throw new Error(`missing binaries:\n${missing.map(binaryPath).join('\n')}`);
}

for (const platform of available) buildPlatformPackage(platform);
buildRootPackage();

console.log(`Built pomona ${version} for ${available.map((p) => `${p.os}-${p.cpu}`).join(', ')}`);
console.log(`in ${outDir}`);

function buildPlatformPackage(platform: Platform): void {
    const { os, cpu, binary } = platform;
    const dir = createPackage(platform.package, 'platform', {
        description: `The ${os}-${cpu} binary for pomona.`,
        // Yarn Plug'n'Play keeps packages zipped unless told otherwise.
        preferUnplugged: true,
        files: ['bin'],
        os: [os],
        cpu: [cpu],
    });
    const destination = join(dir, 'bin', binary);
    mkdirSync(dirname(destination));
    copyFileSync(binaryPath(platform), destination);
    // Workflow artifacts lose the executable bit.
    chmodSync(destination, 0o755);
}

function buildRootPackage(): void {
    const dir = createPackage('pomona', 'pomona', {
        description: 'Optimizations for coding agents.',
        bin: { pomona: 'bin/pomona' },
        scripts: { postinstall: 'node install.js' },
        files: ['bin', 'install.js'],
        engines: { node: '>=18' },
        optionalDependencies: Object.fromEntries(platforms.map((p) => [p.package, version])),
    });
    bundle('launcher.ts', join(dir, 'bin', 'pomona'), '#!/usr/bin/env node');
    chmodSync(join(dir, 'bin', 'pomona'), 0o755);
    bundle('install.ts', join(dir, 'install.js'));
}

/** Starts a fresh package directory with everything but its code. */
function createPackage(name: string, readme: string, manifest: object): string {
    const dir = join(outDir, name.replace('@pomona/', ''));
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    writeFileSync(
        join(dir, 'package.json'),
        `${JSON.stringify({ name, ...shared, ...manifest }, null, 2)}\n`,
    );
    const text = readFileSync(join(releaseDir, 'npm', readme, 'README.md'), 'utf8');
    writeFileSync(join(dir, 'README.md'), text.replaceAll('{{name}}', name));
    copyFileSync(join(repoDir, 'LICENSE'), join(dir, 'LICENSE'));
    // upload-npm.ts publishes from this directory. npm never packs .npmrc.
    copyFileSync(join(releaseDir, '.npmrc'), join(dir, '.npmrc'));
    return dir;
}

function bundle(entry: string, outfile: string, banner = ''): void {
    buildSync({
        entryPoints: [join(releaseDir, 'src', 'npm', entry)],
        outfile,
        banner: { js: banner },
        bundle: true,
        platform: 'node',
        format: 'cjs',
        target: 'node18',
    });
}

function workspaceVersion(): string {
    const manifest = readFileSync(join(repoDir, 'Cargo.toml'), 'utf8');
    const match = /^\[workspace\.package\]$[^[]*?^version = "([^"]+)"$/m.exec(manifest);
    if (!match?.[1]) throw new Error('no [workspace.package] version in Cargo.toml');
    return match[1];
}
