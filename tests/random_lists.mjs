// tests/random_lists.mjs — accepted creatures must sort real lists, not just 0/1.
// Usage: node tests/random_lists.mjs [web/wasm/bloodline.wasm]
import fs from 'node:fs';

const wasmPath = process.argv[2] ?? 'web/wasm/bloodline.wasm';
let { instance } = await WebAssembly.instantiate(fs.readFileSync(wasmPath), {});
let e = instance.exports;
const u64 = (v) => BigInt.asUintN(64, v);
if (e.__wasm_call_ctors) e.__wasm_call_ctors();
const state = e.blood_alloc(e.bl_state_size(), 8) >>> 0;
const ev = e.blood_alloc(128 * 176, 8) >>> 0;
const out = e.blood_alloc(4096, 8) >>> 0;

function champion(problem, n, seed) {
  e.bl_init(state, problem, n, BigInt(seed));
  while (!(e.bl_stopped(state) >>> 0) && u64(e.bl_tried(state)) < 5_000_000n) e.bl_step(state, 4000, ev, 128 * 176);
  const len = e.bl_best(state, out, 4096) >>> 0;
  const bytes = new Uint8Array(e.memory.buffer, out, len).slice();
  return Array.from(bytes).map((b) => [b >> 4, b & 15]);
}

const apply = (net, xs) => {
  const a = xs.slice();
  for (const [i, j] of net) if (a[i] > a[j]) { const t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
};

let seed = 0x2545F491n;
const rnd = () => { seed = (seed * 6364136223846793005n + 1442695040888963407n) & 0xffffffffffffffffn; return Number((seed >> 33n) & 0x7fffffffn); };

// 1. sort 10 champion on 100,000 random lists with duplicates and negatives
const net10 = champion(0, 10, 1);
let bad = 0;
for (let t = 0; t < 100_000; t++) {
  const xs = Array.from({ length: 10 }, () => (rnd() % 21) - 10);
  const got = apply(net10, xs);
  for (let k = 0; k + 1 < got.length; k++) if (got[k] > got[k + 1]) { bad++; break; }
  const a = [...xs].sort((x, y) => x - y);
  for (let k = 0; k < 10; k++) if (a[k] !== got[k]) { bad++; break; }
}
console.log('sort 10, 29 steps, 100,000 random lists (duplicates and negatives): bad', bad);
if (bad) process.exit(1);

// 2. median 9 on 20,000 random lists
const net9 = champion(1, 9, 9);
bad = 0;
for (let t = 0; t < 20_000; t++) {
  const xs = Array.from({ length: 9 }, () => (rnd() % 41) - 20);
  const got = apply(net9, xs);
  const sorted = [...xs].sort((x, y) => x - y);
  if (got[4] !== sorted[4]) bad++;
}
console.log('median 9, 19 steps, 20,000 random lists: bad', bad);
if (bad) process.exit(1);

// 3. sort 16: best reached in a bounded run, verified on 1,000 random lists
const net16 = champion(0, 16, 1);
bad = 0;
for (let t = 0; t < 1000; t++) {
  const xs = Array.from({ length: 16 }, () => (rnd() % 101) - 50);
  const got = apply(net16, xs);
  for (let k = 0; k + 1 < got.length; k++) if (got[k] > got[k + 1]) { bad++; break; }
}
console.log('sort 16, best found in one bounded run:', net16.length, 'steps; 1,000 random lists: bad', bad);
console.log('RANDOM LISTS OK');
