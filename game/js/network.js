/**
 * network.js — REST polling multiplayer client.
 *
 * Matches the inpik.in pattern we confirmed in the teardown:
 * No WebSocket — just HTTP POST for events, GET for state poll.
 *
 * API surface:
 *   POST /api/room/create       → { code, room_id }
 *   POST /api/room/join         → { player, room }
 *   GET  /api/room/:code/state  → snapshot
 *   POST /api/room/:code/event  → { ok }
 *   POST /api/room/:code/heartbeat → { ok }
 *   POST /api/room/:code/start  → { ok }
 */

const Network = (() => {
    const BASE = window.SW_CONFIG.backendUrl;
    const DID  = window.SW_CONFIG.deviceId;

    let roomCode = null;
    let pollTimer = null;
    let lastEventTs = 0;
    let listeners = {};

    // ── HTTP helpers ──────────────────────────────────────────────────────────

    async function post(path, body) {
        const res = await fetch(`${BASE}${path}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ device_id: DID, ...body }),
        });
        if (!res.ok) throw await res.json();
        return res.json();
    }

    async function get(path) {
        const res = await fetch(`${BASE}${path}`);
        if (!res.ok) throw await res.json();
        return res.json();
    }

    // ── Room lifecycle ────────────────────────────────────────────────────────

    async function createRoom(mode = 'deathmatch', maxPlayers = 6) {
        const { code } = await post('/api/room/create', { mode, max_players: maxPlayers });
        roomCode = code;
        return code;
    }

    async function joinRoom(code, name, team) {
        const result = await post('/api/room/join', { code, name, team });
        roomCode = code.toUpperCase();
        return result;
    }

    async function startGame() {
        return post(`/api/room/${roomCode}/start`, {});
    }

    // ── Event sending ─────────────────────────────────────────────────────────

    async function sendHit(targetDeviceId, damage) {
        return post(`/api/room/${roomCode}/event`, {
            type: 'hit',
            payload: { target: targetDeviceId, damage },
        });
    }

    async function sendHeartbeat(score, health) {
        if (!roomCode) return;
        return post(`/api/room/${roomCode}/heartbeat`, { score, health }).catch(() => {});
    }

    // ── State polling ─────────────────────────────────────────────────────────

    function startPolling() {
        if (pollTimer) return;
        poll();
        pollTimer = setInterval(poll, SW_CONFIG.pollIntervalMs || 150);

        // Heartbeat every 2s
        setInterval(() => {
            const game = window.Game;
            if (game) sendHeartbeat(game.myScore, game.myHealth);
        }, 2000);
    }

    function stopPolling() {
        clearInterval(pollTimer);
        pollTimer = null;
    }

    async function poll() {
        if (!roomCode) return;
        try {
            const snap = await get(`/api/room/${roomCode}/state?since=${lastEventTs}`);
            if (snap.events?.length) {
                lastEventTs = Math.max(...snap.events.map(e => e.ts));
            }
            emit('state', snap);
        } catch (e) {
            emit('error', e);
        }
    }

    // ── Event emitter ─────────────────────────────────────────────────────────

    function on(event, cb)   { listeners[event] = listeners[event] || []; listeners[event].push(cb); }
    function emit(event, data) { (listeners[event] || []).forEach(cb => cb(data)); }

    // ── Public ────────────────────────────────────────────────────────────────

    return {
        createRoom, joinRoom, startGame,
        sendHit, sendHeartbeat,
        startPolling, stopPolling,
        on,
        get roomCode() { return roomCode; },
    };
})();
