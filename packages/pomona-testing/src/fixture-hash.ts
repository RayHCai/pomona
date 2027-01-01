// The program behind `just fixture-hash [id]`: prints each fixture's hash, or one's. It only
// reads. Suites copy the hash in by hand, after someone has checked their expected answers.

import { errorMessage } from 'pomona-utils/error';
import { listFixtures, loadFixture } from './fixtures.ts';

const ids = process.argv.slice(2);
if (ids.length > 1 || ids[0]?.startsWith('-')) {
    process.stderr.write('Usage: just fixture-hash [id]\n');
    process.exitCode = 2;
} else {
    try {
        for (const id of ids.length > 0 ? ids : listFixtures()) {
            process.stdout.write(`${id}  ${loadFixture(id).hash}\n`);
        }
    } catch (error) {
        process.stderr.write(`fixture-hash: ${errorMessage(error)}\n`);
        process.exitCode = 1;
    }
}
