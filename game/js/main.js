/**
 * main.js — Entry point. Wires AR + Network + Game + UI together.
 */

(async function main() {
    const cfg = window.SW_CONFIG;

    // ── 1. Fetch remote config ────────────────────────────────────────────────
    try {
        const res = await fetch(`${cfg.backendUrl}/api/game/config`);
        const rc  = await res.json();
        Object.assign(cfg, {
            festivalMode:           rc.festival_mode,
            maxRoomPlayers:         rc.max_room_players || 8,
            pollIntervalMs:         rc.poll_interval_ms || 150,
            liteModeThresholdRamMb: rc.lite_mode_threshold_ram_mb || 2048,
            upiEnabled:             rc.upi_enabled || false,
        });
    } catch (e) {
        console.warn('Remote config unavailable, using defaults');
    }

    // ── 2. Apply festival mode ────────────────────────────────────────────────
    if (cfg.festivalMode) {
        document.body.dataset.festival = cfg.festivalMode;
    }

    // ── 3. Init AR (camera + gyro) ────────────────────────────────────────────
    const videoEl = document.getElementById('camera');
    AR.init(videoEl, () => {
        console.log('AR ready');
    });

    // Unlock WebAudio on the first user gesture (browsers require this)
    const unlockAudio = () => { FX.unlock(); window.removeEventListener('touchstart', unlockAudio); window.removeEventListener('click', unlockAudio); };
    window.addEventListener('touchstart', unlockAudio, { once: false });
    window.addEventListener('click', unlockAudio, { once: false });

    // ── 4. Listen for network state updates ───────────────────────────────────
    Network.on('state', snap => {
        Game.applyServerState(snap);
        // Update waiting-room player list while in lobby
        if (snap.state === 'lobby') {
            UI.renderPlayerList(snap.players || []);
            // Show "Start" button only for the host
            const isHost = snap.players?.[0]?.deviceId === cfg.deviceId;
            const startBtn = document.getElementById('btn-start');
            if (startBtn) startBtn.style.display = isHost && snap.players?.length >= 2 ? 'block' : 'none';
        }
    });

    // ── 5. UI event bindings ──────────────────────────────────────────────────

    // Lobby: Create Room
    document.getElementById('btn-create').addEventListener('click', async () => {
        const name = document.getElementById('player-name').value.trim() || 'Player';
        try {
            const code = await Network.createRoom('deathmatch', cfg.maxRoomPlayers);
            await Network.joinRoom(code, name, 'red');
            document.getElementById('room-code-display').textContent = code;
            UI.show('screen-waiting');
            Network.startPolling();
        } catch (e) {
            UI.setError(e.error || 'Could not create room');
        }
    });

    // Lobby: Join Room
    document.getElementById('btn-join').addEventListener('click', async () => {
        const code = document.getElementById('join-code').value.trim().toUpperCase();
        const name = document.getElementById('player-name').value.trim() || 'Player';
        if (!code || code.length !== 6) { UI.setError('Enter a 6-character room code'); return; }
        try {
            await Network.joinRoom(code, name, 'blue');
            document.getElementById('room-code-display').textContent = code;
            UI.show('screen-waiting');
            Network.startPolling();
        } catch (e) {
            UI.setError(e.error === 'room_not_found' ? 'Room not found' :
                        e.error === 'room_full'      ? 'Room is full' :
                        e.error || 'Could not join room');
        }
    });

    // Waiting room: Start Game (host only)
    document.getElementById('btn-start').addEventListener('click', async () => {
        try {
            await Network.startGame();
        } catch (e) {
            UI.setError(e.error || 'Could not start game');
        }
    });

    // Waiting room: Leave
    document.getElementById('btn-leave').addEventListener('click', () => {
        Network.stopPolling();
        Game.reset();
        UI.show('screen-lobby');
    });

    // Game over: Rematch
    document.getElementById('btn-rematch').addEventListener('click', async () => {
        Game.reset();
        const code = Network.roomCode;
        if (code) {
            UI.show('screen-waiting');
        } else {
            UI.show('screen-lobby');
        }
    });

    // Game over: Main Menu
    document.getElementById('btn-mainmenu').addEventListener('click', () => {
        Network.stopPolling();
        Game.reset();
        UI.show('screen-lobby');
    });

    // Android back button (called from GameActivity.onBackPressed)
    window.onAndroidBack = () => {
        // If playing, do nothing (don't exit the game accidentally)
        // If in lobby/gameover, nothing to do
    };

    // Fire button (touchstart for minimum latency)
    document.getElementById('fire-btn').addEventListener('touchstart', e => {
        e.preventDefault();
        Game.fire();
    });

    // Also allow tap on canvas as fire (whole-screen fire zone)
    document.getElementById('canvas').addEventListener('touchstart', e => {
        e.preventDefault();
        Game.fire();
    });

    // ── 6. Show lobby ─────────────────────────────────────────────────────────
    UI.show('screen-lobby');

    console.log(`Squad Wars ${cfg.appVersion} — device ${cfg.deviceId.slice(0, 8)}`);
})();
