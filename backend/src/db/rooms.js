/**
 * In-memory room store. For production: replace with Firebase Realtime DB
 * or Redis so multiple server instances share state.
 */

const { v4: uuidv4 } = require('uuid');

// Map<roomCode, Room>
const rooms = new Map();

const ROOM_TTL_MS    = 2 * 60 * 60 * 1000; // 2 hours
const MAX_PLAYERS    = 8;
const SEAT_SPACING_DEG = 60;    // players sit on a 60° ring — stable + findable
const MAX_PTS        = 1000;    // each player starts with 1000 pts
const DAMAGE_PTS     = 25;      // pts deducted per hit (40 hits to eliminate)
const HIT_SCORE      = 10;      // shooter earns 10 score per hit
const KILL_BONUS     = 50;      // extra score for the elimination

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
        winner: null,      // set when game ends
        createdAt: Date.now(),
        startedAt: null,
        gameEvents: [],    // last 200 events (ring buffer)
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
        bearing: (seat * SEAT_SPACING_DEG) % 360,
        score: 0,
        pts: MAX_PTS,     // 1000 pts — reduced on each hit, 0 = eliminated
        kills: 0,
        deaths: 0,
        lastSeen: Date.now(),
        isAlive: true,
    };
    room.players.push(player);
    return { room, player };
}

/**
 * Server-authoritative hit resolution.
 * Pts are reduced here; death = no respawn; last player standing = game over.
 */
function registerHit(code, { shooterId, targetId, damage = DAMAGE_PTS }) {
    const room = getRoom(code);
    if (!room || room.state !== 'playing') return null;

    const shooter = room.players.find(p => p.deviceId === shooterId);
    const target  = room.players.find(p => p.deviceId === targetId);
    if (!shooter || !target || !target.isAlive) return null;

    const actual = Math.min(damage, target.pts);  // can't go below 0
    target.pts   = Math.max(0, target.pts - actual);
    shooter.score += HIT_SCORE;

    const result = { shooterId, targetId, damage: actual, targetPts: target.pts, killed: false };

    // Broadcast damage — victim shows pts-reduced FX, shooter sees hit marker
    pushEventRaw(room, { type: 'damage', device_id: shooterId, payload: { ...result } });

    if (target.pts <= 0) {
        target.isAlive = false;
        target.deaths  += 1;
        shooter.score  += KILL_BONUS;
        shooter.kills  += 1;
        result.killed   = true;

        pushEventRaw(room, {
            type: 'kill',
            device_id: shooterId,
            payload: { shooterId, shooterName: shooter.name, targetId, targetName: target.name },
        });

        // No respawn — check if only one player remains alive (last standing wins)
        const alive = room.players.filter(p => p.isAlive);
        if (alive.length <= 1) {
            room.state  = 'ended';
            room.winner = alive[0]?.deviceId || shooterId;
            pushEventRaw(room, {
                type: 'game_over',
                device_id: room.winner,
                payload: {
                    winnerId:   room.winner,
                    winnerName: alive[0]?.name || shooter.name,
                    // Final pts ranking
                    ranking: [...room.players]
                        .sort((a, b) => b.score - a.score)
                        .map(p => ({ name: p.name, score: p.score, kills: p.kills, pts: p.pts })),
                },
            });
        }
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
    // Server owns pts/score/isAlive — only accept live aim yaw from client
    if (state && typeof state.yaw === 'number') player.yaw = state.yaw;
    return true;
}

function getRoomSnapshot(code, sinceTs = 0) {
    const room = getRoom(code);
    if (!room) return null;
    return {
        code:   room.code,
        state:  room.state,
        winner: room.winner || null,
        players: room.players.map(p => ({
            deviceId: p.deviceId,
            name:     p.name,
            team:     p.team,
            seat:     p.seat,
            bearing:  p.bearing,
            score:    p.score,
            pts:      p.pts,
            kills:    p.kills,
            deaths:   p.deaths,
            isAlive:  p.isAlive,
            online:   Date.now() - p.lastSeen < 5000,
        })),
        events: room.gameEvents.filter(e => e.ts > sinceTs),
    };
}

module.exports = { createRoom, getRoom, joinRoom, registerHit, pushEvent, heartbeat, getRoomSnapshot };
