import { createRequire } from 'node:module';
import { currentPlatform } from '../platform.ts';

// Bundled to CommonJS, so `__filename` is the published script that runs this.
const { resolve } = createRequire(__filename);

/** Path of the binary to run. `POMONA_BINARY` overrides the installed one. */
export function resolveBinary(): string {
    return process.env.POMONA_BINARY || resolveInstalledBinary();
}

/** Path of the binary in this platform's npm package. */
export function resolveInstalledBinary(): string {
    const platform = currentPlatform();
    try {
        return resolve(`${platform.package}/bin/${platform.binary}`);
    } catch {
        throw new Error(
            `the package ${platform.package} is not installed.\n` +
                'It is an optional dependency of pomona. Reinstall without --no-optional or\n' +
                '--omit=optional, and on the same platform that will run it.',
        );
    }
}
