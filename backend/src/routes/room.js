const express = require('express');
const router = express.Router();
const { createRoom, getRoom, joinRoom, registerHit, pushEvent, heartbeat, getRoomSnapshot } = require('../db/rooms');
const log = require('../utils/logger');
const audit = require('../utils/audit');

/**
 * POST /api/room/create
 * Body: { device_id, mode, max_players, venue_id }
 */
router.post('/create', (req, res) => {
    const { device_id, mode, max_players, venue_id } = req.body;
    if (!device_id) return res.status(400).json({ error: 'missing_device_id' });

    const room = createRoom({
        hostDeviceId: device_id,
        mode: mode || 'deathmatch',
        maxPlayers: max_players || 6,
        venueId: venue_id || null,
    });

    audit.roomCreated(room.code, device_id, room.mode, room.maxPlayers);
    res.json({ code: room.code, room_id: room.id });
});

/**
 * POST /api/room/join
 * Body: { code, device_id, name, team }
 */
router.post('/join', (req, res) => {
    const { code, device_id, name, team } = req.body;
    if (!code || !device_id) return res.status(400).json({ error: 'missing_params' });

    const result = joinRoom(code, { deviceId: device_id, name, team });
    if (result.error) {
        log.warn('join_failed', { code, reason: result.error });
        return res.status(409).json({ error: result.error });
    }

    audit.playerJoined(code, device_id, name, team, result.room.players.length);
    res.json({ player: result.player, room: getRoomSnapshot(result.room.code) });
});

/**
 * GET /api/room/:code/state?since=<ts>
 * Fast polling endpoint — returns player positions + events since <ts>.
 * Clients poll this at ~150ms intervals.
 */
router.get('/:code/state', (req, res) => {
    const since = parseInt(req.query.since || '0');
    const snap = getRoomSnapshot(req.params.code, since);
    if (!snap) return res.status(404).json({ error: 'room_not_found' });
    res.json({ ...snap, server_ts: Date.now() });
});

/**
 * POST /api/room/:code/event
 * Body: { device_id, type, payload }
 * Types: 'hit', 'respawn', 'chat', 'ready'
 */
router.post('/:code/event', (req, res) => {
    const { device_id, type, payload } = req.body;
    if (!device_id || !type) return res.status(400).json({ error: 'missing_params' });

    // Hits are resolved server-side (authoritative health/score/death/respawn)
    if (type === 'hit') {
        const result = registerHit(req.params.code, {
            shooterId: device_id,
            targetId:  payload?.target,
            damage:    payload?.damage || 25,
        });
        if (!result) return res.status(409).json({ error: 'hit_rejected' });
        audit.hitFired(req.params.code, device_id, payload?.target, payload?.damage);
        return res.json({ ok: true, ...result });
    }

    const ok = pushEvent(req.params.code, { device_id, type, payload });
    if (!ok) return res.status(404).json({ error: 'room_not_found' });

    res.json({ ok: true });
});

/**
 * POST /api/room/:code/heartbeat
 * Body: { device_id, score, health }
 * Clients send every ~2s to stay "online" in the roster.
 */
router.post('/:code/heartbeat', (req, res) => {
    const { device_id, score, health } = req.body;
    const ok = heartbeat(req.params.code, device_id, { score, health });
    if (!ok) return res.status(404).json({ error: 'not_found' });
    res.json({ ok: true });
});

/**
 * POST /api/room/:code/start
 * Host-only. Transitions room from lobby → playing.
 */
router.post('/:code/start', (req, res) => {
    const { device_id } = req.body;
    const room = getRoom(req.params.code);
    if (!room) return res.status(404).json({ error: 'room_not_found' });
    if (room.hostDeviceId !== device_id) return res.status(403).json({ error: 'not_host' });
    if (room.players.length < 2) return res.status(400).json({ error: 'need_2_players' });

    room.state = 'playing';
    room.startedAt = Date.now();
    audit.gameStarted(req.params.code, room.players.length, room.mode);
    res.json({ ok: true, started_at: room.startedAt });
});

module.exports = router;
