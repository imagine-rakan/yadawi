import T from './template.json';
import { Q, traceCell, outlines, joinWidths, joinShapes } from './trace.js';
import { buildFont } from './font.js';
import { Reader } from './read.js';
import { pack, unpack, isBackup } from './backup.js';
import { simplify, fewer, thin, curve, handles, segment, bezier, relax, soften, tolerance } from './simplify.js';

const $ = id => document.getElementById(id), on = (e, t, f, o) => e.addEventListener(t, f, o);
const el = (tag, p = {}, ...kids) => { const e = Object.assign(document.createElement(tag), p); e.append(...kids); return e; };
const byId = new Map(T.cells.map(c => [c.id, c]));
// Glyphs people add themselves: one character, a whole word that becomes one glyph, a shape of their own, or a blank of a set width
const own = []; try { own.push(...JSON.parse(localStorage.getItem('khat-own') || '[]')); } catch { /* storage is off */ }
const saveOwn = () => { try { localStorage.setItem('khat-own', JSON.stringify(own)); } catch { /* storage is off */ } };
function cellOf(o) { const base = T.cells[0], w = [...o.t].length > 1 ? 337.95 : 168.97, b = [...o.t].length > 1 ? 60 : 50; return { id: o.id, k: 'own', t: o.t, f: 'iso', n: o.n, blank: o.blank, adv: o.adv, p: 0, w, base: base.base, path: '', l0: b - 3.4, r0: w - b + 3.4, b0: b, b1: w - b, red: [], num: [] }; }
for (const o of own) { const c = cellOf(o); T.cells.push(c); byId.set(c.id, c); }
const GROUPS = [['letter', 'الحروف'], ['lig', 'التراكيب'], ['swash', 'السواش'], ['digit', 'الأرقام'], ['sign', 'الترقيم والرموز'], ['mark', 'التشكيل'], ['own', 'محارفي']];
const FORM = { iso: 'منفصل', ini: 'أول الكلمة', med: 'وسط الكلمة', fin: 'آخر الكلمة' };
const title = c => c.n || (c.k === 'lig' ? c.t : T.names[c.t] || c.t);
const sub = c => c.n ? '' : (c.k === 'swash' ? 'سواش، ' : '') + FORM[c.f];

// ---------- day and night ----------
const DAY = { ink: '#12141a', rgb: [18, 20, 26], join: '#1558e0', dash: '#d6dce3', rule: '#e1e4e9', ext: '#e6e8ec', model: '#cfd2d8', band: '#bcd5ff', mate: '#4a5264', grey: '#b9bfca' };
const NIGHT = { ink: '#f3f5fa', rgb: [243, 245, 250], join: '#4d8dff', dash: '#3a4050', rule: '#2e3340', ext: '#2c3240', model: '#4b5266', band: '#213a6e', mate: '#a9b1c4', grey: '#4d5466' };
const root = document.documentElement; let K = root.dataset.theme === 'dark' ? NIGHT : DAY;
function theme(v, keep) {
  root.dataset.theme = v; K = v === 'dark' ? NIGHT : DAY; masks = new WeakMap(); $('theme').setAttribute('aria-pressed', v === 'dark'); $('theme').title = $('theme').ariaLabel = v === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي';
  if (keep) try { localStorage.setItem('khat-theme', v); } catch { /* storage is off */ } $('from').dataset.key = ''; tiles(); fit(); nibInfo();
}
on($('theme'), 'click', () => theme(root.dataset.theme === 'dark' ? 'light' : 'dark', true));
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => { let own; try { own = localStorage.getItem('khat-theme'); } catch { /* storage is off */ } if (!own) theme(e.matches ? 'dark' : 'light'); });

// ---------- what has been drawn: id -> {strokes, redo, mask} ----------
const work = new Map(), traced = new Map();
const get = id => { if (!work.has(id)) work.set(id, { strokes: [], redo: [], mask: null }); return work.get(id); };
const has = id => { const w = work.get(id); return !!w && (w.strokes.some(s => !['erase', 'move', 'snap'].includes(s.m)) || !!w.mask); };

let masks = new WeakMap();
const softs = new WeakMap(), lines = new WeakMap();
function softMask(m, level) {                               // a little room around the crop, then a smoother edge
  let o = softs.get(m); if (o?.level === level) return o.m;
  const r = tolerance(level) * Q * .55, b = Math.ceil(r * 2), w = m.w + 2 * b, h = m.h + 2 * b, a = new Uint8Array(w * h); for (let y = 0; y < m.h; y++) a.set(m.a.subarray(y * m.w, (y + 1) * m.w), (y + b) * w + b);
  o = { level, m: { x: m.x - b, y: m.y - b, w, h, a: soften(a, w, h, r) } }; softs.set(m, o); return o.m;
}
function simpler(s, level) {
  if (!level || s.m === 'erase' || s === live?.s || (s.nodes && s.nl === level)) return s;
  const o = lines.get(s); if (o?.level === level && o.n === s.p.length && o.s.w === s.w) return o.s;
  const r = simplify(s.p, level, s.closed), q = { ...s, p: r.p }; lines.set(s, { level, n: s.p.length, s: q, knots: r.knots }); return q;
}
function maskCanvas(m, level) {                             // cropped alpha -> small canvas, made when first painted
  if (level) return maskCanvas(softMask(m, level));
  if (masks.has(m)) return masks.get(m);
  const c = el('canvas', { width: m.w, height: m.h }), x = c.getContext('2d'), d = x.createImageData(m.w, m.h);
  for (let i = 0; i < m.a.length; i++) d.data.set([...K.rgb, m.a[i]], i * 4);
  x.putImageData(d, 0, 0); masks.set(m, c); return c;
}
function crop(a, W, H) {
  let x0 = W, x1 = -1, y0 = H, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (a[y * W + x] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1, o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) o.set(a.subarray((y + y0) * W + x0, (y + y0) * W + x0 + w), y * w);
  return { x: x0, y: y0, w, h, a: o };
}

const store = (() => {
  const open = new Promise(r => {
    try { const q = indexedDB.open('khat-yadi', 1); q.onupgradeneeded = () => q.result.createObjectStore('cells'); q.onsuccess = () => r(q.result); q.onerror = () => r(null); } catch { r(null); }
  });
  const tx = async f => {
    const d = await open;
    try { f(d.transaction('cells', 'readwrite').objectStore('cells')); } catch { $('saved').textContent = 'هذا المتصفح لا يسمح بالحفظ التلقائي، فأنشئ خطك قبل إغلاق الصفحة.'; }
  };
  return {
    put: id => tx(s => {
      const w = work.get(id), m = w?.mask;
      if (!w || (!w.strokes.length && !m)) s.delete(id); else s.put({ strokes: w.strokes.filter(q => q.m !== 'snap'), simp: w.simp || 0, mask: m && { x: m.x, y: m.y, w: m.w, h: m.h, a: m.a } }, id);
    }),
    clear: () => tx(s => s.clear()),
    load: async () => {
      const d = await open; if (!d) return;
      await new Promise(r => {
        const q = d.transaction('cells').objectStore('cells').openCursor(); q.onerror = r;
        q.onsuccess = () => { const c = q.result; if (!c) return r(); if (byId.has(c.key) && !work.has(c.key)) work.set(c.key, { strokes: c.value.strokes || [], simp: c.value.simp || 0, redo: [], mask: c.value.mask || null }); c.continue(); };
      });
    },
  };
})();

// ---------- painting ----------
// s.lean lists [length so far, direction, how much longer the mark is than wide], again as shares of the whole length
function alongLean(s) {
  const p = s.p, t = s.lean, c = [0]; for (let i = 3; i < p.length; i += 3) c.push(c.at(-1) + Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2])); const L = c.at(-1) || 1, T = t.at(-3) || 1;
  return i => { const d = c[i] / L * T; let k = 0; while (k < t.length - 3 && t[k + 3] < d) k += 3; const j = Math.min(k + 3, t.length - 3), z = t[j] > t[k] ? Math.max(0, Math.min(1, (d - t[k]) / (t[j] - t[k]))) : 0, r = (t[k + 1] + (t[j + 1] - t[k + 1]) * z) * Math.PI / 180; return [Math.cos(r), Math.sin(r), t[k + 2] + (t[j + 2] - t[k + 2]) * z]; };
}
// Nib direction at each point. s.a is the angle chosen before writing; s.turn lists [length so far, angle] when the pen was
// rotated while writing. Lengths are read as shares of the whole, so the turn survives simplifying and point editing.
function nibAngles(s) {
  const unit = d => { const r = d * Math.PI / 180; return [Math.cos(r), -Math.sin(r)]; }, t = s.turn; if (!t || t.length < 4) { const u = unit(s.a ?? 60); return () => u; }
  const p = s.p, c = [0]; for (let i = 3; i < p.length; i += 3) c.push(c.at(-1) + Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2])); const L = c.at(-1) || 1, T = t.at(-2) || 1;
  return i => { const d = c[i] / L * T; let k = 2; while (k < t.length - 2 && t[k] < d) k += 2; const z = Math.max(0, Math.min(1, (d - t[k - 2]) / ((t[k] - t[k - 2]) || 1))); return unit(t[k - 1] + (t[k + 1] - t[k - 1]) * z); };
}
function stroke(g, s) {
  const p = s.p, n = p.length / 3, X = i => p[i * 3], Y = i => p[i * 3 + 1], F = i => p[i * 3 + 2] * s.w;
  const mid = (i, j) => [(X(i) + X(j)) / 2, (Y(i) + Y(j)) / 2];
  g.globalCompositeOperation = s.m === 'erase' ? 'destination-out' : 'source-over';
  g.fillStyle = g.strokeStyle = K.ink; g.lineCap = g.lineJoin = 'round';
  if (s.m === 'reed') {                                     // flat nib at the chosen angle; 60 degrees makes a fatha thin
    const q = [], dir = nibAngles(s);
    for (let i = 0; i < n; i++) {
      const a = i ? mid(i - 1, i) : [X(0), Y(0)], b = i < n - 1 ? mid(i, i + 1) : [X(i), Y(i)];
      for (let k = 0; k <= 6; k++) { const t = k / 6, m = 1 - t; q.push([m * m * a[0] + 2 * m * t * X(i) + t * t * b[0], m * m * a[1] + 2 * m * t * Y(i) + t * t * b[1], F(i) / 2, ...dir(i)]); }
    }
    g.lineWidth = Math.max(1, s.w * .16);
    for (let i = 0; i < q.length; i++) {
      const a = q[Math.max(0, i - 1)], b = q[i]; g.beginPath();
      g.moveTo(a[0] + a[3] * a[2], a[1] + a[4] * a[2]); g.lineTo(b[0] + b[3] * b[2], b[1] + b[4] * b[2]); g.lineTo(b[0] - b[3] * b[2], b[1] - b[4] * b[2]); g.lineTo(a[0] - a[3] * a[2], a[1] - a[4] * a[2]);
      g.closePath(); g.fill(); g.stroke();
    }
  } else if (s.lean) {                                      // a round pen laid on its side: the mark grows along the way it leans
    const at = alongLean(s), q = []; for (let i = 0; i < n; i++) { const a = i ? mid(i - 1, i) : [X(0), Y(0)], b = i < n - 1 ? mid(i, i + 1) : [X(i), Y(i)], [dx, dy, e] = at(i); for (let k = 0; k <= 4; k++) { const t = k / 4, m = 1 - t; q.push([m * m * a[0] + 2 * m * t * X(i) + t * t * b[0], m * m * a[1] + 2 * m * t * Y(i) + t * t * b[1], dx * e * s.w / 2, dy * e * s.w / 2, F(i)]); } }
    for (let i = 0; i < q.length; i++) { const a = q[Math.max(0, i - 1)], b = q[i]; g.lineWidth = b[4]; g.beginPath(); g.moveTo(a[0] + a[2], a[1] + a[3]); g.lineTo(b[0] + b[2], b[1] + b[3]); g.lineTo(b[0] - b[2], b[1] - b[3]); g.lineTo(a[0] - a[2], a[1] - a[3]); g.closePath(); g.fill(); g.stroke(); }
  } else if (n === 1) { g.beginPath(); g.arc(X(0), Y(0), F(0) / 2, 0, 7); g.fill(); }
  else for (let i = 0; i < n; i++) {
    g.beginPath(); g.lineWidth = F(i);
    if (i) g.moveTo(...mid(i - 1, i)); else g.moveTo(X(0), Y(0));
    if (i < n - 1) g.quadraticCurveTo(X(i), Y(i), ...mid(i, i + 1)); else g.lineTo(X(i), Y(i));
    g.stroke();
  }
  g.globalCompositeOperation = 'source-over';
}
const still = { x: 0, y: 0 };                               // where the sheet's corner sits on the canvas; moves only when the board is zoomed
function paintInk(g, k, w, o = still) {                                // k: pixels per point
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, g.canvas.width, g.canvas.height); if (!w) return;
  g.setTransform(k, 0, 0, k, o.x, o.y);
  paintItems(g, w.strokes, w.mask, w.simp || 0);
}
// a 'move' shifts everything drawn before it; a 'copy' holds the whole drawing of another cell
function paintItems(g, items, mask, level) {
  let x = 0, y = 0; for (const s of items) if (s.m === 'move') { x += s.x; y += s.y; }
  g.save(); g.translate(x, y); if (mask) { const m = level ? softMask(mask, level) : mask; g.drawImage(maskCanvas(m), m.x / Q, m.y / Q, m.w / Q, m.h / Q); }
  for (const s of items) {
    if (s.m === 'move') g.translate(-s.x, -s.y);
    else if (s.m === 'copy') { g.save(); g.translate(s.x, s.y); paintItems(g, s.items, s.mask, level); g.restore(); }
    else if (s.m === 'shape') {                             // an uploaded outline that was opened for editing
      g.fillStyle = K.ink; g.beginPath();
      for (const l of s.loops) { const p = simpler(l, level).p; g.moveTo(p[0], p[1]); for (let i = 3; i < p.length; i += 3) g.lineTo(p[i], p[i + 1]); g.closePath(); }
      g.fill('evenodd');
    } else if (s.p) stroke(g, simpler(s, level));
  }
  g.restore();
}
const paths = new Map(), P = d => { if (!paths.has(d)) paths.set(d, new Path2D(d)); return paths.get(d); };
function paintGuide(g, k, c, small, o = still) {
  const jy = c.base - T.join * T.S, e = 90 * T.S;
  const ln = (y, col, w, dash) => { g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.beginPath(); g.moveTo(0, y); g.lineTo(c.w, y); g.stroke(); g.setLineDash([]); };
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, g.canvas.width, g.canvas.height); g.setTransform(k, 0, 0, k, o.x, o.y);
  if (!small) { ln(c.base - 300 * T.S, K.dash, .5, [2.5, 2.5]); ln(c.base, K.rule, .6); }
  g.fillStyle = K.ext; if (c.circle) g.fill(P(c.circle));
  if (c.jr != null) g.fillRect(c.r0 - 2, c.base - e, c.jr - c.r0 + 2, e);
  if (c.jl != null) g.fillRect(c.jl, c.base - e, c.l0 + 2 - c.jl, e);
  g.fillStyle = K.model; g.fill(P(c.path));
  if (c.k === 'own' && (c.blank || !/[\ue000-\uf8ff]/.test(c.t))) { g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.direction = 'rtl'; const z = c.blank ? 20 : 78; g.font = `400 ${z}px "Segoe UI", "Geeza Pro", Tahoma, sans-serif`; const m = g.measureText(c.blank ? 'فارغ' : c.t).width, k = Math.min(1, c.w * .72 / m); g.font = g.font.replace(/[\d.]+px/, z * k + 'px'); g.fillText(c.blank ? 'فارغ' : c.t, c.w / 2, c.base); }
  if (small) return;
  if (join.on) {                                            // the shared join, where this letter will meet its neighbours
    const h = joinWidth(), band = (x0, x1) => { g.fillStyle = K.band; g.fillRect(x0, jy - h / 2, x1 - x0, h); g.strokeStyle = '#1558e0'; g.lineWidth = .5; g.setLineDash([2, 1.6]); for (const y of [jy - h / 2, jy + h / 2]) { g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); } g.setLineDash([]); };
    if (c.jr != null) band(c.r0, c.jr); if (c.jl != null) band(c.jl, c.l0);
  }
  ln(jy, '#4a9fe8', .7);
  const dot = (x, y, r, col) => { g.fillStyle = col; g.strokeStyle = '#fff'; g.lineWidth = .5; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke(); };
  for (const [x, y] of c.red) dot(x, y, 1.4, '#e5242a');
  for (const j of [c.jr, c.jl]) if (j != null) dot(j, jy, 2.4, '#ffd400');
  g.font = '700 5.6px Alexandria, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  c.num.forEach(([x, y], i) => { dot(x, y, 3.7, ['#12b76a', '#f79009'][i]); g.fillStyle = '#fff'; g.fillText(i + 1, x, y + .3); });
}

// ---------- copying one form into another ----------
// Letters that share a body, per position: noon and yeh look like beh only at the start and in the middle of a word.
const ENDS = ['اأإآ', 'بتث', 'جحخ', 'دذ', 'رز', 'سش', 'صض', 'طظ', 'عغ', 'هة', 'وؤ', 'يىئ'], STARTS = ['بتثنيئ', 'جحخ', 'سش', 'صض', 'طظ', 'عغ', 'فق'];
const bodyKey = (t, f) => [...t].map((ch, i, a) => ((i < a.length - 1 ? !T.rightOnly.includes(ch) : f === 'ini' || f === 'med') ? STARTS : ENDS).find(g => g.includes(ch)) || ch).join('|');
const kin = (a, b) => a.k === b.k && a.t.length === b.t.length && bodyKey(a.t, a.f) === bodyKey(b.t, a.f) && bodyKey(a.t, b.f) === bodyKey(b.t, b.f);
const siblings = c => c.k === 'letter' || c.k === 'lig' ? T.cells.filter(o => o !== c && o.f === c.f && kin(o, c)) : [];
const name = c => c.k === 'lig' ? c.t : title(c);

const gB = el('canvas').getContext('2d', { willReadFrequently: true });
function alphaOf(c, paint) {
  const W = gB.canvas.width = Math.round(c.w * Q), H = gB.canvas.height = Math.round(T.h * Q); paint(gB);
  const d = gB.getImageData(0, 0, W, H).data, a = new Uint8ClampedArray(W * H); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3]; return [a, W, H];
}
function pieces(a, W, H) {                                  // separate blobs of ink, as lists of pixels
  const seen = new Uint8Array(a.length), out = [];
  for (let s = 0; s < a.length; s++) if (a[s] > 24 && !seen[s]) {
    const q = [s]; seen[s] = 1;
    for (let i = 0; i < q.length; i++) { const x = q[i] % W, y = q[i] / W | 0; for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) { const X = x + dx, Y = y + dy, k = Y * W + X; if (X >= 0 && Y >= 0 && X < W && Y < H && a[k] > 24 && !seen[k]) { seen[k] = 1; q.push(k); } } }
    out.push(q);
  }
  return out;
}
const models = new Map();
function model(c) {                                         // the grey letter split into its body and its dots or hamza
  if (!models.has(c.id)) {
    const [a, W, H] = alphaOf(c, g => { g.setTransform(Q, 0, 0, Q, 0, 0); g.fill(P(c.path)); }), all = pieces(a, W, H).filter(q => q.length > 2 * Q * Q);
    const x = (c.jl != null ? c.l0 + 3 : c.jr != null ? c.r0 - 3 : 0) * Q, y = (c.base - T.join * T.S) * Q, gap = q => Math.min(...q.filter((_, i) => i % 5 === 0).map(k => Math.hypot(k % W - x, (k / W | 0) - y)));
    const main = all.reduce((m, q) => (c.jl != null || c.jr != null ? gap(q) < gap(m) : q.length > m.length) ? q : m), few = q => q.filter((_, i) => i % 9 === 0).map(k => [k % W, k / W | 0]);
    models.set(c.id, { body: few(main), marks: all.filter(q => q !== main).flatMap(few) });
  }
  return models.get(c.id);
}
function bodyOf(c) {                                        // a drawing without its dots
  const [a, W, H] = alphaOf(c, g => paintInk(g, Q, work.get(c.id))), m = model(c); if (!m.marks.length) return crop(a, W, H);
  const far = (k, set) => { let d = 1e9; const x = k % W, y = k / W | 0; for (const p of set) d = Math.min(d, (p[0] - x) ** 2 + (p[1] - y) ** 2); return d; };
  const all = pieces(a, W, H), dots = all.filter(q => { const s = q.filter((_, i) => i % Math.ceil(q.length / 60) === 0); return s.filter(k => far(k, m.marks) < far(k, m.body)).length > s.length / 2; });
  if (dots.length < all.length) for (const q of dots) for (const k of q) a[k] = 0;
  return crop(a, W, H);
}
const drew = w => w.strokes.some(s => s.m === 'pen' || s.m === 'reed' || s.m === 'shape' || (s.m === 'copy' && !s.body)) || !!w.mask;
const copied = id => { const w = work.get(id); return !!w && !drew(w) && w.strokes.some(s => s.body) && !w.strokes.some(s => s.m === 'erase' || s.m === 'move' || s.edited); };     // a body nobody touched since
const pending = c => { const w = work.get(c.id); return !!w && !drew(w) && w.strokes.some(s => s.body) && model(c).marks.length > 0; };                 // still waits for its dots
const ready = c => c.blank || (has(c.id) && !pending(c));

function previous() { const i = T.cells.indexOf(cur); return T.cells.slice(0, i).reverse().find(ready) || T.cells.slice(i + 1).find(ready); }
function related() {                                        // the cell drawn before, then the letter's other forms, then letters of the same body
  const p = previous(), rank = c => c === p ? 0 : c.t === cur.t ? 1 : kin(c, cur) ? (c.f === cur.f ? 2 : 3) : cur.k === 'lig' && cur.t.includes(c.t) ? 4 : 9;
  return T.cells.filter(c => c !== cur && ready(c)).map(c => [rank(c), c]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0]).slice(0, 5).map(x => x[1]);
}
function align(a, b) {                                      // where a's drawing belongs in b: match the part the two forms share
  const end = c => c.jl == null, start = c => c.jr == null, letter = c => c.k === 'letter' || c.k === 'lig' || c.k === 'swash';
  if (letter(a) && letter(b) && (a.t === b.t || kin(a, b))) {
    if (end(a) && end(b)) return [b.num[1][0] - a.num[1][0], b.num[1][1] - a.num[1][1]];
    if (!end(a) && !end(b)) return [b.jl - a.jl, b.base - a.base];
    if (start(a) && start(b)) return [b.num[0][0] - a.num[0][0], b.num[0][1] - a.num[0][1]];
    if (!start(a) && !start(b)) return [b.jr - a.jr, b.base - a.base];
  }
  return [(b.b0 + b.b1 - a.b0 - a.b1) / 2, b.base - a.base];
}
function bodyPart(c) {
  const w = work.get(c.id), list = entries(w), plain = list.every(e => !e.s.closed) && !(function cut(l) { return l.some(s => s.m === 'erase' || (s.items && cut(s.items))); })(w.strokes);
  if (!plain || !list.length) { const mask = bodyOf(c); return mask && { items: [], mask }; }
  const m = model(c), near = (x, y, set) => { let d = 1e9; for (const q of set) d = Math.min(d, (q[0] - x) ** 2 + (q[1] - y) ** 2); return d; };
  const isDot = e => { let a = 0, n = 0; for (let i = 0; i < e.s.p.length; i += 3, n++) { const x = (e.s.p[i] + e.x) * Q, y = (e.s.p[i + 1] + e.y) * Q; if (m.marks.length && near(x, y, m.marks) < near(x, y, m.body)) a++; } return a > n / 2; };
  const body = list.filter(e => !isDot(e)); return { items: (body.length ? body : list).map(e => shifted({ ...e.s }, e.s, e.x, e.y)), mask: null, simp: w.simp || 0 };
}
function copyItem(c, to, part) {                            // to a sister letter goes the body alone, to another form of the letter everything
  const [x, y] = align(c, to), o = { m: 'copy', x: +x.toFixed(2), y: +y.toFixed(2), w: widthOf(work.get(c.id)) };
  if (c.t !== to.t && kin(c, to)) { part ||= bodyPart(c); return { ...o, items: structuredClone(part.items), mask: part.mask, body: 1, src: c.id }; }
  const w = work.get(c.id); return { ...o, items: structuredClone(w.strokes.filter(s => s.m !== 'snap')), mask: w.mask };
}
function copyFrom(c) { const w = get(cur.id); if (c.t === cur.t || !kin(c, cur)) w.simp = Math.max(w.simp || 0, work.get(c.id).simp || 0); w.strokes.push(copyItem(c, cur)); w.redo = []; changed(); }
const targets = c => ready(c) ? siblings(c).filter(o => !has(o.id) || copied(o.id)) : [];
function spread() {
  fill(targets(cur).map(o => [cur, o]));
}
function allPairs() {                                       // every empty sister of every drawn body; earlier copies follow their own source
  const out = [];
  for (const o of T.cells) {
    if (has(o.id)) { const c = copied(o.id) && byId.get(work.get(o.id).strokes.find(s => s.body)?.src); if (c && ready(c)) out.push([c, o]); continue; }
    const c = siblings(o).find(q => ready(q) && !copied(q.id)); if (c) out.push([c, o]);
  }
  return out;
}
let before = null, noteTimer = 0;
function fill(pairs) {
  if (!pairs.length) return; const parts = new Map(), old = new Map(); let n = 0;
  for (const [c, o] of pairs) {
    if (!parts.has(c)) parts.set(c, bodyPart(c)); const part = parts.get(c); if (!part) continue;
    old.set(o.id, work.get(o.id)); work.set(o.id, { strokes: [copyItem(c, o, part)], redo: [], mask: null, simp: part.simp || 0 }); touched(o.id); n++;
  }
  before = old; const left = [...old.keys()].filter(id => pending(byId.get(id))).length;
  $('notetext').textContent = `نسخت ${parts.size === 1 ? 'الهيكل' : `الهياكل (${parts.size})`} إلى ${n} ${n > 2 && n < 11 ? 'أشكال' : 'شكلًا'}.${left ? ` بقيت النقاط على ${left} منها.` : ''}`;
  $('note').hidden = false; clearTimeout(noteTimer); noteTimer = setTimeout(() => { $('note').hidden = true; }, 12000); count(); fit();
}
on($('unfill'), 'click', () => { if (!before) return; for (const [id, w] of before) { if (w) work.set(id, w); else work.delete(id); touched(id); } before = null; $('note').hidden = true; count(); fit(); });
function sources() {
  const src = related(), to = targets(cur), wait = siblings(cur).filter(pending), box = $('from'), fresh = to.filter(o => !has(o.id)), more = allPairs().filter(([c, o]) => !has(o.id) && c !== cur).length;
  const sig = o => o.id + work.get(o.id)?.strokes.length, key = [cur.id, ...src.map(sig), '>', ...to.map(sig), '>', ...wait.map(sig), '>', more].join();
  if (box.dataset.key === key) return; box.dataset.key = key; box.hidden = !src.length && !to.length && !wait.length && !more;
  const button = (p, f, ...kids) => { const b = el('button', p, ...kids); on(b, 'click', f); return b; }, out = [], p = previous();
  if (p) out.push(button({ id: 'copy', title: `يضع ${name(p)} في هذه الخانة لتعدّل عليه` }, () => copyFrom(p), 'نسخ السابق'));
  for (const c of src) {
    const h = 88, v = el('canvas', { height: h, width: Math.round(h * c.w / T.h) }), b = button({ className: 'pic', title: 'انسخ من ' + [title(c), sub(c)].filter(Boolean).join('، ') }, () => copyFrom(c), v);
    b.setAttribute('aria-label', b.title); paintInk(v.getContext('2d'), h / T.h, work.get(c.id)); out.push(b);
  }
  if (fresh.length || (to.length && !has(to[0].id))) out.push(button({ id: 'spread', title: 'ينسخ الجسم بدون النقاط إلى الحروف التي تشترك معه في هذا الموضع' }, spread, `انسخ الهيكل إلى ${fresh.map(name).join('، ')}`));
  else if (to.length) out.push(button({ id: 'spread', className: 'again', title: 'يستبدل النسخ التي لم تعدّل عليها' }, spread, 'حدّث الهيكل في أخواته'));
  if (more) out.push(button({ id: 'spreadall', title: 'كل حرف رسمته ينتقل هيكله إلى كل الحروف الفارغة التي تشاركه، في كل المواضع والتراكيب' }, () => fill(allPairs()), 'انسخ كل الهياكل دفعة واحدة'));
  if (wait.length) out.push(el('span', { textContent: 'أضف النقاط إلى' }), ...wait.map(c => button({ className: 'todo' }, () => show(c), name(c))));
  box.replaceChildren(...out); document.querySelector('[data-p=copy]').classList.toggle('new', !!(fresh.length || more || wait.length));
}

// ---------- keeping one pen width ----------
const widthOf = w => Math.max(0, ...(w?.strokes || []).filter(s => s.m !== 'erase').map(s => s.w || 0));
const accepted = new Set(); let odd = null;                 // widths the person chose to keep; the stroke being questioned
function usualWidth() {                                     // of the shape copied into this cell, else the commonest among cells of the same sort
  const here = work.get(cur.id)?.strokes.find(s => s.m === 'copy' && !s.body)?.w; if (here) return here;
  const sort = c => ['letter', 'lig', 'swash'].includes(c.k) ? 'letter' : c.k, n = new Map(); let best = 0;
  for (const c of T.cells) if (c !== cur && sort(c) === sort(cur)) { const w = widthOf(work.get(c.id)); if (w) { n.set(w, (n.get(w) || 0) + 1); if (!best || n.get(w) >= n.get(best)) best = w; } }
  return best;
}
function checkWidth(s) {
  let long = 0; for (let i = 3; i < s.p.length; i += 3) long += Math.hypot(s.p[i] - s.p[i - 3], s.p[i + 1] - s.p[i - 2]);
  const use = usualWidth(); if (!use || s.w === use || accepted.has(s.w) || long < s.w * 1.6) return warn(null);       // dots may have their own size
  warn({ s, use, id: cur.id });
}
function warn(o) { odd = o; $('warn').hidden = !o; if (o) $('warntext').textContent = `رسمت هذا الخط بسمك ${o.s.w}، وبقية حروفك بسمك ${o.use}. اختلاف السمك يظهر في الخط النهائي.`; }
const setSize = v => { $('size').value = v; $('sizev').textContent = v; nibInfo(); };
on($('same'), 'click', () => {
  if (!odd) return; const { s, use, id } = odd, was = s.w;
  for (const q of work.get(id)?.strokes || []) if (q.w === was && (q.m === 'pen' || q.m === 'reed')) q.w = use;
  setSize(use); warn(null); changed();
});
on($('keep'), 'click', () => { if (odd) accepted.add(odd.s.w); warn(null); });
on($('size'), 'input', () => setSize($('size').value));
function panel() {
  nibInfo(); $('options').setAttribute('aria-expanded', pen.open); $('pressure').checked = pen.pressure; $('fewauto').checked = pen.few; $('tilt').checked = pen.tilt; $('penonly').checked = !!pen.only; $('steady').value = pen.steady; $('steadyv').textContent = pen.steady || 'متوقف';
}
on($('options'), 'click', () => { pen.open = !pen.open; panel(); savePen(); });
on($('pressure'), 'change', () => { pen.pressure = $('pressure').checked; savePen(); });
on($('penonly'), 'change', () => { pen.only = $('penonly').checked; savePen(); });
on($('tilt'), 'change', () => { pen.tilt = $('tilt').checked; $('dial').hidden = true; nibInfo(); savePen(); });
on($('steady'), 'input', () => { pen.steady = +$('steady').value; panel(); savePen(); });
function simpInfo() {                                       // how much lighter the stroke got
  const w = work.get(cur.id), v = w?.simp || 0, all = []; (function walk(l) { for (const s of l) if (s.items) walk(s.items); else if (s.loops) walk(s.loops); else if (s.p && s.m !== 'erase') all.push(s); })(w?.strokes || []);
  const was = all.reduce((n, s) => n + s.p.length / 3, 0), now = all.reduce((n, s) => n + (s.nodes && s.nl === v ? s.nodes.length : v ? lines.get(s)?.knots ?? s.p.length / 3 : s.p.length / 3), 0);
  $('simp').value = v; $('simp').disabled = $('simpall').disabled = !has(cur.id); $('simpv').textContent = v ? (was ? `${v}، النقاط ${was} ← ${now}` : v) : 'متوقف';
}
on($('simp'), 'input', () => { get(cur.id).simp = +$('simp').value; changed(); });
let simpTimer = 0;
on($('simpall'), 'click', () => {
  const v = +$('simp').value; for (const c of T.cells) if (has(c.id)) { work.get(c.id).simp = v; touched(c.id); }
  fit(); count(); $('simpall').textContent = 'تم على كل الحروف'; clearTimeout(simpTimer); simpTimer = setTimeout(() => { $('simpall').textContent = 'طبّق التبسيط على كل الحروف'; }, 2000);
});

// ---------- one joining stroke for the whole font ----------
const join = { on: true, w: null }, widths = new Map();     // w: chosen width, or null for the median of what was drawn
try { Object.assign(join, JSON.parse(localStorage.getItem('khat-join') || '{}')); } catch { /* storage is off */ }
const joins = c => c.jr != null || c.jl != null;
function measure(c) { if (!widths.has(c.id)) widths.set(c.id, joinWidths(T, c, alphaOf(c, g => paintInk(g, Q, work.get(c.id)))[0])); return widths.get(c.id); }
function joinWidth() {
  if (join.w) return join.w; const all = [...widths.values()].flat().sort((a, b) => a - b);
  return all.length ? Math.round((all[all.length >> 1] + all[(all.length - 1) >> 1]) * 5) / 10 : 7.5;
}
const shapes = new Map();
function shapeOf(c) {                                       // the shared join as it will be in the font, for showing on the sheet
  const th = joinWidth(), o = shapes.get(c.id); if (o?.th === th) return o.l; const l = joinShapes(T, c, alphaOf(c, g => paintInk(g, Q, work.get(c.id)))[0], th); shapes.set(c.id, { th, l }); return l;
}
function paintJoin(g, c) {                                  // replaces the drawn ends with the shared join, in blue
  for (const s of shapeOf(c)) {
    if (!s.top.length) continue; g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; for (const [x, t, u] of s.cut) g.fillRect(x - .03, t, 1 / Q + .06, u - t); g.globalCompositeOperation = 'source-over';
    const p = new Path2D(), x = s.top[0][0], e = s.top.at(-1)[0], k = g.createLinearGradient(x, 0, x + (e - x) * .45, 0); k.addColorStop(0, K.ink); k.addColorStop(1, K.join);
    s.top.forEach((q, i) => i ? p.lineTo(...q) : p.moveTo(...q)); [...s.bot].reverse().forEach(q => p.lineTo(...q)); p.closePath(); g.fillStyle = k; g.fill(p);
  }
}
const glyphPath = t => { const p = new Path2D(); for (const c of t.contours) { const n = c.length, mid = (a, b) => [(a.x + b.x) / 2, (a.y + b.y) / 2], s = c.findIndex(q => q.on), o = i => c[(s + i) % n]; p.moveTo(o(0).x, o(0).y); for (let i = 1; i <= n; i++) { const q = o(i); if (q.on) p.lineTo(q.x, q.y); else { const z = o(i + 1); p.quadraticCurveTo(q.x, q.y, ...(z.on ? [z.x, z.y] : mid(q, z))); if (z.on) i++; } } p.closePath(); } return p; };
const grey = new Map();
function greyGlyph(c) {                                     // a stand-in neighbour made from the model letter, until one is drawn
  const th = joinWidth(); if (grey.get(c.id)?.th !== th) grey.set(c.id, { th, g: traceCell(T, c, alphaOf(c, g => { g.setTransform(Q, 0, 0, Q, 0, 0); g.fill(P(c.path)); const y = c.base - 90 * T.S; if (c.jr != null) g.fillRect(c.r0 - 2, y, c.jr - c.r0 + 2, 90 * T.S); if (c.jl != null) g.fillRect(c.jl, y, c.l0 + 2 - c.jl, 90 * T.S); })[0], 2.6, th) }); return grey.get(c.id).g;
}
function joinSample() {                                     // this letter between neighbours, exactly as the font will set it
  const box = $('sample'), g = box.getContext('2d'), show = join.on && joins(cur) && !$('p-join').hidden; $('samplebox').hidden = !show; if (!show) return;
  const near = f => { const l = T.cells.filter(c => c.k === 'letter' && c.f === f && c !== cur); return l.find(c => c.t === cur.t && ready(c)) || l.find(ready) || l.find(c => c.t === (f === 'fin' ? 'ن' : 'س')); };
  const one = c => { const t = c && ready(c) ? glyph(c) : null; return t ? { t, col: c === cur ? K.ink : K.mate } : { t: greyGlyph(c), col: K.grey }; }, mine = one(cur), row = cur.f === 'ini' ? [mine, one(near('med')), one(near('fin'))] : cur.f === 'fin' ? [one(near('ini')), one(near('med')), mine] : [one(near('ini')), mine, one(near('fin'))];
  const W = row.reduce((n, r) => n + r.t.adv, 0), y1 = Math.max(...row.map(r => r.t.box[3]), 400) + 60, y0 = Math.min(...row.map(r => r.t.box[1]), -150) - 60, k = Math.min((box.width - 40) / (W + 120), box.height / (y1 - y0)); let x = box.width / 2 + W * k / 2;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, box.width, box.height); const base = (box.height + (y1 + y0) * k) / 2; g.strokeStyle = '#8db8ff'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, base - T.join * k); g.lineTo(box.width, base - T.join * k); g.stroke();
  for (const r of row) { x -= r.t.adv * k; g.setTransform(k, 0, 0, -k, x, base); g.fillStyle = r.col; g.fill(glyphPath(r.t)); }
}
let measuring = 0, shownJoin = 0;
function measureSoon() {                                    // a few cells at a time, so drawing never waits
  if (measuring) return; measuring = setTimeout(function next() {
    const t = performance.now(), left = live ? [null] : T.cells.filter(c => joins(c) && ready(c) && !widths.has(c.id)); if (live) { measuring = setTimeout(next, 300); return; }
    while (left.length && performance.now() - t < 24) measure(left.pop()); if (left.length) { measuring = setTimeout(next, 30); return; }
    measuring = 0; joinInfo();
  }, 250);
}
function joinInfo() {
  const w = joinWidth(), own = joins(cur) && ready(cur) && measure(cur); $('joinon').checked = join.on; $('joinset').hidden = !join.on; $('joinw').value = w; $('joinv').textContent = join.w ? w : `${w}، تلقائي`;
  $('jointake').disabled = !own?.length; $('joinauto').disabled = !join.w; if (shownJoin !== (join.on ? w : 0)) { shownJoin = join.on ? w : 0; paintGuide(gG, scale, cur, false, view); redraw(); }
  const l = join.on && joins(cur) && has(cur.id) ? shapeOf(cur) : [], lost = l.some(s => s.off == null), far = l.some(s => s.off > 5);
  $('jointip').textContent = !join.on ? 'متوقفة: كل حرف يتصل بوصلته كما رسمتها.' : !joins(cur) ? 'هذا الشكل لا يتصل بغيره. اختر حرفًا في أول الكلمة أو وسطها أو آخرها لترى الوصلة.' : !has(cur.id) ? 'ارسم جسم الحرف فقط، وسأضيف الوصلة الزرقاء بنفسي.' : lost ? 'الحرف لا يلمس الخط الأزرق، فلا أستطيع وصله. اضغط الزر لأضعه عليه.' : far ? 'وصلتك بعيدة عن الخط الأزرق. اضغط الزر لأضع الحرف عليه حتى لا تنكسر الوصلة.' : 'تم. الجزء الأزرق هو الوصلة نفسها في كل حروفك.'; $('jointip').hidden = lost || far; $('joinwarn').firstElementChild.textContent = $('jointip').textContent;
  $('joinwarn').hidden = !(lost || far); if (lost && tool !== 'edit') $('cform').textContent = sub(cur) + '، لا يلمس الخط الأزرق'; joinSample();
}
let joinTimer = 0;
function joinChanged() { try { localStorage.setItem('khat-join', JSON.stringify(join)); } catch { /* storage is off */ } joinInfo(); clearTimeout(joinTimer); if (!$('result').hidden) joinTimer = setTimeout(() => make(true), 400); }
on($('joinon'), 'change', () => { join.on = $('joinon').checked; joinChanged(); });
on($('joinw'), 'input', () => { join.w = +$('joinw').value; joinChanged(); });
on($('joinfix'), 'click', () => { const l = shapeOf(cur).filter(s => s.off == null || s.off > 5); if (!l.length) return; const w = get(cur.id); w.strokes.push({ m: 'move', x: 0, y: +(l.reduce((n, s) => n + s.dy, 0) / l.length).toFixed(2) }); w.redo = []; changed(); });
on($('joinauto'), 'click', () => { join.w = null; joinChanged(); });
on($('jointake'), 'click', () => { const l = measure(cur); if (l.length) { join.w = Math.round(l.reduce((a, b) => a + b) / l.length * 10) / 10; joinChanged(); } });

// ---------- the points of a shape ----------
// Every stroke, and every outline of an uploaded letter, is listed with the shift that places it on the sheet.
const loopCache = new WeakMap();
function loopsOf(m) {
  if (!loopCache.has(m)) loopCache.set(m, outlines(m.a, m.w, m.h).map(l => {
    const n = l.length, K = 8, turn = i => { const a = l[(i - K + n) % n], b = l[i], c = l[(i + K) % n], d = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]); return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); };
    let s = 0, best = -1; for (let i = 0; i < n; i++) { const t = turn(i); if (t > best) { best = t; s = i; } }                 // begin at the sharpest corner
    return { closed: 1, p: [...l.slice(s), ...l.slice(0, s + 1)].flatMap(q => [(q[0] + m.x) / Q, (q[1] + m.y) / Q, 1]) };
  }).filter(l => l.p.length > 60));
  return loopCache.get(m);
}
function entries(w) {
  const out = []; if (!w) return out;
  (function walk(h, list, x, y, up) {
    for (const s of list) if (s.m === 'move') { x += s.x; y += s.y; }
    if (h.mask) loopsOf(h.mask).forEach((s, k) => out.push({ s, x, y, h, list, k, up }));
    for (const s of list) {
      if (s.m === 'move') { x -= s.x; y -= s.y; } else if (s.m === 'copy') walk(s, s.items, x + s.x, y + s.y, [...up, s]);
      else if (s.m === 'shape') s.loops.forEach((l, k) => out.push({ s: l, x, y, h, list, k, up, shape: s })); else if (s.m === 'pen' || s.m === 'reed') out.push({ s, x, y, h, list, up });
    }
  })(w, w.strokes, 0, 0, []);
  return out;
}
function shifted(to, s, x, y) {                             // s moved by x, y, written into to
  to.p = s.p.map((v, i) => i % 3 === 0 ? v + x : i % 3 === 1 ? v + y : v); if (s.nodes) to.nodes = s.nodes.map(q => [q[0] + x, q[1] + y, ...q.slice(2)]); return to;
}
const nodeCache = new WeakMap();
function nodesOf(s, level) {                                // the points simplify leaves; with simplify off, a light thinning so they can be grabbed
  if (s.nodes && s.nl === level) return s.nodes; const o = nodeCache.get(s); if (o?.level === level && o.n === s.p.length) return o.nodes;
  const nodes = simplify(s.p, level, s.closed).nodes; nodeCache.set(s, { level, n: s.p.length, nodes }); return nodes;
}
function editable(w, ids) {                                     // a copy of the drawing in which the listed pieces may be changed
  const clone = l => l.filter(s => s.m !== 'snap').map(s => s.items ? { ...s, items: clone(s.items) } : s.loops ? { ...s, loops: [...s.loops] } : { ...s }), t = { ...w, strokes: clone(w.strokes), mask: w.mask, redo: [] };
  const own = ids.map(i => {
    const e = entries(t)[i]; for (const c of e.up) c.edited = 1;
    if (!e.shape && e.s.closed) { const shape = { m: 'shape', loops: loopsOf(e.h.mask).map(l => ({ ...l })) }; e.h.mask = null; e.list.unshift(shape); return shape.loops[e.k]; }
    return e.shape ? (e.shape.loops[e.k] = { ...e.s }) : e.s;
  });
  return { t, own };
}
function commit(prev, t) {                                  // one step in undo, whatever changed
  const snap = { m: 'snap', prev: { strokes: prev.strokes, mask: prev.mask } }; t.strokes.push(snap); snap.next = { strokes: t.strokes, mask: t.mask }; work.set(cur.id, { ...t, redo: [] }); changed();
}
// Chosen points are kept as "piece:point" so several can be handled at once.
const sel = new Set(), at = (e, i) => `${e}:${i}`, chosen = () => { const m = new Map(); for (const k of sel) { const [e, i] = k.split(':').map(Number); if (!m.has(e)) m.set(e, []); m.get(e).push(i); } return m; };
const cssPt = () => scale / Math.min(3, devicePixelRatio || 1);                       // screen pixels per sheet point
const level = () => work.get(cur.id)?.simp || 0, count1 = (N, closed) => N.length - (closed ? 1 : 0);
const len = v => Math.hypot(v[0], v[1]), points = n => n === 1 ? 'نقطة واحدة' : n === 2 ? 'نقطتان' : n % 100 > 2 && n % 100 < 11 ? `${n} نقاط` : `${n} نقطة`;
const showHandles = (q, i, N, closed) => [q[4] != null || (!q[3] && (closed || i)), q[6] != null || (!q[3] && (closed || i < N.length - 1))];
function redraw() {
  const w = work.get(cur.id); paintInk(gI, scale, w, view); if (tool !== 'edit' && !live && join.on && joins(cur) && has(cur.id)) paintJoin(gI, cur); if (tool !== 'edit' || !w) return;
  const g = gI, u = 1 / cssPt(), few = sel.size <= 8; g.setTransform(scale, 0, 0, scale, view.x, view.y);
  const all = entries(w).map(e => [e, nodesOf(e.s, level())]);
  for (const [e, N] of all) {
    const p = e.s.nodes && e.s.nl === level() ? e.s.p : curve(N, e.s.closed); g.save(); g.translate(e.x, e.y); g.beginPath(); for (let i = 0; i < p.length; i += 3) g.lineTo(p[i], p[i + 1]);
    g.strokeStyle = '#fff'; g.lineWidth = 3 * u; g.stroke(); g.strokeStyle = '#1f7bff'; g.lineWidth = 1.5 * u; g.stroke(); g.restore();
  }
  all.forEach(([e, N], k) => {
    g.save(); g.translate(e.x, e.y); g.lineWidth = 1.5 * u;
    for (let i = 0; i < count1(N, e.s.closed); i++) {
      const q = N[i], on = sel.has(at(k, i)), r = (on ? 6 : 4.5) * u;
      if (on && few && N.length > 1) { const h = handles(N, i, e.s.closed), vis = showHandles(q, i, N, e.s.closed); [0, 1].forEach(d => { if (!vis[d]) return; const x = q[0] + h[d * 2], y = q[1] + h[d * 2 + 1]; g.strokeStyle = '#f04438'; g.beginPath(); g.moveTo(q[0], q[1]); g.lineTo(x, y); g.stroke(); g.beginPath(); g.arc(x, y, 5 * u, 0, 7); g.fillStyle = '#f04438'; g.fill(); g.strokeStyle = '#fff'; g.stroke(); }); }
      g.beginPath(); if (q[3]) g.rect(q[0] - r, q[1] - r, 2 * r, 2 * r); else g.arc(q[0], q[1], r, 0, 7); g.fillStyle = on ? '#1f7bff' : '#fff'; g.fill(); g.strokeStyle = on ? '#fff' : '#1f7bff'; g.stroke();
    }
    g.restore();
  });
  if (live?.box) { const [x0, y0, x1, y1] = live.box; g.fillStyle = '#1f7bff22'; g.strokeStyle = '#1f7bff'; g.lineWidth = u; g.setLineDash([4 * u, 3 * u]); g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.fill(); g.stroke(); g.setLineDash([]); }
}
function under(a, finger) {                                 // what the pointer is on: a handle, a point or the line between two points
  const w = work.get(cur.id), z = 1 / cssPt(), all = entries(w); let best = null, d;
  if (sel.size <= 8) { d = (finger ? 20 : 11) * z; for (const [k, l] of chosen()) { const e = all[k], N = e && nodesOf(e.s, level()); if (N?.length > 1) for (const i of l) { const h = handles(N, i, e.s.closed), vis = showHandles(N[i], i, N, e.s.closed); [0, 1].forEach(s => { const t = Math.hypot(N[i][0] + h[s * 2] + e.x - a[0], N[i][1] + h[s * 2 + 1] + e.y - a[1]); if (vis[s] && t < d) { d = t; best = { kind: 'handle', e: k, i, side: s, d: t }; } }); } } }
  const grip = best; best = null; d = (finger ? 22 : 11) * z; all.forEach((e, k) => { const N = nodesOf(e.s, level()); for (let i = 0; i < count1(N, e.s.closed); i++) { const t = Math.hypot(N[i][0] + e.x - a[0], N[i][1] + e.y - a[1]); if (t < d) { d = t; best = { kind: 'node', e: k, i }; } } }); if (grip && (!best || grip.d < d * .8)) return grip; if (best) return best;       // the nearer of the two
  d = (finger ? 18 : 9) * z; all.forEach((e, k) => { const N = nodesOf(e.s, level()); for (let i = 0; i < N.length - 1; i++) { const P = segment(N, i, e.s.closed); for (let t = 1; t < 24; t++) { const q = bezier(P, t / 24), f = Math.hypot(q[0] + e.x - a[0], q[1] + e.y - a[1]); if (f < d) { d = f; best = { kind: 'line', e: k, i, t: t / 24 }; } } } }); return best;
}
const full = q => [...q, ...Array(Math.max(0, 8 - q.length)).fill(null)];
function bake(o, N) { if (o.closed) N[N.length - 1] = [...N[0]]; o.nodes = N; o.nl = level(); o.p = curve(N, o.closed); }
function setHandle(N, i, side, v, closed, free) {           // a smooth point keeps its two handles in one line
  const q = N[i], h = handles(N, i, closed), other = 1 - side; q[4 + side * 2] = v[0]; q[5 + side * 2] = v[1]; if (free) q[3] = 1;
  const l = len([h[other * 2], h[other * 2 + 1]]), m = len(v); if (!q[3] && l && m) { q[4 + other * 2] = -v[0] / m * l; q[5 + other * 2] = -v[1] / m * l; }
}
/** change(node lists by piece number) edits copies of the chosen pieces; one undo step */
function editNodes(ids, change) {
  const w = work.get(cur.id), { t, own } = editable(w, ids), m = new Map(ids.map((k, n) => [k, { o: own[n], N: nodesOf(own[n], level()).map(full) }]));
  if (change(m) === false) return; for (const { o, N } of m.values()) bake(o, N); commit(w, t);
}
function dropNodes() {
  const m = chosen(), w = work.get(cur.id); if (!m.size) return; const ids = [...m.keys()], { t, own } = editable(w, ids), gone = new Set();
  ids.forEach((k, n) => { const o = own[n], cut = new Set(m.get(k)), N = nodesOf(o, level()).map(full), rest = N.slice(0, count1(N, o.closed)).filter((_, i) => !cut.has(i)); if (rest.length < (o.closed ? 3 : 2)) return gone.add(o); if (o.closed) rest.push([...rest[0]]); else rest[0][3] = rest.at(-1)[3] = 1; bake(o, rest); });
  (function sweep(h, list) { for (let i = list.length - 1; i >= 0; i--) { const s = list[i]; if (s.items) sweep(s, s.items); if (s.loops) s.loops = s.loops.filter(l => !gone.has(l)); if (gone.has(s) || (s.loops && !s.loops.length)) list.splice(i, 1); } })(t, t.strokes);
  sel.clear(); commit(w, t);
}
function toggleCurve(list) {                                // corner <-> curve with handles; an end point gets a handle to bend its line
  editNodes([...list.keys()], m => {
    for (const [k, l] of list) { const { o, N } = m.get(k), n = N.length; if (n < 2) continue;
      for (const i of l) { const q = N[i], a = N[i - 1] || (o.closed && N[n - 2]), b = N[i + 1] || (o.closed && N[1]);
        if (!a || !b) { const c = a || b, s = a ? 0 : 1; if (q[4 + s * 2] != null) q[4] = q[5] = q[6] = q[7] = null; else { const x = (c[0] - q[0]) / 3, y = (c[1] - q[1]) / 3; q[4 + s * 2] = x * .87 - y * .5; q[5 + s * 2] = x * .5 + y * .87; } }
        else if (q[3]) { const v = [b[0] - a[0], b[1] - a[1]], z = len(v) || 1, p = Math.hypot(a[0] - q[0], a[1] - q[1]) / 3, r = Math.hypot(b[0] - q[0], b[1] - q[1]) / 3; q[3] = 0; q[4] = -v[0] / z * p; q[5] = -v[1] / z * p; q[6] = v[0] / z * r; q[7] = v[1] / z * r; }
        else { q[3] = 1; q[4] = q[5] = q[6] = q[7] = null; } }
      if (o.closed) N[n - 1] = [...N[0]]; }
  });
}
function addNode(k, i, t) {
  editNodes([k], m => { const { o, N } = m.get(k), P = segment(N, i, o.closed), mix = (a, b) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], a = mix(P[0], P[1]), b = mix(P[1], P[2]), c = mix(P[2], P[3]), d = mix(a, b), e = mix(b, c), q = mix(d, e), B = N[i], C = N[i + 1];
    B[6] = a[0] - B[0]; B[7] = a[1] - B[1]; C[4] = c[0] - C[0]; C[5] = c[1] - C[1]; N.splice(i + 1, 0, [...q, B[2] + (C[2] - B[2]) * t, 0, d[0] - q[0], d[1] - q[1], e[0] - q[0], e[1] - q[1]]); if (o.closed) { if (i + 2 === N.length - 1) { N[0][4] = C[4]; N[0][5] = C[5]; } } });
  sel.clear(); sel.add(at(k, i + 1));
}
function selectAll() { sel.clear(); entries(work.get(cur.id)).forEach((e, k) => { for (let i = 0, n = count1(nodesOf(e.s, level()), e.s.closed); i < n; i++) sel.add(at(k, i)); }); }
function reducePoints() {                                   // the button: fewer points in the chosen strokes, or in the whole letter. Press again for fewer still
  const w = work.get(cur.id), all = entries(w); if (!all.length) return; const picked = [...chosen().keys()], size = k => nodesOf(all[k].s, level()).length, ids = (picked.length ? picked : all.map((_, k) => k)).filter(k => size(k) > (all[k].s.closed ? 4 : 2));
  const was = ids.reduce((n, k) => n + size(k), 0); let now = 0; const best = new Map(); for (const k of ids) { const s = all[k].s, n = size(k), p = s.nodes && s.nl === level() ? s.p : simplify(s.p, level(), s.closed).p, N = fewer(p, n, s.closed); if (N && N.length >= (s.closed ? 4 : 2)) { best.set(k, N); now += N.length; } else now += n; }
  if (best.size) { sel.clear(); editNodes([...best.keys()], m => { for (const [k, N] of best) m.get(k).N = N; }); }
  $('fewtext').textContent = best.size ? `من ${points(was)} إلى ${now}. اضغط مرة أخرى لتقليل أكثر.` : 'هذا أقل عدد يحافظ على شكل الحرف.'; $('fewtext').hidden = false; nodeBar(); redraw();
}
on($('few'), 'click', reducePoints);
on($('fewauto'), 'change', () => { pen.few = $('fewauto').checked; savePen(); });
function smoothChosen() {                                   // evens out the curve through the chosen points and leaves fewer of them; again for more
  const m = chosen(), next = []; if (!m.size) return;
  editNodes([...m.keys()], l => {
    for (const [k, v] of m) {
      const it = l.get(k), { o } = it, c = count1(it.N, o.closed), on = new Set(v); let N = it.N; if (N.length < 3) { v.forEach(i => next.push(at(k, i))); continue; }
      const dense = (A, a, b) => { const p = curve(A.slice(a, b + 1), false), r = []; for (let i = 0; i < p.length; i += 3) r.push([p[i], p[i + 1], p[i + 2]]); return r; }, SIG = 3.2, TOL = .25;
      if (o.closed && on.size === c) { const p = curve(N, true), r = []; for (let i = 0; i < p.length; i += 3) r.push([p[i], p[i + 1], p[i + 2]]); const A = relax(r, SIG, TOL, true).map(full); it.N = A; for (let i = 0; i < A.length - 1; i++) next.push(at(k, i)); continue; }
      let mark = N.map((_, i) => on.has(i)); if (o.closed) { const u = mark.slice(0, c).indexOf(false); N = [...N.slice(u, c), ...N.slice(0, u)]; mark = [...mark.slice(u, c), ...mark.slice(0, u), false]; N.push([...N[0]]); }       // begin a ring at a point that stays
      const A = []; for (let i = 0; i < N.length; i++) {
        if (!mark[i]) { A.push(N[i]); continue; } let b = i; while (b + 1 < N.length && mark[b + 1]) b++;
        const a = i ? i - 1 : 0, z = b + 1 < N.length ? b + 1 : b, r = relax(dense(N, a, z), SIG, TOL).map(full); if (i) { r.shift(); A.at(-1)[6] = A.at(-1)[7] = null; } else r[0][3] = 1;
        if (z > b) { r.pop(); N[z][4] = N[z][5] = null; } else r.at(-1)[3] = 1; for (const q of r) { next.push(at(k, A.length)); A.push(q); } i = b;
      }
      it.N = A;
    }
  });
  sel.clear(); next.forEach(q => sel.add(q)); nodeBar(); redraw();
}
let tap = null;
function editDown(e, start) {
  const a = pos(e), finger = e.pointerType !== 'mouse', hit = has(cur.id) ? under(a, finger) : null, again = tap && e.timeStamp - tap.t < 380 && Math.hypot(a[0] - tap.a[0], a[1] - tap.a[1]) * cssPt() < (finger ? 22 : 8); tap = again ? null : { t: e.timeStamp, a };
  if (again && hit?.kind === 'node') { sel.clear(); sel.add(at(hit.e, hit.i)); toggleCurve(chosen()); return; }
  if (again && hit?.kind === 'line') return addNode(hit.e, hit.i, hit.t);
  if (hit?.kind === 'node') { const k = at(hit.e, hit.i); if (e.shiftKey || multi) { if (sel.has(k)) sel.delete(k); else sel.add(k); } else if (!sel.has(k)) { sel.clear(); sel.add(k); } }
  else if (!hit && !e.shiftKey && !multi) sel.clear();
  live = { ...start, from0: a, prev: work.get(cur.id), edit: hit || { kind: 'box' }, keep: new Set(sel) };
}
function editMove(e, dx, dy) {
  const h = live.edit, a = pos(e);
  if (h.kind === 'box') {
    const [x0, x1] = [live.from0[0], a[0]].sort((p, q) => p - q), [y0, y1] = [live.from0[1], a[1]].sort((p, q) => p - q); live.box = [x0, y0, x1, y1]; sel.clear(); for (const k of live.keep) sel.add(k);
    entries(live.prev || null).forEach((s, k) => { const N = nodesOf(s.s, level()); for (let i = 0; i < count1(N, s.s.closed); i++) { const x = N[i][0] + s.x, y = N[i][1] + s.y; if (x >= x0 && x <= x1 && y >= y0 && y <= y1) sel.add(at(k, i)); } }); return;
  }
  if (!live.t) {
    if (h.kind === 'node' && !sel.has(at(h.e, h.i))) sel.add(at(h.e, h.i)); live.pick = chosen(); const ids = h.kind === 'node' ? [...live.pick.keys()] : [h.e], r = editable(live.prev, ids); live.t = r.t; live.ids = ids; live.own = r.own; live.N = r.own.map(o => nodesOf(o, level()).map(full)); work.set(cur.id, r.t);
  }
  live.own.forEach((o, n) => {
    const B = live.N[n], N = B.map(q => [...q]);
    if (h.kind === 'handle') { const v = handles(B, h.i, o.closed); setHandle(N, h.i, h.side, [v[h.side * 2] + dx, v[h.side * 2 + 1] + dy], o.closed, e.altKey); }
    else if (h.kind === 'line') {                           // pull the line itself: both handles share the bend
      const t = h.t, p = 3 * t * (1 - t) ** 2, q = 3 * t * t * (1 - t), z = p * p + q * q, i = h.i, j = i + 1, u = handles(B, i, o.closed), v = handles(B, j, o.closed); setHandle(N, i, 1, [u[2] + dx * p / z, u[3] + dy * p / z], o.closed); const J = o.closed && j === N.length - 1 ? 0 : j; setHandle(N, J, 0, [v[0] + dx * q / z, v[1] + dy * q / z], o.closed);
    } else {
      const on = new Set(live.pick.get(live.ids[n])), R = +$('reach').value * 3.2, c = [0]; for (let k = 1; k < B.length; k++) c.push(c[k - 1] + Math.hypot(B[k][0] - B[k - 1][0], B[k][1] - B[k - 1][1])); const L = c.at(-1);
      N.forEach((q, k) => { let d = 1e9; for (const i of on) { let g = Math.abs(c[k] - c[i]); if (o.closed) g = Math.min(g, L - g); d = Math.min(d, g); } const f = on.has(k) ? 1 : R && d < R ? (1 + Math.cos(Math.PI * d / R)) / 2 : 0; q[0] += dx * f; q[1] += dy * f; });
    }
    bake(o, N);
  });
}
function editUp(e) {
  const { prev, t, edit, box } = live; live = null; if (t) return commit(prev, t);
  if (!box && edit.kind === 'line' && has(cur.id)) { const all = entries(work.get(cur.id))[edit.e], n = all ? count1(nodesOf(all.s, level()), all.s.closed) : 0; if (!e.shiftKey && !multi) sel.clear(); sel.add(at(edit.e, edit.i)); sel.add(at(edit.e, (edit.i + 1) % n)); }
  nodeBar(); redraw();
}
function nodeBar() {
  const w = work.get(cur.id), open = tool === 'edit'; $('nodes').hidden = !open; if (!open) return;
  const all = entries(w).map(e => [nodesOf(e.s, level()), e.s.closed]), n = all.reduce((c, [N, o]) => c + count1(N, o), 0); for (const k of [...sel]) { const [e, i] = k.split(':'); if (!all[e] || +i >= count1(...all[e])) sel.delete(k); }
  $('nodetext').textContent = !n ? 'ارسم حرفًا أولًا، ثم عدّل نقاطه هنا.' : sel.size ? `المحدد ${sel.size} من أصل ${n}.` : `${points(n)}. اسحب نقطة لتحريكها، أو اسحب الخط نفسه لثنيه، أو ارسم مربعًا لتحديد عدة نقاط.`;
  $('ndel').disabled = $('ncorner').disabled = $('nsmooth').disabled = !sel.size; $('nall').disabled = !n; $('nall').lastChild.textContent = n && sel.size === n ? 'إلغاء' : 'الكل'; $('nadd').disabled = !sel.size;
}
let multi = false;                                          // the on-screen Shift, for touch
on($('nmulti'), 'click', () => { multi = !multi; $('nmulti').setAttribute('aria-pressed', multi); });
on($('nall'), 'click', () => { if ($('nall').lastChild.textContent === 'إلغاء') sel.clear(); else selectAll(); nodeBar(); redraw(); });
on($('ndel'), 'click', dropNodes); on($('nsmooth'), 'click', smoothChosen); on($('ncorner'), 'click', () => toggleCurve(chosen()));
on($('nadd'), 'click', () => { const [k, l] = [...chosen()][0] || []; if (l) { const e = entries(work.get(cur.id))[k], n = nodesOf(e.s, level()).length; if (n > 1) addNode(k, Math.min(l[0], n - 2), .5); } });
function nudge(dx, dy) { const m = chosen(); editNodes([...m.keys()], l => { for (const [k, v] of m) for (const i of v) { const q = l.get(k).N[i]; q[0] += dx; q[1] += dy; } }); }

// ---------- moving one piece ----------
function inside(p, x, y) { let c = false; for (let i = 0, j = p.length - 3; i < p.length; j = i, i += 3) if ((p[i + 1] > y) !== (p[j + 1] > y) && x < (p[j] - p[i]) * (y - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; }
function pieceAt(a) {                                       // the stroke, dot or uploaded blob under the pointer, as entry numbers
  const all = entries(work.get(cur.id)), slack = 5 / cssPt();
  for (let k = all.length - 1; k >= 0; k--) {
    const e = all[k], x = a[0] - e.x, y = a[1] - e.y, p = e.s.p;
    if (!e.s.closed) {
      for (let i = 0; i < p.length; i += 3) { const j = Math.max(0, i - 3), ux = p[i] - p[j], uy = p[i + 1] - p[j + 1], l = ux * ux + uy * uy || 1, t = Math.max(0, Math.min(1, ((x - p[j]) * ux + (y - p[j + 1]) * uy) / l)); if (Math.hypot(p[j] + t * ux - x, p[j + 1] + t * uy - y) < p[i + 2] * e.s.w / 2 + slack) return [k]; }
    } else {
      const mates = all.map((o, i) => [o, i]).filter(([o]) => o.s.closed && o.list === e.list && o.shape === e.shape), hit = mates.filter(([o]) => inside(o.s.p, x, y)); if (!hit.length) continue;
      const size = o => { let s = 0; const q = o.s.p; for (let i = 3; i < q.length; i += 3) s += q[i - 3] * q[i + 1] - q[i] * q[i - 2]; return Math.abs(s); }, outer = hit.reduce((m, o) => size(o[0]) > size(m[0]) ? o : m);
      return mates.filter(([o, i]) => i === outer[1] || inside(outer[0].s.p, o.s.p[0], o.s.p[1])).map(([, i]) => i);
    }
  }
  return null;
}

// ---------- drawing board ----------
let cur = T.cells.find(c => c.t === 'ب'), group = 'letter', scale = 1, tool = 'pen', live = null;
const gG = $('guide').getContext('2d'), gI = $('ink').getContext('2d');
// Zoom of the board itself: redrawn sharp at every size, so fine points can be placed exactly
const view = { z: 1, x: 0, y: 0 }; let base = 1, zoomFrame = 0;
function zoomTo(z, px, py, qx = px, qy = py, from = view) { // the spot of the sheet at (px, py) in the 'from' view goes to (qx, qy); all in canvas pixels
  z = Math.max(1, Math.min(8, z)); const c = $('ink'), k = z / from.z; view.x = Math.min(0, Math.max(c.width * (1 - z), qx - (px - from.x) * k)); view.y = Math.min(0, Math.max(c.height * (1 - z), qy - (py - from.y) * k)); view.z = z; scale = base * z;
  $('zoom').hidden = z < 1.01; $('zoom').firstChild.textContent = Math.round(z * 100) + '%'; if (!zoomFrame) zoomFrame = requestAnimationFrame(() => { zoomFrame = 0; paintGuide(gG, scale, cur, false, view); redraw(); });
}
function onCanvas(x, y) { const r = $('ink').getBoundingClientRect(), k = $('ink').width / r.width; return [(x - r.left) * k, (y - r.top) * k]; }
on($('zoom'), 'click', () => zoomTo(1, 0, 0));
on($('paper'), 'wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const [x, y] = onCanvas(e.clientX, e.clientY); zoomTo(view.z * Math.exp(-e.deltaY * (e.deltaMode ? .05 : .01)), x, y); }, { passive: false });      // trackpad pinch, or Ctrl and the wheel
function fit() {
  const b = $('paper'); b.style.aspectRatio = `${cur.w}/${T.h}`;
  const r = b.getBoundingClientRect(), css = Math.min(r.width / cur.w, r.height / T.h); base = css * Math.min(3, devicePixelRatio || 1); view.x *= base * view.z / scale || 1; view.y *= base * view.z / scale || 1; scale = base * view.z;
  for (const c of [$('guide'), $('ink')]) { c.width = Math.round(cur.w * base); c.height = Math.round(T.h * base); c.style.width = cur.w * css + 'px'; c.style.height = T.h * css + 'px'; }
  paintGuide(gG, scale, cur, false, view); redraw(); buttons();
}
function buttons() {
  if (odd && !work.get(cur.id)?.strokes.includes(odd.s)) warn(null);                // the stroke was undone or cleared
  nodeBar(); const w = work.get(cur.id); $('cform').textContent = pending(cur) ? sub(cur) + '، ارسم النقاط لإكماله' : sub(cur); $('undo').disabled = !w?.strokes.length; $('redo').disabled = !w?.redo.length; $('clear').disabled = !w || (!w.strokes.length && !w.mask); simpInfo(); joinInfo(); sources(); ownBar(); }
function show(c, focus) {
  $('fewtext').hidden = true; if (c !== cur && view.z > 1) { view.z = 1; view.x = view.y = 0; $('zoom').hidden = true; } if (c !== cur) { warn(null); sel.clear(); }
  cur = c; $('cname').textContent = title(c);
  if (group !== c.k) { group = c.k; tabs(); tiles(); } else document.querySelectorAll('.tile').forEach(t => t.setAttribute('aria-current', t.dataset.id === c.id));
  fit(); if (focus) document.querySelector('.studio').scrollIntoView({ block: 'start' });
}
function fullscreen(v) { document.body.classList.toggle('full', v); $('full').setAttribute('aria-pressed', v); fit(); }
const step = d => { const c = T.cells[T.cells.indexOf(cur) + d]; if (c) show(c); };
function touched(id) { const t = document.querySelector(`.tile[data-id="${CSS.escape(id)}"]`); traced.delete(id); widths.delete(id); shapes.delete(id); store.put(id); if (t && byId.has(id)) thumb(t); measureSoon(); }
function changed() { touched(cur.id); redraw(); buttons(); count(); }
const pos = e => {
  const r = $('ink').getBoundingClientRect(); let f = pen.pressure && e.pointerType === 'pen' ? .35 + 1.1 * Math.max(.05, e.pressure) : 1;
  return [+(((e.clientX - r.left) * $('ink').width / r.width - view.x) / scale).toFixed(2), +(((e.clientY - r.top) * $('ink').height / r.height - view.y) / scale).toFixed(2), +f.toFixed(2)];
};
// Pen options. Pressure only comes from real pens (Apple Pencil, Wacom, S Pen); mouse and finger report none.
const pen = { v: 2, few: true, pressure: true, tilt: true, angle: 60, steady: 2, only: null, open: innerWidth > 700 && innerHeight > 940 };      // only: draw with the pen alone; null until a pen is seen
try { const old = JSON.parse(localStorage.getItem('khat-pen') || '{}'); if (old.v !== 2) { delete old.tilt; old.v = 2; } Object.assign(pen, old); } catch { /* storage is off */ }      // tilt used to be off unless asked for
const savePen = () => { try { localStorage.setItem('khat-pen', JSON.stringify(pen)); } catch { /* storage is off */ } };
// Stabiliser: the ink is pulled by a short string, so tremor inside its length never shows, then eased a little.
function steady(a, end) {
  const o = live.soft, L = pen.steady * .5, R = pen.steady * .28; if (!o || !L) { live.soft = { at: a, raw: a }; return [a]; }
  const pull = k => { o.at = o.at.map((v, i) => v + (a[i] - v) * k); return o.at.map(v => +v.toFixed(2)); };
  if (end) { const left = Math.hypot(a[0] - o.at[0], a[1] - o.at[1]), n = Math.ceil(left / .8); return Array.from({ length: n }, (_, i) => pull(1 / (n - i))); }
  const d = Math.hypot(a[0] - o.raw[0], a[1] - o.raw[1]), far = Math.hypot(a[0] - o.at[0], a[1] - o.at[1]); o.raw = a;
  return far <= R ? [] : [pull((far - R) / far * (1 - Math.exp(-d / L)))];
}
// Tilt reaches a page in different ways. Safari may leave it out of some pointer events and give it only in touch events,
// so each source is tried and an event that claims the pen is exactly upright is not believed while another says otherwise.
let hand = null, parent = null;                             // last tilt seen in a touch event; the event that holds the coalesced ones
function lean(e) {                                          // how far the pen stands up, where it points and how it is rolled, in radians
  const roll = (e.twist || parent?.twist || 0) * Math.PI / 180;
  for (const q of [e, parent]) {
    if (!q) continue; if (q.tiltX || q.tiltY) { const x = Math.tan(q.tiltX * Math.PI / 180), y = Math.tan(q.tiltY * Math.PI / 180); return { up: Math.atan(1 / Math.hypot(x, y)), to: Math.atan2(y, x), roll }; }
    if (q.altitudeAngle > 0 && q.altitudeAngle < 1.55) return { up: q.altitudeAngle, to: q.azimuthAngle || 0, roll };
  }
  return hand ? { ...hand, roll } : { up: Math.PI / 2, to: 0, roll };
}
for (const t of ['touchstart', 'touchmove']) on($('ink'), t, e => {
  for (const q of e.touches) if (q.touchType === 'stylus' || (q.altitudeAngle > 0 && q.altitudeAngle < 1.55)) { hand = { up: q.altitudeAngle, to: q.azimuthAngle || 0 }; sawPen(); tiltInfo(hand); }
}, { passive: true });
let pens = 0, leaned = false;
function sawPen() { pens++; if (pen.only == null) { pen.only = true; savePen(); panel(); say1('رأيت قلمك! الآن الإصبع لا يرسم، وضغطة بإصبعين تتراجع.'); } }
function tiltInfo(l) { if (l.up < 1.5) leaned = true; $('tiltv').textContent = leaned ? `${Math.round(90 - l.up * 180 / Math.PI)}°` : pens > 25 ? 'قلمك لا يرسل الميلان' : ''; }
on(document, 'pointermove', e => { if (e.pointerType === 'pen') { if (pen.only == null) sawPen(); pens++; if (pen.open) tiltInfo(lean(e)); } }, { passive: true });
const spread1 = l => 1.9 * Math.max(0, 1 - l.up / 1.05);      // starts once the pen leans about 30 degrees
const nibFor = l => pen.angle - Math.atan2(Math.sin(l.to + l.roll - Math.PI / 4), Math.cos(l.to + l.roll - Math.PI / 4)) * 180 / Math.PI;
function showTip(e) {                                       // the pen's own tip, drawn where it is and turned as it is held
  const t = $('tip'), draws = tool === 'pen' || tool === 'reed', l = pen.tilt && e.pointerType === 'pen' ? lean(e) : null, tilted = l && l.up < 1.5; if (!draws || e.pointerType === 'touch') { t.hidden = true; return; }
  const b = $('paper').getBoundingClientRect(), k = cssPt(), w = +$('size').value * k, reed = tool === 'reed', a = reed ? (tilted ? nibFor(l) : pen.angle) : tilted ? -l.to * 180 / Math.PI : 0, long = reed ? w : w * (1 + (tilted ? spread1(l) : 0));
  t.hidden = false; t.style.width = long + 'px'; t.style.height = (reed ? Math.max(3, w * .16) : w) + 'px'; t.style.transform = `translate(${e.clientX - b.left - long / 2}px,${e.clientY - b.top - (reed ? Math.max(3, w * .16) : w) / 2}px) rotate(${-a}deg)`;
  if (reed && tilted) nibInfo(Math.round((a % 180 + 180) % 180)); if (tilted) { $('dial').hidden = false; $('needle').style.transform = `rotate(${l.to * 180 / Math.PI}deg) scaleX(${Math.max(.15, 1 - l.up / (Math.PI / 2))})`; }
}
for (const t of ['pointermove', 'pointerdown', 'pointerover']) on($('ink'), t, showTip, { passive: true });
on($('ink'), 'pointerleave', () => { $('tip').hidden = true; }); on($('ink'), 'pointerup', e => { if (e.pointerType === 'pen') $('tip').hidden = true; });
function leanPen(e) {                                       // records the lean of a round pen along the stroke
  const s = live.s; if (!pen.tilt || s.m !== 'pen' || e.pointerType !== 'pen') return; const l = lean(e), x = spread1(l); if (x < .04 && !s.lean) return;
  let L = 0; const p = s.p; for (let i = 3; i < p.length; i += 3) L += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2]); let d = l.to * 180 / Math.PI; s.lean ||= L > .5 ? [0, d, 0] : []; const t = s.lean; if (t.length) while (d - t.at(-2) > 90) d -= 180; if (t.length) while (d - t.at(-2) < -90) d += 180;
  const r = [+L.toFixed(1), +d.toFixed(1), +x.toFixed(2)]; if (!t.length || L > t.at(-3) + .8) t.push(...r); else if (t.length > 3) t.splice(-2, 2, r[1], r[2]);
}
function turnNib(e) {                                       // turning the pen in the hand turns the nib, starting from the chosen angle
  const s = live.s; if (!pen.tilt || s.m !== 'reed' || e.pointerType !== 'pen') return; const l = lean(e), h = l.to + l.roll, p = s.p;
  if (l.up > 1.45 && !l.roll) return;                       // upright: the direction means nothing
  // the slider's angle is for a pen that leans to the lower right, as a right hand holds it; lean it elsewhere and the nib turns with it
  if (live.hold == null) { live.hold = h; live.nib = nibFor(l); s.turn = [0, +live.nib.toFixed(1)]; s.a = Math.round(live.nib); return; }
  const d = Math.atan2(Math.sin(h - live.hold), Math.cos(h - live.hold)); live.hold = h; live.nib -= d * 180 / Math.PI; let L = 0; for (let i = 3; i < p.length; i += 3) L += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2]);
  if (L > s.turn.at(-2) + .8 || s.turn.length < 4 && L > .1) s.turn.push(+L.toFixed(1), +live.nib.toFixed(1)); else if (s.turn.length > 2) s.turn[s.turn.length - 1] = +live.nib.toFixed(1);
}
function pane(k) { for (const b of $('panes').children) { const on = b.dataset.p === k; b.setAttribute('aria-selected', on); $('p-' + b.dataset.p).hidden = !on; } if (k === 'join') joinInfo(); }
on($('panes'), 'click', e => { if (e.target.dataset.p) pane(e.target.dataset.p); });
function nibInfo(now = pen.angle) {
  const draws = ['pen', 'reed', 'erase'].includes(tool); $('size').parentElement.hidden = $('ruler').hidden = !draws; $('options').hidden = !draws; $('more').hidden = !draws || !pen.open; $('movehint').hidden = tool !== 'move'; $('fewbox').hidden = tool === 'move' || tool === 'erase';
  $('reedbox').hidden = tool !== 'reed'; $('angle').value = pen.angle; $('anglev').textContent = now + '°'; if (tool !== 'reed') return;
  const v = $('nib'), g = v.getContext('2d'), w = +$('size').value, s = { m: 'reed', w, a: now }; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, v.width, v.height); g.setTransform(v.width / 100, 0, 0, v.width / 100, 0, 0);
  const arc = []; for (let k = 0; k <= 24; k++) { const t = k / 24; arc.push(82 - 50 * t, 12 + 22 * Math.sin(t * Math.PI), 1); } stroke(g, { ...s, p: arc }); stroke(g, { ...s, p: [13, 20, 1] });      // a bowl and the nib itself
}
on($('angle'), 'input', () => { pen.angle = +$('angle').value; nibInfo(); savePen(); });
let ruler = false;                                          // the on-screen switch, for touch; Shift does the same
function extend(a, straight) {                              // add a point, or pull a straight line from where Shift went down
  const p = live.s.p, n = p.length; live.last = a;
  if (!straight) {
    if (live.from != null) { live.from = null; p.push(...p.slice(-3)); }             // line done: a repeated point keeps its corner sharp
    else if (Math.hypot(a[0] - p[n - 3], a[1] - p[n - 2]) > .7) p.push(...a);
    return;
  }
  live.from ??= n; const o = p.slice(live.from - 3, live.from); p.length = live.from;
  let [x, y] = a; const dx = Math.abs(x - o[0]), dy = Math.abs(y - o[1]);
  if (dy < dx * .07) y = o[1]; else if (dx < dy * .07) x = o[0];                     // within 4 degrees: exactly level or upright
  if (dx + dy > .7) p.push(...o, x, y, o[2]);
}
// Touch gestures, as in Procreate: tap with two fingers to undo, with three to redo. When only the pen draws, a double tap with one finger also undoes.
const fingers = new Map(); let gesture = null, lastTap = 0;
function dropStroke() { if (!live) return; if (live.s) { const l = get(cur.id).strokes; if (l.at(-1) === live.s) l.pop(); } else if (live.prev) work.set(cur.id, live.prev); live = null; redraw(); buttons(); }
const spot = $('paper').parentElement;
on(spot, 'pointerdown', e => {
  if (e.pointerType !== 'touch' || e.target.closest('button')) return; if (!fingers.size) gesture = { t: performance.now(), most: 0, moved: false };
  fingers.set(e.pointerId, [e.clientX, e.clientY, e.clientX, e.clientY]); gesture.pinch = null; gesture.most = Math.max(gesture.most, fingers.size); if (fingers.size > 1 && live?.touch) dropStroke();       // the first finger had begun a line
}, true);
on(document, 'pointermove', e => { const a = fingers.get(e.pointerId); if (!a) return; a[2] = e.clientX; a[3] = e.clientY;
  if (fingers.size === 2 && gesture.most === 2) {           // two fingers: spread to zoom, slide to move
    const [p, q] = [...fingers.values()], d = Math.hypot(p[2] - q[2], p[3] - q[3]), m = [(p[2] + q[2]) / 2, (p[3] + q[3]) / 2], s = gesture.pinch ||= { d, m, go: false };
    if (!s.go && (Math.abs(d - s.d) > 12 || Math.hypot(m[0] - s.m[0], m[1] - s.m[1]) > 14)) { s.go = gesture.moved = true; s.d = d; s.m = m; s.view = { ...view }; }
    if (s.go) zoomTo(s.view.z * d / s.d, ...onCanvas(...s.m), ...onCanvas(...m), s.view); return;
  }
  if (Math.hypot(e.clientX - a[0], e.clientY - a[1]) > 18) gesture.moved = true;
}, { passive: true });
for (const t of ['pointerup', 'pointercancel']) on(document, t, e => {
  if (!fingers.delete(e.pointerId) || fingers.size) return; const g = gesture, now = performance.now(), quick = t === 'pointerup' && !g.moved && now - g.t < 450; gesture = null;
  if (!quick) { if (pen.only && g.most === 1 && g.moved && view.z === 1) say1('الإصبع لا يرسم الآن. تغيّره من «خيارات القلم».'); lastTap = 0; return; }
  if (g.most === 2) act(undo, 'undo'); else if (g.most === 3) act(redo, 'redo'); else if (pen.only && now - lastTap < 350) { lastTap = 0; act(undo, 'undo'); } else lastTap = now;
}, true);
function act(f, id) { const can = !$(id).disabled; if (can) f(); say1(can ? (id === 'undo' ? 'تراجعت خطوة.' : 'أعدت الخطوة.') : id === 'undo' ? 'لا شيء لأتراجع عنه.' : 'لا شيء لأعيده.'); }
on($('ink'), 'pointerdown', e => {
  if (e.pointerType === 'pen') sawPen();
  if (e.pointerType === 'touch' && fingers.size > 1) return;                        // part of a gesture
  if (live && live.touch && e.pointerType === 'pen') { if (live.s?.p) get(cur.id).strokes.pop(); else if (live.prev) work.set(cur.id, live.prev); live = null; }      // the palm landed first
  if (e.button || live || (pen.only && e.pointerType === 'touch')) return;
  e.preventDefault(); $('ink').focus({ preventScroll: true }); try { $('ink').setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
  const w = work.get(cur.id), start = { id: e.pointerId, touch: e.pointerType === 'touch' };
  if (tool === 'edit') {
    editDown(e, start); nodeBar(); redraw(); return;
  }
  if (tool === 'move') {
    if (!has(cur.id)) return; const piece = pieceAt(pos(e)), all = entries(w);
    if (piece && piece.length < all.length) { live = { ...start, from0: pos(e), prev: w, piece }; return; }            // one part; elsewhere on the sheet the whole letter moves
    live = { id: e.pointerId, touch: e.pointerType === 'touch', at: pos(e), s: { m: 'move', x: 0, y: 0 } }; get(cur.id).strokes.push(live.s); return;
  }
  parent = null; const size = +$('size').value; const a = pos(e); live = { id: e.pointerId, touch: e.pointerType === 'touch', born: performance.now(), soft: { at: a, raw: a }, s: { m: tool, w: tool === 'erase' ? size * 2 : size, p: [...a], ...(tool === 'reed' && { a: pen.angle }) } }; turnNib(e); leanPen(e);
  get(cur.id).strokes.push(live.s); redraw();
});
on($('ink'), 'pointermove', e => {
  if (!live || e.pointerId !== live.id) return;
  if (live.prev) {                                          // dragging a point or one piece
    const a = pos(e); let dx = a[0] - live.from0[0], dy = a[1] - live.from0[1]; if (!live.t && !live.box && Math.hypot(dx, dy) * cssPt() < 3) return; tap = null;
    if ((e.shiftKey || ruler) && live.edit?.kind !== 'box') { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
    if (live.edit) { editMove(e, dx, dy); if (live.box) nodeBar(); redraw(); return; }
    if (!live.t) { const r = editable(live.prev, live.piece); live.t = r.t; live.own = r.own; live.base = r.own.map(o => ({ ...o })); work.set(cur.id, r.t); }
    live.own.forEach((o, i) => shifted(o, live.base[i], dx, dy));
    redraw(); return;
  }
  if (live.at) {                                            // moving: Shift keeps it level or upright
    const a = pos(e); let x = a[0] - live.at[0], y = a[1] - live.at[1]; if (e.shiftKey || ruler) { if (Math.abs(x) > Math.abs(y)) y = 0; else x = 0; }
    live.s.x = +x.toFixed(2); live.s.y = +y.toFixed(2); redraw(); return;
  }
  parent = e; const all = e.getCoalescedEvents?.() || [], straight = ruler || e.shiftKey;
  for (const q of all.length && !straight ? all : [e]) { const a = pos(q); live.raw = a; if (straight) { live.soft = { at: a, raw: a }; extend(a, true); } else for (const b of steady(a)) extend(b, false); if (!straight) { turnNib(q); leanPen(q); } }
  redraw();
});
for (const t of ['pointerup', 'pointercancel']) on($('ink'), t, e => { if (!live || e.pointerId !== live.id) return; const s = live.s;
  if (live.edit) return editUp(e);
  if (live.prev) { const { prev, t } = live; live = null; if (t) commit(prev, t); return; }
  if (s.p && live.raw && live.from == null && pen.steady) for (const b of steady(live.raw, true)) extend(b, false);   // let the ink catch up with the hand
  if (pen.few && s.p && s.m !== 'erase') { const v = level(), N = thin(v ? simplify(s.p, v).p : s.p); if (N) { s.nodes = N; s.nl = v; s.p = curve(N); } }       // keep only the points the line needs
  live = null; if (s.m === 'move' && !s.x && !s.y) { get(cur.id).strokes.pop(); return; } get(cur.id).redo = []; changed(); if (s.m === 'pen' || s.m === 'reed') checkWidth(s); });
const undo = () => { const w = work.get(cur.id); if (!w?.strokes.length) return; const s = w.strokes.at(-1); if (s.m === 'snap') Object.assign(w, s.prev); else w.strokes.pop(); w.redo.push(s); changed(); };
const redo = () => { const w = work.get(cur.id); if (!w?.redo.length) return; const s = w.redo.pop(); if (s.m === 'snap') Object.assign(w, s.next); else w.strokes.push(s); changed(); };
on($('undo'), 'click', undo); on($('redo'), 'click', redo); on($('prev'), 'click', () => step(-1)); on($('full'), 'click', () => fullscreen(!document.body.classList.contains('full'))); on($('next'), 'click', () => step(1));
on($('clear'), 'click', () => { work.delete(cur.id); changed(); });
on($('tool'), 'click', e => { const hit = e.target.closest('[data-t]'); if (!hit) return; tool = hit.dataset.t; pane('tool'); sel.clear(); $('ink').style.cursor = { move: 'move', edit: 'default' }[tool] || ''; nibInfo(); buttons(); redraw(); for (const b of $('tool').children) b.setAttribute('aria-pressed', b === hit); });
for (const t of ['keydown', 'keyup']) on(document, t, e => {                         // Shift pressed or released while the pointer rests
  if (e.key === 'Shift' && live?.last && !e.repeat && !ruler) { extend(live.last, t === 'keydown'); redraw(); }
});
on($('ruler'), 'click', () => { ruler = !ruler; $('ruler').setAttribute('aria-pressed', ruler); });
on(document, 'keydown', e => {
  if (/INPUT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'range') return;
  const mod = e.ctrlKey || e.metaKey; if (e.key === 'Escape') { if (sel.size) { sel.clear(); nodeBar(); redraw(); } else fullscreen(false); }
  if (mod && e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
  else if (mod && e.code === 'KeyY') { e.preventDefault(); redo(); }
  else if (tool === 'edit' && mod && e.code === 'KeyA') { e.preventDefault(); selectAll(); nodeBar(); redraw(); }
  else if (sel.size && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); dropNodes(); }
  else if (sel.size && /^Arrow/.test(e.key)) { e.preventDefault(); const d = (e.shiftKey ? 8 : 1) / cssPt() * 1.5; nudge(e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0, e.key === 'ArrowUp' ? -d : e.key === 'ArrowDown' ? d : 0); }
  else if (e.target === $('ink') && e.key === 'ArrowLeft') step(1);
  else if (e.target === $('ink') && e.key === 'ArrowRight') step(-1);
});

// ---------- cells overview ----------
function tabs() {
  $('tabs').replaceChildren(...GROUPS.map(([k, n]) => {
    const all = T.cells.filter(c => c.k === k), b = el('button', { role: 'tab' }, n, el('small', { textContent: `${all.filter(ready).length}/${all.length}` }));
    b.setAttribute('aria-selected', k === group); on(b, 'click', () => { const c = all.find(q => !has(q.id)) || all[0]; if (c) show(c); else { group = k; tabs(); tiles(); } }); return b;
  }));
}
function thumb(t) {
  const c = byId.get(t.dataset.id), v = t.firstChild, k = v.width / c.w, g = v.getContext('2d'), h = has(c.id);
  t.classList.toggle('has', h); t.classList.toggle('wait', h && pending(c)); if (h) paintInk(g, k, work.get(c.id)); else paintGuide(g, k, c, true);
}
function tiles() {
  $('tiles').className = group === 'swash' || group === 'own' ? 'wide' : '';
  $('tiles').replaceChildren(...T.cells.filter(c => c.k === group).map(c => {
    const w = c.w > 200 ? 440 : 240, t = el('button', { className: 'tile' }, el('canvas', { width: w, height: Math.round(w * T.h / c.w) }), [title(c), sub(c)].filter(Boolean).join('، '));
    t.dataset.id = c.id; t.setAttribute('aria-current', c === cur); on(t, 'click', () => show(c, true)); thumb(t); return t;
  }));
  if (group === 'own') { const b = el('button', { id: 'addown', className: 'tile', innerHTML: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>' }, 'أضف محرفًا'); on(b, 'click', openOwn); $('tiles').append(b); }
}
// ---------- glyphs of one's own ----------
function openOwn() { const d = $('owndlg'); $('ownt').value = $('ownn').value = ''; $('ownerr').hidden = true; d.querySelector('[value=draw]').checked = true; ownKind(); d.showModal(); }
function ownKind() { const blank = document.querySelector('[name=ownk]:checked').value === 'blank'; $('ownwrow').hidden = !blank; $('ownwv').textContent = $('ownw').value; }
for (const r of document.querySelectorAll('[name=ownk]')) on(r, 'change', ownKind); on($('ownw'), 'input', ownKind); on($('owncancel'), 'click', () => $('owndlg').close());
on($('ownform'), 'submit', e => {
  e.preventDefault(); const blank = document.querySelector('[name=ownk]:checked').value === 'blank', bad = m => { $('ownerr').textContent = m; $('ownerr').hidden = false; }; let t = $('ownt').value.normalize('NFC').trim();
  const there = t && T.cells.find(c => c.t === t && c.k !== 'swash'); if (there) { if (there.k === 'own') return bad('أضفت هذا المحرف من قبل.'); $('owndlg').close(); show(there, true); say1('هذا موجود في الخانات أصلًا، فتحته لك.'); return; }
  if ([...t].length > 24) return bad('اكتب 24 حرفًا كحد أقصى.'); if (blank && [...t].length > 1) return bad('المحرف الفارغ يكون لحرف واحد، أو اترك الخانة فارغة.');
  if (!t) { let u = 0xE000; while (own.some(o => o.t === String.fromCharCode(u))) u++; t = String.fromCharCode(u); }                        // no character given: a private code of its own
  const o = { id: 'own:' + t, t, n: $('ownn').value.trim() || (/[\ue000-\uf8ff]/.test(t) ? `محرف ${own.length + 1}` : t), ...(blank && { blank: true, adv: +$('ownw').value }) }, c = cellOf(o);
  own.push(o); saveOwn(); T.cells.push(c); byId.set(c.id, c); $('owndlg').close(); group = 'own'; show(c, true); tiles(); count(); say1(blank ? 'أضفت محرفًا فارغًا.' : 'محرف جديد! ارسمه كما تحب.');
});
function ownBar() {
  const c = cur.k === 'own' ? cur : null; $('ownbar').hidden = !c; if (!c) return; const one = [...c.t].length === 1, code = one ? 'U+' + c.t.codePointAt(0).toString(16).toUpperCase().padStart(4, '0') : '';
  $('owntext').textContent = c.blank ? `محرف فارغ بعرض ${c.adv} (${code}).` : !one ? `عندما تُكتب «${c.t}» يظهر رسمك مكانها كلها.` : /[\ue000-\uf8ff]/.test(c.t) ? `محرف خاص بك (${code}). ليس له زر في لوحة المفاتيح، فانسخه والصقه حيث تريد.` : `يظهر عند كتابة «${c.t}» (${code}).`; $('owncopy').hidden = false;
}
on($('owncopy'), 'click', async () => { try { await navigator.clipboard.writeText(cur.t); $('owncopy').textContent = 'نُسخ'; } catch { $('owncopy').textContent = 'تعذّر النسخ'; } setTimeout(() => { $('owncopy').textContent = 'انسخ المحرف'; }, 1500); });
on($('owntry'), 'click', async () => { if (!T.cells.some(ready)) return; await make(); $('try').value += ($('try').value ? ' ' : '') + cur.t; delete $('try').dataset.auto; grow(); });
let delArm = 0; on($('owndel'), 'click', () => {
  if (!delArm) { $('owndel').textContent = 'اضغط مرة أخرى'; delArm = setTimeout(() => { delArm = 0; $('owndel').textContent = 'احذف المحرف'; }, 3500); return; } clearTimeout(delArm); delArm = 0; $('owndel').textContent = 'احذف المحرف';
  const c = cur, i = T.cells.indexOf(c); own.splice(own.findIndex(o => o.id === c.id), 1); saveOwn(); T.cells.splice(i, 1); byId.delete(c.id); work.delete(c.id); store.put(c.id); const next = T.cells.find(q => q.k === 'own'); show(next || T.cells.find(q => q.t === 'ب')); tiles(); count();
});
function count() {
  const n = T.cells.filter(ready).length; cheer(n);
  $('done').textContent = n; $('total').textContent = `من ${T.cells.length} شكلًا، ولا يلزم إكمالها`;
  $('fill').style.width = n / T.cells.length * 100 + '%'; if (!making) $('make').disabled = !n; tabs();
}
// Nuqta, the dot that lives on the bar: says one short thing at a time
let said = -1, taught = false; const CHEERS = [[0, 'أهلًا! أنا نقطة. ابدأ بأي حرف تحبه.'], [1, 'أول حرف! بداية حلوة.'], [3, 'يدك بدأت تأخذ أسلوبها.'], [8, 'جرّب «أنشئ الخط» وشوف حروفك تتكلم.'], [15, 'انسخ الهياكل ووفّر على يدك نصف الطريق.'], [28, 'ثمانية وعشرون! كأنها أبجدية كاملة.'], [60, 'هذا صار خطًا له شخصية.'], [117, 'ما شاء الله، همّة خطّاط.'], [200, 'بقي القليل. أنا فخورة بك.'], [291, 'اكتملت كلها! هذا خطك أنت.']];
let cheerTimer = 0; function say1(t) { $('cheer').textContent = t; hop(); clearTimeout(cheerTimer); cheerTimer = setTimeout(() => { cheerTimer = 0; cheer(said); }, 3500); }
function hop() { const q = $('nuqta'); q.classList.remove('hop'); q.getBoundingClientRect(); q.classList.add('hop'); }
function cheer(n) {
  const k = CHEERS.filter(c => n >= c[0]).length - 1, wait = T.cells.find(c => has(c.id) && pending(c)); if (n > said && said >= 0) hop(); said = n; if (cheerTimer) return;
  if (!taught && join.on && joins(cur) && has(cur.id)) { taught = true; $('cheer').textContent = 'الجزء الأزرق هو الوصلة، أرسمه عنك في كل حرف.'; return; }
  $('cheer').textContent = wait && n ? `${wait.k === 'lig' ? wait.t : title(wait)} ينتظر نقاطه، لا تنسني!` : CHEERS[k][1];
}
on(document, 'pointermove', e => { const r = $('nuqta').getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2, l = Math.hypot(x, y) || 1; $('nuqta').style.setProperty('--x', (x / l * 3).toFixed(1) + 'px'); $('nuqta').style.setProperty('--y', (y / l * 3).toFixed(1) + 'px'); }, { passive: true });
let armed = 0, making = false;
on($('wipe'), 'click', () => {
  const reset = () => { clearTimeout(armed); armed = 0; $('wipe').textContent = 'حذف كل الرسومات'; $('wipe').classList.remove('sure'); };
  if (!armed) { $('wipe').textContent = 'اضغط مرة أخرى لتأكيد الحذف'; $('wipe').classList.add('sure'); armed = setTimeout(reset, 4000); return; }
  reset(); before = new Map(work); const n = T.cells.filter(c => has(c.id)).length; work.clear(); traced.clear(); widths.clear(); store.clear(); $('result').hidden = true; tiles(); fit(); count();
  if (n) { $('notetext').textContent = `حُذفت كل الرسومات (${n}).`; $('note').hidden = false; clearTimeout(noteTimer); noteTimer = setTimeout(() => { $('note').hidden = true; }, 30000); $('note').scrollIntoView({ block: 'nearest' }); }
});

// ---------- worksheet down and up ----------
const worksheet = () => Uint8Array.from(atob($('pdf').textContent.trim()), c => c.charCodeAt(0));
function download(bytes, type, name) {
  const a = el('a', { href: URL.createObjectURL(new Blob([bytes], { type })), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
on($('get'), 'click', () => download(worksheet(), 'application/pdf', 'Arabic_worksheet.pdf'));
let reader, busy = false;
function say(t, v) { const s = $('status'), bar = s.lastElementChild; s.hidden = !t; s.firstElementChild.textContent = t || ''; bar.hidden = v == null; if (v != null) bar.value = v; }
async function take(files) {
  files = [...files]; if (!files.length || busy) return;
  for (const f of files) if (await isBackup(f).catch(() => false)) return restore(f);             // a saved copy of the drawings, not a sheet
  busy = true; $('draw').scrollIntoView({ block: 'start' });
  try {
    say('أقرأ الملف…', 0); reader ||= new Reader(T, worksheet());
    const r = await reader.read(files, (i, n) => say(`أقرأ الصفحة ${i} من ${n}`, i / n));
    for (const [id, a] of r.ink) {
      const c = byId.get(id), m = crop(a, Math.round(c.w * Q), Math.round(T.h * Q));
      if (m) { work.set(id, { strokes: [], redo: [], mask: m }); traced.delete(id); store.put(id); }
    }
    const first = T.cells.find(c => r.ink.has(c.id)); if (first) show(first);
    tiles(); count();
    const bad = r.failed.length ? ` لم أتعرّف على: ${r.failed.slice(0, 4).join('، ')}${r.failed.length > 4 ? '…' : ''}. تأكد من ظهور المربعات السوداء الأربعة ومن أن الورقة منزّلة من هذا الموقع.` : '';
    if (r.ink.size) { say(`الأشكال المرسومة التي وجدتها: ${r.ink.size}.${bad}`); await make(); }
    else if (r.read.length) say(`قرأت الورقة ولم أجد فيها رسمًا. إن رسمت في تطبيق آخر فاحفظ الملف بعد الرسم ثم ارفعه.${bad}`);
    else say(bad.trim() || 'لا توجد في الملف صفحات رسم من ورقة هذا الموقع.');
  } catch (e) { console.error(e); say('تعذّرت قراءة الملف. تأكد أنه PDF أو صورة، وأنه غير محمي بكلمة مرور.'); }
  busy = false;
}
on($('file'), 'change', e => { take(e.target.files); e.target.value = ''; });
on(document, 'dragover', e => { e.preventDefault(); document.body.classList.add('drop'); });
on(document, 'dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
on(document, 'drop', e => { e.preventDefault(); document.body.classList.remove('drop'); take(e.dataTransfer.files); });

// ---------- font ----------
const WORDS = 'سلام محمد نور كتاب قلم بيت باب جميل شمس ورد دار مدرسة عطر غزال حفظ صحن نظيف هذه ضخم مثلث حلم بحر سماء خط ليل قمر'.split(' ');
const PRE = {
  'نص كامل': 'نص حكيم له سر قاطع وذو شأن عظيم مكتوب على ثوب أخضر ومغلف بجلد أزرق', 'بسملة': 'بسم الله الرحمن الرحيم',
  'تشكيل': 'الْعِلْمُ نُورٌ وَالْجَهْلُ ظَلَامٌ', 'أرقام': '٠١٢٣٤٥٦٧٨٩ 0123456789', 'تراكيب': 'محمد في الجبل، لمحة من الحب، كل سلام',
};
let font = null, face = null, seq = 0;
function glyph(c) {
  if (c.blank) return { contours: [], adv: c.adv, box: [0, 0, 0, 0] };
  const th = join.on && (joins(c) || c.t === '\u0640') ? joinWidth() : 0;
  if (traced.get(c.id)?.th !== th || !traced.has(c.id)) {
    traced.set(c.id, { th, g: traceCell(T, c, alphaOf(c, g => paintInk(g, Q, work.get(c.id)))[0], 2.6 + .45 * (work.get(c.id).simp || 0), th) });
  }
  return traced.get(c.id).g;
}
const familyName = () => $('family').value.trim() || 'خط يدي';
async function make(quiet) {
  const todo = T.cells.filter(ready), b = $('make'), label = 'أرسل رسوماتي وأنشئ الخط'; if (!todo.length || making) return;
  making = b.disabled = true; const drawn = new Map();
  try {
    if (join.on) for (let i = 0; i < todo.length; i++) if (joins(todo[i]) && !widths.has(todo[i].id)) { measure(todo[i]); if (i % 12 === 0) { b.textContent = 'أقيس الوصلات…'; await new Promise(r => setTimeout(r)); } }
    for (let i = 0; i < todo.length; i++) {
      const g = glyph(todo[i]); if (g) drawn.set(todo[i].id, g);
      if (i % 12 === 0) { b.textContent = `أركّب الخط ${Math.round(i / todo.length * 100)}%`; await new Promise(r => setTimeout(r)); }
    }
    if (!drawn.size) { say('الرسم الموجود صغير جدًا، فارسم حرفًا واحدًا على الأقل.'); return; }
    font = buildFont(T, drawn, familyName());
    const name = 'mine' + ++seq, f = new FontFace(name, font.bytes); await f.load();
    document.fonts.add(f); if (face) document.fonts.delete(face); face = f;
    $('try').style.fontFamily = `${name}, Alexandria, sans-serif`;
    const usable = c => font.codes.has(c.codePointAt(0)) && !font.missing.has(c);
    if (!$('try').value || $('try').dataset.auto) {
      const w = WORDS.filter(q => [...q].every(usable)).slice(0, 6), one = [...new Set(todo.filter(c => c.k !== 'mark' && c.k !== 'swash').map(c => c.t))];
      $('try').value = w.length ? w.join(' ') : one.slice(0, 16).join(' '); $('try').dataset.auto = '1';
    }
    $('rtitle').textContent = 'هذا خط يدك. اكتب به شيئًا!'; $('cheer').textContent = 'شوف! حروفك صارت خطًا حقيقيًا.'; hop(); $('result').hidden = false; grow(); if (!quiet) $('result').scrollIntoView({ block: 'start' });
  } catch (e) { console.error(e); font = null; say('حدث خطأ أثناء تركيب الخط. جرّب مرة أخرى.'); $('draw').scrollIntoView({ block: 'start' }); }
  finally { making = false; b.textContent = label; b.disabled = false; }
}
function grow() {
  const t = $('try'); if (!font || $('result').hidden) return;
  t.style.fontSize = $('fs').value + 'px'; t.style.lineHeight = $('lh').value;
  t.style.fontFeatureSettings = `"liga" ${+$('liga').checked}, "swsh" ${+$('swsh').checked}`;
  t.style.height = 'auto'; t.style.height = t.scrollHeight + 4 + 'px';
  const miss = [...new Set(t.value)].filter(c => /\S/.test(c) && (!font.codes.has(c.codePointAt(0)) || font.missing.has(c)));
  const word = own.filter(o => [...o.t].length > 1 && t.value.includes(o.t) && has(o.id)).map(o => o.t).join(''), rest = miss.filter(ch => !word.includes(ch)); miss.splice(0, miss.length, ...rest); const known = miss.map(ch => T.cells.find(c => c.t === ch)).filter(Boolean); $('miss').hidden = !miss.length;
  $('miss').replaceChildren(known.length ? 'حروف في النص لم ترسمها بعد وتظهر بخط بديل. اضغط لرسمها: ' : 'في النص رموز غير موجودة في الورقة، وتظهر بخط بديل.',
    ...known.map(c => { const b = el('button', { textContent: title(c) }); on(b, 'click', () => show(c, true)); return b; }));
}
on($('make'), 'click', () => make());
on($('save'), 'click', async () => { await make(true); if (font) download(font.bytes, 'font/ttf', familyName().replace(/[\\/:*?"<>|]/g, '') + '.ttf'); });
on($('try'), 'input', () => { delete $('try').dataset.auto; grow(); });
for (const i of ['fs', 'lh', 'liga', 'swsh']) on($(i), 'input', grow);
$('presets').append(...Object.entries(PRE).map(([k, v]) => { const b = el('button', { textContent: k }); on(b, 'click', () => { $('try').value = v; delete $('try').dataset.auto; grow(); }); return b; }));
$('family').value = 'خط يدي';
try { $('family').value = localStorage.getItem('khat-name') || 'خط يدي'; on($('family'), 'change', () => localStorage.setItem('khat-name', $('family').value)); } catch { /* storage is off */ }

// ---------- all drawings in one file ----------
let loaded = null, undoBack = null, backTimer = 0;          // loaded: settles when the stored drawings are in
function backSay(t, undo) { $('backtext').textContent = t; $('backmsg').hidden = !t; undoBack = undo || null; $('backundo').hidden = !undo; clearTimeout(backTimer); if (undo) backTimer = setTimeout(() => { undoBack = null; $('backundo').hidden = true; }, 60000); }
on($('backup'), 'click', async () => {
  await loaded; const cells = T.cells.filter(c => has(c.id)).map(c => [c.id, work.get(c.id)]); if (!cells.length && !own.length) return backSay('لا توجد رسومات بعد. ارسم حرفًا أولًا.');
  try { download(await pack({ cells, own, join, name: familyName() }), 'application/octet-stream', familyName().replace(/[\\/:*?"<>|]/g, '') + '.yadawi'); backSay(`حفظت نسخة فيها كل رسوماتك (${cells.length}). افتحها من «استعد نسخة» على أي جهاز.`); }
  catch (e) { console.error(e); backSay('تعذّر حفظ النسخة. جرّب مرة أخرى.'); }
});
on($('restore'), 'change', e => { const f = e.target.files[0]; if (f) restore(f); });
async function restore(file) {
  await loaded; let d; $('restore').value = ''; const see = () => $('backbox').scrollIntoView({ block: 'center' });
  try { d = await unpack(file); } catch (e) { backSay({ old: 'هذا المتصفح قديم ولا يستطيع فتح النسخة. حدّثه ثم جرّب مرة أخرى.', new: 'هذه النسخة محفوظة من إصدار أحدث للموقع. حدّث الصفحة ثم جرّب مرة أخرى.' }[e.why] || 'هذا الملف ليس نسخة رسومات من هذا الموقع، أو أنه تالف.'); return see(); }
  const was = { own: own.map(o => ({ ...o })), join: { ...join }, name: $('family').value, work: new Map() }, moved = new Map();
  for (const o of d.own) {
    const i = own.findIndex(q => q.id === o.id);
    if (i >= 0 && own[i].n !== o.n && /^[\ue000-\uf8ff]$/.test(o.t)) {                                     // two devices gave the same private code to different shapes
      const same = own.find(q => q.n === o.n && /^[\ue000-\uf8ff]$/.test(q.t)); let u = 0xE000; while (own.some(q => q.t === String.fromCharCode(u)) || d.own.some(q => q.t === String.fromCharCode(u))) u++;
      const id = o.id; o.t = same?.t || String.fromCharCode(u); o.id = 'own:' + o.t; moved.set(id, o.id); if (same) own[own.indexOf(same)] = o; else own.push(o);
    } else if (i >= 0) own[i] = o; else if (!byId.has(o.id) && !T.cells.some(c => c.t === o.t && c.k !== 'swash')) own.push(o);
  }
  syncOwn(); let n = 0, over = 0, lost = d.lost;
  for (const [k, w] of d.cells) { const id = moved.get(k) || k; if (!byId.has(id)) { lost++; continue; } if (has(id)) over++; was.work.set(id, work.get(id)); work.set(id, w); n++; }
  const settle = () => { $('result').hidden = true; for (const id of was.work.keys()) touched(id); if (!byId.has(cur.id)) cur = T.cells.find(c => c.t === 'ب'); warn(null); sel.clear(); joinChanged(); saveName(); tabs(); tiles(); show(cur); count(); };
  if (d.join) Object.assign(join, d.join); if (d.name) $('family').value = d.name; settle();
  const first = T.cells.find(c => has(c.id) && d.cells.some(([k]) => (moved.get(k) || k) === c.id)); if (first && !has(cur.id)) show(first);
  backSay(`استعدت ${n === 1 ? 'شكلًا واحدًا' : `رسومات ${n} من الأشكال`}.${over ? ` حلّت ${over} منها محل رسومات كانت هنا.` : ''}${lost ? ` وتخطيت ${lost} لأنها تالفة أو غير معروفة.` : ''}`, () => {
    own.splice(0, own.length, ...was.own); for (const [id, w] of was.work) if (w) work.set(id, w); else work.delete(id);
    syncOwn(); Object.assign(join, was.join); $('family').value = was.name; settle(); backSay('تراجعت، وعادت رسوماتك كما كانت.');
  }); see();
}
function syncOwn() {                                        // the cells of one's own glyphs follow the list
  for (const c of T.cells.filter(c => c.k === 'own')) byId.delete(c.id); T.cells.splice(0, T.cells.length, ...T.cells.filter(c => c.k !== 'own'), ...own.map(cellOf)); for (const c of T.cells) byId.set(c.id, c);
  cur = byId.get(cur.id) || cur; saveOwn();
}
function saveName() { try { localStorage.setItem('khat-name', $('family').value); } catch { /* storage is off */ } }
on($('backundo'), 'click', () => undoBack?.());

// ---------- quick taps never zoom the page ----------
// touch-action alone does not stop it on every iPad. The second of two quick taps is taken from the browser and the click is made here instead.
{
  let from = null, last = { t: 0, x: 0, y: 0 };
  on(document, 'touchstart', e => { const q = e.changedTouches[0]; from = e.touches.length === 1 ? { x: q.clientX, y: q.clientY } : null; if (e.touches.length > 1 && e.cancelable && e.target.closest?.('.studio')) e.preventDefault(); }, { passive: false, capture: true });
  on(document, 'touchend', e => {
    const q = e.changedTouches[0], tap = from && !e.touches.length && Math.hypot(q.clientX - from.x, q.clientY - from.y) < 12, quick = tap && e.timeStamp - last.t < 500 && Math.hypot(q.clientX - last.x, q.clientY - last.y) < 60;
    last = tap ? { t: e.timeStamp, x: q.clientX, y: q.clientY } : { t: 0, x: 0, y: 0 }; if (!quick || !e.cancelable || e.target.closest?.('textarea,select,input:not([type=checkbox],[type=radio])')) return;      // text keeps its double tap to select a word
    e.preventDefault(); const b = e.target.closest?.('button,a,label,summary,input'); if (b && !b.disabled) b.click();
  }, { passive: false, capture: true });
  on(document, 'dblclick', e => { if (!e.target.closest?.('textarea,input')) e.preventDefault(); });
}

// ---------- start ----------
on(window, 'resize', () => { if (!live) fit(); });
panel();
show(cur); theme(root.dataset.theme); count();
let width = 0;
new ResizeObserver(() => { if (width === innerWidth || live) return; width = innerWidth; fit(); grow(); }).observe(document.body);
loaded = store.load().then(() => { tiles(); fit(); count(); measureSoon(); });
document.fonts?.ready.then(() => fit());
