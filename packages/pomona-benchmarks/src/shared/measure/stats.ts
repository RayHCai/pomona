export interface Summary {
    n: number;
    median: number;
    p95: number;
    min: number;
}

/** Null when there are no values. p95 uses the nearest-rank method. */
export function summarize(values: readonly number[]): Summary | null {
    if (values.length === 0) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const at = (i: number) => sorted[Math.min(Math.max(i, 0), sorted.length - 1)] as number;
    const middle = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 ? at(middle) : (at(middle - 1) + at(middle)) / 2;
    return {
        n: sorted.length,
        median,
        p95: at(Math.ceil(0.95 * sorted.length) - 1),
        min: at(0),
    };
}

/** Suite backend over baseline, by median. Null when either is missing or the baseline is 0. */
export function ratio(suite: Summary | null, baseline: Summary | null): number | null {
    if (!suite || !baseline || baseline.median === 0) return null;
    return suite.median / baseline.median;
}
