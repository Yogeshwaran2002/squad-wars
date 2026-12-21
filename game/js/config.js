/**
 * config.js — runtime config from URL params + Android bridge + remote config.
 * Loaded first; everything else reads window.SW_CONFIG.
 */
(function () {
    const params = new URLSearchParams(location.search);

    // Pull device_id from Android bridge (injected by GameActivity) or URL param
    const deviceId =
        (window.AndroidBridge && window.AndroidBridge.getDeviceId())
        || params.get('did')
        || ('anon_' + Math.random().toString(36).slice(2));

    const backendUrl =
        (window.AndroidBridge && window.AndroidBridge.getBackendUrl())
        || params.get('backend')
        || window.location.origin;   // auto-uses hosted domain in production

    window.SW_CONFIG = {
        deviceId,
        backendUrl,
        appVersion: params.get('v') || '1.0',
        // Populated by main.js after /api/game/config fetch
        festivalMode: null,
        maxRoomPlayers: 8,
        pollIntervalMs: 150,
        liteModeThresholdRamMb: 2048,
        upiEnabled: false,
    };

    // Vibration helper (uses Android bridge when available)
    window.vibrate = function (ms) {
        if (window.AndroidBridge && window.AndroidBridge.vibrate) {
            window.AndroidBridge.vibrate(ms);
        } else if (navigator.vibrate) {
            navigator.vibrate(ms);
        }
    };
})();
