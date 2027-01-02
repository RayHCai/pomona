// Every suite `just bench` knows. Add a suite here to make it runnable.

import { smoke } from './suites/smoke.ts';
import type { Suite } from './types.ts';

export const suites: readonly Suite[] = [smoke];
