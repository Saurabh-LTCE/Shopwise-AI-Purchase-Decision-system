const { newPage } = require('../browser/browserManager');
const { setAmazonLocation, assertNotBlocked, AMAZON_BASE } = require('./setAmazonLocation');
const { parseDelivery } = require('../utils/amazonDelivery');
const config = require('../config');

// Amazon search results are server-rendered, so unlike Zepto there is no
// lazy-load scrolling: one page load gives ~20-40 cards.
const CARD = 'div[data-component-type="s-search-result"][data-asin]:not([data-asin=""])';

async function extractCards(page) {
  return page.$$eval(CARD, (cards) => {
    const num = (t) => {
      if (!t) return null;
      const c = t.replace(/[^0-9.]/g, '');
      return c ? parseFloat(c) : null;
    };
    // "1,234" -> 1234, "(1.2K)" -> 1200, "12K+" -> 12000
    const count = (t) => {
      if (!t) return null;
      const m = t.replace(/,/g, '').match(/([\d.]+)\s*([kKmM])?/);
      if (!m) return null;
      const n = parseFloat(m[1]);
      return Math.round(m[2] ? n * (m[2].toLowerCase() === 'k' ? 1e3 : 1e6) : n);
    };

    return cards.map((card) => {
      const asin = card.getAttribute('data-asin');
      const sponsored =
        !!card.querySelector('.puis-sponsored-label-text') || /^\s*Sponsored\s*$/m.test(card.innerText || '');

      const title = card.querySelector('h2 span')?.textContent?.trim() || null;
      const priceText = card.querySelector('.a-price:not(.a-text-price) .a-offscreen')?.textContent;
      const mrpText = card.querySelector('.a-price.a-text-price .a-offscreen')?.textContent;
      const ratingText = card.querySelector('.a-icon-alt')?.textContent; // "4.3 out of 5 stars"
      const ratingCountText =
        card.querySelector('a[href*="customerReviews"] span')?.textContent ||
        card.querySelector('span.s-underline-text')?.textContent;

      // Delivery blurb ("FREE delivery Tomorrow, 6 Dec")
      const deliveryEl = card.querySelector('[data-cy="delivery-recipe"]');
      const deliveryText =
        deliveryEl?.innerText ||
        (card.innerText || '').split('\n').find((l) => /delivery|get it by/i.test(l)) ||
        null;

      return {
        asin,
        sponsored,
        name: title,
        sellingPrice: num(priceText),
        mrp: num(mrpText) || num(priceText),
        rating: ratingText ? parseFloat(ratingText) : null,
        ratingCount: count(ratingCountText),
        isPrime: !!card.querySelector('.a-icon-prime, i[aria-label*="Prime" i]'),
        deliveryText,
        image: card.querySelector('img.s-image')?.getAttribute('src') || null,
        productUrl: `/dp/${asin}`,
      };
    });
  });
}

/**
 * Searches Amazon.in for `query` at `pincode`.
 * Returns the same { query, pincode, count, products[] } contract as searchZepto,
 * so platformService can treat every platform identically.
 */
async function searchAmazon(query, pincode = config.defaultPincode, { limit = 20 } = {}) {
  const page = await newPage();
  try {
    const locationOk = await setAmazonLocation(page, pincode);

    await page.goto(`${AMAZON_BASE}/s?k=${encodeURIComponent(query)}`, {
      waitUntil: 'domcontentloaded',
      timeout: config.navTimeoutMs,
    });
    await assertNotBlocked(page);

    const hasResults = await page.waitForSelector(CARD, { timeout: 10000 }).then(() => true).catch(() => false);
    if (!hasResults) return { query, pincode, count: 0, products: [], locationOk };

    const raw = await extractCards(page);

    const products = raw
      .filter((p) => !p.sponsored && p.name && p.sellingPrice) // drop ads + "See options" cards
      .slice(0, limit)
      .map((p) => {
        const d = parseDelivery(p.deliveryText);
        // "FREE delivery over ₹499": free only if this item clears the threshold
        const fee = d.freeDeliveryAbove && p.sellingPrice >= d.freeDeliveryAbove ? 0 : d.deliveryFee;
        return {
          name: p.name,
          sellingPrice: p.sellingPrice,
          mrp: p.mrp,
          quantity: null, // Amazon has no separate size field; units.js parses it from the title
          image: p.image,
          productUrl: `${AMAZON_BASE}${p.productUrl}`,
          inStock: true, // cards without a price were already dropped
          rating: p.rating,
          ratingCount: p.ratingCount,
          isPrime: p.isPrime,
          deliveryFee: fee,
          freeDeliveryAbove: d.freeDeliveryAbove,
          deliveryEtaMinutes: d.deliveryEtaMinutes,
          deliveryText: d.deliveryText,
        };
      });

    return { query, pincode, count: products.length, products, locationOk, scrapedAt: new Date().toISOString() };
  } finally {
    await page.close();
  }
}

module.exports = { searchAmazon, extractCards };
