// Turns a recording's raw samples into the comparison table. Works on any saved
// recording, so old runs can be re-read with newer stats.

import { type Summary, summarize } from 'pomona-testing/measure/stats';
import type { CaseRecord, Recording, Sample } from './recording.ts';
import type { Side } from './types.ts';

interface Metric {
    label: string;
    pick: (s: Sample) => number | null;
}

const ms = (n: number) => `${n.toFixed(n < 10 ? 2 : 1)} ms`;

export function renderReport(recording: Recording): string {
    const { options, environment: env } = recording;
    const { sides } = options;
    let compared = false;
    const lines = [
        `${recording.suite}: ${options.iterations} iterations, ${options.warmup} warmup`,
        `${env.os.version} ${env.platform}, ${env.cpu.model} (${env.cpu.cores} cores)` +
            `, pomona ${env.pomona.commit?.slice(0, 10) ?? 'unknown'}${env.pomona.dirty ? '+dirty' : ''}`,
        '',
    ];

    for (const record of recording.cases) {
        if (record.skipped !== undefined) {
            lines.push(`SKIP  ${record.name} (${env.platform}: ${record.skipped})`, '');
            continue;
        }
        const status = statusOf(record);
        lines.push(
            `${status.padEnd(5)} ${record.name}${record.trace ? ` (trace ${record.trace})` : ''}`,
        );
        if (record.error !== undefined)
            lines.push(`  error: ${record.error.replaceAll('\n', '\n  ')}`);
        if (record.stale)
            lines.push(
                `  stale: fixture ${record.fixture} changed (${shortHash(record.stale.expected)} to ` +
                    `${shortHash(record.stale.actual)}). Check the expected answers, then update the suite's hash.`,
            );
        const timed = record.samples.filter((s) => !s.warmup);
        const rows: string[][] = [
            [
                '',
                ...sides.map((side) => `${side} median / p95 / min`),
                ...(sides.length > 1 ? ['ratio'] : []),
            ],
        ];
        const phaseNames = [...new Set(timed.flatMap((s) => Object.keys(s.phases)))].sort();
        const allMetrics: Metric[] = [
            { label: 'wall', pick: (s) => s.wallMs },
            ...phaseNames.map((name) => ({
                label: `  ${name}`,
                pick: (s: Sample) => s.phases[name] ?? null,
            })),
        ];
        for (const metric of allMetrics) {
            const summaries = sides.map((side) => summaryOf(timed, side, metric));
            if (summaries.every((s) => s === null)) continue;
            const row = [
                metric.label,
                ...summaries.map((s) =>
                    s ? `${ms(s.median)} / ${ms(s.p95)} / ${ms(s.min)}` : '-',
                ),
            ];
            if (sides.length > 1) {
                const r = ratio(summaries[0] ?? null, summaries[1] ?? null);
                if (r !== null) compared = true;
                row.push(r === null ? '-' : `${r.toFixed(2)}x`);
            }
            rows.push(row);
        }
        if (rows.length > 1) lines.push(...table(rows).map((line) => `  ${line}`));
        lines.push('');
    }
    if (compared) lines.push('ratio is run over baseline, by median; below 1 is faster.');
    const count = (status: Status) => recording.cases.filter((c) => statusOf(c) === status).length;
    const stale = count('STALE');
    const skipped = count('SKIP');
    lines.push(
        `${count('PASS')} passed, ${count('FAIL')} failed` +
            (stale > 0 ? `, ${stale} stale` : '') +
            (skipped > 0 ? `, ${skipped} skipped` : ''),
    );
    return lines.join('\n');
}

type Status = 'PASS' | 'FAIL' | 'STALE' | 'SKIP';

/** A wrong answer is FAIL even when the fixture is stale too. */
function statusOf(record: CaseRecord): Status {
    if (record.skipped !== undefined) return 'SKIP';
    if (record.error !== undefined) return 'FAIL';
    return record.stale ? 'STALE' : 'PASS';
}

const shortHash = (hash: string) => hash.slice(0, 12);

/** Run over baseline, by median. Null when either is missing or the baseline is 0. */
export function ratio(run: Summary | null, baseline: Summary | null): number | null {
    if (!run || !baseline || baseline.median === 0) return null;
    return run.median / baseline.median;
}

function summaryOf(samples: Sample[], side: Side, metric: Metric): Summary | null {
    const values = samples
        .filter((s) => s.side === side)
        .map(metric.pick)
        .filter((v): v is number => v !== null);
    return summarize(values);
}

function table(rows: string[][]): string[] {
    const widths: number[] = [];
    for (const row of rows) {
        for (const [i, cell] of row.entries()) widths[i] = Math.max(widths[i] ?? 0, cell.length);
    }
    return rows.map((row) =>
        row
            .map((cell, i) =>
                i === 0 ? cell.padEnd(widths[i] ?? 0) : cell.padStart(widths[i] ?? 0),
            )
            .join('   ')
            .trimEnd(),
    );
}
