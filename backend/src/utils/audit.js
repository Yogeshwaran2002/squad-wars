/**
 * audit.js — Game-event audit trail.
 *
 * Every significant game action (room created, player joined, hit fired,
 * game started/ended) is logged as a structured event. These show up in
 * Render's log viewer under the "audit_*" event prefix so you can filter
 * them separately from HTTP access logs.
 *
 * To view only audit events in Render logs, filter by: audit_
 */

const log = require('./logger');

const audit = {
    roomCreated(code, hostDeviceId, mode, maxPlayers) {
        log.info('audit_room_created', { code, host: mask(hostDeviceId), mode, max_players: maxPlayers });
    },

    playerJoined(code, deviceId, name, team, totalPlayers) {
        log.info('audit_player_joined', { code, player: mask(deviceId), name: sanitize(name), team, total: totalPlayers });
    },

    playerLeft(code, deviceId, reason) {
        log.info('audit_player_left', { code, player: mask(deviceId), reason });
    },

    gameStarted(code, playerCount, mode) {
        log.info('audit_game_started', { code, players: playerCount, mode });
    },

    gameEnded(code, winner, scores) {
        log.info('audit_game_ended', { code, winner: mask(winner), scores });
    },

    hitFired(code, fromDeviceId, toDeviceId, damage) {
        log.debug('audit_hit', { code, from: mask(fromDeviceId), to: mask(toDeviceId), damage });
    },

    rateLimited(path, ip) {
        log.warn('audit_rate_limited', { path, ip: maskIp(ip) });
    },

    validationFailed(path, reason, body) {
        log.warn('audit_validation_failed', { path, reason, body: sanitizeBody(body) });
    },

    authFailed(path, reason, deviceId) {
        log.warn('audit_auth_failed', { path, reason, player: mask(deviceId) });
    },
};

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Show first 6 chars of device ID only — enough to correlate logs without exposing full ID */
function mask(id) {
    if (!id) return 'unknown';
    return String(id).slice(0, 6) + '…';
}

function maskIp(ip) {
    if (!ip) return 'unknown';
    // Mask last octet of IPv4, or last segment of IPv6
    return ip.replace(/(\d+)$/, '***').replace(/:[^:]+$/, ':***');
}

function sanitize(str) {
    return String(str || '').slice(0, 32);
}

function sanitizeBody(body) {
    if (!body || typeof body !== 'object') return {};
    // Strip any fields that might carry sensitive data
    const { device_id, ...safe } = body;
    return { ...safe, device_id: device_id ? mask(device_id) : undefined };
}

module.exports = audit;
