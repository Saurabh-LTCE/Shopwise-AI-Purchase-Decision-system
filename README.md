# ShopWise — Live Scrapers (Zepto + Amazon) and Compare API

Product Retrieval module of ShopWise. Searches Zepto and Amazon.in live (neither
offers a public product API), returns products in one shared schema, and ranks
them across platforms with `/api/compare`.

## Why a headless browser

Zepto is a client-side rendered SPA and Amazon aggressively blocks plain HTTP
clients, so both are scraped with **Puppeteer** (headless Chromium + stealth
plugin). One browser instance is shared; each request uses a fresh tab.

## Setup

```bash
npm install
cp .env.example .env     # PORT, DEFAULT_PINCODE, HEADLESS, CACHE_TTL_SECONDS, NAV_TIMEOUT_MS, MAX_RETRIES
npm start                # http://localhost:5001
```

## Endpoints

| Endpoint | Purpose |
|---|---|
| `GET /health` | Liveness check |
| `GET /api/scrape/zepto?query=&pincode=` | Zepto products |
| `GET /api/scrape/amazon?query=&pincode=` | Amazon.in products (sponsored cards removed) |
| `GET /api/compare?query=&pincode=` | Scrapes all platforms in parallel and recommends the best option |

`/api/compare` options:

| Param | Values | Default |
|---|---|---|
| `platforms` | `zepto,amazon` | all registered |
| `prioritize` | `balanced`, `cheapest`, `fastest`, `trusted` | `balanced` |
| `basis` | `auto`, `unit` (price per 100 g/ml), `pack` (price of one item) | `auto` |
| `budget` | max effective cost in ₹ | none |
| `maxDeliveryMinutes` | e.g. `60`, `1440` | none |
| `minRating` | e.g. `4` | none |
| `limit` | results returned | `5` |

If one platform fails (CAPTCHA, layout change), the request still succeeds with
results from the others, and `platformStatus` reports the failure.

Example:

```bash
curl "http://localhost:5001/api/scrape/amazon?query=amul%20milk&pincode=400001"
curl "http://localhost:5001/api/compare?query=amul%20milk&pincode=400001&prioritize=cheapest"
```

## Shared product schema

Every platform scraper must output this shape, so downstream agents never branch on platform.

```ts
{
  platform: "Zepto" | "Amazon" | ...;
  name: string;  brand: string | null;  image: string | null;
  mrp: number | null;  sellingPrice: number | null;  discountPercent: number;
  quantity: string | null;            // "500 ml"; for Amazon parsed from the title
  inStock: boolean;
  deliveryEtaMinutes: number | null;  // Zepto ~10; Amazon approximated from the delivery date
  deliveryFee: number | null;         // null = not shown on the listing
  freeDeliveryAbove: number | null;   // Amazon "free over ₹499"
  deliveryText: string | null;
  isPrime: boolean;
  rating: number | null;  ratingCount: number | null;
  productUrl: string;  pincode: string;  fetchedAt: string;
}
```

## Project structure

```
server.js
src/
  config.js
  browser/browserManager.js     shared Chromium, stealth, blocks images/fonts
  scraper/
    setLocation.js              Zepto pincode flow
    zeptoScraper.js             search, scroll, extract cards
    setAmazonLocation.js        Amazon "Deliver to" pincode flow + CAPTCHA detection
    amazonScraper.js            search page extraction (server-rendered, no scrolling)
  utils/
    normalize.js                raw fields -> shared schema
    amazonDelivery.js           parses fee / free-over threshold / ETA from delivery text
    units.js                    parses pack sizes -> price per 100 g / ml
  services/platformService.js   fetch + normalize + cache + retry for any platform
  recommend/scoring.js          weighted ranking under hard constraints
  routes/                       zeptoRoutes, amazonRoutes, compareRoutes
scripts/                        testQuery.js, testAmazon.js, testScoring.js
```

## How it works

1. **Location first.** Prices, stock and delivery are pincode-specific on both platforms, so the pincode is set before every search.
2. **Search and extract.** Zepto: type the query, scroll lazy-loaded cards, read `data-testid="product-card"`. Amazon: load `/s?k=`, read `div[data-component-type="s-search-result"]`.
3. **Normalize** to the shared schema, then cache results (default 3 min) and retry transient failures. A CAPTCHA is never retried.
4. **Compare.** Hard filters (in stock, relevance to the query, budget, max delivery time, min rating, comparable unit) then a weighted score of effective cost, delivery speed and trust. Ratings are Bayesian-shrunk, so 5.0 from 3 reviews does not beat 4.5 from 20,000.

## Testing

```bash
node scripts/testScoring.js                                  # offline, no browser
HEADLESS=false node scripts/testQuery.js "milk" 400001       # watch Zepto
HEADLESS=false node scripts/testAmazon.js "amul milk" 400001 # watch Amazon
npm start   # then curl the three endpoints above
```

Check that names and prices are real, `productUrl` opens the same product, a nonsense query returns `count: 0` (not a crash), and a different pincode changes results.

## When something breaks

Empty results usually mean the site changed its markup.

- Run with `HEADLESS=false` and watch where it stalls (location flow is the most fragile step on both sites).
- Inspect in DevTools and update `PRODUCT_CARD` / `SELECTORS` in `zeptoScraper.js` and `setLocation.js`, or `CARD` / `SEL` in `amazonScraper.js` and `setAmazonLocation.js`.
- HTTP 429 with `code: "CAPTCHA"` from Amazon: wait, slow down, or change IP.

## Known limitations

- DOM scraping is fragile and can break when either site redeploys.
- Rate limiting and bot detection are real risks beyond demo scale (would need throttling and proxies).
- Zepto search cards rarely show ratings; Amazon ETA is approximate (about noon of the promised day).
- Delivery fees and platform trust priors in `scoring.js` are placeholder assumptions until the Offer Analysis and Seller Trust agents exist.
- Cross-platform matching is by query relevance and unit price, not true product identity (embeddings are future work).
- Scraping may conflict with site terms. Keep it low-volume and academic, and state this in the report.

## Adding a platform (e.g. Flipkart)

1. Write `src/scraper/<platform>Scraper.js` exporting `search<Platform>(query, pincode)` that returns `{ query, pincode, count, products[] }`.
2. Add one line to `PLATFORMS` in `src/services/platformService.js` and a base URL in `normalize.js`.
3. Optionally add a route file; `/api/compare` picks the platform up automatically.
