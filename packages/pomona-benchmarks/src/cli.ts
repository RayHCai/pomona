import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { errorMessage } from 'pomona-utils/error';
import { streamSink } from 'pomona-utils/log';
import { currentPlatform } from 'pomona-utils/platform';
import { loadRecording } from './recording.ts';
import { suites } from './registry.ts';
import { renderReport } from './report.ts';
import { type RunOptions, type RunResult, runBenchmarks, skipReason } from './runner.ts';
import type { BenchmarkCase, Side, Suite } from './types.ts';

const usage = `Usage:
  just bench [options]               run every suite
  just bench <suite> [options]       run one suite and print a comparison table
  just bench report <recording>      print the table for a saved recording
  just bench --list                  list suites and their cases

Options:
  --no-baseline        time only each case's run; not with --baseline-only
  --baseline-only      time only each case's baseline; not with --no-baseline
  --trace <path>       replay a recorded trace (JSONL) as the only case; needs a suite, not with --case
  --case <names>       run only these cases, comma-separated; needs a suite, not with --trace
  --iterations <n>     timed samples per side (run, baseline) and case (default 10)
  --warmup <n>         untimed samples per side first (default 1)
  --fail-on-stale      exit 1 if a fixture changed since a suite's answers were checked
  --out <dir>          where recordings and logs go (default: packages/pomona-benchmarks/results)
  --quiet              only print the table
  -h, --help           show this help
`;

const defaultOut = join(import.meta.dirname, '..', 'results');

async function main(argv: string[]): Promise<number> {
    const { values, positionals } = parseArgs({
        args: argv,
        allowPositionals: true,
        options: {
            'no-baseline': { type: 'boolean', default: false },
            'baseline-only': { type: 'boolean', default: false },
            trace: { type: 'string' },
            case: { type: 'string', multiple: true },
            iterations: { type: 'string', default: '10' },
            warmup: { type: 'string', default: '1' },
            out: { type: 'string', default: defaultOut },
            'fail-on-stale': { type: 'boolean', default: false },
            list: { type: 'boolean', default: false },
            quiet: { type: 'boolean', default: false },
            help: { type: 'boolean', short: 'h', default: false },
        },
    });

    const [command, ...rest] = positionals;
    if (values.help || command === 'help') {
        process.stdout.write(usage);
        return 0;
    }
    if (values.list) {
        process.stdout.write(listSuites());
        return 0;
    }
    if (command === 'report') {
        if (rest.length !== 1) return fail('report takes one recording path');
        process.stdout.write(`${renderReport(loadRecording(rest[0] as string))}\n`);
        return 0;
    }
    if (rest.length > 0) return fail(`unexpected argument: ${rest.join(' ')}`);

    const suite = command === undefined ? undefined : suites.get(command);
    if (command !== undefined && !suite) {
        return fail(`unknown suite "${command}"\n\n${listSuites()}`);
    }
    if (!suite && (values.trace || values.case)) return fail('--trace and --case need a suite');
    if (values['no-baseline'] && values['baseline-only']) {
        return fail('--no-baseline and --baseline-only cannot be used together');
    }
    if (values.trace && values.case) return fail('--trace and --case cannot be used together');
    const cases = values.case?.flatMap((list) => list.split(',').map((name) => name.trim()));
    if (cases?.includes('')) return fail('--case takes a comma-separated list of case names');
    const iterations = count(values.iterations, '--iterations', 1);
    const warmup = count(values.warmup, '--warmup', 0);
    if (iterations === null || warmup === null) return 2;

    const sides: Side[] = values['no-baseline']
        ? ['run']
        : values['baseline-only']
          ? ['baseline']
          : ['run', 'baseline'];

    const options: RunOptions = {
        sides,
        iterations,
        warmup,
        ...(cases ? { cases } : {}),
        ...(values.trace ? { trace: values.trace } : {}),
        outDir: values.out,
        logSinks: values.quiet ? [] : [streamSink(process.stderr)],
    };

    let ok = true;
    for (const selected of suite ? [suite] : suites.values()) {
        try {
            const result = await runSuite(selected, options, values.quiet);
            if (!result.ok || (result.stale && values['fail-on-stale'])) ok = false;
        } catch (error) {
            ok = false;
            process.stderr.write(`bench: ${selected.name}: ${errorMessage(error)}\n`);
        }
    }
    return ok ? 0 : 1;
}

async function runSuite(suite: Suite, options: RunOptions, quiet: boolean): Promise<RunResult> {
    const result = await runBenchmarks(suite, options);
    process.stdout.write(`\n${renderReport(result.recording)}\n`);
    if (!quiet)
        process.stderr.write(`\nrecording: ${result.recordingPath}\nlog: ${result.logPath}\n`);
    return result;
}

function listSuites(): string {
    const platform = currentPlatform();
    const label = (c: BenchmarkCase) =>
        skipReason(c, platform) === undefined ? c.name : `${c.name} (skipped on ${platform.id})`;
    const lines = ['Suites:'];
    for (const suite of suites.values()) {
        lines.push(`  ${suite.name}  ${suite.description}`);
        lines.push(`    cases: ${suite.cases.map(label).join(', ')}`);
        if (suite.fromTrace) lines.push('    replays traces');
    }
    lines.push('', 'Run `just bench --help` for options.', '');
    return lines.join('\n');
}

function count(value: string, flag: string, min: number): number | null {
    const n = Number(value);
    if (!Number.isInteger(n) || n < min) {
        fail(`${flag} must be a whole number of at least ${min}`);
        return null;
    }
    return n;
}

function fail(message: string): number {
    process.stderr.write(`bench: ${message}\n`);
    return 2;
}

try {
    process.exitCode = await main(process.argv.slice(2));
} catch (error) {
    process.stderr.write(`bench: ${errorMessage(error)}\n`);
    process.exitCode = 1;
}
