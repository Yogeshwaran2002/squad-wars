require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');

const log = require('./utils/logger');
const requestLogger = require('./middleware/requestLogger');

const gameRoutes = require('./routes/game');
const roomRoutes = require('./routes/room');
const leaderboardRoutes = require('./routes/leaderboard');
const tournamentRoutes = require('./routes/tournament');

// ── Process-level crash handlers ─────────────────────────────────────────────
process.on('uncaughtException', (err) => {
    log.exception('uncaught_exception', err);
    process.exit(1);
});

process.on('unhandledRejection', (reason) => {
    log.exception('unhandled_rejection', reason instanceof Error ? reason : new Error(String(reason)));
});

const app = express();

// Trust Render's proxy so express-rate-limit reads the real client IP from
// X-Forwarded-For instead of throwing ERR_ERL_UNEXPECTED_X_FORWARDED_FOR.
app.set('trust proxy', 1);

// ── Security + logging ───────────────────────────────────────────────────────
app.use(helmet({ contentSecurityPolicy: false }));  // CSP handled by game HTML
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '64kb' }));
app.use(requestLogger);

// Strict limiter for mutations (create/join/start/events)
const writeLimiter = rateLimit({
    windowMs: 60_000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'rate_limited' },
});

// Polling and heartbeat fire ~400×/min per tab — no hard cap, just abuse guard
const pollLimiter = rateLimit({
    windowMs: 60_000,
    max: 6000,   // 100 req/sec sustained — well above normal polling
    standardHeaders: false,
    legacyHeaders: false,
    message: { error: 'rate_limited' },
});

app.use('/api/game', writeLimiter);
app.use('/api/room/:code/state', pollLimiter);       // GET polling — high limit
app.use('/api/room/:code/heartbeat', pollLimiter);    // POST heartbeat — high limit
app.use('/api/room', writeLimiter);                   // create/join/start/event — strict
app.use('/api/leaderboard', writeLimiter);
app.use('/api/tournament', writeLimiter);

// ── Serve game static files ───────────────────────────────────────────────────
app.use('/game', express.static(path.join(__dirname, '../../game')));

// ── API routes ────────────────────────────────────────────────────────────────
app.use('/api/game', gameRoutes);
app.use('/api/room', roomRoutes);           // rate limiters applied above
app.use('/api/leaderboard', leaderboardRoutes);
app.use('/api/tournament', tournamentRoutes);

// Health check
app.get('/health', (req, res) => res.json({ status: 'ok', ts: Date.now() }));

// 404
app.use((req, res) => res.status(404).json({ error: 'not_found' }));

// Error handler
app.use((err, req, res, _next) => {
    log.exception('express_error', err, { path: req.path, method: req.method });
    res.status(500).json({ error: 'internal_error' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => log.info('server_started', { port: PORT, env: process.env.NODE_ENV || 'development' }));
