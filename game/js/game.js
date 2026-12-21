/**
 * game.js — Core game loop: render, hit detection, scoring.
 *
 * Renders on top of the camera feed using a 2D canvas.
 * Uses gyroscope yaw/pitch from ar.js to aim.
 * Hit detection: when you fire, we raycast against opponent "beacons"
 * projected onto screen. If the crosshair is within HIT_RADIUS, it's a hit.
 */

const Game = (() => {
    const canvas = document.getElementById('canvas');
    const ctx    = canvas.getContext('2d');

    // Game state
    let myHealth  = 100;
    let myScore   = 0;
    let opponents = [];   // [{ deviceId, name, team, health, projX, projY, isAlive, yaw, elev }]
    let gameState = 'lobby';  // lobby | playing | ended
    let myTeam    = 'red';

    // Constants
    const HIT_RADIUS      = 0.08;   // fraction of screen width — generous for phone play
    const LASER_DURATION  = 120;    // ms
    const RESPAWN_DELAY   = 3000;   // ms

    // Active laser beams [{x1,y1,x2,y2,color,born}]
    const lasers = [];

    // ── Canvas resize ─────────────────────────────────────────────────────────

    function resize() {
        canvas.width  = window.innerWidth;
        canvas.height = window.innerHeight;
    }
    window.addEventListener('resize', resize);
    resize();

    // ── Main render loop ──────────────────────────────────────────────────────

    function loop() {
        requestAnimationFrame(loop);
        if (gameState !== 'playing') return;

        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const now = Date.now();

        // Draw laser beams
        lasers.forEach((l, i) => {
            const age = now - l.born;
            if (age > LASER_DURATION) { lasers.splice(i, 1); return; }
            const alpha = 1 - age / LASER_DURATION;
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.strokeStyle = l.color;
            ctx.lineWidth   = 3;
            ctx.shadowColor = l.color;
            ctx.shadowBlur  = 12;
            ctx.beginPath();
            ctx.moveTo(l.x1, l.y1);
            ctx.lineTo(l.x2, l.y2);
            ctx.stroke();
            ctx.restore();
        });

        // Draw opponent beacons
        opponents.forEach(opp => {
            if (!opp.isAlive) return;

            // Project using AR module
            // For now we simulate yaw/elev from server state (later: GPS-based)
            const proj = AR.project(opp.yaw || 0, opp.elev || 0);
            if (!proj) return;

            const sx = proj.x * canvas.width;
            const sy = proj.y * canvas.height;

            opp._sx = sx; opp._sy = sy;  // cache for hit detection

            const color = opp.team === 'red' ? '#e74c3c' : '#3498db';
            const size  = 36;

            // Glow ring
            ctx.save();
            ctx.beginPath();
            ctx.arc(sx, sy, size, 0, Math.PI * 2);
            ctx.strokeStyle = color;
            ctx.lineWidth = 3;
            ctx.shadowColor = color;
            ctx.shadowBlur  = 20;
            ctx.stroke();

            // Player initial
            ctx.fillStyle = color;
            ctx.font = `bold 16px 'Segoe UI'`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(opp.name[0].toUpperCase(), sx, sy);

            // Health bar above beacon
            const barW = 50, barH = 5;
            ctx.fillStyle = 'rgba(0,0,0,0.5)';
            ctx.fillRect(sx - barW/2, sy - size - 10, barW, barH);
            ctx.fillStyle = opp.health > 50 ? '#2ecc71' : '#e74c3c';
            ctx.fillRect(sx - barW/2, sy - size - 10, barW * (opp.health / 100), barH);

            ctx.restore();
        });
    }

    requestAnimationFrame(loop);

    // ── Fire / hit detection ──────────────────────────────────────────────────

    function fire() {
        if (gameState !== 'playing' || myHealth <= 0) return;

        vibrate(30);

        const cx = canvas.width  / 2;
        const cy = canvas.height / 2;

        let hit = null;
        for (const opp of opponents) {
            if (!opp.isAlive || opp._sx == null) continue;
            const dx = (opp._sx - cx) / canvas.width;
            const dy = (opp._sy - cy) / canvas.height;
            if (Math.sqrt(dx*dx + dy*dy) < HIT_RADIUS) {
                if (!hit || Math.sqrt(dx*dx + dy*dy) < hit.dist) {
                    hit = { opp, dist: Math.sqrt(dx*dx + dy*dy) };
                }
            }
        }

        // Draw laser from center to target (or into void)
        const color = myTeam === 'red' ? '#ff4500' : '#00aaff';
        const targetX = hit ? hit.opp._sx : cx + (Math.random() - 0.5) * 100;
        const targetY = hit ? hit.opp._sy : cy + (Math.random() - 0.5) * 100;
        lasers.push({ x1: cx, y1: cy, x2: targetX, y2: targetY, color, born: Date.now() });

        if (hit) {
            const damage = 25;
            Network.sendHit(hit.opp.deviceId, damage);
            showHitMarker(hit.opp._sx, hit.opp._sy);
            myScore += 10;
            updateHUD();
        }
    }

    function showHitMarker(x, y) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, 20, 0, Math.PI * 2);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();
        vibrate(60);
    }

    // ── State from server ─────────────────────────────────────────────────────

    function applyServerState(snap) {
        if (snap.state !== gameState) {
            gameState = snap.state;
            UI.onStateChange(gameState, snap);
        }

        // Update opponent list (exclude self)
        const did = SW_CONFIG.deviceId;
        opponents = snap.players
            .filter(p => p.deviceId !== did)
            .map(p => ({
                ...p,
                _sx: null, _sy: null,
                yaw:  (opponents.find(o => o.deviceId === p.deviceId) || {}).yaw  || Math.random() * 360,
                elev: (opponents.find(o => o.deviceId === p.deviceId) || {}).elev || 0,
            }));

        // Process events
        for (const ev of snap.events || []) {
            if (ev.type === 'hit' && ev.payload?.target === did) {
                applyHit(ev.payload.damage || 25);
            }
        }

        updateHUD();
    }

    function applyHit(damage) {
        myHealth = Math.max(0, myHealth - damage);
        UI.showHitFlash();
        vibrate([50, 30, 80]);
        updateHUD();
        if (myHealth <= 0) {
            setTimeout(respawn, RESPAWN_DELAY);
        }
    }

    function respawn() {
        myHealth = 100;
        updateHUD();
    }

    function updateHUD() {
        document.getElementById('health-fill').style.width = myHealth + '%';
        document.getElementById('my-score').textContent = myScore;
    }

    // ── Public API ────────────────────────────────────────────────────────────

    return {
        fire,
        applyServerState,
        get myScore()  { return myScore; },
        get myHealth() { return myHealth; },
        setTeam(t) { myTeam = t; },
        reset() {
            myHealth = 100; myScore = 0;
            opponents = []; lasers.length = 0;
            gameState = 'lobby';
            updateHUD();
        },
    };
})();

// Make Game accessible for heartbeat in network.js
window.Game = Game;
