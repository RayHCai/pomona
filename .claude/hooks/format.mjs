// Claude Code runs this after each file edit (see .claude/settings.json) and
// formats the file the way `npm run lint` checks it. It only formats: lint
// fixes and import sorting wait for `npm run format`, so they can't change code
// between two edits that depend on each other.

import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { extname, isAbsolute, join, relative, sep } from 'node:path';
import { text } from 'node:stream/consumers';

const root = realpathSync(join(import.meta.dirname, '..', '..'));
const edited = JSON.parse(await text(process.stdin))?.tool_input?.file_path;

if (typeof edited === 'string') {
    // Real paths, so that a checkout reached through a symlink still matches.
    const file = realpathSync(edited);
    if (isInRepository(file)) format(file);
}

function format(file) {
    if (extname(file) === '.rs') {
        // rustfmt finds rustfmt.toml, which sets the edition, so this matches `cargo fmt`.
        spawnSync('rustfmt', [file], { stdio: 'ignore' });
    } else {
        // Biome leaves alone any file that biome.json doesn't include.
        const biome = join(root, 'node_modules', '@biomejs', 'biome', 'bin', 'biome');
        const args = [biome, 'format', '--write', '--no-errors-on-unmatched', file];
        spawnSync(process.execPath, args, { cwd: root, stdio: 'ignore' });
    }
}

/** Files elsewhere belong to projects with their own formatting settings. */
function isInRepository(file) {
    const fromRoot = relative(root, file);
    const outside = fromRoot === '..' || fromRoot.startsWith(`..${sep}`) || isAbsolute(fromRoot);
    return fromRoot !== '' && !outside;
}
