// tests/share_fuzz.mjs — 10,000 random and damaged share links never crash the
// parser and never make the engine accept a creature that does not sort.
import fs from 'node:fs';
import { parseShare, buildShare } from '../web/shares.js';
import { instantiateEngine, b64urlDecode } from '../web/engine.js';

const wasm = fs.readFileSync(process.argv[2] ?? 'web/wasm/bloodline.wasm');
const engine = await instantiateEngine(wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength));

const champion = b64urlDecode('E0UIOSU0ZxJ4BlkDZyRXSCZGAROJNXhFEiM0Z1Y');
const valid = buildShare({ problem: 0, n: 10, seed: 1, steps: champion });
console.log('valid link', valid.length, 'chars');
const p0 = parseShare(valid);
if (!p0.ok) throw new Error('valid link rejected: ' + p0.reason);
if (engine.check(p0.n, p0.problem, p0.steps) !== 0) throw new Error('champion failed check');

let seed = 0x9e3779b9;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed; };
const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_/#<>="\'`;(){}[]%&?.: v1sms';
let threw = 0, parsedOk = 0, acceptedByEngine = 0, refusedByEngine = 0;
const reasons = {};

for (let t = 0; t < 10000; t++) {
  let link;
  const mode = t % 4;
  if (mode === 0) {
    // random junk of link-ish alphabet
    let s = '#';
    const len = 1 + (rnd() % 60);
    for (let k = 0; k < len; k++) s += alpha[rnd() % alpha.length];
    link = s;
  } else if (mode === 1) {
    // damage the valid link: delete / insert / replace a character
    const chars = valid.split('');
    const edits = 1 + (rnd() % 3);
    for (let e = 0; e < edits; e++) {
      const op = rnd() % 3;
      const i = 1 + (rnd() % (chars.length - 1));
      if (op === 0) chars.splice(i, 1);
      else if (op === 1) chars.splice(i, 0, alpha[rnd() % alpha.length]);
      else chars[i] = alpha[rnd() % alpha.length];
    }
    link = chars.join('');
  } else if (mode === 2) {
    // structurally valid header, random step list
    const len = 1 + (rnd() % 160);
    const steps = new Uint8Array(len);
    for (let k = 0; k < len; k++) {
      const a = rnd() % 10, b = rnd() % 10;
      steps[k] = ((Math.min(a, b) << 4) | Math.max(a, b)) & 0xff;
    }
    link = buildShare({ problem: 0, n: 10, seed: 1, steps });
  } else {
    // crafted payloads
    const payloads = [
      '#v1/s/10/1/<img src=x onerror=alert(1)>',
      '#v1/s/10/1/' + 'A'.repeat(300),
      '#v1/s/01/1/E0UIOSU0ZxJ4BlkDZyRXSCZGAROJNXhFEiM0Z1Y',
      '#v1/m/10/1/E0UIOSU0ZxJ4BlkDZyRXSCZGAROJNXhFEiM0Z1Y',
      '#v2/s/10/1/E0UIOSU0ZxJ4BlkDZyRXSCZGAROJNXhFEiM0Z1Y',
      '#v1/s/10/99999999999999999999/E0UIOSU0ZxJ4BlkDZyRXSCZGAROJNXhFEiM0Z1Y',
      '#v1/s/10/1/E0UIOSU0ZxJ4BlkDZyRXSCZGAROJNXhFEiM0Z1Y/extra',
      '',
      null,
      '#v1/s/10/1/' + 'A',
    ];
    link = payloads[rnd() % payloads.length];
  }
  let r;
  try { r = parseShare(link); } catch (e) { threw++; continue; }
  if (r.ok) {
    parsedOk++;
    // structural re-validation, then the engine decides validity
    let okStruct = r.steps.length <= 160;
    for (const s of r.steps) { const i = s >> 4, j = s & 15; if (i >= j || j >= r.n) okStruct = false; }
    if (!okStruct) throw new Error('parser accepted bad structure: ' + String(link).slice(0, 80));
    const code = engine.check(r.n, r.problem, r.steps);
    if (code === 0) acceptedByEngine++; else refusedByEngine++;
  } else {
    reasons[r.reason] = (reasons[r.reason] || 0) + 1;
  }
}

console.log('parsed ok:', parsedOk, 'engine valid:', acceptedByEngine, 'refused by engine check:', refusedByEngine);
console.log('reject reasons:', JSON.stringify(reasons));
if (threw !== 0) throw new Error('parser threw ' + threw + ' times');

// a structurally valid fake 60-step creature does not sort and must be refused
const fake = buildShare({ problem: 0, n: 10, seed: 1, steps: new Uint8Array(60).fill(0x01) });
const pf = parseShare(fake);
if (!pf.ok) throw new Error('fake link should parse structurally');
if (engine.check(pf.n, pf.problem, pf.steps) === 0) throw new Error('fake 60-step creature passed check');
console.log('fake 60-step creature: parsed, refused by engine check');
console.log('SHARE FUZZ OK');
