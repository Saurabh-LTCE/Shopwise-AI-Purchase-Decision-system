# ShopWise — Zepto Live Scraper (Product Retrieval Agent, Zepto module)

Searches Zepto live (no public API exists) and returns structured product
data as JSON, in the shared ShopWise product schema so it can be merged with
the Amazon / Blinkit / Instamart scrapers your teammates are building.

## 1. Why a headless browser, not `axios`/`requests`

Zepto is a client-side rendered SPA — the HTML you'd get from a plain HTTP
GET is basically empty; everything is filled in by JavaScript after load.
So we use **Puppeteer** to actually run a (headless) Chromium, wait for the
page to render, and read the DOM. This is standard practice for Zepto,
Blinkit, and Instamart — your teammates will hit the same constraint.

## 2. Setup

```bash
cd zepto-scraper
npm install
cp .env.example .env
npm start
```

Server starts on `http://localhost:5001`.

## 3. Usage

```
GET /api/scrape/zepto?query=<search term>&pincode=<6-digit pincode>
```

Example:
```bash
curl "http://localhost:5001/api/scrape/zepto?query=amul%20milk&pincode=400001"
```

Response:
```json
{
  "platform": "Zepto",
  "query": "amul milk",
  "pincode": "400001",
  "count": 8,
  "cached": false,
  "products": [
    {
      "platform": "Zepto",
      "name": "Amul Taaza Toned Milk",
      "brand": null,
      "image": "https://cdn.zeptonow.com/...",
      "mrp": 33,
      "sellingPrice": 30,
      "discountPercent": 9,
      "quantity": "500 ml",
      "inStock": true,
      "deliveryEtaMinutes": 10,
      "rating": null,
      "ratingCount": null,
      "productUrl": "https://www.zepto.com/pn/amul-taaza/pvid/xxxx",
      "pincode": "400001",
      "fetchedAt": "2026-08-10T10:00:00.000Z"
    }
  ]
}
```

Or test without the server at all:
```bash
node scripts/testQuery.js "maggi noodles" 400001
```

## 4. How it actually works (pipeline)

1. **`browserManager.js`** — launches one headless Chromium for the whole
   process (not per-request — that would be far too slow), with the stealth
   plugin so basic bot-detection heuristics don't flag it, and blocks
   images/fonts/media requests for speed.
2. **`setLocation.js`** — Zepto shows different prices/stock per delivery
   location, so before searching we open the location picker, type the
   pincode, click the first suggested address, and confirm.
3. **`zeptoScraper.js`** — types the query into the search box, waits for
   product cards (`a[data-testid="product-card"]`), auto-scrolls to trigger
   lazy loading until no new cards appear, then extracts name/price/MRP/
   quantity/image/URL/stock from each card.
4. **`normalize.js`** — maps raw scraped fields into the **shared schema**
   (see below) so downstream agents don't care which platform a product
   came from.
5. **`zeptoRoutes.js`** — wraps it as `GET /api/scrape/zepto`, with an
   in-memory cache (default 3 min) so repeated identical searches don't
   re-scrape live every time, and retries once on transient failure.

## 5. The shared schema (agree this with your team)

```ts
{
  platform: string;          // "Zepto" | "Blinkit" | "Amazon" | "Instamart" ...
  name: string;
  brand: string | null;
  image: string | null;
  mrp: number | null;
  sellingPrice: number | null;
  discountPercent: number;
  quantity: string | null;   // e.g. "500 ml", "1 kg"
  inStock: boolean;
  deliveryEtaMinutes: number | null;
  rating: number | null;
  ratingCount: number | null;
  productUrl: string;
  pincode: string;
  fetchedAt: string;         // ISO timestamp
}
```

This is the contract the **Offer Analysis Agent**, **Seller Trust Agent**,
and **Optimization Agent** should consume. Whoever merges the scrapers just
needs to call each platform's `/api/scrape/<platform>?query=...` and
concatenate the `products` arrays — no platform-specific branching needed
downstream.

## 6. When Zepto changes their site and selectors break

This is not an "if" — quick-commerce sites redeploy their frontend often,
and hashed CSS classnames (`css-1x2ab3c`) change on every deploy. That's
why this scraper deliberately avoids CSS classnames and instead:

- Keys off `data-testid` attributes (`product-card`, `address-search-item`)
  which are far more stable because they're used for the site's own
  automated tests.
- Falls back to *pattern matching* inside each card (anything with a `₹` is
  a price, anything matching `\d+\s?(g|kg|ml|l)` is a quantity) rather than
  a fixed DOM path.

If results suddenly come back empty:
1. Set `HEADLESS=false` in `.env` and run `node scripts/testQuery.js "test"`
   to watch the browser and see where it's getting stuck.
2. Open zepto.com in real Chrome DevTools → Elements tab → inspect a product
   card → check whether `data-testid="product-card"` still exists. Update
   `PRODUCT_CARD` in `zeptoScraper.js` if the attribute name changed.
3. Same for the location flow in `setLocation.js` (`SELECTORS` object).

## 7. Known limitations (be upfront about these in your report/viva)

- **No official API** — this is DOM/browser scraping, which is inherently
  more fragile than a documented API and can break when Zepto updates their
  frontend. Mention this as a stated limitation/future-work item.
- **Rate limiting risk** — scraping too fast from one IP can get throttled
  or blocked. The cache layer and single-browser-instance design help, but
  for anything beyond demo/dev scale you'd want request throttling and
  possibly rotating residential proxies (out of scope for a BE project demo).
- **Field coverage** — ratings/reviews aren't reliably present on Zepto's
  search-result cards; they're usually only on the product detail page
  (PDP). If your Review Analysis Agent needs Zepto reviews specifically,
  that's a second scraper (`pvid` product page), not this one.
- **ToS** — scraping is a grey area under most e-commerce ToS. Fine for an
  academic, low-volume, non-commercial demo; call this out explicitly as a
  limitation/ethical consideration in your report rather than ignoring it.

## 8. Suggested next steps for your part of the project

- [ ] Run `npm install` and confirm `node scripts/testQuery.js "milk"` returns real products.
- [ ] Tune `SELECTORS` in `setLocation.js` against the current live site (see §6).
- [ ] Add a `deliveryEtaMinutes` scrape from the actual ETA badge instead of the hardcoded `10`.
- [ ] Wrap this as a Docker service so teammates don't fight Puppeteer/Chromium install issues on their machines.
- [ ] Once your teammate's merge branch exists, point their aggregator at `GET /api/scrape/zepto` and confirm the output matches the shared schema in §5.
