/**
 * ui.js — Screen transitions + player-list rendering.
 */

const UI = (() => {
    function show(screenId) {
        document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
        const el = document.getElementById(screenId);
        if (el) el.classList.add('active');
    }

    function hideAll() {
        document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    }

    function showHUD(visible) {
        document.getElementById('hud').style.display    = visible ? 'block' : 'none';
        document.getElementById('fire-btn').style.display = visible ? 'block' : 'none';
    }

    function showHitFlash() {
        const flash = document.createElement('div');
        flash.className = 'hit-flash';
        document.body.appendChild(flash);
        setTimeout(() => flash.remove(), 400);
    }

    function renderPlayerList(players) {
        const list = document.getElementById('player-list');
        list.innerHTML = players.map(p => `
            <div class="player-row">
              <div class="player-team-dot team-${p.team}"></div>
              <span class="player-row-name">${escHtml(p.name)}</span>
              <span class="player-ready-badge">${p.online ? '●' : '○'}</span>
            </div>
        `).join('');
    }

    function renderFinalScores(players) {
        const sorted = [...players].sort((a, b) => b.score - a.score);
        document.getElementById('final-scores').innerHTML = sorted.map((p, i) => `
            <div class="player-row">
              <span style="width:24px;text-align:center;opacity:.6">${i + 1}</span>
              <div class="player-team-dot team-${p.team}"></div>
              <span class="player-row-name">${escHtml(p.name)}</span>
              <span style="font-weight:700;color:#ffcc00">${p.score}</span>
            </div>
        `).join('');
    }

    function onStateChange(newState, snap) {
        if (newState === 'lobby') {
            show('screen-waiting');
            renderPlayerList(snap.players || []);
        } else if (newState === 'countdown') {
            show('screen-countdown');
            startCountdown(3);
        } else if (newState === 'playing') {
            hideAll();
            showHUD(true);
        } else if (newState === 'ended') {
            showHUD(false);
            renderFinalScores(snap.players || []);
            const me = snap.players?.find(p => p.deviceId === SW_CONFIG.deviceId);
            const topScore = Math.max(...(snap.players || []).map(p => p.score));
            document.getElementById('result-title').textContent =
                me?.score === topScore ? '🏆 You Won!' : 'Game Over!';
            show('screen-gameover');
        }
    }

    function startCountdown(from) {
        const el = document.getElementById('countdown-num');
        let n = from;
        el.textContent = n;
        if (window.FX) FX.beep();
        const t = setInterval(() => {
            n--;
            if (n <= 0) {
                clearInterval(t);
                el.textContent = 'GO!';
                if (window.FX) { FX.beep(); FX.beep(); }
            } else {
                el.textContent = n;
                if (window.FX) FX.beep();
            }
        }, 1000);
    }

    function setError(msg) {
        document.getElementById('lobby-error').textContent = msg || '';
    }

    function escHtml(s) {
        return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    }

    return { show, hideAll, showHUD, showHitFlash, renderPlayerList, onStateChange, setError };
})();
