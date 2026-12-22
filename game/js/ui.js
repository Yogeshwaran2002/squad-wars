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

    function renderFinalScores(players, winnerId, myId) {
        const sorted = Array.isArray(players)
            ? players
            : [...players].sort((a, b) => b.score - a.score);
        document.getElementById('final-scores').innerHTML = sorted.map((p, i) => {
            const isWinner = p.deviceId === winnerId || (winnerId === undefined && i === 0);
            const isMe = p.deviceId === myId;
            return `
            <div class="player-row ${isWinner ? 'row-winner' : ''} ${isMe ? 'row-me' : ''}">
              <span class="rank-num">${i + 1}</span>
              <div class="player-team-dot team-${p.team || 'red'}"></div>
              <span class="player-row-name">${escHtml(p.name || p)}${isMe ? ' (you)' : ''}</span>
              <span class="stat-kills">${p.kills ?? 0}K</span>
              <span class="stat-score">${p.score ?? p}</span>
            </div>`;
        }).join('');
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
            const did = SW_CONFIG.deviceId;
            const isWinner = snap.winner === did;

            // Find the game_over event for the ranking
            const goEv = (snap.events || []).find(e => e.type === 'game_over');
            const ranking = goEv?.payload?.ranking || snap.players.slice().sort((a,b) => b.score - a.score);
            const winnerName = goEv?.payload?.winnerName
                || snap.players.find(p => p.deviceId === snap.winner)?.name
                || 'Unknown';

            renderFinalScores(ranking, snap.winner, did);

            if (isWinner) {
                document.getElementById('result-title').textContent = '🏆 VICTORY!';
                document.getElementById('result-subtitle').textContent = 'Last one standing!';
                document.getElementById('screen-gameover').dataset.outcome = 'win';
                if (window.FX) { FX.banner('VICTORY! 🏆', 'fx-banner-win'); }
            } else {
                document.getElementById('result-title').textContent = '💀 DEFEATED';
                document.getElementById('result-subtitle').textContent = `${winnerName} won!`;
                document.getElementById('screen-gameover').dataset.outcome = 'lose';
            }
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
