// shares.js — share links carry the creature itself, after the # so browsers
// never send it to a server. Everything in a link is hostile input.

import { b64urlEncode, b64urlDecode } from "./engine.js";

export const SHARE_VERSION = 1;
export const MAX_STEPS = 160;

export function buildShare({ problem, n, seed, steps }) {
  const p = problem === 1 ? "m" : "s";
  return `#v${SHARE_VERSION}/${p}/${n}/${seed}/${b64urlEncode(steps)}`;
}

function problemOk(problem, n) {
  if (!Number.isInteger(n) || n < 2 || n > 16) return false;
  if (problem === 0) return true;
  if (problem === 1) return n >= 3 && n <= 9 && n % 2 === 1;
  return false;
}

/**
 * Parses location.hash. Never throws, never evaluates anything.
 * Returns { ok:true, problem, n, seed, steps } or { ok:false, reason }.
 * A structurally valid creature still has to pass the engine's check before
 * the page calls it valid.
 */
export function parseShare(hash) {
  try {
    if (typeof hash !== "string") return { ok: false, reason: "not a string" };
    const h = hash.startsWith("#") ? hash.slice(1) : hash;
    if (h.length === 0 || h.length > 512) return { ok: false, reason: "length" };
    const parts = h.split("/");
    if (parts.length !== 5) return { ok: false, reason: "shape" };
    const [ver, p, nStr, seedStr, stepsStr] = parts;
    if (ver !== `v${SHARE_VERSION}`) return { ok: false, reason: "version" };
    if (p !== "s" && p !== "m") return { ok: false, reason: "problem" };
    if (!/^([1-9][0-9]?)$/.test(nStr)) return { ok: false, reason: "n" };
    if (!/^(0|[1-9][0-9]{0,14})$/.test(seedStr)) return { ok: false, reason: "seed" };
    const n = Number(nStr);
    const seed = Number(seedStr);
    if (!Number.isSafeInteger(seed)) return { ok: false, reason: "seed" };
    const problem = p === "m" ? 1 : 0;
    if (!problemOk(problem, n)) return { ok: false, reason: "problem size" };
    if (stepsStr.length === 0 || stepsStr.length > 256) return { ok: false, reason: "steps length" };
    if (!/^[A-Za-z0-9_-]+$/.test(stepsStr)) return { ok: false, reason: "steps alphabet" };
    const steps = b64urlDecode(stepsStr);
    if (!steps) return { ok: false, reason: "steps base64" };
    if (b64urlEncode(steps) !== stepsStr) return { ok: false, reason: "non-canonical" };
    if (steps.length > MAX_STEPS) return { ok: false, reason: "too long" };
    for (const s of steps) {
      const i = s >> 4, j = s & 15;
      if (i >= j || j >= n) return { ok: false, reason: "bad step" };
    }
    return { ok: true, problem, n, seed, steps };
  } catch (e) {
    return { ok: false, reason: "exception" };
  }
}

/** Human label for a problem. */
export function problemLabel(problem, n) {
  if (problem === 1) return `median of ${n}`;
  if (n === 10) return "sort 10";
  if (n === 16) return "sort 16";
  return `sort ${n}`;
}

export function problemSlug(problem, n) {
  return problem === 1 ? `median${n}` : `sort${n}`;
}
