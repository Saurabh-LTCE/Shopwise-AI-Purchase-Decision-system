/**
 * SHARED SCHEMA - every platform scraper (Zepto, Amazon, Flipkart, ...) must
 * output this exact shape. Changes vs. the Zepto-only version:
 *   - brand/quantity/rating/ratingCount/deliveryEtaMinutes now pass through from raw
 *   - NEW: deliveryFee, freeDeliveryAbove, deliveryText, isPrime
 *   - productUrl base depends on platform
 * Zepto output is unchanged (ETA still defaults to 10 min, new fields are null).
 */
const BASE_URL = {
  Zepto: 'https://www.zepto.com',
  Amazon: 'https://www.amazon.in',
  Flipkart: 'https://www.flipkart.com',
};

function normalizeProduct(raw, { platform = 'Zepto', pincode }) {
  const sellingPrice = raw.sellingPrice ?? null;
  const mrp = raw.mrp ?? sellingPrice;
  const discountPercent =
    mrp && sellingPrice && mrp > sellingPrice ? Math.round(((mrp - sellingPrice) / mrp) * 100) : 0;

  return {
    platform,
    name: raw.name,
    brand: raw.brand ?? null,
    image: raw.image ?? null,
    mrp,
    sellingPrice,
    discountPercent,
    quantity: raw.quantity ?? null,
    inStock: raw.inStock ?? true,
    deliveryEtaMinutes: raw.deliveryEtaMinutes ?? (platform === 'Zepto' ? 10 : null),
    deliveryFee: raw.deliveryFee ?? null, // null = unknown/not shown on the card
    freeDeliveryAbove: raw.freeDeliveryAbove ?? null,
    deliveryText: raw.deliveryText ?? null,
    isPrime: raw.isPrime ?? false,
    rating: raw.rating ?? null,
    ratingCount: raw.ratingCount ?? null,
    productUrl: raw.productUrl?.startsWith('http')
      ? raw.productUrl
      : `${BASE_URL[platform] || ''}${raw.productUrl || ''}`,
    pincode,
    fetchedAt: new Date().toISOString(),
  };
}

module.exports = { normalizeProduct };
