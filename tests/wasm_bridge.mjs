// tests/wasm_bridge.mjs — calls the built engine exactly as the page does.
// Usage: node tests/wasm_bridge.mjs [web/wasm/bloodline.wasm] [expected_steps_b64url]
import fs from 'node:fs';

const wasmPath = process.argv[2] ?? 'web/wasm/bloodline.wasm';
const expectedSteps = process.argv[3] ?? '';
const { instance } = await WebAssembly.instantiate(fs.readFileSync(wasmPath), {});
const e = instance.exports;
if (e.__wasm_call_ctors) e.__wasm_call_ctors();
if (WebAssembly.Module.imports(new WebAssembly.Module(fs.readFileSync(wasmPath))).length !== 0) {
  throw new Error('engine must have zero imports');
}

const u64 = (v) => BigInt.asUintN(64, v);
const assert = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exit(1); } };
const b64url = (bytes) => Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const stateSize = e.bl_state_size() >>> 0;
const state = e.blood_alloc(stateSize, 8) >>> 0;
const evCap = 128 * 176;
const evBuf = e.blood_alloc(evCap, 8) >>> 0;
const outBuf = e.blood_alloc(4096, 8) >>> 0;
const scratch = e.blood_alloc(4096, 8) >>> 0;
console.log('abi', e.bl_abi(), 'state bytes', stateSize);

function runOnce(problem, n, seed, slice = 2000) {
  const len0 = e.bl_init(state, problem, n, BigInt(seed)) >>> 0;
  const evs = [];
  let slices = 0, guard = 0;
  while (!(e.bl_stopped(state) >>> 0) && u64(e.bl_tried(state)) < 5_000_000n) {
    const w = e.bl_step(state, slice, evBuf, evCap) >>> 0;
    slices++; guard++;
    if (guard > 2_000_000) throw new Error('no stop');
    const dv = new DataView(e.memory.buffer, evBuf, w * 176);
    for (let k = 0; k < w; k++) {
      evs.push({ tried: dv.getBigUint64(k * 176, true), len: dv.getUint32(k * 176 + 8, true) });
    }
  }
  const bestLen = e.bl_best_len(state) >>> 0;
  const blen = e.bl_best(state, outBuf, 4096) >>> 0;
  const steps = new Uint8Array(e.memory.buffer, outBuf, blen).slice();
  return { len0, events: evs.length, evs, slices, bestLen, steps, tried: u64(e.bl_tried(state)), accepted: u64(e.bl_accepted(state)) };
}

// 1. sort 10 seed 1
const r1 = runOnce(0, 10, 1);
console.log('sort10 seed1: start', r1.len0, 'best', r1.bestLen, 'mutants', r1.tried, 'accepted', r1.accepted, 'events', r1.events, 'slices', r1.slices);
assert(r1.len0 === 45, 'bubble starts at 45');
assert(r1.bestLen === 29, 'sort 10 reaches 29');
assert(r1.tried <= 5_000_000n, 'within 5M mutants');
assert(r1.events === 16, '16 improvements from 45 to 29');
const stepsB64 = b64url(r1.steps);
console.log('steps', stepsB64);
if (expectedSteps) assert(stepsB64 === expectedSteps, `same creature as CLI (${expectedSteps})`);

// 2. determinism
const r2 = runOnce(0, 10, 1);
assert(b64url(r2.steps) === stepsB64 && r2.tried === r1.tried && r2.events === r1.events, 'same seed gives the same run');
assert(r1.evs[0].len === 44 && r1.evs[0].tried < r1.evs[1].tried, 'first event is the first drop to 44');

// 3. events layout: first len 44, strictly decreasing, last 29
let prev = 45;
for (const evrec of r1.evs) {
  assert(evrec.len < prev, 'event lengths strictly decrease');
  prev = evrec.len;
}
assert(prev === 29, 'last event is 29');

// 4. check: the champion is valid, and damaged variants are not
const stepsPtr = e.blood_alloc(r1.steps.length, 1) >>> 0;
new Uint8Array(e.memory.buffer, stepsPtr, r1.steps.length).set(r1.steps);
assert((e.bl_check(10, 0, stepsPtr, r1.steps.length) >>> 0) === 0, 'champion valid');
assert((e.bl_check(10, 0, stepsPtr, r1.steps.length - 1) >>> 0) !== 0, 'champion minus last step invalid');
const garbage = new Uint8Array(e.memory.buffer, scratch, 4);
garbage.set([0x11, 0x01, 0xaa, 0x99]);
assert((e.bl_check(10, 0, scratch, 4) >>> 0) === 0xffffffff, 'malformed steps are refused');

// 5. print
const printed = e.bl_print(10, 0, stepsPtr, r1.steps.length, outBuf, 4096) >>> 0;
const src = Buffer.from(new Uint8Array(e.memory.buffer, outBuf, printed)).toString('utf8');
assert(src.includes('pub fn sort10(a: [u64; 10])'), 'printed source has the function');
assert(src.includes('test "sorts all 1024 binary inputs"'), 'printed source has the test');

// 6. a wrong 60-step sort 10 creature is refused
const fake = new Uint8Array(e.memory.buffer, scratch, 60);
for (let k = 0; k < 60; k++) fake[k] = 0x01;
assert((e.bl_check(10, 0, scratch, 60) >>> 0) !== 0, 'a 60-step non-sorting creature is refused');

// 7. median 9
const m = runOnce(1, 9, 9);
console.log('median9 seed9: start', m.len0, 'best', m.bestLen, 'mutants', m.tried, 'events', m.events);
assert(m.bestLen === 19, 'median of 9 reaches 19');

console.log('BRIDGE OK');
