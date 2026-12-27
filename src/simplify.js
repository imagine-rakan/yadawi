// Simplify a drawn stroke: same shape, far fewer control points, no hand tremor. Sharp corners stay sharp.
// Points come flat as [x, y, f, ...] in worksheet points; level is 0 (off) to 10.
// Half a step on top of a level (5.5) asks for the thickness to be kept: it goes with the level wherever a drawing goes, to the store, copies and the font.
export const keeps = level => level % 1 > 0;
export const tolerance = l => { const level = Math.floor(l); return .12 * level + .013 * level * level; };

export function simplify(p, level, closed) {
  const a = sampled(p); if (!a || !level) return { p, knots: p.length / 3, nodes: a ? fitAll(a, .3, closed) : dot(p) };
  const tol = tolerance(level), g = tol * 1.6 / a.step, R = Math.ceil(g * 2.5), S = a.S.slice(), keep = closed && keeps(level);
  // the two edges of a shape know nothing of each other: kept thick, each is blurred less the nearer it comes to a tight turn, such as a round end
  const near = i => { let m = g; for (let j = Math.max(0, i - R); j <= Math.min(a.n, i + R); j++) m = Math.min(m, Math.max(.8 / (a.turn[j] || .01) / a.step, Math.abs(i - j) / 2.5)); return m; };
  for (let e = 1; e < a.ends.length; e++) {                 // blur along the stroke between corners, narrowing towards them
    const A = a.ends[e - 1], B = a.ends[e];
    for (let i = A + 1; i < B; i++) { const r = Math.min(R, i - A, B - i), o = [0, 0, 0], g1 = keep ? near(i) : g; let w = 0; for (let k = -r; k <= r; k++) { const v = Math.exp(-k * k / (2 * g1 * g1)); w += v; for (let c = 0; c < 3; c++) o[c] += a.S[i + k][c] * v; } S[i] = o.map(v => v / w); }
  }
  const nodes = keep ? fitLoop(S.flat(), .12) : fitAll({ ...a, S }, Math.max(.3, tol * .6), closed); return { p: curve(nodes, closed), knots: nodes.length, nodes };
}
/** the same line with fewer points: each call goes just far enough to drop at least one */
export function fewer(p, count, closed) {
  const a = sampled(p); if (!a) return null; for (let tol = .3; tol < 2.2; tol *= 1.3) { const N = fitAll(a, tol, closed); if (N.length < count) return N; } return null;
}
/** the edge of a filled shape: finer steps, and only real corners count, so round ends stay round */
export const fitLoop = (p, tol) => { const a = sampled(p, .25, 1.1, .8); return a && fitAll(a, tol, true); };
export const thin = (p, closed) => { const a = sampled(p); return a && fitAll(a, .38, closed); };
const dot = p => { const i = Math.floor(p.length / 6) * 3, L = Math.hypot(p.at(-3) - p[0], p.at(-2) - p[1]); return L < 3 ? [[p[i], p[i + 1], p[i + 2], 1]] : [[p[0], p[1], p[2], 1], [p.at(-3), p.at(-2), p.at(-1), 1]]; };

function sampled(p, every = .6, reach = 4, sharp = 1.05) {                                       // evenly spaced points and the places where the line turns sharply; null for a dot
  const raw = []; for (let i = 0; i < p.length; i += 3) raw.push([p[i], p[i + 1], p[i + 2]]); if (raw.length < 3) return null;
  const at = [0], fixed = []; for (let i = 1; i < raw.length; i++) { const d = Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]); if (d < .01 && every === .6) fixed.push(at[i - 1]); at.push(at[i - 1] + d); }
  const L = at.at(-1); if (L < 3) return null;
  const n = Math.max(4, Math.round(L / every)), step = L / n, S = []; let j = 1;
  for (let i = 0; i <= n; i++) { const s = Math.min(L, i * step); while (j < raw.length - 1 && at[j] < s) j++; const a = raw[j - 1], b = raw[j], t = at[j] > at[j - 1] ? (s - at[j - 1]) / (at[j] - at[j - 1]) : 0; S.push([0, 1, 2].map(k => a[k] + (b[k] - a[k]) * t)); }
  const K = Math.max(2, Math.round(reach / step)), bend = (i, K) => { const a = S[i - K], q = S[i], b = S[i + K], u = Math.atan2(q[1] - a[1], q[0] - a[0]), v = Math.atan2(b[1] - q[1], b[0] - q[0]); return Math.abs(Math.atan2(Math.sin(v - u), Math.cos(v - u))); };
  const turn = S.map((_, i) => i < K || i > n - K ? 0 : bend(i, K)), cut = new Set([0, n, ...fixed.map(s => Math.round(s / step)).filter(i => i >= K && i <= n - K && bend(i, K) > .2)]);      // a repeated point on a straight run is no corner
  turn.forEach((t, i) => { if (t > sharp && turn.slice(Math.max(0, i - K), i + K + 1).every(o => o <= t)) cut.add(i); });
  return { S, n, step, turn, look: reach / 2.2, ends: [...cut].sort((a, b) => a - b).filter((c, i, a) => !i || c - a[i - 1] > 1 || c === n) };
}

// Least-squares cubic Beziers (Schneider), split only where the line strays too far. Gives nodes with handles.
function fitAll({ S, ends, step, look: far = 1.8 }, tol, closed) {
  const N = [[...S[0], 1, null, null, null, null]], unit = v => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; }, look = Math.max(2, Math.round(far / step)), dir = (i, k, lo, hi) => { const j = Math.max(lo, Math.min(hi, i + k)); return unit([S[j][0] - S[i][0], S[j][1] - S[i][1]]); };
  const put = (a, b, P, corner) => { const A = N.at(-1); A[6] = P[1][0] - A[0]; A[7] = P[1][1] - A[1]; const B = [...S[b], corner ? 1 : 0, P[2][0] - S[b][0], P[2][1] - S[b][1], null, null], x = B[0] - A[0], y = B[1] - A[1], l = Math.hypot(x, y) || 1, off = (u, v) => Math.abs(u * y - v * x) / l;
    if (off(A[6], A[7]) < .25 && off(B[4], B[5]) < .25) { if (A[3]) A[6] = A[7] = null; if (B[3]) B[4] = B[5] = null; } N.push(B); };      // a straight run between corners needs no handles
  const fit = (a, b, t1, t2, last) => {
    const n = b - a, A = S[a], B = S[b], ch = Math.hypot(B[0] - A[0], B[1] - A[1]);
    let u = [0]; for (let i = a + 1; i <= b; i++) u.push(u.at(-1) + Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1])); const L = u.at(-1) || 1; u = u.map(v => v / L);
    let P, worst = 0, at = a + (n >> 1);
    for (let round = 0; round < 5; round++) {
      let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
      for (let i = 0; i <= n; i++) { const t = u[i], m = 1 - t, b1 = 3 * t * m * m, b2 = 3 * t * t * m, b0 = m * m * m + b1, b3 = t * t * t + b2, q = S[a + i], d = [q[0] - A[0] * b0 - B[0] * b3, q[1] - A[1] * b0 - B[1] * b3], g = [t1[0] * b1, t1[1] * b1], h = [t2[0] * b2, t2[1] * b2]; c00 += g[0] * g[0] + g[1] * g[1]; c01 += g[0] * h[0] + g[1] * h[1]; c11 += h[0] * h[0] + h[1] * h[1]; x0 += g[0] * d[0] + g[1] * d[1]; x1 += h[0] * d[0] + h[1] * d[1]; }
      const det = c00 * c11 - c01 * c01; let r = det > 1e-9 ? (x0 * c11 - x1 * c01) / det : 0, l = det > 1e-9 ? (c00 * x1 - c01 * x0) / det : 0; if (r < ch * .02 || l < ch * .02 || r > L || l > L) r = l = ch / 3;
      P = [A, [A[0] + t1[0] * r, A[1] + t1[1] * r], [B[0] + t2[0] * l, B[1] + t2[1] * l], B]; worst = 0;
      for (let i = 1; i < n; i++) { const q = bezier(P, u[i]), e = Math.max(Math.hypot(q[0] - S[a + i][0], q[1] - S[a + i][1]), Math.abs(S[a + i][2] - (A[2] + (B[2] - A[2]) * u[i])) * 2.2); if (e > worst) { worst = e; at = a + i; } }
      if (worst <= tol || worst > tol * 6) break;
      u = u.map((t, i) => { if (!i || i === n) return t; const m = 1 - t, q = bezier(P, t), o = S[a + i], d1 = [0, 1].map(k => 3 * (m * m * (P[1][k] - P[0][k]) + 2 * m * t * (P[2][k] - P[1][k]) + t * t * (P[3][k] - P[2][k]))), d2 = [0, 1].map(k => 6 * (m * (P[2][k] - 2 * P[1][k] + P[0][k]) + t * (P[3][k] - 2 * P[2][k] + P[1][k]))), e = [q[0] - o[0], q[1] - o[1]], f = d1[0] ** 2 + d1[1] ** 2 + e[0] * d2[0] + e[1] * d2[1]; return Math.abs(f) < 1e-9 ? t : Math.max(0, Math.min(1, t - (e[0] * d1[0] + e[1] * d1[1]) / f)); });
    }
    if (worst <= tol || n < 4) return put(a, b, P, last);
    at = Math.max(a + 2, Math.min(b - 2, at)); const c = unit([S[Math.max(a, at - look)][0] - S[Math.min(b, at + look)][0], S[Math.max(a, at - look)][1] - S[Math.min(b, at + look)][1]]); fit(a, at, t1, c, false); fit(at, b, [-c[0], -c[1]], t2, last);
  };
  for (let e = 1; e < ends.length; e++) fit(ends[e - 1], ends[e], dir(ends[e - 1], look, ends[e - 1], ends[e]), dir(ends[e], -look, ends[e - 1], ends[e]), true);
  if (closed) {                                             // the seam is a corner only if the outline has one there
    const a = N[0], b = N.at(-1), o = [a[6], a[7]], v = [b[4], b[5]], lo = Math.hypot(...o), lv = Math.hypot(...v), sharp = Math.abs(Math.atan2(o[0] * -v[1] + o[1] * v[0], -o[0] * v[0] - o[1] * v[1])) > .7; a[4] = v[0]; a[5] = v[1]; a[3] = sharp ? 1 : 0;
    if (!sharp && lo && lv) { const d = unit([o[0] / lo - v[0] / lv, o[1] / lo - v[1] / lv]); a[6] = d[0] * lo; a[7] = d[1] * lo; a[4] = -d[0] * lv; a[5] = -d[1] * lv; } N[N.length - 1] = [...a];
  }
  return N;
}

// A node is [x, y, f, corner, inX, inY, outX, outY]. The last four are its handles, relative to the point;
// null or missing means automatic: straight at corners, a smooth centripetal curve elsewhere.
export function handles(N, i, closed) {
  const n = N.length, b = N[i], prev = N[i - 1] || (closed && N[n - 2]), next = N[i + 1] || (closed && N[1]), d = (a, c) => Math.sqrt(Math.hypot(a[0] - c[0], a[1] - c[1])) || .1;
  let v = [0, 1].map(() => [0, 0]);
  if (b[3] || !prev || !next) v = [prev, next].map(o => o ? [(o[0] - b[0]) / 3, (o[1] - b[1]) / 3] : [0, 0]);
  else { const p = d(prev, b), q = d(b, next), t = [0, 1].map(k => (b[k] - prev[k]) / p - (next[k] - prev[k]) / (p + q) + (next[k] - b[k]) / q); v = [t.map(u => -u * p / 3), t.map(u => u * q / 3)]; }
  return [b[4] ?? v[0][0], b[5] ?? v[0][1], b[6] ?? v[1][0], b[7] ?? v[1][1]];
}
export function segment(N, i, closed) {                     // the four Bezier points from node i to the next
  const b = N[i], c = N[i + 1], h = handles(N, i, closed), k = handles(N, i + 1, closed); return [[b[0], b[1]], [b[0] + h[2], b[1] + h[3]], [c[0] + k[0], c[1] + k[1]], [c[0], c[1]]];
}
export const bezier = (P, t) => { const m = 1 - t; return [0, 1].map(k => m * m * m * P[0][k] + 3 * m * m * t * P[1][k] + 3 * m * t * t * P[2][k] + t * t * t * P[3][k]); };
/** a smooth way through the values ys at xs that never overshoots them (monotone cubic) */
export function glide(xs, ys) {
  const n = xs.length, d = []; for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / ((xs[i + 1] - xs[i]) || 1e-9));
  const m = ys.map((_, i) => !i ? d[0] || 0 : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
  return x => { let i = 0; while (i < n - 2 && x > xs[i + 1]) i++; const h = xs[i + 1] - xs[i]; if (!(h > 0)) return ys[i]; const t = Math.max(0, Math.min(1, (x - xs[i]) / h)), u = 1 - t; return ys[i] * u * u * (1 + 2 * t) + ys[i + 1] * t * t * (3 - 2 * t) + h * t * u * (m[i] * u - m[i + 1] * t); };
}
export function curve(N, closed, soft) {                    // nodes -> dense points for painting; soft: the width glides from point to point instead of changing evenly
  if (soft && N.length > 2) {
    const x = [0]; for (let i = 0; i < N.length - 1; i++) { const P = segment(N, i, closed); let l = 0, a = P[0]; for (let k = 1; k <= 24; k++) { const b = bezier(P, k / 24); l += Math.hypot(b[0] - a[0], b[1] - a[1]); a = b; } x.push(x[i] + l); }
    const p = curve(N, closed), f = glide(x, N.map(q => q[2])), at = [0]; for (let i = 3; i < p.length; i += 3) at.push(at.at(-1) + Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2]));
    for (let i = 0; i < at.length; i++) p[i * 3 + 2] = f(at[i] / (at.at(-1) || 1) * x.at(-1)); return p;
  }
  const out = [N[0].slice(0, 3)];
  for (let i = 0; i < N.length - 1; i++) {
    const b = N[i], c = N[i + 1], P = segment(N, i, closed), l = [0, 1, 2].reduce((s, k) => s + Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]), 0), q = Math.max(1, Math.round(l / (closed ? .6 : 1.3)));
    if (i && b[3]) out.push(b.slice(0, 3));                 // a repeated point keeps the corner sharp when painted
    for (let k = 1; k <= q; k++) out.push([...bezier(P, k / q), b[2] + (c[2] - b[2]) * k / q]);
  }
  return out.flat();
}

/** the line p with the widths of the line from, place for place: fewer points, but the pressure stays as the hand gave it */
export function pressed(p, from) {
  const way = p => { const c = [0]; for (let i = 3; i < p.length; i += 3) c.push(c.at(-1) + Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2])); const L = c.at(-1) || 1; return c.map(v => v / L); }, a = way(p), b = way(from), o = [...p]; let k = 1;
  if (b.length > 1) for (let i = 0; i < a.length; i++) { while (k < b.length - 1 && b[k] < a[i]) k++; const t = b[k] > b[k - 1] ? Math.max(0, Math.min(1, (a[i] - b[k - 1]) / (b[k] - b[k - 1]))) : 0; o[i * 3 + 2] = from[k * 3 - 1] + (from[k * 3 + 2] - from[k * 3 - 1]) * t; } return o;
}

// Take points out and let the neighbours carry the line. Every stretch is compared with the line as it was, so nothing drifts.
const going = (a, b, c) => { const d = [b, c].map(q => [q[0] - a[0], q[1] - a[1]]).find(v => Math.hypot(v[0], v[1]) > .05) || [1, 0], l = Math.hypot(d[0], d[1]); return [d[0] / l, d[1] / l]; };
function bridge(S, t1, t2) {                                // one curve over the dense points S [x, y, f] -> { P, off }
  const n = S.length - 1, A = S[0], B = S[n], u0 = [0]; for (let i = 1; i <= n; i++) u0.push(u0[i - 1] + Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1]));
  const L = u0[n] || 1, ch = Math.hypot(B[0] - A[0], B[1] - A[1]); let u = u0.map(v => v / L), best = null; const press = Math.max(...S.map((q, i) => Math.abs(q[2] - A[2] - (B[2] - A[2]) * u[i]))) * 2.2;
  for (let round = 0; round < 14; round++) {
    let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
    for (let i = 0; i <= n; i++) { const t = u[i], m = 1 - t, b1 = 3 * t * m * m, b2 = 3 * t * t * m, b0 = m * m * m + b1, b3 = t * t * t + b2, dx = S[i][0] - A[0] * b0 - B[0] * b3, dy = S[i][1] - A[1] * b0 - B[1] * b3; c00 += b1 * b1; c11 += b2 * b2; c01 += b1 * b2 * (t1[0] * t2[0] + t1[1] * t2[1]); x0 += b1 * (t1[0] * dx + t1[1] * dy); x1 += b2 * (t2[0] * dx + t2[1] * dy); }
    const det = c00 * c11 - c01 * c01; let r = det > 1e-9 ? (x0 * c11 - x1 * c01) / det : 0, l = det > 1e-9 ? (c00 * x1 - c01 * x0) / det : 0; if (r < L * .01 || l < L * .01 || r > L * 1.5 || l > L * 1.5) r = l = (ch + L) / 6;
    const P = [A.slice(0, 2), [A[0] + t1[0] * r, A[1] + t1[1] * r], [B[0] + t2[0] * l, B[1] + t2[1] * l], B.slice(0, 2)]; let off = press;
    for (let i = 1; i < n; i++) { const q = bezier(P, u[i]); off = Math.max(off, Math.hypot(q[0] - S[i][0], q[1] - S[i][1])); }
    if (!best || off < best.off) best = { P, off };
    u = u.map((t, i) => { if (!i || i === n) return t; const m = 1 - t, q = bezier(P, t), e = [q[0] - S[i][0], q[1] - S[i][1]], d1 = [0, 1].map(k => 3 * (m * m * (P[1][k] - P[0][k]) + 2 * m * t * (P[2][k] - P[1][k]) + t * t * (P[3][k] - P[2][k]))), d2 = [0, 1].map(k => 6 * (m * (P[2][k] - 2 * P[1][k] + P[0][k]) + t * (P[3][k] - 2 * P[2][k] + P[1][k]))), f = d1[0] ** 2 + d1[1] ** 2 + e[0] * d2[0] + e[1] * d2[1]; return Math.abs(f) < 1e-9 ? t : Math.max(0, Math.min(1, t - (e[0] * d1[0] + e[1] * d1[1]) / f)); });
  }
  return best;
}
/** the nodes N without those numbered in gone, as long as the line strays no further than tol; tol Infinity: all of them go */
export function without(N, gone, closed, tol) {
  const c = N.length - (closed ? 1 : 0), least = closed ? 3 : 2, F = N.map(q => [...q, ...Array(Math.max(0, 8 - q.length)).fill(null)]);
  for (let i = 0; i < N.length; i++) if (!F[i][3]) { const h = handles(N, i, closed); for (let k = 0; k < 4; k++) F[i][4 + k] ??= h[k]; }      // a neighbour may go, so automatic handles are written down
  const way = Array.from({ length: closed ? c : c - 1 }, (_, i) => { const P = segment(N, i, closed), n = Math.max(6, Math.min(40, Math.round(Math.hypot(P[3][0] - P[0][0], P[3][1] - P[0][1]) / .7))), a = N[i][2] ?? 1, b = N[i + 1][2] ?? 1; return { P, S: Array.from({ length: n }, (_, k) => [...bezier(P, k / n), a + (b - a) * k / n]) }; });
  let on = Array.from({ length: c }, (_, i) => i); const fits = new Map(), left = new Set([...gone].filter(i => i < c));
  if (!closed && tol === Infinity) { while (on.length > least && left.has(on[0])) { left.delete(on.shift()); } while (on.length > least && left.has(on.at(-1))) left.delete(on.pop()); }
  if (!closed) { left.delete(on[0]); left.delete(on.at(-1)); }
  const over = (a, b) => { const k = a + ':' + b; if (!fits.has(k)) { const S = []; let i = a; do { S.push(...way[i].S); i = (i + 1) % c; } while (i !== b); S.push([N[b][0], N[b][1], N[b][2] ?? 1]); const A = way[a].P, B = way[(b - 1 + c) % c].P; fits.set(k, bridge(S, going(A[0], A[1], A[2]), going(B[3], B[2], B[1]))); } return fits.get(k); };
  while (left.size && on.length > least) {                  // the least needed goes first
    let best = null; on.forEach((i, k) => { if (!left.has(i)) return; const n = on.length, off = over(on[(k - 1 + n) % n], on[(k + 1) % n]).off; if (!best || off < best.off) best = { k, i, off }; });
    if (best.off > tol) break; on.splice(best.k, 1); left.delete(best.i);
  }
  const out = on.map(i => F[i]); for (let k = 0; k < (closed ? on.length : on.length - 1); k++) {
    const a = on[k], b = on[(k + 1) % on.length]; if ((a + 1) % c === b) continue; const { P } = over(a, b), A = out[k], B = out[(k + 1) % on.length], x = B[0] - A[0], y = B[1] - A[1], l = Math.hypot(x, y) || 1, flat = [1, 2].every(q => Math.abs((P[q][0] - A[0]) * y - (P[q][1] - A[1]) * x) / l < .08);
    A[6] = P[1][0] - P[0][0]; A[7] = P[1][1] - P[0][1]; B[4] = P[2][0] - P[3][0]; B[5] = P[2][1] - P[3][1]; if (flat && A[3]) A[6] = A[7] = null; if (flat && B[3]) B[4] = B[5] = null;
  }
  if (closed) out.push([...out[0]]); else { out[0][4] = out[0][5] = null; out.at(-1)[6] = out.at(-1)[7] = null; } return out;
}

// Smooth a run of dense points [x, y, f] and lay new, fewer nodes on it. The ends stay put; ring: there are no ends.
export function relax(pts, sigma, tol, ring) {
  const at = [0]; for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = at.at(-1), n = Math.max(6, Math.round(L / .6)), S = []; let j = 1;
  for (let i = 0; i <= n; i++) { const s = L * i / n; while (j < pts.length - 1 && at[j] < s) j++; const t = at[j] > at[j - 1] ? (s - at[j - 1]) / (at[j] - at[j - 1]) : 0; S.push([0, 1, 2].map(k => pts[j - 1][k] + (pts[j][k] - pts[j - 1][k]) * t)); }
  const g = sigma / (L / n), R = Math.ceil(g * 2.5), soft = S.map((q, i) => {
    const r = ring ? Math.min(R, n >> 1) : Math.min(R, i, n - i); if (!r) return q; const o = [0, 0, 0]; let w = 0;
    for (let k = -r; k <= r; k++) { const v = Math.exp(-k * k / (2 * g * g)), u = S[ring ? (((i + k) % n) + n) % n : i + k]; w += v; for (let c = 0; c < 3; c++) o[c] += u[c] * v; } return o.map(v => v / w);
  });
  const keep = [0], split = (a, b) => {
    const dx = soft[b][0] - soft[a][0], dy = soft[b][1] - soft[a][1], l = Math.hypot(dx, dy); let far = 0, k = -1;
    for (let i = a + 1; i < b; i++) { const d = l > .01 ? Math.abs((soft[i][0] - soft[a][0]) * dy - (soft[i][1] - soft[a][1]) * dx) / l : Math.hypot(soft[i][0] - soft[a][0], soft[i][1] - soft[a][1]); if (d > far) { far = d; k = i; } }
    if (far > tol && b - a > 5) { split(a, k); split(k, b); } else keep.push(b);
  };
  if (ring) { split(0, n >> 1); split(n >> 1, n); } else split(0, n); return keep.map(i => [...soft[i], 0]);
}

// The same idea for ink that came from a photo or an upload: smooth the edge of the shape itself.
export function soften(a, W, H, r) {
  const g = [], R = Math.ceil(r * 2); let sum = 0; for (let k = -R; k <= R; k++) { const v = Math.exp(-k * k / (2 * r * r)); g.push(v); sum += v; }
  const t = new Float32Array(a.length), o = new Uint8ClampedArray(a.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let k = Math.max(-R, -x), e = Math.min(R, W - 1 - x); k <= e; k++) s += a[y * W + x + k] * g[k + R]; t[y * W + x] = s / sum; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let k = Math.max(-R, -y), e = Math.min(R, H - 1 - y); k <= e; k++) s += t[(y + k) * W + x] * g[k + R]; o[y * W + x] = (s / sum - 128) * Math.max(1, r) * 1.6 + 128; }
  return o;
}

export function splitLine(N, i, t, closed) {                       // a new point on the line, which keeps its shape
  const P = segment(N, i, closed), mix = (a, b) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], a = mix(P[0], P[1]), b = mix(P[1], P[2]), c = mix(P[2], P[3]), d = mix(a, b), e = mix(b, c), q = mix(d, e), B = N[i], C = N[i + 1];
  B[6] = a[0] - B[0]; B[7] = a[1] - B[1]; C[4] = c[0] - C[0]; C[5] = c[1] - C[1]; N.splice(i + 1, 0, [...q, B[2] + (C[2] - B[2]) * t, 0, d[0] - q[0], d[1] - q[1], e[0] - q[0], e[1] - q[1]]); if (closed && i + 2 === N.length - 1) { N[0][4] = C[4]; N[0][5] = C[5]; }
}
