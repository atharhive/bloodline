// tests/problems_checks.mjs — the phase 7 gate: the automatic checks pass real
// problems and hall-of-fame rows, and reject wrong ones.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadEngine, verifyProblem, problemDirs } from '../scripts/verify_problem.mjs';
import { verifyHallOfFame, parseRows } from '../scripts/verify_hall_of_fame.mjs';
import { b64urlEncode } from '../web/engine.js';

const engine = await loadEngine();
let bad = 0;
const ok = (cond, msg) => { if (cond) console.log('PASS', msg); else { console.log('FAIL', msg); bad++; } };

// real problems pass
for (const dir of problemDirs()) {
  const r = verifyProblem(dir, engine);
  ok(r.ok, `real problem ${dir} passes (${r.facts.join('; ')})`);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bl-problems-'));
const good = JSON.parse(fs.readFileSync('problems/median9/problem.json', 'utf8'));
const bubble10 = b64urlEncode(engine.bubble(10));
const bubble10Broken = b64urlEncode(engine.bubble(10).slice(0, -1));

function makeProblem(id, mutate) {
  const dir = path.join(tmp, id);
  fs.mkdirSync(dir, { recursive: true });
  const p = structuredClone(good);
  p.id = id;
  mutate(p);
  fs.writeFileSync(path.join(dir, 'problem.json'), JSON.stringify(p, null, 2));
  fs.writeFileSync(path.join(dir, 'README.md'), '# test\n');
  return dir;
}
const sort10 = { kind: 'sort', n: 10, reference: { size: 29, proven: true, source: 'https://example.org/list' }, tests: { valid: bubble10, broken: bubble10Broken } };

// control: the synthetic good problem passes
let r = verifyProblem(makeProblem('good_one', (p) => Object.assign(p, structuredClone(sort10))), engine);
ok(r.ok, 'control: a synthetic correct sort 10 problem passes');

r = verifyProblem(makeProblem('wrong_size', (p) => { Object.assign(p, structuredClone(sort10)); p.reference.size = 30; }), engine);
ok(!r.ok && r.errors.some((e) => /engine table/.test(e)), 'a wrong reference.size is rejected');
r = verifyProblem(makeProblem('wrong_valid', (p) => { Object.assign(p, structuredClone(sort10)); p.tests.valid = bubble10Broken; p.tests.broken = bubble10; }), engine);
ok(!r.ok && r.errors.some((e) => /tests\.valid fails/.test(e)) && r.errors.some((e) => /tests\.broken actually sorts/.test(e)), 'swapped valid/broken creatures are rejected');
r = verifyProblem(makeProblem('unsourced_proven', (p) => { Object.assign(p, structuredClone(sort10)); p.n = 16; p.reference = { size: 60, proven: true, source: 'https://example.org' }; p.tests = { valid: b64urlEncode(engine.bubble(16)), broken: b64urlEncode(engine.bubble(16).slice(0, -1)) }; }), engine);
ok(!r.ok && r.errors.some((e) => /not accepted/.test(e)), 'claiming sort 16 is proven is rejected');
r = verifyProblem(makeProblem('no_readme_but_good', (p) => Object.assign(p, structuredClone(sort10))), engine);
fs.rmSync(path.join(tmp, 'no_readme_but_good', 'README.md'));
r = verifyProblem(path.join(tmp, 'no_readme_but_good'), engine);
ok(!r.ok && r.errors.some((e) => /README/.test(e)), 'a problem without a README is rejected');
r = verifyProblem(makeProblem('bad_median_n', (p) => { p.n = 10; p.reference.size = 22; p.tests = { valid: bubble10, broken: bubble10Broken }; }), engine);
ok(!r.ok && r.errors.some((e) => /median needs odd n/.test(e)), 'an even sized median problem is rejected');
r = verifyProblem(makeProblem('malformed', (p) => { Object.assign(p, structuredClone(sort10)); p.tests.valid = 'not base64 !!'; }), engine);
ok(!r.ok && r.errors.some((e) => /canonical base64url/.test(e)), 'a malformed step list is rejected');

// hall of fame
let h = verifyHallOfFame('HALL_OF_FAME.md', engine);
ok(h.ok, `real hall of fame passes (${h.facts.join('; ')})`);
const base = fs.readFileSync('HALL_OF_FAME.md', 'utf8');
function hof(name, text) { const p = path.join(tmp, name); fs.writeFileSync(p, text); return verifyHallOfFame(p, engine); }
h = hof('hof_wrong_len.md', base.replace('| sort 10 | 29 | Bloodline engine, seed 1 | verified | hall_of_fame/sort10-29.txt |', '| sort 10 | 30 | Someone | verified | hall_of_fame/sort10-29.txt |'));
ok(!h.ok && h.errors.some((e) => /row says 30 steps but .* has 29/.test(e)), 'a hall-of-fame row whose length does not match its creature is rejected');
h = hof('hof_fake.md', base.replace('hall_of_fame/sort10-29.txt', 'hall_of_fame/fake-29.txt'));
fs.writeFileSync(path.join(tmp, 'hall_of_fame_fake'), '');
// the fake file has to exist under hall_of_fame/: write it, then clean up
const fakePath = path.join('hall_of_fame', 'fake-29.txt');
fs.writeFileSync(fakePath, b64urlEncode(engine.bubble(10).slice(0, 29)));
h = hof('hof_fake.md', base.replace('hall_of_fame/sort10-29.txt', 'hall_of_fame/fake-29.txt'));
fs.rmSync(fakePath);
ok(!h.ok && h.errors.some((e) => /fake-29\.txt fails the exhaustive check/.test(e)), 'a hall-of-fame creature that does not sort is rejected');
h = hof('hof_dup.md', base + '\n| sort 10 | 29 | Copycat | reference | https://example.org/x |\n');
ok(!h.ok && h.errors.some((e) => /duplicate row/.test(e)), 'a duplicate hall-of-fame row is rejected');
h = hof('hof_nourl.md', base + '\n| sort 16 | 61 | Someone | reference | not a url |\n');
ok(!h.ok && h.errors.some((e) => /needs a source URL/.test(e)), 'a reference row without a source URL is rejected');
h = hof('hof_below.md', base + '\n| sort 10 | 28 | Dreamer | reference | https://example.org/y |\n');
ok(!h.ok && h.errors.some((e) => /below the proven minimum/.test(e)), 'a row below the proven minimum is rejected');
h = hof('hof_badshape.md', base + '\n| sort ten | 29 | X | verified | hall_of_fame/x.txt |\n');
ok(!h.ok && h.errors.some((e) => /bad problem cell/.test(e)), 'a malformed problem cell is rejected');
ok(parseRows(base).length === 3, 'the real table parses to three rows');

fs.rmSync(tmp, { recursive: true, force: true });
console.log(bad === 0 ? 'PROBLEMS CHECKS OK' : `PROBLEMS CHECKS FAILED (${bad})`);
process.exit(bad === 0 ? 0 : 1);
