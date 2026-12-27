// engine.js — thin bridge to the Blood engine (wasm32-unknown-unknown, zero imports).
//
// The module owns one 224-byte state block plus scratch buffers in its linear
// memory. Every call takes and returns plain numbers and byte arrays; no
// function here decides anything about evolution. Blood does.

export const BLOOD_VERSION = "0.0.25";
export const ABI = 1;
export const EVENT_BYTES = 176;
export const MAX_EVENTS = 128;
// Versioned file name: safe to cache as immutable. Matches web/wasm/bloodline-<sha8>.wasm.
export const ENGINE_FILE = "wasm/bloodline-5a314a66.wasm";
const OUT_BYTES = 16384;

export async function loadEngine(url = ENGINE_FILE) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`engine fetch failed: ${res.status}`);
  const bytes = await res.arrayBuffer();
  return instantiateEngine(bytes, url);
}

export async function instantiateEngine(bytes, url = ENGINE_FILE) {
  const mod = new WebAssembly.Module(bytes);
  const imports = WebAssembly.Module.imports(mod);
  if (imports.length !== 0) throw new Error("engine must have zero imports");
  const inst = new WebAssembly.Instance(mod, {});
  const e = inst.exports;
  if (e.__wasm_call_ctors) e.__wasm_call_ctors();
  return new Engine(e, url, bytes.byteLength);
}

export class Engine {
  constructor(e, url, wasmBytes) {
    this.e = e;
    this.url = url;
    this.wasmBytes = wasmBytes;
    this.abi = e.bl_abi() >>> 0;
    if (this.abi !== ABI) throw new Error(`engine ABI ${this.abi}, page expects ${ABI}`);
    this.stateBytes = e.bl_state_size() >>> 0;
    this.state = e.blood_alloc(this.stateBytes, 8) >>> 0;
    this.evCap = MAX_EVENTS * EVENT_BYTES;
    this.ev = e.blood_alloc(this.evCap, 8) >>> 0;
    this.outCap = OUT_BYTES;
    this.out = e.blood_alloc(this.outCap, 8) >>> 0;
    this.scratchCap = 4096;
    this.scratch = e.blood_alloc(this.scratchCap, 1) >>> 0;
    if (!this.state || !this.ev || !this.out || !this.scratch) throw new Error("engine allocator failed");
  }

  /** Resets to the starting creature. Returns the starting length and target. */
  init(problem, n, seed) {
    const len = this.e.bl_init(this.state, problem, n, BigInt(seed)) >>> 0;
    return { len, target: this.e.bl_target(this.state) >>> 0, stopped: (this.e.bl_stopped(this.state) >>> 0) === 1 };
  }

  /** Tries up to `budget` mutants. Returns progress plus improvement events. */
  step(budget) {
    const w = this.e.bl_step(this.state, budget, this.ev, this.evCap) >>> 0;
    const events = [];
    if (w > 0) {
      const dv = new DataView(this.e.memory.buffer, this.ev, w * EVENT_BYTES);
      for (let k = 0; k < w; k++) {
        const off = k * EVENT_BYTES;
        const tried = Number(dv.getBigUint64(off, true));
        const len = dv.getUint32(off + 8, true);
        const steps = new Uint8Array(this.e.memory.buffer, this.ev + off + 16, len).slice();
        events.push({ tried, len, steps });
      }
    }
    return {
      events,
      bestLen: this.e.bl_best_len(this.state) >>> 0,
      tried: Number(this.e.bl_tried(this.state)),
      accepted: Number(this.e.bl_accepted(this.state)),
      stopped: (this.e.bl_stopped(this.state) >>> 0) === 1,
    };
  }

  target() { return this.e.bl_target(this.state) >>> 0; }
  bestLen() { return this.e.bl_best_len(this.state) >>> 0; }
  tried() { return Number(this.e.bl_tried(this.state)); }
  accepted() { return Number(this.e.bl_accepted(this.state)); }
  stopped() { return (this.e.bl_stopped(this.state) >>> 0) === 1; }
  memoryBytes() { return this.e.memory.buffer.byteLength; }

  /** Copy of the current creature. */
  best() {
    const len = this.e.bl_best(this.state, this.out, this.outCap) >>> 0;
    return new Uint8Array(this.e.memory.buffer, this.out, len).slice();
  }

  _putScratch(steps) {
    if (steps.length > this.scratchCap) {
      this.e.blood_free(this.scratch, this.scratchCap);
      this.scratchCap = Math.max(this.scratchCap, steps.length);
      this.scratch = this.e.blood_alloc(this.scratchCap, 1) >>> 0;
    }
    new Uint8Array(this.e.memory.buffer, this.scratch, steps.length).set(steps);
  }

  /** Loads a validated creature from a share link. Returns its length or 0. */
  loadCreature(problem, n, seed, steps) {
    this._putScratch(steps);
    return this.e.bl_set(this.state, problem, n, BigInt(seed), this.scratch, steps.length) >>> 0;
  }

  /** 0 valid; failing case + 1 invalid; 0xFFFFFFFF malformed. */
  check(n, problem, steps) {
    this._putScratch(steps);
    return this.e.bl_check(n, problem, this.scratch, steps.length) >>> 0;
  }

  /** Blood source for the creature, or "" when it cannot be printed. */
  print(n, problem, steps) {
    this._putScratch(steps);
    const len = this.e.bl_print(n, problem, this.scratch, steps.length, this.out, this.outCap) >>> 0;
    return new TextDecoder().decode(new Uint8Array(this.e.memory.buffer, this.out, len));
  }

  /** The starting bubble creature for n. */
  bubble(n) {
    const len = this.e.bl_bubble(n, this.out, this.outCap) >>> 0;
    return new Uint8Array(this.e.memory.buffer, this.out, len).slice();
  }
}

export function b64urlEncode(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlDecode(text) {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) return null;
  const pad = text.length % 4 === 0 ? "" : text.length % 4 === 2 ? "==" : "=";
  let s;
  try { s = atob(text.replace(/-/g, "+").replace(/_/g, "/") + pad); } catch { return null; }
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
