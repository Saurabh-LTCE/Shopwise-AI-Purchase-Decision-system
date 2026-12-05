/**
 * Parses pack sizes out of free text ("Amul Taaza Milk 500 ml", "Maggi 70g (Pack of 12)",
 * "2 x 500 g", "1.5 L") into a base unit so we can compare PRICE PER UNIT
 * instead of the sticker price of differently sized packs.
 *
 * Base units: grams ("g"), millilitres ("ml"), pieces ("pcs").
 */
const UNIT_MAP = {
  kg: ['g', 1000], g: ['g', 1], gm: ['g', 1], gms: ['g', 1], gram: ['g', 1], grams: ['g', 1],
  l: ['ml', 1000], ltr: ['ml', 1000], ltrs: ['ml', 1000], litre: ['ml', 1000], litres: ['ml', 1000], liter: ['ml', 1000],
  ml: ['ml', 1],
  pc: ['pcs', 1], pcs: ['pcs', 1], piece: ['pcs', 1], pieces: ['pcs', 1], unit: ['pcs', 1], units: ['pcs', 1],
};
const UNIT_RE = '(kg|gms?|grams?|g|ml|ltrs?|litres?|liters?|l|pcs?|pieces?|units?)';

function parseQuantity(...texts) {
  const text = texts.filter(Boolean).join(' ').toLowerCase().replace(/,/g, '');
  if (!text) return null;

  let amount = null;
  let unit = null;
  let multiplier = 1;

  // "2 x 500 g"
  let m = text.match(new RegExp(`(\\d+)\\s*[x×]\\s*(\\d+(?:\\.\\d+)?)\\s*${UNIT_RE}\\b`));
  if (m) {
    multiplier = parseInt(m[1], 10);
    [unit, amount] = [UNIT_MAP[m[3]][0], parseFloat(m[2]) * UNIT_MAP[m[3]][1]];
  } else {
    m = text.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${UNIT_RE}\\b`));
    if (!m) return null;
    [unit, amount] = [UNIT_MAP[m[2]][0], parseFloat(m[1]) * UNIT_MAP[m[2]][1]];
    // "(Pack of 12)" / "pack of 3"
    const pack = text.match(/pack of (\d+)/);
    if (pack) multiplier = parseInt(pack[1], 10);
  }

  return { amount: amount * multiplier, unit };
}

/** Price per 100 g / 100 ml / 1 piece, whichever fits. */
function unitPrice(price, qty) {
  if (!qty || !qty.amount) return null;
  if (qty.unit === 'pcs') return { value: price / qty.amount, label: 'per piece', unit: 'pcs' };
  return { value: (price / qty.amount) * 100, label: `per 100 ${qty.unit}`, unit: qty.unit };
}

module.exports = { parseQuantity, unitPrice };
