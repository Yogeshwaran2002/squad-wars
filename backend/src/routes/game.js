const express = require('express');
const router = express.Router();
const log = require('../utils/logger');

const GAME_BASE_URL = process.env.GAME_BASE_URL || 'http://localhost:3000/game';

/**
 * POST /api/game/launcher
 * Called by MainActivity on boot. Returns the game URL with a session token.
 * Body: { device_id, app_version, platform }
 */
router.post('/launcher', (req, res) => {
    const { device_id, app_version } = req.body;
    if (!device_id) return res.status(400).json({ error: 'missing_device_id' });

    const gameUrl = `${GAME_BASE_URL}/index.html?did=${encodeURIComponent(device_id)}&v=${encodeURIComponent(app_version || '1.0')}`;

    log.info('launcher_request', { did: device_id.slice(0, 6) + '…', version: app_version || '1.0' });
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
