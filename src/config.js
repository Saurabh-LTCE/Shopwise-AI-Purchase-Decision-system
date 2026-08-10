require('dotenv').config();

module.exports = {
  port: process.env.PORT || 5001,
  defaultPincode: process.env.DEFAULT_PINCODE || '400001',
  headless: process.env.HEADLESS !== 'false', // default true
  cacheTtlSeconds: parseInt(process.env.CACHE_TTL_SECONDS || '180', 10),
  navTimeoutMs: parseInt(process.env.NAV_TIMEOUT_MS || '30000', 10),
  maxRetries: parseInt(process.env.MAX_RETRIES || '2', 10),
  zeptoBaseUrl: 'https://www.zepto.com',
};
