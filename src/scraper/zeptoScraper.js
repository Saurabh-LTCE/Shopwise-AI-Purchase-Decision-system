const { newPage } = require('../browser/browserManager');
const { setLocation } = require('./setLocation');
const config = require('../config');

const SEARCH_INPUT = 'input[type="search"], input[placeholder*="Search" i]';
// Every product tile on Zepto is an <a> with this stable test id - much
// safer to key off than hashed CSS classes like "css-1x2ab3c".
const PRODUCT_CARD = 'a[data-testid="product-card"]';

/**
 * Scrolls the results container to trigger Zepto's lazy-loading until either
 * the product count stops growing or we hit maxScrolls.
 */
async function autoScroll(page, { maxScrolls = 8, cardSelector = PRODUCT_CARD } = {}) {
  let previousCount = 0;
  for (let i = 0; i < maxScrolls; i++) {
    const currentCount = await page.$$eval(cardSelector, (els) => els.length);
    if (currentCount > 0 && currentCount === previousCount) break; // no new items loaded
    previousCount = currentCount;

    await page.evaluate(() => window.scrollBy(0, window.innerHeight * 1.5));
    await new Promise((r) => setTimeout(r, 900)); // let lazy content render
  }
}

/**
 * Pulls structured fields out of every product card currently in the DOM.
 * Runs inside the browser context (page.evaluate) for speed.
 */
async function extractProducts(page, cardSelector = PRODUCT_CARD) {
  return page.$$eval(cardSelector, (cards) => {
    const parseNumber = (text) => {
      if (!text) return null;
      const cleaned = text.replace(/[^0-9.]/g, '');
      return cleaned ? parseFloat(cleaned) : null;
    };

    return cards.map((card) => {
      const text = (sel) => card.querySelector(sel)?.textContent?.trim() || null;

      // Zepto's DOM structure changes its class hashes on every deploy, so we
      // search *within* the card for anything that looks like the field we
      // want (price has a ₹ sign, image is the only <img>, etc.) instead of
      // hardcoding brittle class names.
      const allText = Array.from(card.querySelectorAll('*'))
        .map((el) => el.childNodes.length && el.children.length === 0 ? el.textContent.trim() : null)
        .filter(Boolean);

      const priceTexts = allText.filter((t) => /₹\s?\d/.test(t));
      const sellingPriceText = priceTexts[0] || null;
      // A struck-through MRP is usually the second ₹ value on the card
      const mrpText = priceTexts.length > 1 ? priceTexts[1] : null;

      const nameCandidate = allText.find((t) => t.length > 8 && !/₹/.test(t)) || text('h1, h2, h3, p, span');
      const quantityCandidate = allText.find((t) => /\d+\s?(g|kg|ml|l|pcs|pack|unit)\b/i.test(t)) || null;

      const img = card.querySelector('img');
      const outOfStock = /out of stock|sold out/i.test(card.textContent || '');

      return {
        name: nameCandidate || null,
        sellingPrice: parseNumber(sellingPriceText),
        mrp: parseNumber(mrpText) || parseNumber(sellingPriceText),
        quantity: quantityCandidate,
        image: img ? (img.getAttribute('src') || img.getAttribute('data-src')) : null,
        productUrl: card.getAttribute('href'),
        inStock: !outOfStock,
      };
    });
  });
}

/**
 * Main entry point: searches Zepto for `query` at `pincode` and returns
 * normalized product objects (see src/utils/normalize.js for the shared
 * ShopWise schema all platform scrapers should output).
 */
async function searchZepto(query, pincode = config.defaultPincode) {
  const page = await newPage();
  try {
    await setLocation(page, pincode);

    // Open search page directly (more reliable than finding search box on home page)
     await page.goto( 
      `https://www.zeptonow.com/search?query=${encodeURIComponent(query)}`, 
      { waitUntil: 'networkidle2', timeout: config.navTimeoutMs } 
    ); 
     
    // Give React time to render
    await new Promise((r) => setTimeout(r, 4000));

   

    // Wait for at least one result card, or bail out cleanly if there are none.
    const hasResults = await page
      .waitForSelector(PRODUCT_CARD, { timeout: 10000 })
      .then(() => true)
      .catch(() => false);

    if (!hasResults) {
      return { query, pincode, count: 0, products: [] };
    }

    await autoScroll(page);
    const rawProducts = await extractProducts(page);

    return {
      query,
      pincode,
      count: rawProducts.length,
      products: rawProducts,
      scrapedAt: new Date().toISOString(),
    };
  } finally {
    await page.close();
  }
}

module.exports = { searchZepto, extractProducts, autoScroll };
