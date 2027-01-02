// Every platform Pomona supports. Anything that lists platforms or branches on one
// starts here, so a new platform is added in one place.

export const platforms = [
    { id: 'darwin-arm64', os: 'darwin', cpu: 'arm64', family: 'unix' },
    { id: 'darwin-x64', os: 'darwin', cpu: 'x64', family: 'unix' },
    { id: 'linux-arm64', os: 'linux', cpu: 'arm64', family: 'unix' },
    { id: 'linux-x64', os: 'linux', cpu: 'x64', family: 'unix' },
    { id: 'win32-x64', os: 'win32', cpu: 'x64', family: 'win32' },
] as const;

/** `os` is `process.platform` and `cpu` is `process.arch`. */
export type Platform = (typeof platforms)[number];
export type PlatformId = Platform['id'];
export type Os = Platform['os'];
/** Platforms that share system commands and path style. */
export type Family = Platform['family'];
/** Any name that selects one or more platforms. */
export type PlatformKey = PlatformId | Os | Family;

/** The platform this process runs on. Throws if Pomona doesn't support it. */
export function currentPlatform(): Platform {
    const id = `${process.platform}-${process.arch}`;
    const found = platforms.find((platform) => platform.id === id);
    if (!found) {
        const supported = platforms.map((platform) => platform.id).join(', ');
        throw new Error(`${id} is not supported. Supported platforms: ${supported}.`);
    }
    return found;
}
