import { errorMessage } from './error.ts';

/** A mistake in how a command was called, rather than a failure while it ran. */
export class UsageError extends Error {}

/**
 * Run a command-line program: call `main` with the arguments and exit with the code it
 * returns. If it throws, print `<name>: <message>` to stderr and exit 2 for a usage mistake,
 * including one `parseArgs` found, or 1 for anything else.
 */
export async function runCli(
    name: string,
    main: (args: string[]) => Promise<number>,
): Promise<void> {
    try {
        process.exitCode = await main(process.argv.slice(2));
    } catch (error) {
        process.stderr.write(`${name}: ${errorMessage(error)}\n`);
        process.exitCode = isUsageError(error) ? 2 : 1;
    }
}

function isUsageError(error: unknown): boolean {
    if (error instanceof UsageError) return true;
    return (
        error instanceof Error &&
        'code' in error &&
        typeof error.code === 'string' &&
        error.code.startsWith('ERR_PARSE_ARGS_')
    );
}
