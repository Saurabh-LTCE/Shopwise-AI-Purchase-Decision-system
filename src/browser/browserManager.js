/**
 * Keeps ONE Chromium instance alive for the whole server process and hands
 * out fresh tabs (pages) per request. Launching a full browser per request
 * is what kills scraper performance - opening a new tab is cheap, launching
 * Chromium is not.
 */
const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
const config = require('../config');

puppeteer.use(StealthPlugin());

let browserInstance = null;

async function getBrowser() {
  if (browserInstance && browserInstance.isConnected()) {
    return browserInstance;
  }

  browserInstance = await puppeteer.launch({
    headless: config.headless ? 'new' : false,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-accelerated-2d-canvas',
      '--disable-gpu',
      '--window-size=1366,768',
      // Real geolocation timezone/locale so the site doesn't get suspicious
      '--lang=en-IN,en',
    ],
    defaultViewport: { width: 1366, height: 768 },
  });

  browserInstance.on('disconnected', () => {
    browserInstance = null;
  });

  return browserInstance;
}

async function newPage() {
  const browser = await getBrowser();
  const page = await browser.newPage();

  await page.setUserAgent(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
    '(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
  );
  await page.setExtraHTTPHeaders({ 'Accept-Language': 'en-IN,en;q=0.9' });

  // Block heavy assets we don't need - big speed win on a media-heavy site.
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const blockedTypes = ['image', 'media', 'font'];
    if (blockedTypes.includes(req.resourceType())) {
      req.abort();
    } else {
      req.continue();
    }
  });

  return page;
}

async function closeBrowser() {
  if (browserInstance) {
    await browserInstance.close();
    browserInstance = null;
  }
}

module.exports = { getBrowser, newPage, closeBrowser };
