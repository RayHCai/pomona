// One logger for development and production. Callers log the same way everywhere; the
// program's entry point picks the level, the sinks and each sink's format.

import { appendFileSync } from 'node:fs';

const severity = { debug: 0, info: 1, warn: 2, error: 3 } as const;

export type LogLevel = keyof typeof severity;
export type LogFields = Readonly<Record<string, unknown>>;

export interface LogEntry {
    time: Date;
    level: LogLevel;
    message: string;
    fields: LogFields;
}

export type LogFormat = (entry: LogEntry) => string;
export type LogSink = (entry: LogEntry) => void;
export type Logger = Readonly<Record<LogLevel, (message: string, fields?: LogFields) => void>>;

export interface LoggerOptions {
    /** Drop entries below this level. Default `info`. */
    level?: LogLevel;
    sinks: readonly LogSink[];
}

export function createLogger({ level: minimum = 'info', sinks }: LoggerOptions): Logger {
    const at =
        (level: LogLevel) =>
        (message: string, fields: LogFields = {}) => {
            if (severity[level] < severity[minimum]) return;
            const entry = { time: new Date(), level, message, fields };
            for (const sink of sinks) sink(entry);
        };
    return { debug: at('debug'), info: at('info'), warn: at('warn'), error: at('error') };
}

/** For a terminal: the message, with the level in front unless it is `info`. */
export const formatText: LogFormat = ({ level, message, fields }) =>
    `${level === 'info' ? '' : `${level}: `}${message}${fieldsSuffix(fields)}`;

/** For a log file people read: time, level and message. */
export const formatTimestamped: LogFormat = ({ time, level, message, fields }) =>
    `${time.toISOString()} ${level} ${message}${fieldsSuffix(fields)}`;

/** For production: one JSON object per line. Fields can't replace time, level or message. */
export const formatJson: LogFormat = ({ time, level, message, fields }) =>
    JSON.stringify({ ...fields, time: time.toISOString(), level, message });

export function streamSink(
    stream: { write(text: string): unknown },
    format: LogFormat = formatText,
): LogSink {
    return (entry) => {
        stream.write(`${format(entry)}\n`);
    };
}

/** Appends synchronously, so the log is complete even if the process crashes. */
export function fileSink(path: string, format: LogFormat = formatTimestamped): LogSink {
    return (entry) => appendFileSync(path, `${format(entry)}\n`);
}

function fieldsSuffix(fields: LogFields): string {
    return Object.keys(fields).length > 0 ? ` ${JSON.stringify(fields)}` : '';
}
