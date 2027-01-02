import * as utils from 'pomona-utils/platform';

/** A supported platform, plus what it takes to build and publish its binary. */
export type Platform = utils.Platform & {
    /** npm package that carries the binary. */
    package: string;
    /** Rust target triple the binary is built for. */
    target: string;
    /** File name of the binary. */
    binary: string;
};

// The Linux binaries are static musl builds, which also run on glibc systems,
// so there are no separate glibc packages.
const targets: Record<utils.PlatformId, string> = {
    'darwin-arm64': 'aarch64-apple-darwin',
    'darwin-x64': 'x86_64-apple-darwin',
    'linux-arm64': 'aarch64-unknown-linux-musl',
    'linux-x64': 'x86_64-unknown-linux-musl',
    'win32-x64': 'x86_64-pc-windows-msvc',
};

export const platforms: readonly Platform[] = utils.platforms.map(withRelease);

export function currentPlatform(): Platform {
    return withRelease(utils.currentPlatform());
}

function withRelease(platform: utils.Platform): Platform {
    return {
        ...platform,
        package: `@pomona/pomona-${platform.id}`,
        target: targets[platform.id],
        binary: platform.os === 'win32' ? 'pomona.exe' : 'pomona',
    };
}
