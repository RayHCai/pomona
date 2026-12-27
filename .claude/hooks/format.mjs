// Claude Code runs this after each file edit (see .claude/settings.json) and
// formats the file the way `npm run lint` checks it. It only formats: lint
// fixes and import sorting wait for `npm run format`, so they can't change code
// between two edits that depend on each other.

import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { extname, isAbsolute, join, relative, sep } from 'node:path';
import { text } from 'node:stream/consumers';

const root = realpathSync(join(import.meta.dirname, '..', '..'));
const file = await editedFile();
if (file !== undefined && isInRepository(file)) format(file);

/**
 * The real path of the edited file, so that a checkout reached through a
 * symlink still matches. Undefined when the input has no file or the file is
 * gone, because a formatting hook should never report an error of its own.
 */
async function editedFile() {
    try {
        const edited = JSON.parse(await text(process.stdin))?.tool_input?.file_path;
        return typeof edited === 'string' ? realpathSync(edited) : undefined;
    } catch {
        return undefined;
    }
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
