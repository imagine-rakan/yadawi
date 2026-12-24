// Pieces of a drawing as things of their own: cutting, moving, mirroring, and turning strokes into outlines.
// A drawing is a list of items: pen and reed strokes, shapes (closed outlines), copies of another cell's body, and, from older
// drawings, moves and eraser strokes that act on everything before them. flat() works those last two into the items.
import { outlines, Q } from './trace.js';
import { fitLoop, curve } from './simplify.js';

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
  if (cut) { g.setTransform(R, 0, 0, R, -x, -y); paint(g, [cut], null, 0); const was = n; [a, n] = read(); if (was - n < R * R * .12) return null; }
  return shapesOf(loopsFrom(a, w, h, x, y, R).map(s => { const N = fitLoop(s.p, .1); return N ? { closed: 1, nodes: N, nl: level, p: curve(N, true) } : s; }));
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
  if (o.a != null) o.a = (turn(o.a) % 180 + 180) % 180; if (o.turn) o.turn = o.turn.map((v, i) => i % 2 ? turn(v) : v); if (o.lean) o.lean = o.lean.map((v, i) => i % 3 === 1 ? turn(v) : v); return o;
}
