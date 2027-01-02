// Pieces of a drawing as things of their own: cutting, moving, mirroring, and turning strokes into outlines.
// A drawing is a list of items: pen and reed strokes, shapes (closed outlines), copies of another cell's body, and, from older
// drawings, moves and eraser strokes that act on everything before them. flat() works those last two into the items.
import { outlines, Q } from './trace.js';
import { fitLoop, curve, segment, bezier, handles, splitLine, glide } from './simplify.js';

const R = 8;                                                // pixels per point when a stroke is turned into an outline
let paint = null; export const setPaint = f => { paint = f; };                     // (context, items, mask, level)
const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });

export const area = p => { let s = 0; for (let i = 0, j = p.length - 3; i < p.length; j = i, i += 3) s += p[j] * p[i + 1] - p[i] * p[j + 1]; return s / 2; };
export function inside(p, x, y) { let c = false; for (let i = 0, j = p.length - 3; i < p.length; j = i, i += 3) if ((p[i + 1] > y) !== (p[j + 1] > y) && x < (p[j] - p[i]) * (y - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; }

/** closed outlines of a mask with k pixels per point whose corner lies at x, y (pixels); each begins at its sharpest corner */
export function loopsFrom(a, w, h, x, y, k) {
  return outlines(a, w, h).map(l => {
    const n = l.length, K = 2 * k, turn = i => { const a = l[(i - K + n * K) % n], b = l[i], c = l[(i + K) % n], d = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]); return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); };
    let s = 0, best = -1; for (let i = 0; i < n; i++) { const t = turn(i); if (t > best) { best = t; s = i; } }
    return { closed: 1, p: [...l.slice(s), ...l.slice(0, s + 1)].flatMap(q => [(q[0] + x) / k, (q[1] + y) / k, 1]) };
  }).filter(l => Math.abs(area(l.p)) > .8);
}
const cache = new WeakMap();
export function loopsOf(m) { if (!cache.has(m)) cache.set(m, loopsFrom(m.a, m.w, m.h, m.x, m.y, Q)); return cache.get(m); }

/** one shape for each blob of ink, with its holes: apart, they can be laid over each other without cutting holes */
export function shapesOf(loops) {
  const l = loops.map(s => ({ s, z: Math.abs(area(s.p)), in: [] })).sort((a, b) => b.z - a.z), out = [];
  for (const q of l) { const up = l.filter(o => o !== q && o.z > q.z && inside(o.s.p, q.s.p[0], q.s.p[1])), host = up.length % 2 ? up.at(-1) : null; if (host?.item) host.item.loops.push(q.s); else { q.item = { m: 'shape', loops: [q.s] }; out.push(q.item); } }
  return out;
}

export function shifted(to, s, x, y) {                      // s moved by x, y, written into to
  to.p = s.p.map((v, i) => i % 3 === 0 ? v + x : i % 3 === 1 ? v + y : v); if (s.nodes) to.nodes = s.nodes.map(q => [q[0] + x, q[1] + y, ...q.slice(2)]); return to;
}
export const shift = (s, x, y) => !x && !y ? s : s.m === 'copy' ? { ...s, x: s.x + x, y: s.y + y } : s.m === 'shape' ? { ...s, loops: s.loops.map(l => shifted({ ...l }, l, x, y)) } : shifted({ ...s }, s, x, y);

/** Is every item free to be handled alone? */
export const clean = (items, mask) => !mask && items.every(s => s.m === 'snap' || s.m === 'pen' || s.m === 'reed' || (s.m === 'shape' && (s.loops.length < 2 || shapesOf(s.loops).length < 2)) || (s.m === 'copy' && clean(s.items, s.mask)));
export function flat(items, mask, level = 0) {
  let out = mask ? shapesOf(loopsOf(mask)) : [];
  for (const s of items) {
    if (s.m === 'snap') continue;
    if (s.m === 'move') out = out.map(q => shift(q, s.x, s.y)); else if (s.m === 'erase') out = erase(out, s, level);
    else if (s.m === 'copy') out.push(clean(s.items, s.mask) ? s : { ...s, items: flat(s.items, s.mask, level), mask: null });
    else if (s.m === 'shape') { const l = shapesOf(s.loops); out.push(...(l.length < 2 ? [s] : l.map(q => ({ ...s, ...q })))); } else out.push(s);
  }
  return out;
}
/** the same, with copies opened into their pieces */
export const open = (items, mask, level) => flat(items, mask, level).flatMap(s => s.m === 'copy' ? open(s.items, s.mask, level).map(q => shift(q, s.x, s.y)) : [s]);

export function box(s) {                                    // x0, y0, x1, y1 with the thickness of the stroke
  const b = [1e9, 1e9, -1e9, -1e9], add = (p, r) => { for (let i = 0; i < p.length; i += 3) { const k = r * (p[i + 2] || 1); b[0] = Math.min(b[0], p[i] - k); b[1] = Math.min(b[1], p[i + 1] - k); b[2] = Math.max(b[2], p[i] + k); b[3] = Math.max(b[3], p[i + 1] + k); } };
  if (s.m === 'shape') for (const l of s.loops) add(l.p, 0); else { let k = 1; for (let i = 2; i < (s.lean?.length || 0); i += 3) k = Math.max(k, 1 + s.lean[i]); if (s.lj === 'miter' || s.lc === 'square') k *= 2; if (s.al === 'out') k *= 2; add(s.p, s.no ? 0 : s.w / 2 * k); } return b;      // sharp corners and outer lines reach further
}
const meet = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

function outline(items, level, cut) {                       // -> shapes, or null when the cut takes nothing away
  const l = items.map(box), b = [Math.min(...l.map(q => q[0])) - 1, Math.min(...l.map(q => q[1])) - 1, Math.max(...l.map(q => q[2])) + 1, Math.max(...l.map(q => q[3])) + 1], x = Math.floor(b[0] * R), y = Math.floor(b[1] * R), w = cv.width = Math.ceil(b[2] * R) - x, h = cv.height = Math.ceil(b[3] * R) - y;
  const read = () => { const d = g.getImageData(0, 0, w, h).data, a = new Uint8ClampedArray(w * h); let n = 0; for (let i = 0; i < a.length; i++) { a[i] = d[i * 4 + 3]; n += a[i]; } return [a, n / 255]; };
  g.setTransform(R, 0, 0, R, -x, -y); paint(g, items, null, level); let [a, n] = read();
  if (cut) { g.setTransform(R, 0, 0, R, -x, -y); paint(g, [].concat(cut), null, 0); const was = n; [a, n] = read(); if (was - n < R * R * .12) return null; }
  return shapesOf(loopsFrom(a, w, h, x, y, R).map(s => { const N = fitLoop(s.p, .1); return N ? { closed: 1, nodes: N, nl: level, p: curve(N, true) } : s; }));
}
/** How thick the line is that an outline goes around: the strip whose area, edge and number of holes are those of the shape. A dot has its diameter. */
export function thickness(s) {
  const l = shapesOf(s.loops).flatMap(q => q.loops.map((o, i) => [o.p, i ? -1 : 1])); let A = 0, P = 0, n = 0;
  for (const [p, k] of l) { A += k * Math.abs(area(p)); n += k; for (let i = 0, j = p.length - 3; i < p.length; j = i, i += 3) P += Math.hypot(p[i] - p[j], p[i + 1] - p[j + 1]); }
  return P ? 4 * A / (P + Math.sqrt(Math.max(0, P * P - 4 * Math.PI * n * A))) : 0;
}
const thicker = new WeakMap();                              // the last answer for a shape: the board asks again with every picture
/** An outline with its line `by` points wider, half on either side; below 0 thinner. What would vanish stays as it is. */
export function thicken(s, by, level = 0) {
  const o = thicker.get(s); if (o?.by === by && o.level === level) return o.l; if (Math.abs(by) < .02) return s;
  const edge = s.loops.map(q => ({ m: by > 0 ? 'pen' : 'erase', w: Math.abs(by), p: [...q.p, ...q.p.slice(0, 3)].map((v, i) => i % 3 === 2 ? 1 : v) })), r = outline(by > 0 ? [s, ...edge] : [s], level, by > 0 ? null : edge);
  const l = r?.length ? { ...s, loops: r.flatMap(q => q.loops), ...(s.w && { w: +Math.max(.3, s.w + by).toFixed(2) }) } : s; thicker.set(s, { by, level, l }); return l;
}
/** Takes an eraser stroke out of the items. What it does not touch stays as it is; a stroke it cuts becomes an outline. */
export function erase(items, cut, level = 0) {
  const b = box(cut), out = [];
  for (const s of items) {
    if (s.m === 'copy') { const was = clean(s.items, s.mask) ? s.items.filter(q => q.m !== 'snap') : flat(s.items, s.mask, level), now = erase(was, shift(cut, -s.x, -s.y), level); if (now.length === was.length && now.every((q, i) => q === was[i])) out.push(s); else if (now.length) out.push({ ...s, items: now, mask: null, edited: 1 }); continue; }
    if (!meet(box(s), b)) { out.push(s); continue; }
    const l = outline([s], level, cut); if (!l) out.push(s); else out.push(...l.map(q => ({ ...q, ...(s.w && { w: s.w }) })));
  }
  return out;
}
/** Everything as outlines; strokes that touch become one. Copies stay copies. */
export function toShapes(items, mask, level = 0) {
  const l = flat(items, mask, level), own = l.filter(s => s.m !== 'copy' && !s.no), strokes = own.some(s => s.m !== 'shape'), w = own.find(s => s.w)?.w;
  return [...l.filter(s => s.no), ...l.filter(s => s.m === 'copy').map(s => ({ ...s, items: toShapes(s.items, s.mask, level), mask: null })), ...(strokes ? outline(own, level).map(s => ({ ...s, ...(w && { w }) })) : own.map(s => ({ ...s, loops: s.loops.map(o => { if (o.nodes && (o.ex || o.nl === level)) return o; const N = fitLoop(o.p, .12); return N ? { closed: 1, nodes: N, nl: level, p: curve(N, true) } : o; }) })))];
}
export const onlyShapes = (items, mask) => !mask && items.every(s => s.m === 'snap' || s.no || (s.m === 'shape' && s.loops.every(l => l.nodes)) || (s.m === 'copy' && onlyShapes(s.items, s.mask)));

/** Mirrors a stroke or an outline, in place. side: 'h' swaps left and right around x = c, 'v' top and bottom around y = c */
export function mirror(o, side, c) {
  const k = side === 'h' ? 0 : 1, turn = side === 'h' ? a => 180 - a : a => -a;
  o.p = o.p.map((v, i) => i % 3 === k ? 2 * c - v : v);
  if (o.nodes) o.nodes = o.nodes.map(q => q.map((v, i) => i === k ? 2 * c - v : (i === 4 + k || i === 6 + k) && v != null ? -v : v));
  if (o.br) { if (o.fl) delete o.fl; else o.fl = 1; }       // the grain of a brush is turned over with its line
  if (o.tl) o.tl = -o.tl;
  if (o.a != null) o.a = (turn(o.a) % 180 + 180) % 180; if (o.turn) o.turn = o.turn.map((v, i) => i % 2 ? turn(v) : v); if (o.lean) o.lean = o.lean.map((v, i) => i % 3 === 1 ? turn(v) : v); return o;
}

/** Turns a stroke or an outline around x, y, in place. deg goes the way a clock does */
export function rotate(o, deg, x, y) {
  const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), spin = (l, i, x, y) => { const u = l[i] - x, v = l[i + 1] - y; l[i] = x + u * c - v * s; l[i + 1] = y + u * s + v * c; };
  o.p = [...o.p]; for (let i = 0; i < o.p.length; i += 3) spin(o.p, i, x, y);
  if (o.nodes) o.nodes = o.nodes.map(q => { q = [...q]; spin(q, 0, x, y); for (const i of [4, 6]) if (q[i] != null) spin(q, i, 0, 0); return q; });
  if (o.a != null || o.m === 'reed') o.a = +((((o.a ?? 60) - deg) % 180 + 180) % 180).toFixed(2); if (o.turn) o.turn = o.turn.map((v, i) => i % 2 ? v - deg : v); if (o.lean) o.lean = o.lean.map((v, i) => i % 3 === 1 ? v + deg : v); return o;      // the nib turns with its line
}

// ---------- the knife ----------
const settled = (N, closed) => N.map((q, i) => { const h = q[3] ? [] : handles(N, i, closed); return [0, 1, 2, 3, 4, 5, 6, 7].map(k => q[k] ?? h[k - 4] ?? null); });      // automatic handles lean on the points beside them, so they are written down before a point goes in
/** Where the line through a and b meets a path: { i, t, s: how far along the knife, up: which way it crosses, x, y }. A closed path is always met an even number of times. */
function crossings(N, a, b, closed) {
  const x = b[0] - a[0], y = b[1] - a[1], z = x * x + y * y, out = [], up = q => x * (q[1] - a[1]) - y * (q[0] - a[0]) >= 0;
  for (let i = 0; i < N.length - 1; i++) {
    const P = segment(N, i, closed); let was = up(P[0]);
    for (let k = 1; k <= 24; k++) { const now = up(k < 24 ? bezier(P, k / 24) : P[3]); if (now === was) continue; let lo = (k - 1) / 24, hi = k / 24; for (let r = 0; r < 24; r++) { const m = (lo + hi) / 2; if (up(bezier(P, m)) === was) lo = m; else hi = m; } const q = bezier(P, hi); out.push({ i, t: hi, up: now, s: ((q[0] - a[0]) * x + (q[1] - a[1]) * y) / z, x: q[0], y: q[1] }); was = now; }
  } return out;
}
const reached = l => l.filter(c => c.s >= 0 && c.s <= 1);
function pointsIn(N, hits, closed) {                        // a point at each crossing, kept in c.q; the path keeps its shape
  let last = null; for (const c of [...hits].sort((p, q) => q.i - p.i || q.t - p.t)) {
    const A = N[c.i], B = N[c.i + 1], t = last?.i === c.i ? c.t / last.t : c.t; last = c;
    if (A[3] && A[6] == null && B[3] && B[4] == null) N.splice(c.i + 1, 0, [c.x, c.y, A[2] + (B[2] - A[2]) * t, 1, null, null, null, null]); else splitLine(N, c.i, t, closed); c.q = N[c.i + 1];
  } return N;
}
/** New points where the knife a-b crosses, and nothing else. -> { item, marks } or null */
export function score(s, nodesOf, level, a, b) {
  const marks = [], one = o => { const N = settled(nodesOf(o, level), o.closed), c = N.length > 1 ? reached(crossings(N, a, b, o.closed)) : []; if (!c.length) return o; marks.push(...c); pointsIn(N, c, o.closed); if (o.closed) N[N.length - 1] = [...N[0]]; return { ...o, nodes: N, nl: level, p: curve(N, o.closed, o.vw) }; };
  const item = s.loops ? { ...s, loops: s.loops.map(one) } : one(s); return marks.length ? { items: [item], marks, cuts: [] } : null;
}
/** Cuts one filled shape along a-b wherever the knife goes in at one edge and out at another; every piece is closed along the cut. */
export function slice(s, nodesOf, level, a, b) {
  const z = s.loops.map(l => area(l.p)), top = z.reduce((m, v, i) => Math.abs(v) > Math.abs(z[m]) ? i : m, 0), way = Math.sign(z[top]);
  const rings = s.loops.map((l, i) => { const N = settled(nodesOf(l, level), true); return i !== top && z[i] * way > 0 ? N.reverse().map(q => [...q.slice(0, 4), q[6], q[7], q[4], q[5]]) : N; });      // holes run the other way round, so a cut always joins an edge going in to one coming out
  const all = rings.flatMap((N, r) => crossings(N, a, b, true).map(c => ({ ...c, r }))).sort((p, q) => p.s - q.s), pairs = [];
  for (let k = 0; k + 1 < all.length; k += 2) { const p = all[k], q = all[k + 1]; if (p.s >= 0 && q.s <= 1 && p.up !== q.up && Math.hypot(p.x - q.x, p.y - q.y) > .3) pairs.push([p, q]); }
  const marks = reached(all); if (!pairs.length) return marks.length ? { items: null, marks, cuts: [] } : null;
  const cut = new Set(pairs.flat()), next = new Map(), fresh = new Set(), out = [];
  rings.forEach((N, r) => { const c = [...cut].filter(c => c.r === r); if (!c.length) { out.push(s.loops[r]); return; } pointsIn(N, c, true); N.pop(); N.forEach((q, i) => next.set(q, N[(i + 1) % N.length])); });
  const holes = new Set(out.filter(l => l !== s.loops[top]));
  for (const [p, q] of pairs) {                             // come in on one side of the cut, go straight across and leave by the other
    const A = p.q, B = q.q, C = [...A], D = [...B]; for (const o of [A, B, C, D]) { o[3] = 1; fresh.add(o); } A[6] = A[7] = B[6] = B[7] = C[4] = C[5] = D[4] = D[5] = null;
    next.set(C, next.get(A)); next.set(D, next.get(B)); next.set(A, D); next.set(B, C);
  }
  const seen = new Set(); for (const start of next.keys()) {
    const N = []; for (let q = start; !seen.has(q); q = next.get(q)) { seen.add(q); const o = N.at(-1); if (o && (fresh.has(q) || fresh.has(o.of)) && Math.hypot(o[0] - q[0], o[1] - q[1]) < .05) { o[3] = 1; o[6] = q[6]; o[7] = q[7]; } else N.push(Object.assign([...q], { of: q })); }      // the knife went through a point: one is enough
    if (N.length < 2) continue; const nodes = N.map(q => [...q]); nodes.push([...nodes[0]]); const l = { closed: 1, nodes, nl: level, ...(s.loops.some(o => o.ex) && { ex: 1 }), p: curve(nodes, true) }, k = area(l.p); if (Math.abs(k) < .05) continue; out.push(l); if (k * way < 0) holes.add(l);
  }
  const items = out.filter(l => !holes.has(l)).map(l => ({ ...s, loops: [l] })).sort((p, q) => Math.abs(area(p.loops[0].p)) - Math.abs(area(q.loops[0].p)));
  for (const h of holes) { const n = h.p.length / 3, most = o => { let k = 0; for (let i = 0; i < n; i++) if (inside(o.loops[0].p, h.p[i * 3], h.p[i * 3 + 1])) k++; return k > n / 2; }; (items.find(most) || items.at(-1)).loops.push(h); }      // by most of its points: one may lie on the cut
  return { items, marks, cuts: pairs };
}
// s.turn and s.lean, read as shares of the line: the stretch of them that belongs to each piece
function shares(t, k, spans) {
  const T = t.at(-k) || 1, out = []; let from = 0; const at = d => { let j = k; while (j < t.length - k && t[j] < d) j += k; if (t.length <= k) return t.slice(1); const m = Math.max(0, Math.min(1, (d - t[j - k]) / ((t[j] - t[j - k]) || 1))); return t.slice(j + 1, j + k).map((v, i) => t[j - k + 1 + i] + (v - t[j - k + 1 + i]) * m); };
  for (const [a, b] of spans) { out.push(from, ...at(a * T)); for (let j = 0; j < t.length; j += k) if (t[j] > a * T && t[j] < b * T) out.push(from + t[j] - a * T, ...t.slice(j + 1, j + k)); from += (b - a) * T; out.push(from, ...at(b * T)); } return out;
}
/** Splits a line where the knife a-b crosses it. The pieces are still lines, with the width, nib and brush they had. */
export function divide(s, nodesOf, level, a, b) {
  const N = settled(nodesOf(s, level)), n = N.length, far = c => [N[0], N[n - 1]].every(q => Math.hypot(q[0] - c.x, q[1] - c.y) > .3); if (n < 2) return null;
  const ring = n > 3 && Math.hypot(N[0][0] - N[n - 1][0], N[0][1] - N[n - 1][1]) < .01, marks = reached(crossings(N, a, b)).filter(c => ring || far(c)); if (!marks.length) return null;
  pointsIn(N, marks); if (s.vw) for (const { q } of marks) { let d = 1e9; for (let i = 0; i < s.p.length; i += 3) { const h = Math.hypot(s.p[i] - q[0], s.p[i + 1] - q[1]); if (h < d) { d = h; q[2] = s.p[i + 2]; } } }
  const at = [0]; for (let i = 0; i < N.length - 1; i++) { const P = segment(N, i); let l = 0, u = P[0]; for (let k = 1; k <= 24; k++) { const v = bezier(P, k / 24); l += Math.hypot(v[0] - u[0], v[1] - u[1]); u = v; } at.push(at[i] + l); }
  const ends = [0, ...marks.map(c => N.indexOf(c.q)).sort((p, q) => p - q), N.length - 1], runs = ends.slice(1).map((e, i) => ({ M: N.slice(ends[i], e + 1).map(q => [...q]), spans: [[at[ends[i]] / at.at(-1), at[e] / at.at(-1)]] }));
  if (ring) { const z = runs.pop(), f = runs.shift() || null, [q, ...rest] = f.M; const m = z.M.at(-1); q[4] = m[4]; q[5] = m[5]; runs.push({ M: [...z.M.slice(0, -1), q, ...rest], spans: [...z.spans, ...f.spans] }); if (runs.length === 1) runs[0].M.at(-1)[0] += .02; }      // the seam is no cut; cut once, the ring is open, so its ends may not be one point
  const share = s.wp && glide([0, .25, .5, .75, 1], s.wp);
  return { marks, cuts: [], items: runs.map(({ M, spans }) => {
    const A = M[0], Z = M.at(-1), L = spans.reduce((l, [p, q]) => l + q - p, 0), o = { ...s, nodes: M, nl: level }; A[3] = Z[3] = 1; A[4] = A[5] = Z[6] = Z[7] = null;
    if (s.turn) o.turn = shares(s.turn, 2, spans); if (s.lean) o.lean = shares(s.lean, 3, spans); if (share) o.wp = [0, .25, .5, .75, 1].map(k => { let d = k * L; for (const [p, q] of spans) { if (d <= q - p + 1e-9) return share(p + d); d -= q - p; } return share(spans.at(-1)[1]); });
    o.p = curve(M, false, s.vw); return o;
  }) };
}
