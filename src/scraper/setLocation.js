/**
 * Zepto (like every quick-commerce app) shows prices, stock and delivery ETA
 * that are specific to a delivery location. If you skip this step you'll
 * either get a location prompt blocking the page, or stale/default data.
 *
 * Flow: open site -> click the location bar -> type pincode/area ->
 * click the first suggested address -> click "Confirm"/"Confirm & Continue".
 *
 * NOTE: Zepto changes their onboarding modal copy/layout occasionally.
 * If this breaks, re-inspect via DevTools (see README "When selectors break").
 */
const config = require('../config');

const SELECTORS = {
  // The pill/button in the header that opens the location picker
  locationTrigger: '[data-testid="user-address"], [data-testid="location-bar"], header button',
  // The text input inside the location picker modal
  locationInput: 'input[placeholder*="location" i], input[placeholder*="area" i], input[placeholder*="search" i]',
  // Suggested address rows returned as you type
  addressSuggestion: '[data-testid="address-search-item"]',
  // Final confirm button after picking a suggestion
  confirmButton: 'button[aria-label*="Confirm" i]',
};

async function setLocation(page, pincode) {
  await page.goto(config.zeptoBaseUrl, {
    waitUntil: 'domcontentloaded',
    timeout: config.navTimeoutMs,
  });

  try {
    // If a location modal is already open on load, this resolves immediately.
    // Otherwise, click whatever location trigger is visible in the header.
    const trigger = await page.$(SELECTORS.locationTrigger);
    if (trigger) {
      await trigger.click().catch(() => {});
    }

    await page.waitForSelector(SELECTORS.locationInput, { timeout: 8000 });
    await page.type(SELECTORS.locationInput, pincode, { delay: 80 });

    await page.waitForSelector(SELECTORS.addressSuggestion, { timeout: 8000 });
    await page.click(SELECTORS.addressSuggestion);

    // Some flows show a second "confirm this pin on map" step, some don't.
    const confirmBtn = await page.waitForSelector(SELECTORS.confirmButton, {
      timeout: 6000,
    }).catch(() => null);
    if (confirmBtn) {
      await confirmBtn.click();
    }

    // Let the store/catalog reload for the new location.
    await page.waitForNetworkIdle({ idleTime: 800, timeout: 10000 }).catch(() => {});
    return true;
  } catch (err) {
    // Non-fatal: some sessions remember the last location (cookie) and skip
    // the modal entirely, which is fine - we just continue to search.
    console.warn(`[setLocation] location flow skipped/failed for ${pincode}:`, err.message);
    return false;
  }
}

module.exports = { setLocation, SELECTORS };
