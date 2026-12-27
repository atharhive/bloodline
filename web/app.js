// app.js — Bloodline: one screen, one creature, one big number.
//
// The engine runs in worker.js (Blood compiled to wasm). This file only draws,
// wires clicks and keeps the screen equal to the engine's real state.

import {
  drawCreature, layout, threadY, STYLES, beadColor, scrambledInput, BONE, RED,
} from "./creature.js";
import { buildShare, parseShare, problemLabel, problemSlug } from "./shares.js";
import { b64urlEncode } from "./engine.js";
import { RECORDED } from "./recorded.js";

const $ = (id) => document.getElementById(id);
const STYLE = "plate";
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches || new URLSearchParams(location.search).has("reduced");
const PROBLEMS = {
  sort10: { problem: 0, n: 10, label: "sort 10", slug: "sort10" },
  sort16: { problem: 0, n: 16, label: "sort 16", slug: "sort16" },
  median9: { problem: 1, n: 9, label: "median 9", slug: "median9" },
};
const OPENING_MS = 25000;
const PLAY_START = 4.0, PLAY_END = 19.3, LOCK_AT = 20.0, FILL_AT = 20.4, FILL_DUR = 1.6, LINE_AT = 23.0;

function fmt(n) { return Number(n).toLocaleString("en-US"); }
function fmtMs(ms) { return ms >= 1000 ? (ms / 1000).toFixed(2) + " s" : Math.round(ms) + " ms"; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function ease(u) { const x = clamp(u, 0, 1); return x * x * (3 - 2 * x); }

function bubbleNetwork(n) {
  const a = [];
  for (let pass = 0; pass < n - 1; pass++) for (let i = 0; i < n - 1 - pass; i++) a.push((i << 4) | (i + 1));
  return Uint8Array.from(a);
}
function removeAt(steps, k) { const a = new Uint8Array(steps.length - 1); a.set(steps.subarray(0, k)); a.set(steps.subarray(k + 1), k); return a; }
function insertAt(steps, k, byte) { const a = new Uint8Array(steps.length + 1); a.set(steps.subarray(0, k)); a[k] = byte; a.set(steps.subarray(k), k + 1); return a; }
function firstDiff(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return i;
  return n - 1;
}
function stepText(b) { const i = b >> 4, j = b & 15; return `${i}–${j}`; }

window.__RECORDED = RECORDED;

// ── state ────────────────────────────────────────────────────────────────────
const S = {
  mode: "boot",            // boot | opening | live | settled | stalled | broken | editing | loaded
  problem: 0, n: 10, seed: 1,
  steps: null, startLen: 0, target: 0,
  tried: 0, accepted: 0, mps: 0,
  valid: true, failing: -1,
  events: [],              // improvements applied on screen, in order
  allEvents: [],           // improvements received from the engine for this run
  runDone: false, runMs: 0, runMps: 0, cap: 0,
  live: false, pending: [], pendingNext: 0,
  championLen: 45, editing: false, editorReturn: null,
  slowed: 0,               // playback slowdown factor, 0 = live
  shareLink: "",
  beads: scrambledInput(10, 1),
  frame: 0, fps: 0,
  wasmBytes: 0, abi: 0,
  workerRestarts: 0,
  drag: null,              // {p, q, x} rubber band while dragging a new rib
  ghost: null,             // {steps, t0, dur}
  now: 0,
};

// ── worker client with a watchdog ────────────────────────────────────────────
const client = {
  worker: null, pending: new Map(), seq: 1, handlers: {}, lastMsg: 0, dead: false,
  spawn() {
    this.kill();
    this.worker = new Worker("./worker.js", { type: "module" });
    this.dead = false;
    this.lastMsg = performance.now();
    this.worker.onmessage = (ev) => this.onMessage(ev.data);
    this.worker.onerror = (ev) => this.onDead((ev && ev.message) || "worker error");
  },
  kill() {
    if (this.worker) { this.worker.onmessage = null; this.worker.onerror = null; this.worker.terminate(); this.worker = null; }
    for (const { reject } of this.pending.values()) reject(new Error("worker closed"));
    this.pending.clear();
  },
  onMessage(m) {
    this.lastMsg = performance.now();
    if (m.id && this.pending.has(m.id)) {
      const { resolve, reject } = this.pending.get(m.id);
      this.pending.delete(m.id);
      if (m.type === "error") reject(new Error(m.message)); else resolve(m);
      return;
    }
    if (m.type === "error") { this.handlers.error?.(m); return; }
    this.handlers[m.type]?.(m);
  },
  onDead(reason) { this.dead = true; this.handlers.dead?.(reason); },
  call(cmd, payload = {}) {
    return new Promise((resolve, reject) => {
      const id = this.seq++;
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ cmd, id, ...payload });
    });
  },
  send(cmd, payload = {}) { if (this.worker) this.worker.postMessage({ cmd, ...payload }); },
};

// ── visual state: morphs, snapped ribs, ghost ────────────────────────────────
const vis = {
  steps: null, morph: null, snaps: [], beads: [],
  setSteps(steps, now, animate) {
    const prev = this.steps;
    let k = 0;
    if (prev && prev.length && prev !== steps) k = clamp(firstDiff(prev, steps), 0, prev.length - 1);
    this.steps = steps;
    if (animate && prev && prev.length === steps.length + 1) {
      this.morph = { from: prev.length, to: steps.length, t0: now, dur: 620 };
      this.snaps.push({ k, prev, prevLen: prev.length, t0: now, dur: 620 });
    } else if (animate && prev && prev.length !== steps.length) {
      this.morph = { from: prev.length, to: steps.length, t0: now, dur: 420 };
    } else {
      this.morph = null; this.snaps = [];
    }
  },
  count(now) {
    if (!this.morph) return this.steps ? this.steps.length : 0;
    const a = ease((now - this.morph.t0) / this.morph.dur);
    return this.morph.from + (this.morph.to - this.morph.from) * a;
  },
  prune(now) {
    this.snaps = this.snaps.filter((s) => now - s.t0 < s.dur + 60);
    if (this.morph && now - this.morph.t0 > this.morph.dur + 60) this.morph = null;
  },
};

const canvas = $("stage");
const ctx = canvas.getContext("2d", { alpha: false });
let W = 0, H = 0, DPR = 1, L = null;

function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  L = layout(W, H, STYLE, S.n, Math.max(1, S.steps ? S.steps.length : 1), { centerY: centerY() });
}
function centerY() { return W < 620 ? 0.42 : 0.47; }

function drawSnappedOverlay(now) {
  if (!L || !vis.snaps.length) return;
  for (const sn of vis.snaps) {
    const age = clamp((now - sn.t0) / sn.dur, 0, 1);
    if (age >= 1) continue;
    const prev = sn.prev, prevLen = sn.prevLen;
    const LL = layout(W, H, STYLE, S.n, prevLen, { centerY: centerY() });
    const byte = prev[sn.k], i = byte >> 4, j = byte & 15;
    const x = LL.x0 + (sn.k + 0.5) * (LL.sw / prevLen);
    const t = REDUCED ? 0 : now / 1000;
    const ya0 = threadY(LL, i, x, t), yb0 = threadY(LL, j, x, t);
    const e = ease(age);
    const mid = (ya0 + yb0) / 2;
    const dir = mid < LL.cy ? -1 : 1;
    const lift = LL.spacing * (0.6 + 2.8 * e);
    const ya = ya0 + dir * lift, yb = yb0 + dir * lift * 0.55;
    const x2 = x + W * 0.035 * e;
    ctx.save();
    ctx.globalAlpha = (1 - e) * 0.85;
    ctx.strokeStyle = BONE;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, ya);
    ctx.quadraticCurveTo(x2 + LL.sw / Math.max(1, prevLen) * 0.5, (ya + yb) / 2, x2, yb);
    ctx.stroke();
    ctx.fillStyle = BONE;
    ctx.beginPath(); ctx.arc(x2, yb, 1.7, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(x, ya, 1.7, 0, 7); ctx.fill();
    ctx.restore();
  }
}

function drawGhost(now) {
  if (!vis.steps || !S.ghost) return;
  const age = (now - S.ghost.t0) / S.ghost.dur;
  if (age >= 1) { S.ghost = null; return; }
  const alpha = Math.sin(Math.PI * clamp(age, 0, 1)) * 0.24;
  drawCreature(ctx, W, H, STYLE, S.n, S.ghost.steps, {
    t: REDUCED ? 0 : now / 1000, showBeads: false, centerY: centerY(),
    ghost: { steps: S.ghost.steps, alpha }, hideRibs: false,
  });
}

function drawRubber(now) {
  if (!S.drag || !L) return;
  const { p, q, x } = S.drag;
  if (q === null || p === q) return;
  const t = REDUCED ? 0 : now / 1000;
  const xr = clamp(x, L.x0, L.x1);
  const ya = threadY(L, p, xr, t), yb = threadY(L, q, xr, t);
  ctx.save();
  ctx.strokeStyle = RED; ctx.globalAlpha = 0.85; ctx.lineWidth = 1.4; ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.moveTo(xr, ya); ctx.quadraticCurveTo(xr + 14, (ya + yb) / 2, xr, yb); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = RED;
  ctx.beginPath(); ctx.arc(xr, ya, 3, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(xr, yb, 3, 0, 7); ctx.fill();
  ctx.restore();
}

function render(now) {
  if (!S.steps || !L) return;
  vis.prune(now);
  window.__ribsDrawn = vis.steps.length;
  window.__beadFrame = (window.__beadFrame || 0) + 1;
  const t = REDUCED ? 0 : now / 1000;
  const beadT = REDUCED ? 3.1 : t; // static pose when reduced motion is on
  drawGhost(now);
  drawCreature(ctx, W, H, STYLE, S.n, vis.steps, {
    t, beadT, beads: S.beads, showBeads: true, showNumbers: true,
    centerY: centerY(), morphCount: vis.count(now),
    beadSpeed: 0.1, beadRadius: W < 620 ? 7.6 : 9.6,
  });
  drawSnappedOverlay(now);
  drawRubber(now);
}

// ── UI updates ───────────────────────────────────────────────────────────────
function setLine(html) {
  const el = $("line");
  if (el.dataset.html === html) return;
  el.dataset.html = html;
  el.innerHTML = html;               // only strings built in this file; never link data
  el.classList.toggle("on", html.length > 0);
}
function setMode(mode) {
  S.mode = mode;
  document.body.dataset.phase = mode;
  const running = mode === "live";
  $("stop").hidden = !(running && S.n === 16);
  $("beat").setAttribute("aria-pressed", mode === "editing" ? "true" : "false");
  $("editor").hidden = mode !== "editing";
  document.body.classList.toggle("editing", mode === "editing");
  window.__bloodline = snapshot();
}
function snapshot() {
  return {
    mode: S.mode, problem: S.problem, n: S.n, seed: S.seed,
    ribs: S.steps ? S.steps.length : 0, len: S.steps ? S.steps.length : 0,
    engineLen: S.engineLenNow, startLen: S.startLen, target: S.target,
    tried: S.tried, accepted: S.accepted, valid: S.valid, failing: S.failing,
    events: S.events.length, live: S.live, slowed: S.slowed, mps: S.mps,
    fps: Math.round(S.fps), wasmBytes: S.wasmBytes, share: S.shareLink,
    error: S.workerDead || null, frame: S.frame,
  };
}
function updateCount() {
  const len = S.steps ? S.steps.length : 0;
  $("from").textContent = String(S.startLen);
  $("now").textContent = String(len);
  $("count").setAttribute("aria-label", `${S.startLen} compare steps, now ${len}`);
}
function updateMeta() {
  $("mutants").textContent = fmt(S.tried);
  if (S.valid) {
    const cases = 1 << S.n;
    if (S.mode === "opening" && !(timeline && timeline.filling)) {
      $("cases").textContent = `checking ${fmt(cases)} cases`;
    } else {
      $("cases").textContent = `${fmt(cases)} of ${fmt(cases)} cases ${S.problem === 1 ? "median correct" : "sorted"}`;
    }
  } else if (S.failing >= 0) {
    $("cases").textContent = `fails case ${S.failing}`;
  }
  $("engine-line-how").textContent = engineLineText();
  $("speedline").textContent = engineLineText();
  updateFailing();
}
function engineLineText() {
  const kb = S.wasmBytes ? (S.wasmBytes / 1024).toFixed(1) : "…";
  const rate = S.live ? S.mps : (S.runMps || 0);
  const mps = rate > 0 ? `${(rate / 1e6).toFixed(2)}M\u00a0mutants/s${S.live ? "" : " (run)"}` : "engine idle";
  let s = `engine Blood 0.0.25 · ${kb} KB wasm · ${mps}`;
  if (S.slowed > 1 && (S.mode === "opening" || S.slowed)) s += ` · playback slowed ${Math.round(S.slowed)}× · real run ${fmtMs(S.runMs)}`;
  return s;
}
function updateFailing() {
  const el = $("failing");
  if (S.valid || S.failing < 0) { el.hidden = true; el.innerHTML = ""; return; }
  el.hidden = false;
  const bits = [];
  for (let p = 0; p < S.n; p++) bits.push((S.failing >> p) & 1 ? "1" : "0");
  el.innerHTML = `fails case ${S.failing} <span class="bits">${bits.join(" ")}</span>` +
    (S.mode === "broken" ? ` <button type="button" id="restore-rib">put it back</button>` : "");
  const btn = $("restore-rib");
  if (btn) btn.onclick = restoreRib;
}
function updateProblemsNav() {
  for (const btn of document.querySelectorAll(".problems button")) {
    const on = btn.dataset.problem === currentSlug();
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  }
}
function currentSlug() { return problemSlug(S.problem, S.n); }
function refreshCode(force) {
  if (!force && !$("drawer").classList.contains("open")) return;
  if ($("panel-code").hidden) return;
  const steps = S.steps;
  if (!steps) return;
  clearTimeout(refreshCode._t);
  refreshCode._t = setTimeout(async () => {
    try {
      const r = await client.call("print", { n: S.n, problem: S.problem, steps });
      $("code").textContent = r.src || "(the engine could not print this creature)";
    } catch (e) { /* worker busy or dead; next update retries */ }
  }, 120);
}
function updateShareHash() {
  if (!S.steps || !S.valid) return;
  S.shareLink = buildShare({ problem: S.problem, n: S.n, seed: S.seed, steps: S.steps });
  try { history.replaceState(null, "", location.pathname + location.search + S.shareLink); } catch (e) { /* ignore */ }
}
function updateTree() {
  const head = $("tree-head");
  const list = $("tree-list");
  const chart = $("tree-chart");
  const cctx = chart.getContext("2d");
  cctx.clearRect(0, 0, chart.width, chart.height);
  list.innerHTML = "";
  if (S.slowed > 0) head.textContent = `Real run: ${fmtMs(S.runMs)}, played back slowed about ${Math.round(S.slowed)}× for the opening.`;
  else head.textContent = S.events.length ? `${S.live ? "Live" : "Recorded"} improvements, in the order the engine recorded them.` : "No improvements recorded for this creature.";
  const pts = S.events.map((e) => ({ tried: e.tried, len: e.len }));
  if (!pts.length) return;
  const all = [{ tried: 1, len: S.startLen }, ...pts];
  const maxLen = Math.max(...all.map((p) => p.len)), minLen = Math.min(...all.map((p) => p.len));
  const maxT = Math.max(10, all[all.length - 1].tried);
  const px = (t) => 44 + (Math.log10(1 + t) / Math.log10(1 + maxT)) * (chart.width - 64);
  const py = (l) => 14 + ((maxLen - l) / Math.max(1, maxLen - minLen)) * (chart.height - 40);
  cctx.strokeStyle = "rgba(242,232,220,0.14)"; cctx.lineWidth = 1;
  for (let g = 0; g <= 2; g++) {
    const y = 14 + g * (chart.height - 40) / 2;
    cctx.beginPath(); cctx.moveTo(44, y); cctx.lineTo(chart.width - 20, y); cctx.stroke();
  }
  cctx.strokeStyle = RED; cctx.lineWidth = 2;
  cctx.beginPath();
  all.forEach((p, i) => { if (i === 0) cctx.moveTo(px(p.tried), py(p.len)); else cctx.lineTo(px(p.tried), py(p.len)); });
  cctx.stroke();
  cctx.fillStyle = BONE;
  for (const p of all) { cctx.beginPath(); cctx.arc(px(p.tried), py(p.len), 2.4, 0, 7); cctx.fill(); }
  cctx.fillStyle = "rgba(242,232,220,0.6)";
  cctx.font = '10px "IBM Plex Mono", monospace';
  cctx.fillText(`${maxLen} ribs`, 4, 16);
  cctx.fillText(`${minLen}`, 4, chart.height - 24);
  cctx.fillText("mutants tried →", chart.width - 118, chart.height - 4);
  for (let i = 0; i < pts.length; i++) {
    const li = document.createElement("li");
    if (i === pts.length - 1) li.className = "final";
    const a = document.createElement("span"); a.textContent = fmt(pts[i].tried) + " mutants";
    const b = document.createElement("b"); b.textContent = pts[i].len + " ribs";
    li.append(a, b);
    list.append(li);
  }
}

// ── engine messages ──────────────────────────────────────────────────────────
let timeline = null; // opening timeline {t0, played:0, locked:false, filled:false, lined:false, done:false}

function onReset(m) {
  S.wasmBytes = m.wasmBytes; S.abi = m.abi;
  S.startLen = m.target > 0 ? bubbleLen(S.problem, S.n) : m.len;
  S.target = m.target;
  S.tried = 0; S.accepted = 0; S.events = []; S.allEvents = [];
  S.runDone = false; S.slowed = 0; S.mps = 0; S.runMps = 0; S.runMs = 0; S.finalTried = 0;
  S.valid = true; S.failing = -1;
  S.championLen = (m.loaded ? m.len : S.startLen);
  if (m.loaded) {
    // a creature arrived in the link; the engine already re-checked it
    S.steps = null;
    S.mode = "loaded";
  }
  updateMeta();
  if (m.loaded) {
    // steps come from the parsed link (validated) or from best(); ask the engine
    client.call("best", {}).then((b) => {
      S.steps = b.steps;
      vis.steps = b.steps; vis.morph = null; vis.snaps = [];
      S.startLen = b.steps.length;
      S.engineLenNow = b.steps.length;
      S.valid = true; S.failing = -1;
      S.tried = 0;
      timeline = null;
      setMode("loaded");
      setLine("A creature from a link. Every case checked again.");
      updateCount(); updateMeta(); updateTree(); updateShareHash(); refreshCode(true);
    }).catch(() => {});
    return;
  }
  // fresh run
  S.steps = bubbleNetwork(S.n);
  vis.steps = S.steps; vis.morph = null; vis.snaps = []; S.ghost = null;
  S.engineLenNow = S.steps.length;
  S.beads = scrambledInput(S.n, S.seed + 17);
  updateCount(); updateMeta(); updateTree();
  if (S.pendingOpening) {
    S.pendingOpening = false;
    timeline = { t0: performance.now(), played: 0, locked: false, filled: false, lined: false, done: false };
    S.mode = "opening";
    document.body.dataset.phase = "opening";
    setLine("This is bubble sort.");
  } else {
    S.mode = "live";
    document.body.dataset.phase = "live";
    setLine(S.liveLine || "");
  }
}

function bubbleLen(problem, n) {
  // bubble sort step count; for the opening the reset gives the real start length
  return Math.floor(n * (n - 1) / 2);
}

function onProgress(m) {
  S.finalTried = m.tried;
  if (!(timeline && timeline.schedule && timeline.schedule.length)) S.tried = m.tried;
  S.accepted = m.accepted; S.mps = m.mps; S.engineLenNow = m.bestLen;
  for (const ev of m.events) S.allEvents.push(ev);
  if (S.mode === "live") {
    const wasEmpty = S.pending.length === 0;
    for (const ev of m.events) S.pending.push(ev);
    if (wasEmpty) S.pendingNext = 0;
  }
  updateMeta();
}

function onDone(m, capped) {
  S.finalTried = m.tried;
  S.accepted = m.accepted; S.runMs = m.elapsedMs;
  S.runMps = m.elapsedMs > 0 ? Math.round(m.tried * 1000 / m.elapsedMs) : m.mps;
  S.runAccepted = m.accepted;
  if (S.mode === "live") S.tried = m.tried;
  if (S.mode === "live") S.mps = m.mps; else S.mps = 0;
  for (const ev of m.events) {
    S.allEvents.push(ev);
    if (S.mode === "live") S.pending.push(ev);
  }
  S.live = false;
  S.runDone = true;
  $("stop").hidden = true;
  if (S.mode === "settled" || S.mode === "stalled") applyMissingEvents();
  if (S.mode === "opening") {
    // all improvements known; if playback hasn't reached 4 s yet, schedule now
    return;
  }
  if (S.mode === "live") {
    S.pendingNext = performance.now();
    if (capped) S.capped = true;
    if (m.bestLen <= 0) return;
    return;
  }
}

function onCapped(m) {
  S.capped = true;
  onDone(m, true);
}

// ── applying improvements (both playback and live) ───────────────────────────
function applyImprovement(ev, animate = true) {
  S.steps = ev.steps;
  S.events.push(ev);
  if (S.mode === "opening") S.tried = ev.tried;
  else S.tried = Math.max(S.tried, ev.tried);
  S.engineLenNow = ev.len;
  vis.setSteps(ev.steps, performance.now(), animate && !REDUCED);
  updateCount(); updateMeta(); updateTree(); refreshCode();
}

function applyMissingEvents() {
  let applied = false;
  for (const ev of S.allEvents) {
    if (!S.events.includes(ev)) { applyImprovement(ev, true); applied = true; }
  }
  if (!applied) return;
  if (finishOpening && S.mode === "settled") {
    if (S.tried < S.finalTried) S.tried = S.finalTried;
    updateCount(); updateMeta(); updateTree(); updateShareHash(); refreshCode();
  }
}

function finishOpening() {
  if (S.mode !== "opening") return;
  timeline = null;
  // make sure every recorded event has been applied
  for (const ev of S.allEvents) if (!S.events.includes(ev)) applyImprovement(ev, false);
  vis.steps = S.steps; vis.snaps = []; vis.morph = null;
  if (S.finalTried) S.tried = S.finalTried;
  $("cases").classList.remove("filling");
  const total = 1 << S.n;
  $("cases").textContent = `${fmt(total)} of ${fmt(total)} cases ${S.problem === 1 ? "median correct" : "sorted"}`;
  S.mode = "settled";
  document.body.dataset.phase = "settled";
  setLine("");
  updateCount(); updateMeta(); updateTree(); refreshCode(true); updateShareHash();
  window.__bloodline = snapshot();
}

document.addEventListener("click", (e) => {
  const b = e.target.closest && e.target.closest("[data-goto]");
  if (b) { e.preventDefault(); chooseProblem(b.dataset.goto); }
});

// ── problem switching ────────────────────────────────────────────────────────
function chooseProblem(slug, opts = {}) {
  const P = PROBLEMS[slug];
  if (!P) return;
  if (S.mode === "opening" || S.mode === "locking") finishOpening();
  closeShare();
  if (S.mode === "editing") exitEditing(true);
  S.problem = P.problem; S.n = P.n;
  S.seed = opts.seed ?? (slug === "sort10" ? 1 : 1 + Math.floor(Math.random() * 999999));
  S.pendingOpening = false;
  S.capped = false;
  S.engineLenNow = null;
  updateProblemsNav();
  S.beads = scrambledInput(S.n, S.seed + 17);
  S.beads = S.beads.map((v) => v); // values 0..n-1
  S.valid = true; S.failing = -1;
  S.steps = bubbleNetwork(S.n);
  vis.steps = S.steps; vis.morph = null; vis.snaps = [];
  resizeCanvasOnly();
  S.liveLine = slug === "sort16" ? "Sort 16: the best anyone has published is 60. Stop whenever you like."
    : slug === "median9" ? "Median of 9: the middle bead must come out right for all 512 cases." : "";
  startLiveRun();
  setLine(S.liveLine);
}

function startLiveRun() {
  S.mode = "live"; S.live = true; S.runDone = false; S.runMs = 0; S.events = []; S.allEvents = [];
  S.pending = []; S.pendingNext = 0; S.tried = 0; S.accepted = 0; S.mps = 0; S.startedRunAt = performance.now();
  S.valid = true; S.failing = -1;
  document.body.dataset.phase = "live";
  $("stop").hidden = S.n !== 16;
  $("stuck").hidden = true;
  updateCount(); updateMeta(); updateTree();
  client.send("init", { problem: S.problem, n: S.n, seed: S.seed, run: true });
}

function evolveAgain() {
  closeShare();
  if (S.mode === "editing") exitEditing(true);
  if (S.mode === "opening" || S.mode === "locking") finishOpening();
  S.seed = 1 + Math.floor(Math.random() * 999999);
  S.capped = false;
  S.beads = scrambledInput(S.n, S.seed + 17);
  S.steps = bubbleNetwork(S.n);
  vis.steps = S.steps; vis.morph = null; vis.snaps = []; S.ghost = null;
  S.championLen = S.steps.length;
  S.liveLine = "";
  startLiveRun();
  setLine("");
  toast(`Seed ${S.seed}`);
}

// ── break it / restore ───────────────────────────────────────────────────────
let breakState = null;

async function breakIt() {
  closeShare();
  if (S.mode === "editing") exitEditing(true);
  if (S.mode === "opening" || S.mode === "locking") finishOpening();
  if (S.mode === "broken" && breakState) { restoreRib(); return; }
  if (!S.steps || S.steps.length < 2) return;
  const n = S.steps.length;
  const order = Array.from({ length: n }, (_, i) => i).filter((k) => k % 2 === 0).concat(Array.from({ length: n }, (_, i) => i).filter((k) => k % 2 === 1)).slice(0, 24);
  for (const k of order) {
    const cand = removeAt(S.steps, k);
    let code;
    try { code = (await client.call("check", { n: S.n, problem: S.problem, steps: cand })).code; } catch (e) { return; }
    if (code !== 0) {
      breakState = { k, byte: S.steps[k], wasMode: S.mode, wasLen: S.steps.length };
      const prev = S.steps;
      S.steps = cand;
      vis.setSteps(cand, performance.now(), !REDUCED);
      S.valid = false; S.failing = code - 1;
      S.championLen = n;
      setMode("broken");
      setLine("");
      updateCount(); updateMeta(); updateTree(); refreshCode();
      S.shareLink = ""; 
      toast(`Rib ${k + 1} snaps off. Fails case ${code - 1}.`);
      return;
    }
  }
  toast("Every rib can come out and it still sorts. Try Beat it by hand.");
}

function restoreRib() {
  if (!breakState) return;
  const steps = insertAt(S.steps, breakState.k, breakState.byte);
  S.steps = steps;
  vis.setSteps(steps, performance.now(), false);
  S.valid = true; S.failing = -1;
  breakState = null;
  setMode("settled");
  updateCount(); updateMeta(); updateTree(); refreshCode(true); updateShareHash();
}

// ── beat it: the editor ──────────────────────────────────────────────────────
function enterEditing() {
  closeShare();
  if (S.mode === "opening" || S.mode === "locking") finishOpening();
  if (S.mode === "editing") return;
  breakState = breakState || null;
  S.editorReturn = S.steps.slice();
  S.championLen = S.valid ? S.steps.length : S.championLen;
  setMode("editing");
  setLine("Beat it: drag between threads to add a rib, tap a rib to remove it, or use the buttons below.");
  buildEditor();
  updateCount(); updateMeta();
}
function exitEditing(keepInvalid) {
  if (S.mode !== "editing") return;
  S.drag = null;
  if (!S.valid && !keepInvalid) {
    S.steps = S.editorReturn;
    vis.setSteps(S.steps, performance.now(), false);
    S.valid = true; S.failing = -1;
  }
  setMode(S.valid ? "settled" : "broken");
  setLine(beatVerdict());
  updateCount(); updateMeta(); updateTree(); refreshCode(true);
  if (S.valid) updateShareHash();
}
function buildEditor() {
  const si = $("sel-i"), sj = $("sel-j");
  if (si.options.length !== S.n) {
    si.innerHTML = ""; sj.innerHTML = "";
    for (let i = 0; i < S.n; i++) {
      const a = document.createElement("option"); a.value = String(i); a.textContent = String(i); si.append(a);
      const b = document.createElement("option"); b.value = String(i); b.textContent = String(i); sj.append(b);
    }
    si.value = "0"; sj.value = "1";
  }
  const chips = $("chips");
  chips.innerHTML = "";
  S.steps.forEach((byte, k) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = `${stepText(byte)} ×`;
    b.setAttribute("aria-label", `Remove rib ${k + 1}: compare ${stepText(byte)}`);
    if (!S.valid) b.classList.add("bad");
    b.onclick = () => editRemove(k);
    chips.append(b);
  });
  $("edit-count").textContent = String(S.steps.length);
}
let recheckSeq = 0;
async function recheck() {
  if (!S.steps) return;
  const seq = ++recheckSeq;
  let code;
  try { code = (await client.call("check", { n: S.n, problem: S.problem, steps: S.steps })).code; } catch (e) { return; }
  if (seq !== recheckSeq) return;
  S.valid = code === 0;
  S.failing = code === 0 ? -1 : (code === 0xffffffff ? -1 : code - 1);
  buildEditor();
  updateCount(); updateMeta();
  if (S.mode === "editing") setLine("Beat it: " + beatVerdict());
}
function beatVerdict() {
  if (!S.valid) return S.failing >= 0 ? `Not yet: fails case ${S.failing}.` : "Not yet.";
  const len = S.steps.length;
  const t = S.target;
  if (S.problem === 0 && S.n === 16) {
    if (t > 0 && len < t) return `You beat the best published (60) with ${len} ribs. Send this to the repo: that would be a new best known.`;
    if (t > 0 && len === t) return "You matched the best anyone has published (60).";
    return `Sorts everything with ${len} ribs. Best published is 60; ${len - 60} to go.`;
  }
  if (t > 0 && len < t) return `You found ${len}, shorter than the proven minimum ${t}. That cannot be right; check again.`;
  if (t > 0 && len === t) return `Sorts everything and matches the proven minimum (${t}) by hand.`;
  if (t > 0) return `Sorts everything with ${len} ribs; the proven minimum is ${t}.`;
  return `Sorts everything with ${len} ribs.`;
}
async function editAdd(i, j) {
  if (i === j) { toast("Pick two different threads."); return; }
  const lo = Math.min(i, j), hi = Math.max(i, j);
  const byte = (lo << 4) | hi;
  // insert at the position nearest the middle of the body if we know where the user was
  const k = S.dragAt != null ? clamp(Math.round(S.dragAt), 0, S.steps.length) : S.steps.length;
  S.dragAt = null;
  setEditingSteps(insertAt(S.steps, k, byte));
}
async function editRemove(k) {
  if (S.steps.length <= 1) return;
  setEditingSteps(removeAt(S.steps, k));
}
function setEditingSteps(steps) {
  const prev = S.steps;
  S.steps = steps;
  vis.setSteps(steps, performance.now(), !REDUCED);
  updateCount();
  recheck();
}

// canvas pointer editing
function nearestThread(x, y) {
  if (!L) return null;
  const t = REDUCED ? 0 : performance.now() / 1000;
  let best = null, bd = Infinity;
  for (let p = 0; p < S.n; p++) {
    const ty = threadY(L, p, x, t);
    const d = Math.abs(ty - y);
    if (d < bd) { bd = d; best = p; }
  }
  return bd <= L.spacing * 0.95 ? best : null;
}
function nearestRib(x, y) {
  if (!L || !S.steps) return null;
  const t = REDUCED ? 0 : performance.now() / 1000;
  const m = S.steps.length, gap = L.sw / Math.max(1, m);
  let best = null, bd = Infinity;
  for (let k = 0; k < m; k++) {
    const s = S.steps[k], i = s >> 4, j = s & 15;
    const rx = L.x0 + (k + 0.5) * gap;
    const ya = threadY(L, i, rx, t), yb = threadY(L, j, rx, t);
    // distance to the rib's bowed curve, sampled at three points
    const bow = STYLES[STYLE].ribBow * gap;
    for (const u of [0.25, 0.5, 0.75]) {
      const px = rx + bow * u * (1 - u) * 4 * 0.5;
      const py = ya + (yb - ya) * u;
      const d = Math.hypot(px - x, py - y);
      if (d < bd) { bd = d; best = k; }
    }
  }
  return bd <= 15 ? best : null;
}
canvas.addEventListener("pointerdown", (e) => {
  if (S.mode !== "editing") {
    // playing with the input: tap the creature to scramble the beads again
    if (S.steps && ["settled", "loaded", "live", "stalled", "broken"].includes(S.mode)) {
      S.beads = scrambledInput(S.n, Math.floor(Math.random() * 999983) + 1);
      S.scrambled = (S.scrambled || 0) + 1;
      toast("Input scrambled. The network sorts this input too.");
    }
    return;
  }
  canvas.setPointerCapture(e.pointerId);
  const x = e.clientX, y = e.clientY;
  const p = nearestThread(x, y);
  S.drag = { p, q: null, x, y, startX: x, startY: y, moved: false };
});
canvas.addEventListener("pointermove", (e) => {
  if (S.mode !== "editing" || !S.drag) return;
  const x = e.clientX, y = e.clientY;
  if (Math.hypot(x - S.drag.startX, y - S.drag.startY) > 8) S.drag.moved = true;
  S.drag.x = x; S.drag.y = y;
  if (S.drag.moved && S.drag.p !== null) S.drag.q = nearestThread(x, y);
});
canvas.addEventListener("pointerup", (e) => {
  if (S.mode !== "editing" || !S.drag) return;
  const d = S.drag; S.drag = null;
  const x = e.clientX, y = e.clientY;
  if (d.moved && d.p !== null && d.q !== null && d.p !== d.q) {
    const lo = Math.min(d.p, d.q), hi = Math.max(d.p, d.q);
    if (!L) return;
    const gap = L.sw / Math.max(1, S.steps.length);
    S.dragAt = (x - L.x0) / gap - 0.5;
    editAdd(lo, hi);
  } else if (!d.moved) {
    const k = nearestRib(x, y);
    if (k !== null) editRemove(k);
  }
});
canvas.addEventListener("pointercancel", () => { S.drag = null; });

$("sel-i").addEventListener("change", () => { if (+$("sel-j").value === +$("sel-i").value) $("sel-j").value = String((+$("sel-i").value + 1) % S.n); });
$("add-rib").addEventListener("click", () => editAdd(+$("sel-i").value, +$("sel-j").value));
$("done-edit").addEventListener("click", () => exitEditing(false));

// ── share ────────────────────────────────────────────────────────────────────
function closeShare() { $("share-pop").hidden = true; }
function openShare() {
  if (!S.valid || !S.steps) { toast("This creature does not sort yet. Fix it first."); return; }
  if (S.mode === "opening" || S.mode === "locking") finishOpening();
  const link = location.origin + location.pathname + buildShare({ problem: S.problem, n: S.n, seed: S.seed, steps: S.steps });
  S.shareLink = buildShare({ problem: S.problem, n: S.n, seed: S.seed, steps: S.steps });
  $("share-link").value = link;
  const canClip = typeof MediaRecorder !== "undefined" && "captureStream" in canvas;
  $("save-clip").hidden = !canClip;
  const label = problemLabel(S.problem, S.n);
  $("share-note").textContent = `${label} · ${S.steps.length} ribs · ${fmt(1 << S.n)} of ${fmt(1 << S.n)} cases checked. Link length ${link.length} characters.`;
  $("share-pop").hidden = false;
  $("copy-link").focus();
}
$("share").addEventListener("click", () => $("share-pop").hidden ? openShare() : closeShare());
$("copy-link").addEventListener("click", async () => {
  const link = $("share-link").value;
  try { await navigator.clipboard.writeText(link); toast("Link copied."); }
  catch (e) { $("share-link").select(); document.execCommand("copy"); toast("Link copied."); }
});
$("post-text").addEventListener("click", async () => {
  const link = $("share-link").value;
  const slug = problemSlug(S.problem, S.n);
  const label = problemLabel(S.problem, S.n);
  let text;
  if (slug === "sort16") {
    text = `I gave bubble sort a body and let it evolve in the browser. Now ${S.steps.length} steps for 16 values. The best anyone has published is 60. Can yours get there? Written in Blood. ${link}`;
  } else if (slug === "median9") {
    text = `I gave the median of 9 values a body and let it evolve in the browser. 36 steps are down to ${S.steps.length}; 19 is the proven minimum. Written in Blood. ${link}`;
  } else if (slug === "sort10") {
    text = S.steps.length === 29
      ? `I gave bubble sort a body and let it evolve in the browser. 45 steps became 29, the proven minimum. Written in Blood. The best published result for 16 values is 60. Can yours get there? ${link}`
      : `I gave bubble sort a body and let it evolve in the browser. 45 steps are down to ${S.steps.length}; 29 is the proven minimum. Written in Blood. ${link}`;
  } else {
    text = `I gave ${label.toLowerCase()} a body and let it evolve in the browser. Now ${S.steps.length} steps. Written in Blood. ${link}`;
  }
  try { await navigator.clipboard.writeText(text); toast("Post text copied."); } catch (e) { toast("Could not copy; select the link above."); }
});
$("save-image").addEventListener("click", () => exportImage());
$("save-clip").addEventListener("click", () => exportClip());

function exportCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return { c, x: c.getContext("2d") };
}
function paintCard(x, w, h, steps, bigText, subText, opts = {}) {
  x.fillStyle = "#0E0A0B"; x.fillRect(0, 0, w, h);
  drawCreature(x, w, h, STYLE, S.n, steps, {
    t: 2.4, beadT: opts.beadT ?? 3.1, beads: S.beads, showBeads: true, showNumbers: true,
    centerY: 0.5, beadRadius: w / 150,
  });
  x.fillStyle = BONE;
  x.textAlign = "left"; x.textBaseline = "alphabetic";
  x.font = `400 ${Math.round(h * 0.075)}px "Instrument Serif", Georgia, serif`;
  x.fillText("Bloodline", w * 0.05, h * 0.13);
  x.font = `${Math.round(h * 0.023)}px "IBM Plex Mono", monospace`;
  x.fillStyle = RED;
  x.fillText("Written in Blood", w * 0.05, h * 0.175);
  x.fillStyle = BONE; x.textAlign = "center";
  x.font = `400 ${Math.round(h * 0.15)}px "Instrument Serif", Georgia, serif`;
  x.fillText(bigText, w * 0.5, h * 0.8);
  x.font = `${Math.round(h * 0.019)}px "IBM Plex Mono", monospace`;
  x.fillStyle = "rgba(242,232,220,0.62)";
  x.fillText(subText, w * 0.5, h * 0.875);
  if (opts.foot) {
    x.textAlign = "left";
    x.font = `${Math.round(h * 0.017)}px "IBM Plex Mono", monospace`;
    x.fillText(opts.foot, w * 0.05, h * 0.95);
  }
}
async function exportImage() {
  const { c, x } = exportCanvas(1200, 675);
  const total = 1 << S.n;
  paintCard(x, 1200, 675, S.steps, String(S.steps.length),
    `${problemLabel(S.problem, S.n)} · ${fmt(total)} of ${fmt(total)} cases checked · ${S.steps.length} ribs`,
    { foot: "engine Blood 0.0.25, wasm in your browser" });
  const blob = await new Promise((res) => c.toBlob(res, "image/png"));
  download(blob, `bloodline-${problemSlug(S.problem, S.n)}-${S.steps.length}.png`);
  toast("Image saved.");
}

function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

async function exportClip() {
  const canClip = typeof MediaRecorder !== "undefined" && "captureStream" in canvas;
  if (!canClip) { toast("This browser cannot record video; the image is still available."); return; }
  const Wc = 960, Hc = 540;
  const { c, x } = exportCanvas(Wc, Hc);
  const stream = c.captureStream(30);
  const types = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];
  const mime = types.find((t) => MediaRecorder.isTypeSupported(t)) || "";
  let rec;
  try { rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 4_000_000 } : undefined); }
  catch (e) { toast("This browser cannot record video; the image is still available."); return; }
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const done = new Promise((res) => { rec.onstop = res; });
  rec.start();
  // clip: hold -> replay up to 5 real recorded improvements -> hold on the champion
  const evs = S.events.slice(-5).map((e) => e.steps);
  const seq = [S.steps];
  const startSteps = S.startLen === S.steps.length && S.allEvents.length ? bubbleNetwork(S.n) : null;
  const timelineSteps = [];
  if (startSteps && S.allEvents.length) {
    timelineSteps.push({ at: 0.0, steps: startSteps });
    const cand = S.allEvents.slice(-5);
    cand.forEach((e, i) => timelineSteps.push({ at: 1.4 + i * 0.85, steps: e.steps }));
  } else {
    timelineSteps.push({ at: 0.0, steps: S.steps });
  }
  const total = 1 << S.n;
  const started = performance.now();
  const DURATION = 6100;
  let raf = 0;
  const frame = () => {
    const now = performance.now();
    const tsec = (now - started) / 1000;
    let cur = timelineSteps[0].steps;
    for (const item of timelineSteps) if (tsec >= item.at) cur = item.steps;
    const prev = timelineSteps[Math.max(0, timelineSteps.findIndex((it) => it.steps === cur) - 1)]?.steps || cur;
    let morphCount = cur.length;
    const lastAt = timelineSteps[timelineSteps.length - 1].at;
    if (tsec < lastAt + 0.8 && cur !== prev) {
      const seg = timelineSteps.find((it) => it.steps === cur).at;
      const u = ease((tsec - seg) / 0.55);
      morphCount = prev.length + (cur.length - prev.length) * u;
    }
    x.fillStyle = "#0E0A0B"; x.fillRect(0, 0, Wc, Hc);
    drawCreature(x, Wc, Hc, STYLE, S.n, cur, {
      t: 1.2 + tsec * 0.6, beadT: 2 + tsec, beads: S.beads, showBeads: true, showNumbers: true,
      centerY: 0.47, morphCount, beadRadius: 6.2,
    });
    x.fillStyle = BONE; x.textAlign = "left"; x.textBaseline = "alphabetic";
    x.font = '400 40px "Instrument Serif", Georgia, serif';
    x.fillText("Bloodline", Wc * 0.05, Hc * 0.13);
    x.font = '12px "IBM Plex Mono", monospace'; x.fillStyle = RED;
    x.fillText("Written in Blood", Wc * 0.05, Hc * 0.18);
    x.fillStyle = BONE; x.textAlign = "center";
    x.font = '400 92px "Instrument Serif", Georgia, serif';
    x.fillText(String(cur.length), Wc * 0.5, Hc * 0.84);
    x.font = '13px "IBM Plex Mono", monospace'; x.fillStyle = "rgba(242,232,220,0.65)";
    x.fillText(`${problemLabel(S.problem, S.n)} · ${fmt(total)} of ${fmt(total)} cases checked · ${cur.length} ribs`, Wc * 0.5, Hc * 0.91);
    if (now - started < DURATION) raf = requestAnimationFrame(frame);
    else if (rec.state !== "inactive") rec.stop();
  };
  raf = requestAnimationFrame(frame);
  setTimeout(() => { if (rec.state !== "inactive") rec.stop(); }, DURATION + 800);
  await done;
  cancelAnimationFrame(raf);
  const ext = mime.includes("mp4") ? "mp4" : "webm";
  download(new Blob(chunks, { type: mime || "video/webm" }), `bloodline-${problemSlug(S.problem, S.n)}-${S.steps.length}.${ext}`);
  toast("Clip saved.");
}

// ── drawer ───────────────────────────────────────────────────────────────────
function openDrawer(tab = "code") {
  const d = $("drawer");
  d.classList.add("open");
  d.setAttribute("aria-hidden", "false");
  $("drawer-open").setAttribute("aria-expanded", "true");
  showTab(tab);
  updateTree(); refreshCode(true);
}
function closeDrawer() {
  const d = $("drawer");
  d.classList.remove("open");
  d.setAttribute("aria-hidden", "true");
  $("drawer-open").setAttribute("aria-expanded", "false");
}
function showTab(tab) {
  for (const t of document.querySelectorAll(".tabs button")) t.setAttribute("aria-selected", t.dataset.tab === tab ? "true" : "false");
  $("panel-code").hidden = tab !== "code";
  $("panel-tree").hidden = tab !== "tree";
  $("panel-how").hidden = tab !== "how";
  if (tab === "code") refreshCode(true);
  if (tab === "tree") updateTree();
}
for (const t of document.querySelectorAll(".tabs button")) t.addEventListener("click", () => showTab(t.dataset.tab));
$("drawer-open").addEventListener("click", () => $("drawer").classList.contains("open") ? closeDrawer() : openDrawer("code"));
$("drawer-close").addEventListener("click", closeDrawer);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { closeDrawer(); closeShare(); if (S.mode === "editing") exitEditing(false); }
});
for (const b of document.querySelectorAll(".problems button")) b.addEventListener("click", () => chooseProblem(b.dataset.problem));

// ── controls wiring ──────────────────────────────────────────────────────────
$("again").addEventListener("click", evolveAgain);
$("break").addEventListener("click", breakIt);
$("beat").addEventListener("click", () => (S.mode === "editing" ? exitEditing(false) : enterEditing()));
$("stop").addEventListener("click", () => { client.send("stop", {}); S.live = false; setMode("settled"); setLine(`Stopped at ${S.steps.length} ribs after ${fmt(S.tried)} mutants.`); S.mps = 0; updateMeta(); updateShareHash(); });

let toastTimer = 0;
function toast(msg) {
  const el = $("toast");
  el.textContent = msg; el.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("on"), 2600);
}

// ── main loop ────────────────────────────────────────────────────────────────
let lastFrame = performance.now(), fpsAcc = 0, fpsN = 0;

function loop(now) {
  const dt = now - lastFrame; lastFrame = now;
  S.frame++;
  if (dt > 0 && dt < 500) { fpsAcc += 1000 / dt; fpsN++; if (fpsN >= 20) { S.fps = fpsAcc / fpsN; fpsAcc = 0; fpsN = 0; } }

  // watchdog: a live engine that goes quiet for 2.5 s is treated as dead
  if (S.live && !client.dead && client.worker && now - client.lastMsg > 2500) {
    S.workerDead = "engine stopped responding";
    client.onDead("engine stopped responding");
  }

  // reduced motion: no timeline; when the run is done, jump to the result
  if (timeline && S.mode === "opening" && REDUCED) {
    if (S.runDone && S.allEvents.length) {
      finishOpening();
      setLine(`Nobody told it how. <button type="button" data-goto="sort16">Can you beat it at 16?</button>`);
    }
  }
  // opening timeline: 0-2 appear, 2-4 beads, 4-~19.3 playback, 20 lock, 20.4 fill, 23 line
  if (timeline && S.mode === "opening" && !REDUCED) {
    const el = (now - timeline.t0) / 1000;
    if (el >= PLAY_START && !timeline.schedule && S.allEvents.length) {
      const E = S.allEvents.length;
      timeline.liveStart = S.runDone ? null : now;
      timeline.played = 0;
      timeline.pace = 0;
      if (timeline.liveStart === null) {
        timeline.schedule = S.allEvents.map((ev, k) => ({ ev, at: PLAY_START + (PLAY_END - PLAY_START) * Math.pow(k / Math.max(1, E - 1), 1.62) }));
        if (S.runMs > 0) S.slowed = Math.max(1, (PLAY_END - PLAY_START) / Math.max(0.05, S.runMs / 1000));
        updateMeta();
      } else {
        timeline.schedule = []; // arrival-driven
      }
    }
    if (timeline.schedule && !timeline.playedAll) {
      if (timeline.liveStart === null) {
        while (timeline.played < timeline.schedule.length && el >= timeline.schedule[timeline.played].at) {
          applyImprovement(timeline.schedule[timeline.played].ev, true);
          timeline.played++;
        }
        timeline.allApplied = timeline.played >= timeline.schedule.length;
      } else {
        while (timeline.played < S.allEvents.length && now >= (timeline.pace || 0)) {
          applyImprovement(S.allEvents[timeline.played], true);
          timeline.played++;
          timeline.pace = now + (REDUCED ? 0 : 200);
        }
        timeline.allApplied = S.runDone && timeline.played >= S.allEvents.length;
      }
      if (timeline.allApplied && el >= LOCK_AT) {
        timeline.playedAll = true;
        timeline.locked = true;
        lockCountOnly();
      }
    }
    if (timeline.playedAll) {
      if (!timeline.filling && el >= FILL_AT) { timeline.filling = true; fillCases(); }
      if (!timeline.closed && el >= LINE_AT) {
        timeline.closed = true;
        finishOpening();
        setLine(`Nobody told it how. <button type="button" data-goto="sort16">Can you beat it at 16?</button>`);
      }
    }
  }

  // live pacing of events (readable, one every ~110 ms)
  if (S.mode === "live" && S.pending.length && now >= S.pendingNext) {
    const ev = S.pending.shift();
    applyImprovement(ev, true);
    S.pendingNext = now + (REDUCED ? 0 : 120);
  }
  if (S.mode === "live" && S.runDone && S.pending.length === 0) {
    if (S.steps.length <= S.target || S.target === 0 || S.capped) settleLive();
  }

  // ghost: a real failed mutant (current creature minus one rib that fails the check)
  if (!REDUCED && !S.ghost && S.steps && S.valid && S.steps.length > 2 && (S.mode === "settled" || S.mode === "live") && now - (loop._ghostAt || 0) > 2300) {
    loop._ghostAt = now;
    const k = Math.floor(Math.random() * S.steps.length);
    const cand = removeAt(S.steps, k);
    client.call("check", { n: S.n, problem: S.problem, steps: cand }).then((r) => {
      if (r.code !== 0 && !S.ghost) { S.ghost = { steps: cand, t0: performance.now(), dur: 1000 }; S.ghostCount = (S.ghostCount || 0) + 1; }
    }).catch(() => {});
  }

  if (S.steps) render(now);
  if (timeline) updateTimelineText(now);
  window.__bloodline = snapshot();
  window.__blVisCount = vis.count(now);
  requestAnimationFrame(loop);
}

function lockCountOnly() {
  $("now").classList.add("locked", "pulse");
  setTimeout(() => $("now").classList.remove("pulse"), 950);
}
function fillCases() {
  const total = 1 << S.n;
  const start = performance.now();
  const stepFill = () => {
    const u = clamp((performance.now() - start) / (FILL_DUR * 1000), 0, 1);
    $("cases").textContent = `${fmt(Math.round(total * ease(u)))} of ${fmt(total)} cases ${S.problem === 1 ? "median correct" : "sorted"}`;
    if (u < 1) requestAnimationFrame(stepFill);
    else $("cases").textContent = `${fmt(total)} of ${fmt(total)} cases ${S.problem === 1 ? "median correct" : "sorted"}`;
  };
  requestAnimationFrame(stepFill);
}
function updateTimelineText(now) {
  if (!timeline) return;
  const el = (now - timeline.t0) / 1000;
  if (el < 2) setLine("This is bubble sort.");
  else if (el < PLAY_START) {
    // beads pass through: no new copy, the creature does the talking
  } else if (el < LOCK_AT) {
    if (!timeline.playedAll) {
      const real = S.runMs > 0 ? ` · real run ${fmtMs(S.runMs)}` : "";
      if (S.slowed > 1) {
        $("speedline").textContent = engineLineText();
      }
    }
  } else if (el >= LINE_AT && !timeline.lined) {
    timeline.lined = true;
    setLine(`Nobody told it how. <button type="button" data-goto="sort16">Can you beat it at 16?</button>`);
  }
}

function settleLive() {
  S.live = false;
  S.slowed = 0;
  $("stop").hidden = true;
  if (S.capped && S.steps.length > S.target) {
    S.capped = false;
    setMode("stalled");
    openStalled();
    updateShareHash();
    return;
  }
  setMode("settled");
  setLine(beatVerdict());
  S.mps = 0;
  updateMeta(); updateTree(); refreshCode(true); updateShareHash();
}
function openStalled() {
  const el = $("stuck");
  el.hidden = false;
  el.innerHTML = `stuck at ${S.steps.length} ribs after ${fmt(S.tried)} mutants. ${S.target} is the proven minimum. <button type="button" id="seed-again">Try another seed</button>`;
  $("seed-again").onclick = evolveAgain;
  setLine("");
  S.mps = 0;
  updateMeta();
}

// ── restore UI after a dead worker ───────────────────────────────────────────
let resumeAfterRestart = null;
function onWorkerDead(reason) {
  S.live = false;
  S.workerDead = reason;
  for (const { reject } of client.pending.values()) reject(new Error(reason));
  client.pending.clear();
  $("restart-bar").hidden = false;
  $("restart-msg").textContent = "The engine stopped responding.";
}
async function restartWorker() {
  $("restart-bar").hidden = true;
  S.workerDead = null;
  S.workerRestarts++;
  client.spawn();
  // re-load the creature on screen as a link (validated) or restart the problem
  if (S.steps && S.valid) {
    client.send("load", { problem: S.problem, n: S.n, seed: S.seed, steps: S.steps });
  } else {
    S.pendingOpening = false;
    client.send("init", { problem: S.problem, n: S.n, seed: S.seed, run: true });
  }
  toast("Engine restarted.");
}

// ── boot ─────────────────────────────────────────────────────────────────────
function resizeCanvasOnly() {
  resize();
}
window.addEventListener("resize", () => { resize(); });
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    if (S.live) { client.send("stop", {}); S.pausedByHide = true; S.live = false; }
  } else if (S.pausedByHide) {
    S.pausedByHide = false;
    startOrResume();
  }
});
function startOrResume() {
  if (S.mode === "opening" || S.mode === "locking") return; // opening clock keeps its schedule
  if (S.mode === "live") { client.send("start", {}); S.live = true; }
}

async function boot() {
  if (typeof WebAssembly === "undefined") { showFallback(); return; }
  resize();
  client.spawn();
  client.handlers = {
    reset: onReset, progress: onProgress, done: onDone, capped: onCapped,
    stopped: (m) => { S.live = false; },
    dead: (reason) => onWorkerDead(reason),
    loadRefused: () => {
      toast("That creature does not sort. Showing the normal run.");
      try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* ignore */ }
      S.problem = 0; S.n = 10; S.seed = 1; S.pendingOpening = true;
      S.beads = scrambledInput(10, 18);
      updateProblemsNav(); resize();
      client.send("init", { problem: 0, n: 10, seed: 1, run: true });
    },
    error: (m) => {
      toast("Engine error: " + m.message);
      if (S.mode === "boot") {
        S.problem = 0; S.n = 10; S.seed = 1; S.pendingOpening = true;
        S.beads = scrambledInput(10, 18);
        updateProblemsNav(); resize();
        client.send("init", { problem: 0, n: 10, seed: 1, run: true });
      }
    },
  };
  let parsed = null;
  if (location.hash && location.hash.length > 1) parsed = parseShare(location.hash);
  if (location.hash && location.hash.length > 1 && (!parsed || !parsed.ok)) {
    toast("That link is not a valid creature. Showing the normal run.");
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* ignore */ }
    parsed = null;
  }
  // preload worker and engine
  try {
    const boot = await client.call("bubble", { n: 10 }).catch(() => null);
    // first real command
    if (parsed && parsed.ok) {
      S.problem = parsed.problem; S.n = parsed.n; S.seed = parsed.seed;
      S.beads = scrambledInput(S.n, S.seed + 17);
      updateProblemsNav();
      resize();
      client.send("load", { problem: parsed.problem, n: parsed.n, seed: parsed.seed, steps: parsed.steps });
    } else {
      S.problem = 0; S.n = 10; S.seed = 1; S.pendingOpening = true;
      S.beads = scrambledInput(10, 18);
      updateProblemsNav();
      resize();
      client.send("init", { problem: 0, n: 10, seed: 1, run: true });
    }
    window.__bloodline = snapshot();
    loop._ghostAt = performance.now();
    if (document.fonts && document.fonts.ready) {
      // bead sprites bake the numeral, so wait for the two fonts before the first frame
      Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1200))]).then(() => requestAnimationFrame(loop));
    } else requestAnimationFrame(loop);
  } catch (err) {
    showFallback();
  }
}

function showFallback() {
  $("fallback").hidden = false;
  S.mode = "fallback";
  document.body.dataset.phase = "fallback";
  setLine("Recorded run, not live. Bubble sort on 10 values: 45 ribs to 29.");
  // a recorded run, clearly labelled: the real 29-step champion from the repo's evidence
  const rec = window.__RECORDED || null;
  if (rec) {
    S.steps = Uint8Array.from(rec.steps);
    vis.steps = S.steps;
    S.n = 10; S.problem = 0; S.startLen = 45; S.target = 29;
    S.valid = true; S.tried = rec.tried; S.accepted = rec.accepted;
    S.runMs = rec.ms; S.mps = 0; S.live = false;
    S.engineLenNow = S.steps.length;
    S.beads = scrambledInput(10, 1);
    resize();
    updateCount(); updateMeta();
    window.__bloodline = snapshot();
    requestAnimationFrame(loop);
  }
}
window.addEventListener("error", (e) => { /* keep the page alive; toast is enough */ });
$("restart").addEventListener("click", restartWorker);
setInterval(() => { if (S.workerDead && $("restart-bar").hidden === false) { /* leave the button visible */ } }, 1000);

// small read-only probes for the automated tests
window.__blThreadY = (p, x) => (L ? threadY(L, p, x, REDUCED ? 0 : performance.now() / 1000) : 0);
window.__blRibPoint = (k) => {
  if (!L || !S.steps || k < 0 || k >= S.steps.length) return null;
  const t = REDUCED ? 0 : performance.now() / 1000;
  const gap = L.sw / S.steps.length;
  const x = L.x0 + (k + 0.5) * gap;
  const b = S.steps[k], i = b >> 4, j = b & 15;
  const ya = threadY(L, i, x, t), yb = threadY(L, j, x, t);
  return { x, y: (ya + yb) / 2 };
};

// exposed for the automated tests
window.__bl = {
  state: S, client, vis, chooseProblem, finishOpening, evolveAgain, breakIt, enterEditing, exitEditing,
  openShare, openDrawer, showTab, restartWorker, render, snapshot,
  progress: () => client.call("best", {}),
};

boot();
