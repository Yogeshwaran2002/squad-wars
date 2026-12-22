/**
 * game.js — Core game loop: render, aim, hit detection, scoring, effects.
 *
 * Points model (Phase 2):
 *   - Every player starts with 1000 pts.
 *   - Each hit costs 25 pts. At 0 → permanently eliminated, no respawn.
 *   - Last player standing wins. Server is authoritative for all pts/score/state.
 *   - Opponents appear at a stable server-assigned bearing (60° ring).
 */

const Game = (() => {
    const canvas = document.getElementById('canvas');
    const ctx    = canvas.getContext('2d');

    // Server-authoritative local mirror
    let myPts      = 1000;
    let myScore    = 0;
    let myAlive    = true;
    let lastPts    = 1000;
    let opponents  = [];
    let gameState  = 'lobby';
    let myTeam     = 'red';
    let currentTarget = null;

    // Constants
    const HIT_RADIUS     = 0.09;
    const LASER_DURATION = 120;
    const FIRE_COOLDOWN  = 220;
    const DAMAGE         = 25;
    let lastFireAt       = 0;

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
        const bob = Math.sin(now / 600) * 2;
        opponents.forEach(opp => {
            opp._sx = opp._sy = null;
            if (!opp.isAlive) return;

            const proj = AR.project(opp.bearing || 0, bob);
            if (!proj) return;

            const sx = proj.x * canvas.width;
            const sy = proj.y * canvas.height;
            opp._sx = sx; opp._sy = sy;

            const dx = (sx - cx) / canvas.width;
            const dy = (sy - cy) / canvas.height;
            const dist = Math.sqrt(dx*dx + dy*dy);
            if (dist < HIT_RADIUS && (!best || dist < best.dist)) best = { opp, dist };

            const color = opp.team === 'red' ? '#e74c3c' : '#3498db';
            const size  = 38;

            ctx.save();
            // Glow ring — pulse faster when low pts
            ctx.beginPath();
            ctx.arc(sx, sy, size, 0, Math.PI * 2);
            ctx.strokeStyle = color;
            ctx.lineWidth = 3;
            ctx.shadowColor = color;
            ctx.shadowBlur  = 20;
            ctx.stroke();

            // Player initial
            ctx.fillStyle = color;
            ctx.font = `bold 18px 'Segoe UI'`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText((opp.name[0] || '?').toUpperCase(), sx, sy);

            // Name tag
            ctx.font = `12px 'Segoe UI'`;
            ctx.fillStyle = 'rgba(255,255,255,0.85)';
            ctx.fillText(opp.name, sx, sy + size + 14);

            // Pts bar above beacon (shows 0–1000 scale)
            const barW = 54, barH = 6;
            const ptsFrac = opp.pts / 1000;
            ctx.fillStyle = 'rgba(0,0,0,0.5)';
            ctx.fillRect(sx - barW/2, sy - size - 12, barW, barH);
            ctx.fillStyle = ptsFrac > 0.5 ? '#2ecc71' : (ptsFrac > 0.2 ? '#f39c12' : '#e74c3c');
            ctx.fillRect(sx - barW/2, sy - size - 12, barW * ptsFrac, barH);

            // Pts number
            ctx.font = `10px 'Segoe UI'`;
            ctx.fillStyle = 'rgba(255,255,255,0.7)';
            ctx.fillText(opp.pts + ' pts', sx, sy - size - 18);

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
            FX.hitConfirm();
            FX.hitSpark(tx / canvas.width, ty / canvas.height);
            vibrate(50);
            Network.sendHit(target.deviceId, DAMAGE);
        }
    }

    // ── State from server ─────────────────────────────────────────────────────

    function applyServerState(snap) {
        if (snap.state !== gameState) {
            gameState = snap.state;
            UI.onStateChange(gameState, snap);
            if (gameState !== 'playing') FX.lowHealth(false);
        }

        const did = SW_CONFIG.deviceId;

        // Opponents — use server pts + bearing
        opponents = snap.players
            .filter(p => p.deviceId !== did)
            .map(p => ({ ...p, _sx: null, _sy: null }));

        // My authoritative record
        const me = snap.players.find(p => p.deviceId === did);
        if (me) {
            const wasAlive = myAlive;
            myTeam   = me.team || myTeam;
            myPts    = me.pts;
            myScore  = me.score;
            myAlive  = me.isAlive;

            if (myPts < lastPts && myAlive) {
                FX.hurt(); FX.blood(); FX.screenShake();
                vibrate([40, 30, 60]);
            }
            if (wasAlive && !myAlive) {
                FX.death();
                FX.banner('ELIMINATED 💀', 'fx-banner-dead');
            }
            FX.lowHealth(myAlive && myPts > 0 && myPts <= 250);
            lastPts = myPts;
        }

        // Events
        for (const ev of snap.events || []) {
            if (ev.type === 'game_over' && ev.payload?.winnerId === did) {
                if (window.FX) FX.victory();
            }
            if (ev.type === 'damage' && ev.payload?.shooterId === did) {
                const opp = opponents.find(o => o.deviceId === ev.payload.targetId);
                if (opp && opp._sx != null) {
                    FX.damageNumber(opp._sx / canvas.width, opp._sy / canvas.height,
                        ev.payload.damage, false, opp.pts);
                }
            }
            if (ev.type === 'kill') {
                const p = ev.payload || {};
                if (p.shooterId === did)      FX.killFeed(`⚡ You eliminated ${p.targetName}`);
                else if (p.targetId === did)  FX.killFeed(`💀 ${p.shooterName} eliminated you`);
                else                          FX.killFeed(`${p.shooterName} ⚡ ${p.targetName}`);
            }
        }

        updateHUD();
    }

    function updateHUD() {
        const fill = document.getElementById('pts-fill');
        if (fill) fill.style.width = Math.max(0, (myPts / 1000) * 100) + '%';
        const ptsNum = document.getElementById('pts-num');
        if (ptsNum) ptsNum.textContent = myPts;
        const score = document.getElementById('my-score');
        if (score) score.textContent = myScore;
    }

    // ── Public API ────────────────────────────────────────────────────────────

    return {
        fire,
        applyServerState,
        get myScore()  { return myScore; },
        get myPts()    { return myPts; },
        get yaw()      { return AR.yaw; },
        setTeam(t) { myTeam = t; },
        reset() {
            myPts = 1000; myScore = 0; myAlive = true; lastPts = 1000;
            opponents = []; lasers.length = 0; currentTarget = null;
            gameState = 'lobby';
            FX.lowHealth(false);
            updateHUD();
        },
    };
})();

window.Game = Game;
