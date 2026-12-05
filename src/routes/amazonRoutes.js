const express = require('express');
const { getProducts } = require('../services/platformService');
const config = require('../config');

const router = express.Router();

/** GET /api/scrape/amazon?query=amul milk&pincode=400001 */
router.get('/amazon', async (req, res) => {
  const query = (req.query.query || '').trim();
  const pincode = (req.query.pincode || config.defaultPincode).trim();
  if (!query) return res.status(400).json({ error: 'Missing required query param: query' });

  try {
    res.json(await getProducts('amazon', query, pincode));
  } catch (err) {
    console.error('[amazon] scrape failed:', err);
    const status = err.code === 'CAPTCHA' ? 429 : 502;
    res.status(status).json({ error: 'Amazon scrape failed', code: err.code || null, detail: err.message });
  }
});

module.exports = router;
