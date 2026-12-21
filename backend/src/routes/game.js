const express = require('express');
const router = express.Router();

const GAME_BASE_URL = process.env.GAME_BASE_URL || 'http://localhost:3000/game';

/**
 * POST /api/game/launcher
 * Called by MainActivity on boot. Returns the game URL with a session token.
 * Body: { device_id, app_version, platform }
 */
router.post('/launcher', (req, res) => {
    const { device_id, app_version } = req.body;
    if (!device_id) return res.status(400).json({ error: 'missing_device_id' });

    // Build the URL the WebView will load. We pass device_id as a param so
    // the JS game can identify itself to the backend without a login flow.
    const gameUrl = `${GAME_BASE_URL}/index.html?did=${encodeURIComponent(device_id)}&v=${encodeURIComponent(app_version || '1.0')}`;

    res.json({ game_url: gameUrl });
});

/**
 * GET /api/game/config
 * Remote config: active festival mode, ad unit IDs, feature flags.
 */
router.get('/config', (req, res) => {
    res.json({
        festival_mode: null,          // 'diwali' | 'holi' | null
        max_room_players: 8,
        poll_interval_ms: 150,
        lite_mode_threshold_ram_mb: 2048,
        upi_enabled: false,           // flip to true when Razorpay KYC done
        version_min: '1.0.0',
    });
});

module.exports = router;
