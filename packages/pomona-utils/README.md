# Utils

Helpers shared by the TypeScript packages. Import by file: `pomona-utils/log`.

A helper belongs here once it is generic, with nothing about benchmarks or releases in it.
Anything else stays in the package that uses it.

## Logging

```ts
import { createLogger, fileSink, streamSink } from 'pomona-utils/log';

const log = createLogger({
    level: 'info', // default; 'debug' shows more
    sinks: [streamSink(process.stderr), fileSink('run.log')],
});
log.info('case walk-tree');
log.error('case failed', { case: 'walk-tree' });
```

There is one logger for development and production; only the configuration differs. For
production, pass `formatJson` to a sink to get one JSON object per line:
`streamSink(process.stderr, formatJson)`.

## Platforms

`pomona-utils/platform` lists every platform Pomona supports. `currentPlatform()` returns
the one this process runs on, and throws on any other. Each has a `family`, `unix` or
`win32`, for code that depends on system commands or path style.
