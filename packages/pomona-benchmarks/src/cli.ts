// just bench <suite> [--no-baseline | --baseline-only] [--trace <path>] [options]
// just bench report <recording.json>
// just bench            lists suites

import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { loadRecording } from './recording.ts';
import { suites } from './registry.ts';
import { renderReport } from './report.ts';
import { type BackendSelection, runBenchmarks } from './runner.ts';
import { volumeSupported } from './shared/measure/volume.ts';

const usage = `Usage:
  just bench <suite> [options]       run a suite and print a comparison table
  just bench report <recording>      print the table for a saved recording
  just bench                         list suites and their cases

Options:
  --no-baseline        run only the suite's backend
  --baseline-only      run only the baseline
  --trace <path>       replay a recorded trace (JSONL) as the only case
  --case <name>        run only this case; repeat for more
  --iterations <n>     timed samples per backend and case (default 10)
  --warmup <n>         untimed samples per backend first (default 1)
  --cold               drop the OS file cache before every sample (needs sudo)
  --no-compute         skip /usr/bin/time, so timings carry no wrapper cost
  --no-storage         skip the scratch volume and storage measurement
  --out <dir>          where recordings and logs go (default: results/)
  --quiet              only print the table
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
            cold: { type: 'boolean', default: false },
            'no-compute': { type: 'boolean', default: false },
            'no-storage': { type: 'boolean', default: false },
            out: { type: 'string', default: defaultOut },
            quiet: { type: 'boolean', default: false },
            help: { type: 'boolean', short: 'h', default: false },
        },
    });

    const [command, ...rest] = positionals;
    if (values.help || command === 'help') {
        process.stdout.write(usage);
        return 0;
    }
    if (command === undefined) {
        process.stdout.write(listSuites());
        return 0;
    }
    if (command === 'report') {
        if (rest.length !== 1) return fail('report takes one recording path');
        process.stdout.write(`${renderReport(loadRecording(rest[0] as string))}\n`);
        return 0;
    }
    if (rest.length > 0) return fail(`unexpected argument: ${rest.join(' ')}`);

    const suite = suites.get(command);
    if (!suite) return fail(`unknown suite "${command}"\n\n${listSuites()}`);
    if (values['no-baseline'] && values['baseline-only']) {
        return fail('--no-baseline and --baseline-only cannot be used together');
    }
    if (values.trace && values.case) return fail('--trace and --case cannot be used together');
    const iterations = count(values.iterations, '--iterations', 1);
    const warmup = count(values.warmup, '--warmup', 0);
    if (iterations === null || warmup === null) return 2;

    const backends: BackendSelection = values['no-baseline']
        ? 'suite'
        : values['baseline-only']
          ? 'baseline'
          : 'both';
    const storage = !values['no-storage'] && volumeSupported();
    if (!values['no-storage'] && !storage && !values.quiet) {
        process.stderr.write(
            `no storage volume helper for ${process.platform} yet; storage is not measured\n`,
        );
    }

    const result = await runBenchmarks(suite, {
        backends,
        iterations,
        warmup,
        ...(values.case ? { cases: values.case } : {}),
        ...(values.trace ? { trace: values.trace } : {}),
        cache: values.cold ? 'cold' : 'warm',
        compute: !values['no-compute'],
        storage,
        outDir: values.out,
        ...(values.quiet ? {} : { onLog: (line: string) => process.stderr.write(`${line}\n`) }),
    });
    process.stdout.write(`\n${renderReport(result.recording)}\n`);
    if (!values.quiet)
        process.stderr.write(`\nrecording: ${result.recordingPath}\nlog: ${result.logPath}\n`);
    return result.ok ? 0 : 1;
}

function listSuites(): string {
    const lines = ['Suites:'];
    for (const suite of suites.values()) {
        lines.push(`  ${suite.name}  ${suite.description}`);
        lines.push(`    cases: ${suite.cases.map((c) => c.name).join(', ')}`);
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
    process.stderr.write(`bench: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
}
