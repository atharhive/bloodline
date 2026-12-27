// tests/studies.mjs — renders the phase 4 study stills with headless Chromium.
// Usage: node tests/studies.mjs [base_url] [out_dir]
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const base = process.argv[2] ?? 'http://localhost:8088';
const outDir = process.argv[3] ?? 'docs/evidence/phase4';
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
for (const style of ['plate', 'engraving', 'sonar']) {
  for (const ribs of [45, 29]) {
    await page.goto(`${base}/studies.html?style=${style}&ribs=${ribs}`);
    await page.waitForFunction(() => window.STUDY_READY === true, null, { timeout: 30000 });
    await page.waitForTimeout(250);
    const out = path.join(outDir, `study-${style}-${ribs}.png`);
    await page.screenshot({ path: out });
    console.log(out, fs.statSync(out).size);
  }
}
await browser.close();
