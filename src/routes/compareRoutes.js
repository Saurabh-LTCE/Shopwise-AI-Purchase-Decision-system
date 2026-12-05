const express = require('express');
const { getProducts, PLATFORMS } = require('../services/platformService');
const { recommend, PRESETS } = require('../recommend/scoring');
const config = require('../config');

const router = express.Router();

/**
 * GET /api/compare?query=amul milk&pincode=400001
 *     &platforms=zepto,amazon          (default: all registered platforms)
 *     &prioritize=balanced|cheapest|fastest|trusted
 *     &budget=200                      (max effective cost, Rs)
 *     &maxDeliveryMinutes=1440         (e.g. 1440 = within a day)
 *     &minRating=4                     (applies where a rating exists)
 *     &basis=auto|unit|pack            (unit = price per 100g/ml; pack = what you pay for one item)
 *     &limit=5
 *
 * A platform that fails (CAPTCHA, layout change) does NOT fail the request:
 * you still get a recommendation from the platforms that worked, plus a
 * `platformStatus` block saying what went wrong.
 */
router.get('/compare', async (req, res) => {
  const query = (req.query.query || '').trim();
  const pincode = (req.query.pincode || config.defaultPincode).trim();
  if (!query) return res.status(400).json({ error: 'Missing required query param: query' });

  const requested = (req.query.platforms ? req.query.platforms.split(',') : Object.keys(PLATFORMS))
    .map((p) => p.trim().toLowerCase())
    .filter((p) => PLATFORMS[p]);
  if (!requested.length) return res.status(400).json({ error: `Unknown platforms. Available: ${Object.keys(PLATFORMS).join(', ')}` });

  const prioritize = PRESETS[req.query.prioritize] ? req.query.prioritize : 'balanced';
  const num = (v) => (v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : undefined);

  // Scrape all platforms in parallel; allSettled keeps one failure from sinking the rest.
  const settled = await Promise.allSettled(requested.map((p) => getProducts(p, query, pincode)));

  const platformStatus = {};
  const allProducts = [];
  settled.forEach((r, i) => {
    const name = requested[i];
    if (r.status === 'fulfilled') {
      platformStatus[name] = { ok: true, count: r.value.count, cached: r.value.cached };
      allProducts.push(...r.value.products);
    } else {
      platformStatus[name] = { ok: false, code: r.reason.code || null, error: r.reason.message };
    }
  });

  const result = recommend(allProducts, query, {
    prioritize,
    budget: num(req.query.budget),
    maxDeliveryMinutes: num(req.query.maxDeliveryMinutes),
    minRating: num(req.query.minRating),
    limit: num(req.query.limit) || 5,
    basis: ['unit', 'pack'].includes(req.query.basis) ? req.query.basis : 'auto',
  });

  res.json({ query, pincode, prioritize, platformStatus, totalScraped: allProducts.length, ...result });
});

module.exports = router;
