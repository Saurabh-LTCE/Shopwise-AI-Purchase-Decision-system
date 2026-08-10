/**
 * Quick manual test, no Express needed:
 *   node scripts/testQuery.js "amul milk" 400001
 */
const { searchZepto } = require("../src/scraper/zeptoScraper");
const { normalizeProduct } = require("../src/utils/normalize");
const { closeBrowser } = require("../src/browser/browserManager");

(async () => {
  const query = process.argv[2] || "milk";
  const pincode = process.argv[3] || "400001";

  console.log(`Searching Zepto for "${query}" @ ${pincode}...`);
  try {
    const result = await searchZepto(query, pincode);
    const products = result.products
      .filter((p) => p.name && p.sellingPrice)
      .map((p) => normalizeProduct(p, { pincode }));

    console.log(`Found ${products.length} products:\n`);
    console.log(JSON.stringify(products.slice(0, 5), null, 2));
  } catch (err) {
    console.error("Scrape failed:", err);
  } finally {
    await closeBrowser();
  }
})();
