// Ink mask of one worksheet cell -> glyph outline in font units.
// Masks are 8-bit alpha, Q pixels per PDF point.
export const Q = 4;

const px = (T, v) => v * Q;

function despeckle(a, W, H) {
  const lab = new Int32Array(W * H), st = []; let n = 0, ink = 0;
  const b = { x0: W, x1: -1, y0: H, y1: -1 };
  for (let s = 0; s < a.length; s++) {
    if (a[s] < 128 || lab[s]) continue;
    const comp = [s]; lab[s] = ++n; st.push(s);
    while (st.length) {
      const q = st.pop(), x = q % W, y = (q / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy, k = Y * W + X;
        if (X < 0 || Y < 0 || X >= W || Y >= H || lab[k] || a[k] < 128) continue;
        lab[k] = n; st.push(k); comp.push(k);
      }
    }
    if (comp.length < 1.2 * Q * Q) { for (const k of comp) a[k] = 0; continue; }
    ink += comp.length;
    for (const k of comp) {
      const x = k % W, y = (k / W) | 0;
      if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
    }
  }
  return { ink, ...b };
}

// Follow the joining stroke from its outer end towards the letter. Returns the runs [top, bottom] per column.
function followJoin(a, W, H, jy, side, from, limit) {
  const dir = side === 'r' ? -1 : 1, band = 8 * Q, pre = []; let runs = [];
  // a ragged tip (split, blob, taper) is skipped: the stroke counts once it has run evenly for a while
  let tip = null, body = false;                                                      // ink that stays uneven past the tip is the letter itself, not a joining stroke
  const ragged = x => { if (runs.length > 2.5 * Q) return false; if (Math.abs(x - tip) > 4 * Q) { body = true; return false; } pre.push(...runs.map(r => r.x), x); runs = []; started = false; th0 = 0; cy = jy; return true; };
  let cy = jy, th0 = 0, started = false;
  for (let x = from, miss = 0; x >= 0 && x < W; x += dir) {
    if ((limit - x) * dir < 0) break;                           // do not eat into the letter's own body
    let best = null;
    for (let y = Math.max(0, Math.round(jy - band)); y <= Math.min(H - 1, jy + band); y++) {
      if (a[y * W + x] < 128) continue;
      let t = y, u = y;
      while (t > 0 && a[(t - 1) * W + x] >= 128) t--;
      while (u < H - 1 && a[(u + 1) * W + x] >= 128) u++;
      const d = Math.abs((t + u) / 2 - cy);
      if (!best || d < best.d) best = { x, t, u, d };
      y = u;
    }
    if (!best) { if (started && !ragged(x)) break; if (++miss > 70 * Q) break; continue; }
    tip ??= x; const c = (best.t + best.u) / 2, th = best.u - best.t + 1;
    if (!started) { started = true; cy = c; }
    let above = false;                                                              // the letter itself hangs over this column
    for (let y = best.t - 3; y >= Math.max(0, best.t - 30 * Q); y--) if (a[y * W + x] >= 128) { above = true; break; }
    if (above && runs.length) { if (ragged(x)) continue; break; }
    runs.push({ x, t: best.t, u: best.u, c, th });
    if (runs.length === 10) th0 = [...runs].map(r => r.th).sort((p, q) => p - q)[6];
    if (th > 16 * Q || Math.abs(c - cy) > .6 * Q + 1 || (th0 && th > th0 * 1.35 + 2)) { runs.pop(); if (ragged(x)) continue; break; }
    cy = c;
  }
  return body ? { runs: [], pre: [] } : { runs, pre };
}

const START = (W, side, yellow) => Math.min(W - 1, Math.max(0, Math.round(yellow + (side === 'r' ? 6 : -6) * Q)));
const LIMIT = (side, edge) => edge + (side === 'r' ? -5 : 5) * Q;

/** Width in points of the joining strokes a drawing has, one number per joined side. */
export function joinWidths(T, cell, alpha) {
  const W = Math.round(cell.w * Q), H = Math.round(T.h * Q), jy = (cell.base - T.join * T.S) * Q, out = [];
  for (const [side, j, e] of [['r', cell.jr, cell.r0], ['l', cell.jl, cell.l0]]) if (j != null) {
    const { runs } = followJoin(alpha, W, H, jy, side, START(W, side, j * Q), LIMIT(side, e * Q)); if (runs.length < 8) continue;
    const t = runs.map(r => r.th).sort((p, q) => p - q); out.push(t[t.length >> 1] / Q);
  }
  return out;
}

/** What the shared join looks like on the sheet, in points: ink to hide, then the join itself out to the yellow dot.
 *  off: how far the drawn stroke sits from the line; null when the letter never reaches it. */
export function joinShapes(T, cell, alpha, th) {
  const W = Math.round(cell.w * Q), H = Math.round(T.h * Q), jy = (cell.base - T.join * T.S) * Q, h = th * Q / 2, out = [];
  for (const [side, dot, edge] of [['r', cell.jr, cell.r0], ['l', cell.jl, cell.l0]]) if (dot != null) {
    const dir = side === 'r' ? 1 : -1, end = dot * Q, a = alpha, { runs, pre } = followJoin(a, W, H, jy, side, START(W, side, end), LIMIT(side, edge * Q)), top = [], bot = [], cut = [];
    if (runs.length >= 4) {
      const iB = runs.length - 1 - Math.min(runs.length - 1, 5 * Q), n = runs.length - 1 - iB, flat = Q * 1.5; let off = 0;
      for (const x of pre) cut.push([x, jy - 9 * Q, jy + 9 * Q]); for (let i = 0; i < runs.length - 1; i++) cut.push([runs[i].x, runs[i].t - 1.5, runs[i].u + 2.5]);
      for (let i = runs.length - 1; i >= iB; i--) { const r = runs[i], s = Math.max(0, Math.min(1, (i - iB - flat) / Math.max(1, n - flat))), k = s * s * (3 - 2 * s); top.push([r.x + .5, (jy - h) * (1 - k) + r.t * k]); bot.push([r.x + .5, (jy + h) * (1 - k) + (r.u + 1) * k]); off = Math.abs(r.c - jy); }
      top[0][0] -= dir * 2; bot[0][0] -= dir * 2; const far = dir > 0 ? Math.max(end, top.at(-1)[0]) : Math.min(end, top.at(-1)[0]); top.push([far, jy - h]); bot.push([far, jy + h]); out.push({ side, top, bot, cut, off: Math.abs(runs[iB].c - jy) / Q, dy: (jy - runs[iB].c) / Q, made: false });
    } else {
      let x0 = -1; for (let x = dir > 0 ? W - 1 : 0; x >= 0 && x < W && x0 < 0; x -= dir) for (let y = Math.max(0, Math.round(jy - h)); y <= Math.min(H - 1, jy + h); y++) if (a[y * W + x] >= 128) { x0 = x; break; }
      if (x0 < 0) {                                         // how far to move it: the outermost ink on this side should meet the line
        let dy = 0; for (let x = dir > 0 ? W - 1 : 0; x >= 0 && x < W && !dy; x -= dir) { let t = -1, u = -1; for (let y = 0; y < H; y++) if (a[y * W + x] >= 128) { if (t < 0) t = y; u = y; } if (t >= 0) { let k = x; for (let n = 0; n < 2 * Q; n++) { k -= dir; for (let y = 0; y < H; y++) if (k >= 0 && k < W && a[y * W + k] >= 128) { t = Math.min(t, y); u = Math.max(u, y); } } const low = u - h; dy = (jy - Math.max((t + u) / 2, low)) / Q; } }
        out.push({ side, top, bot, cut, off: null, dy }); continue;
      }
      const s = x0 - dir * 3 * Q, e = dir > 0 ? Math.max(end, x0 + 5 * Q) : Math.min(end, x0 - 5 * Q); top.push([s, jy - h], [e, jy - h]); bot.push([s, jy + h], [e, jy + h]); out.push({ side, top, bot, cut, off: 0, dy: 0, made: true });
    }
  }
  const pt = l => l.map(p => [p[0] / Q, p[1] / Q]); return out.map(s => ({ ...s, top: pt(s.top), bot: pt(s.bot), cut: s.cut.map(c => c.map(v => v / Q)) }));
}

// One column of ink between two edges, with soft ends.
function column(a, W, H, x, top, bot) { for (let y = Math.max(0, Math.floor(top)); y < Math.min(H, bot); y++) a[y * W + x] = Math.max(a[y * W + x], 255 * Math.max(0, Math.min(1, Math.min(y + 1, bot) - Math.max(y, top)))); }

// The same end for every letter: level, on the join line, th thick. It eases into the drawn stroke over the tail that is kept.
function standardEnd(a, W, H, jy, th, runs, iB, out, wipe) {
  const flat = Q * 1.5, n = runs.length - 1 - iB, bx = runs[iB].x, part = [];
  for (let i = iB; i < runs.length; i++) {
    const r = runs[i], v = y => y >= 0 && y < H ? a[y * W + r.x] / 255 : 0, s = Math.max(0, Math.min(1, (i - iB - flat) / Math.max(1, n - flat))), k = s * s * (3 - 2 * s);
    const top = r.t + 1 - v(r.t) - v(r.t - 1), bot = r.u + v(r.u) + v(r.u + 1); part.push([r, (jy - th / 2) * (1 - k) + top * k, (jy + th / 2) * (1 - k) + bot * k]);
  }
  for (const [r, top, bot] of part) { wipe(r); column(a, W, H, r.x, top, bot); }
  for (let k = 1; k <= Q; k++) { const x = bx + out * k; if (x >= 0 && x < W) column(a, W, H, x, jy - th / 2, jy + th / 2); }
}

// No joining stroke was drawn: add the standard one where the letter meets the join line.
function addEnd(a, W, H, jy, th, side) {
  const out = side === 'r' ? 1 : -1; let x0 = -1;
  for (let x = side === 'r' ? W - 1 : 0; x >= 0 && x < W && x0 < 0; x -= out) for (let y = Math.max(0, Math.round(jy - th / 2)); y <= Math.min(H - 1, jy + th / 2); y++) if (a[y * W + x] >= 128) { x0 = x; break; }
  if (x0 < 0) return null; const bx = x0 + out * 5 * Q;
  for (let x = x0 - out * 3 * Q; x !== bx + out * (Q + 1); x += out) if (x >= 0 && x < W) column(a, W, H, x, jy - th / 2, jy + th / 2);
  return bx + .5;
}

// Cut the long worksheet extension to a short tail and land its end exactly on the join line.
function trimJoin(a, W, H, jy, side, yellow, edge, th) {
  const { runs, pre } = followJoin(a, W, H, jy, side, START(W, side, yellow), LIMIT(side, edge));
  if (runs.length < 4) return th ? addEnd(a, W, H, jy, th, side) : null;
  const keep = Math.min(runs.length - 1, 5 * Q), out = side === 'r' ? 1 : -1;      // 5 pt of tail stays
  const iB = runs.length - 1 - keep, bx = runs[iB].x;
  const wipe = r => { for (let y = Math.max(0, r.t - 2); y <= Math.min(H - 1, r.u + 2); y++) a[y * W + r.x] = 0; };
  for (let i = 0; i < iB; i++) wipe(runs[i]);
  for (const x of pre) for (let y = Math.max(0, Math.round(jy - 9 * Q)); y <= Math.min(H - 1, jy + 9 * Q); y++) a[y * W + x] = 0;
  if (th) { standardEnd(a, W, H, jy, th, runs, iB, out, wipe); return bx + .5; }
  const shift = jy - runs[iB].c;
  for (let i = iB; i < runs.length; i++) {                                          // ramp the end onto the line
    const r = runs[i], d = Math.round(shift * (1 - (i - iB) / (keep || 1)));
    if (!d) continue;
    const t = Math.max(0, r.t - 2), col = [];
    for (let y = t; y <= Math.min(H - 1, r.u + 2); y++) col.push(a[y * W + r.x]);
    wipe(r);
    col.forEach((v, k) => { const y = t + k + d; if (y >= 0 && y < H && v > a[y * W + r.x]) a[y * W + r.x] = v; });
  }
  const s = Math.round(shift), r = runs[iB];                                        // small overlap into the neighbour
  for (let k = 1; k <= Q; k++) {
    const x = bx + out * k; if (x < 0 || x >= W) break;
    for (let y = r.t; y <= r.u; y++) { const Y = y + s; if (Y >= 0 && Y < H) a[Y * W + x] = Math.max(a[Y * W + x], a[Y * W + bx]); }
  }
  return bx + .5;
}

function blur(a, W, H) {
  const t = new Float32Array(W * H), o = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; t[i] = (a[i - (x > 0)] + 2 * a[i] + a[i + (x < W - 1)]) / 4;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; o[i] = (t[y > 0 ? i - W : i] + 2 * t[i] + t[y < H - 1 ? i + W : i]) / 4;
  }
  return o;
}

// Marching squares; outer contours run clockwise as TrueType wants, holes the other way.
const CASES = { 1: ['TL'], 2: ['RT'], 3: ['RL'], 4: ['BR'], 5: ['TL', 'BR'], 6: ['BT'], 7: ['BL'], 8: ['LB'], 9: ['TB'], 10: ['RT', 'LB'], 11: ['RB'], 12: ['LR'], 13: ['TR'], 14: ['LT'] };
function contours(f, w, h) {
  const W = w + 2, H = h + 2, g = new Float32Array(W * H), next = new Map();
  for (let y = 0; y < h; y++) g.set(f.subarray(y * w, y * w + w), (y + 1) * W + 1);
  const key = (x, y, e) => e === 'T' ? 2 * (y * W + x) : e === 'B' ? 2 * ((y + 1) * W + x) : e === 'L' ? 2 * (y * W + x) + 1 : 2 * (y * W + x + 1) + 1;
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const i = y * W + x, c = (g[i] >= 128) | (g[i + 1] >= 128) << 1 | (g[i + W + 1] >= 128) << 2 | (g[i + W] >= 128) << 3;
    if (c && c < 15) for (const s of CASES[c]) next.set(key(x, y, s[0]), key(x, y, s[1]));
  }
  const pt = k => {
    const i = k >> 1, x = i % W, y = (i / W) | 0, j = k & 1 ? i + W : i + 1, t = (128 - g[i]) / (g[j] - g[i]);
    return k & 1 ? [x - .5, y + t - .5] : [x + t - .5, y - .5];                     // pixel centres sit at +.5
  };
  const out = [];
  while (next.size) {
    const s = next.keys().next().value, c = []; let k = s;
    do { c.push(pt(k)); const n = next.get(k); next.delete(k); k = n; } while (k !== s && k !== undefined);
    if (c.length > 6) out.push(c);
  }
  return out;
}

/** outline of a mask as closed loops of pixel positions */
export const outlines = (a, W, H) => contours(blur(a, W, H), W, H);

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], len = v => Math.hypot(v[0], v[1]), unit = v => { const l = len(v) || 1; return [v[0] / l, v[1] / l]; };

// Closed polyline -> quadratic outline [{x, y, on}]
function fit(P, tol) {
  const n = P.length, at = i => P[((i % n) + n) % n], K = Math.min(6, n >> 2);
  const turn = P.map((p, i) => { const u = unit(sub(p, at(i - K))), v = unit(sub(at(i + K), p)); return Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))); });
  let cor = turn.map((t, i) => i).filter(i => turn[i] > .95 && Array.from({ length: 2 * K + 1 }, (_, k) => turn[(((i + k - K) % n) + n) % n]).every((t, k) => k < K ? t < turn[i] : t <= turn[i]));
  const isCor = new Set(cor);
  const S = P.map((p, i) => {                                                       // light smoothing, corners stay
    for (let k = -2; k <= 2; k++) if (isCor.has((((i + k) % n) + n) % n)) return p;
    return [0, 1].map(d => (at(i - 2)[d] + 2 * at(i - 1)[d] + 3 * p[d] + 2 * at(i + 1)[d] + at(i + 2)[d]) / 9);
  });
  const s = i => S[((i % n) + n) % n];
  if (cor.length < 2) cor = cor.length ? [cor[0], cor[0] + (n >> 1)] : [0, Math.floor(n / 3), Math.floor(2 * n / 3)];
  const tan = (i, side) => isCor.has(((i % n) + n) % n) ? unit(side > 0 ? sub(s(i + 4), s(i)) : sub(s(i), s(i - 4))) : unit(sub(s(i + 3), s(i - 3)));
  const out = [], emit = (c, b) => { if (c) out.push({ x: c[0], y: c[1], on: false }); out.push({ x: b[0], y: b[1], on: true }); };
  const seg = (i, j) => {
    const a = s(i), b = s(j), ch = sub(b, a), L = len(ch) || 1;
    let dev = 0; for (let k = i + 1; k < j; k++) { const v = sub(s(k), a); dev = Math.max(dev, Math.abs(v[0] * ch[1] - v[1] * ch[0]) / L); }
    if (j - i < 3 || dev < tol * .35) return emit(null, b);
    const t0 = tan(i, 1), t1 = tan(j, -1), den = t0[0] * t1[1] - t0[1] * t1[0];
    if (Math.abs(den) > .02) {
      const u = (ch[0] * t1[1] - ch[1] * t1[0]) / den, v = (ch[0] * t0[1] - ch[1] * t0[0]) / den;   // a+u*t0 = b-v*t1
      if (u > 0 && v < 0 || u > 0 && v > 0) {
        const c = [a[0] + u * t0[0], a[1] + u * t0[1]], w = sub(b, c);
        if (w[0] * t1[0] + w[1] * t1[1] > 0 && u < 3 * L) {
          const q = Array.from({ length: 17 }, (_, k) => { const t = k / 16, m = 1 - t; return [m * m * a[0] + 2 * m * t * c[0] + t * t * b[0], m * m * a[1] + 2 * m * t * c[1] + t * t * b[1]]; });
          let err = 0; const step = Math.max(1, (j - i) >> 4);
          for (let k = i + step; k < j; k += step) {
            const p = s(k); let d = 1e9;
            for (let m = 0; m < 16; m++) {
              const e = sub(q[m + 1], q[m]), l2 = e[0] * e[0] + e[1] * e[1] || 1, r = sub(p, q[m]), h = Math.max(0, Math.min(1, (r[0] * e[0] + r[1] * e[1]) / l2));
              d = Math.min(d, Math.hypot(r[0] - h * e[0], r[1] - h * e[1]));
            }
            err = Math.max(err, d); if (err > tol) break;
          }
          if (err <= tol) return emit(c, b);
        }
      }
    }
    const m = (i + j) >> 1; seg(i, m); seg(m, j);
  };
  for (let k = 0; k < cor.length; k++) seg(cor[k], k + 1 < cor.length ? cor[k + 1] : cor[0] + n);
  return out;
}

// -> null when the cell is empty, else {contours, adv, box, joinR, joinL} in font units, origin at the glyph's left edge
export function traceCell(T, cell, alpha, tol = 2.6, join = 0) {                     // join: shared width of all joining strokes in points, 0 to leave them as drawn
  const W = Math.round(cell.w * Q), H = Math.round(T.h * Q), a = Uint8ClampedArray.from(alpha);
  const b = despeckle(a, W, H);
  if (b.ink < 3 * Q * Q) return null;
  const jy = px(T, cell.base - T.join * T.S), right = cell.jr != null, left = cell.jl != null;
  let xr = right ? trimJoin(a, W, H, jy, 'r', px(T, cell.jr), px(T, cell.r0), join * Q) : null, xl = left ? trimJoin(a, W, H, jy, 'l', px(T, cell.jl), px(T, cell.l0), join * Q) : null;
  const joinR = xr != null, joinL = xl != null, u = Q * T.S, base = px(T, cell.base);
  if (join && cell.t === '\u0640') { a.fill(0); for (let x = b.x0; x <= b.x1; x++) column(a, W, H, x, jy - join * Q / 2, jy + join * Q / 2); }      // tatweel is nothing but the join
  let cs = contours(blur(a, W, H), W, H);
  // free sides keep the model's side bearing, so reh and waw still tuck under the next letter
  const bl = Math.min(60 * u, px(T, cell.b0 - cell.l0)), br = Math.min(60 * u, px(T, cell.r0 - cell.b1)), all = cs.flat(); if (!all.length) return null;
  let x0 = 1e9, x1 = -1e9; for (const p of all) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; }
  const tatweel = cell.t === '\u0640';
  if (tatweel) { x0 += 3; x1 -= 3; }
  xl ??= tatweel ? x0 : x0 - (left ? 0 : bl); xr ??= tatweel ? x1 : x1 + (right ? 0 : br);
  cs = cs.map(c => fit(c.map(p => [(p[0] - xl) / u, (base - p[1]) / u]), tol)).filter(c => c.length > 2)
    .map(c => c.map(p => ({ x: Math.round(p.x), y: Math.round(p.y), on: p.on })));
  const P = cs.flat(); if (!P.length) return null;
  const box = P.reduce((m, p) => [Math.min(m[0], p.x), Math.min(m[1], p.y), Math.max(m[2], p.x), Math.max(m[3], p.y)], [1e9, 1e9, -1e9, -1e9]);
  return { contours: cs, adv: Math.max(40, Math.round((xr - xl) / u)), box, joinR, joinL };
}
