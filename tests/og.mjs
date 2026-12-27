// tests/og.mjs — renders web/og.jpg (1200x630) with headless Chromium.
// Usage: node tests/og.mjs [base_url]
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://localhost:8088';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.goto(`${base}/og.html`);
await page.waitForFunction(() => window.OG_READY === true, null, { timeout: 20000 });
await page.waitForTimeout(200);
await page.screenshot({ path: 'web/og.jpg', type: 'jpeg', quality: 88 });
await browser.close();
console.log('web/og.jpg written');
