/**
 * In-memory room store. For production: replace with Firebase Realtime DB
 * or Redis so multiple server instances share state.
 */

const { v4: uuidv4 } = require('uuid');

// Map<roomCode, Room>
const rooms = new Map();

const ROOM_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_PLAYERS = 8;
const POLL_INTERVAL_MS = 100;
const RESPAWN_MS = 3000;
const SEAT_SPACING_DEG = 60;   // players sit on a ring, 60° apart — stable + findable
const HIT_POINTS = 10;
const KILL_BONUS = 40;

function generateCode() {
    return Math.random().toString(36).substring(2, 8).toUpperCase();
}

function createRoom({ hostDeviceId, mode = 'deathmatch', maxPlayers = MAX_PLAYERS, venueId = null }) {
    let code;
    do { code = generateCode(); } while (rooms.has(code));

    const room = {
        code,
        id: uuidv4(),
        mode,
        maxPlayers: Math.min(maxPlayers, MAX_PLAYERS),
        venueId,
        hostDeviceId,
        players: [],
        state: 'lobby',    // lobby | countdown | playing | ended
        createdAt: Date.now(),
        startedAt: null,
        gameEvents: [],    // last 200 hit events (ring buffer)
    };
    rooms.set(code, room);

    // Auto-cleanup
    setTimeout(() => rooms.delete(code), ROOM_TTL_MS);

    return room;
}

function getRoom(code) {
    return rooms.get(code.toUpperCase()) || null;
}

function joinRoom(code, { deviceId, name, team }) {
    const room = getRoom(code);
    if (!room) return { error: 'room_not_found' };
    if (room.state !== 'lobby') return { error: 'game_already_started' };
    if (room.players.length >= room.maxPlayers) return { error: 'room_full' };
    if (room.players.find(p => p.deviceId === deviceId)) return { error: 'already_joined' };

    const seat = room.players.length;
    const player = {
        deviceId,
        name: name?.slice(0, 24) || 'Player',
        team: team || (room.players.length % 2 === 0 ? 'red' : 'blue'),
        seat,
        bearing: (seat * SEAT_SPACING_DEG) % 360,   // where this player appears on others' screens
        score: 0,
        health: 100,
        kills: 0,
        deaths: 0,
        lastSeen: Date.now(),
        isAlive: true,
    };
    room.players.push(player);
    return { room, player };
}

/**
 * Server-authoritative hit resolution. Called when a client reports a hit.
 * The server — not the shooter's client — owns health, score, death and respawn,
 * so every client converges on the same truth within one poll (~150ms).
 */
function registerHit(code, { shooterId, targetId, damage = 25 }) {
    const room = getRoom(code);
    if (!room || room.state !== 'playing') return null;

    const shooter = room.players.find(p => p.deviceId === shooterId);
    const target  = room.players.find(p => p.deviceId === targetId);
    if (!shooter || !target || !target.isAlive) return null;

    target.health = Math.max(0, target.health - damage);
    shooter.score += HIT_POINTS;

    const result = { shooterId, targetId, damage, targetHealth: target.health, killed: false };

    // Broadcast the damage so victim shows blood/flash and shooter sees a hit marker
    pushEventRaw(room, { type: 'damage', device_id: shooterId, payload: { ...result } });

    if (target.health <= 0) {
        target.isAlive = false;
        target.deaths  += 1;
        shooter.score  += KILL_BONUS;
        shooter.kills  += 1;
        result.killed = true;

        pushEventRaw(room, {
            type: 'kill',
            device_id: shooterId,
            payload: { shooterId, shooterName: shooter.name, targetId, targetName: target.name },
        });

        // Server-owned respawn — restore the player after the delay
        setTimeout(() => {
            if (!rooms.has(room.code)) return;
            const p = room.players.find(x => x.deviceId === targetId);
            if (p) { p.health = 100; p.isAlive = true; }
            pushEventRaw(room, { type: 'respawn', device_id: targetId, payload: { targetId } });
        }, RESPAWN_MS);
    }

    return result;
}

function pushEventRaw(room, event) {
    room.gameEvents.push({ ...event, ts: Date.now() });
    if (room.gameEvents.length > 200) room.gameEvents.shift();
}

function pushEvent(code, event) {
    const room = getRoom(code);
    if (!room) return false;
    pushEventRaw(room, event);
    return true;
}

function heartbeat(code, deviceId, state) {
    const room = getRoom(code);
    if (!room) return false;
    const player = room.players.find(p => p.deviceId === deviceId);
    if (!player) return false;
    player.lastSeen = Date.now();
    // Server owns health/score/isAlive — the client may only report its live aim yaw.
    if (state && typeof state.yaw === 'number') player.yaw = state.yaw;
    return true;
}

function getRoomSnapshot(code, sinceTs = 0) {
    const room = getRoom(code);
    if (!room) return null;
    return {
        code: room.code,
        state: room.state,
        players: room.players.map(p => ({
            deviceId: p.deviceId,
            name: p.name,
            team: p.team,
            seat: p.seat,
            bearing: p.bearing,
            score: p.score,
            health: p.health,
            kills: p.kills,
            deaths: p.deaths,
            isAlive: p.isAlive,
            online: Date.now() - p.lastSeen < 5000,
        })),
        events: room.gameEvents.filter(e => e.ts > sinceTs),
    };
}

module.exports = { createRoom, getRoom, joinRoom, registerHit, pushEvent, heartbeat, getRoomSnapshot };
