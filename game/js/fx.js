/**
 * fx.js — Phase 2 juice: sound + visual effects.
 *
 * All audio is synthesized with the WebAudio API so there are ZERO binary
 * assets to host — the game stays a pure static bundle and works on any
 * connection. WebAudio must be unlocked by a user gesture (FX.unlock()),
 * which main.js calls on the first tap.
 *
 * Visual effects are lightweight DOM overlays appended to #fx-layer.
 */

const FX = (() => {
    let ac = null;           // AudioContext
    let masterGain = null;
    let unlocked = false;

    function unlock() {
        if (unlocked) return;
        try {
            ac = new (window.AudioContext || window.webkitAudioContext)();
            masterGain = ac.createGain();
            masterGain.gain.value = 0.5;
            masterGain.connect(ac.destination);
            if (ac.state === 'suspended') ac.resume();
            unlocked = true;
        } catch (e) {
            console.warn('WebAudio unavailable', e);
        }
    }

    // ── Sound primitives ──────────────────────────────────────────────────────

    function tone(freq, dur, type = 'square', gain = 0.3, slideTo = null) {
        if (!ac) return;
        const t = ac.currentTime;
        const osc = ac.createOscillator();
        const g   = ac.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, t);
        if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
        g.gain.setValueAtTime(gain, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(g); g.connect(masterGain);
        osc.start(t); osc.stop(t + dur);
    }

    function noise(dur, gain = 0.3, filterFreq = 1200) {
        if (!ac) return;
        const t = ac.currentTime;
        const n = Math.floor(ac.sampleRate * dur);
        const buf = ac.createBuffer(1, n, ac.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1;
        const src = ac.createBufferSource();
        src.buffer = buf;
        const g = ac.createGain();
        g.gain.setValueAtTime(gain, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        const flt = ac.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.value = filterFreq;
        src.connect(flt); flt.connect(g); g.connect(masterGain);
        src.start(t); src.stop(t + dur);
    }

    // ── Sound events ────────────────────────────────────────────────────────────

    function gunshot() {
        // Sci-fi "pew": fast downward chirp + a crack of noise
        tone(1400, 0.12, 'square', 0.25, 300);
        noise(0.06, 0.25, 2200);
    }

    function hitConfirm() {
        tone(1800, 0.08, 'sine', 0.35, 2400);   // bright ping — you landed a shot
    }

    function hurt() {
        tone(180, 0.18, 'sawtooth', 0.4, 90);   // low thud — you got hit
        noise(0.12, 0.3, 700);
    }

    function death() {
        tone(400, 0.6, 'sawtooth', 0.4, 60);    // long descending — you died
    }

    function victory() {
        // Triumphant ascending arpeggio
        const t = ac?.currentTime || 0;
        [[440,0],[550,0.15],[660,0.3],[880,0.5]].forEach(([f, delay]) => {
            setTimeout(() => tone(f, 0.4, 'sine', 0.35), delay * 1000);
        });
    }

    function respawn() {
        tone(300, 0.4, 'sine', 0.3, 900);       // rising — back in action
    }

    function beep() {
        tone(900, 0.1, 'square', 0.3);          // countdown tick
    }

    // ── Visual effects ────────────────────────────────────────────────────────

    function layer() { return document.getElementById('fx-layer'); }

    function muzzleFlash() {
        const el = document.createElement('div');
        el.className = 'fx-muzzle';
        layer().appendChild(el);
        setTimeout(() => el.remove(), 120);
    }

    function blood() {
        // Red splatter from the edges — you took damage
        const el = document.createElement('div');
        el.className = 'fx-blood';
        // Random splatter spots so it doesn't look identical each hit
        let spots = '';
        for (let i = 0; i < 6; i++) {
            const x = Math.random() * 100, y = Math.random() * 100;
            const r = 40 + Math.random() * 120;
            spots += `radial-gradient(circle at ${x}% ${y}%, rgba(170,0,0,.55) 0, rgba(170,0,0,0) ${r}px),`;
        }
        el.style.backgroundImage = spots.slice(0, -1);
        layer().appendChild(el);
        setTimeout(() => el.remove(), 700);
    }

    function damageNumber(xFrac, yFrac, dmg, isKill = false, ptsRemaining = null) {
        const el = document.createElement('div');
        el.className = 'fx-dmg' + (isKill ? ' fx-dmg-kill' : '');
        if (isKill) {
            el.textContent = 'ELIMINATED 💀';
        } else {
            el.textContent = `-${dmg} pts`;
            // Show remaining pts below damage number if provided
            if (ptsRemaining !== null) {
                const sub = document.createElement('div');
                sub.className = 'fx-dmg-sub';
                sub.textContent = ptsRemaining + ' left';
                el.appendChild(sub);
            }
        }
        el.style.left = (xFrac * 100) + '%';
        el.style.top  = (yFrac * 100) + '%';
        layer().appendChild(el);
        setTimeout(() => el.remove(), 1200);
    }

    function hitSpark(xFrac, yFrac) {
        const el = document.createElement('div');
        el.className = 'fx-spark';
        el.style.left = (xFrac * 100) + '%';
        el.style.top  = (yFrac * 100) + '%';
        layer().appendChild(el);
        setTimeout(() => el.remove(), 300);
    }

    function screenShake() {
        document.body.classList.remove('fx-shake');
        void document.body.offsetWidth;   // reflow to restart animation
        document.body.classList.add('fx-shake');
        setTimeout(() => document.body.classList.remove('fx-shake'), 350);
    }

    function killFeed(text) {
        const feed = document.getElementById('kill-feed');
        if (!feed) return;
        const row = document.createElement('div');
        row.className = 'kill-row';
        row.textContent = text;
        feed.prepend(row);
        setTimeout(() => row.remove(), 3500);
        while (feed.children.length > 4) feed.lastChild.remove();
    }

    function lowHealth(on) {
        document.getElementById('fx-vignette')?.classList.toggle('active', on);
    }

    function banner(text, cls = '') {
        const el = document.createElement('div');
        el.className = 'fx-banner ' + cls;
        el.textContent = text;
        layer().appendChild(el);
        setTimeout(() => el.remove(), 1600);
    }

    return {
        unlock,
        gunshot, hitConfirm, hurt, death, respawn, beep, victory,
        muzzleFlash, blood, damageNumber, hitSpark, screenShake,
        killFeed, lowHealth, banner,
    };
})();

window.FX = FX;
