import { parseArgs } from 'node:util';
import { compareDue } from '../format/date.ts';
import { table } from '../format/table.ts';
import type { Command } from '../types.ts';

export const list: Command = (args, store) => {
    const { values } = parseArgs({ args, options: { all: { type: 'boolean', default: false } } });
    const tasks = store
        .load()
        .filter((task) => values.all || !task.done)
        .sort((a, b) => compareDue(a.due, b.due));
    if (tasks.length === 0) return 'Nothing to do';
    return table([
        ['ID', 'DUE', 'TITLE'],
        ...tasks.map((task) => [
            String(task.id),
            task.due ?? '-',
            task.done ? `${task.title} (done)` : task.title,
        ]),
    ]);
};
