// Publishes the packages that build-npm.ts assembled:
//
//   node scripts/upload-npm.ts [--dir <dist>] [--tag <tag>] [--dry-run]
//
// The root package goes last, so it is never installable before the platform
// packages it depends on. Versions that are already published are skipped,
// which makes a partly failed release safe to run again.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { platforms } from '../src/platform.ts';

const { values: options } = parseArgs({
    options: {
        dir: { type: 'string', default: join(import.meta.dirname, '../dist') },
        tag: { type: 'string', default: 'latest' },
        'dry-run': { type: 'boolean', default: false },
    },
});
const distDir = resolve(options.dir);
const dryRun = options['dry-run'];

const names = [...platforms.map((platform) => platform.package), 'pomona'];
const packages = names.map((name) => ({ name, dir: join(distDir, name.replace('@pomona/', '')) }));
const missing = packages.filter(({ dir }) => !existsSync(dir));
if (missing.length > 0) {
    const message = `not in ${distDir}: ${missing.map(({ name }) => name).join(', ')}`;
    if (!dryRun) throw new Error(message);
    console.warn(message);
}

for (const { name, dir } of packages.filter((entry) => !missing.includes(entry))) {
    const { version } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    if (isPublished(name, version, dir)) {
        console.log(`${name}@${version} is already published, skipping`);
        continue;
    }
    console.log(`${dryRun ? 'Checking' : 'Publishing'} ${name}@${version}`);
    const args = ['publish', '--access', 'public', '--tag', options.tag];
    if (dryRun) args.push('--dry-run');
    const { error, status } = npm(args, dir, 'inherit');
    if (error) throw error;
    if (status !== 0) throw new Error(`npm publish failed for ${name}@${version}`);
}

function isPublished(name: string, version: string, dir: string): boolean {
    const { error, status, stdout, stderr } = npm(['view', `${name}@${version}`, 'version'], dir);
    if (error) throw error;
    if (status === 0) return stdout.trim() === version;
    if (stderr.includes('E404')) return false;
    throw new Error(`npm view failed for ${name}@${version}:\n${stderr}`);
}

function npm(args: string[], cwd: string, stdio: 'inherit' | 'pipe' = 'pipe') {
    return spawnSync('npm', args, { cwd, stdio, encoding: 'utf8' });
}
