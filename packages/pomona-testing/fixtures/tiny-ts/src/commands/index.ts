import type { Command } from '../types.ts';
import { add } from './add.ts';
import { done } from './done.ts';
import { list } from './list.ts';

export const commands: ReadonlyMap<string, Command> = new Map([
    ['add', add],
    ['done', done],
    ['list', list],
]);
