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

// Follow the joining stroke from its outer end towards the letter. Returns the runs [top, bottom] per column, and in pre the
// uneven tip before them. A slanted reed, a taper or a split tip is no measure of the stroke: the width most of it has is.
function followJoin(a, W, H, jy, side, from, limit, most = 16 * Q) {      // most: thicker than this is the letter, not a join
  const dir = side === 'r' ? -1 : 1, band = 14 * Q, pre = [], none = { runs: [], pre: [] }; let runs = [], tip = null, cy = jy, miss = 0;
  const again = x => { if (runs.length > 2.5 * Q) return false; pre.push(...runs); runs = []; cy = jy; return Math.abs(x - tip) <= 4 * Q; };      // a short bit before a break belongs to the tip
  for (let x = from; x >= 0 && x < W && (limit - x) * dir >= 0; x += dir) {                                       // do not eat into the letter's own body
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
    if (!best) { if (runs.length && ++miss > Q) { if (!again(x)) break; miss = 0; } continue; }
    miss = 0; tip ??= x; const c = (best.t + best.u) / 2, th = best.u - best.t + 1, run = { x, t: best.t, u: best.u, c, th };
    let above = false;                                                              // the letter itself hangs over this column
    for (let y = best.t - 3; y >= Math.max(0, best.t - 30 * Q); y--) if (a[y * W + x] >= 128) { above = true; break; }
    const last = runs.at(-1), jump = last && (Math.abs(c - last.c) > 1.1 * Q || Math.abs(th - last.th) > 2.2 * Q);
    if (th > most || above || jump) { if (runs.length > 2.5 * Q) break; if (!again(x)) return none; pre.push(run); continue; }
    runs.push(run); cy = c;
  }
  if (runs.length < 4) return none;
  const even = runs.map(r => r.th).sort((p, q) => p - q), mid = even[even.length >> 1], start = runs.findIndex(r => r.th > mid * .86);
  pre.push(...runs.splice(0, start)); const stop = runs.findIndex((r, i) => i > 3 && (r.th > mid * 1.3 + 1 || (i > 2 * Q && Math.abs(r.c - runs[i - Q].c) > .9 * Q))); if (stop > 0) runs.length = stop;
  return runs.length < 4 || (stop > 0 && stop < 2.5 * Q && even.at(-1) > mid * 1.6) ? none : { runs, pre };
}

const START = (W, side) => side === 'r' ? W - 1 : 0;       // a tail may run well past the yellow point
const LIMIT = (side, edge) => edge + (side === 'r' ? -5 : 5) * Q;

/** Width in points of the joining strokes a drawing has, one number per joined side. */
export function joinWidths(T, cell, alpha, most = 16) {
  const W = Math.round(cell.w * Q), H = Math.round(T.h * Q), jy = (cell.base - T.join * T.S) * Q, out = [];
  for (const [side, j, e] of [['r', cell.jr, cell.r0], ['l', cell.jl, cell.l0]]) if (j != null) {
    const { runs } = followJoin(alpha, W, H, jy, side, START(W, side), LIMIT(side, e * Q), most * Q); if (runs.length < 8) continue;
    const t = runs.map(r => r.th).sort((p, q) => p - q); out.push(t[t.length >> 1] / Q);
  }
  return out;
}

// ---------- joins that always hold ----------
// The drawing stays exactly as it was drawn. From the tip of its ink, or from the point set by hand, a stroke is laid out to the
// edge of the glyph at the shared height, starting as thick as the ink there and growing to the shared width, so that neighbours meet. A last check walks from the edge of the glyph
// through the ink, and closes any gap still left on the way to the letter.
function pieces(a, W, H) {
  const lab = new Int32Array(W * H), size = [0], st = [];
  for (let s = 0; s < a.length; s++) if (a[s] >= 128 && !lab[s]) {
    const id = size.length; let n = 0; st.push(s); lab[s] = id;
    while (st.length) { const q = st.pop(), x = q % W, y = (q / W) | 0; n++; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy, k = Y * W + X; if (X >= 0 && Y >= 0 && X < W && Y < H && !lab[k] && a[k] >= 128) { lab[k] = id; st.push(k); } } }
    size.push(n);
  }
  return { lab, size, top: Math.max(...size) };
}
const ease = t => t * t * (3 - 2 * t);
// A path [x, y, width] painted with soft edges; nothing is painted past x = stop on the outer side.
function paintPath(a, W, H, L, stop, out) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, y, w] of L) { x0 = Math.min(x0, x - w); x1 = Math.max(x1, x + w); y0 = Math.min(y0, y - w); y1 = Math.max(y1, y + w); }
  for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(H - 1, y1); y++) for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(W - 1, x1); x++) {
    if (stop != null && (x - stop) * out > 0) continue; const X = x + .5, Y = y + .5; let v = 0;
    for (let i = 1; i < L.length && v < 1; i++) { const p = L[i - 1], q = L[i], dx = q[0] - p[0], dy = q[1] - p[1], t = Math.max(0, Math.min(1, ((X - p[0]) * dx + (Y - p[1]) * dy) / (dx * dx + dy * dy || 1))); v = Math.max(v, (p[2] + (q[2] - p[2]) * t) / 2 - Math.hypot(p[0] + dx * t - X, p[1] + dy * t - Y) + .5); }
    if (v > 0) { const k = y * W + x; a[k] = Math.max(a[k], 255 * Math.min(1, v)); }
  }
}
/** How thick the ink is across, at column x near height y: the vertical and the level run together give the true width of a slanted stroke. */
function across(a, W, H, x, y, span = 14 * Q) {
  x = Math.max(0, Math.min(W - 1, Math.round(x))); let best = null;
  for (let s = Math.max(0, Math.round(y - span)); s <= Math.min(H - 1, y + span); s++) { if (a[s * W + x] < 128) continue; let t = s, u = s; while (u < H - 1 && a[(u + 1) * W + x] >= 128) u++; const c = (t + u) / 2; if (!best || Math.abs(c - y) < Math.abs(best.c - y)) best = { t, u, c }; s = u; }
  if (!best) return null; const r = Math.round(best.c); let l = x, R = x; while (l > 0 && a[r * W + l - 1] >= 128) l--; while (R < W - 1 && a[r * W + R + 1] >= 128) R++;
  const v = best.u - best.t + 1, h = R - l + 1; return { c: best.c + .5, w: v * h / Math.hypot(v, h), v };
}
/** Which way the stroke is heading where it stops at A: away from the ink around that point. Only for one falling or rising steeply out toward the join. */
function heading(a, W, H, A, out) {
  const R = Math.round(A[2] * 1.6); let n = 0, x = 0, y = 0;
  for (let j = Math.max(0, Math.round(A[1]) - R); j <= Math.min(H - 1, A[1] + R); j++) for (let i = Math.max(0, Math.round(A[0]) - R); i <= Math.min(W - 1, A[0] + R); i++) if (a[j * W + i] >= 128 && Math.hypot(i + .5 - A[0], j + .5 - A[1]) <= R) { n++; x += i + .5; y += j + .5; }
  if (!n) return null; const dx = A[0] - x / n, dy = A[1] - y / n, l = Math.hypot(dx, dy);
  return l > A[2] * .3 && dx * out > 0 && Math.abs(dy) > l * .35 ? [dx / l, dy / l] : null;      // under 20° it is level enough: the usual join
}
/** A tail that carries on past A, down and out: the join starts from its end, or the end would be left hanging under it. Returns [x, y, width] or null. */
function tailEnd(a, W, H, jy, A, out) {
  const { lab } = pieces(a, W, H), near = Math.round(A[2]); let own = 0;
  for (let r = 0; r <= near && !own; r++) for (let j = -r; j <= r && !own; j++) for (let i = -r; i <= r && !own; i++) own = lab[(Math.round(A[1]) + j) * W + Math.round(A[0]) + i] || 0;
  let E = null, best = -1e9; for (let k = 0; k < lab.length; k++) if (own && lab[k] === own) { const x = k % W + .5, y = (k / W | 0) + .5; if (y > A[1] && (x - A[0]) * out > 0 && (x - A[0]) * out + y > best) { best = (x - A[0]) * out + y; E = [x, y]; } }
  if (!E || Math.hypot(E[0] - A[0], E[1] - A[1]) < A[2] * .8 || E[1] - jy > Math.max(A[2] * 1.5, 14 * Q)) return null;      // nothing hangs there, or it is a deep tail that is no place to join
  let n = 0, x = 0, y = 0; const R = Math.round(A[2] * .6);
  for (let j = Math.max(0, Math.round(E[1]) - R); j <= Math.min(H - 1, E[1] + R); j++) for (let i = Math.max(0, Math.round(E[0]) - R); i <= Math.min(W - 1, E[0] + R); i++) if (lab[j * W + i] === own) { n++; x += i + .5; y += j + .5; }
  return n ? [x / n, y / n, A[2]] : null;
}
/** A tail that already runs level along the join line, however its end is cut: where it has its full width, a little way in from the tip. Returns [x, y, width] or null. */
function levelTail(a, W, H, jy, tip, out, th) {
  const r = Math.max(14 * Q, th), col = []; let full = null;
  for (let x = tip, n = 0; n < th * 2.5 && x >= 0 && x < W; x -= out, n++) {
    const m = across(a, W, H, x, jy, r); if (full && m && m.v > full.v + Q / 2 && Math.abs(m.c - full.c) > (m.v - full.v) * .3) break;      // growing to one side only: a tooth of the letter, no longer its tail
    if (m && m.v >= th * .96 && Math.abs(m.v - (col.at(-Q)?.[1]?.v ?? 0)) < Q / 4) full ||= m; col.push([x, m]);      // full once it stops widening, so a slanted cut is passed first
  }
  const wide = Math.max(0, ...col.map(([, m]) => m?.v || 0)), i = col.findIndex(([, m]) => m && m.v >= wide * .96); if (i < 0) return null;
  const [x, m] = col[i], n = across(a, W, H, x - out * th, jy, r);
  return n && Math.abs(m.c - jy) < m.v * .3 && Math.abs(n.c - m.c) < m.v * .2 ? [x + .5, m.c, m.v] : null;
}
/** Makes one joined side of the drawing in a, and tells what was done. len: how far it reaches out of the letter. fix: {x, ax, ay} set by hand, in points,
 *  with eh the x of the outer handle and hx, hy the handle at the letter, both from their own end; left out, the curve is the usual one.
 *  The drawing itself is never wiped or reshaped: the join only adds, from the tip of the ink (or the point set by hand) out to its end. */
function makeJoin(a, W, H, jy, side, edge, width, spare, len, fix) {
  const out = side === 'r' ? 1 : -1, { runs } = followJoin(a, W, H, jy, side, START(W, side), LIMIT(side, edge), Math.max(16 * Q, (width || spare) * 1.4)), mid = runs.length >= 4 && runs.map(r => r.th).sort((p, q) => p - q)[runs.length >> 1]; let th = width || mid || spare;
  const thick = (x, y) => { let best = null; for (let k = 1; k <= 3 || (best && best.w < th * .97 && k * Q <= best.w / 2); k++) { const m = across(a, W, H, x - out * k * Q, y, Math.max(14 * Q, th)); if (m && (!best || m.w > best.w)) best = m; } return best; };      // a pen that lifts thins out at the very end: look a little way in, and past the whole round end of a thick one
  let A = null, bx, tip = null, off = 0, lean = 0;                                // A: where the join meets the letter [x, y, width there]
  if (fix) {
    const k = thick(fix.ax * Q + out * Q, fix.ay * Q); A = [fix.ax * Q, fix.ay * Q, k ? Math.min(th * 1.6, k.w) : th]; bx = Math.round(fix.x * Q); off = A[1] - jy;
  } else {                                      // the tip of the ink on this side, leaving dots aside
    const { lab, size, top } = pieces(a, W, H), real = k => lab[k] && size[lab[k]] >= top * .12; if (!top) return null;
    let x0 = -1; for (let x = out > 0 ? W - 1 : 0; x >= 0 && x < W && x0 < 0; x -= out) for (let y = Math.max(0, Math.round(jy - th * .6)); y <= Math.min(H - 1, jy + th * .6); y++) if (real(y * W + x)) { x0 = x; break; }
    let xo = -1; for (let x = out > 0 ? W - 1 : 0; x >= 0 && x < W && xo < 0; x -= out) for (let y = Math.max(0, Math.round(jy - 34 * Q)); y <= Math.min(H - 1, jy + 14 * Q); y++) if (real(y * W + x)) { xo = x; break; }
    let xn = x0; for (let y = Math.max(0, Math.round(jy - 22 * Q)); y <= Math.min(H - 1, jy + 6 * Q); y++) for (let x = x0 + out; x >= 0 && x < W && (x - x0) * out < 18 * Q; x += out) if (real(y * W + x) && (x - xn) * out > 0) xn = x;      // the part of the letter that leans out over the line
    if (x0 >= 0 && (xo - x0) * out < 26 * Q) { lean = (xn - x0) * out; tip = x0;              // the ink reaches the line: carry on straight from its tip
      const k = thick(x0, jy), w = Math.max(Q, Math.min(th, k ? k.w : th)), y = k ? k.c : jy; A = [x0 + .5 - out * Math.min(w * .5, Q), y, w]; off = y - jy;
    } else {                                                // the letter is above or below the line: bend over to its nearest edge
      let best = 1e9; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (real(y * W + x)) { const d = Math.hypot((x - xo - out * 2 * Q) * 1.1, y - jy); if (d < best) { best = d; A = [x + .5, y + .5, th]; } }
      const k = thick(A[0], A[1]); if (k) A = [A[0] - out * Math.min(k.w * .5, Q), k.c, Math.max(Q, Math.min(th, k.w))]; off = A[1] - jy;
    }
  }
  const level = !fix && tip != null && levelTail(a, W, H, jy, tip, out, th);
  if (level && (level[2] > th * 1.05 || Math.abs(level[1] - A[1]) > Q || (A[0] - level[0]) * out > 2 * Q)) { A = [level[0], level[1], Math.min(level[2], th * 1.6)]; off = A[1] - jy; lean = 0; }      // carry on from the full width of the tail, thinning to the join's own
  let h = null; if (!fix && !level) { const E = tailEnd(a, W, H, jy, A, out), at = E || A; h = heading(a, W, H, at, out); if (h && E) { A = E; off = E[1] - jy; } }
  th = Math.min(th, A[2]);                                  // never thicker than the ink it carries on from
  const reach = Math.max(len, lean + 2 * Q, Math.min(16 * Q, Math.abs(off) * 1.5)); bx ??= Math.round((level ? tip + .5 : A[0]) + out * reach); bx = Math.max(Q + 1, Math.min(W - Q - 2, bx)); if ((bx - A[0]) * out < 2 * Q) bx = Math.round(A[0] + out * 2 * Q);
  const L = [[bx + out * (th / 2 + 2 * Q), jy, th]], n = 28, flat = out * Q, sx = bx - flat, d = A[0] - sx, within = v => Math.max(Math.min(sx, A[0]), Math.min(Math.max(sx, A[0]), v));
  const pull = h ? A[2] * .8 : 0;                     // a slanted tail: the join leaves it the way it was going, then turns up to the line
  const p1 = fix?.eh != null ? within(sx + fix.eh * Q) : sx + d * .5, p2 = fix?.hx != null ? within(A[0] + fix.hx * Q) : h ? within(A[0] + h[0] * pull) : A[0] - d * .42, q2 = A[1] + (h ? h[1] * pull : (fix?.hy || 0) * Q);      // the outer handle stays level, so letters meet flat; neither goes past the ends, so the curve never loops
  for (let i = 0; i <= n; i++) { const t = i / n, m = 1 - t, a1 = 3 * m * m * t, a2 = 3 * m * t * t, a3 = t * t * t; const x = m * m * m * sx + a1 * p1 + a2 * p2 + a3 * A[0], e = ease(level ? Math.max(0, Math.min(1, (x - sx) / (tip + .5 - sx))) : t);      // a level tail keeps its full width until its tip is passed
    L.push([x, level ? jy + (A[1] - jy) * e : (m * m * m + a1) * jy + a2 * q2 + a3 * A[1], th + (A[2] - th) * e]); }
  const bend = q2 - A[1], arm = Math.hypot(p2 - A[0], bend), back = bend ? [(p2 - A[0]) / arm, bend / arm] : [out, 0];      // the last bit runs back into the ink the way the curve leaves it
  const in1 = Math.max(A[2] * .22, A[2] / 2 - 2 * Q); L.push([A[0] - back[0] * in1, A[1] - back[1] * in1, A[2]]); paintPath(a, W, H, L, bx + out * Q, out); mend(a, W, H, jy, bx, Math.min(th, A[2]) * .95); leftovers(a, W, H, jy, bx, out, th);
  return { side, out, end: bx, at: [A[0], A[1]], off: Math.abs(off) / Q, dy: -off / Q, th, c: [(p1 - sx) / Q, (p2 - A[0]) / Q, (q2 - A[1]) / Q] };
}
/** Ink of the old tail that still lies beyond the end goes: nothing is left floating there. Dots above and below stay. */
function leftovers(a, W, H, jy, bx, out, th) {
  for (let k = 1; k < 4; k++) { const x = bx + out * (Q + k); if (x >= 0 && x < W) for (let y = Math.max(0, Math.floor(jy - th)); y < Math.min(H, jy + th); y++) a[y * W + x] = 0; }
  const { lab, size } = pieces(a, W, H), far = size.map(() => 1), sum = size.map(() => 0);
  for (let i = 0; i < lab.length; i++) if (lab[i]) { if ((i % W - bx) * out <= Q) far[lab[i]] = 0; sum[lab[i]] += i / W | 0; }
  const gone = size.map((n, i) => i && far[i] && Math.abs(sum[i] / n - jy) < th * 1.1); if (gone.some(Boolean)) for (let i = 0; i < lab.length; i++) if (gone[lab[i]]) { const x = i % W; for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) if ((x + dx - bx) * out > Q) a[i + dy * W + dx] = 0; }
}
/** The last check: from the edge of the glyph one must be able to walk through ink to the letter. */
function mend(a, W, H, jy, bx, w) {
  for (let round = 0; round < 3; round++) {
    const { lab, size, top } = pieces(a, W, H), here = lab[Math.round(jy) * W + bx]; if (!here || size[here] >= top * .5) break; const main = size.indexOf(top);
    const from = new Int32Array(W * H).fill(-1), q = []; for (let k = 0; k < lab.length; k++) if (lab[k] === here) { from[k] = k; q.push(k); } let hit = -1;
    for (let i = 0; i < q.length && hit < 0; i++) { const k = q[i], x = k % W, y = (k / W) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const X = x + dx, Y = y + dy, j = Y * W + X; if (X < 0 || Y < 0 || X >= W || Y >= H || from[j] >= 0) continue; from[j] = from[k]; if (lab[j] === main) { hit = j; break; } q.push(j); } }
    if (hit < 0) break; const p = from[hit], P = [p % W + .5, (p / W | 0) + .5], R = [hit % W + .5, (hit / W | 0) + .5], l = Math.hypot(R[0] - P[0], R[1] - P[1]) || 1, u = [(R[0] - P[0]) / l, (R[1] - P[1]) / l], k = w * .6;
    paintPath(a, W, H, [[P[0] - u[0] * k, P[1] - u[1] * k, w], [R[0] + u[0] * k, R[1] + u[1] * k, w]], null, 1);
  }
}
/** The outer end of a join, cut square (as it is), bevelled at its two corners, or rounded. edge: the pixel boundary where the ink ends. */
function capEnd(a, W, H, jy, edge, out, th, cap, cut) {
  const t = jy - th / 2, b = jy + th / 2, c = cap === 'round' ? th / 2 : th * cut; if (!(c >= .5)) return;
  for (let k = 0; k < Math.ceil(c) + 1; k++) {
    const x = out > 0 ? Math.round(edge) - 1 - k : Math.round(edge) + k; if (x < 0 || x >= W) continue;
    const d = (edge - (x + .5)) * out;                               // how far in from the end
    for (let y = Math.max(0, Math.floor(t - 1)); y < Math.min(H, Math.ceil(b + 1)); y++) {
      const yc = y + .5, s = cap === 'round' ? (d >= c ? 1 : c - Math.hypot(c - d, yc - jy)) : Math.min(d + yc - t - c, d + b - yc - c) / Math.SQRT2;
      if (s < .5) { const i = y * W + x; a[i] = Math.min(a[i], 255 * Math.max(0, s + .5)); }
    }
  }
}
/** Where the ink of a join really ends on the join line, searching out from its end. */
function inkEnd(a, W, jy, from, out) { const y = Math.round(jy); let x = from; while (x + out >= 0 && x + out < W && a[y * W + x + out] >= 128) x += out; return out > 0 ? x + 1 : x; }
/** Kept as drawn: does the outermost ink on this side sit on the join line? If not, the letters will not meet. */
function meets(a, W, H, jy, out, th) {
  const { lab, size, top } = pieces(a, W, H); if (!top) return true; const real = k => lab[k] && size[lab[k]] >= top * .12;
  let xe = -1; for (let x = out > 0 ? W - 1 : 0; x >= 0 && x < W && xe < 0; x -= out) for (let y = 0; y < H; y++) if (real(y * W + x)) { xe = x; break; }
  if (xe < 0) return true;
  for (let k = 0; k <= 2 * Q; k++) { const x = xe - out * k; if (x < 0 || x >= W) break; for (let y = Math.max(0, Math.round(jy - th / 2)); y <= Math.min(H - 1, Math.round(jy + th / 2)); y++) if (real(y * W + x)) return true; }
  return false;
}
const sides = cell => [['r', cell.jr, cell.r0], ['l', cell.jl, cell.l0]].filter(s => s[1] != null);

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
          if (err <= tol) for (let m = 1; m < 16 && err <= tol; m++) { let d = 1e9; for (let k = i; k <= j; k++) { const e = sub(s(k), q[m]), l = e[0] * e[0] + e[1] * e[1]; if (l < d) d = l; } if (Math.sqrt(d) > tol + 12) err = 1e9; }      // nor may the curve swing out past the points it stands for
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
export function traceCell(T, cell, alpha, tol = 2.6, join = 0, { spare = 7.5, len = 5, fix, cap = 'flat', cut = .25, raw = false } = {}) {     // cap: how the outer end of each join is cut; raw: keep the joins exactly as drawn                     // join: shared width of all joining strokes in points, 0 to leave each as wide as it was drawn; spare: width when none was drawn; len: how far it reaches out of the letter; fix: joins set by hand
  const W = Math.round(cell.w * Q), H = Math.round(T.h * Q), a = Uint8ClampedArray.from(alpha);
  const b = despeckle(a, W, H);
  if (b.ink < 3 * Q * Q) return null; const drawn = Uint8ClampedArray.from(a);
  const jy = px(T, cell.base - T.join * T.S), right = cell.jr != null, left = cell.jl != null;
  const tatweel0 = cell.t === '\u0640', loose = raw && !tatweel0 ? sides(cell).filter(([side]) => !meets(a, W, H, jy, side === 'r' ? 1 : -1, (join || spare) * Q)).map(s => s[0]) : [];
  const made = tatweel0 || raw ? {} : Object.fromEntries(sides(cell).map(([side, , e]) => [side, makeJoin(a, W, H, jy, side, px(T, e), join * Q, spare * Q, len * Q, fix?.[side])]));
  if (cap !== 'flat') for (const j of Object.values(made)) if (j) capEnd(a, W, H, jy, inkEnd(a, W, jy, j.end, j.out), j.out, j.th, cap, cut);
  let xr = made.r ? made.r.end + .5 : null, xl = made.l ? made.l.end + .5 : null;
  const joinR = xr != null, joinL = xl != null, u = Q * T.S, base = px(T, cell.base);
  if (join && cell.t === '\u0640') { a.fill(0); const t = jy - join * Q / 2, u = jy + join * Q / 2; for (let y = Math.max(0, Math.floor(t)); y < Math.min(H, u); y++) a.fill(255 * Math.min(1, y + 1 - t, u - y), y * W + b.x0, y * W + b.x1 + 1); if (cap !== 'flat') { capEnd(a, W, H, jy, b.x1 + 1, 1, join * Q, cap, cut); capEnd(a, W, H, jy, b.x0, -1, join * Q, cap, cut); } }      // tatweel is nothing but the join
  let cs = contours(blur(a, W, H), W, H), more = [];
  if (Object.values(made).some(Boolean)) { const d = new Uint8ClampedArray(a.length); for (let i = 0; i < a.length; i++) if (a[i] >= 128 && drawn[i] < 128) d[i] = 255; more = contours(blur(d, W, H), W, H); }      // what the joins added, to show on the board
  // free sides keep the model's side bearing, so reh and waw still tuck under the next letter
  const bl = Math.min(60 * u, px(T, cell.b0 - cell.l0)), br = Math.min(60 * u, px(T, cell.r0 - cell.b1)), all = cs.flat(); if (!all.length) return null;
  let x0 = 1e9, x1 = -1e9; for (const p of all) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; }
  const tatweel = cell.t === '\u0640';
  if (tatweel) { x0 += 3; x1 -= 3; }
  xl ??= tatweel ? x0 : x0 - (left ? 0 : bl); xr ??= tatweel ? x1 : x1 + (right ? 0 : br);
  cs = cs.map(c => fit(c.map(p => [(p[0] - xl) / u, (base - p[1]) / u]), tol)).filter(c => c.length > 2)
    .map(c => c.map(p => ({ x: Math.round(p.x), y: Math.round(p.y), on: p.on })));
  const added = more.map(c => fit(c.map(p => [(p[0] - xl) / u, (base - p[1]) / u]), tol)).filter(c => c.length > 2).map(c => c.map(p => ({ x: Math.round(p.x), y: Math.round(p.y), on: p.on })));
  const P = cs.flat(); if (!P.length) return null;
  const box = P.reduce((m, p) => [Math.min(m[0], p.x), Math.min(m[1], p.y), Math.max(m[2], p.x), Math.max(m[3], p.y)], [1e9, 1e9, -1e9, -1e9]);
  const joins = Object.values(made).filter(Boolean).map(j => ({ ...j, w: j.th / Q, end: (j.end + .5) / Q, at: j.at.map(v => v / Q) }));      // in points, for the sheet
  return { x0: xl / Q, joins, contours: cs, added, adv: Math.max(40, Math.round((xr - xl) / u)), box, joinR, joinL, loose };
}
