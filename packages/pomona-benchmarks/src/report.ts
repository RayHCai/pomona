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

type Style = 'red' | 'green' | 'yellow' | 'dim';
/** Styles a piece of text, or returns it as is where color isn't wanted. */
export type Paint = (style: Style, text: string) => string;

const plain: Paint = (_style, text) => text;

/** Plain text unless the caller passes a `paint`. */
export function renderReport(recording: Recording, paint: Paint = plain): string {
    const { options, environment: env } = recording;
    const { sides } = options;
    let compared = false;
    const lines = [
        `${recording.suite}: ${options.iterations} iterations, ${options.warmup} warmup`,
        paint(
            'dim',
            `${env.os.version} ${env.platform}, ${env.cpu.model} (${env.cpu.cores} cores)` +
                `, pomona ${env.pomona.commit?.slice(0, 10) ?? 'unknown'}${env.pomona.dirty ? '+dirty' : ''}`,
        ),
        '',
    ];

    for (const record of recording.cases) {
        if (record.skipped !== undefined) {
            lines.push(
                `${statusLabel('SKIP', paint)} ${record.name} (${env.platform}: ${record.skipped})`,
                '',
            );
            continue;
        }
        lines.push(`${statusLabel(statusOf(record), paint)} ${record.name}`);
        if (record.error !== undefined)
            lines.push(`  ${paint('red', 'error:')} ${record.error.replaceAll('\n', '\n  ')}`);
        if (record.cleanupError !== undefined)
            lines.push(
                `  ${paint('red', 'cleanup:')} ${record.cleanupError.replaceAll('\n', '\n  ')}`,
            );
        if (record.stale)
            lines.push(
                `  ${paint('yellow', 'stale:')} fixture ${record.fixture} changed (${shortHash(record.stale.expected)} to ` +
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
                // A failed case stopped early, so its sides can have different sample counts.
                const r =
                    record.error === undefined
                        ? ratio(summaries[0] ?? null, summaries[1] ?? null)
                        : null;
                if (r !== null) compared = true;
                row.push(r === null ? '-' : `${r.toFixed(2)}x`);
            }
            rows.push(row);
        }
        if (rows.length > 1) lines.push(...table(rows).map((line) => `  ${line}`));
        lines.push('');
    }
    if (compared)
        lines.push(paint('dim', 'ratio is run over baseline, by median; below 1 is faster.'));
    const count = (status: Status) => recording.cases.filter((c) => statusOf(c) === status).length;
    const passed = count('PASS');
    const failed = count('FAIL');
    const stale = count('STALE');
    const skipped = count('SKIP');
    lines.push(
        [
            tally(passed, 'passed', 'green', paint),
            tally(failed, 'failed', 'red', paint),
            ...(stale > 0 ? [tally(stale, 'stale', 'yellow', paint)] : []),
            ...(skipped > 0 ? [tally(skipped, 'skipped', 'dim', paint)] : []),
        ].join(', '),
    );
    return lines.join('\n');
}

type Status = 'PASS' | 'FAIL' | 'STALE' | 'SKIP';

const statusStyle: Record<Status, Style> = {
    PASS: 'green',
    FAIL: 'red',
    STALE: 'yellow',
    SKIP: 'dim',
};

/** Pads before painting, because escape codes would count toward the width. */
const statusLabel = (status: Status, paint: Paint) => paint(statusStyle[status], status.padEnd(5));

/** A zero stays plain, so "0 failed" isn't red. */
function tally(n: number, label: string, style: Style, paint: Paint): string {
    const text = `${n} ${label}`;
    return n > 0 ? paint(style, text) : text;
}

/** A wrong answer or a failed cleanup is FAIL even when the fixture is stale too. */
function statusOf(record: CaseRecord): Status {
    if (record.skipped !== undefined) return 'SKIP';
    if (record.error !== undefined || record.cleanupError !== undefined) return 'FAIL';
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
