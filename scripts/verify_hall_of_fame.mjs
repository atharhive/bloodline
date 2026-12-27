// scripts/verify_hall_of_fame.mjs — re-check every verified hall-of-fame row.
// Usage: node scripts/verify_hall_of_fame.mjs [HALL_OF_FAME.md]
import fs from 'node:fs';
import path from 'node:path';
import { instantiateEngine, b64urlDecode, b64urlEncode } from '../web/engine.js';

const KIND = { sort: 0, median: 1 };

export function parseRows(markdown) {
  const rows = [];
  const lines = markdown.split(/\r?\n/);
  let started = false;
  for (const line of lines) {
    const t = line.trim();
    if (!t.startsWith('|')) continue;
    const cells = t.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
    if (cells[0] === 'Problem') { started = true; continue; }
    if (!started) continue;
    if (cells.every((c) => /^-+$/.test(c) || c === '')) continue;
    if (cells.length !== 5) { rows.push({ raw: line, cells, error: `expected 5 columns, got ${cells.length}` }); continue; }
    rows.push({ cells });
  }
  return rows;
}

/** Returns a list of errors for the whole table (empty = pass). */
export function verifyHallOfFame(mdPath, engine) {
  const errors = [];
  const facts = [];
  const text = fs.readFileSync(mdPath, 'utf8');
  const rows = parseRows(text);
  const seen = new Set();
  if (rows.length === 0) errors.push('no rows found under the table header');
  for (const row of rows) {
    if (row.error) { errors.push(`row "${row.raw.trim().slice(0, 60)}": ${row.error}`); continue; }
    const [problem, stepsStr, who, status, ref] = row.cells;
    const pm = /^(sort|median) (\d+)$/.exec(problem);
    if (!pm) { errors.push(`bad problem cell "${problem}" (expected "sort 10" or "median 9")`); continue; }
    const code = KIND[pm[1]];
    const n = Number(pm[2]);
    const steps = Number(stepsStr);
    if (!Number.isInteger(steps) || steps < 1 || steps > 160) { errors.push(`${problem}: steps "${stepsStr}" is not 1 to 160`); continue; }
    if (!who) errors.push(`${problem}: missing who`);
    if (status !== 'verified' && status !== 'reference') { errors.push(`${problem}: status must be verified or reference, got "${status}"`); continue; }
    const key = `${pm[1]}/${n}/${steps}`;
    if (seen.has(key)) errors.push(`${problem}: duplicate row for ${steps} steps`);
    seen.add(key);
    engine.init(code, n, 1);
    const target = engine.target();
    if (target > 0 && steps < target) errors.push(`${problem}: ${steps} steps is below the proven minimum ${target}`);
    // the engine's own bounds: sort 16 below the published 60 is impossible without a verified creature
    if (status === 'reference') {
      if (!/^https?:\/\//.test(ref)) errors.push(`${problem}: a reference row needs a source URL`);
      else facts.push(`${problem} ${steps} reference`);
      continue;
    }
    if (!/^hall_of_fame\/[a-z0-9_-]+\.txt$/.test(ref)) { errors.push(`${problem}: verified row must point at hall_of_fame/<name>.txt, got "${ref}"`); continue; }
    const file = path.join('hall_of_fame', path.basename(ref));
    if (!fs.existsSync(file)) { errors.push(`${problem}: creature file ${ref} is missing`); continue; }
    const content = fs.readFileSync(file, 'utf8').trim();
    if (!/^[A-Za-z0-9_-]+$/.test(content)) { errors.push(`${problem}: ${ref} has text that is not one base64url token`); continue; }
    const bytes = b64urlDecode(content);
    if (!bytes || b64urlEncode(bytes) !== content) { errors.push(`${problem}: ${ref} is not canonical base64url`); continue; }
    if (bytes.length !== steps) { errors.push(`${problem}: row says ${steps} steps but ${ref} has ${bytes.length}`); continue; }
    const c = engine.check(n, code, bytes);
    if (c !== 0) { errors.push(`${problem}: ${ref} fails the exhaustive check (case ${c === 0xffffffff ? 'malformed' : c - 1})`); continue; }
    facts.push(`${problem} ${steps} verified`);
  }
  return { ok: errors.length === 0, errors, facts };
}

async function main() {
  const wasm = fs.readFileSync('web/wasm/bloodline.wasm');
  const engine = await instantiateEngine(wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength));
  const md = process.argv[2] ?? 'HALL_OF_FAME.md';
  const r = verifyHallOfFame(md, engine);
  if (r.ok) console.log(`HALL OF FAME OK: ${r.facts.join('; ')}`);
  else { console.log('HALL OF FAME FAILED:\n  - ' + r.errors.join('\n  - ')); process.exit(1); }
}

if (process.argv[1] && process.argv[1].endsWith('verify_hall_of_fame.mjs')) main();
