/**
 * requestLogger.js — HTTP access log in JSON format.
 *
 * Uses morgan with a custom JSON token so every request lands as a single
 * parseable line in Render logs. Filter by "http_request" to see all traffic.
 *
 * Usage:
 *   app.use(require('./middleware/requestLogger'));
 */

const morgan = require('morgan');

morgan.token('body-size', (req) => {
    const len = req.headers['content-length'];
    return len ? `${len}b` : '-';
});

const format = (tokens, req, res) => {
    const entry = {
        ts:       tokens.date(req, res, 'iso'),
        level:    'INFO',
        event:    'http_request',
        method:   tokens.method(req, res),
        path:     tokens.url(req, res),
        status:   parseInt(tokens.status(req, res) || '0'),
        ms:       parseInt(tokens['response-time'](req, res) || '0'),
        bytes:    tokens['body-size'](req, res),
        ip:       maskIp(tokens['remote-addr'](req, res) || ''),
    };
    return JSON.stringify(entry);
};

function maskIp(ip) {
    return ip.replace(/(\d+)$/, '***').replace(/:[^:]+$/, ':***');
}

// Skip polling + heartbeat at debug to avoid flooding logs in prod
const skip = (req) => {
    const isQuiet = req.path.endsWith('/state') || req.path.endsWith('/heartbeat');
    const isProd  = process.env.NODE_ENV === 'production';
    return isQuiet && isProd;
};

module.exports = morgan(format, { stream: process.stdout, skip });
