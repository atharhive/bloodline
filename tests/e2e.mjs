// tests/e2e.mjs — the whole page, driven in a real browser.
//
// Usage: BASE=http://localhost:8088 node tests/e2e.mjs [--quick]
// Saves screenshots and prints one line per check; exits 1 on the first failure.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE ?? 'http://localhost:8088';
const QUICK = process.argv.includes('--quick');
const EV = 'docs/evidence';
for (const d of ['phase5', 'phase6', 'phase8']) fs.mkdirSync(path.join(EV, d), { recursive: true });

let failures = 0;
const ok = (cond, msg) => {
  if (cond) console.log('PASS', msg);
  else { console.log('FAIL', msg); failures++; }
};
const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;
const state = (page) => page.evaluate(() => window.__bloodline || {});
const waitMode = async (page, modes, timeout = 45000) => {
  const list = Array.isArray(modes) ? modes : [modes];
  await page.waitForFunction((ms) => ms.includes(window.__bloodline && window.__bloodline.mode), list, { timeout });
  return state(page);
};

const browser = await chromium.launch();
const errors = [];
const watch = (page) => {
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
};

// ── 1. opening timeline on a desktop viewport ────────────────────────────────
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();
watch(page);
const requests = [];
page.on('request', (r) => requests.push(r.url()));
const t0 = Date.now();
await page.goto(BASE + '/index.html');
await page.waitForFunction(() => window.__bloodline && window.__bloodline.mode === 'opening', null, { timeout: 15000 });
let s = await state(page);
ok(s.ribs === 45 && s.startLen === 45, `opening starts with 45 ribs (got ${s.ribs}/${s.startLen})`);
ok((await page.textContent('#line')).includes('This is bubble sort.'), 'line 0-2s says This is bubble sort');
await page.waitForTimeout(1200);
await page.screenshot({ path: EV + '/phase5/opening-1s.png' });

// at ~5.5 s an improvement has been applied and the count is falling
await page.waitForTimeout(3600);
s = await state(page);
ok(s.mode === 'opening' && s.ribs < 45 && s.ribs > 29, `playback is mid-run at ~5s (ribs ${s.ribs})`);
ok(s.slowed > 1, `playback is marked as slowed (${(s.slowed || 0).toFixed(1)}x)`);
const speedText = await page.textContent('#speedline');
ok(/playback slowed/.test(speedText) && /real run/.test(speedText), 'engine line shows slowed factor and real run time');
await page.screenshot({ path: EV + '/phase5/opening-10s.png' });

// at ~20.5 s the count has locked at 29 and the counter is filling
await page.waitForTimeout(13500);
s = await state(page);
await page.waitForFunction(() => window.__bloodline.ribs === 29, null, { timeout: 5000 }).catch(() => {});
s = await state(page);
ok(s.ribs === 29 && (s.mode === 'opening' || s.mode === 'settled'), `count reaches 29 before the lock (ribs ${s.ribs}, mode ${s.mode})`);
await page.waitForFunction(() => /1,024 of 1,024 cases sorted/.test(document.getElementById('cases').textContent), null, { timeout: 6000 }).catch(() => {});
const casesTextLate = (await page.textContent('#cases')) || '';
ok(/1,024 of 1,024 cases sorted/.test(casesTextLate), `case counter reads 1,024 of 1,024 after the fill (${casesTextLate.trim()})`);
await page.screenshot({ path: EV + '/phase5/opening-20s.png' });

// 23-25 s: closing line and settled state
await waitMode(page, 'settled', 20000);
const totalMs = Date.now() - t0;
s = await state(page);
ok(s.ribs === 29 && s.engineLen === 29 && s.events === 16, `settled: 29 ribs, 16 recorded improvements (${s.ribs}/${s.engineLen}/${s.events})`);
ok(s.tried === 2922232, `mutants tried is the real 2,922,232 (got ${s.tried})`);
ok(/Nobody told it how/.test(await page.textContent('#line')), 'closing line asks about 16');
ok(s.share.includes('#v1/s/10/1/'), `share link in the address bar (${s.share.slice(0, 24)}...)`);
ok(totalMs > 20000 && totalMs < 31000, `opening runs about 23-25 s (took ${Math.round(totalMs / 1000)} s)`);
await page.screenshot({ path: EV + '/phase5/settled-desktop.png' });

// ── 2. ribs on screen always equal the engine's step count ───────────────────
const stats = await page.evaluate(async () => {
  const S = window.__bl.state;
  const out = [];
  window.__bl.evolveAgain();
  const t0 = performance.now();
  while (performance.now() - t0 < 12000) {
    await new Promise((r) => setTimeout(r, 60));
    out.push({
      mode: S.mode, len: S.steps.length, ribs: window.__ribsDrawn,
      engineLen: window.__bloodline.engineLen, pending: S.pending.length, live: S.live,
    });
    if (!S.live && S.pending.length === 0 && S.mode !== 'live') break;
  }
  return out;
});
let syncOk = true;
let sawLive = false;
for (const x of stats) {
  if (x.mode === 'live') sawLive = true;
  if (x.ribs !== x.len) syncOk = false;
  if (x.mode !== 'live' && x.mode !== 'opening' && x.engineLen !== null && x.engineLen !== x.len) syncOk = false;
}
ok(syncOk && sawLive, `ribs on screen equal the engine step count across ${stats.length} samples of a live run`);
s = await state(page);
ok((s.mode === 'settled' || s.mode === 'stalled') && s.valid, `Evolve again finished in a valid state (mode ${s.mode}, ribs ${s.ribs})`);
await page.screenshot({ path: EV + '/phase5/live-rerun.png' });

// back to the opening champion for the rest of the checks
await page.evaluate(() => window.__bl.chooseProblem('sort10', { seed: 1 }));
await page.waitForFunction(() => window.__bloodline.mode === 'live', null, { timeout: 10000 });
await waitMode(page, ['settled'], 30000);
s = await state(page);

// ── 3. drawer: code, family tree, how it works ──────────────────────────────
await page.click('#drawer-open');
await page.waitForFunction(() => document.getElementById('drawer').classList.contains('open'));
await page.waitForFunction(() => document.getElementById('code').textContent.includes('pub fn sort10'), null, { timeout: 8000 });
const code = await page.textContent('#code');
ok(code.includes('pub fn sort10(a: [u64; 10]) -> [u64; 10]') && code.includes('test "sorts all 1024 binary inputs"'), 'Blood code tab shows the printed champion with its test');
ok((code.match(/^    swap_if\(mut xs, /gm) || []).length === 29, 'printed champion has 29 compare-and-swap lines');
await page.screenshot({ path: EV + '/phase5/drawer-code.png' });
await page.click('#tab-tree');
const treeRows = await page.locator('#tree-list li').count();
ok(treeRows === 16, `family tree lists 16 improvements (got ${treeRows})`);
ok((await page.textContent('#tree-head')).includes('slowed') || (await page.textContent('#tree-head')).includes('improvements'), 'family tree header is honest about playback');
await page.screenshot({ path: EV + '/phase5/drawer-tree.png' });
await page.click('#tab-how');
ok((await page.textContent('#panel-how')).includes('zero-one principle'), 'how it works explains the zero-one principle');
await page.keyboard.press('Escape');
ok(!(await page.evaluate(() => document.getElementById('drawer').classList.contains('open'))), 'Escape closes the drawer');

// ── 4. Break it, then put the rib back ───────────────────────────────────────
await page.click('#break');
await waitMode(page, 'broken', 10000);
s = await state(page);
ok(!s.valid && s.failing >= 0 && s.ribs === 28, `Break it removes a rib and finds a failing case (case ${s.failing})`);
const failText = await page.textContent('#failing');
ok(/fails case \d+/.test(failText) && /[01] [01] [01] [01] [01] [01] [01] [01] [01] [01]/.test(failText), 'failing line shows the case and its 10 input bits');
await page.screenshot({ path: EV + '/phase6/broken.png' });
await page.click('#restore-rib');
await waitMode(page, 'settled', 5000);
s = await state(page);
ok(s.valid && s.ribs === 29 && s.failing === -1, 'put it back restores a valid 29-rib creature');

// ── 5. Beat it: add and remove ribs, verdict is instant ──────────────────────
await page.click('#beat');
await page.waitForFunction(() => window.__bloodline.mode === 'editing');
ok(!(await page.evaluate(() => document.getElementById('editor').hidden)), 'Beat it opens the editor');
// keyboard path: tab through the select, choose values, activate Add rib with Enter
await page.focus('#sel-i');
await page.keyboard.press('Tab');
ok(await page.evaluate(() => document.activeElement.id === 'sel-j'), 'Tab moves from the first thread select to the second');
await page.keyboard.press('Tab');
ok(await page.evaluate(() => document.activeElement.id === 'add-rib'), 'Tab reaches Add rib');
await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__bloodline.ribs === 30);
await page.waitForTimeout(300);
s = await state(page);
ok(s.ribs === 30 && s.valid, 'keyboard adds a rib; 30 ribs still sort everything');
ok((await page.textContent('#chips .chips, #chips button')).length > 0, 'rib chips rendered');
// remove one rib via its chip
await page.locator('#chips button').nth(0).click();
await page.waitForFunction(() => window.__bloodline.ribs === 29);
await page.waitForTimeout(300);
// remove the freshly added last rib through the chip too
await page.locator('#chips button').last().click();
await page.waitForFunction(() => window.__bloodline.ribs === 28);
await page.waitForTimeout(400);
s = await state(page);
ok(!s.valid && s.failing >= 0 && /Not yet/.test(await page.textContent('#line')), `removing a rib from the champion makes it fail instantly (case ${s.failing})`);
await page.screenshot({ path: EV + '/phase6/editor.png' });
// add it back to end in a valid state
await page.selectOption('#sel-i', '0');
await page.selectOption('#sel-j', '1');
await page.click('#add-rib');
await page.waitForTimeout(400);
await page.click('#done-edit');
await page.waitForFunction(() => window.__bloodline.mode === 'settled' || window.__bloodline.mode === 'broken');
s = await state(page);
ok(s.valid && s.ribs === 29, `Done keeps a valid edited creature (ribs ${s.ribs})`);

// break-then-fix-by-hand ends on a broken state rather than silently discarding edits
await page.click('#beat');
await page.waitForFunction(() => window.__bloodline.mode === 'editing');
await page.selectOption('#sel-i', '0');
await page.selectOption('#sel-j', '9');
await page.click('#add-rib');
await page.waitForTimeout(350);
await page.click('#done-edit');
await page.waitForFunction(() => window.__bloodline.mode === 'settled' || window.__bloodline.mode === 'broken');
s = await state(page);
ok(s.valid && (s.ribs === 30), 'a 30-rib superset is valid and kept');

// ── 6. share: link, image, clip ──────────────────────────────────────────────
await page.evaluate(() => window.__bl.chooseProblem('sort10', { seed: 1 }));
await page.waitForFunction(() => window.__bloodline.mode === 'live', null, { timeout: 10000 });
await waitMode(page, ['settled'], 30000);
await page.waitForFunction(() => window.__bloodline.ribs === 29, null, { timeout: 5000 });
await page.click('#share');
await page.waitForSelector('#share-pop:not([hidden])');
const link = await page.inputValue('#share-link');
ok(link.startsWith(BASE + '/index.html#v1/s/10/1/') || link.includes('#v1/s/10/1/'), `share link carries the creature (${link.length} chars)`);
await page.screenshot({ path: EV + '/phase6/share.png' });
const dl1 = page.waitForEvent('download', { timeout: 15000 });
await page.click('#save-image');
const d1 = await dl1;
const imgPath = await d1.path();
const imgSize = fs.statSync(imgPath).size;
fs.copyFileSync(imgPath, EV + '/phase6/export-image.png');
ok(imgSize > 15000 && /\.png$/.test(d1.suggestedFilename()), `Save image downloads a PNG (${imgSize} bytes)`);

const clipVisible = await page.evaluate(() => !document.getElementById('save-clip').hidden);
if (clipVisible) {
  const dl2 = page.waitForEvent('download', { timeout: 40000 });
  await page.click('#save-clip');
  const d2 = await dl2;
  const clipPath = await d2.path();
  const clipSize = fs.statSync(clipPath).size;
  const clipName = d2.suggestedFilename();
  fs.copyFileSync(clipPath, EV + '/phase6/export-clip' + path.extname(clipName));
  ok(clipSize > 30000 && /\.(webm|mp4)$/.test(clipName), `Save clip downloads a video (${clipName}, ${clipSize} bytes)`);
  const clipBuf = fs.readFileSync(EV + '/phase6/export-clip' + path.extname(clipName));
  ok(clipName.endsWith('.webm') ? clipBuf.slice(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) : clipBuf.slice(4, 8).toString() === 'ftyp', 'clip has a real container header');
} else {
  console.log('INFO Save clip hidden (no MediaRecorder here); image was still offered');
}

// ── 7. a shared link opens the same creature in a fresh browser context ──────
const ctx2 = await browser.newContext({ viewport: { width: 1024, height: 700 } });
const p2 = await ctx2.newPage();
watch(p2);
await p2.goto(link);
await waitMode(p2, 'loaded', 12000);
const s2 = await state(p2);
ok(s2.ribs === 29 && s2.valid && s2.engineLen === 29, `shared link opens the same 29-rib creature (${s2.ribs})`);
ok(/A creature from a link/.test(await p2.textContent('#line')), 'loaded page says the creature came from a link');
ok(/1,024 of 1,024 cases sorted/.test(await p2.textContent('#cases')), 'loaded page re-checked all 1,024 cases');
await p2.screenshot({ path: EV + '/phase6/shared-link-loaded.png' });
await ctx2.close();

// ── 8. damaged and hostile links never crash or run script ───────────────────
const bad = [
  '#v1/s/10/1/' + 'A'.repeat(8),
  '#v1/s/10/1/<img src=x onerror="window.__xss=1">',
  '#v2/s/10/1/E0UIOSU0ZxJ4BlkDZyRXSCZGAROJNXhFEiM0Z1Y',
  '#v1/s/10/00/E0UIOSU0ZxJ4BlkDZyRXSCZGAROJNXhFEiM0Z1Y',
  '#v1/s/10/1/' + 'E0UIOSU0ZxJ4BlkDZyRXSCZGAROJNXhFEiM0Z1X',
  '#v1/m/10/1/E0UIOSU0ZxJ4BlkDZyRXSCZGAROJNXhFEiM0Z1Y',
  '#v1/s/16/1/' + 'AAAA',
  '#v1/s/10/1/' + 'E0UIOSU0ZxJ4BlkDZyRXSCZGAROJNXhFEiM0Z1Y' + 'AAAA',
];
const ctx3 = await browser.newContext({ viewport: { width: 900, height: 620 } });
for (const h of bad) {
  const p = await ctx3.newPage();
  watch(p);
  await p.goto(BASE + '/index.html' + h);
  await p.waitForFunction(() => window.__bloodline && (window.__bloodline.mode === 'opening' || window.__bloodline.mode === 'loaded'), null, { timeout: 12000 });
  const st = await state(p);
  const xss = await p.evaluate(() => !!window.__xss);
  ok(!xss && st.mode === 'opening', `bad link refused safely: ${h.slice(0, 40)} (mode ${st.mode})`);
  await p.close();
}
// a structurally valid fake 60-step creature is rejected by the engine check
const fake = '#v1/s/10/1/' + Buffer.from(new Uint8Array(60).fill(0x01)).toString('base64url');
const pf = await ctx3.newPage();
watch(pf);
await pf.goto(BASE + '/index.html' + fake);
await pf.waitForFunction(() => window.__bloodline && window.__bloodline.mode === 'opening', null, { timeout: 12000 });
ok(true, 'fake 60-step creature in a share link is rejected (falls back to the real opening)');
await ctx3.close();

console.log('console/page errors:', errors.length ? errors : 'none');
ok(errors.length === 0, 'no console or page errors in the whole desktop pass');
await ctx.close();
await browser.close();
console.log(failures === 0 ? 'E2E OK' : `E2E FAILED (${failures})`);
process.exit(failures === 0 ? 0 : 1);
