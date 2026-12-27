// Turns a recording's raw samples into the comparison table. Works on any saved
// recording, so old runs can be re-read with newer stats.

import type { Recording, Sample } from './recording.ts';
import { ratio, type Summary, summarize } from './shared/measure/stats.ts';

interface Metric {
    label: string;
    pick: (s: Sample) => number | null;
    format: (n: number) => string;
}

const ms = (n: number) => `${n.toFixed(n < 10 ? 2 : 1)} ms`;
const bytes = (n: number) => {
    const units = ['B', 'KiB', 'MiB', 'GiB'];
    let value = n;
    let unit = 0;
    while (Math.abs(value) >= 1024 && unit < units.length - 1) {
        value /= 1024;
        unit++;
    }
    return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`;
};

const metrics: Metric[] = [
    { label: 'wall', pick: (s) => s.wallMs, format: ms },
    { label: 'cpu user', pick: (s) => s.cpuUserMs, format: ms },
    { label: 'cpu sys', pick: (s) => s.cpuSysMs, format: ms },
    { label: 'peak rss', pick: (s) => s.peakRssBytes, format: bytes },
    { label: 'storage', pick: (s) => s.storageBytes, format: bytes },
];

export function renderReport(recording: Recording): string {
    const { options, environment: env } = recording;
    const backends = options.backends;
    const lines = [
        `${recording.suite}: ${options.iterations} iterations, ${options.warmup} warmup, ${env.cache} cache`,
        `${env.os.version} ${env.arch}, ${env.cpu.model} (${env.cpu.cores} cores), ${env.fileSystem ?? 'unknown fs'}` +
            `, pomona ${env.pomona.commit?.slice(0, 10) ?? 'unknown'}${env.pomona.dirty ? '+dirty' : ''}`,
        '',
    ];

    for (const record of recording.cases) {
        lines.push(`${record.name}${record.trace ? ` (trace ${record.trace})` : ''}`);
        if (record.error) lines.push(`  FAILED: ${record.error}`);
        const timed = record.samples.filter((s) => !s.warmup);
        const rows: string[][] = [
            [
                '',
                ...backends.map((b) => `${b} median / p95 / min`),
                ...(backends.length > 1 ? ['ratio'] : []),
            ],
        ];
        const phaseNames = [...new Set(timed.flatMap((s) => Object.keys(s.phases)))].sort();
        const allMetrics: Metric[] = [
            ...metrics,
            ...phaseNames.map((name) => ({
                label: `  ${name}`,
                pick: (s: Sample) => s.phases[name] ?? null,
                format: ms,
            })),
        ];
        for (const metric of allMetrics) {
            const summaries = backends.map((b) => summaryOf(timed, b, metric));
            if (summaries.every((s) => s === null)) continue;
            const row = [
                metric.label,
                ...summaries.map((s) =>
                    s
                        ? `${metric.format(s.median)} / ${metric.format(s.p95)} / ${metric.format(s.min)}`
                        : '-',
                ),
            ];
            if (backends.length > 1) {
                const r = ratio(summaries[0] ?? null, summaries[1] ?? null);
                row.push(r === null ? '-' : `${r.toFixed(2)}x`);
            }
            rows.push(row);
        }
        if (rows.length > 1) lines.push(...table(rows).map((line) => `  ${line}`));
        lines.push('');
    }
    if (backends.length > 1)
        lines.push(
            `ratio is ${backends[0]} over ${backends[1]}, by median; below 1 is faster or smaller.`,
        );
    return lines.join('\n');
}

function summaryOf(samples: Sample[], backend: string, metric: Metric): Summary | null {
    const values = samples
        .filter((s) => s.backend === backend)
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
