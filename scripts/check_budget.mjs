// scripts/check_budget.mjs — first-load weight, gzip -9, under 300 KB.
// Usage: node scripts/check_budget.mjs
import fs from 'node:fs';
import zlib from 'node:zlib';

const LIMIT = 300 * 1024;
const first = [
  'web/index.html', 'web/style.css', 'web/app.js', 'web/creature.js', 'web/engine.js',
  'web/shares.js', 'web/recorded.js', 'web/worker.js', 'web/wasm/bloodline-5a314a66.wasm',
  'web/fonts/instrument-serif-latin.woff2', 'web/fonts/ibm-plex-mono-400-latin.woff2',
  'web/fonts/ibm-plex-mono-500-latin.woff2', 'web/favicon.svg',
];
let total = 0;
const rows = [];
for (const f of first) {
  const buf = fs.readFileSync(f);
  const gz = zlib.gzipSync(buf, { level: 9 }).length;
  total += gz;
  rows.push([f.replace(/^web\//, ''), buf.length, gz]);
}
for (const [name, raw, gz] of rows) console.log(name.padEnd(42), String(raw).padStart(8), 'raw', String(gz).padStart(7), 'gzip');
console.log('-'.repeat(70));
console.log(`first load total: ${total} bytes gzip (${(total / 1024).toFixed(1)} KB), limit ${(LIMIT / 1024).toFixed(0)} KB`);
const og = fs.statSync('web/og.jpg').size;
console.log(`og.jpg (crawlers only, not part of first load): ${og} bytes`);
if (process.argv.includes('--json')) console.log(JSON.stringify({ total, limit: LIMIT, rows }));
if (total > LIMIT) { console.log('BUDGET FAILED'); process.exit(1); }
console.log('BUDGET OK');
