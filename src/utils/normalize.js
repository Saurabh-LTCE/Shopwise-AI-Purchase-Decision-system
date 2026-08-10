/**
 * SHARED SCHEMA - agree this with your teammates (Amazon/Blinkit/Instamart
 * scrapers) BEFORE merging. Every platform scraper should return an array of
 * objects shaped exactly like this, so the Offer Analysis / Optimization
 * Agent downstream never needs to know which platform a result came from.
 */
function normalizeProduct(raw, { platform = 'Zepto', pincode }) {
  const sellingPrice = raw.sellingPrice ?? null;
  const mrp = raw.mrp ?? sellingPrice;
  const discountPercent =
    mrp && sellingPrice && mrp > sellingPrice
      ? Math.round(((mrp - sellingPrice) / mrp) * 100)
      : 0;

  return {
    platform,
    name: raw.name,
    brand: null, // Zepto cards rarely expose brand separately; can be inferred later via NLP (Query Understanding Agent)
    image: raw.image,
    mrp,
    sellingPrice,
    discountPercent,
    quantity: raw.quantity,
    inStock: raw.inStock,
    deliveryEtaMinutes: 10, // Zepto's headline promise; refine later by scraping the actual ETA badge if present
    rating: null, // Zepto search cards usually don't show ratings; Review Analysis Agent can enrich from the PDP if needed
    ratingCount: null,
    productUrl: raw.productUrl?.startsWith('http')
      ? raw.productUrl
      : `https://www.zepto.com${raw.productUrl || ''}`,
    pincode,
    fetchedAt: new Date().toISOString(),
  };
}

module.exports = { normalizeProduct };
