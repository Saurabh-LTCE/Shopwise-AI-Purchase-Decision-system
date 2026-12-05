/** Offline test (no browser, no network):  node scripts/testScoring.js */
const assert = require('assert');
const { recommend } = require('../src/recommend/scoring');
const { parseQuantity } = require('../src/utils/units');
const { parseDelivery } = require('../src/utils/amazonDelivery');

// --- units ---
assert.deepStrictEqual(parseQuantity('500 ml'), { amount: 500, unit: 'ml' });
assert.deepStrictEqual(parseQuantity('1 L'), { amount: 1000, unit: 'ml' });
assert.deepStrictEqual(parseQuantity('Maggi 70g (Pack of 12)'), { amount: 840, unit: 'g' });
assert.deepStrictEqual(parseQuantity('Tea 2 x 250 g'), { amount: 500, unit: 'g' });

// --- amazon delivery text ---
assert.strictEqual(parseDelivery('FREE delivery Tomorrow').deliveryFee, 0);
assert.strictEqual(parseDelivery('FREE delivery over ₹499. Get it by Mon').freeDeliveryAbove, 499);
assert.strictEqual(parseDelivery('Delivery ₹40 Fri, 12 Dec').deliveryFee, 40);

// --- recommendation ---
const base = { inStock: true, pincode: '400001', rating: null, ratingCount: null };
const products = [
  { ...base, platform: 'Zepto', name: 'Amul Taaza Toned Milk', quantity: '500 ml', sellingPrice: 30, deliveryEtaMinutes: 10, deliveryFee: null, productUrl: 'z1' },
  { ...base, platform: 'Zepto', name: 'Amul Gold Full Cream Milk', quantity: '1 L', sellingPrice: 68, deliveryEtaMinutes: 10, deliveryFee: null, productUrl: 'z2' },
  { ...base, platform: 'Amazon', name: 'Amul Taaza Toned Milk 1 L (Pack of 6)', sellingPrice: 330, rating: 4.4, ratingCount: 5200, deliveryEtaMinutes: 1440, deliveryFee: 0, productUrl: 'a1' },
  { ...base, platform: 'Amazon', name: 'Amul Taaza Milk Powder 1 kg', sellingPrice: 520, rating: 4.5, ratingCount: 900, deliveryEtaMinutes: 2880, deliveryFee: 0, productUrl: 'a2' },
  { ...base, platform: 'Amazon', name: 'Random Cow Toy', sellingPrice: 99, deliveryEtaMinutes: 1440, deliveryFee: 0, productUrl: 'a3' },
];

const r = recommend(products, 'amul milk', { prioritize: 'balanced' });
console.log(JSON.stringify({ basis: r.basis, unitLabel: r.unitLabel, excluded: r.excluded, explanation: r.explanation }, null, 2));
r.ranked.forEach((p, i) => console.log(`${i + 1}. [${p.platform}] ${p.name} score=${p.score}  ${p.summary}`));

assert.strictEqual(r.basis, 'unit');                       // milks share ml
assert.strictEqual(r.excluded.irrelevant, 1);              // toy removed
assert.strictEqual(r.excluded.differentUnit, 1);           // milk powder (g) removed
assert.strictEqual(r.picks.fastest.platform, 'Zepto');
assert.strictEqual(r.picks.cheapest.platform, 'Amazon');   // 6L pack is cheaper per 100 ml
const cheap = recommend(products, 'amul milk', { prioritize: 'cheapest' });
assert.strictEqual(cheap.ranked[0].platform, 'Amazon');
const fast = recommend(products, 'amul milk', { prioritize: 'fastest' });
assert.strictEqual(fast.ranked[0].platform, 'Zepto');
assert.strictEqual(recommend(products, 'amul milk', { budget: 50 }).ranked.length, 1);
const pack = recommend(products, 'amul milk', { prioritize: 'cheapest', basis: 'pack' });
assert.strictEqual(pack.basis, 'pack');
assert.strictEqual(pack.ranked[0].platform, 'Zepto');       // single-carton buyer: Rs 30 beats Rs 330
console.log('\nAll scoring tests passed.');
