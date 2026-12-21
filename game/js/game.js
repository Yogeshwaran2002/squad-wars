/**
 * game.js — Core game loop: render, aim, hit detection, scoring, effects.
 *
 * Renders on top of the camera feed using a 2D canvas.
 * Uses gyroscope yaw/pitch from ar.js to aim.
 *
 * Authority model (Phase 2):
 *   - The SERVER owns health, score, death and respawn.
 *   - Opponents appear at a stable per-player `bearing` from the server, so
 *     turning your phone toward their bearing brings them into your sights.
 *   - When you fire at an opponent in your crosshair, we POST a hit; the server
 *     validates it and the result comes back to every client in the next poll.
 */

const Game = (() => {
    const canvas = document.getElementById('canvas');
    const ctx    = canvas.getContext('2d');

    // Local view of server-authoritative state
    let myHealth  = 100;
    let myScore   = 0;
    let myAlive   = true;
    let lastHealth = 100;
    let opponents = [];   // [{ deviceId, name, team, bearing, health, isAlive, _sx, _sy }]
    let gameState = 'lobby';
    let myTeam    = 'red';
    let currentTarget = null;   // opponent currently under the crosshair

    // Constants
    const HIT_RADIUS     = 0.09;   // fraction of screen width — generous for phone play
    const LASER_DURATION = 120;    // ms
    const FIRE_COOLDOWN  = 220;     // ms between shots
    const DAMAGE         = 25;
    let   lastFireAt     = 0;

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

        // Laser beams
        for (let i = lasers.length - 1; i >= 0; i--) {
            const l = lasers[i];
            const age = now - l.born;
            if (age > LASER_DURATION) { lasers.splice(i, 1); continue; }
            ctx.save();
            ctx.globalAlpha = 1 - age / LASER_DURATION;
            ctx.strokeStyle = l.color;
            ctx.lineWidth   = 4;
            ctx.shadowColor = l.color;
            ctx.shadowBlur  = 14;
            ctx.beginPath();
            ctx.moveTo(l.x1, l.y1);
            ctx.lineTo(l.x2, l.y2);
            ctx.stroke();
            ctx.restore();
        }

        const cx = canvas.width / 2, cy = canvas.height / 2;
        let best = null;

        // Opponent beacons
        const bob = Math.sin(now / 600) * 2;   // gentle idle elevation so they read as "alive"
        opponents.forEach(opp => {
            opp._sx = opp._sy = null;
            if (!opp.isAlive) return;

            const proj = AR.project(opp.bearing || 0, bob);
            if (!proj) return;

            const sx = proj.x * canvas.width;
            const sy = proj.y * canvas.height;
            opp._sx = sx; opp._sy = sy;

            // Track nearest-to-crosshair for aim assist / fire
            const dx = (sx - cx) / canvas.width;
            const dy = (sy - cy) / canvas.height;
            const dist = Math.sqrt(dx*dx + dy*dy);
            if (dist < HIT_RADIUS && (!best || dist < best.dist)) best = { opp, dist };

            const color = opp.team === 'red' ? '#e74c3c' : '#3498db';
            const size  = 38;

            ctx.save();
            ctx.beginPath();
            ctx.arc(sx, sy, size, 0, Math.PI * 2);
            ctx.strokeStyle = color;
            ctx.lineWidth = 3;
            ctx.shadowColor = color;
            ctx.shadowBlur  = 20;
            ctx.stroke();

            ctx.fillStyle = color;
            ctx.font = `bold 18px 'Segoe UI'`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText((opp.name[0] || '?').toUpperCase(), sx, sy);

            // name tag
            ctx.font = `12px 'Segoe UI'`;
            ctx.fillStyle = 'rgba(255,255,255,0.85)';
            ctx.fillText(opp.name, sx, sy + size + 14);

            // Health bar
            const barW = 54, barH = 6;
            ctx.fillStyle = 'rgba(0,0,0,0.5)';
            ctx.fillRect(sx - barW/2, sy - size - 12, barW, barH);
            ctx.fillStyle = opp.health > 50 ? '#2ecc71' : (opp.health > 20 ? '#f39c12' : '#e74c3c');
            ctx.fillRect(sx - barW/2, sy - size - 12, barW * (opp.health / 100), barH);
            ctx.restore();
        });

        currentTarget = best ? best.opp : null;
        document.getElementById('crosshair')?.classList.toggle('enemy', !!currentTarget);
    }
    requestAnimationFrame(loop);

    // ── Fire / hit detection ──────────────────────────────────────────────────

    function fire() {
        if (gameState !== 'playing' || !myAlive) return;
        const now = Date.now();
        if (now - lastFireAt < FIRE_COOLDOWN) return;
        lastFireAt = now;

        FX.gunshot();
        FX.muzzleFlash();
        vibrate(25);

        const cx = canvas.width / 2, cy = canvas.height / 2;
        const target = currentTarget;

        const color = myTeam === 'red' ? '#ff4500' : '#00aaff';
        const tx = target ? target._sx : cx + (Math.random() - 0.5) * 80;
        const ty = target ? target._sy : cy + (Math.random() - 0.5) * 80;
        lasers.push({ x1: cx, y1: cy, x2: tx, y2: ty, color, born: now });

        if (target) {
            // Optimistic local feedback — authoritative result arrives via poll
            FX.hitConfirm();
            FX.hitSpark(tx / canvas.width, ty / canvas.height);
            vibrate(50);
            Network.sendHit(target.deviceId, DAMAGE);
        }
    }

    // ── State from server (authoritative) ───────────────────────────────────────

    function applyServerState(snap) {
        if (snap.state !== gameState) {
            gameState = snap.state;
            UI.onStateChange(gameState, snap);
            if (gameState !== 'playing') FX.lowHealth(false);
        }

        const did = SW_CONFIG.deviceId;

        // Opponents — stable server bearing drives their on-screen position
        opponents = snap.players
            .filter(p => p.deviceId !== did)
            .map(p => ({ ...p, _sx: null, _sy: null }));

        // My own record is the source of truth for health/score/alive
        const me = snap.players.find(p => p.deviceId === did);
        if (me) {
            const wasAlive = myAlive;
            myTeam   = me.team || myTeam;
            myHealth = me.health;
            myScore  = me.score;
            myAlive  = me.isAlive;

            if (myHealth < lastHealth && myAlive) {
                // Took damage this tick
                FX.hurt(); FX.blood(); FX.screenShake();
                vibrate([40, 30, 60]);
            }
            if (wasAlive && !myAlive) {
                FX.death();
                FX.banner('ELIMINATED', 'fx-banner-dead');
            }
            if (!wasAlive && myAlive) {
                FX.respawn();
                FX.banner('RESPAWNED');
            }
            FX.lowHealth(myAlive && myHealth > 0 && myHealth <= 30);
            lastHealth = myHealth;
        }

        // Effect events (each delivered once — network.js advances the cursor)
        for (const ev of snap.events || []) {
            if (ev.type === 'damage' && ev.payload?.shooterId === did && ev.payload?.targetId !== did) {
                // Confirmed hit on an enemy — floating damage number at their beacon
                const opp = opponents.find(o => o.deviceId === ev.payload.targetId);
                if (opp && opp._sx != null) {
                    FX.damageNumber(opp._sx / canvas.width, opp._sy / canvas.height, ev.payload.damage);
                }
            }
            if (ev.type === 'kill') {
                const p = ev.payload || {};
                if (p.shooterId === did)      FX.killFeed(`You eliminated ${p.targetName}`);
                else if (p.targetId === did)  FX.killFeed(`${p.shooterName} eliminated you`);
                else                          FX.killFeed(`${p.shooterName} eliminated ${p.targetName}`);
            }
        }

        updateHUD();
    }

    function updateHUD() {
        const fill = document.getElementById('health-fill');
        if (fill) fill.style.width = Math.max(0, myHealth) + '%';
        const score = document.getElementById('my-score');
        if (score) score.textContent = myScore;
    }

    // ── Public API ────────────────────────────────────────────────────────────

    return {
        fire,
        applyServerState,
        get myScore()  { return myScore; },
        get myHealth() { return myHealth; },
        get yaw()      { return AR.yaw; },
        setTeam(t) { myTeam = t; },
        reset() {
            myHealth = 100; myScore = 0; myAlive = true; lastHealth = 100;
            opponents = []; lasers.length = 0; currentTarget = null;
            gameState = 'lobby';
            FX.lowHealth(false);
            updateHUD();
        },
    };
})();

window.Game = Game;
