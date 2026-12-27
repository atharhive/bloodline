// scripts/verify_problem.mjs — check one or more problems/* folders.
// Usage: node scripts/verify_problem.mjs [problems/<id> ...]
import fs from 'node:fs';
import path from 'node:path';
import { instantiateEngine, b64urlDecode, b64urlEncode } from '../web/engine.js';

const KIND = { sort: 0, median: 1 };

export async function loadEngine(wasmPath = 'web/wasm/bloodline.wasm') {
  const wasm = fs.readFileSync(wasmPath);
  return instantiateEngine(wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength));
}

function decodeStrict(text) {
  if (typeof text !== 'string' || !/^[A-Za-z0-9_-]+$/.test(text)) return null;
  const bytes = b64urlDecode(text);
  if (!bytes || b64urlEncode(bytes) !== text) return null;
  return bytes;
}

/** Returns a list of errors (empty = pass) and a few facts for the log. */
export function verifyProblem(dir, engine) {
  const errors = [];
  const facts = [];
  const name = path.basename(dir);
  const jsonPath = path.join(dir, 'problem.json');
  if (!fs.existsSync(jsonPath)) return { ok: false, errors: [`${dir}: missing problem.json`], facts };
  let p;
  try { p = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (e) { return { ok: false, errors: [`${dir}: problem.json is not JSON (${e.message})`], facts }; }
  if (!/^[a-z0-9_]+$/.test(p.id || '')) errors.push('id must be lowercase letters, digits or underscores');
  if (p.id !== name) errors.push(`id "${p.id}" must equal the folder name "${name}"`);
  if (!(p.kind in KIND)) errors.push(`kind must be sort or median, got ${JSON.stringify(p.kind)}`);
  const code = KIND[p.kind];
  const n = p.n;
  if (!Number.isInteger(n) || n < 2 || n > 16) errors.push(`n must be an integer from 2 to 16, got ${JSON.stringify(n)}`);
  if (code === 1 && !(Number.isInteger(n) && n >= 3 && n <= 9 && n % 2 === 1)) errors.push('median needs odd n from 3 to 9');
  if (p.start !== 'bubble') errors.push('start must be "bubble" at launch');
  if (p.score !== 'steps') errors.push('score must be "steps" at launch');
  if (!fs.existsSync(path.join(dir, 'README.md'))) errors.push('README.md is missing');

  // the engine's own target table, not a number typed in JSON
  let target = 0;
  try { engine.init(code, n, 1); target = engine.target(); } catch (e) { errors.push('engine refused (kind, n)'); }
  const ref = p.reference || {};
  if (!ref || typeof ref !== 'object') errors.push('reference is missing');
  else {
    if (!Number.isInteger(ref.size) || ref.size < 1) errors.push('reference.size must be a positive integer');
    if (target > 0 && ref.size !== target) errors.push(`reference.size ${ref.size} does not match the engine table (${target}) for ${p.kind}/${n}`);
    if (typeof ref.source !== 'string' || !/^https?:\/\//.test(ref.source)) errors.push('reference.source must be a URL');
    if (typeof ref.proven !== 'boolean') errors.push('reference.proven must be true or false');
    // proven is only accepted where docs/SCIENCE.md carries the proof: sort 6, 8, 10; median 9
    const provenOk = (p.kind === 'sort' && (n === 6 || n === 8 || n === 10)) || (p.kind === 'median' && n === 9);
    if (ref.proven === true && !provenOk) errors.push(`reference.proven true is not accepted for ${p.kind}/${n}: docs/SCIENCE.md only sources proofs for sort 6, sort 8, sort 10 and median 9, so set proven false or add the proof to SCIENCE.md first`);
    facts.push(`reference ${ref.size} ${ref.proven ? 'proven' : 'best known'}`);
  }

  const tests = p.tests || {};
  for (const [key, wantValid] of [['valid', true], ['broken', false]]) {
    const bytes = decodeStrict(tests[key]);
    if (!bytes) { errors.push(`tests.${key} is not canonical base64url`); continue; }
    if (bytes.length === 0 || bytes.length > 160) { errors.push(`tests.${key} has ${bytes.length} steps (1 to 160 allowed)`); continue; }
    let c;
    try { c = engine.check(n, code, bytes); } catch (e) { errors.push(`tests.${key}: engine refused the creature`); continue; }
    if (c === 0xffffffff) errors.push(`tests.${key} is not a valid compare-and-swap creature for n=${n}`);
    else if (wantValid && c !== 0) errors.push(`tests.valid fails at case ${c - 1}`);
    else if (!wantValid && c === 0) errors.push('tests.broken actually sorts every case');
    facts.push(`tests.${key} ${bytes.length} steps ${c === 0 ? 'valid' : 'fails'}`);
  }
  // the starting creature really is the bubble network and passes the checker
  if (code !== undefined && target >= 0 && Number.isInteger(n)) {
    try {
      engine.init(code, n, 1);
      const bubble = engine.best();
      const bubbleLen = n * (n - 1) / 2;
      if (bubble.length !== bubbleLen) errors.push(`bubble start should be ${bubbleLen} steps, engine says ${bubble.length}`);
      if (engine.check(n, code, bubble) !== 0) errors.push('bubble starting creature fails the checker');
      facts.push(`bubble start ${bubbleLen} steps valid`);
    } catch (e) { errors.push('could not build the bubble starting creature'); }
  }
  return { ok: errors.length === 0, errors, facts };
}

export function problemDirs() {
  const root = 'problems';
  return fs.readdirSync(root)
    .filter((d) => !d.startsWith('_') && fs.statSync(path.join(root, d)).isDirectory())
    .map((d) => path.join(root, d));
}

async function main() {
  const engine = await loadEngine();
  const dirs = process.argv.length > 2 ? process.argv.slice(2) : problemDirs();
  let bad = 0;
  for (const dir of dirs) {
    const r = verifyProblem(dir, engine);
    if (r.ok) console.log(`PASS ${dir}: ${r.facts.join('; ')}`);
    else { bad++; console.log(`FAIL ${dir}:\n  - ${r.errors.join('\n  - ')}`); }
  }
  console.log(bad === 0 ? `PROBLEMS OK (${dirs.length})` : `PROBLEMS FAILED (${bad})`);
  process.exit(bad === 0 ? 0 : 1);
}

if (process.argv[1] && process.argv[1].endsWith('verify_problem.mjs')) main();
