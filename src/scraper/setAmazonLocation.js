/**
 * Amazon.in shows delivery dates/fees and even availability per pincode.
 * Flow: open amazon.in -> click "Deliver to" -> type pincode -> Apply ->
 * Continue -> reload so the new location is used by the search page.
 *
 * Highest-risk part of this scraper (same as setLocation.js for Zepto):
 * verify it first with HEADLESS=false.
 */
const config = require('../config');

const AMAZON_BASE = 'https://www.amazon.in';

const SEL = {
  locationLink: '#nav-global-location-popover-link',
  zipInput: '#GLUXZipUpdateInput',
  zipApply: '#GLUXZipUpdate input[type="submit"], #GLUXZipUpdate',
  // "Continue" button shown after a successful pincode update
  confirm: '#GLUXConfirmClose, button[name="glowDoneButton"], .a-popover-footer .a-button-primary input',
  // The "Deliver to <name> <pincode>" text in the header
  currentLocation: '#glow-ingress-line2',
};

/** Amazon serves a CAPTCHA page when it flags traffic as automated. */
async function assertNotBlocked(page) {
  const blocked = await page.evaluate(() =>
    !!document.querySelector('form[action*="validateCaptcha"]') ||
    /Enter the characters you see below|Type the characters you see in this image/i.test(document.body?.innerText || '')
  );
  if (blocked) {
    const err = new Error('Amazon served a CAPTCHA (bot detection). Slow down, wait, or change IP.');
    err.code = 'CAPTCHA';
    throw err;
  }
}

async function setAmazonLocation(page, pincode) {
  await page.goto(AMAZON_BASE, { waitUntil: 'domcontentloaded', timeout: config.navTimeoutMs });
  await assertNotBlocked(page);

  try {
    await page.waitForSelector(SEL.locationLink, { timeout: 8000 });

    // Already on the right pincode (cookie remembered)? Skip the popup.
    const current = await page.$eval(SEL.currentLocation, (el) => el.textContent || '').catch(() => '');
    if (current.includes(pincode)) return true;

    await page.click(SEL.locationLink);
    await page.waitForSelector(SEL.zipInput, { visible: true, timeout: 8000 });
    await page.type(SEL.zipInput, pincode, { delay: 80 });
    await page.click(SEL.zipApply);

    const confirmBtn = await page.waitForSelector(SEL.confirm, { visible: true, timeout: 6000 }).catch(() => null);
    if (confirmBtn) await confirmBtn.click().catch(() => {});

    await page.waitForNetworkIdle({ idleTime: 800, timeout: 10000 }).catch(() => {});
    await page.reload({ waitUntil: 'domcontentloaded' });

    const after = await page.$eval(SEL.currentLocation, (el) => el.textContent || '').catch(() => '');
    return after.includes(pincode);
  } catch (err) {
    console.warn(`[amazon:setLocation] failed for ${pincode}: ${err.message}`);
    return false; // non-fatal: search still works, just with Amazon's default location
  }
}

module.exports = { setAmazonLocation, assertNotBlocked, AMAZON_BASE };
