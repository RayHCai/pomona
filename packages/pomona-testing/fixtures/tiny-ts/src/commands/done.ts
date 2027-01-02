import { type Command, UsageError } from '../types.ts';

export const done: Command = (args, store) => {
    const id = Number(args[0]);
    if (args.length !== 1 || !Number.isInteger(id)) throw new UsageError('done needs a task id');

    const tasks = store.load();
    const task = tasks.find((candidate) => candidate.id === id);
    if (!task) throw new UsageError(`there is no task ${id}`);
    if (task.done) return `${id} was already done`;
    task.done = true;
    store.save(tasks);
    return `Done ${id}: ${task.title}`;
};
