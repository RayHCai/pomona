// Benchmark fixtures: small repos generated from a fixed seed, so every machine and
// every run gets the same bytes. Not shared with evals.

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Fixture } from './types.ts';

export interface FixtureSpec {
    id: string;
    seed: number;
    /** Top-level source directories. */
    dirs: number;
    filesPerDir: number;
    /** Each file's size is drawn from [minBytes, maxBytes]. */
    minBytes: number;
    maxBytes: number;
    /** A vendored dependency tree, like node_modules: many small files, never edited. */
    deps?: { dir: string; packages: number; filesPerPackage: number };
}

export const fixtureSpecs: readonly FixtureSpec[] = [
    {
        id: 'tiny',
        seed: 1,
        dirs: 4,
        filesPerDir: 8,
        minBytes: 200,
        maxBytes: 2_000,
        deps: { dir: 'node_modules', packages: 3, filesPerPackage: 5 },
    },
];

export function fixtureSpec(id: string): FixtureSpec {
    const spec = fixtureSpecs.find((s) => s.id === id);
    if (!spec) throw new Error(`unknown fixture "${id}"`);
    return spec;
}

/** Write the fixture into `dir`, which must be empty or missing. */
export function generateFixture(spec: FixtureSpec, dir: string): Fixture {
    const random = mulberry32(spec.seed);
    const files = new Map<string, string>();
    const body = () =>
        text(random, spec.minBytes + Math.floor(random() * (spec.maxBytes - spec.minBytes + 1)));

    files.set('README.md', `# ${spec.id}\n\nGenerated benchmark fixture, seed ${spec.seed}.\n`);
    for (let d = 0; d < spec.dirs; d++) {
        for (let f = 0; f < spec.filesPerDir; f++) {
            files.set(`src/mod${d}/file${f}.ts`, body());
        }
    }
    if (spec.deps) {
        for (let p = 0; p < spec.deps.packages; p++) {
            for (let f = 0; f < spec.deps.filesPerPackage; f++) {
                files.set(`${spec.deps.dir}/pkg${p}/lib${f}.js`, body());
            }
        }
    }

    const sorted = [...files.keys()].sort();
    const hash = createHash('sha256');
    for (const path of sorted) {
        const content = files.get(path) as string;
        const target = join(dir, ...path.split('/'));
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, content);
        hash.update(path).update('\0').update(content).update('\0');
    }
    return { id: spec.id, hash: hash.digest('hex'), dir, files: sorted };
}

/** Lines of fake identifiers, close to `bytes` long. */
function text(random: () => number, bytes: number): string {
    const words = ['const', 'let', 'value', 'item', 'index', 'next', 'state', 'result', 'map'];
    let out = '';
    while (out.length < bytes) {
        const line: string[] = [];
        const count = 3 + Math.floor(random() * 6);
        for (let i = 0; i < count; i++) {
            line.push(words[Math.floor(random() * words.length)] as string);
        }
        out += `${line.join(' ')};\n`;
    }
    return out;
}

function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
