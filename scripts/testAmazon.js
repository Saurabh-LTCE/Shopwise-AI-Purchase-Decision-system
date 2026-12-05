/**
 *   node scripts/testAmazon.js "amul milk" 400001
 * Run with HEADLESS=false first to watch the pincode flow.
 */
const { getProducts } = require('../src/services/platformService');
const { closeBrowser } = require('../src/browser/browserManager');

(async () => {
  const query = process.argv[2] || 'milk';
  const pincode = process.argv[3] || '400001';
  console.log(`Searching Amazon.in for "${query}" @ ${pincode}...`);
  try {
    const r = await getProducts('amazon', query, pincode);
    console.log(`Found ${r.count} products. First 5:\n`);
    console.log(JSON.stringify(r.products.slice(0, 5), null, 2));
  } catch (err) {
    console.error(`Scrape failed [${err.code || 'ERR'}]:`, err.message);
  } finally {
    await closeBrowser();
  }
})();
