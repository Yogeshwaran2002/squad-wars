/**
 * logger.js — Structured JSON logger.
 *
 * Outputs one JSON object per line so Render's log viewer (and any log
 * aggregator like Datadog/Papertrail) can parse and filter them easily.
 *
 * Log levels: DEBUG < INFO < WARN < ERROR
 * Set LOG_LEVEL env var to control verbosity (default: info in prod, debug in dev).
 *
 * Usage:
 *   const log = require('./utils/logger');
 *   log.info('room_created', { code: 'ABC123', host: 'player1' });
 *   log.warn('room_not_found', { code: 'XYZ', device_id: 'abc' });
 *   log.error('unexpected_error', { error: err.message, stack: err.stack });
 */

const LEVELS = { debug: 0, info: 1, warn: 2, error: 3 };
const ENV_LEVEL = (process.env.LOG_LEVEL || (process.env.NODE_ENV === 'production' ? 'info' : 'debug')).toLowerCase();
const MIN_LEVEL = LEVELS[ENV_LEVEL] ?? LEVELS.info;

function write(level, event, data = {}) {
    if (LEVELS[level] < MIN_LEVEL) return;

    const entry = {
        ts: new Date().toISOString(),
        level: level.toUpperCase(),
        event,
        ...data,
    };

    // Keep stack traces on a single line for log parsers
    if (entry.stack) entry.stack = entry.stack.replace(/\n/g, ' | ');

    const line = JSON.stringify(entry);

    if (level === 'error') {
        process.stderr.write(line + '\n');
    } else {
        process.stdout.write(line + '\n');
    }
}

const log = {
    debug: (event, data) => write('debug', event, data),
    info:  (event, data) => write('info',  event, data),
    warn:  (event, data) => write('warn',  event, data),
    error: (event, data) => write('error', event, data),

    /** Convenience: log an Error object */
    exception(event, err, extra = {}) {
        write('error', event, {
            error: err?.message || String(err),
            stack: err?.stack,
            ...extra,
        });
    },
};

module.exports = log;
