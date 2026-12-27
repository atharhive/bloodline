// creature.js — the creature IS the program: threads are values, ribs are
// compare-and-swap steps, beads are the values moving through them.
//
// Geometry and rendering only. Every number on screen comes from the caller's
// real step list; nothing here invents a rib or a bead.
//
// Styles: "plate" (glowing deep-sea animal), "engraving" (straight wires,
// vertical comparators, scientific plate), "sonar" (mono instrument).

export const BONE = "#F2E8DC";
export const RED = "#E5263A";
export const BG = "#0E0A0B";

// Bead gradient, the only other colour: deep-sea teal -> amber -> coral.
const GRAD = [
  [0.0, [64, 214, 196]],
  [0.5, [246, 197, 107]],
  [1.0, [255, 92, 124]],
];

export function beadColor(value, n, alpha = 1) {
  const t = n <= 1 ? 0 : Math.max(0, Math.min(1, value / (n - 1)));
  let a = GRAD[0], b = GRAD[GRAD.length - 1];
  for (let i = 0; i < GRAD.length - 1; i++) if (t >= GRAD[i][0] && t <= GRAD[i + 1][0]) { a = GRAD[i]; b = GRAD[i + 1]; break; }
  const u = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
  const c = a[1].map((v, k) => Math.round(v + (b[1][k] - v) * u));
  return `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
}

export const STYLES = {
  plate: {
    threads: "curved", envelope: true, drift: 1.0, ribBow: 0.55, ribWidth: 1.25, ribAlpha: 0.42,
    nodeDots: true, threadGlow: true, threadAlpha: 0.6, beadGlow: true, beadRadius: 1.0, grid: false,
    stroke: null, dashed: false, threadWidth: 1.3,
  },
  engraving: {
    threads: "straight", envelope: false, drift: 0.0, ribBow: 0.0, ribWidth: 1.1, ribAlpha: 0.85,
    nodeDots: false, threadGlow: false, threadAlpha: 0.95, beadGlow: false, beadRadius: 0.95, grid: false,
    stroke: BONE, dashed: false, threadWidth: 1.0, double: true,
  },
  sonar: {
    threads: "curved", envelope: true, drift: 0.35, ribBow: 0.18, ribWidth: 1.0, ribAlpha: 0.6,
    nodeDots: false, threadGlow: false, threadAlpha: 0.32, beadGlow: false, beadRadius: 0.8, grid: true,
    stroke: null, dashed: true, threadWidth: 1.0,
  },
};

const spriteCache = new Map();
const bgCache = new Map();

/** Bead sprites: glow, body and numeral baked once per (value, n, radius). */
function beadSprite(v, n, r) {
  const key = `${v}|${n}|${r.toFixed(1)}`;
  const hit = spriteCache.get(key);
  if (hit) return hit;
  const css = Math.ceil(r * 7);
  const c = document.createElement("canvas");
  c.width = css * 2; c.height = css * 2;
  const g = c.getContext("2d");
  const cx = css, cy = css, r2 = r * 2;
  const col = beadColor(v, n);
  const glow = g.createRadialGradient(cx, cy, 0, cx, cy, r2 * 3.4);
  glow.addColorStop(0, beadColor(v, n, 0.55));
  glow.addColorStop(0.45, beadColor(v, n, 0.18));
  glow.addColorStop(1, beadColor(v, n, 0));
  g.fillStyle = glow; g.beginPath(); g.arc(cx, cy, r2 * 3.4, 0, 7); g.fill();
  const body = g.createRadialGradient(cx - r2 * 0.3, cy - r2 * 0.35, r2 * 0.1, cx, cy, r2);
  body.addColorStop(0, "#ffffff"); body.addColorStop(0.35, col); body.addColorStop(1, beadColor(v, n, 0.85));
  g.fillStyle = body; g.beginPath(); g.arc(cx, cy, r2, 0, 7); g.fill();
  g.fillStyle = "rgba(10,7,8,0.96)";
  g.font = `500 ${Math.round(r2 * 1.1)}px "IBM Plex Mono", ui-monospace, monospace`;
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(String(v), cx, cy + 0.6);
  const sp = { c, css };
  spriteCache.set(key, sp);
  return sp;
}

function backgroundSprite(styleName, W, H) {
  const key = `${styleName}|${W}|${H}`;
  const hit = bgCache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  if (styleName === "plate") {
    const grad = g.createRadialGradient(W * 0.5, H * 0.58, 10, W * 0.5, H * 0.58, Math.max(W, H) * 0.75);
    grad.addColorStop(0, "#191213");
    grad.addColorStop(0.55, "#120D0E");
    grad.addColorStop(1, BG);
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
  } else {
    g.fillStyle = BG; g.fillRect(0, 0, W, H);
  }
  bgCache.set(key, c);
  return c;
}

function smooth(u) { const x = Math.max(0, Math.min(1, u)); return x * x * (3 - 2 * x); }

/**
 * Bead paths: paths[(k * n) + p] is the thread bead p sits on after the first k
 * steps, for the given input values. A bead only crosses a rib when its value
 * is out of order against the bead on the other end of that rib, exactly as a
 * compare-and-swap would move it. Comes straight from the network.
 */
export function buildBeadPaths(steps, n, values) {
  const m = steps.length;
  const paths = new Uint8Array((m + 1) * n);
  const cur = new Uint8Array(n); // cur[p] = thread of bead p
  for (let p = 0; p < n; p++) { cur[p] = p; paths[p] = p; }
  for (let k = 0; k < m; k++) {
    const i = steps[k] >> 4, j = steps[k] & 15;
    let bi = -1, bj = -1;
    for (let p = 0; p < n; p++) { if (cur[p] === i) bi = p; else if (cur[p] === j) bj = p; }
    if (bi >= 0 && bj >= 0 && values[bi] > values[bj]) { cur[bi] = j; cur[bj] = i; }
    const next = (k + 1) * n;
    for (let p = 0; p < n; p++) paths[next + p] = cur[p];
  }
  return paths;
}

/** The values that leave the head, in thread order, for an input assignment. */
export function sortByNetwork(steps, n, values) {
  const a = values.slice(0, n);
  for (const s of steps) {
    const i = s >> 4, j = s & 15;
    if (a[i] > a[j]) { const t = a[i]; a[i] = a[j]; a[j] = t; }
  }
  return a;
}

export function layout(W, H, styleName, n, m, opts = {}) {
  const st = STYLES[styleName] || STYLES.plate;
  const compact = W < 620;
  const x0 = W * (compact ? 0.075 : 0.085);
  const full = W * (compact ? 0.925 : 0.915);
  // The body tightens as ribs drop: a shorter creature for fewer steps, on top
  // of the wider rib spacing. Bubble sort is the full-length starting body.
  const bubble = Math.max(1, (n * (n - 1)) / 2);
  const fill = opts.fill ?? (0.8 + 0.2 * Math.min(1, m / bubble));
  const x1 = x0 + (full - x0) * fill;
  const cy = H * (opts.centerY ?? 0.6);
  const band = H * (compact ? 0.28 : 0.34);
  const spacing = Math.min(band / Math.max(1, n - 1), compact ? 20 : 30);
  const amp = st.drift * spacing * 0.16;
  return { st, W, H, x0, x1, cy, spacing, amp, sw: (x1 - x0), compact, n, m };
}

export function threadY(L, p, x, t) {
  const st = L.st;
  if (st.threads === "straight") return L.cy + (p - (L.n - 1) / 2) * L.spacing;
  const u = Math.max(0, Math.min(1, (x - L.x0) / L.sw));
  let env = 1;
  if (st.envelope) {
    const tail = 0.3, head = 0.62;
    env = u < 0.34 ? tail + (1 - tail) * smooth(u / 0.34) : 1 + (head - 1) * Math.pow((u - 0.34) / 0.66, 1.5);
  }
  const sway = Math.sin(t * 0.33 + u * 3.1) * L.spacing * 0.35;
  const drift = Math.sin(t * 0.62 + p * 0.85 + u * 4.6) * L.amp * (0.3 + 0.7 * Math.min(1, u * 2.2));
  return L.cy + sway + (p - (L.n - 1) / 2) * L.spacing * env + drift;
}

function stationX(L, k, count) {
  const gap = L.sw / count;
  return L.x0 + (k + 0.5) * gap;
}

/**
 * Draw the creature.
 * opts: {t, beadT, steps, beads, showBeads, showNumbers, centerY, morphCount,
 *        snapped:[{index, age}], ghost:{steps, alpha}, hideRibs}
 */
export function drawCreature(ctx, W, H, styleName, n, steps, opts = {}) {
  const st = STYLES[styleName] || STYLES.plate;
  const t = opts.t ?? 0;
  const m = steps.length;
  const count = opts.morphCount ?? m; // fractional station count, for rib-drop morph
  const L = layout(W, H, styleName, n, Math.max(1, count), opts);
  L.n = n;

  // background (cached per size and style)
  ctx.save();
  if (typeof document !== "undefined" && opts.sprites !== false) {
    ctx.drawImage(backgroundSprite(styleName, Math.round(W), Math.round(H)), 0, 0, W, H);
  } else if (styleName === "plate") {
    const g = ctx.createRadialGradient(W * 0.5, H * 0.58, 10, W * 0.5, H * 0.58, Math.max(W, H) * 0.75);
    g.addColorStop(0, "#191213");
    g.addColorStop(0.55, "#120D0E");
    g.addColorStop(1, BG);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  } else {
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, W, H);
  }

  if (st.grid) {
    ctx.strokeStyle = "rgba(242,232,220,0.045)";
    ctx.lineWidth = 1;
    const step = Math.max(24, W / 40);
    for (let x = step / 2; x < W; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = step / 2; y < H; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  }

  // ghost mutant behind the body
  if (opts.ghost && opts.ghost.alpha > 0.01 && opts.ghost.steps) {
    const gs = opts.ghost.steps;
    const gm = gs.length;
    ctx.save();
    ctx.globalAlpha = opts.ghost.alpha;
    ctx.strokeStyle = "rgba(242,232,220,0.8)";
    ctx.lineWidth = 1;
    for (let k = 0; k < gm; k++) {
      const s = gs[k], i = s >> 4, j = s & 15;
      const x = L.x0 + (k + 0.5) * (L.sw / gm);
      const ya = threadY(L, i, x, t), yb = threadY(L, j, x, t);
      ctx.beginPath();
      ctx.moveTo(x, ya);
      ctx.lineTo(x, yb);
      ctx.stroke();
    }
    ctx.restore();
  }

  // threads
  const samples = 44;
  for (let p = 0; p < n; p++) {
    ctx.beginPath();
    for (let s = 0; s <= samples; s++) {
      const x = L.x0 + (L.sw * s) / samples;
      const y = threadY(L, p, x, t);
      if (s === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.setLineDash(st.dashed ? [1.5, 5] : []);
    ctx.lineCap = "round";
    ctx.strokeStyle = BONE;
    // faint tint from this thread's starting value, so colour follows the data
    ctx.globalAlpha = st.threadAlpha * (styleName === "plate" ? 0.55 + 0.45 * (1 - p / Math.max(1, n - 1)) : 1);
    if (st.threadGlow) {
      ctx.lineWidth = st.threadWidth * 5;
      ctx.globalAlpha = 0.06;
      ctx.stroke();
      ctx.lineWidth = st.threadWidth * 2.2;
      ctx.globalAlpha = 0.12;
      ctx.stroke();
    }
    ctx.lineWidth = st.threadWidth;
    ctx.globalAlpha = st.threadAlpha * (styleName === "plate" ? 0.6 + 0.4 * (1 - p / Math.max(1, n - 1)) : 1);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.setLineDash([]);

  // ribs
  if (!opts.hideRibs) {
    for (let k = 0; k < m; k++) {
      const s = steps[k], i = s >> 4, j = s & 15;
      let x = stationX(L, k, Math.max(1e-6, count));
      let ya = threadY(L, i, x, t), yb = threadY(L, j, x, t);
      let alpha = st.ribAlpha;
      let lineW = st.ribWidth;
      let snapAge = null;
      if (opts.snapped) {
        for (const sn of opts.snapped) if (sn.index === k) { snapAge = sn.age; break; }
      }
      if (snapAge !== null) {
        // snap outward and fade: the rib leaves the body before the gap closes
        const e = smooth(snapAge);
        const mid = (ya + yb) / 2;
        const dir = mid < L.cy ? -1 : 1;
        const lift = L.spacing * (0.6 + 2.6 * e);
        ya += dir * lift; yb += dir * lift * 0.55;
        x += L.sw * 0.04 * e;
        alpha *= (1 - e) * 1.4;
        lineW *= 1 - 0.4 * e;
      }
      if (alpha <= 0.01) continue;
      const bow = st.ribBow * (L.sw / Math.max(1, count));
      const mx = x + bow, my = (ya + yb) / 2;
      ctx.beginPath();
      ctx.moveTo(x, ya);
      ctx.quadraticCurveTo(mx, my, x, yb);
      if (st.double) {
        ctx.strokeStyle = BONE;
        ctx.globalAlpha = alpha * 0.55;
        ctx.lineWidth = lineW + 1.6;
        ctx.stroke();
        ctx.lineWidth = lineW * 0.7;
        ctx.globalAlpha = alpha;
        ctx.stroke();
      } else {
        ctx.strokeStyle = styleName === "sonar" ? RED : BONE;
        ctx.globalAlpha = alpha * (styleName === "sonar" ? 0.75 : 1.0);
        ctx.lineWidth = lineW;
        ctx.stroke();
      }
      if (st.nodeDots) {
        ctx.fillStyle = BONE;
        ctx.globalAlpha = alpha * 0.95;
        ctx.beginPath(); ctx.arc(x, ya, 1.6, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.arc(x, yb, 1.6, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  // beads
  if (opts.showBeads && opts.beads && m >= 0) {
    const beads = opts.beads; // values indexed by starting thread
    const prefix = buildBeadPaths(steps, n, beads);
    const speed = (opts.beadSpeed ?? 0.16) * L.sw; // px per second
    const bt = opts.beadT ?? 0;
    const gap = L.sw / Math.max(1, count);
    for (let p = 0; p < n; p++) {
      const raw = ((bt * speed) + (L.sw * p) / n) % L.sw;
      const x = L.x0 + raw;
      const f = (x - L.x0 - 0.5 * gap) / gap; // station index, rib k centred at k+0.5
      let k = Math.floor(f);
      let threadA, threadB, blend = 0;
      if (k < 0) { threadA = threadB = p; }
      else if (k >= m) { threadA = threadB = prefix[m * n + p]; }
      else {
        threadA = prefix[k * n + p];
        threadB = prefix[(k + 1) * n + p];
        blend = smooth((f - k - 0.52) / 0.36);
      }
      const yA = threadY(L, threadA, x, t);
      const yB = threadY(L, threadB, x, t);
      // cross along the rib: slightly bowed
      const y = yA + (yB - yA) * blend + Math.sin(blend * Math.PI) * (STYLES[styleName]?.ribBow ?? 0) * 0.08 * L.spacing;
      const v = beads[p];
      const col = beadColor(v, n);
      const r = (opts.beadRadius ?? 7) * (L.compact ? 0.78 : 1) * (st.beadRadius || 1);
      let alpha = 1;
      if (raw < r * 3) alpha = raw / (r * 3);
      if (raw > L.sw - r * 3) alpha = Math.max(0, (L.sw - raw) / (r * 3));
      if (typeof document !== "undefined" && opts.sprites !== false) {
        const sp = beadSprite(v, n, r);
        ctx.globalAlpha = alpha;
        ctx.drawImage(sp.c, x - sp.css / 2, y - sp.css / 2, sp.css, sp.css);
        ctx.globalAlpha = 1;
        continue;
      }
      ctx.save();
      ctx.globalAlpha = alpha;
      if (st.beadGlow) {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3.4);
        g.addColorStop(0, beadColor(v, n, 0.55));
        g.addColorStop(0.45, beadColor(v, n, 0.18));
        g.addColorStop(1, beadColor(v, n, 0));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, y, r * 3.4, 0, 7); ctx.fill();
      }
      const g2 = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
      g2.addColorStop(0, "#ffffff");
      g2.addColorStop(0.35, col);
      g2.addColorStop(1, beadColor(v, n, 0.85));
      ctx.fillStyle = g2;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      if (opts.showNumbers !== false) {
        ctx.fillStyle = "rgba(10,7,8,0.96)";
        ctx.font = `500 ${Math.round(r * 1.1)}px "IBM Plex Mono", ui-monospace, monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(v), x, y + 0.6);
      }
      ctx.restore();
    }
  }
  ctx.restore();
  return L;
}

/** A scrambled input for 10 values, fixed so the opening is the same every time. */
export const OPENING_INPUT = [7, 1, 9, 3, 0, 8, 4, 6, 2, 5];

export function scrambledInput(n, seed = 1) {
  const a = Array.from({ length: n }, (_, i) => i);
  let s = seed >>> 0;
  for (let i = n - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
