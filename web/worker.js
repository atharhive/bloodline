// worker.js — runs the Blood engine off the main thread in slices under 50 ms.
//
// In:  {cmd:'init', problem, n, seed, run?} | {cmd:'start'} | {cmd:'stop'}
//      {cmd:'check', id, n, problem, steps} | {cmd:'print', id, n, problem, steps}
//      {cmd:'best', id} | {cmd:'bubble', id, n}
// Out: {type:'reset'|'progress'|'done'|'stopped'|'verdict'|'source'|'steps'|'bubble'|'error', ...}

import { loadEngine, b64urlEncode } from "./engine.js";

let eng = null;
let enginePromise = null;
let running = false;
let session = 0;
let budget = 4000;
let startWall = 0;
let lastPost = 0;
let lastTried = 0;
let lastWall = 0;
let mps = 0;
let stats = { len: 0, target: 0, problem: 0, n: 0, seed: 0, cap: 0 };

// Mutant ceilings for live runs. Sort 16 has no ceiling: it is the open challenge.
function capFor(problem, n) {
  if (problem === 0 && n === 16) return 0;
  return 5000000;
}

function post(msg) { self.postMessage(msg); }

function ensureEngine(url) {
  if (eng) return Promise.resolve(eng);
  if (!enginePromise) {
    enginePromise = loadEngine(url || undefined).then((e) => { eng = e; return e; })
      .catch((err) => { enginePromise = null; throw err; });
  }
  return enginePromise;
}

function start() {
  if (!eng || running || eng.stopped()) return;
  running = true;
  startWall = performance.now();
  lastWall = startWall;
  lastPost = 0;
  lastTried = eng.tried();
  setTimeout(tick, 0);
}

function tick() {
  if (!running || !eng) return;
  const t0 = performance.now();
  const r = eng.step(budget);
  const dt = performance.now() - t0;
  if (dt < 8) budget = Math.min(4000000, budget * 4);
  else if (dt < 25) budget = Math.min(4000000, Math.floor(budget * 1.5));
  else if (dt > 45) budget = Math.max(500, Math.floor(budget / 2));
  const now = performance.now();
  if (now - lastWall >= 160) {
    mps = Math.round((r.tried - lastTried) * 1000 / (now - lastWall));
    lastTried = r.tried;
    lastWall = now;
  }
  const msg = {
    type: "progress", session, bestLen: r.bestLen, tried: r.tried, accepted: r.accepted,
    stopped: r.stopped, mps, elapsedMs: Math.round(now - startWall), budget,
    mem: eng.memoryBytes(), events: r.events,
  };
  const capped = stats.cap > 0 && r.tried >= stats.cap;
  if (r.stopped || capped) {
    running = false;
    if (capped && !r.stopped) {
      post({ type: "capped", session, bestLen: r.bestLen, tried: r.tried, accepted: r.accepted,
        elapsedMs: Math.round(now - startWall), mps, mem: eng.memoryBytes(), events: r.events });
      return;
    }
    post({ type: "done", session, bestLen: r.bestLen, tried: r.tried, accepted: r.accepted,
      elapsedMs: Math.round(now - startWall), mps, mem: eng.memoryBytes(), events: r.events });
    return;
  }
  if (r.events.length > 0 || now - lastPost > 150) { post(msg); lastPost = now; }
  setTimeout(tick, 0);
}

self.onmessage = async (ev) => {
  const msg = ev.data || {};
  try {
    if (msg.cmd === "init") {
      const e = await ensureEngine(msg.wasmUrl);
      session++;
      stats = { len: 0, target: 0, problem: msg.problem | 0, n: msg.n | 0, seed: msg.seed ?? 1, cap: capFor(msg.problem | 0, msg.n | 0) };
      const r = e.init(msg.problem | 0, msg.n | 0, BigInt(msg.seed ?? 1));
      stats.len = r.len; stats.target = r.target;
      budget = 4000;
      running = false;
      post({
        type: "reset", session, len: r.len, target: r.target, problem: stats.problem, n: stats.n, seed: stats.seed,
        wasmBytes: e.wasmBytes, stateBytes: e.stateBytes, abi: e.abi, blood: "0.0.25",
      });
      if (msg.run !== false) start();
      return;
    }
    if (msg.cmd === "load") {
      const e = await ensureEngine(msg.wasmUrl);
      session++;
      stats = { len: 0, target: 0, problem: msg.problem | 0, n: msg.n | 0, seed: msg.seed ?? 1, cap: capFor(msg.problem | 0, msg.n | 0) };
      const len = e.loadCreature(msg.problem | 0, msg.n | 0, msg.seed ?? 1, msg.steps);
      if (!len) { post({ type: "loadRefused", session }); return; }
      stats.len = len;
      stats.target = e.target();
      running = false;
      post({
        type: "reset", session, len, target: stats.target, problem: stats.problem, n: stats.n, seed: stats.seed,
        loaded: true, wasmBytes: e.wasmBytes, stateBytes: e.stateBytes, abi: e.abi, blood: "0.0.25",
      });
      return;
    }
    if (msg.cmd === "start") { start(); return; }
    if (msg.cmd === "stop") {
      running = false;
      post({ type: "stopped", session });
      return;
    }
    if (!eng) { throw new Error("engine not initialised"); }
    if (msg.cmd === "check") {
      const code = eng.check(msg.n, msg.problem | 0, msg.steps);
      post({ type: "verdict", id: msg.id, code });
      return;
    }
    if (msg.cmd === "print") {
      const src = eng.print(msg.n, msg.problem | 0, msg.steps);
      post({ type: "source", id: msg.id, src });
      return;
    }
    if (msg.cmd === "best") {
      const steps = eng.best();
      post({ type: "steps", id: msg.id, steps, text: b64urlEncode(steps), len: stats.len });
      return;
    }
    if (msg.cmd === "bubble") {
      const steps = eng.bubble(msg.n);
      post({ type: "bubble", id: msg.id, steps });
      return;
    }
    if (msg.cmd === "stats") {
      post({ type: "stats", id: msg.id, mps, tried: eng.tried(), bestLen: eng.bestLen(), mem: eng.memoryBytes() });
      return;
    }
    throw new Error("unknown command: " + msg.cmd);
  } catch (err) {
    running = false;
    post({ type: "error", id: msg.id, message: String(err && err.message ? err.message : err) });
  }
};
