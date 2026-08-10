const express = require('express');
const cors = require('cors');
const config = require('./src/config');
const zeptoRoutes = require('./src/routes/zeptoRoutes');
const { closeBrowser } = require('./src/browser/browserManager');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'zepto-scraper' }));
app.use('/api/scrape', zeptoRoutes);

const server = app.listen(config.port, () => {
  console.log(`Zepto scraper running on http://localhost:${config.port}`);
  console.log(`Try: http://localhost:${config.port}/api/scrape/zepto?query=milk&pincode=400001`);
});

// Clean shutdown - don't leave a headless Chrome process orphaned.
async function shutdown() {
  console.log('\nShutting down...');
  await closeBrowser();
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
