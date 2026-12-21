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

    const player = {
        deviceId,
        name: name?.slice(0, 24) || 'Player',
        team: team || (room.players.length % 2 === 0 ? 'red' : 'blue'),
        score: 0,
        health: 100,
        lastSeen: Date.now(),
        isAlive: true,
    };
    room.players.push(player);
    return { room, player };
}

function pushEvent(code, event) {
    const room = getRoom(code);
    if (!room) return false;
    room.gameEvents.push({ ...event, ts: Date.now() });
    if (room.gameEvents.length > 200) room.gameEvents.shift();
    return true;
}

function heartbeat(code, deviceId, state) {
    const room = getRoom(code);
    if (!room) return false;
    const player = room.players.find(p => p.deviceId === deviceId);
    if (!player) return false;
    player.lastSeen = Date.now();
    if (state) Object.assign(player, state);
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
            score: p.score,
            health: p.health,
            isAlive: p.isAlive,
            online: Date.now() - p.lastSeen < 5000,
        })),
        events: room.gameEvents.filter(e => e.ts > sinceTs),
    };
}

module.exports = { createRoom, getRoom, joinRoom, pushEvent, heartbeat, getRoomSnapshot };
