const express = require('express');
const NodeCache = require('node-cache');
const { searchZepto } = require('../scraper/zeptoScraper');
const { normalizeProduct } = require('../utils/normalize');
const config = require('../config');

const router = express.Router();
// stdTTL in seconds - identical (query, pincode) hits won't re-launch a browser tab.
const cache = new NodeCache({ stdTTL: config.cacheTtlSeconds });

async function scrapeWithRetry(query, pincode, retriesLeft = config.maxRetries) {
  try {
    return await searchZepto(query, pincode);
  } catch (err) {
    if (retriesLeft > 0) {
      console.warn(`[zepto] retrying "${query}" (${retriesLeft} left) after error: ${err.message}`);
      return scrapeWithRetry(query, pincode, retriesLeft - 1);
    }
    throw err;
  }
}

/**
 * GET /api/scrape/zepto?query=milk&pincode=400001
 *
 * Response:
 * {
 *   "platform": "Zepto",
 *   "query": "milk",
 *   "pincode": "400001",
 *   "count": 12,
 *   "cached": false,
 *   "products": [ { ...normalized product... }, ... ]
 * }
 */
router.get('/zepto', async (req, res) => {
  const query = (req.query.query || '').trim();
  const pincode = (req.query.pincode || config.defaultPincode).trim();

  if (!query) {
    return res.status(400).json({ error: 'Missing required query param: query' });
  }

  const cacheKey = `zepto:${pincode}:${query.toLowerCase()}`;
  const cached = cache.get(cacheKey);
  if (cached) {
    return res.json({ ...cached, cached: true });
  }

  try {
    const result = await scrapeWithRetry(query, pincode);
    const products = result.products
      .filter((p) => p.name && p.sellingPrice) // drop unparseable/junk cards
      .map((p) => normalizeProduct(p, { pincode }));

    const payload = {
      platform: 'Zepto',
      query,
      pincode,
      count: products.length,
      cached: false,
      scrapedAt: result.scrapedAt,
      products,
    };

    cache.set(cacheKey, payload);
    res.json(payload);
  } catch (err) {
    console.error('[zepto] scrape failed:', err);
    res.status(502).json({
      error: 'Zepto scrape failed',
      detail: err.message,
    });
  }
});

module.exports = router;
