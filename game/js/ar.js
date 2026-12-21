/**
 * ar.js — Camera + gyroscope AR layer.
 *
 * Strategy (matches what Light Wars does, based on our teardown):
 *   1. Open rear camera via getUserMedia
 *   2. Stream to <video id="camera"> as background
 *   3. Read device orientation (gyroscope) → compute aim vector
 *   4. Project other players' positions onto the screen using the aim vector
 *
 * No ARCore, no WebXR — just camera + gyro, works on all Android 7+ devices.
 */

const AR = (() => {
    let yaw = 0, pitch = 0, roll = 0;
    let baseYaw = null;    // calibrated zero heading
    let basePitch = null;  // calibrated zero tilt (however you hold the phone = looking at horizon)
    let gyroReady = false;
    let cameraReady = false;
    let onReady = null;

    // ── Camera ────────────────────────────────────────────────────────────────

    async function startCamera(videoEl) {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: 'environment',
                    width: { ideal: 1280 },
                    height: { ideal: 720 },
                },
                audio: false,
            });
            videoEl.srcObject = stream;
            await videoEl.play();
            cameraReady = true;
            checkReady();
            return true;
        } catch (e) {
            console.warn('Camera unavailable, running in Lite mode', e);
            videoEl.style.display = 'none';
            document.body.style.background = '#0a0a1a';
            cameraReady = true;   // lite mode — camera-less but still playable
            checkReady();
            return false;
        }
    }

    // ── Gyroscope ─────────────────────────────────────────────────────────────

    function startGyro() {
        if (typeof DeviceOrientationEvent !== 'undefined' &&
            typeof DeviceOrientationEvent.requestPermission === 'function') {
            // iOS 13+ requires explicit permission
            DeviceOrientationEvent.requestPermission()
                .then(state => { if (state === 'granted') bindGyro(); })
                .catch(() => useFallbackAim());
        } else {
            bindGyro();
        }
    }

    function bindGyro() {
        window.addEventListener('deviceorientation', e => {
            if (e.alpha === null) return useFallbackAim();

            // alpha = yaw (compass), beta = pitch (tilt fwd/back), gamma = roll
            if (baseYaw === null) baseYaw = e.alpha;
            if (basePitch === null) basePitch = e.beta || 0;

            yaw   = ((e.alpha - baseYaw + 360) % 360);  // 0–360, relative to calibration
            pitch = e.beta  || 0;                        // –180..180
            roll  = e.gamma || 0;                        // –90..90

            gyroReady = true;
            checkReady();
        }, { passive: true });
    }

    function useFallbackAim() {
        // Touch/mouse drag fallback for desktop testing
        let lastX = null, lastY = null;
        document.addEventListener('touchmove', e => {
            const t = e.touches[0];
            if (lastX !== null) {
                yaw   = (yaw   + (t.clientX - lastX) * 0.3 + 360) % 360;
                pitch = Math.max(-60, Math.min(60, pitch + (t.clientY - lastY) * 0.2));
            }
            lastX = t.clientX; lastY = t.clientY;
        }, { passive: true });
        document.addEventListener('touchend', () => { lastX = null; lastY = null; });
        gyroReady = true;
        checkReady();
    }

    function checkReady() {
        if (cameraReady && gyroReady && onReady) {
            onReady();
            onReady = null;
        }
    }

    // ── Aim projection ────────────────────────────────────────────────────────

    /**
     * Returns {x, y} screen-fraction (0..1) for a target that is at
     * relativeYaw degrees to the right and relativeElev degrees above horizon.
     * Returns null if the target is behind the player.
     */
    function project(relativeYaw, relativeElev) {
        // Field of view constants (degrees) — tune for typical phone camera
        const HFOV = 60;
        const VFOV = 45;

        // Normalize yaw diff to -180..180
        let dyaw = ((relativeYaw - yaw + 540) % 360) - 180;
        // Elevation relative to the calibrated hold — so opponents sit on the
        // horizon no matter how the phone is tilted when you aim.
        let delev = relativeElev - (pitch - (basePitch || 0));

        if (Math.abs(dyaw) > HFOV / 2 || Math.abs(delev) > VFOV / 2) return null;

        return {
            x: 0.5 + dyaw  / HFOV,
            y: 0.5 - delev / VFOV,
        };
    }

    /** Recalibrate zero-yaw and zero-pitch to current heading. */
    function recalibrate() { baseYaw = null; basePitch = null; }

    // ── Public ────────────────────────────────────────────────────────────────

    return {
        init(videoEl, readyCb) {
            onReady = readyCb;
            startCamera(videoEl);
            startGyro();
        },
        get yaw()   { return yaw; },
        get pitch() { return pitch; },
        recalibrate,
        project,
    };
})();
