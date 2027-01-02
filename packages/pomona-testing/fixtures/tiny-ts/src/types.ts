export interface Task {
    id: number;
    title: string;
    /** `YYYY-MM-DD`, or null when there is no deadline. */
    due: string | null;
    done: boolean;
}

export interface Store {
    load(): Task[];
    save(tasks: Task[]): void;
}

/** Runs a command and returns what to print. */
export type Command = (args: string[], store: Store) => string;

/** A mistake by the user, shown without a stack trace. */
export class UsageError extends Error {}
