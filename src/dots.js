// Which dots and marks a letter carries, and where they sit on its model. A letter is a bare body; what it carries comes from drawings of their own: one
// dot, two, three, and for the other languages the hamza, the small tah, the ring and so on. Two dots one above the other, and four, are made of single ones.
const KINDS = [
  [1, 'بجخذزضظغفنڧڬݢۏڊڢږښږښڼݨ'], [2, 'تقيةڃڌڍڱۊۃٺٻڄڳېټٸ'], [3, 'ثشڠڤڨڭڽڎڏژڅݣپچٽڥۋ'], [4, 'ٿڀڇڙڦ'], ['h', 'أإؤئۀۂۓځٵٶٷٸ'], ['m', 'آ'], ['k', 'كڭڬ'], ['g', 'گڳڱ'], ['t', 'ٹڈڑڻݨ'], ['o', 'ټډړڼګؠۄ'], ['v', 'ڵۆێڕ'], ['^', 'ۉ'],
  ['u', 'ۇٷ'], ['i', 'ۈ'], ['w', 'ٲٳ'], ['s', 'ٱ'],
];
const N = new Map(); for (const [n, l] of KINDS) for (const c of l) N.set(c, [...(N.get(c) || []), n]);
const RING = 'ټډړڼګؠۄ';                                      // letters with a small ring, which touches the body in all but the last
export const outlines = path => path.match(/M[^Z]*Z/g).map(d => { const v = d.match(/-?[\d.]+ -?[\d.]+/g).map(q => q.split(' ').map(Number)), X = v.map(q => q[0]), Y = v.map(q => q[1]); return { d, b: [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)] }; });
/** the ring of a letter on its model, apart from the rest, which it would melt into as pixels -> {ring, rest: paths, b: box} or null */
export function ringOf(t, path) {
  if (![...t].some(c => RING.includes(c))) return null; const l = outlines(path);
  for (const o of l) { const w = o.b[2] - o.b[0], h = o.b[3] - o.b[1], i = w > 9 && w < 16 && h > 13 && h < 20 && l.find(q => q !== o && q.b[0] > o.b[0] && q.b[1] > o.b[1] && q.b[2] < o.b[2] && q.b[3] < o.b[3]); if (i) return { ring: o.d + i.d, rest: l.filter(q => q !== o && q !== i).map(q => q.d).join(''), b: o.b }; }
  return null;
}
const END = (i, l, f) => i === l.length - 1 && f !== 'ini' && f !== 'med';
export const wants = (t, f) => [...t].flatMap((c, i, l) => {
  if (c === 'ی') return END(i, l, f) ? [] : [2];            // Persian yeh has dots only where it joins the next letter, and kaf its mark only where it ends
  const n = N.get(c) || []; return c === 'ێ' && !END(i, l, f) ? [...n, 2] : END(i, l, f) ? n : n.filter(k => k !== 'k');
});
// How big each is on the model: ink in dots, width, height in points
const SIZE = { h: [2.71, 19, 22], m: [3.12, 38, 12], k: [2.61, 21, 24], g: [2.22, 43, 19], t: [2.43, 23, 26], o: [1.4, 12, 16], v: [1.49, 16, 17], '^': [1.49, 16, 17], u: [1.89, 11, 27], i: [1.54, 9, 25], w: [3.41, 31, 24], s: [2.17, 22, 14] };
const miss = (n, k) => n === 'h' ? Math.min(Math.abs(k / 2.71 - 1), Math.abs(k / 3.44 - 1)) : Math.abs(k / (SIZE[n]?.[0] || n) - 1);      // a hamza that stands beside its letter is a larger one

const union = l => { let a = 0, x = 0, y = 0; const b = [1e9, 1e9, -1e9, -1e9]; for (const q of l) { a += q.a; x += q.x * q.a; y += q.y * q.a; b[0] = Math.min(b[0], q.b[0]); b[1] = Math.min(b[1], q.b[1]); b[2] = Math.max(b[2], q.b[2]); b[3] = Math.max(b[3], q.b[3]); } return { a, x: x / a, y: y / a, b, ring: l.length === 1 && l[0].ring }; };
/** blobs: [{a: area, x, y: middle, b: box, ring}] of everything on the model beside the body; unit: the area of one dot -> {slots: [{n, x, y, flip, touch}], whole: nothing else is left to draw} */
export function slotsOf(t, blobs, unit, f) {
  const n = blobs.length, sets = [], none = { slots: [], whole: false }; let need = wants(t, f).sort((a, b) => !!SIZE[a] - !!SIZE[b] || (SIZE[b]?.[0] || b) - (SIZE[a]?.[0] || a)); if (!need.length || !n || n > 12) return none;
  for (let m = 1; m < 1 << n; m++) { const u = union(blobs.filter((_, i) => m >> i & 1)); u.m = m; u.k = u.a / unit; u.w = u.b[2] - u.b[0]; u.h = u.b[3] - u.b[1]; u.d = Math.hypot(u.w, u.h) / Math.sqrt(unit); if (u.k < 4.8 && u.d < 6.5) sets.push(u); }
  let best = null; const search = () => (function go(i, used, l, cost) {
    if (best && cost >= best.cost) return; if (i === need.length) { best = { l, cost, used }; return; }
    for (const u of sets) if (!(u.m & used) && miss(need[i], u.k) < .22 && (need[i] === 'o') === !!u.ring) go(i + 1, used | u.m, [...l, u], cost + miss(need[i], u.k) * 4 + (SIZE[need[i]] ? (Math.abs(u.w - SIZE[need[i]][1]) + Math.abs(u.h - SIZE[need[i]][2])) / 10 : u.d / need[i]));
  })(0, 0, [], 0);
  search(); if (!best && need.length > 1) for (const l of need.map((_, i) => need.filter((_, j) => j !== i))) { const was = best; need = l; search(); if (best !== was) break; }      // the model itself lacks one of them
  if (!best) return none;
  const r = Math.sqrt(unit) * .66, slots = best.l.flatMap((u, i) => {
    const b = u.b, x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2, w = u.w, h = u.h, k = need[i];
    if (k === 2 && h > 1.3 * w) return [{ n: 1, x, y: b[1] + r }, { n: 1, x, y: b[3] - r }];
    if (k === 4) return [[0, 0], [1, 0], [0, 1], [1, 1]].map(([p, q]) => ({ n: 1, x: p ? b[2] - r : b[0] + r, y: q ? b[3] - r : b[1] + r }));
    if (k === '^') return [{ n: 'v', x, y, flip: 1 }];
    return [{ n: k, x, y, ...(k === 3 && u.y < y - .02 * h && { flip: 1 }), ...(k === 'o' && !t.includes('ؠ') && { touch: 1 }) }];      // three dots point up, or down when two of them are on top
  });
  return { slots, whole: best.used === (1 << n) - 1 };
}

// ---------- the model taken apart ----------
// Worked out from the outlines themselves; reading it back from pixels took some twenty milliseconds a letter, and there are nine hundred.
function polygon(d) {
  const p = []; let x = 0, y = 0;
  for (const [, c, v] of d.matchAll(/([MLHVQ])([^MLHVQZ]*)/g)) {
    const n = (v.match(/-?[\d.]+/g) || []).map(Number);
    if (c === 'H') p.push([x = n[0], y]); else if (c === 'V') p.push([x, y = n[0]]);
    else if (c === 'Q') for (let i = 0; i + 3 < n.length; i += 4) { const [a, b, e, f] = n.slice(i, i + 4); for (let k = 1; k <= 5; k++) { const t = k / 5, u = 1 - t; p.push([u * u * x + 2 * u * t * a + t * t * e, u * u * y + 2 * u * t * b + t * t * f]); } x = e; y = f; }
    else for (let i = 0; i + 1 < n.length; i += 2) p.push([x = n[i], y = n[i + 1]]);
  }
  const l = []; p.forEach((a, i) => { const b = p[(i + 1) % p.length], k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2)); for (let j = 0; j < k; j++) l.push([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k]); }); return l;
}
const inside = (x, y, p) => { let on = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) on = !on; return on; };
/** the separate pieces of a glyph -> [{a: area, x, y, b: box, p: points along its edges}] */
export function piecesOf(path) {
  const l = path.match(/M[^Z]*Z/g).map(d => {
    const p = polygon(d); let a = 0, x = 0, y = 0; const b = [1e9, 1e9, -1e9, -1e9]; p.forEach((q, i) => { const r = p[(i + 1) % p.length], k = q[0] * r[1] - r[0] * q[1]; a += k; x += (q[0] + r[0]) * k; y += (q[1] + r[1]) * k; b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[0]); b[3] = Math.max(b[3], q[1]); });
    return { p, a: a / 2, x: x / 3 / a, y: y / 3 / a, b };
  }).filter(q => q.a), set = l.map((_, i) => i), top = i => set[i] === i ? i : top(set[i]);
  for (let i = 0; i < l.length; i++) for (let j = 0; j < l.length; j++) { const u = l[i], v = l[j]; if (i !== j && u.b[0] < v.b[2] && v.b[0] < u.b[2] && u.b[1] < v.b[3] && v.b[1] < u.b[3] && top(i) !== top(j) && u.p.some(q => inside(q[0], q[1], v.p))) set[top(i)] = top(j); }
  const groups = new Map(); l.forEach((q, i) => { const k = top(i); groups.has(k) ? groups.get(k).push(q) : groups.set(k, [q]); });
  return [...groups.values()].map(g => { const big = g.reduce((m, q) => Math.abs(q.a) > Math.abs(m.a) ? q : m), s = Math.sign(big.a), a = g.reduce((n, q) => n + q.a * s, 0); return { a, x: g.reduce((n, q) => n + q.x * q.a * s, 0) / a, y: g.reduce((n, q) => n + q.y * q.a * s, 0) / a, b: big.b.map((v, i) => Math[i < 2 ? 'min' : 'max'](...g.map(q => q.b[i]))), p: g.flatMap(q => q.p) }; }).filter(q => q.a > 2).sort((p, q) => p.b[1] - q.b[1]);
}
