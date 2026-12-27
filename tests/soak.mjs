// tests/soak.mjs — 10 minutes of sort 16 in a real page: memory and frames.
// Usage: BASE=http://localhost:8088 DURATION=600 node tests/soak.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:8088';
const DURATION = Number(process.env.DURATION ?? 600); // seconds
const EVERY = Number(process.env.EVERY ?? 10);
const outJson = process.env.OUT ?? 'docs/evidence/phase8/soak.json';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(BASE + '/index.html');
await page.waitForFunction(() => window.__bloodline && window.__bloodline.mode === 'opening', null, { timeout: 20000 });
await page.evaluate(() => window.__bl.finishOpening());
await page.waitForFunction(() => window.__bloodline.mode === 'settled', null, { timeout: 10000 });
await page.click('[data-problem="sort16"]');
await page.waitForFunction(() => window.__bloodline && window.__bloodline.mode === 'live', null, { timeout: 10000 });

const samples = [];
const started = Date.now();
let lastFrame = await page.evaluate(() => window.__bloodline.frame);
while ((Date.now() - started) / 1000 < DURATION) {
  await page.waitForTimeout(EVERY * 1000);
  const s = await page.evaluate(async () => {
    const S = window.__bl.state;
    const st = await window.__bl.client.call('stats', {});
    return {
      mem: st.mem, tried: st.tried + '', bestLen: st.bestLen,
      frame: window.__bloodline.frame, fps: window.__bloodline.fps,
      heap: performance.memory ? performance.memory.usedJSHeapSize : null,
      mode: S.mode, live: S.live,
    };
  });
  const t = Math.round((Date.now() - started) / 1000);
  const frames = s.frame - lastFrame; lastFrame = s.frame;
  samples.push({ t, mem: s.mem, tried: Number(s.tried), bestLen: s.bestLen, frame: s.frame, frames, fps: s.fps, heap: s.heap, mode: s.mode });
  console.log(`t=${t}s mem=${s.mem} tried=${s.tried} best=${s.bestLen} frames=${frames} fps=${s.fps} mode=${s.mode}`);
}

const mems = samples.map((s) => s.mem);
const heaps = samples.map((s) => s.heap).filter((x) => x !== null);
const firstMem = mems[0], lastMem = mems[mems.length - 1], maxMem = Math.max(...mems);
const minFrames = Math.min(...samples.slice(2).map((s) => s.frames));
const framesOk = minFrames >= EVERY * 5; // at least 5 fps while sorting 16
const memOk = lastMem <= firstMem * 1.05 && maxMem <= firstMem * 1.05;
const heapGrowth = heaps.length > 1 ? heaps[heaps.length - 1] - heaps[0] : 0;
const heapOk = !heaps.length || heapGrowth < 8 * 1024 * 1024;
const summary = {
  durationS: Math.round((Date.now() - started) / 1000), samples: samples.length,
  wasmMemoryFirst: firstMem, wasmMemoryLast: lastMem, wasmMemoryMax: maxMem,
  minFramesPerSample: minFrames, framesOk, memOk, heapGrowthBytes: heapGrowth, heapOk,
  finalTried: samples[samples.length - 1]?.tried, finalBest: samples[samples.length - 1]?.bestLen,
  errors, ok: errors.length === 0 && framesOk && memOk && heapOk && samples[samples.length - 1]?.mode === 'live',
};
fs.mkdirSync('docs/evidence/phase8', { recursive: true });
fs.writeFileSync(outJson, JSON.stringify({ summary, samples }, null, 1));
console.log('SOAK', JSON.stringify(summary));
await browser.close();
process.exit(summary.ok ? 0 : 1);
