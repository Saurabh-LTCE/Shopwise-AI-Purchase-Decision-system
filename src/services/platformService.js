/**
 * One place that knows how to fetch + normalize + cache + retry ANY platform.
 * Adding Flipkart later = write flipkartScraper.js and add ONE line to PLATFORMS.
 */
const NodeCache = require('node-cache');
const config = require('../config');
const { normalizeProduct } = require('../utils/normalize');
const { searchZepto } = require('../scraper/zeptoScraper');
const { searchAmazon } = require('../scraper/amazonScraper');

const PLATFORMS = {
  zepto: { label: 'Zepto', search: searchZepto },
  amazon: { label: 'Amazon', search: searchAmazon },
  // flipkart: { label: 'Flipkart', search: searchFlipkart },   <-- next
};

const cache = new NodeCache({ stdTTL: config.cacheTtlSeconds });

async function withRetry(fn, retries) {
  try {
    return await fn();
  } catch (err) {
    // Retrying straight into a CAPTCHA only makes the block worse.
    if (retries > 0 && err.code !== 'CAPTCHA') return withRetry(fn, retries - 1);
    throw err;
  }
}

async function getProducts(platformKey, query, pincode) {
  const platform = PLATFORMS[platformKey];
  if (!platform) throw new Error(`Unknown platform "${platformKey}"`);

  const key = `${platformKey}:${pincode}:${query.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit) return { ...hit, cached: true };

  const result = await withRetry(() => platform.search(query, pincode), config.maxRetries);
  const products = result.products
    .filter((p) => p.name && p.sellingPrice)
    .map((p) => normalizeProduct(p, { platform: platform.label, pincode }));

  const payload = {
    platform: platform.label,
    query,
    pincode,
    count: products.length,
    cached: false,
    scrapedAt: result.scrapedAt || new Date().toISOString(),
    products,
  };
  cache.set(key, payload);
  return payload;
}

module.exports = { getProducts, PLATFORMS };
