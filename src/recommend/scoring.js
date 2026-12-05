/**
 * Cross-platform recommendation (Optimization Agent v0, in JS).
 *
 * Minimises a weighted "effective cost" score under hard constraints:
 *   hard constraints : in stock, budget, max delivery time, min rating, query relevance
 *   soft objectives  : effective cost (unit price when comparable), delivery speed, trust
 *
 * Input and output both use the shared ShopWise product schema, so the later
 * Python/OR-Tools Optimization Agent can consume the exact same array.
 */
const { parseQuantity, unitPrice } = require('../utils/units');

// ASSUMPTIONS - replace when the Offer Analysis / Seller Trust agents exist.
const UNKNOWN_FEE_ASSUMPTION = 0; // Rs added when a card doesn't show a delivery fee
const PLATFORM_TRUST_PRIOR = { Zepto: 0.8, Amazon: 0.8, Flipkart: 0.8 }; // used when a product has no rating
const DEFAULT_TRUST_PRIOR = 0.7;

const PRESETS = {
  balanced: { cost: 0.5, speed: 0.25, trust: 0.25 },
  cheapest: { cost: 0.8, speed: 0.1, trust: 0.1 },
  fastest: { cost: 0.2, speed: 0.6, trust: 0.2 },
  trusted: { cost: 0.3, speed: 0.15, trust: 0.55 },
};

const clamp01 = (x) => Math.max(0, Math.min(1, x));

function queryTokens(q) {
  return q.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 1);
}

function relevance(name, query) {
  const toks = queryTokens(query);
  if (!toks.length) return 1;
  const n = name.toLowerCase();
  return toks.filter((t) => n.includes(t)).length / toks.length;
}

function trustScore(p) {
  if (p.rating) {
    // Bayesian-shrunk rating: a 5.0 from 3 reviews must not beat a 4.5 from 20,000.
    const m = 50, prior = 4.0, n = p.ratingCount ?? 0;
    return ((p.rating * n + prior * m) / (n + m)) / 5;
  }
  return PLATFORM_TRUST_PRIOR[p.platform] ?? DEFAULT_TRUST_PRIOR;
}

// 10 min ~ 0.99, next day ~ 0.5, 2+ days ~ 0. Unknown ETA -> neutral 0.5.
const speedScore = (eta) => (eta == null ? 0.5 : clamp01(1 - eta / 2880));

function formatEta(min) {
  if (min == null) return 'unknown';
  if (min < 60) return `${min} min`;
  if (min < 1440) return `~${Math.round(min / 60)} h`;
  const d = Math.round(min / 1440);
  return `~${d} day${d > 1 ? 's' : ''}`;
}

function enrich(p) {
  const feeKnown = p.deliveryFee != null;
  const fee = feeKnown ? p.deliveryFee : UNKNOWN_FEE_ASSUMPTION;
  const effectiveCost = p.sellingPrice + fee;
  const qty = parseQuantity(p.quantity, p.name);
  return { ...p, feeKnown, effectiveCost, qty, unitPrice: qty ? unitPrice(effectiveCost, qty) : null };
}

function minMaxScore(values, lowerIsBetter = true) {
  const min = Math.min(...values), max = Math.max(...values);
  return values.map((v) => (max === min ? 1 : lowerIsBetter ? (max - v) / (max - min) : (v - min) / (max - min)));
}

function recommend(products, query, opts = {}) {
  const {
    prioritize = 'balanced', weights, budget, maxDeliveryMinutes, minRating, limit = 5, minRelevance = 0.5,
    basis: basisOpt = 'auto', // 'auto' | 'unit' (price per 100g/ml) | 'pack' (sticker price incl. delivery)
  } = opts;

  const w = { ...(PRESETS[prioritize] || PRESETS.balanced), ...(weights || {}) };
  const wSum = w.cost + w.speed + w.trust || 1;
  w.cost /= wSum; w.speed /= wSum; w.trust /= wSum;

  // ---- 1. Hard constraints -------------------------------------------------
  const excluded = { irrelevant: 0, outOfStock: 0, overBudget: 0, tooSlow: 0, lowRating: 0, differentUnit: 0 };
  let pool = [];
  for (const raw of products) {
    if (relevance(raw.name, query) < minRelevance) { excluded.irrelevant++; continue; }
    if (!raw.inStock) { excluded.outOfStock++; continue; }
    const p = enrich(raw);
    if (budget != null && p.effectiveCost > budget) { excluded.overBudget++; continue; }
    if (maxDeliveryMinutes != null && p.deliveryEtaMinutes != null && p.deliveryEtaMinutes > maxDeliveryMinutes) { excluded.tooSlow++; continue; }
    if (minRating != null && p.rating != null && p.rating < minRating) { excluded.lowRating++; continue; }
    pool.push(p);
  }
  if (!pool.length) return { basis: null, weights: w, considered: 0, excluded, picks: {}, ranked: [], explanation: 'No product matched the query and constraints.' };

  // ---- 2. Cost basis: per-unit if most items share a unit, else per-pack ----
  const unitCounts = {};
  pool.forEach((p) => { if (p.unitPrice) unitCounts[p.unitPrice.unit] = (unitCounts[p.unitPrice.unit] || 0) + 1; });
  const [domUnit, domCount] = Object.entries(unitCounts).sort((a, b) => b[1] - a[1])[0] || [null, 0];
  const useUnit = basisOpt === 'pack' ? false : basisOpt === 'unit' ? !!domUnit : !!domUnit && domCount / pool.length >= 0.6;
  let unitLabel = null;
  if (useUnit) {
    const before = pool.length;
    pool = pool.filter((p) => p.unitPrice && p.unitPrice.unit === domUnit);
    excluded.differentUnit = before - pool.length;
    unitLabel = pool[0].unitPrice.label;
  }
  const basis = useUnit ? 'unit' : 'pack';

  // ---- 3. Scores -----------------------------------------------------------
  const costKey = pool.map((p) => (useUnit ? p.unitPrice.value : p.effectiveCost));
  const costScores = minMaxScore(costKey, true);

  const ranked = pool
    .map((p, i) => {
      const s = { cost: costScores[i], speed: speedScore(p.deliveryEtaMinutes), trust: trustScore(p) };
      const score = w.cost * s.cost + w.speed * s.speed + w.trust * s.trust;
      return { ...p, score: +score.toFixed(4), scoreBreakdown: Object.fromEntries(Object.entries(s).map(([k, v]) => [k, +v.toFixed(3)])) };
    })
    .sort((a, b) => b.score - a.score);

  // ---- 4. Picks + human-readable reasons -----------------------------------
  const key = (p) => (useUnit ? p.unitPrice.value : p.effectiveCost);
  const cheapest = [...ranked].sort((a, b) => key(a) - key(b))[0];
  const fastest = [...ranked].sort((a, b) => (a.deliveryEtaMinutes ?? 1e9) - (b.deliveryEtaMinutes ?? 1e9))[0];

  const describe = (p) => {
    const parts = [`Rs ${p.sellingPrice}${p.feeKnown && p.deliveryFee ? ` + Rs ${p.deliveryFee} delivery` : ''}`];
    if (useUnit) parts.push(`Rs ${p.unitPrice.value.toFixed(2)} ${p.unitPrice.label}`);
    parts.push(`delivery ${formatEta(p.deliveryEtaMinutes)}`);
    if (p.rating) parts.push(`${p.rating}/5 (${p.ratingCount ?? '?'} ratings)`);
    if (!p.feeKnown) parts.push('delivery fee not shown on listing');
    return parts.join(' | ');
  };
  const withReason = (p) => (p ? { ...p, summary: describe(p) } : null);

  const best = ranked[0];
  const explanation =
    `Best overall: "${best.name}" on ${best.platform} (${describe(best)}). ` +
    (cheapest.productUrl !== best.productUrl ? `Cheapest is on ${cheapest.platform} (${describe(cheapest)}). ` : 'It is also the cheapest option. ') +
    (fastest.productUrl !== best.productUrl ? `Fastest is on ${fastest.platform} (${formatEta(fastest.deliveryEtaMinutes)}).` : 'It is also the fastest option.');

  return {
    basis, unitLabel, weights: w, considered: pool.length, excluded,
    picks: { bestOverall: withReason(best), cheapest: withReason(cheapest), fastest: withReason(fastest) },
    ranked: ranked.slice(0, limit).map(withReason),
    explanation,
  };
}

module.exports = { recommend, PRESETS, relevance };
