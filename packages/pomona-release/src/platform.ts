export interface Platform {
    /** npm package that carries the binary. */
    package: string;
    /** `process.platform`, also the package's `os`. */
    os: string;
    /** `process.arch`, also the package's `cpu`. */
    cpu: string;
    /** Rust target triple the binary is built for. */
    target: string;
    /** File name of the binary. */
    binary: string;
}

// The Linux binaries are static musl builds, which also run on glibc systems,
// so there are no separate glibc packages.
export const platforms: readonly Platform[] = [
    platform('darwin', 'arm64', 'aarch64-apple-darwin'),
    platform('darwin', 'x64', 'x86_64-apple-darwin'),
    platform('linux', 'arm64', 'aarch64-unknown-linux-musl'),
    platform('linux', 'x64', 'x86_64-unknown-linux-musl'),
    platform('win32', 'x64', 'x86_64-pc-windows-msvc'),
];

function platform(os: string, cpu: string, target: string): Platform {
    return {
        package: `@pomona/pomona-${os}-${cpu}`,
        os,
        cpu,
        target,
        binary: os === 'win32' ? 'pomona.exe' : 'pomona',
    };
}

export function currentPlatform(): Platform {
    const found = platforms.find(({ os, cpu }) => os === process.platform && cpu === process.arch);
    if (!found) {
        const supported = platforms.map(({ os, cpu }) => `${os}-${cpu}`).join(', ');
        throw new Error(
            `${process.platform}-${process.arch} is not supported. Supported platforms: ${supported}.`,
        );
    }
    return found;
}
