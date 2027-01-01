import { parseArgs } from 'node:util';
import { isDate } from '../format/date.ts';
import { nextId } from '../store.ts';
import { type Command, UsageError } from '../types.ts';

export const add: Command = (args, store) => {
    const { values, positionals } = parseArgs({
        args,
        allowPositionals: true,
        options: { due: { type: 'string' } },
    });
    const title = positionals.join(' ').trim();
    if (title === '') throw new UsageError('add needs a title');
    if (values.due !== undefined && !isDate(values.due)) {
        throw new UsageError(`"${values.due}" is not a date like 2025-03-01`);
    }

    const tasks = store.load();
    const task = { id: nextId(tasks), title, due: values.due ?? null, done: false };
    store.save([...tasks, task]);
    return `Added ${task.id}: ${task.title}`;
};
