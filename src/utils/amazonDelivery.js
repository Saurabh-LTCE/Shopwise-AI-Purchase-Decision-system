/**
 * Turns Amazon's delivery blurb into numbers the optimizer can use.
 *   "FREE delivery Tomorrow, 6 Dec"            -> fee 0,    eta ~1440 min
 *   "FREE delivery over ₹499. Get it by Mon, 8 Dec" -> threshold 499
 *   "Delivery ₹40 Fri, 12 Dec"                 -> fee 40
 * ETA is an approximation (minutes from now to ~noon of the promised day).
 */
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

function etaMinutes(text, now = new Date()) {
  const t = text.toLowerCase();
  if (/\b(today|tonight)\b/.test(t)) return 8 * 60;
  if (/\btomorrow\b/.test(t) && !/\d{1,2}\s+[a-z]{3}/.test(t)) return 24 * 60;

  const m = t.match(/(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/);
  if (m) {
    let target = new Date(now.getFullYear(), MONTHS[m[2]], parseInt(m[1], 10), 12, 0, 0);
    if (target < now) target = new Date(now.getFullYear() + 1, MONTHS[m[2]], parseInt(m[1], 10), 12, 0, 0);
    return Math.max(60, Math.round((target - now) / 60000));
  }
  return null;
}

function parseDelivery(text) {
  if (!text) return { deliveryFee: null, freeDeliveryAbove: null, deliveryEtaMinutes: null, deliveryText: null };
  const clean = text.replace(/\s+/g, ' ').trim();
  const t = clean.toLowerCase();

  const threshold = t.match(/free delivery (?:on orders )?over ₹\s?([\d,]+)/);
  const freeDeliveryAbove = threshold ? parseInt(threshold[1].replace(/,/g, ''), 10) : null;

  let deliveryFee = null;
  if (/free delivery/.test(t) && !freeDeliveryAbove) {
    deliveryFee = 0;
  } else {
    const paid = t.match(/(?:delivery|shipping)\s*(?:charges?)?\s*₹\s?([\d,]+)|₹\s?([\d,]+)\s*(?:delivery|shipping)/);
    if (paid) deliveryFee = parseInt((paid[1] || paid[2]).replace(/,/g, ''), 10);
  }

  return { deliveryFee, freeDeliveryAbove, deliveryEtaMinutes: etaMinutes(t), deliveryText: clean.slice(0, 160) };
}

module.exports = { parseDelivery };
