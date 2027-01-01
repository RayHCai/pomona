import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { Store, Task } from './types.ts';

export function fileStore(path: string): Store {
    return {
        load() {
            if (!existsSync(path)) return [];
            return JSON.parse(readFileSync(path, 'utf8')) as Task[];
        },
        save(tasks) {
            writeFileSync(path, `${JSON.stringify(tasks, null, 2)}\n`);
        },
    };
}

export function memoryStore(initial: Task[] = []): Store {
    let saved = structuredClone(initial);
    return {
        load: () => structuredClone(saved),
        save(tasks) {
            saved = structuredClone(tasks);
        },
    };
}

export function nextId(tasks: Task[]): number {
    return Math.max(0, ...tasks.map((task) => task.id)) + 1;
}
