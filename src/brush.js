// The brushes beyond the round pen and the reed. A brush line is a pen line with a brush name (br), so its points are edited like any other;
// only its look differs. Everything is laid out along the length of the line, so thinning the points does not change the look. sd: makes two lines differ. fl: the line was mirrored, so its sides are too.
import { glide } from './simplify.js';
const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const rand = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
const noise = (x, k) => { const i = Math.floor(x), t = smooth(x - i); return rand(i, k) * (1 - t) + rand(i + 1, k) * t; };      // 0 to 1, changing slowly

/** the line walked in even steps -> {q: [x, y, across x, across y, half width, length so far], L} */
function track(s) {
  const p = s.p, n = p.length / 3, l = [], at = i => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], mid = (a, b) => a.map((v, i) => (v + b[i]) / 2), step = Math.max(.4, s.w * .09);
  for (let i = 0; i < n; i++) { const a = i ? mid(at(i - 1), at(i)) : at(0), c = at(i), b = i < n - 1 ? mid(c, at(i + 1)) : c; for (let k = i ? 1 : 0; k <= 4; k++) { const t = k / 4, m = 1 - t; l.push(a.map((v, j) => m * m * v + 2 * m * t * c[j] + t * t * b[j])); } }
  const q = [[...l[0], 0]]; let d = 0, next = step;
  for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i], h = Math.hypot(b[0] - a[0], b[1] - a[1]); while (h && next <= d + h) { const t = (next - d) / h; q.push([...a.map((v, j) => v + (b[j] - v) * t), next]); next += step; } d += h; }
  if (d - q.at(-1)[3] > step * .3) q.push([...l.at(-1), d]);
  return { L: d, step, q: q.map((c, i) => { const a = q[Math.max(0, i - 2)], b = q[Math.min(q.length - 1, i + 2)], x = b[0] - a[0], y = b[1] - a[1], h = (Math.hypot(x, y) || 1) * (s.fl ? -1 : 1); return [c[0], c[1], -y / h, x / h, c[2] * s.w / 2, c[3]]; }) };
}
// Quads that all turn the same way, so that a band crossing itself stays filled
function quad(g, a, b) {
  const p = [a[0] + a[2], a[1] + a[3], b[0] + b[2], b[1] + b[3], b[0] - b[2], b[1] - b[3], a[0] - a[2], a[1] - a[3]]; let z = 0; for (let i = 0, j = 6; i < 8; j = i, i += 2) z += p[j] * p[i + 1] - p[i] * p[j + 1];
  for (let k = 0; k < 4; k++) { const i = (z < 0 ? 3 - k : k) * 2; k ? g.lineTo(p[i], p[i + 1]) : g.moveTo(p[i], p[i + 1]); } g.closePath();
}
const ball = (g, x, y, r) => { g.moveTo(x + r, y); g.arc(x, y, r, 0, 2 * Math.PI); };
// Ink laid in many small paths: one long path that overlaps itself takes the canvas many times longer to fill
function inkwell() { const l = [new Path2D()]; let n = 0; return { l, next() { if (++n % 16 === 0) l.push(new Path2D()); return l.at(-1); } }; }
/** a band beside the line. f(point) -> [how far from its middle, half its width]; a width of 0 is a gap */
function band(g, T, f) {
  let was = null; const end = o => o && ball(g.next(), o[0], o[1], o[4]);
  for (const c of T.q) { const [off, h] = f(c), o = h > 0 ? [c[0] + c[2] * off, c[1] + c[3] * off, c[2] * h, c[3] * h, h] : null; if (o && was) { const p = g.next(); quad(p, was, o); ball(p, o[0], o[1], o[4] * .98); } else end(o || was); was = o; } end(was);
}
const LAY = {
  taper(g, T, w) { const a = Math.min(T.L * .45, w * 4); band(g, T, c => [0, c[4] * (.14 + .86 * smooth(Math.min(c[5], T.L - c[5]) / a))]); },
  thread(g, T, w, k) {
    const a = Math.min(T.L * .4, w * 2.5); for (let i = 0; i < 4; i++) band(g, T, c => [c[4] * .86 * (.2 + .8 * smooth(Math.min(c[5], T.L - c[5]) / a)) * Math.sin(c[5] / (w * (1.15 + .13 * i)) + i * Math.PI / 2 + k), Math.max(.38, c[4] * .13)]);
  },
  dry(g, T, w, k) {
    for (let i = 0; i < 8; i++) { const lane = (i / 7 * 2 - 1) * .86, dies = .55 + .6 * rand(i, k), from = w * .25 * rand(i, k + 5); band(g, T, c => { const t = c[5] / T.L, wear = smooth((t - .12) / .7), n = noise(c[5] / (w * .55), i * 7 + k); if (c[5] < from || t > dies || (n < .42 * wear && t > .3)) return [0, 0]; return [c[4] * lane, Math.max(.34, c[4] * (.15 - .085 * wear * (.4 + n)))]; }); }
  },
  rough(g, T, w, k) { band(g, T, c => { const u = c[5] / (w * .16), a = noise(u, k) * .26, b = noise(u, k + 40) * .26; return [c[4] * (a - b) / 2, c[4] * (1 - (a + b) / 2)]; }); },
  beads(g, T, w) { const gap = w * 1.16; let next = 0; for (const c of T.q) if (c[5] >= next - T.step / 2) { ball(g.next(), c[0], c[1], c[4] * .94); next += gap; } },
};
// Lines within the line: the whole width, then what is taken out of it, then what is put back
const RINGS = { hollow: [1, .6], stripe: [1, .64, .26] };
export const BRUSHES = [...Object.keys(LAY), ...Object.keys(RINGS)];

// ---------- lines whose width the person set by hand ----------
// s.vw marks them, so that every line drawn before keeps its look. s.wp: the width at five even steps along the line, as shares of the whole. s.lc, s.le: its first end and, when it differs, its last.
/** 'round' or a cut, for the first end and the last */
export const endsOf = s => { const a = s.lc || (s.m === 'reed' ? 'butt' : 'round'); return [a, s.le || a]; };
const shaped = new WeakMap();
export function profiled(s) {                               // the points with the five steps worked in
  const p = s.p, sig = s.wp.join(), o = shaped.get(p); if (o?.sig === sig) return o.p;
  const at = [0]; for (let i = 3; i < p.length; i += 3) at.push(at.at(-1) + Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2])); const L = at.at(-1); if (L < s.w * .5) return p;      // a dot stays a dot
  const f = glide([0, .25, .5, .75, 1], s.wp), q = p.map((v, i) => i % 3 === 2 ? v * f(at[(i - 2) / 3] / L) : v); shaped.set(p, { sig, p: q }); return q;
}
// shortcut: the corners of these lines are round or sharp, a bevel is painted round; give it its own cut if someone asks
function line(g, T, s) {
  const q = T.q, L = q.at(-1)[5], p = s.p, n = p.length / 3, ring = n > 3 && Math.hypot(p[0] - p.at(-3), p[1] - p.at(-2)) < .01, [a, z] = ring || L < .01 ? ['round', 'round'] : endsOf(s); let was = null, side = 0;
  if (ring && (s.al === 'in' || s.al === 'out')) { let k = 0; for (let i = 0, j = q.length - 1; i < q.length; j = i++) k += q[j][0] * q[i][1] - q[i][0] * q[j][1]; side = (k > 0 ? 1 : -1) * (s.al === 'in' ? 1 : -1); }
  const o = q.map(c => { const h = Math.max(.12, c[4]); return [c[0] + c[2] * h * side, c[1] + c[3] * h * side, c[2] * h, c[3] * h, h, c[5]]; }), out = (c, k) => { const r = [...c]; r[0] += c[3] * k; r[1] -= c[2] * k; return r; };
  if (a === 'square') o.unshift(out(o[0], -1)); if (z === 'square') o.push(out(o.at(-1), 1));
  for (const c of o) { const d = g.next(); if (was) quad(d, was, c); if ((a === 'round' || c[5] >= c[4]) && (z === 'round' || L - c[5] >= c[4])) ball(d, c[0], c[1], c[4]); was = c; }      // no round join so near a cut end that it would stick out
  if (s.lj === 'miter' && !side) for (let i = 1; i < n - 2; i++) {      // a corner is a point written twice
    const x = p[i * 3], y = p[i * 3 + 1]; if (x !== p[i * 3 + 3] || y !== p[i * 3 + 4]) continue; const h = s.w * p[i * 3 + 2] / 2, u = [x - p[i * 3 - 3], y - p[i * 3 - 2]], v = [p[i * 3 + 6] - x, p[i * 3 + 7] - y], lu = Math.hypot(...u), lv = Math.hypot(...v); if (!lu || !lv) continue;
    const t = u[0] * v[1] - u[1] * v[0] > 0 ? -1 : 1, A = [-u[1] / lu * t, u[0] / lu * t], B = [-v[1] / lv * t, v[0] / lv * t], m = [A[0] + B[0], A[1] + B[1]], z2 = m[0] ** 2 + m[1] ** 2; if (z2 < .25) continue;      // too sharp: left round, as the canvas does at a limit of 4
    const d = g.next(), w = [[0, 0], A, [m[0] * 2 / z2, m[1] * 2 / z2], B].map(e => [x + e[0] * h, y + e[1] * h]); if (t > 0) w.reverse(); w.forEach((e, j) => j ? d.lineTo(...e) : d.moveTo(...e)); d.closePath();
  }
}
/** a round pen line with its own widths and ends */
export function handLine(g, s, col) { g.globalCompositeOperation = 'source-over'; g.fillStyle = col; for (const p of pathsOf(s)) g.fill(p); }

const laid = new WeakMap(), gR = document.createElement('canvas').getContext('2d');
function pathsOf(s) {                                        // kept until the line changes
  const p = s.p, sig = [s.br, s.w, s.sd, s.fl, s.lc, s.le, s.lj, s.al, p.length, p.at(-3), p.at(-2)].join(), o = laid.get(p); if (o?.sig === sig) return o.l;
  const g = inkwell(), T = track(s); if (T.L < s.w * .5 && !(s.vw && s.ex)) ball(g.next(), p[0], p[1], s.w * p[2] / 2); else if (!s.br) line(g, T, s); else LAY[s.br](g, T, s.w, s.sd || 1); laid.set(p, { sig, l: g.l }); return g.l;
}
/** plain(g, s, colour) draws the round pen line */
export function brushStroke(g, s, col, plain) {
  g.globalCompositeOperation = 'source-over'; g.fillStyle = col; if (LAY[s.br]) { for (const p of pathsOf(s)) g.fill(p); return; }
  const m = g.getTransform(), b = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < s.p.length; i += 3) { const x = s.p[i] * m.a + m.e, y = s.p[i + 1] * m.d + m.f, r = s.w * s.p[i + 2] / 2 * m.a + 2; b[0] = Math.min(b[0], x - r); b[1] = Math.min(b[1], y - r); b[2] = Math.max(b[2], x + r); b[3] = Math.max(b[3], y + r); }
  const x = Math.max(0, Math.floor(b[0])), y = Math.max(0, Math.floor(b[1])), w = Math.min(g.canvas.width, Math.ceil(b[2])) - x, h = Math.min(g.canvas.height, Math.ceil(b[3])) - y; if (w < 1 || h < 1) return;      // only what is in sight, on a canvas of its own
  const c = gR.canvas; if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); } gR.setTransform(1, 0, 0, 1, 0, 0); gR.clearRect(0, 0, w, h); gR.setTransform(m.a, 0, 0, m.d, m.e - x, m.f - y);
  RINGS[s.br].forEach((k, i) => plain(gR, { m: i % 2 ? 'erase' : 'pen', w: s.w * k, p: s.p }, col));
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(c, 0, 0, w, h, x, y, w, h); g.restore();
}
