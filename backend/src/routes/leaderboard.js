const express = require('express');
const router = express.Router();

// In-memory leaderboard — replace with Firebase/Postgres for production
// Map<venueId, Map<deviceId, { name, score, rank }>>
const venueBoards = new Map();
const globalBoard = new Map();

function upsertScore(deviceId, name, score, venueId) {
    // global
    const cur = globalBoard.get(deviceId) || { score: 0 };
    globalBoard.set(deviceId, { name, score: cur.score + score });

    // venue
    if (venueId) {
        if (!venueBoards.has(venueId)) venueBoards.set(venueId, new Map());
        const board = venueBoards.get(venueId);
        const cv = board.get(deviceId) || { score: 0 };
        board.set(deviceId, { name, score: cv.score + score });
    }
}

function topN(mapRef, n = 20) {
    return [...mapRef.entries()]
        .sort((a, b) => b[1].score - a[1].score)
        .slice(0, n)
        .map(([deviceId, v], i) => ({ rank: i + 1, deviceId: deviceId.slice(0, 8) + '…', ...v }));
}

/**
 * POST /api/leaderboard/submit
 * Body: { device_id, name, score, venue_id }
 */
router.post('/submit', (req, res) => {
    const { device_id, name, score, venue_id } = req.body;
    if (!device_id || score == null) return res.status(400).json({ error: 'missing_params' });
    upsertScore(device_id, name || 'Player', parseInt(score), venue_id);
    res.json({ ok: true });
});

/**
 * GET /api/leaderboard/global?limit=20
 */
router.get('/global', (req, res) => {
    const limit = Math.min(parseInt(req.query.limit || '20'), 100);
    res.json({ board: topN(globalBoard, limit) });
});

/**
 * GET /api/leaderboard/venue/:venueId?limit=20
 */
router.get('/venue/:venueId', (req, res) => {
    const board = venueBoards.get(req.params.venueId);
    if (!board) return res.json({ board: [] });
    const limit = Math.min(parseInt(req.query.limit || '20'), 100);
    res.json({ venue_id: req.params.venueId, board: topN(board, limit) });
});

module.exports = router;
