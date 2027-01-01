#!/usr/bin/env node
import { commands } from './commands/index.ts';
import { fileStore } from './store.ts';
import { UsageError } from './types.ts';

const [name = 'list', ...args] = process.argv.slice(2);
const command = commands.get(name);

try {
    if (!command) {
        throw new UsageError(`unknown command "${name}" (try ${[...commands.keys()].join(', ')})`);
    }
    console.log(command(args, fileStore(process.env.TASKS_FILE ?? 'tasks.json')));
} catch (error) {
    if (!(error instanceof UsageError)) throw error;
    console.error(`tasks: ${error.message}`);
    process.exitCode = 2;
}
