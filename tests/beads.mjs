// tests/beads.mjs — bead movement is derived from the real network.
import fs from 'node:fs';
import { buildBeadPaths, sortByNetwork } from '../web/creature.js';
import { instantiateEngine } from '../web/engine.js';

const wasm = fs.readFileSync(process.argv[2] ?? 'web/wasm/bloodline.wasm');
const engine = await instantiateEngine(wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength));
engine.init(0, 10, 1);
while (!engine.stopped() && engine.tried() < 5_000_000) engine.step(4000);
const steps = engine.best();
const n = 10, m = steps.length;

let seed = 12345;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed; };

for (let trial = 0; trial < 200; trial++) {
  const values = Array.from({ length: n }, () => rnd() % 50);
  const paths = buildBeadPaths(steps, n, values);
  for (let k = 0; k < m; k++) {
    const i = steps[k] >> 4, j = steps[k] & 15;
    const a0 = (k * n), a1 = (k + 1) * n;
    let bi = -1, bj = -1;
    for (let p = 0; p < n; p++) { if (paths[a0 + p] === i) bi = p; else if (paths[a0 + p] === j) bj = p; }
    const crossed = bi >= 0 && bj >= 0 && values[bi] > values[bj];
    for (let p = 0; p < n; p++) {
      const before = paths[a0 + p], after = paths[a1 + p];
      if (p === bi) { if (after !== (crossed ? j : i)) throw new Error('lower bead path wrong'); }
      else if (p === bj) { if (after !== (crossed ? i : j)) throw new Error('upper bead path wrong'); }
      else if (after !== before) throw new Error('untouched bead moved');
    }
  }
  // the values at the head, in thread order, equal the sorted list
  const atHead = new Array(n);
  for (let p = 0; p < n; p++) atHead[paths[m * n + p]] = values[p];
  const want = sortByNetwork(steps, n, values);
  for (let t = 0; t < n; t++) if (atHead[t] !== want[t]) throw new Error('bead head order differs from the network output');
  for (let t = 0; t + 1 < n; t++) if (atHead[t] > atHead[t + 1]) throw new Error('head not sorted');
}
console.log('200 x 29 steps: every bead crossing matches its comparator, head equals network output: BEADS OK');
