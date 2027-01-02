import { join } from 'node:path';
import { parseArgs, styleText } from 'node:util';
import { runCli, UsageError } from 'pomona-utils/cli';
import { errorMessage } from 'pomona-utils/error';
import { streamSink } from 'pomona-utils/log';
import { currentPlatform } from 'pomona-utils/platform';
import { loadRecording } from './recording.ts';
import { suites } from './registry.ts';
import { type Paint, renderReport } from './report.ts';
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
  --case <names>       run only these cases, comma-separated; needs a suite
  --iterations <n>     timed samples per side (run, baseline) and case (default 10)
  --warmup <n>         untimed samples per side first (default 1)
  --fail-on-stale      exit 1 if a fixture changed since a suite's answers were checked
  --out <dir>          where recordings and logs go (default: packages/pomona-benchmarks/results)
  --quiet              only print the table
  -h, --help           show this help
`;

const defaultOut = join(import.meta.dirname, '..', 'results');

/** Color only when stdout supports it: not when piped, or when NO_COLOR is set. */
const paint: Paint = (style, text) => styleText(style, text, { stream: process.stdout });

/** The command comes first: anything else, flags included, belongs to `run`. */
async function main(argv: string[]): Promise<number> {
    const [command, ...args] = argv;
    switch (command) {
        case 'help':
            process.stdout.write(usage);
            return 0;
        case 'report':
            return report(args);
        default:
            return run(argv);
    }
}

/** `bench report <recording>`: print the table for a saved recording. */
function report(args: string[]): number {
    const { values, positionals } = parseArgs({
        args,
        allowPositionals: true,
        options: { help: { type: 'boolean', short: 'h', default: false } },
    });
    if (values.help) {
        process.stdout.write(usage);
        return 0;
    }
    const [path, ...rest] = positionals;
    if (path === undefined || rest.length > 0)
        throw new UsageError('report takes one recording path');
    process.stdout.write(`${renderReport(loadRecording(path), paint)}\n`);
    return 0;
}

/** `bench [suite]`: run one suite, or every suite. Also handles `--list`. */
async function run(args: string[]): Promise<number> {
    const { values, positionals } = parseArgs({
        args,
        allowPositionals: true,
        options: {
            'no-baseline': { type: 'boolean', default: false },
            'baseline-only': { type: 'boolean', default: false },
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

    if (values.help) {
        process.stdout.write(usage);
        return 0;
    }
    if (values.list) {
        process.stdout.write(listSuites());
        return 0;
    }

    const [name, ...rest] = positionals;
    if (rest.length > 0) throw new UsageError(`unexpected argument: ${rest.join(' ')}`);

    const suite = name === undefined ? undefined : suites.find((known) => known.name === name);
    if (name !== undefined && !suite) {
        throw new UsageError(`unknown suite "${name}"\n\n${listSuites()}`);
    }
    if (!suite && values.case) throw new UsageError('--case needs a suite');
    if (values['no-baseline'] && values['baseline-only']) {
        throw new UsageError('--no-baseline and --baseline-only cannot be used together');
    }
    const cases = values.case?.flatMap((list) => list.split(',').map((name) => name.trim()));
    if (cases?.includes(''))
        throw new UsageError('--case takes a comma-separated list of case names');
    const iterations = count(values.iterations, '--iterations', 1);
    const warmup = count(values.warmup, '--warmup', 0);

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
        outDir: values.out,
        logSinks: values.quiet ? [] : [streamSink(process.stderr)],
    };

    let ok = true;
    for (const selected of suite ? [suite] : suites) {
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
    process.stdout.write(`\n${renderReport(result.recording, paint)}\n`);
    if (!quiet)
        process.stderr.write(`\nrecording: ${result.recordingPath}\nlog: ${result.logPath}\n`);
    return result;
}

function listSuites(): string {
    const platform = currentPlatform();
    const label = (c: BenchmarkCase) =>
        skipReason(c, platform) === undefined ? c.name : `${c.name} (skipped on ${platform.id})`;
    const lines = ['Suites:'];
    for (const suite of suites) {
        lines.push(`  ${suite.name}  ${suite.description}`);
        lines.push(`    cases: ${suite.cases.map(label).join(', ')}`);
    }
    lines.push('', 'Run `just bench --help` for options.', '');
    return lines.join('\n');
}

function count(value: string, flag: string, min: number): number {
    const n = Number(value);
    if (!Number.isInteger(n) || n < min) {
        throw new UsageError(`${flag} must be a whole number of at least ${min}`);
    }
    return n;
}

await runCli('bench', main);
