const express = require('express');
const router = express.Router();

// Stub — wire up Razorpay when UPI KYC is complete
router.post('/create-order', (req, res) => {
    res.status(503).json({ error: 'upi_not_enabled', message: 'Tournament entry coming soon' });
});

router.post('/verify-payment', (req, res) => {
    res.status(503).json({ error: 'upi_not_enabled' });
});

module.exports = router;
