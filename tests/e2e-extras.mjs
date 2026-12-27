// tests/e2e-extras.mjs — the second browser pass: 360 px phone, keyboard drag,
// touch taps, sort 16, median 9, reduced motion, frame rate, worker death,
// WebAssembly blocked, and the "only static files" network check.
//
// Usage: BASE=http://localhost:8088 node tests/e2e-extras.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE ?? 'http://localhost:8088';
const EV = 'docs/evidence';
for (const d of ['phase5', 'phase6', 'phase8']) fs.mkdirSync(path.join(EV, d), { recursive: true });
let failures = 0;
const ok = (cond, msg) => { if (cond) console.log('PASS', msg); else { console.log('FAIL', msg); failures++; } };
const state = (page) => page.evaluate(() => window.__bloodline || {});
const waitMode = async (page, modes, timeout = 45000) => {
  const list = Array.isArray(modes) ? modes : [modes];
  await page.waitForFunction((ms) => ms.includes(window.__bloodline && window.__bloodline.mode), list, { timeout });
  return state(page);
};
const skipOpening = async (page) => {
  await page.waitForFunction(() => window.__bloodline && window.__bloodline.mode === 'opening', null, { timeout: 15000 });
  await page.evaluate(() => window.__bl.finishOpening());
  await page.waitForFunction(() => window.__bloodline.mode === 'settled', null, { timeout: 8000 });
};

const browser = await chromium.launch();
const errors = [];
const watch = (page) => {
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
};

// ── A. sort 16 live with a stop button, median 9, back to sort 10 ────────────
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage(); watch(page);
  const reqs = [];
  page.on('request', (r) => reqs.push(r.url()));
  await page.goto(BASE + '/index.html');
  await skipOpening(page);
  await page.click('[data-problem="sort16"]');
  await waitMode(page, 'live', 10000);
  await page.waitForFunction(() => window.__bloodline && window.__bloodline.n === 16 && window.__bloodline.target === 60, null, { timeout: 10000 });
  let s = await state(page);
  ok(s.n === 16 && s.ribs <= 120 && s.ribs >= 100 && s.target === 60, `sort 16 starts live near 120 ribs with target 60 (${s.ribs}/${s.target})`);
  ok(!(await page.isHidden('#stop')), 'Stop button is visible during sort 16');
  await page.waitForFunction(() => window.__bloodline.engineLen < 120, null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1500);
  s = await state(page);
  ok(s.ribs < 120 && s.valid, `sort 16 is improving live under the stop button (ribs ${s.ribs})`);
  await page.screenshot({ path: EV + '/phase5/sort16-live.png' });
  await page.click('#stop');
  await waitMode(page, 'settled', 8000);
  s = await state(page);
  ok(s.valid && s.target === 60 && /Stopped at/.test(await page.textContent('#line')), `Stop settles at ${s.ribs} ribs, valid: ${s.valid}`);
  // median 9
  await page.click('[data-problem="median9"]');
  await page.waitForFunction(() => window.__bloodline && window.__bloodline.n === 9 && ['settled', 'stalled'].includes(window.__bloodline.mode), null, { timeout: 20000 });
  await page.waitForFunction(() => window.__bloodline.ribs === 19, null, { timeout: 5000 }).catch(() => {});
  s = await state(page);
  ok(s.n === 9 && s.ribs === 19 && s.target === 19 && s.valid, `median 9 reaches the proven 19 (${s.ribs}/${s.target})`);
  ok(/512 of 512 cases median correct/.test(await page.textContent('#cases')), 'median counter reads 512 of 512 cases median correct');
  await page.screenshot({ path: EV + '/phase5/median9-settled.png' });
  // only same-origin static files were fetched
  const external = reqs.filter((u) => !u.startsWith(BASE) && !u.startsWith('blob:') && !u.startsWith('data:'));
  ok(external.length === 0, `no external requests during the session (${external.length} found)`);
  const kinds = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.initiatorType));
  ok(kinds.every((k) => ['script', 'link', 'fetch', 'img', 'other', 'css'].includes(k)), `resource types are static only: ${[...new Set(kinds)].join(', ')}`);
  fs.writeFileSync(EV + '/phase8/network.txt', 'Requests on a full session:\n' + reqs.join('\n') + '\n');

  // back to sort 10 (live) and wait until settled or stalled
  await page.click('[data-problem="sort10"]');
  await page.waitForFunction(() => window.__bloodline && window.__bloodline.n === 10 && window.__bloodline.mode === 'live', null, { timeout: 10000 });
  await page.waitForFunction(() => window.__bloodline && window.__bloodline.n === 10 && ['settled', 'stalled'].includes(window.__bloodline.mode), null, { timeout: 30000 });
  s = await state(page);
  ok(s.valid && (s.ribs === 29 || s.mode === 'stalled'), `back to sort 10 ends valid (${s.ribs} ribs, ${s.mode})`);

  // ── B. frame rate on the laptop and under 4x CPU slowdown ────────────────
  await page.evaluate(() => window.__bl.chooseProblem('sort10', { seed: 1 }));
  await page.waitForFunction(() => window.__bloodline.mode === 'live', null, { timeout: 10000 });
  await waitMode(page, ['settled'], 30000);
  await page.waitForFunction(() => window.__bloodline.ribs === 29, null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(2500);
  const fpsLaptop = (await state(page)).fps;
  ok(fpsLaptop >= 55, `frame rate on the desktop build: ${fpsLaptop} fps (>= 55)`);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.waitForTimeout(4000);
  const fpsSlow = (await state(page)).fps;
  ok(fpsSlow >= 30, `frame rate with 4x CPU slowdown (mid-range phone stand-in): ${fpsSlow} fps (>= 30)`);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  fs.writeFileSync(EV + '/phase5/fps.txt',
    `2026-12-27, Chromium headless 161 on a 2-core cloud x86-64 machine, 1280x800, settled 29-rib creature.\n` +
    `rAF-measured desktop fps: ${fpsLaptop}\nfps with CDP Emulation.setCPUThrottlingRate(4): ${fpsSlow}\n` +
    `The 4x figure is a stand-in for a mid-range phone, not a phone measurement.\n`);
  await ctx.close();
}

// ── C. 360 px phone, touch, pointer editing, drawer ──────────────────────────
{
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage(); watch(page);
  await page.goto(BASE + '/index.html');
  await page.waitForFunction(() => window.__bloodline && window.__bloodline.mode === 'opening', null, { timeout: 15000 });
  await page.waitForTimeout(900);
  const layout = await page.evaluate(() => ({
    sw: document.scrollingElement.scrollWidth, iw: window.innerWidth,
    sw2: document.body.scrollWidth, cw: document.getElementById('stage').width,
  }));
  ok(layout.sw <= layout.iw + 1 && layout.sw2 <= layout.iw + 1, `no horizontal overflow at 360 px (${layout.sw}/${layout.sw2} <= ${layout.iw})`);
  const heights = await page.evaluate(() => [...document.querySelectorAll('.controls button')].filter((b) => !b.hidden).map((b) => Math.round(b.getBoundingClientRect().height)));
  ok(heights.every((h) => h >= 40), `every visible control is at least 40 px tall on the phone (${heights.join(',')})`);
  await page.screenshot({ path: EV + '/phase5/mobile-opening.png' });
  await page.evaluate(() => window.__bl.finishOpening());
  await page.waitForFunction(() => window.__bloodline.mode === 'settled', null, { timeout: 8000 });
  await page.waitForFunction(() => window.__bloodline.ribs === 29, null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(600);
  await page.screenshot({ path: EV + '/phase5/mobile-settled.png' });

  // tap editor: add a rib with the buttons, then remove it by tapping its chip
  await page.tap('#beat');
  await page.waitForFunction(() => window.__bloodline.mode === 'editing');
  const before = (await state(page)).ribs;
  await page.tap('#add-rib');
  await page.waitForFunction((n) => window.__bloodline.ribs === n + 1, before, { timeout: 4000 });
  await page.tap('#chips button');
  await page.waitForFunction((n) => window.__bloodline.ribs === n, before, { timeout: 4000 });
  ok(true, 'touch adds a rib with the editor button and removes it with a chip tap');
  await page.screenshot({ path: EV + '/phase6/mobile-editor.png' });
  await page.tap('#done-edit');
  await waitMode(page, ['settled', 'broken'], 5000);

  await page.tap('#drawer-open');
  await page.waitForFunction(() => document.getElementById('drawer').classList.contains('open'));
  await page.waitForFunction(() => document.getElementById('code').textContent.includes('pub fn sort10'), null, { timeout: 8000 });
  const drawerW = await page.evaluate(() => document.getElementById('drawer').getBoundingClientRect().width);
  ok(drawerW <= 360 && drawerW >= 300, `drawer fits the 360 px screen (${Math.round(drawerW)} px)`);
  await page.screenshot({ path: EV + '/phase5/mobile-drawer.png' });
  await page.tap('#drawer-close');
  await ctx.close();
}

// ── D. pointer drag on the canvas adds a rib; tapping a rib removes it ───────
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage(); watch(page);
  await page.goto(BASE + '/index.html');
  await skipOpening(page);
  await page.click('#beat');
  await page.waitForFunction(() => window.__bloodline.mode === 'editing');
  const geom = await page.evaluate(() => ({ x: window.innerWidth * 0.6, y0: window.__blThreadY(0, window.innerWidth * 0.6), y9: window.__blThreadY(9, window.innerWidth * 0.6) }));
  const before = (await state(page)).ribs;
  await page.mouse.move(geom.x, geom.y0);
  await page.mouse.down();
  await page.mouse.move(geom.x, geom.y0 + 30, { steps: 4 });
  await page.mouse.move(geom.x, geom.y9, { steps: 12 });
  await page.mouse.up();
  await page.waitForFunction((n) => window.__bloodline.ribs === n + 1, before, { timeout: 4000 }).catch(() => {});
  let s = await state(page);
  ok(s.ribs === before + 1, `dragging between two threads adds a rib (${before} -> ${s.ribs})`);
  await page.waitForTimeout(400);
  const rib = await page.evaluate(() => window.__blRibPoint(0));
  await page.mouse.click(rib.x, rib.y);
  await page.waitForFunction((n) => window.__bloodline.ribs === n, before, { timeout: 4000 }).catch(() => {});
  s = await state(page);
  ok(s.ribs === before, `tapping a rib removes it (back to ${s.ribs})`);
  await page.screenshot({ path: EV + '/phase6/editor-drag.png' });
  await page.click('#done-edit');
  await waitMode(page, ['settled', 'broken'], 5000);
  await ctx.close();
}

// ── E. reduced motion: steps instead of animation ────────────────────────────
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage(); watch(page);
  await page.goto(BASE + '/index.html');
  await page.waitForFunction(() => window.__bloodline && window.__bloodline.mode === 'opening', null, { timeout: 15000 });
  await page.waitForFunction(() => window.__bloodline.mode === 'settled', null, { timeout: 8000 });
  const s = await state(page);
  const snaps = await page.evaluate(() => window.__bl.vis.snaps.length);
  ok(s.ribs === 29 && s.events === 16 && snaps === 0, `reduced motion jumps to the finished 29-rib state without snap animations (${s.ribs}/${s.events}/${snaps})`);
  ok(/1,024 of 1,024 cases sorted/.test(await page.textContent('#cases')), 'reduced motion shows the completed case counter');
  await page.screenshot({ path: EV + '/phase5/reduced-motion.png' });
  await ctx.close();
}

// ── F. worker death: the page notices and offers a restart ───────────────────
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage(); watch(page);
  await page.goto(BASE + '/index.html');
  await skipOpening(page);
  await page.click('[data-problem="sort16"]');
  await waitMode(page, 'live', 10000);
  await page.waitForFunction(() => window.__bloodline && window.__bloodline.n === 16 && window.__bloodline.target === 60, null, { timeout: 10000 }).catch(() => {});
  const ribsBefore = (await state(page)).ribs;
  await page.evaluate(() => window.__bl.client.worker.terminate());
  await page.waitForSelector('#restart-bar:not([hidden])', { timeout: 6000 });
  ok(true, 'a silent worker is noticed within the watchdog window and a restart is offered');
  await page.screenshot({ path: EV + '/phase8/worker-restart.png' });
  await page.click('#restart');
  await page.waitForFunction(() => ['loaded', 'live', 'settled'].includes(window.__bloodline.mode), null, { timeout: 12000 });
  await page.waitForTimeout(500);
  const s = await state(page);
  ok(s.ribs >= 1 && s.valid && s.ribs <= ribsBefore, `restart brings the creature back valid (${s.ribs} ribs, mode ${s.mode})`);
  await ctx.close();
}

// ── G. WebAssembly blocked: explain the problem and show a recorded run ──────
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => {
    try { Object.defineProperty(window, 'WebAssembly', { value: undefined, configurable: true }); } catch (e) { /* ignore */ }
  });
  const page = await ctx.newPage(); watch(page);
  await page.goto(BASE + '/index.html');
  await page.waitForFunction(() => !document.getElementById('fallback').hidden, null, { timeout: 10000 });
  const txt = await page.textContent('#fallback');
  ok(/needs WebAssembly/.test(txt) && /recorded run/i.test(txt), 'blocked WebAssembly shows an explanation and a recorded run label');
  const s = await state(page);
  ok(s.mode === 'fallback' && s.ribs === 29, `fallback page draws the recorded 29-rib creature (${s.ribs})`);
  await page.waitForTimeout(800);
  await page.screenshot({ path: EV + '/phase8/wasm-blocked.png' });
  await ctx.close();
}


// ── H. tap to scramble the input, a failed-mutant ghost, no-video browsers, slow 4G ──
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage(); watch(page);
  await page.goto(BASE + '/index.html');
  await skipOpening(page);
  await page.waitForFunction(() => window.__bloodline.ribs === 29, null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(400);
  const before = await page.evaluate(() => JSON.stringify(window.__bl.state.beads));
  await page.mouse.click(640, 300);
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => JSON.stringify(window.__bl.state.beads));
  ok(before !== after && (await state(page)).valid, 'tapping the creature scrambles the bead input and the creature stays valid');
  await page.waitForFunction(() => (window.__bl.state.ghostCount || 0) >= 1, null, { timeout: 8000 }).catch(() => {});
  const ghosts = await page.evaluate(() => window.__bl.state.ghostCount || 0);
  ok(ghosts >= 1, `a failed mutant (one rib removed, refused by the check) flashes as a ghost (${ghosts} seen)`);
  await page.screenshot({ path: EV + '/phase5/ghost.png' });
  await ctx.close();
}
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => {
    try { Object.defineProperty(window, 'MediaRecorder', { value: undefined, configurable: true }); } catch (e) { /* ignore */ }
  });
  const page = await ctx.newPage(); watch(page);
  await page.goto(BASE + '/index.html');
  await skipOpening(page);
  await page.waitForFunction(() => window.__bloodline.ribs === 29, null, { timeout: 8000 }).catch(() => {});
  await page.click('#share');
  await page.waitForSelector('#share-pop:not([hidden])');
  const clipHidden = await page.evaluate(() => document.getElementById('save-clip').hidden);
  const imgShown = await page.evaluate(() => !document.getElementById('save-image').hidden);
  ok(clipHidden && imgShown, 'without MediaRecorder the clip button is hidden and the image is still offered');
  await ctx.close();
}
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage(); watch(page);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const t0 = Date.now();
  await page.goto(BASE + '/index.html');
  await page.waitForFunction(() => window.__bloodline && window.__bloodline.mode === 'opening' && window.__ribsDrawn === 45, null, { timeout: 30000 });
  const ms = Date.now() - t0;
  ok(ms < 3000, `creature appears in ${ms} ms on slow 4G with 4x CPU slowdown (target under 3 s)`);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  fs.writeFileSync(EV + '/phase8/firstload.txt',
    `2026-12-27, Chromium headless via Playwright, 1280x800.\nNetwork.emulateNetworkConditions: 150 ms latency, 1.6 Mbps down, 750 kbps up (slow 4G); CPU throttled 4x.\nTime from goto to the first drawn 45-rib creature: ${ms} ms.\n`);
  await ctx.close();
}

console.log('console/page errors:', errors.length ? errors : 'none');
ok(errors.length === 0, 'no console or page errors in the extras pass');
await browser.close();
console.log(failures === 0 ? 'EXTRAS OK' : `EXTRAS FAILED (${failures})`);
process.exit(failures === 0 ? 0 : 1);
