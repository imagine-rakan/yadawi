import T from './template.json';
import X from './extra.json';
import { BRUSHES, brushStroke, handLine, profiled, endsOf } from './brush.js';
import { Q, traceCell, joinWidths } from './trace.js';
import { setPaint, loopsOf, shifted, shift, inside, area, clean, flat, open, box as boxOf, erase, thicken, thickness, toShapes, onlyShapes, mirror, rotate, slice, divide, score } from './shape.js';
import { readFont, patchFont, quadSubs, psName } from './sfnt.js';
import { tr, en, comma, many, named } from './lang.js';
import EN from './en.js';
import { buildFont, loose, isLow } from './font.js';
import { pack, unpack, isBackup, roomOf, upmOf, fine, FREE } from './backup.js';
import { outlines, piecesOf, ringOf, slotsOf, wants } from './dots.js';
import { find } from './find.js';
import { infoOf, infoNames, linkOf, versionOf, SITE } from './info.js';
import { keeps, pressed, simplify, fewer, thin, without, curve, glide, handles, segment, bezier, relax, soften, tolerance, fitLoop, splitLine } from './simplify.js';
import { perfect, turned } from './perfect.js';
import { looksSvg, readSvg, parseD, boxOfSubs, svgItems } from './svgin.js';

const $ = id => document.getElementById(id), on = (e, t, f, o) => e.addEventListener(t, f, o);
const dense = () => Math.max(2, Math.min(3, devicePixelRatio || 1));      // board pixels to a screen pixel: never fewer than two, or the edge of a line shows its steps on an ordinary screen
const el = (tag, p = {}, ...kids) => { const e = Object.assign(document.createElement(tag), p); e.append(...kids); return e; };
// Cells on the later pages of the worksheet: sisters of its ligatures, other languages, shadda with a vowel.
T.pages = X.pages; Object.assign(T.names, X.names); T.rightOnly += X.rightOnly;
for (const c of X.cells) { const l = T.cells, i = c.after ? l.findLastIndex(o => o.t === c.after || o.after === c.after) : l.findLastIndex(o => o.k === c.k || o.k === 'mark'); l.splice(i + 1, 0, c); }
const byId = new Map(T.cells.map(c => [c.id, c]));
// Glyphs people add themselves: one character, a whole word that becomes one glyph, a shape of their own, or a blank of a set width
const own = []; try { own.push(...JSON.parse(localStorage.getItem('khat-own') || '[]')); } catch { /* storage is off */ }
const saveOwn = () => { try { localStorage.setItem('khat-own', JSON.stringify(own)); } catch { /* storage is off */ } };
const spent = new Set(), newUid = () => Math.random().toString(36).slice(2, 12);      // uid: tells apart two glyphs that got the same code and name on two devices
function newCode(also = []) { let u = 0xE000; while (spent.has(String.fromCharCode(u)) || [...own, ...also].some(o => o.t === String.fromCharCode(u))) u++; const t = String.fromCharCode(u); spent.add(t); return t; }      // a code is not given again while undo may still know it
function cellOf(o) { const base = T.cells[0], w = [...o.t].length > 1 ? 337.95 : 168.97, b = [...o.t].length > 1 ? 60 : 50; return { id: o.id, k: 'own', t: o.t, f: 'iso', n: o.n, blank: o.blank, part: o.part, adv: o.adv, p: 0, w, base: base.base, path: '', l0: b - 3.4, r0: w - b + 3.4, b0: b, b1: w - b, red: [], num: [] }; }
for (const o of own) { const c = cellOf(o); T.cells.push(c); byId.set(c.id, c); }
// Dots, the hamza and the marks of other languages are drawn once, in places of their own, and every letter takes its dots from there. They are not glyphs, so they stay out of T.cells.
const movePath = (d, x, y) => d.replace(/([A-Z])([^A-Z]*)/g, (_, c, l) => c + (l.match(/-?[\d.]+/g) || []).map((v, i) => +(+v + (c === 'H' ? x : c === 'V' ? y : i % 2 ? y : x)).toFixed(2)).join(' '));
// The first pages have a swash for one letter of each body only. The other letters get theirs here: the model of the letter itself, in the middle of the wider swash cell. X.swash: its page and place there.
{
  const ORDER = 'اأإآبتثجحخدذرزسشصضطظعغفقكلمنهةوؤيىئ', i = T.cells.findIndex(c => c.k === 'swash'), w = T.cells[i].w;
  const l = [...ORDER, ...Object.keys(X.names)].flatMap(t => ['iso', 'fin'].map(f => {
    const id = `swash:${t}:${f}`, c = byId.get(`letter:${t}:${f}`), x = (w - c.w) / 2, to = v => v == null ? v : v + x; if (byId.has(id)) return byId.get(id);
    const [p, px, py] = X.swash[id], n = { ...c, id, k: 'swash', ex: c.ex || 'swash', p, x: px, y: py, w, path: movePath(c.path, x, 0), l0: to(c.l0), r0: to(c.r0), b0: to(c.b0), b1: to(c.b1), jr: to(c.jr), red: c.red.map(q => [q[0] + x, q[1]]), num: c.num.map(q => [q[0] + x, q[1]]) }; byId.set(id, n); return n;
  }));
  T.cells.splice(i, T.cells.filter(c => c.k === 'swash').length, ...l);
}
const needsOf = k => k === 4 ? 1 : k === '^' ? 'v' : k;      // the drawing a kind of mark is made of
const far = (a, b) => a.reduce((n, v, i) => n + Math.abs(v - b[i]), 0);
const DOTS = [[1, 'ن', tr('نقطة', 'One dot')], [2, 'ت', tr('نقطتان', 'Two dots')], [3, 'ث', tr('ثلاث نقاط', 'Three dots')], ['h', 'أ', tr('همزة', 'Hamza')], ['m', 'آ', tr('مدّة', 'Madda')], ['k', 'ك', tr('علامة الكاف', 'Kaf mark')], ['g', 'گ', tr('شرطة الگاف', 'Gaf bar')], ['t', 'ٹ', tr('طاء صغيرة', 'Small tah')], ['o', 'ټ', tr('حلقة', 'Ring')], ['v', 'ڵ', tr('سبعة صغيرة', 'Small v')], ['u', 'ۇ', tr('ضمّة', 'Small damma')], ['i', 'ۈ', tr('ألف صغيرة', 'Small alef')], ['w', 'ٲ', tr('همزة متموجة', 'Wavy hamza')], ['s', 'ٱ', tr('همزة الوصل', 'Wasla')]].map(([dn, ch, n]) => {
  const base = byId.get(`letter:${ch}:iso`), wide = q => q.b[2] - q.b[0], all = outlines(dn === 'o' ? ringOf(ch, base.path).ring : base.path).sort((p, q) => wide(q) - wide(p) || 0), body = dn === 'o' ? null : (big => all.reduce((p, q) => far(q.b, big) < far(p.b, big) ? q : p))(piecesOf(base.path).reduce((p, q) => q.a > p.a ? q : p).b);      // the piece with the most ink; by its box alone a wide hamza would pass for the body of a thin alef
  const l = all.filter(q => q !== body && (!body || wide(q) > 8.5 || q.b[0] < body.b[0] || q.b[2] > body.b[2] || q.b[1] < body.b[1] || q.b[3] > body.b[3]));      // without the body and the hole in its head
  const at = k => (Math.min(...l.map(q => q.b[k])) + Math.max(...l.map(q => q.b[k + 2]))) / 2, w = base.w, takers = T.cells.filter(c => (c.k === 'letter' || c.k === 'lig' || c.k === 'swash') && wants(c.t, c.f).some(k => needsOf(k) === dn));
  return { id: 'dots:' + dn, k: 'dots', dn, ch, t: '', f: 'iso', n, takers: takers.filter(c => c.ex === 'lang'), langs: typeof dn === 'number' || takers.some(c => c.ex !== 'lang') ? null : [...new Set(takers.flatMap(c => c.langs))], p: 0, w, base: base.base, zoom: 3, path: movePath(l.map(q => q.d).join(''), w / 2 - at(0), T.h / 2 - at(1)), l0: w / 2 - 20, r0: w / 2 + 20, b0: w / 2 - 20, b1: w / 2 + 20, red: [], num: [] };
}); for (const c of DOTS) byId.set(c.id, c);
const GROUPS = [['letter', tr('الحروف', 'Letters')], ['dots', tr('النقاط والهمزة', 'Dots and hamza')], ['ext', tr('لغات أخرى', 'Other languages')], ['lig', tr('التراكيب', 'Ligatures')], ['swash', tr('السواش', 'Swashes')], ['feat', tr('خصائص الخط', 'Font features')], ['digit', tr('الأرقام', 'Digits')], ['sign', tr('الترقيم والرموز', 'Punctuation')], ['mark', tr('التشكيل', 'Marks')], ['own', tr('محارفي', 'My glyphs')]];
const sect = c => c.ex === 'lang' && c.k !== 'swash' ? 'ext' : c.k;               // the tab a cell lives under
const FORM = { iso: tr('منفصل', 'On its own'), ini: tr('أول الكلمة', 'Start of a word'), med: tr('وسط الكلمة', 'Middle of a word'), fin: tr('آخر الكلمة', 'End of a word') };
const title = c => c.k === 'own' || c.k === 'dots' || c.k === 'feat' ? c.n : c.n ? named(c.n) : c.k === 'lig' ? c.t : named(T.names[c.t] || c.t);
const sub = c => c.n && c.k !== 'lig' ? '' : (c.k === 'swash' ? tr('سواش، ', 'Swash, ') : '') + FORM[c.f];

// ---------- day and night ----------
const DAY = { ink: '#12141a', rgb: [18, 20, 26], join: '#1f4fd8', dash: '#d6dce3', rule: '#8a92a2', ext: '#e6e8ec', model: '#cfd2d8', kin: '#7a4df0', band: '#bcd5ff', mate: '#4a5264', grey: '#b9bfca' };
const NIGHT = { ink: '#f3f5fa', rgb: [243, 245, 250], join: '#4d8dff', dash: '#3a4050', rule: '#8089a0', ext: '#2c3240', model: '#4b5266', kin: '#b79bff', band: '#213a6e', mate: '#a9b1c4', grey: '#4d5466' };
const root = document.documentElement; let K = root.dataset.theme === 'dark' ? NIGHT : DAY;
function theme(v, keep) {
  root.dataset.theme = v; K = v === 'dark' ? NIGHT : DAY; masks = new WeakMap(); $('theme').setAttribute('aria-pressed', v === 'dark'); $('theme').title = $('theme').ariaLabel = v === 'dark' ? tr('الوضع النهاري', 'Day mode') : tr('الوضع الليلي', 'Night mode');
  if (keep) try { localStorage.setItem('khat-theme', v); } catch { /* storage is off */ } $('from').dataset.key = ''; tiles(); fit(); nibInfo();
}
on($('theme'), 'click', () => theme(root.dataset.theme === 'dark' ? 'light' : 'dark', true));
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => { let own; try { own = localStorage.getItem('khat-theme'); } catch { /* storage is off */ } if (!own) theme(e.matches ? 'dark' : 'light'); });

// ---------- what has been drawn: id -> {strokes, redo, mask} ----------
const work = new Map(), traced = new Map(), kept = new Map();      // kept: letters traced before the page was last closed, {id: {k, g}}, used again while nothing they hang on changed
const get = id => { if (!work.has(id)) work.set(id, { strokes: [], redo: [], mask: null }); return work.get(id); };
const bare = s => !!(s.no || s.items?.some(bare));      // no: a path without a stroke, there to be worked on; it has no ink and stays out of the font
const inky = s => s.m === 'copy' ? !!s.mask || s.items.some(inky) : !s.no && s.m !== 'erase' && s.m !== 'move' && s.m !== 'snap';      // a copy whose every piece was deleted is nothing but a shell
// Layers. work.get(id) is always the layer being drawn on, so every tool keeps working on one drawing. The others wait here, bottom first:
// {i: the layer drawn on, list: [{n: name, h: hidden, w: its drawing, null for the one drawn on}]}. A letter with one layer has no entry.
const layers = new Map(), layerSel = new Set();             // layerSel: more layers chosen with the one drawn on, to be moved together
let layerMulti = false;                                     // on a touch screen: taps choose layers until none is left
const litLayers = id => { const L = layers.get(id); return L ? L.list.map((l, j) => j === L.i ? work.get(id) : !l.h && l.w).filter(Boolean) : [work.get(id)]; };      // the layer drawn on is never hidden
const has = id => litLayers(id).some(w => !!w && (w.strokes.some(inky) || !!w.mask));
const some = id => has(id) || !!work.get(id)?.strokes.some(bare);      // something to choose and edit, with ink or without
function merged(id) {                                       // what the font is made from: the shown layers laid together, each with its own rubbing out worked in
  const l = litLayers(id), w = work.get(id); return l.length < 2 && l[0] === w ? w : { ...w, strokes: l.flatMap(q => flat(q.strokes, q.mask, q.simp || 0)), mask: null, redo: [] };
}

let masks = new WeakMap();
const softs = new WeakMap(), lines = new WeakMap();
function softMask(m, level) {                               // a little room around the crop, then a smoother edge
  let o = softs.get(m); if (o?.level === level) return o.m;
  const r = tolerance(level) * Q * .55, b = Math.ceil(r * 2), w = m.w + 2 * b, h = m.h + 2 * b, a = new Uint8Array(w * h); for (let y = 0; y < m.h; y++) a.set(m.a.subarray(y * m.w, (y + 1) * m.w), (y + b) * w + b);
  o = { level, m: { x: m.x - b, y: m.y - b, w, h, a: soften(a, w, h, r) } }; softs.set(m, o); return o.m;
}
const held = (s, level) => s.nodes && (s.ex || s.nl === level);      // its points stand as they are; ex: laid by hand with the pen tool, so smoothing never replaces them
function simpler(s, level) {
  if (!level || s.m === 'erase' || s === live?.s || held(s, level)) return s;
  const o = lines.get(s); if (o?.level === level && o.n === s.p.length && ['w', 'vw', 'wp', 'lc', 'le', 'a', 'rn'].every(k => o.s[k] === s[k])) return o.s;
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
    try { f(d.transaction('cells', 'readwrite').objectStore('cells')); } catch { say1($('saved').textContent = tr('هذا المتصفح لا يسمح بالحفظ التلقائي، فأنشئ خطك قبل إغلاق الصفحة.', 'This browser doesn’t allow automatic saving, so make your font before you close the page.'), 10000); }
  };
  return {
    put: id => tx(s => {
      const w = work.get(id), m = w?.mask, L = layers.get(id);
      if (!w || (!w.strokes.length && !m)) s.delete(id); else s.put({ strokes: w.strokes.filter(q => q.m !== 'snap'), simp: w.simp || 0, nd: w.nd || 0, jn: w.jn || null, mask: m && { x: m.x, y: m.y, w: m.w, h: m.h, a: m.a } }, id);
      if (!L) s.delete('#l:' + id); else s.put({ i: L.i, list: L.list.map((l, j) => ({ n: l.n, h: l.h, w: j === L.i ? null : { strokes: l.w.strokes.filter(q => q.m !== 'snap'), simp: l.w.simp || 0, mask: l.w.mask } })) }, '#l:' + id);
    }),
    clear: () => tx(s => { s.delete(IDBKeyRange.upperBound('#p:', true)); s.delete(IDBKeyRange.lowerBound('#p;')); }),      // all but the reference photos: deleting the drawings can be undone, and they are not drawings
    keep: (k, v) => tx(s => { if (v == null) s.delete(k); else s.put(v, k); }),
    read: async k => { const d = await open; if (!d) return null; return new Promise(r => { try { const q = d.transaction('cells').objectStore('cells').get(k); q.onsuccess = () => r(q.result ?? null); q.onerror = () => r(null); } catch { r(null); } }); },
    settled: async () => { const d = await open; if (d) await new Promise(r => { try { const t = d.transaction('cells', 'readwrite'); t.oncomplete = t.onerror = t.onabort = r; t.objectStore('cells').count(); } catch { r(); } }); },
    load: async () => {
      const d = await open; if (!d) return;
      await new Promise(r => {
        const q = d.transaction('cells').objectStore('cells').openCursor(); q.onerror = r;
        q.onsuccess = () => { const c = q.result; if (!c) { for (const [id, L] of layers) { get(id); L.list.forEach((l, j) => { if (j !== L.i) l.w = { strokes: l.w?.strokes || [], simp: l.w?.simp || 0, mask: l.w?.mask || null, redo: [] }; }); } return r(); } if (String(c.key).startsWith('#l:')) { if (byId.has(c.key.slice(3)) && c.value.list?.length > 1) layers.set(c.key.slice(3), { i: Math.max(0, Math.min(c.value.list.length - 1, c.value.i | 0)), list: c.value.list.map(l => ({ n: String(l.n).slice(0, 40), h: !!l.h, w: l.w })) }); } else if (String(c.key).startsWith('#t:')) kept.set(c.key.slice(3), c.value); else if (byId.has(c.key) && !work.has(c.key)) work.set(c.key, { strokes: c.value.strokes || [], simp: c.value.simp || 0, nd: c.value.nd || 0, jn: c.value.jn || null, redo: [], mask: c.value.mask || null }); c.continue(); };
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
/** A path line drawn as one even line, with the ends, corners and side the person chose, as in Illustrator's stroke panel. */
function lineStyled(g, s, n, X, Y) {
  const ring = n > 3 && Math.hypot(X(0) - X(n - 1), Y(0) - Y(n - 1)) < .01, al = ring ? s.al : null, path = new Path2D(); let px = null, py = null;
  for (let i = 0; i < (ring ? n - 1 : n); i++) { if (X(i) === px && Y(i) === py) continue; px = X(i); py = Y(i); i ? path.lineTo(px, py) : path.moveTo(px, py); } if (ring) path.closePath();
  g.save(); g.lineCap = s.lc || 'round'; g.lineJoin = s.lj || 'round'; g.miterLimit = 4; g.lineWidth = s.w * (al === 'in' || al === 'out' ? 2 : 1);
  if (al === 'in') g.clip(path);                            // inside: only the half that falls within the shape
  else if (al === 'out') { const o = new Path2D(); o.rect(-1e5, -1e5, 2e5, 2e5); o.addPath(path); g.clip(o, 'evenodd'); }
  g.stroke(path); g.restore();
}
const past = [], ahead = []; let present = null, acted = false, bulks = 0, onInk = false, typing = null;      // the history, see record()
let thickK = 1, dotK = 1;                                   // the width of every line, and the size of dots and marks, as tried before applying
function stroke(g, s, col = K.ink) {
  if (s.no) return;
  if (s.wp) s = { ...s, p: profiled(s), wp: null }; if (BRUSHES.includes(s.br)) { brushStroke(g, s, col, strokePlain); return; } strokePlain(g, s, col);
}
// The reed's nib: how far it reaches each way along its angle, and how thick it is. s.rn: its roundness, thickness over length; left out, a flat nib.
const nibOf = (s, f) => { if (s.rn == null) return [f / 2, Math.max(1, s.w * .16)]; const t = Math.max(1, Math.min(f, s.w * s.rn)); return [Math.max(.01, (f - t) / 2), t]; };      // never nothing: a path with no length paints no dot
function strokePlain(g, s, col) {
  const p = s.p, n = p.length / 3, X = i => p[i * 3], Y = i => p[i * 3 + 1], F = i => p[i * 3 + 2] * s.w;
  const mid = (i, j) => [(X(i) + X(j)) / 2, (Y(i) + Y(j)) / 2];
  g.globalCompositeOperation = s.m === 'erase' ? 'destination-out' : 'source-over';
  g.fillStyle = g.strokeStyle = col; g.lineCap = g.lineJoin = 'round';
  if (s.vw && s.m === 'pen' && !s.br && !s.lean && n > 1) { handLine(g, s, col); return; }
  if (s.m === 'reed') {                                     // flat nib at the chosen angle; 60 degrees makes a fatha thin
    const q = [], dir = nibAngles(s), thick = nibOf(s, s.w)[1], nib = i => [F(i), ...dir(i)], half = (i, j) => { const u = nib(i), v = nib(j); return u.map((e, k) => (e + v[k]) / 2); };
    for (let i = 0; i < n; i++) {
      const a = i ? mid(i - 1, i) : [X(0), Y(0)], b = i < n - 1 ? mid(i, i + 1) : [X(i), Y(i)], c = nib(i), ca = i ? half(i - 1, i) : c, cb = i < n - 1 ? half(i, i + 1) : c;      // width and angle change evenly between points, never in steps
      for (let k = 0; k <= 6; k++) { const t = k / 6, m = 1 - t, [f, dx, dy] = c.map((e, j) => m * m * ca[j] + 2 * m * t * e + t * t * cb[j]); q.push([m * m * a[0] + 2 * m * t * X(i) + t * t * b[0], m * m * a[1] + 2 * m * t * Y(i) + t * t * b[1], nibOf(s, f)[0], dx, dy, s.vw ? Math.max(.25, Math.min(thick, f)) : thick]); }
    }
    for (let i = 0; i < q.length; i++) {
      const a = q[Math.max(0, i - 1)], b = q[i]; g.lineWidth = b[5]; g.beginPath();
      g.moveTo(a[0] + a[3] * a[2], a[1] + a[4] * a[2]); g.lineTo(b[0] + b[3] * b[2], b[1] + b[4] * b[2]); g.lineTo(b[0] - b[3] * b[2], b[1] - b[4] * b[2]); g.lineTo(a[0] - a[3] * a[2], a[1] - a[4] * a[2]);
      g.closePath(); g.fill(); g.stroke();
    }
    if (s.vw) endsOf(s).forEach((k, j) => {                 // a round end: half an oval on the edge of the nib; a cut one: its corners sharp
      const e = q.at(-j), o = q[j ? Math.max(0, q.length - 8) : Math.min(7, q.length - 1)], x = e[0] - o[0], y = e[1] - o[1], l = Math.hypot(x, y); if (!l) return;
      if (k !== 'round') { const c = e[2] + e[5] / 2, h = e[5] / 2, z = (-e[4] * x + e[3] * y) < 0 ? -1 : 1, u = -e[4] * z * h, v = e[3] * z * h; g.beginPath(); g.moveTo(e[0] + e[3] * c, e[1] + e[4] * c); g.lineTo(e[0] + e[3] * c + u, e[1] + e[4] * c + v); g.lineTo(e[0] - e[3] * c + u, e[1] - e[4] * c + v); g.lineTo(e[0] - e[3] * c, e[1] - e[4] * c); g.closePath(); g.fill(); return; }
      const r = Math.abs(e[3] * y - e[4] * x) / l * e[2];
      g.lineWidth = e[5]; g.beginPath(); for (let i = 0; i <= 16; i++) { const t = i / 16 * Math.PI, c = Math.cos(t) * e[2], h = Math.sin(t) * r / l; g.lineTo(e[0] + e[3] * c + x * h, e[1] + e[4] * c + y * h); } g.closePath(); g.fill(); g.stroke();
    });
  } else if (s.lean) {                                      // a round pen laid on its side: the mark grows along the way it leans
    const at = alongLean(s), q = []; for (let i = 0; i < n; i++) { const a = i ? mid(i - 1, i) : [X(0), Y(0)], b = i < n - 1 ? mid(i, i + 1) : [X(i), Y(i)], [dx, dy, e] = at(i); for (let k = 0; k <= 4; k++) { const t = k / 4, m = 1 - t; q.push([m * m * a[0] + 2 * m * t * X(i) + t * t * b[0], m * m * a[1] + 2 * m * t * Y(i) + t * t * b[1], dx * e * s.w / 2, dy * e * s.w / 2, F(i)]); } }
    for (let i = 0; i < q.length; i++) { const a = q[Math.max(0, i - 1)], b = q[i]; g.lineWidth = b[4]; g.beginPath(); g.moveTo(a[0] + a[2], a[1] + a[3]); g.lineTo(b[0] + b[2], b[1] + b[3]); g.lineTo(b[0] - b[2], b[1] - b[3]); g.lineTo(a[0] - a[2], a[1] - a[3]); g.closePath(); g.fill(); g.stroke(); }
  } else if (n > 1 && (s.lc || s.lj || s.al)) lineStyled(g, s, n, X, Y);
  else if (n === 1) { g.beginPath(); g.arc(X(0), Y(0), F(0) / 2, 0, 7); g.fill(); }
  else for (let i = 0; i < n; i++) {
    g.beginPath(); g.lineWidth = F(i);
    if (i) g.moveTo(...mid(i - 1, i)); else g.moveTo(X(0), Y(0));
    if (i < n - 1) g.quadraticCurveTo(X(i), Y(i), ...mid(i, i + 1)); else g.lineTo(X(i), Y(i));
    g.stroke();
  }
  g.globalCompositeOperation = 'source-over';
}
const still = { x: 0, y: 0 };                               // where the sheet's corner sits on the canvas; moves only when the board is zoomed
function paintInk(g, k, w, o = still, id) {                                // k: pixels per point; id: the cell, to lay its other layers in too
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, g.canvas.width, g.canvas.height); if (!w) return;
  g.setTransform(k, 0, 0, k, o.x, o.y);
  const c = id && byId.get(id), L = id && layers.get(id); if (c) w = tried(c, w); if (L) { for (const [j, l] of L.list.entries()) { const q = j === L.i ? w : !l.h && tried(c, l.w); if (q) paintItems(g, q.strokes, q.mask, q.simp || 0); } return; }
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
setPaint((g, items, mask, level) => paintItems(g, items, mask, level));
const paths = new Map(), P = d => { if (!paths.has(d)) paths.set(d, new Path2D(d)); return paths.get(d); };
function paintGuide(g, k, c, small, o = still) {
  const jy = c.base - T.join * T.S, e = 90 * T.S;
  const L = -o.x / k, R = L + g.canvas.width / k, ln = (y, col, w, dash) => { g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.beginPath(); g.moveTo(dash ? Math.floor(L / 5) * 5 : L, y); g.lineTo(R, y); g.stroke(); g.setLineDash([]); };
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, g.canvas.width, g.canvas.height); g.setTransform(k, 0, 0, k, o.x, o.y);
  const shot = !small && photoNow(c); if (shot) { g.globalAlpha = 1 - shot.a / 100; g.drawImage(shot.img, shot.x, shot.y, shot.img.naturalWidth * shot.s, shot.img.naturalHeight * shot.s); g.globalAlpha = 1; }
  if (!small) {                                            // the space has no edge: the lines run on, and small crosses show how far it was carried
    const e = 300 * T.S * (k * 300 * T.S < 45 * dense() ? 2 : 1), top = -o.y / k, end = top + g.canvas.height / k, u = 2.6 * dense() / k; g.strokeStyle = K.dash; g.lineWidth = u * .4; g.beginPath();
    for (let x = c.w / 2 + Math.ceil((L - c.w / 2) / e) * e; x < R; x += e) for (let y = c.base + Math.ceil((top - c.base) / e) * e; y < end; y += e) { g.moveTo(x - u, y); g.lineTo(x + u, y); g.moveTo(x, y - u); g.lineTo(x, y + u); } g.stroke();
    if (c.k !== 'dots') { ln(c.base - 300 * T.S, K.dash, .5, [2.5, 2.5]); ln(c.base, K.rule, .6); } }
  // the guide shows the join as long as it will be in the font, not as long as on the printed sheet
  const jr = c.jr && Math.min(c.jr, c.r0 + 5 + join.len), jl = c.jl && Math.max(c.jl, c.l0 - 5 - join.len), drawn = !small && has(c.id);
  g.fillStyle = K.ext; if (c.circle) g.fill(P(c.circle));
  if (c.jr != null) g.fillRect(c.r0 - 2, c.base - e, jr - c.r0 + 2, e);
  if (c.jl != null) g.fillRect(jl, c.base - e, c.l0 + 2 - jl, e);
  if (!shot && (!small || !has(c.id))) { g.fillStyle = K.model; g.globalAlpha = has(c.id) ? .35 : 1; g.fill(P(c.path)); g.globalAlpha = 1; }      // the model only guides an empty letter: once drawn or copied it would hide what was made
  if (c.k === 'own' && (c.blank || !/[\ue000-\uf8ff]/.test(c.t))) { g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.direction = 'rtl'; const z = c.blank ? 20 : 78; g.font = `400 ${z}px "Segoe UI", "Geeza Pro", Tahoma, sans-serif`; const m = g.measureText(c.blank ? tr('فارغ', 'Blank') : c.t).width, k = Math.min(1, c.w * .72 / m); g.font = g.font.replace(/[\d.]+px/, z * k + 'px'); g.fillText(c.blank ? tr('فارغ', 'Blank') : c.t, c.w / 2, c.base); }
  if (small) return; if (pen.mates) paintMates(g, k, c, o);
  if (join.on && !drawn) {                                  // the shared join, where this letter will meet its neighbours
    const h = joinWidth(), band = (x0, x1) => { g.fillStyle = K.band; g.fillRect(x0, jy - h / 2, x1 - x0, h); g.strokeStyle = '#1f4fd8'; g.lineWidth = .5; g.setLineDash([2, 1.6]); for (const y of [jy - h / 2, jy + h / 2]) { g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); } g.setLineDash([]); };
    if (c.jr != null) band(c.r0, jr); if (c.jl != null) band(jl, c.l0);
  }
  if (pen.coords && c.k !== 'dots') { const u = cssPt(), x = c.w / 2; g.strokeStyle = g.fillStyle = K.mate; g.lineWidth = 1.5 / u; g.beginPath(); g.moveTo(x, c.base - 5 / u); g.lineTo(x, c.base + 5 / u); g.moveTo(x - 5 / u, c.base); g.lineTo(x + 5 / u, c.base); g.stroke(); g.font = `600 ${11 / u}px Alexandria, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText('0', x + 5 / u, c.base + 3 / u); }      // where the coordinates start
  if (c.k === 'dots') return; ln(jy, K.join, .7);
  { const u = cssPt(), name = (text, y, col, under) => { g.fillStyle = col; g.textBaseline = under ? 'top' : 'bottom'; g.fillText(text, L + 8 / u, y + (under ? 4 : -3) / u); }; g.font = `500 ${12 / u}px Alexandria, sans-serif`; g.textAlign = 'left'; g.direction = document.dir;      // each line by its name and its height in font units; the baseline's goes under it, as the blue line is close above
    if (!phone.matches || pen.coords) { name(`${tr('الارتفاع', 'Height')} ${shown(300)}`, c.base - 300 * T.S, K.mate); name(`${tr('الوصلات', 'Joins')} ${shown(T.join)}`, jy, K.join); name(tr('خط السطر 0', 'Baseline 0'), c.base, K.mate, true); } }
  if (pen.coords) { const d = +$('size').value * .707, x = R - d - 8 / cssPt(); g.fillStyle = K.join; g.globalAlpha = .28; for (let y = c.base - d; y - d >= c.base - 300 * T.S; y -= 2 * d) { g.beginPath(); g.moveTo(x, y - d); g.lineTo(x + d, y); g.lineTo(x, y + d); g.lineTo(x - d, y); g.fill(); } g.globalAlpha = 1; const u = cssPt(); g.font = `500 ${12 / u}px Alexandria, sans-serif`; g.textAlign = 'right'; g.textBaseline = 'bottom'; g.direction = document.dir; g.fillText(`${tr('نقاط القلم', 'Nib dots')} ${+(300 * T.S / (2 * d)).toFixed(1)}`, x + d, c.base - 300 * T.S - 3 / u); }      // the height counted in nib dots, as a calligrapher measures a letter
  const dot = (x, y, r, col) => { g.fillStyle = col; g.strokeStyle = '#fff'; g.lineWidth = .5; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke(); };
  if (pen.dots) for (const [x, y] of c.red) dot(x, y, 1.4, '#e5242a');
  if (!drawn) for (const j of [jr, jl]) if (j != null) dot(j, jy, 2.4, '#ffd400');
  g.font = '700 5.6px Alexandria, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (pen.nums) c.num.forEach(([x, y], i) => { if (x === c.jr) x = jr; else if (x === c.jl) x = jl; dot(x, y, 3.7, ['#12b76a', '#f79009'][i]); g.fillStyle = '#fff'; g.fillText(i + 1, x, y + .3); });
}

/** The drawn letters that share this one's body, as one faint shadow behind it: each is laid where its body meets this one. */
const mateLayer = el('canvas').getContext('2d'), mateOne = el('canvas').getContext('2d'); let mateKey = '';
const drawnMates = c => siblings(c).filter(q => has(q.id));
function paintMates(g, k, c, o) {
  const l = drawnMates(c), W = g.canvas.width, H = g.canvas.height; if (!l.length) return; const key = [c.id, k, o.x, o.y, W, H, K.kin, thickK, dotK, ...l.map(q => q.id + ':' + versions.get(q.id) + ':' + work.get(q.id).strokes.length)].join();
  if (key !== mateKey) {
    mateKey = key; for (const q of [mateLayer, mateOne]) { q.canvas.width = W; q.canvas.height = H; }
    for (const q of l) { const [x, y] = align(q, c); paintInk(mateOne, k, tried(q, work.get(q.id)), { x: o.x + x * k, y: o.y + y * k }); mateLayer.drawImage(mateOne.canvas, 0, 0); }      // apart, so what was rubbed out of one leaves the others alone
    mateLayer.globalCompositeOperation = 'source-in'; mateLayer.fillStyle = K.kin; mateLayer.fillRect(0, 0, W, H);
  }
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = .42; g.drawImage(mateLayer.canvas, 0, 0); g.restore();
}

// ---------- copying one form into another ----------
// Letters that share a body, per position: noon and yeh look like beh only at the start and in the middle of a word.
const DAL = 'دذڈډڊڌڍڎڏ', REH = 'رزڑړڕږڙژ', HAH = 'جحخچڃڄڇځڅ', SEEN = 'سشښ', AIN = 'عغڠ';
const ENDS = ['اأإآٱٲٳٵ', 'بتثپٹٺټٽٿٻڀ', HAH, DAL, REH, SEEN, 'صض', 'طظ', AIN, 'فڤڦڢڥ', 'قڧڨ', 'كڭڬ', 'کگګڳڱݢݣ', 'لڵ', 'نںڼڻڽݨ', 'هةەۀ', 'ہۂۃ', 'وؤۆۇۈۋۊۏۉۄٶٷ', 'يىئیێېٸؠ', 'ےۓ'];
const STARTS = ['بتثنيئپٹٺټٽٿٻڀںڼڻڽݨیێېٸؠ', HAH, SEEN, 'صض', 'طظ', AIN, 'فقڤڦڢڥڧڨ', 'كڭڬکگګڳڱݢݣ', 'لڵ', 'ہۂ'];
const bodyOf = (t, f) => [...t].map((ch, i, a) => ((i < a.length - 1 ? !T.rightOnly.includes(ch) : f === 'ini' || f === 'med') ? STARTS : ENDS).find(g => g.includes(ch)) || ch).join('|');
const bodies = new Map(), bodyKey = (t, f) => { const q = f + t; let k = bodies.get(q); if (k == null) bodies.set(q, k = bodyOf(t, f)); return k; };
const kin = (a, b) => a.k === b.k && a.t.length === b.t.length && bodyKey(a.t, a.f) === bodyKey(b.t, a.f) && bodyKey(a.t, b.f) === bodyKey(b.t, b.f);
const shares = c => c.k === 'letter' || c.k === 'lig' || c.k === 'swash', siblings = c => shares(c) ? family(c).filter(o => o !== c && wanted(o)) : [];
const families = new Map(), familyKey = c => `${c.k}/${c.t.length}/${c.f}/${bodyKey(c.t, c.f)}`;      // sorted once: this is asked many times at every stroke
function family(c) { if (!families.size) for (const o of T.cells) if (shares(o)) { const k = familyKey(o); families.has(k) ? families.get(k).push(o) : families.set(k, [o]); } return families.get(familyKey(c)) || []; }
const wanted = c => c.ex !== 'lang' || pen.langs.some(l => c.langs.includes(l)) || has(c.id);          // letters of a language appear once it is chosen
const name = c => c.k === 'lig' ? c.t : title(c);

const gB = el('canvas').getContext('2d', { willReadFrequently: true });
function alphaOf(c, paint, h = T.h) {
  const W = gB.canvas.width = Math.round(c.w * Q), H = gB.canvas.height = Math.round(h * Q); paint(gB);
  const d = gB.getImageData(0, 0, W, H).data, a = new Uint8ClampedArray(W * H); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3]; return [a, W, H];
}
let gaps = roomOf(), gapsWas = null, opened = null;      // opened: a font one opened, kept whole: {F, map: {cell id: [gid, x0, advance]}, sig: {cell id: drawing as opened}, name}                        // the room around and between letters in font units, and where marks sit
try { gaps = roomOf(JSON.parse(localStorage.getItem('khat-space'))); } catch { /* storage is off */ }
// Ink may lie anywhere in the space around the model letter. far: how far from it, in points; room: how much is needed on each side.
const FAR = 340;
function room(c, w) {                                       // -> left, top, right, bottom
  const b = [0, 0, c.w, T.h], add = (q, x, y) => { b[0] = Math.min(b[0], q[0] + x - 2); b[1] = Math.min(b[1], q[1] + y - 2); b[2] = Math.max(b[2], q[2] + x + 2); b[3] = Math.max(b[3], q[3] + y + 2); };
  for (const e of entries(w)) add(boxOf(e.shape || e.s.closed ? { m: 'shape', loops: [e.s] } : e.s), e.x, e.y); for (const f of Object.values(w?.jn || {})) add([Math.min(f.x, f.ax) - 4, Math.min(f.ay, f.ay + (f.hy || 0)) - 4, Math.max(f.x, f.ax) + 4, Math.max(f.ay, f.ay + (f.hy || 0)) + 4], 0, 0);
  return [-b[0], -b[1], b[2] - c.w, b[3] - T.h].map(v => Math.min(FAR + 20, Math.ceil(v)));
}
/** the cell, the sheet and the ink of a drawing, made as large as the drawing needs */
function roomy(c, w) {
  const [l, t, r, b] = room(c, w), one = !(l || t || r || b), up = v => v == null ? v : v + l, h = T.h + t + b, big = one ? c : { ...c, w: c.w + l + r, base: c.base + t, l0: up(c.l0), r0: up(c.r0), b0: up(c.b0), b1: up(c.b1), jl: up(c.jl), jr: up(c.jr) };
  return { l, t, c: big, T: one ? T : { ...T, h }, a: alphaOf(big, g => paintInk(g, Q, w, { x: l * Q, y: t * Q }), h)[0] };
}
function traceOf(c, w, th, raw = false) {
  const o = roomy(c, w), g = traceCell(o.T, o.c, o.a, 2.6 + (keeps(w.simp || 0) ? 0 : .45 * (w.simp || 0)), th, { spare: joinWidth(), len: join.len, fix: shiftJn(w.jn, o.l, o.t), cap: join.cap, cut: join.cut, raw });
  if (g && (o.l || o.t)) { g.x0 -= o.l; for (const j of g.joins) { j.end -= o.l; j.at = [j.at[0] - o.l, j.at[1] - o.t, ...j.at.slice(2)]; } } return g;
}
function paintWhole(g, c, w) {                              // small pictures of a drawing, with whatever lies outside the sheet
  const [l, t, r, b] = room(c, tried(c, w)), W = g.canvas.width, H = g.canvas.height, k = Math.min(W / (c.w + l + r), H / (T.h + t + b)); paintInk(g, k, w, { x: (W - (c.w + l + r) * k) / 2 + l * k, y: (H - (T.h + t + b) * k) / 2 + t * k }, c.id);
}
const models = new Map();
function model(c) {                                         // the grey letter split into its body and its dots or hamza
  if (!models.has(c.id)) {
    const R = ringOf(c.t, c.path), all = piecesOf(R ? R.rest : c.path), x = c.jl != null ? c.l0 + 3 : c.jr != null ? c.r0 - 3 : 0, y = c.base - T.join * T.S, gap = q => Math.min(...q.p.map(k => Math.hypot(k[0] - x, k[1] - y))), few = q => q.p.map(k => [k[0] * Q, k[1] * Q]);
    const main = all.reduce((m, q) => (c.jl != null || c.jr != null ? gap(q) < gap(m) : q.a > m.a) ? q : m), rest = all.filter(q => q !== main), marks = rest.flatMap(few), blobs = rest.map(({ a, x, y, b }) => ({ a, x, y, b }));
    if (R) { const b = R.b, x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2; blobs.push({ a: dotUnit() * 1.4, x, y, b, ring: 1 }); for (let i = 0; i < 48; i++) { const r = i % 2 ? .5 : .9; marks.push([(x + Math.cos(i / 48 * 6.283) * (b[2] - b[0]) / 2 * r) * Q, (y + Math.sin(i / 48 * 6.283) * (b[3] - b[1]) / 2 * r) * Q]); } }
    models.set(c.id, { body: few(main), span: main.b, marks, blobs });
  }
  return models.get(c.id);
}
const drew = w => w.strokes.some(s => s.m === 'pen' && !s.no || s.m === 'reed' || s.m === 'shape' || (s.m === 'copy' && !s.body && s.dot == null)) || !!w.mask;
const linked = w => w?.strokes.find(s => s.body && s.src && !s.free);
const above = c => { const l = new Set(); for (let s = linked(work.get(c.id)); s && !l.has(s.src); s = linked(work.get(s.src))) l.add(s.src); return l; };      // the letters a body comes from, one after another
const copied = id => { const w = work.get(id); return !!w && !drew(w) && !!linked(w) && !w.strokes.some(s => s.m === 'erase' || s.m === 'move' || s.edited); };     // a body nobody touched since
const pending = c => { const w = work.get(c.id); return !!w && !drew(w) && w.strokes.some(s => s.body) && model(c).marks.length > 0 && !dotted(c, w); };                 // still waits for its dots
const ready = c => c.blank || (has(c.id) && !pending(c));

function previous() { const i = T.cells.indexOf(cur); return T.cells.slice(0, i).reverse().find(ready) || T.cells.slice(i + 1).find(ready); }
function related() {                                        // the cell drawn before, then the letter's other forms, then letters of the same body
  const p = previous(), rank = c => c === p ? 0 : c.t === cur.t ? 1 : kin(c, cur) ? (c.f === cur.f ? 2 : 3) : cur.k === 'lig' && cur.t.includes(c.t) ? 4 : 9;
  return T.cells.filter(c => c !== cur && ready(c)).map(c => [rank(c), c]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0]).slice(0, 5).map(x => x[1]);
}
function align(a, b) {                                      // where a's drawing belongs in b: match the part the two forms share
  const end = c => c.jl == null, start = c => c.jr == null, letter = shares;
  if (letter(a) && letter(b) && (a.t === b.t || kin(a, b))) {
    if (end(a) && end(b)) return [b.num[1][0] - a.num[1][0], b.num[1][1] - a.num[1][1]];
    if (!end(a) && !end(b)) return [b.jl - a.jl, b.base - a.base];
    if (start(a) && start(b)) return [b.num[0][0] - a.num[0][0], b.num[0][1] - a.num[0][1]];
    if (!start(a) && !start(b)) return [b.jr - a.jr, b.base - a.base];
  }
  return [(b.b0 + b.b1 - a.b0 - a.b1) / 2, b.base - a.base];
}
function splitDots(c) {                                     // [body, dots] of a drawing, as loose pieces
  const w = work.get(c.id), tied = w.strokes.filter(s => s.dot != null), l = open(w.strokes.filter(s => s.dot == null), w.mask, w.simp || 0).filter(s => !s.no); if (!model(c).marks.length) return [l, tied, []];
  const dot = opened?.map[c.id] ? smallTest(l) : dotTest(c), body = l.filter(q => !dot(q)), loose = l.filter(dot); return body.length ? [body, [...loose, ...tied], loose] : [l, tied, []];
}
function smallTest(l) {                                     // in a font one opened the letter sits where its font puts it, not on the model: its dots are simply its small pieces
  const m = l.map(q => { const b = boxOf(q), w = b[2] - b[0], h = b[3] - b[1]; return [Math.hypot(w, h), w * h]; }), top = m.reduce((a, q) => q[1] > a[1] ? q : a); return q => { const v = m[l.indexOf(q)]; return v !== top && (v[0] < top[0] * .45 || v[1] < top[1] * .3); };
}
function dotTest(c) {                                       // does this loose piece lie nearer the model's dots than its body?
  const m = model(c), near = (x, y, set) => { let d = 1e9; for (const q of set) d = Math.min(d, (q[0] - x) ** 2 + (q[1] - y) ** 2); return d; };
  return q => { const p = q.m === 'shape' ? q.loops[0].p : q.p, k = Math.max(1, Math.ceil(p.length / 240)) * 3; let a = 0, n = 0; for (let i = 0; i < p.length; i += k, n++) if (near(p[i] * Q, p[i + 1] * Q, m.marks) < near(p[i] * Q, p[i + 1] * Q, m.body)) a++; return a > n / 2; };
}
function bodyPart(c) { return { items: splitDots(c)[0], mask: null, simp: work.get(c.id).simp || 0 }; }
function copyItem(c, to, part) {                            // to a sister letter goes the body alone, to another form of the letter everything
  const [x, y] = align(c, to), o = { m: 'copy', x: +x.toFixed(2), y: +y.toFixed(2), w: widthOf(work.get(c.id)) };
  if (c.t !== to.t && kin(c, to)) { part ||= bodyPart(c); return { ...o, items: structuredClone(part.items), mask: part.mask, body: 1, src: c.id }; }
  const w = work.get(c.id); return { ...o, items: structuredClone(flat(w.strokes.filter(s => s.dot == null), w.mask, w.simp || 0)), mask: null };
}
function copyFrom(c) {
  const round = c !== cur && above(c).has(cur.id); if (has(cur.id) && (round || (copied(cur.id) && linked(work.get(cur.id)).src === c.id))) { say1(tr(`هيكل ${name(c)} هو هيكل ${name(cur)} نفسه.`, `${name(c)} already shares the body of ${name(cur)}.`)); return; }
  const w = get(cur.id), prev = { ...w, strokes: [...w.strokes] }; if (c.t === cur.t || !kin(c, cur)) w.simp = Math.max(w.simp || 0, work.get(c.id).simp || 0); const it = copyItem(c, cur); if (round) { delete it.body; delete it.src; } const comps = it.body ? [] : it.items.filter(s => s.comp); it.items = it.items.filter(s => !comps.includes(s)); w.strokes.push(...(it.items.length ? [it] : []), ...comps.map(s => shift(s, it.x, it.y)).flatMap(s => leans(s.src, cur.id) ? untied(s) : [s])); if (c.t !== cur.t || work.get(c.id).strokes.some(s => s.dot != null)) dress(cur); if (it.body) follow(c, cur); commit(prev, work.get(cur.id)); }
const targets = c => ready(c) ? siblings(c).filter(o => !has(o.id) || copied(o.id)) : [];
function spread() {
  fill(targets(cur).map(o => [cur, o]));
}
function allPairs() {                                       // every empty sister of every drawn body; earlier copies follow their own source
  const out = [];
  for (const o of T.cells) {
    if (has(o.id)) { const c = copied(o.id) && byId.get(work.get(o.id).strokes.find(s => s.body)?.src); if (c && ready(c)) out.push([c, o]); continue; }
    const c = wanted(o) && siblings(o).find(q => ready(q) && !copied(q.id)); if (c) out.push([c, o]);
  }
  return out;
}
const shiftJn = (jn, x, y) => jn ? Object.fromEntries(Object.entries(jn).map(([k, f]) => [k, { ...f, x: f.x + x, ax: f.ax + x, ay: f.ay + y }])) : null;
// ---------- sister letters follow each other ----------
// A body copied into another letter stays tied to the letter it came from: a change in either one reaches the whole family.
const bodySig = l => JSON.stringify(l.map(s => s.m === 'shape' ? s.loops.map(q => q.p) : [s.w, s.a, s.rn, s.p, s.br, ...(s.no ? ['no'] : []), ...(s.vw ? [s.wp, s.lc, s.le] : [])]));
function setStrokes(id, strokes, more) {                    // a change made from outside the letter; it can be undone there too
  const w = work.get(id), t = { ...w, ...more, strokes: stamped(w, strokes), mask: more?.mask || null, redo: [] }; work.set(id, t); touched(id);
}
function toSource(c, names) {                               // an edited copy hands its body back; returns the letter everything comes from
  const w = work.get(c.id), s = linked(w), root = s && byId.get(s.src); if (!root || !has(root.id) || !s.edited || above(root).has(c.id)) return c;
  const items = flat(s.items, s.mask, w.simp || 0), rw = work.get(root.id), q = linked(rw); w.strokes = w.strokes.map(o => o === s ? { ...s, edited: undefined } : o); if (!items.length) return c; names.add(root.id);
  if (q && byId.has(q.src)) { setStrokes(root.id, rw.strokes.filter(o => o.m !== 'snap').map(o => o === q ? { ...q, items: structuredClone(items).map(i => shift(i, -q.x, -q.y)), mask: null, edited: 1 } : o)); return toSource(root, names); }
  setStrokes(root.id, [...structuredClone(items), ...splitDots(root)[1]]); return root;
}
function toSisters(c, names, seen) {
  if (seen.has(c.id) || !has(c.id)) return; seen.add(c.id); const up = above(c); let part = null, sig = '';      // up: a letter it comes from itself never follows it back, or the two would feed each other for ever
  for (const o of T.cells) {
    const w = work.get(o.id), s = o !== c && linked(w); if (!s || s.src !== c.id || up.has(o.id)) continue; part ||= bodyPart(c); sig ||= bodySig(part.items);
    if (bodySig(flat(s.items, s.mask, w.simp || 0)) !== sig || (copied(o.id) && (w.simp || 0) !== part.simp)) { setStrokes(o.id, w.strokes.filter(q => q.m !== 'snap').map(q => q === s ? { ...s, items: structuredClone(part.items), mask: null, w: widthOf(work.get(c.id)), edited: undefined } : q), copied(o.id) ? { simp: part.simp, jn: shiftJn(work.get(c.id).jn, s.x, s.y) } : {}); names.add(o.id); }
    toSisters(o, names, seen);
  }
}
/** Two letters that once took their body from each other doubled it at every stroke. Each line is kept once, in the letter that holds the drawing, and the rest follow it. */
function heal() {
  const near = (a, b) => a.m === b.m && a.w === b.w && a.p?.length === b.p?.length && JSON.stringify(a.loops?.length) === JSON.stringify(b.loops?.length) && (a.loops ? a.loops.every((q, i) => q.p.length === b.loops[i].p.length && q.p.every((v, k) => Math.abs(v - b.loops[i].p[k]) < .06)) : a.p.every((v, k) => Math.abs(v - b.p[k]) < .06)), done = new Set();
  for (const c of T.cells) {
    if (done.has(c.id) || !above(c).has(c.id)) continue; const ring = [...above(c)].map(id => byId.get(id)).filter(Boolean), root = ring.find(o => work.get(o.id).strokes.some(q => q.m === 'pen' || q.m === 'reed' || q.m === 'shape')) || ring[0], w = work.get(root.id); for (const o of ring) done.add(o.id);
    const one = []; if (w.mask) { work.set(root.id, { ...w, strokes: w.strokes.filter(q => q.m !== 'snap').map(q => q.body ? { ...q, free: 1 } : q) }); } else {
      for (const q of open(w.strokes.filter(q => q.dot == null && q.m !== 'snap'), null, w.simp || 0)) if (!one.some(o => near(o, q))) one.push(q);
      work.set(root.id, { ...w, strokes: [...structuredClone(one), ...w.strokes.filter(q => q.dot != null)], redo: [] });
    }
    touched(root.id); (function down(c) { const part = bodyPart(c); for (const o of T.cells) { const v = work.get(o.id), q = o !== root && linked(v); if (!q || q.src !== c.id) continue; done.add(o.id); work.set(o.id, { ...v, strokes: v.strokes.filter(k => k.m !== 'snap').map(k => k === q ? { ...k, items: structuredClone(part.items), mask: null, edited: undefined } : k), redo: [] }); touched(o.id); down(o); } })(root);
  }
}
const syncing = new Set(); let syncTimer = 0;
function syncSoon(id) { if (!pen.sync) return; syncing.add(id); clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, 120); }
// ---------- dots ----------
// A letter is a body without dots. Its dots stand in it as copies tied to one of the three dot drawings (dot: which of the letter's places it fills), so
// changing that drawing changes them in every letter. They are laid where the model has them, then moved off any ink they would touch. One that was moved
// by hand stays where it was put and still follows the drawing; one that was reshaped is the letter's own. nd: this letter takes no dots from there.
const noSlots = { slots: [], whole: false }, slotCache = new Map(), dotUnit = () => model(byId.get('letter:ن:iso')).blobs[0].a;
const mayTake = c => ['letter', 'lig', 'swash'].includes(c.k) && wants(c.t, c.f).length > 0;      // known from the letters alone; where the dots sit has to be read from the model
function places(c) { if (!mayTake(c)) return noSlots; if (!slotCache.has(c.id)) slotCache.set(c.id, slotsOf(c.t, model(c).blobs, dotUnit(), c.f)); return slotCache.get(c.id); }
function dotted(c, w) { const p = places(c); return p.whole && p.slots.every((_, i) => w.strokes.some(s => s.dot === i)); }
const boxAll = l => l.map(boxOf).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]), middle = b => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
const printOf = l => { const b = boxAll(l); return [l.reduce((n, s) => n + (s.m === 'shape' ? s.loops.reduce((m, q) => m + q.p.length, 0) : s.p.length), 0), b[2] - b[0], b[3] - b[1]]; };      // the same after a move, not after any other change
const arts = new Map();
function art(n, flip) {                                     // a drawing of dots around its own middle -> {items, print, key, px: points of its ink}
  const id = 'dots:' + n, w = work.get(id), key = id + (flip ? 'v' : ''), v = versions.get(id) || 0; if (!has(id)) return null; let o = arts.get(key); if (o?.v === v && o.w === w.strokes) return o;
  let l = structuredClone(open(w.strokes, w.mask, w.simp || 0)); if (!l.length) return null; const m = middle(boxAll(l)); l = l.map(s => shift(s, -m[0], -m[1]));
  if (flip) l = l.length > 1 && n === 3 ? l.map(s => shift(s, 0, -2 * middle(boxOf(s))[1])) : l.map(s => { if (s.m === 'shape') s.loops.forEach(q => mirror(q, 'v', 0)); else mirror(s, 'v', 0); return s; });      // separate dots change places, a joined mark is turned over
  const b = boxAll(l), px = inkOf(l, b, w.simp || 0); o = { v, w: w.strokes, items: l, print: printOf(l), key: bodySig(l), px: px.on.map(i => [b[0] - 1 + i % px.W / RES, b[1] - 1 + (i / px.W | 0) / RES]), box: b }; arts.set(key, o); return o;
}
const RES = 1.5, GAP = 2.8, gP = el('canvas').getContext('2d', { willReadFrequently: true });
function inkOf(l, b, level, mask) {                         // the pixels with ink inside a box
  const W = gP.canvas.width = Math.ceil((b[2] - b[0] + 2) * RES), H = gP.canvas.height = Math.ceil((b[3] - b[1] + 2) * RES), on = []; gP.setTransform(RES, 0, 0, RES, (1 - b[0]) * RES, (1 - b[1]) * RES); paintItems(gP, l, mask, level);
  const d = gP.getImageData(0, 0, W, H).data; for (let i = 0; i < W * H; i++) if (d[i * 4 + 3] > 60) on.push(i); return { W, H, on };
}
const WAYS = [-1, 1].map(dir => { const l = []; for (let y = -48; y <= 48; y++) for (let x = -14; x <= 14; x++) l.push([x, y, Math.abs(y) * (y * dir > 0 ? 1 : 2.5) + Math.abs(x) * 1.8]); return l.sort((a, b) => a[2] - b[2]); });      // moves to try, the smallest first; away from the body costs least
function seats(c, w) {                                      // -> (place, drawing) => where its middle goes
  const B = [-60, -60, c.w + 60, T.h + 60], k = inkOf(w.strokes.filter(s => s.dot == null && s.m !== 'snap'), B, w.simp || 0, w.mask), g = Math.round(GAP * RES), full = new Uint8Array(k.W * k.H), raw = new Uint8Array(k.W * k.H), m = model(c), taken = []; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const i of k.on) { const x = i % k.W, y = i / k.W | 0, X = x / RES + B[0] - 1; const Y = y / RES + B[1] - 1; raw[i] = 1; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; if (X < x0) x0 = X; if (X > x1) x1 = X; for (let v = Math.max(0, y - g); v <= Math.min(k.H - 1, y + g); v += g / 2) full.fill(1, v * k.W + Math.max(0, x - g), v * k.W + Math.min(k.W, x + g + 1)); }
  return (q, a) => {
    let x = q.x, y = q.y, best = 1e9, dir = -1; for (const p of m.body) { const d = (p[0] / Q - x) ** 2 + (p[1] / Q - y) ** 2; if (d < best) { best = d; dir = p[1] / Q > y ? -1 : 1; } }
    if (c.k === 'letter' && c.f === 'iso' && x1 - x0 > .4 * (m.span[2] - m.span[0])) x += Math.max(-30, Math.min(30, x0 + (x - m.span[0]) / (m.span[2] - m.span[0]) * (x1 - x0) - x));      // a wider or narrower body takes its dots along
    if (c.k === 'letter' && typeof q.n !== 'number' && !q.touch) y += q.y < m.span[1] ? Math.max(-40, Math.min(40, y0 - m.span[1])) : q.y > m.span[3] ? Math.max(-40, Math.min(40, y1 - m.span[3])) : 0;      // and a hamza stays over a lower alef
    const clear = (dx, dy) => {
      const b = [x + dx + a.box[0], y + dy + a.box[1], x + dx + a.box[2], y + dy + a.box[3]]; if (taken.some(t => b[0] < t[2] + 1 && t[0] < b[2] + 1 && b[1] < t[3] + 1 && t[1] < b[3] + 1)) return false;
      for (const [u, v] of a.px) { const X = Math.round((x + dx + u - B[0] + 1) * RES), Y = Math.round((y + dy + v - B[1] + 1) * RES); if (X >= 0 && Y >= 0 && X < k.W && Y < k.H && full[Y * k.W + X]) return false; } return true;
    };
    const kiss = (dx, dy) => { let n = 0; for (const [u, v] of a.px) { const X = Math.round((x + dx + u - B[0] + 1) * RES), Y = Math.round((y + dy + v - B[1] + 1) * RES); if (X >= 0 && Y >= 0 && X < k.W && Y < k.H && raw[Y * k.W + X]) n++; } return n > a.px.length * .05 && n < a.px.length * .24; };      // a ring hangs on the letter
    const ways = WAYS[dir < 0 ? 0 : 1], d = (q.touch && ways.find(d => kiss(d[0], d[1]))) || ways.find(d => clear(d[0], d[1])) || [0, 0]; x += d[0]; y += d[1]; taken.push([x + a.box[0], y + a.box[1], x + a.box[2], y + a.box[3]]); return [+x.toFixed(2), +y.toFixed(2), q.touch || q.n === 'k' || q.n === 'g' ? -1 : +(dir > 0)];      // and the side of the letter it belongs to: 0 above, 1 below, -1 part of the body
  };
}
const looseAt = new Map(), looseKey = c => `${versions.get(c.id) || 0}/${work.get(c.id).strokes.length}`;
function handDots(c) { const v = looseKey(c); let o = looseAt.get(c.id); if (o?.v !== v) looseAt.set(c.id, o = { v, on: splitDots(c)[2].length > 0 }); return o.on; }      // were dots drawn by hand in the letter itself?
const seated = new Map();
function seatOf(c, w) {                                     // the same, remembered for as long as the body and the dot drawing stay as they are
  const own = w.strokes.filter(s => s.dot == null && s.m !== 'snap'), o = seated.get(c.id), same = o && o.mask === w.mask && o.simp === (w.simp || 0) && o.own.length === own.length && o.own.every((s, i) => s === own[i]), P = places(c).slots, arts = P.map(q => art(q.n, q.flip));
  if (same && o.arts.every((a, i) => a === arts[i])) return i => o.at[i]; const put = seats(c, w), at = P.map((q, i) => arts[i] && put(q, arts[i])); if (opened && P.length === 1 && at[0]) at[0] = fontSeat(c, w, P[0], arts[0], at[0]) || at[0]; seated.set(c.id, { own, mask: w.mask, simp: w.simp || 0, arts, at }); return i => at[i];
}
function fontSeat(c, w, q, a, seat) {                            // a body repeated from a font one opened: its dots go where that font put the dots of the letter it came from, if on the same side
  const s = linked(w), src = s && opened.map[s.src] && byId.get(s.src); if (!src) return null; const l = splitDots(src)[2]; if (!l.length) return null;
  const low = (y, m) => y > middle(m.span)[1], m = model(src), my = m.blobs.reduce((t, o) => t + o.y, 0) / (m.blobs.length || 1); if (!m.blobs.length || low(q.y, model(c)) !== low(my, m)) return null;
  const at = middle(boxAll(l)), b = middle(boxAll(open(a.items, null, 0))); return [+(at[0] + s.x - b[0]).toFixed(2), +(at[1] + s.y - b[1]).toFixed(2), ...seat.slice(2)];
}
const slotNear = (P, s) => { const b = boxOf(s), m = middle(b); if (Math.max(b[2] - b[0], b[3] - b[1]) > 46) return -1; let best = 24, n = -1; P.forEach((q, i) => { const d = Math.hypot(q.x - m[0], q.y - m[1]); if (d < best) { best = d; n = i; } }); return n; };      // which place a piece drawn by hand fills
function dress(c, force) {                                  // lays the dots of a letter, or brings them up to date; true when something changed
  const w = work.get(c.id), P = places(c).slots; if (!w || !P.length) return false; const on = w.strokes.filter(s => s.dot != null), own = w.strokes.filter(s => s.dot == null && s.m !== 'snap');
  if (!w.mask && !own.some(inky)) { if (!on.length && !w.nd) return false; work.set(c.id, { ...w, strokes: w.strokes.filter(s => s.dot == null), nd: 0 }); touched(c.id); return true; }
  let nd = force ? 0 : w.nd || 0; const last = w.strokes.at(-1); if (!force && last?.m === 'snap' && last.prev.strokes.filter(s => s.dot != null).length > on.length) nd = 1;      // taken out by hand: they do not come back by themselves
  if (!on.length && !force && (nd || handDots(c))) { if (nd !== (w.nd || 0)) { work.set(c.id, { ...w, nd }); store.put(c.id); } return false; }
  if (on.length && !force && handDots(c)) {                  // the person drew dots here by hand after ours came: theirs stay, ours leave
    const m = on.filter(s => !s.fixed && !s.edited), src = new Set(); for (const s of splitDots(c)[2]) { const i = slotNear(P, s); if (i < 0) continue; const o = m.find(q => q.dot === i); if (o) src.add(o.src); }
    if (src.size) { work.set(c.id, { ...w, strokes: w.strokes.filter(s => !m.includes(s) || !src.has(s.src)), nd: 1 }); touched(c.id); return true; }
  }
  let sit = null, strokes = w.strokes, n = 0, hand = null;
  P.forEach((q, i) => {
    const a = art(q.n, q.flip), old = on.find(s => s.dot === i && s.src === 'dots:' + q.n); if (!a || (!old && (nd || opened?.map[c.id]))) return;      // a letter of a font one opened has its dots already: only those tied to the dots cell follow it
    let at = null;
    if (!old && !force && ((q.n === 'k' && !own.some(s => s.body)) || (hand ||= handDots(c) ? splitDots(c)[2].map(s => slotNear(P, s)) : []).includes(i))) return;      // it is there already, drawn by hand; the mark of a kaf is often joined to it

    const seat = (sit ||= seatOf(c, w))(i), up = gaps.lift[c.id]?.[seat[2]] || [0, 0], mx = up[0] - (old?.lx || 0), my = up[1] - (old?.ly || 0);      // carried along when the marks of that side were moved
    if (old?.edited) { if (!old.items.length) return; const l = open(old.items, old.mask, w.simp || 0), f = printOf(l); if (!old.print || f[0] !== old.print[0] || Math.hypot(f[1] - old.print[1], f[2] - old.print[2]) > .3) { if (mx || my) { strokes = strokes.map(s => s === old ? { ...old, x: old.x + mx, y: old.y + my, lx: up[0], ly: up[1] } : s); n++; } return; } const m = middle(boxAll(l)); at = [old.x + m[0], old.y + m[1]]; } else if (old) at = [old.x, old.y];
    const auto = [seat[0] + up[0], seat[1] + up[1]], fixed = at && (old.font || Math.hypot(at[0] - old.px, at[1] - old.py) > .6) ? 1 : 0,      // where a font one opened put them, they stay
      [x, y] = fixed ? [at[0] + mx, at[1] + my] : auto;
    if (old && !old.edited && !mx && !my && Math.hypot(old.x - x, old.y - y) < .3 && bodySig(old.items) === a.key) return;
    const item = { m: 'copy', x, y, items: structuredClone(a.items), mask: null, src: 'dots:' + q.n, dot: i, px: auto[0], py: auto[1], print: a.print, ...(fixed && { fixed }), ...(old?.font && { font: 1 }), ...(old?.fm && { fm: old.fm, fx: old.fx, fy: old.fy }), ...((up[0] || up[1]) && { lx: up[0], ly: up[1] }) }; strokes = old ? strokes.map(s => s === old ? item : s) : [...strokes, item]; n++;
  });
  if (!n && nd === (w.nd || 0)) return false; work.set(c.id, { ...w, strokes, nd }); touched(c.id); return n > 0;
}
const dressing = new Set(), dressed = new Set(); let dressTimer = 0;      // a change in the dots reaches the letters a few at a time, and never under the pen
function dressSoon(ids) { for (const id of ids) dressing.add(id); clearTimeout(dressTimer); dressTimer = setTimeout(dressNow); }
function dressNow() {
  if (handBusy()) { dressTimer = setTimeout(dressNow, 200); return; } byItself(dressSome);
}
function dressSome() {
  const t = performance.now();
  for (const id of dressing) { dressing.delete(id); const c = byId.get(id); if (c && has(id) && dress(c)) dressed.add(id); if (performance.now() - t > 14) break; }
  if (dressing.size) { dressTimer = setTimeout(dressNow); return; } if (!dressed.size) return; const n = dressed.size; dressed.clear();
  redraw(); buttons(); count(); if (cur.k === 'dots') say1(tr(`تحدّثت النقاط في ${n === 1 ? 'حرف واحد' : n === 2 ? 'حرفين' : n < 11 ? n + ' حروف' : n + ' حرفًا'}.`, `Dots updated in ${many(n, 'letter')}.`));
}
const takesDots = n => T.cells.filter(c => mayTake(c) && has(c.id) && wants(c.t, c.f).some(k => needsOf(k) === n || (n === 1 && k === 2))).map(c => c.id);
const dotCells = () => DOTS.filter(c => !c.langs || has(c.id) || c.langs.some(l => pen.langs.includes(l)) || c.takers.some(o => has(o.id)));      // the marks of a language come with it
const lacks = c => [...new Set(places(c).slots.filter((_, i) => !work.get(c.id)?.strokes.some(s => s.dot === i)).map(q => byId.get('dots:' + q.n).n))].join(tr(' و', ' and '));
/** letters without dots that could take them, and letters whose dots were drawn by hand; worked out a little at a time */
function dotNeeds(whole) {
  const t = performance.now(), bare = [], byHand = [], give = []; let all = true;      // give: letters whose hand-drawn dots could start this dot drawing
  for (const c of T.cells) {
    if (!mayTake(c) || !has(c.id)) continue; const w = work.get(c.id); if (w.nd || w.strokes.some(s => s.dot != null)) continue; if (!whole && looseAt.get(c.id)?.v !== looseKey(c) && performance.now() - t > 12) { all = false; continue; }
    const p = places(c), hand = handDots(c); if (hand && cur.k === 'dots' && c.k === 'letter' && p.whole && p.slots.length === 1 && p.slots[0].n === cur.dn && !p.slots[0].flip && give.length < 5) give.push(c);
    if (!p.slots.length || !p.slots.every(q => has('dots:' + q.n))) continue; if (!hand) bare.push(c); else if (p.whole) byHand.push(c);
  }
  return { bare, byHand, give, all };
}
function bareOf(c) {                                        // the drawing without the dots drawn in it by hand
  const w = work.get(c.id), dot = dotTest(c), l = flat(w.strokes, w.mask, w.simp || 0).filter(s => s.dot == null), keep = l.filter(s => s.body || !(s.m === 'copy' ? open([s], null, w.simp || 0).every(dot) : dot(s))); return keep.length ? keep : l;
}
const dressMany = l => bulk(() => dressAll(l));
async function dressAll(l) {
  const old = new Map(), b = [$('dotbare'), $('dothand')]; for (const q of b) q.disabled = true; let t = performance.now();
  for (const c of l) { old.set(c.id, work.get(c.id)); if (handDots(c)) setStrokes(c.id, bareOf(c)); dress(c, true); if (performance.now() - t > 40) { await new Promise(q => setTimeout(q)); t = performance.now(); } }
  before = old; old.n = ++editSeq; step1(); buttons(); $('notetext').textContent = tr(`الحروف التي أخذت نقاطها: ${l.length}.`, `Letters that took their dots: ${l.length}.`); $('note').hidden = false; clearTimeout(noteTimer); noteTimer = setTimeout(() => { $('note').hidden = true; }, 20000); count(); fit();
}
function paintDots(g, c) {                                  // a dot drawing, close up
  const W = g.canvas.width, H = g.canvas.height, w = has(c.id) && work.get(c.id), l = w && open(w.strokes, w.mask, w.simp || 0), b = l?.length ? boxAll(l) : [c.w / 2 - 12, T.h / 2 - 10, c.w / 2 + 12, T.h / 2 + 10], m = middle(b), k = Math.min(W / Math.max(34, (b[2] - b[0]) * 1.5), H / Math.max(27, (b[3] - b[1]) * 1.5)), o = { x: W / 2 - m[0] * k, y: H / 2 - m[1] * k };
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); if (w) paintInk(g, k, w, o); else { g.setTransform(k, 0, 0, k, o.x, o.y); g.fillStyle = K.model; g.fill(P(c.path)); }
}
let dotsFrom = null, dotTimer = 0;                          // the letter that was open before the dots
function dotBar() {
  if (paneNow !== 'copy') return; clearTimeout(dotTimer); const here = cur.k === 'dots', cards = $('dotcards');
  const cells = dotCells(); if (cards.dataset.l !== cells.map(c => c.dn).join()) { cards.dataset.l = cells.map(c => c.dn).join(); cards.replaceChildren(); for (const c of cells) { const b = el('button', {}, el('canvas', { width: 136, height: 108 }), el('b', { textContent: c.n }), el('span')); b.dataset.id = c.id; on(b, 'click', () => { if (!['pen', 'reed', 'path'].includes(tool) && !has(c.id)) { setTool('pen'); pane('copy'); } if (c !== cur) show(c); }); cards.append(b); } }
  const own = places(cur).slots, need = new Set(own.map(q => 'dots:' + q.n));
  for (const b of cards.children) { const c = byId.get(b.dataset.id), v = [versions.get(c.id) || 0, has(c.id), K.ink].join(); b.setAttribute('aria-current', c === cur); b.classList.toggle('need', need.has(c.id) && !has(c.id)); b.lastChild.textContent = has(c.id) ? tr('عدّلها', 'Edit') : tr('ارسمها', 'Draw'); if (b.dataset.v !== v) { b.dataset.v = v; paintDots(b.firstChild.getContext('2d'), c); } }
  const w = work.get(cur.id), any = DOTS.some(c => has(c.id)); $('dotthis').hidden = !own.length || !has(cur.id) || !own.every(q => has('dots:' + q.n)); $('dotfree').checked = !!w?.strokes.some(s => s.dot != null);
  $('dotback').hidden = !here; if (here) $('dotback').textContent = tr(`عد إلى ${dotsFrom ? [name(dotsFrom), sub(dotsFrom)].filter(Boolean).join(comma) : 'الحروف'}`, `Back to ${dotsFrom ? name(dotsFrom) : 'the letters'}`);
  const { bare, byHand, give, all } = any || here ? dotNeeds() : { bare: [], byHand: [], give: [], all: true }; if (!all) dotTimer = setTimeout(dotBar);
  const take = $('dottake'), l = here && !has(cur.id) ? give : [], sig = l.map(looseKey).join() + l.map(c => c.id).join(); take.hidden = !l.length; if (l.length && take.dataset.v !== sig) {
    take.dataset.v = sig; take.replaceChildren(el('span', { textContent: tr('أو خذها من حرف رسمته:', 'Or take them from a letter you drew:') }), ...l.map(c => { const v = el('canvas', { width: 108, height: 88 }), b = el('button', { className: 'pic', title: [title(c), sub(c)].join(comma) }, v); b.setAttribute('aria-label', b.title); paintWhole(v.getContext('2d'), c, work.get(c.id)); on(b, 'click', () => takeDots(c)); return b; }));
  }
  $('dotbare').hidden = !bare.length; $('dotbare').textContent = tr(`أكمل الحروف الناقصة (${bare.length})`, `Complete the unfinished letters (${bare.length})`); $('dothand').hidden = !byHand.length; $('dothand').textContent = tr(`استبدل النقاط المرسومة في الحروف (${byHand.length})`, `Replace the dots drawn in letters (${byHand.length})`); $('dotbare').disabled = $('dothand').disabled = !all;
}
function takeDots(c) { const l = splitDots(c)[2]; if (!l.length) return; const m = middle(boxAll(l)), prev = get(cur.id); commit(prev, { ...prev, strokes: structuredClone(l).map(s => shift(s, cur.w / 2 - m[0], T.h / 2 - m[1])), mask: null, redo: [] }); }
on($('dotbare'), 'click', () => dressMany(dotNeeds(true).bare)); on($('dothand'), 'click', () => dressMany(dotNeeds(true).byHand)); on($('dotback'), 'click', () => show(dotsFrom || T.cells.find(c => c.t === 'ب')));
on($('dotfree'), 'change', () => { const w = work.get(cur.id); if (!w) return; if ($('dotfree').checked) { if (handDots(cur)) setStrokes(cur.id, bareOf(cur)); dress(cur, true); } else setStrokes(cur.id, w.strokes.filter(s => s.m !== 'snap' && s.dot == null), { nd: 1, mask: w.mask }); sel.clear(); picked.clear(); fit(); count(); });

function syncNow() {
  if (handBusy()) { syncTimer = setTimeout(syncNow, 200); return; } byItself(syncAll);
}
function syncAll() {
  const ids = [...syncing], names = new Set(); syncing.clear();
  for (const id of ids) { const c = byId.get(id); if (c?.k === 'dots') { dressSoon(takesDots(c.dn)); continue; } if (c && dress(c) && id === cur.id) { redraw(); buttons(); } if (!c || !has(id)) continue; const top = toSource(c, names); toSisters(top, names, new Set()); }
  dressSoon(names);
  if (pen.mates) repaint(); names.delete(cur.id); if (!names.size) return; const l = [...new Set([...names].map(id => name(byId.get(id))))]; redraw(); buttons(); count(); say1(tr(`تحدّث معه: ${l.slice(0, 6).join(comma)}${l.length > 6 ? `، و${l.length - 6} غيرها` : ''}.`, `Updated with it: ${l.slice(0, 6).join(', ')}${l.length > 6 ? ` and ${l.length - 6} more` : ''}.`));
}
let before = null, noteTimer = 0, editSeq = 0;      // editSeq orders the steps of each letter against changes to many letters at once
let filling = false;
async function fill(pairs) {                                // a few letters at a time, so the page stays alive however many there are
  if (!pairs.length || filling) return; filling = true; const parts = new Map(), old = new Map(), was = new Map(pairs.map(([, o]) => [o.id, work.get(o.id)])); let n = 0, done = 0, t = performance.now(); clearTimeout(noteTimer);
  try {
  for (const [c, o] of pairs) {
    if (performance.now() - t > 16) { $('notetext').textContent = tr(`أنسخ الهياكل… ${done} من ${pairs.length}`, `Copying the bodies… ${done} of ${pairs.length}`); $('unfill').disabled = true; $('note').hidden = false; do await new Promise(r => setTimeout(r)); while (handBusy()); t = performance.now(); }
    done++; if (work.get(o.id) !== was.get(o.id) || !has(c.id)) continue;      // it was drawn in the meantime
    if (!parts.has(c)) parts.set(c, bodyPart(c)); const part = parts.get(c); if (!part) continue; if (above(c).has(o.id)) { const v = work.get(c.id); work.set(c.id, { ...v, strokes: v.strokes.map(q => q.body ? { ...q, free: 1 } : q) }); touched(c.id); }
    old.set(o.id, work.get(o.id)); work.set(o.id, { strokes: [copyItem(c, o, part), ...(old.get(o.id)?.strokes.filter(s => s.dot != null) || [])], redo: [], mask: null, simp: part.simp || 0, jn: shiftJn(work.get(c.id).jn, ...align(c, o)) }); touched(o.id); dress(o); follow(c, o); n++;
  }
  for (const c of parts.keys()) if (!old.has(c.id)) { const w = work.get(c.id); if (dress(c)) old.set(c.id, w); }
  } finally { filling = false; $('unfill').disabled = false; }
  before = old; old.n = ++editSeq; step1(); buttons(); const left = [...old.keys()].filter(id => pending(byId.get(id))).length;
  $('notetext').textContent = tr(`نسخت ${parts.size === 1 ? 'الهيكل' : `الهياكل (${parts.size})`} إلى ${n} ${n > 2 && n < 11 ? 'أشكال' : 'شكلًا'}.${left ? ` بقيت النقاط على ${left} منها.` : ''}`, `Copied ${parts.size === 1 ? 'the body' : many(parts.size, 'body', 'bodies')} to ${many(n, 'glyph')}.${left ? ` Still waiting for dots: ${left}.` : ''}`);
  $('note').hidden = false; clearTimeout(noteTimer); noteTimer = setTimeout(() => { $('note').hidden = true; }, 12000); count(); fit();
}
on($('unfill'), 'click', () => { if (!before) return; if (before.join) { Object.assign(join, before.join); joinChanged(); } if (before.pen) setSize(before.pen); if (before.ly) for (const [id, L] of before.ly) layers.set(id, L); for (const [i, o] of before.gone || []) if (!own.some(q => q.id === o.id)) own.splice(i, 0, o); if (before.gone?.length) syncOwn(); for (const [id, w] of before) { if ((before.then && before.then.get(id) !== versions.get(id)) || (work.get(id)?.strokes.findLast(q => q.m === 'snap')?.n || 0) > before.n) continue; /* what was drawn after it stays */ if (w) work.set(id, w); else work.delete(id); touched(id); } if (before.gone) tiles(); before = null; pickBar(); if (gapsWas) { gaps = gapsWas; gapsWas = null; saveRoom(); } $('note').hidden = true; count(); fit(); });
function sources() {
  dotBar(); if (cur.k === 'dots') { $('from').hidden = $('fromhint').hidden = true; $('from').dataset.key = ''; return; } $('fromhint').hidden = false;
  const src = related(), to = targets(cur), wait = siblings(cur).filter(pending), box = $('from'), fresh = to.filter(o => !has(o.id)), more = allPairs().filter(([c, o]) => !has(o.id) && c !== cur).length;
  const sig = o => o.id + work.get(o.id)?.strokes.length, key = [cur.id, ...src.map(sig), '>', ...to.map(sig), '>', ...wait.map(sig), '>', more].join();
  if (box.dataset.key === key) return; box.dataset.key = key; box.hidden = !src.length && !to.length && !wait.length && !more;
  const button = (p, f, ...kids) => { const b = el('button', p, ...kids); on(b, 'click', f); return b; }, out = [], p = previous();
  if (p) out.push(button({ id: 'copy', title: tr(`يضع ${name(p)} في هذه الخانة لتعدّل عليه`, `Puts ${name(p)} in this glyph for you to edit`) }, () => copyFrom(p), tr('نسخ السابق', 'Copy previous')));
  for (const c of src) {
    const h = 88, v = el('canvas', { height: h, width: Math.round(h * c.w / T.h) }), b = button({ className: 'pic', title: tr('انسخ من ', 'Copy from ') + [title(c), sub(c)].filter(Boolean).join(comma) }, () => copyFrom(c), v);
    b.setAttribute('aria-label', b.title); paintWhole(v.getContext('2d'), c, work.get(c.id)); out.push(b);
  }
  if (fresh.length || (to.length && !has(to[0].id))) out.push(button({ id: 'spread', title: tr('ينسخ الجسم بدون النقاط إلى الحروف التي تشترك معه في هذا الموضع', 'Copies the body without its dots to the letters that share it in this position') }, spread, tr(`انسخ الهيكل إلى ${fresh.map(name).join(comma)}`, `Copy the body to ${fresh.map(name).join(', ')}`)));
  else if (to.length) out.push(button({ id: 'spread', className: 'again', title: tr('يستبدل النسخ التي لم تعدّل عليها', 'Replaces the copies you haven’t edited') }, spread, tr('حدّث الهيكل في أخواته', 'Update the body in its sisters')));
  if (more) out.push(button({ id: 'spreadall', title: tr('كل حرف رسمته ينتقل هيكله إلى كل الحروف الفارغة التي تشاركه، في كل المواضع والتراكيب', 'The body of every letter you drew goes to all the empty letters that share it, in every position and ligature') }, () => fill(allPairs()), tr('انسخ كل الهياكل دفعة واحدة', 'Copy all bodies at once')));
  if (wait.length) out.push(el('span', { textContent: tr('لم تكتمل بعد', 'Not finished yet') }), ...wait.map(c => button({ className: 'todo' }, () => show(c), name(c))));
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
function warn(o) { const fresh = o && !odd; odd = o; $('warn').hidden = !o; if (o) $('warntext').textContent = tr(`رسمت هذا الخط بسمك ${o.s.w}، وبقية حروفك بسمك ${o.use}. اختلاف السمك يظهر في الخط النهائي.`, `This line is ${o.s.w} wide and the rest of your letters are ${o.use}. The difference will show in the font.`); if (fresh && noSide() && !document.body.classList.contains('fly')) say1($('warntext').textContent, 7000); }
let inkSize = 7.5;                                          // the pens share one width; the eraser has its own
const setSize = v => { $('size').value = v; const n = +$('size').value; $('sizev').textContent = n; if (tool === 'erase') { pen.rub = n; savePen(); } else inkSize = n; nibInfo(); };
on($('same'), 'click', () => {
  if (!odd) return; const { s, use, id } = odd, was = s.w;
  for (const q of work.get(id)?.strokes || []) if (q.w === was && (q.m === 'pen' || q.m === 'reed')) q.w = use;
  setSize(use); warn(null); changed();
});
on($('keep'), 'click', () => { if (odd) accepted.add(odd.s.w); warn(null); });
on($('size'), 'input', () => { penWas ??= inkSize; setSize($('size').value); if (draft) redraw(); trySizes(); }); on($('size'), 'change', () => { relay(); applySizes(); });
function panel() {
  for (const k of ['edges', 'anchors', 'mates', 'coords', 'guides', 'tkeys', 'base']) $(k).checked = !!pen[k]; nibInfo(); $('pressure').checked = pen.pressure; $('fewauto').checked = pen.few; $('exact').checked = pen.exact; for (const k of ['tint', 'nums', 'dots']) $(k).checked = pen[k]; $('tilt').checked = pen.tilt; $('penonly').checked = !!pen.only; $('steady').value = pen.steady; $('steadyv').textContent = pen.steady || tr('متوقف', 'Off');
}
on($('pressure'), 'change', () => { pen.pressure = $('pressure').checked; savePen(); });
on($('penonly'), 'change', () => { pen.only = $('penonly').checked; savePen(); });
on($('mates'), 'change', () => { pen.mates = $('mates').checked; savePen(); repaint(); if (pen.mates && !drawnMates(cur).length) say1(siblings(cur).length ? tr('لم ترسم بعد حرفًا له هيكل هذا الحرف. ما إن ترسمه سيظهر ظله هنا.', 'You haven’t drawn a letter with this body yet. Once you do, its shadow shows here.') : tr('لا حروف لها هيكل هذا الحرف في هذا الموضع.', 'No other letter has this body in this position.')); });
for (const k of ['tint', 'nums', 'dots', 'edges', 'anchors', 'coords', 'guides', 'tkeys', 'base']) on($(k), 'change', () => { pen[k] = $(k).checked; savePen(); repaint(); hudSoon(); actsSoon(); });
on($('exact'), 'change', () => { pen.exact = $('exact').checked; savePen(); });
on($('tilt'), 'change', () => { pen.tilt = $('tilt').checked; nibInfo(); savePen(); });
on($('steady'), 'input', () => { pen.steady = +$('steady').value; panel(); savePen(); });
function simpInfo() {                                       // how much lighter the stroke got
  const w = work.get(cur.id), v = w?.simp || 0, all = []; (function walk(l) { for (const s of l) if (s.items) walk(s.items); else if (s.loops) walk(s.loops); else if (s.p && s.m !== 'erase') all.push(s); })(w?.strokes || []);
  const was = all.reduce((n, s) => n + s.p.length / 3, 0), now = all.reduce((n, s) => n + (held(s, v) ? s.nodes.length : v ? lines.get(s)?.knots ?? s.p.length / 3 : s.p.length / 3), 0);
  const n = Math.floor(v); $('simp').value = n; $('keepw').checked = v ? keeps(v) : !!pen.keepw; $('simp').disabled = $('simpall').disabled = !has(cur.id); $('simpv').textContent = v ? (was ? tr(`${n}، النقاط ${was} ← ${now}`, `${n}, points ${was} → ${now}`) : n) : tr('متوقف', 'Off');
}
let simpWas = null;                                         // the letter before the slider was taken hold of: one drag, one step
const simpSet = () => { const v = +$('simp').value; return v && $('keepw').checked ? v + .5 : v; };
on($('keepw'), 'change', () => { pen.keepw = $('keepw').checked; savePen(); const w = work.get(cur.id); if (w?.simp) { const was = { ...w }; w.simp = simpSet(); changed(); commit(was, get(cur.id)); } });
on($('simp'), 'input', () => { if (simpWas?.id !== cur.id) simpWas = { id: cur.id, w: { ...get(cur.id) } }; get(cur.id).simp = simpSet(); changed(); });
on($('simp'), 'change', () => { const o = simpWas; simpWas = null; if (o?.id === cur.id) commit(o.w, get(cur.id)); });
// ---------- one width for the whole font, changed afterwards ----------
// Lines keep their path and carry their width as a number, so every pen and reed line in every letter can grow or shrink by one share
// without losing anything. Outlines have no width and stay as they are. The join follows when its width was set by hand.
// Dots and vowel marks have a share of their own: widened in place, two dots would run into one, so dots grow as a group, the room between them too.
let thickTimer = 0;
/** the middle width of the lines of the letters as the brush counts it, longer lines counting more, or of the dots (of the marks, when no dot was drawn); null when nothing there has a width */
function unitOf(dots, cells = [...DOTS, ...T.cells], strokes = null) {
  const l = [], take = items => { for (const s of items) if (s.m === 'copy') { if (dots || s.dot == null && !s.src?.startsWith('dots:')) take(s.items); } else if (s.w && !s.no && (s.m === 'pen' || s.m === 'reed')) { const b = boxOf(s); l.push([s.w, dots ? 1 : Math.hypot(b[2] - b[0] - s.w, b[3] - b[1] - s.w)]); } else if (s.m === 'shape') { const b = boxOf(s), w = thickness(s); if (w) l.push([w, dots ? 1 : Math.hypot(b[2] - b[0] - w, b[3] - b[1] - w)]); } };
  const all = f => { for (const c of cells) if (f(c) && has(c.id)) take(strokes || solid(work.get(c.id)).strokes); }, dot = c => c.k === 'dots' && !isNaN(c.id.slice(5));
  if (dots) { all(dot); if (!l.length) all(c => c.k === 'mark' || c.k === 'dots' && !BODYMARK.includes(c.id.slice(5))); } else all(c => c.k !== 'mark' && c.k !== 'dots');
  l.sort((a, b) => a[0] - b[0]); let left = l.reduce((a, q) => a + q[1], 0) / 2; const w = l.find(q => (left -= q[1]) <= 0)?.[0]; return w || null;
}
function tryWidths(k, d) {                                  // shown on the board while a slider is held; nothing is changed yet
  thickK = k; dotK = d; redraw(); clearTimeout(thickTimer);
  thickTimer = setTimeout(() => { shownJoin = 0; joinInfo(); freshSoon(); }, 120);              // the guide, the join preview and the live words follow
}
// Two ticks under the width of the brush: while one is on and can be seen, that width is the width of every letter, or of every dot and mark. Dots take one of their own once their slider is moved.
let dotWant = null, units = null, penWas = null, widening = false;
const untick = () => { $('allwide').checked = $('dotwide').checked = false; dotWant = null; dotRow(); };      // letters are never changed by a tick that was forgotten
const ticked = id => $(id).checked && $('thickbox').offsetParent != null, dotWidth = () => dotWant ?? inkSize;
function bySize() { const s = (id, u, v) => { const k = ticked(id) && u ? v / u : 1; return Math.abs(k - 1) < .01 ? 1 : k; }; return [s('allwide', units.all, inkSize), s('dotwide', units.dots, dotWidth())]; }
function dotRow() { $('dotrow').hidden = !$('dotwide').checked; $('dotsize').value = dotWidth(); $('dotsizev').textContent = dotWidth(); }
function trySizes() { dotRow(); if (widening || !ticked('allwide') && !ticked('dotwide')) return; if (thickK === 1 && dotK === 1) units = { all: unitOf(false), dots: unitOf(true) }; tryWidths(...bySize()); }
async function applySizes() {                               // one step, the new width of the brush with it
  const pen0 = penWas ?? inkSize; penWas = null; dotRow(); if (widening || !ticked('allwide') && !ticked('dotwide')) return; units = { all: unitOf(false), dots: unitOf(true) }; const [k, d] = bySize(), now = () => [inkSize, dotWidth(), $('allwide').checked, $('dotwide').checked].join(), was = now(); if (k === 1 && d === 1) { if (thickK !== 1 || dotK !== 1) tryWidths(1, 1); return; }
  widening = true; bulks++; try { await applyWidths(k, d, pen0); } finally { widening = false; bulks--; step1(); } if (now() !== was) applySizes();      // moved on meanwhile
}
for (const id of ['allwide', 'dotwide']) on($(id), 'change', e => {
  if (id === 'dotwide') dotWant = null; dotRow(); if (!e.target.checked) return; applySizes(); if (units && !(id === 'allwide' ? units.all : units.dots) && [...DOTS, ...T.cells].some(c => has(c.id) && smallCell(c) === (id === 'dotwide'))) say1(tr('لا حبر هنا يتغيّر سُمكه.', 'There is no ink here whose width can change.'));
});
on($('dotsize'), 'input', () => { dotWant = +$('dotsize').value; trySizes(); }); on($('dotsize'), 'change', () => applySizes());
const BODYMARK = ['k', 'g'];                                // the mark of a kaf and the bar of a gaf are strokes of the letter, not dots
const solid = w => w.mask ? { ...w, strokes: flat(w.strokes, w.mask, w.simp || 0), mask: null } : w;      // ink read from a sheet, as outlines
/** the strokes of a cell with its lines k times as wide, and its dots and marks d times as large. Outlines move out or in by as much; dots and marks keep their distance from the letter */
function sized(c, strokes, k, d) {
  let n = 0; const main = () => unitOf(false, [c], strokes) || 0, more = k === 1 ? 0 : (k - 1) * main() / 2, wide = (s, f) => { if (f !== 1 && s.m === 'shape') { n++; return thicken(s, (f - 1) * thickness(s)); } if (f === 1 || !s.w || s.no || s === live?.s || s.m !== 'pen' && s.m !== 'reed') return s; n++; return { ...s, w: +(s.w * f).toFixed(2) }; };
  const tall = l => { const b = boxAll(open(l, null, 0)); return b[3] - b[1]; }, apartFrom = (was, now, mid) => { const y = (more + (tall(now) - tall(was)) / 2) * (middle(boxAll(open(was, null, 0)))[1] > mid ? 1 : -1); return y ? now.map(s => ({ ...shift(s, 0, +y.toFixed(2)), ...(s.py != null && { py: +(s.py + y).toFixed(2) }) })) : now; };
  const body = (s, x, y, mid) => s.m === 'copy' ? s.dot != null || s.src?.startsWith('dots:') ? (l => mid == null || BODYMARK.includes(s.src?.slice(5)) ? l : apartFrom([s], l, mid))(mark([s], s.src?.slice(5)))[0] : { ...s, ...(s.mask && { mask: null }), items: walk(solid({ strokes: s.items, mask: s.mask }).strokes, x + s.x, y + s.y), ...(s.w && { w: +(s.w * k).toFixed(2) }) } : wide(s, k);
  const mark = (l, kind) => {                               // pieces that belong together; separate dots also move apart, and a mark grows by the root of it, so what is open in it stays open
    if (BODYMARK.includes(kind)) return l.map(s => s.m === 'copy' ? { ...s, items: s.items.map(q => wide(q, k)) } : wide(s, k)); if (d === 1) return l;
    const all = open(l, null, 0), f = isNaN(kind) ? Math.sqrt(d) : d; if (!all.length) return l; const [cx, cy] = middle(boxAll(all));
    return l.map(function grow(s) {
      if (s.m === 'copy') return { ...s, items: s.items.map(q => shift(grow(shift(q, s.x, s.y)), -s.x, -s.y)) };
      if (s === live?.s || s.m !== 'pen' && s.m !== 'reed' && s.m !== 'shape') return s;
      n++; const o = structuredClone(s); for (const q of o.loops || [o]) resize(q, f, f, cx, cy); if (s.w) o.w = +(s.w * (s.loops ? f : d)).toFixed(2); return s.loops && f !== d ? thicken(o, (d - f) * thickness(s)) : o;
    });
  };
  const near = mayTake(c) && model(c).marks.length ? opened?.map[c.id] ? () => true : dotTest(c) : null, needs = wants(c.t, c.f).filter(q => !BODYMARK.includes(q)), kind = needs.every(q => typeof q === 'number') ? 1 : 'h';
  const tap = s => { if (!s.w || s.p.length < 3) return false; const X = s.p.filter((_, i) => i % 3 === 0), Y = s.p.filter((_, i) => i % 3 === 1); return Math.hypot(Math.max(...X) - Math.min(...X), Math.max(...Y) - Math.min(...Y)) < Math.min(s.w, 8) * .8; };      // a touch of the pen is a dot wherever it lies; a short line made very thick is not
  const slots = near ? places(c).slots : [], big = s => { const b = boxOf(s); return Math.max(b[2] - b[0], b[3] - b[1]) - (s.w || 0); };
  const away = (s, l) => l.every(o => { if (!o.p || !s.p || o === s) return true; const r = ((s.w || 0) + (o.w || 0)) * .4, hit = (a, b) => { for (let i = 0; i < a.length; i += 3) for (let j = 0; j < b.length; j += 3) { const x = b[j], y = b[j + 1], u = (b[j + 3] ?? x) - x, v = (b[j + 4] ?? y) - y, t = Math.max(0, Math.min(1, ((a[i] - x) * u + (a[i + 1] - y) * v) / (u * u + v * v || 1))); if (Math.hypot(a[i] - x - u * t, a[i + 1] - y - v * t) < r) return true; } return false; }; return !hit(s.p, o.p) && !hit(o.p, s.p); });
  // a dot is small, stands by itself, and is not the mark of a kaf: a stroke of a ligature may lie nearer the model's dots than its body and is still no dot
  const small = (s, l) => { const m = middle(boxOf(s)), q = slots.reduce((a, o) => !a || Math.hypot(o.x - m[0], o.y - m[1]) < Math.hypot(a.x - m[0], a.y - m[1]) ? o : a, null); return big(s) < 40 && big(s) < Math.max(...l.map(big)) * .6 && !BODYMARK.includes(q?.n) && (kind !== 1 || away(s, l)); };
  function walk(items, x, y) {                              // dots drawn by hand in the letter itself are told by where they lie, and grow with those of their side
    const isDot = s => !!needs.length && !!near && s !== live?.s && ['pen', 'reed', 'shape'].includes(s.m) && !s.no && (tap(s) || near(shift(s, x, y)) && small(shift(s, x, y), open(items.filter(o => o !== s && o.dot == null && !['snap', 'erase', 'move'].includes(o.m)), null, 0).map(o => shift(o, x, y)))), hand = items.filter(isDot), rest = items.filter(s => !hand.includes(s) && s.dot == null && s.m !== 'snap' && s.m !== 'erase' && s.m !== 'move'); const ink = open(rest, null, 0), mid = ink.length ? middle(boxAll(ink))[1] : null; if (!hand.length || mid == null) return items.map(s => body(s, x, y, mid));
    const out = new Map(); for (const low of [false, true]) { const l = hand.filter(s => middle(boxOf(s))[1] > mid === low); if (l.length) apartFrom(l, mark(l, kind), mid).forEach((s, i) => out.set(l[i], s)); }
    return items.map(s => out.get(s) || body(s, x, y, mid));
  }
  const l = strokes.filter(s => s.m !== 'snap'); return { strokes: c.k === 'dots' ? mark(l, c.id.slice(5)) : c.k === 'mark' ? mark(l, 'h') : walk(l, 0, 0), n };
}
/** a drawing as tried before applying, with real widths, so whatever measures it leaves room for them */
const tried = (c, w) => !w || thickK === 1 && dotK === 1 ? w : (w = solid(w), { ...w, strokes: sized(c, w.strokes, thickK, dotK).strokes });
/** the place of the marks, set by hand, keeps its distance from the ink when that grows from a to b */
function spotsFollow(c, a, b) {
  const p = gaps.anc[c.id], [A, B] = p ? [a, b].map(w => open(w.strokes, w.mask, w.simp || 0)) : []; if (!A?.length || !B.length) return; const from = boxAll(A), to = boxAll(B);
  gaps.anc[c.id] = p.map((q, i) => { const e = (c.k === 'mark') === !!i ? 1 : 3; return q && [q[0], Math.round((q[1] + to[e] - from[e]) * 100) / 100]; });      // over a letter its top counts, and for a mark over it the foot of the mark
}
async function applyWidths(k, d, pen0 = inkSize) {
  const pt = v => Math.round(v * 10) / 10, step = (q, f) => units?.[q] ? tr(`من ${pt(units[q])} إلى ${pt(units[q] * f)}`, `from ${pt(units[q])} to ${pt(units[q] * f)}`) : Math.round(f * 100) + '%', said = [k !== 1 && tr(`سُمك الحروف ${step('all', k)}`, `letters ${step('all', k)}`), d !== 1 && tr(`النقاط والتشكيل ${step('dots', d)}`, `dots and marks ${step('dots', d)}`)].filter(Boolean).join(comma), todo = [...DOTS, ...T.cells].filter(c => has(c.id)), old = new Map(); let lines = 0;
  old.join = { ...join }; old.pen = pen0; old.ly = new Map(); thickK = dotK = 1;
  for (let i = 0; i < todo.length; i++) {
    const c = todo[i], id = c.id, w = work.get(id), L = layers.get(id); if (!w) continue; const r = sized(c, solid(w).strokes, k, d); let n = r.n;
    const list = L?.list.map((l, j) => { if (j === L.i || !l.w) return l; const q = sized(c, solid(l.w).strokes, k, d); n += q.n; return { ...l, w: { ...l.w, strokes: q.strokes, mask: null, redo: [] } }; }); if (!n) continue;
    old.set(id, w); if (L) { old.ly.set(id, L); layers.set(id, { ...L, list }); } work.set(id, { ...w, strokes: r.strokes, mask: null, redo: [] }); touched(id); if (r.strokes.some(s => s.dot != null)) dress(c); spotsFollow(c, w, work.get(id)); lines += n; if (i % 8 === 7) { await new Promise(q => setTimeout(q)); }
  }
  if (k !== 1) { if (join.w) { join.w = Math.max(2, Math.min(40, Math.round(join.w * k * 10) / 10)); joinChanged(); } for (const id of old.keys()) if (widths.has(id) && stale.has(id)) widths.set(id, widths.get(id).map(v => v * k)); } accepted.clear(); saveRoom();      // near enough until they are measured again
  before = old; old.n = ++editSeq; step1(); buttons(); shownJoin = 0; joinInfo(); redraw(); fit(); count(); measureSoon();
  const many = old.size === 1 ? 'شكل واحد' : old.size === 2 ? 'شكلين' : old.size < 11 ? old.size + ' أشكال' : old.size + ' شكلًا';
  $('notetext').textContent = tr(`تغيّر ${many}: ${said}.`, `Changed ${old.size} glyph${old.size === 1 ? '' : 's'}: ${said}.`);
  $('note').hidden = false; clearTimeout(noteTimer); noteTimer = setTimeout(() => { $('note').hidden = true; }, 30000); if (!lines) say1(tr('لا حبر هنا يتغيّر سُمكه.', 'There is no ink here whose width can change.'));
}
let simpTimer = 0;
on($('simpall'), 'click', () => {
  const v = simpSet(); for (const c of [...DOTS, ...T.cells]) if (has(c.id)) { work.get(c.id).simp = v; touched(c.id); }
  fit(); count(); $('simpall').textContent = tr('تم على كل الحروف', 'Done for every letter'); clearTimeout(simpTimer); simpTimer = setTimeout(() => { $('simpall').textContent = tr('طبّق التبسيط على كل الحروف', 'Simplify every letter'); }, 2000);
});

// ---------- one joining stroke for the whole font ----------
let guided = null;                                          // was the guide painted for a drawn cell?
const join = { on: true, w: null, len: 6, cap: 'flat', cut: .25, raw: false, mine: {}, over: {} }, widths = new Map();     // w: chosen width, or null for the median of what was drawn; cap: how join ends are cut; raw: keep joins as drawn; mine: letters that differ from raw
try { Object.assign(join, JSON.parse(localStorage.getItem('khat-join') || '{}')); } catch { /* storage is off */ }
const joins = c => c.jr != null || c.jl != null;
if (!join.mine || typeof join.mine !== 'object') join.mine = {}; if (!join.over || typeof join.over !== 'object') join.over = {}; if (!['flat', 'bevel', 'round'].includes(join.cap)) join.cap = 'flat';
const rawOf = c => c.id in join.mine ? !!join.mine[c.id] : !!join.raw;             // this letter's joins are kept exactly as drawn
const capKey = () => join.cap === 'bevel' ? 'b' + join.cut : join.cap;
const stale = new Set(), unmeasured = c => !widths.has(c.id) || stale.has(c.id);      // a letter being redrawn keeps its last width until it is measured again, or the automatic width would jump and every letter be worked out anew
function measure(c) { if (unmeasured(c)) { stale.delete(c.id); const w = merged(c.id), o = roomy(c, w); widths.set(c.id, joinWidths(o.T, o.c, o.a, Math.max(16, widthOf(w) * 1.4))); } return widths.get(c.id); }
let autoW = 0;                                              // the middle width of all joins; it stays put while that moves by less than a hair
function joinWidth() {
  if (join.w) return Math.round(join.w * thickK * 10) / 10; const all = [...widths.values()].flat().sort((a, b) => a - b);
  const mid = all.length ? (all[all.length >> 1] + all[(all.length - 1) >> 1]) / 2 : 7.5; if (!(Math.abs(mid - autoW) < .15)) autoW = Math.round(mid * 10) / 10; return Math.round(autoW * thickK * 10) / 10;
}
const shapeOf = c => glyph(c)?.joins || [];                  // where the joins of a drawing end and where they meet the letter
// The sheet shows the glyph itself, exactly as the font gets it. Ink that the font leaves out stays behind as a faint shadow.
function inkPath(c, g) {
  const p = new Path2D(), X = v => v * T.S + g.x0, Y = v => c.base - v * T.S;
  for (const q of g.contours) { const n = q.length, s = q.findIndex(z => z.on); if (s < 0) continue; const at = i => q[(s + i) % n]; p.moveTo(X(at(0).x), Y(at(0).y)); for (let i = 1; i <= n; i++) { const z = at(i); if (z.on) p.lineTo(X(z.x), Y(z.y)); else { const y = at(i + 1), on = y.on; p.quadraticCurveTo(X(z.x), Y(z.y), X(on ? y.x : (z.x + y.x) / 2), Y(on ? y.y : (z.y + y.y) / 2)); if (on) i++; } } p.closePath(); }
  return p;
}
function paintFinal(g, c) {                                 // g already in points
  const o = glyph(c); if (!o) return false; const p = inkPath(c, o); g.globalCompositeOperation = 'destination-in'; g.fillStyle = '#0000001f'; g.fillRect(-999, -999, 2999, 2999); g.globalCompositeOperation = 'source-over'; g.fillStyle = K.ink; g.fill(p);
  joinOutline(g, c, o, .45);
  return true;
}
// Each joined side has two points and a handle on each, as the path tool draws them: where the join meets the letter, and where it ends on the join line.
const joinAt = (c, s) => { const f = live?.jh?.side === s.side && live.t?.jn?.[s.side] || { x: s.end, ax: s.at[0], ay: s.at[1], eh: s.c[0], hx: s.c[1], hy: s.c[2] }, jy = c.base - T.join * T.S, sx = f.x - (s.side === 'r' ? 1 : -1);      // the curve begins a point inside the end, as it is traced
  return { f, jy, sx, end: [f.x, jy], eh: [sx + f.eh, jy], at: [f.ax, f.ay], h: [f.ax + f.hx, f.ay + f.hy] }; };
const joinGrips = () => (paneNow === 'join' || tool === 'move') && joins(cur) && has(cur.id) ? shapeOf(cur).flatMap(s => { const q = joinAt(cur, s); return ['at', 'h', 'end', 'eh'].map(kind => ({ side: s.side, kind, x: q[kind][0], y: q[kind][1], s })); }) : [];
function paintGrips(g) {
  const u = 1 / cssPt(), l = joinGrips(); if (!l.length) return;
  for (const s of shapeOf(cur)) { const q = joinAt(cur, s);
    if (live?.jh) { g.beginPath(); g.moveTo(q.sx, q.jy); g.bezierCurveTo(...q.eh, ...q.h, ...q.at); g.lineCap = 'round'; g.lineWidth = s.w; g.strokeStyle = K.join; g.globalAlpha = .4; g.stroke(); g.globalAlpha = 1; }      // a light stand-in while the hand moves: the letter is traced when it lifts
    g.beginPath(); g.moveTo(...q.end); g.lineTo(...q.eh); g.moveTo(...q.at); g.lineTo(...q.h); g.lineWidth = 1.2 * u; g.strokeStyle = K.join; g.stroke(); }
  for (const q of l) { const small = q.kind === 'h' || q.kind === 'eh'; g.beginPath(); g.arc(q.x, q.y, (small ? 4.5 : 7) * u, 0, 7); g.fillStyle = small ? K.join : '#fff'; g.fill(); g.lineWidth = (small ? 1.5 : 2.5) * u; g.strokeStyle = small ? '#fff' : K.join; g.stroke(); }
}
const glyphPath = t => { const p = new Path2D(); for (const c of t.contours) { const n = c.length, mid = (a, b) => [(a.x + b.x) / 2, (a.y + b.y) / 2], s = c.findIndex(q => q.on), o = i => c[(s + i) % n]; p.moveTo(o(0).x, o(0).y); for (let i = 1; i <= n; i++) { const q = o(i); if (q.on) p.lineTo(q.x, q.y); else { const z = o(i + 1); p.quadraticCurveTo(q.x, q.y, ...(z.on ? [z.x, z.y] : mid(q, z))); if (z.on) i++; } } p.closePath(); } return p; };
const grey = new Map();
function greyGlyph(c) {                                     // a stand-in neighbour made from the model letter, until one is drawn
  const th = joinWidth(), gk = th + capKey(); if (grey.get(c.id)?.th !== gk) grey.set(c.id, { th: gk, g: traceCell(T, c, alphaOf(c, g => { g.setTransform(Q, 0, 0, Q, 0, 0); g.fill(P(c.path)); const y = c.base - 90 * T.S; if (c.jr != null) g.fillRect(c.r0 - 2, y, c.jr - c.r0 + 2, 90 * T.S); if (c.jl != null) g.fillRect(c.jl, y, c.l0 + 2 - c.jl, 90 * T.S); })[0], 2.6, th, { cap: join.cap, cut: join.cut }) }); return grey.get(c.id).g;
}
function joinSample() {                                     // this letter between neighbours, exactly as the font will set it
  const box = $('sample'), g = box.getContext('2d'), p = $('joinpop'), show = join.on && joins(cur), home = pen.jpop ? $('paper') : $('joindock');
  if (p.classList.contains('out')) return;                 // being dragged out of the join tab: leave it where the finger is
  if (p.parentElement !== home) home.append(p); p.classList.toggle('dock', !pen.jpop); p.hidden = !show; if (!show) return; p.classList.toggle('min', !!pen.jmin && pen.jpop); popPlace(); if (pen.jmin && pen.jpop) return;
  const near = f => { const l = T.cells.filter(c => c.k === 'letter' && c.f === f && c !== cur); return l.find(c => c.t === cur.t && ready(c)) || l.find(ready) || l.find(c => c.t === (f === 'fin' ? 'ن' : 'س')); };
  const one = c => { const t = c && ready(c) ? glyph(c) : null; return t ? { t, col: c === cur ? K.ink : K.mate } : { t: greyGlyph(c), col: K.grey }; }, mine = one(cur), row = cur.f === 'ini' ? [mine, one(near('med')), one(near('fin'))] : cur.f === 'fin' ? [one(near('ini')), one(near('med')), mine] : [one(near('ini')), mine, one(near('fin'))];
  const W = row.reduce((n, r) => n + r.t.adv, 0), y1 = Math.max(...row.map(r => r.t.box[3]), 400) + 60, y0 = Math.min(...row.map(r => r.t.box[1]), -150) - 60, k = Math.min((box.width - 40) / (W + 120), box.height / (y1 - y0)); let x = box.width / 2 + W * k / 2;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, box.width, box.height); const base = (box.height + (y1 + y0) * k) / 2; g.strokeStyle = '#8db8ff'; g.lineWidth = 1.5 * dense(); g.beginPath(); g.moveTo(0, base - T.join * k); g.lineTo(box.width, base - T.join * k); g.stroke();
  for (const r of row) { x -= r.t.adv * k; g.setTransform(k, 0, 0, -k, x, base); g.fillStyle = r.col; g.fill(glyphPath(r.t)); }
}
// The join sample floats over the board for every letter that joins, so it can be watched while drawing. It can be moved, resized, folded or hidden.
function popPlace() {
  if (!pen.jpop) { const p = $('joinpop'), w = p.offsetWidth || 260, k = dense(), c = $('sample'), cw = Math.round(w * k), ch = Math.round(w * .5 * k); if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; } return; }
  const p = $('joinpop'), r = $('paper').getBoundingClientRect(), b = pen.jbox || { x: 1, y: 0, w: innerWidth <= 560 ? 170 : 300 }, w = Math.round(Math.max(170, Math.min(b.w, r.width - 16)));
  p.style.width = w + 'px'; const h = p.offsetHeight; p.style.left = 8 + Math.max(0, r.width - 16 - w) * b.x + 'px'; p.style.top = 8 + Math.max(0, r.height - 16 - h) * b.y + 'px';
  const k = dense(), c = $('sample'), cw = Math.round(w * k), ch = Math.round(w * .5 * k); if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
}
{
  const p = $('joinpop'); let d = null;
  // From the join tab it is dragged out by its bar and dropped on the board; let go anywhere else and it goes back.
  const place = (r, l, t, w, h) => { pen.jbox = { x: r.width - 16 - w > 0 ? (l - 8) / (r.width - 16 - w) : 0, y: r.height - 16 - h > 0 ? (t - 8) / (r.height - 16 - h) : 0, w }; };
  const outTo = (x, y) => { const r = $('paper').getBoundingClientRect(), w = Math.min(300, r.width - 16), b = p.getBoundingClientRect(); place(r, Math.max(8, Math.min(r.width - 8 - w, x - r.left)), Math.max(8, Math.min(r.height - 8 - b.height, y - r.top)), w, b.height); pen.jpop = true; pen.jmin = false; savePen(); p.classList.remove('out', 'held'); p.style.left = p.style.top = ''; joinSample(); };
  const start = (e, kind) => { if (e.button > 0) return; e.preventDefault(); const b = p.getBoundingClientRect(); d = { kind: pen.jpop ? kind : 'out', x: e.clientX, y: e.clientY, l: p.offsetLeft, t: p.offsetTop, w: p.offsetWidth, ox: e.clientX - b.left, oy: e.clientY - b.top, bw: b.width }; p.classList.add('held'); };
  on(p, 'pointerdown', e => e.stopPropagation()); on(p, 'wheel', e => e.stopPropagation());
  on($('joinbar'), 'pointerdown', e => { if (!e.target.closest('button')) start(e, 'move'); }); on($('joingrow'), 'pointerdown', e => start(e, 'grow'));
  {
    on(window, 'pointermove', e => {
      if (!d) return;
      if (d.kind === 'out') { if (!p.classList.contains('out') && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return; p.classList.add('out'); p.style.width = d.bw + 'px'; p.style.left = e.clientX - d.ox + 'px'; p.style.top = e.clientY - d.oy + 'px'; return; }
      const r = $('paper').getBoundingClientRect(), dx = e.clientX - d.x, dy = e.clientY - d.y; let l = d.l, t = d.t, w = d.w;
      if (d.kind === 'move') { l += dx; t += dy; } else { w = Math.max(170, Math.min(r.width - 16, d.w + (Math.abs(dx) > Math.abs(dy) * 2 ? -dx : dy * 2))); l = d.l + d.w - w; }
      p.style.width = w + 'px'; const h = p.offsetHeight; l = Math.max(8, Math.min(r.width - 8 - w, l)); t = Math.max(8, Math.min(r.height - 8 - h, t));
      place(r, l, t, w, h); if (d.kind === 'grow') joinSample(); else popPlace();
    });
    for (const t of ['pointerup', 'pointercancel']) on(window, t, e => {
      if (!d) return; const was = d; d = null; p.classList.remove('held');
      if (was.kind !== 'out') { savePen(); return; }
      if (!p.classList.contains('out')) return;            // a tap on the bar, not a drag
      const r = $('paper').getBoundingClientRect(), b = p.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + 20;
      if (t === 'pointerup' && cx > r.left && cx < r.right && cy > r.top && cy < r.bottom) outTo(b.left, b.top);
      else { p.classList.remove('out'); p.style.left = p.style.top = p.style.width = ''; joinSample(); }
    });
  }
  on($('joinmin'), 'click', () => { pen.jmin = !pen.jmin; savePen(); joinSample(); });
  on($('joinx'), 'click', () => { pen.jpop = false; savePen(); p.style.left = p.style.top = p.style.width = ''; joinSample(); const tab = document.querySelector('[data-p=join]'); tab.classList.remove('jnudge'); void tab.offsetWidth; tab.classList.add('jnudge'); say1(tr('رجعت المعاينة إلى قسم «الوصلة». اسحبها منه إلى اللوحة متى أردت.', 'The preview went back to the “Join” tab. Drag it onto the board whenever you like.')); });
  on($('joinout'), 'click', () => { const r = $('paper').getBoundingClientRect(); outTo(r.right - 316, r.top + 8); });
  on(window, 'resize', () => { if (!$('joinpop').hidden) joinSample(); });
}
let measuring = 0, shownJoin = 0;
function measureSoon() {                                    // a few cells at a time, so drawing never waits
  if (measuring) return; measuring = setTimeout(function next() {
    const t = performance.now(), left = handBusy() || thickK !== 1 || dotK !== 1 ? [null] : !join.on ? [] : T.cells.filter(c => joins(c) && ready(c) && unmeasured(c));      /* the widths only serve joins: with them off, nothing to measure */ if (handBusy() || thickK !== 1 || dotK !== 1) { measuring = setTimeout(next, 300); return; }
    while (left.length && performance.now() - t < 10) measure(left.pop()); if (left.length) { measuring = setTimeout(next, 30); return; }
    measuring = 0; joinInfo();
  }, 250);
}
function joinInfo() {
  const w = joinWidth(), own = join.on && joins(cur) && ready(cur) && measure(cur); $('joinon').checked = join.on; $('joinset').hidden = !join.on; $('joinw').value = w; $('joinlen').value = $('joinlenv').textContent = join.len; $('joinv').textContent = join.w ? w : tr(`${w}، تلقائي`, `${w}, auto`);
  $('jointake').disabled = !own?.length; $('joinauto').disabled = !join.w; const look = (join.on ? w + '/' + join.len : '0/' + join.len) + '/' + capKey() + '/' + rawOf(cur); if (shownJoin !== look) { shownJoin = look; paintGuide(gG, scale, cur, false, view); redraw(); }
  const l = join.on && joins(cur) && has(cur.id) && !live ? shapeOf(cur) : [], far = l.some(s => s.off > 3.5), set = !!work.get(cur.id)?.jn;
  $('jointip').textContent = !join.on ? tr('متوقفة: كل وصلة بسُمكها كما رسمته. ما تراه على اللوحة هو ما يخرج في الخط.', 'Off: every join keeps the width you drew. What you see on the board is what goes into the font.') : !joins(cur) ? tr('هذا الشكل لا يتصل بغيره. اختر حرفًا في أول الكلمة أو وسطها أو آخرها لترى الوصلة.', 'This form doesn’t join. Choose a letter at the start, middle or end of a word to see the join.') : !has(cur.id) ? tr('ارسم جسم الحرف فقط، وسأضيف الوصلة الزرقاء بنفسي.', 'Draw only the body of the letter and I’ll add the blue join myself.') : tr('ما تراه على اللوحة هو ما يخرج في الخط تمامًا، والظل الباهت زائد لن يظهر. اسحب الدائرتين البيضاوين لتحدد أين تبدأ الوصلة وأين تنتهي، والمقبضين الصغيرين لتشكّل انحناءها. مقبض الطرف أفقي دائمًا حتى تلتقي الحروف مستوية. وخطّا الجانبين مستقلان عنها: اسحبهما إلى الداخل كما تشاء ليتداخل الحرف مع جاره.', 'What you see on the board is exactly what goes into the font, and the faint shadow won’t appear. Drag the two white circles to set where the join starts and ends, and the two small handles to shape its curve. The outer handle stays level so letters meet flat. The side lines are apart from it: drag them in as far as you like to run the letter into its neighbour.');
  $('joinwarn').hidden = !far || paneNow !== 'join' || set || rawOf(cur); $('joinreset').hidden = !set || rawOf(cur); modeInfo(); joinSample();
}
// Joins kept as drawn, for all letters or some, and the shape of the end of the automatic ones.
function modeInfo() {
  const raw = rawOf(cur), mine = cur.id in join.mine, j = joins(cur);
  for (const b of $('joinraw').children) b.setAttribute('aria-pressed', (b.dataset.k === 'raw') === !!join.raw);
  $('joinminebox').hidden = !j; $('joinmine').checked = mine;
  $('joinminetext').textContent = join.raw ? tr('إلا هذا الحرف: اجعل وصلته تلقائية', 'Except this letter: make its join automatic') : tr('إلا هذا الحرف: اتركه كما رسمته', 'Except this letter: keep it as drawn');
  for (const b of $('joincap').children) b.setAttribute('aria-pressed', b.dataset.k === join.cap);
  $('cutbox').hidden = join.cap !== 'bevel'; $('joincut').value = Math.round(join.cut * 100); $('joincutv').textContent = Math.round(join.cut * 100) + '%';
  const loose = j && raw && has(cur.id) && !live ? glyph(cur)?.loose || [] : [];
  $('rawwarn').hidden = !loose.length;
  if (loose.length) $('rawwarn').textContent = tr(`طرف الحرف من ${loose.length > 1 ? 'الجهتين' : loose[0] === 'r' ? 'اليمين' : 'اليسار'} لا يصل إلى خط الوصل الأزرق، فلن يلتصق بجاره في الكلمة. مدّ الذيل حتى الخط، أو اجعل وصلة هذا الحرف تلقائية.`, `The ${loose.length > 1 ? 'two ends' : loose[0] === 'r' ? 'right end' : 'left end'} of the letter doesn’t reach the blue join line, so it won’t touch its neighbour in a word. Draw the tail on to the line, or make this letter’s join automatic.`);
  if (j && raw) $('jointip').textContent = tr('كما رسمتها: رسمك يدخل الخط كما هو، بلا إضافة ولا قص، وحافة الحرف حيث ينتهي حبرك. أنهِ الذيل على خط الوصل الأزرق ليلتصق بجاره.', 'As drawn: your drawing goes into the font as it is, with nothing added or cut, and the letter ends where your ink ends. Finish the tail on the blue join line so it meets its neighbour.');
}
on($('joinraw'), 'click', e => { const k = e.target.closest('button')?.dataset.k; if (!k) return; join.raw = k === 'raw'; join.mine = {}; joinChanged(); say1(join.raw ? tr('كل الوصلات كما رسمتها الآن. ارسم الذيل حتى خط الوصل الأزرق.', 'Every join is kept as drawn now. Draw each tail on to the blue join line.') : tr('رجعت الوصلات تلقائية.', 'Joins are automatic again.')); });
on($('joinmine'), 'change', () => { if ($('joinmine').checked) join.mine[cur.id] = !join.raw; else delete join.mine[cur.id]; joinChanged(); });
on($('joincap'), 'click', e => { const k = e.target.closest('button')?.dataset.k; if (!k) return; join.cap = k; joinChanged(); });
on($('joincut'), 'input', () => { join.cut = +$('joincut').value / 100; joinChanged(); });
let joinTimer = 0;
function saveJoin() { try { localStorage.setItem('khat-join', JSON.stringify(join)); } catch { /* storage is off */ } }
function joinChanged() { saveJoin(); joinInfo(); clearTimeout(joinTimer); if (!$('result').hidden) joinTimer = setTimeout(() => make(true), 400); }
on($('joinon'), 'change', () => { join.on = $('joinon').checked; joinChanged(); if (join.on) measureSoon(); });
on($('joinw'), 'input', () => { join.w = +$('joinw').value; joinChanged(); });
on($('joinfix'), 'click', () => { const l = shapeOf(cur).filter(s => s.off > .5); if (!l.length) return; const w = tidy(), y = l.reduce((n, s) => n + s.dy, 0) / l.length, { t } = editable(w, []); t.strokes = t.strokes.map(s => shift(s, 0, y)); commit(w, t); });
on($('joinreset'), 'click', () => { const w = work.get(cur.id); if (w?.jn) commit(w, { ...w, strokes: w.strokes.filter(s => s.m !== 'snap'), jn: null }); });
on($('joinlen'), 'input', () => { join.len = +$('joinlen').value; joinChanged(); });
on($('joinauto'), 'click', () => { join.w = null; joinChanged(); });
on($('jointake'), 'click', () => { const l = measure(cur); if (l.length) { join.w = Math.round(l.reduce((a, b) => a + b) / l.length * 10) / 10; joinChanged(); } });

// ---------- the sides of a glyph and the spots where marks sit ----------
// Two lines on the board: at a free side the line sets the room beside the letter, at a joined side where its join ends. The spots, shown on request,
// tell where vowel marks go above and below a letter, or which point of a mark lands there.
const snapTop = () => (18 * dense() - view.y) / scale;                             // the tabs stay at the top of the board
let shapeWas = null;                                       // while the letter at hand is not traced again yet, its last shape stands in: what is being dragged must not go out of sight
function shapeNow() {
  const fresh = glyphFresh(cur), o = live?.s || !fresh ? traced.get(cur.id)?.g : glyph(cur); if (!live?.s && !fresh) traceLater(cur.id);
  if (o) shapeWas = { id: cur.id, o }; return o || (!fresh && shapeWas?.id === cur.id ? shapeWas.o : null);
}
function sideLines() {
  if (!pen.edges || cur.k === 'dots' || cur.k === 'mark' || cur.blank || cur.t === '\u0640' || !has(cur.id)) return []; const o = shapeNow(); if (!o) return [];
  const free = loose(cur), s = gaps.side[cur.id] || [0, 0], out = [];
  for (const [i, side] of [[0, 'r'], [1, 'l']]) {
    const way = i ? -1 : 1, x = i ? o.x0 : o.x0 + o.adv * T.S;
    if (free[i]) out.push({ side, x: x + way * s[i] * T.S, v: s[i], get: () => gaps.side[cur.id]?.[i] || 0, set: (v, d) => { const n = [...(gaps.side[cur.id] || [0, 0])]; n[i] = Math.round(sideCut(cur, i, v + way * d[0] / T.S)); if (n[0] || n[1]) gaps.side[cur.id] = n; else delete gaps.side[cur.id]; } });
    else out.push({ side, x, v: join.over[cur.id]?.[i] || 0, inward: true, get: () => join.over[cur.id]?.[i] || 0, set: (v, d) => {      // a joined side starts where the join ends; moved in, the join runs on into the neighbour, moved out, it grows longer
        const n = [...(join.over[cur.id] || [0, 0])]; n[i] = Math.round(sideCut(cur, i, v + way * d[0] / T.S)); if (n[0] || n[1]) join.over[cur.id] = n; else delete join.over[cur.id];
        saveJoin(); freshSoon(); joinSample(); } });
  }
  return out;
}
function anchors() {                                        // [{k: 0 above, 1 below; x, y in points; mine: placed by hand}]
  if (!pen.anchors || cur.k === 'dots' || cur.blank || cur.t === '\u0640' || !has(cur.id)) return []; const o = shapeNow(); if (!o) return [];
  return (cur.k === 'mark' ? [+isLow(cur.t)] : [0, 1]).map(k => { const p = spotOf(cur, k, o), c = cur; let own = null, d = [0, 0];
    const move = q => { const to = (of, p) => { const n = [...(gaps[of][q.o.id] || [null, null])]; n[k] = [p[0] + d[0], p[1] + d[1]].map(q => Math.round(q * 100) / 100); gaps[of][q.o.id] = n; }; to('anc', q.at); to('by', q.by); if (c.k !== 'mark' && !pen.markalone) to('lift', q.lift); };
    const one = (o, at) => ({ o, at, lift: gaps.lift[o.id]?.[k] || [0, 0], by: gaps.by[o.id]?.[k] || [0, 0], hand: handOn(o, k) });
    return { k, x: p[0], y: p[1], mine: !!gaps.anc[c.id]?.[k], get: () => [p[0], p[1]], set: (v, by) => {
      own ||= one(c, v);
      d = [Math.max(-FAR, Math.min(c.w + FAR, v[0] + by[0])) - v[0], Math.max(-FAR, Math.min(T.h + FAR, v[1] + by[1])) - v[1]].map(q => Math.round(q * 100) / 100);
      move(own); if (c.k !== 'mark' && !pen.markalone) { carryHand(own, d); dress(c); }
    }, done: () => {
      if (!own || c.k === 'mark') return; const rest = mates(c).filter(o => o !== c).map(o => one(o, spotOf(o, k))).filter(q => q.at); for (const q of rest) { move(q); if (!pen.markalone) carryHand(q, d); } if (!pen.markalone) dressSoon(rest.map(q => q.o.id)); const n = rest.length;
      if (n && pen.allspots) say1(pen.markalone ? tr(`تحرّك التشكيل وحده في كل الحروف المرسومة، وعددها ${n + 1}.`, `Moved without the dots in all ${n + 1} letters drawn.`) : tr(`تحرّك الموضع والنقاط معه في كل الحروف المرسومة، وعددها ${n + 1}.`, `Moved with its dots in all ${n + 1} letters drawn.`)); else if (n) say1(tr(`تحرّك الموضع نفسه في ${n === 1 ? 'حرف آخر له' : n === 2 ? 'حرفين آخرين لهما' : `${n} ${n < 11 ? 'حروف أخرى لها' : 'حرفًا آخر لها'}`} الهيكل نفسه.`, `Moved in ${many(n, 'other letter')} with the same body too.`));
    } }; });
}
// The marks of a letter hang on its body, and so do its dots: whoever moves the spot above or below moves the dots of that side too, in every letter that shares the body, unless the marks are to move alone.
const fontGlyph = c => {                                   // a letter of a font one opened, as long as it is untouched: read from the font, not traced again; the dots the font sets on it count, as they do in a tracing
  const m = opened?.map[c.id]; if (!m || m.length > 3 || edited(c.id)) return null; const u = 1000 / opened.F.upm, s = opened.F.subs(m[0]); if (!s.length) return null; const b = boxOfSubs(s).map(v => v * u), dots = work.get(c.id).strokes.filter(q => q.fm);
  if (dots.length) { const d = boxAll(open(dots, null, 0)); b[0] = Math.min(b[0], (d[0] - m[1]) / T.S); b[2] = Math.max(b[2], (d[2] - m[1]) / T.S); b[1] = Math.min(b[1], (c.base - d[3]) / T.S); b[3] = Math.max(b[3], (c.base - d[1]) / T.S); }
  return { x0: m[1], adv: m[2] * u, box: b };
};
function spotOf(c, k, o = fontGlyph(c) || glyph(c)) {                       // where the marks of a side meet a letter, or a mark its letter, in points
  const own = gaps.anc[c.id]?.[k]; if (own) return own; if (!o) return null; const mark = c.k === 'mark', b = o.box, mid = mark ? (b[0] + b[2]) / 2 : (Math.max(0, b[0]) + Math.min(o.adv, b[2])) / 2;
  return [o.x0 + mid * T.S, c.base - (mark ? (k ? b[3] : b[1]) : k ? Math.min(0, b[1]) - 60 : Math.max(330, b[3] + 60)) * T.S];
}
function clan(c) { if (!pen.sync) return [c]; const root = [...above(c)].at(-1) || c.id; return T.cells.filter(o => o === c || (has(o.id) && (o.id === root || above(o).has(root)))); }
const mates = c => pen.allspots && bodied(c) ? T.cells.filter(o => o === c || (bodied(o) && has(o.id))) : clan(c), bodied = c => shares(c) && !c.blank && c.t !== '\u0640';      // who moves along: every letter drawn, or those of the same body
const roomNow = () => ({ side: { ...gaps.side }, anc: { ...gaps.anc }, lift: { ...gaps.lift }, by: { ...gaps.by }, over: { ...join.over } });
function roomStep(prev) { commit(prev, get(cur.id)); }
function handOn(c, k) {                                     // the dots of a side drawn by hand in the letter itself -> [place among its strokes, stroke]
  const w = work.get(c.id); if (!mayTake(c) || !w || w.mask || w.strokes.some(s => s.m === 'erase' || s.m === 'move') || !handDots(c)) return []; const dot = dotTest(c), b = boxAll(splitDots(c)[0].filter(s => s.dot == null)), y = (b[1] + b[3]) / 2;
  return w.strokes.map((s, i) => [i, s]).filter(([, s]) => s.dot == null && !s.no && (s.m === 'pen' || s.m === 'reed' ? dot(s) : s.m === 'shape' && s.loops.every(l => dot({ m: 'pen', p: l.p }))) && +(middle(boxOf(s))[1] > y) === k);
}
function carryHand({ o, hand }, d) { if (!hand.length) return; const w = work.get(o.id), strokes = [...w.strokes]; for (const [i, s] of hand) strokes[i] = shift(s, d[0], d[1]); work.set(o.id, { ...w, strokes, nd: 1 }); touched(o.id); }
function dotsAlone(ids) {                                   // asked before dots of the letter at hand are moved: what keeps its marks where they are, and takes the dots of the other letters along when all letters are meant
  const w = work.get(cur.id), c = cur; if (!pen.dotalone || !w || !mayTake(c)) return null; const all = entries(w), hand = new Set([0, 1].flatMap(k => handOn(c, k).map(q => q[1]))), isDot = e => e.up[0] ? e.up[0].dot != null || !!e.up[0].fm : hand.has(e.shape || e.s);
  const rest = all.map((_, i) => i).filter(i => !isDot(all[i])); if (!ids.length || !rest.length || !ids.every(i => all[i] && isDot(all[i]))) return null;
  const mid = l => middle(boxOfAll(all, l))[1], k = +(mid(ids) > mid(rest)), spots = o => [0, 1].map(k => spotOf(o, k)), pin = (o, l) => { gaps.anc[o.id] = l.map((p, i) => gaps.anc[o.id]?.[i] || (p && p.map(v => Math.round(v * 100) / 100))); }, mine = spots(c);
  return d => {
    pin(c, mine); const l = pen.allspots ? mates(c).filter(o => o !== c && mayTake(o) && (handOn(o, k).length || work.get(o.id).strokes.some(s => s.dot != null && seatOf(o, work.get(o.id))(s.dot)?.[2] === k))) : [];      // those with dots on that side
    for (const o of l) { const was = spots(o), hand = handOn(o, k), put = (of, v) => { const q = [...(gaps[of][o.id] || [null, null])]; q[k] = v; gaps[of][o.id] = q; }, up = gaps.lift[o.id]?.[k] || [0, 0]; pin(o, was); put('by', gaps.by[o.id]?.[k] || [0, 0]); put('lift', [0, 1].map(i => Math.round((up[i] + d[i]) * 100) / 100)); carryHand({ o, hand }, d); }
    dressSoon(l.map(o => o.id)); roomed(); if (l.length) say1(tr(`تحرّكت النقاط وحدها في كل الحروف المرسومة، وعددها ${l.length + 1}.`, `The dots alone moved in all ${l.length + 1} letters drawn.`));
  };
}
function follow(c, o) {                                     // a body copied to a new letter brings the moved spots of its marks along
  let n = 0; for (const k of [0, 1]) { const l = gaps.lift[c.id]?.[k], b = gaps.by[c.id]?.[k] || l, p = b && !gaps.anc[o.id]?.[k] && spotOf(o, k); if (!p) continue; for (const [of, v] of [['anc', [p[0] + b[0], p[1] + b[1]]], ['by', b], ...(l ? [['lift', l]] : [])]) { const q = [...(gaps[of][o.id] || [null, null])]; q[k] = [...v]; gaps[of][o.id] = q; } n++; }
  if (n) { saveRoom(); dress(o); }
}
function faintMark(q) {                                     // a mark of one's own as it will sit at that spot: its glyph and where its origin falls
  if (cur.k === 'mark') return null; const m = T.cells.find(c => c.k === 'mark' && [...c.t].length === 1 && +isLow(c.t) === q.k && ready(c) && has(c.id)), o = m && (live?.s ? traced.get(m.id)?.g : glyph(m)); if (!o) return null;
  const own = gaps.anc[m.id]?.[q.k]; return { o, x: q.x - (own ? own[0] - o.x0 : (o.box[0] + o.box[2]) / 2 * T.S), y: q.y + (own ? m.base - own[1] : o.box[q.k ? 3 : 1] * T.S) };
}
function markAt(a) {                                        // pressed on the faint mark with an arrow: the mark is meant, not the dot beside it; a dot that lies under it goes first unless marks are moved alone
  if (tool !== 'move' && tool !== 'edit') return null; const u = 4 / cssPt(), q = anchors().find(q => { const f = faintMark(q), b = f?.o.box; return f && a[0] > f.x + b[0] * T.S - u && a[0] < f.x + b[2] * T.S + u && a[1] > f.y - b[3] * T.S - u && a[1] < f.y - b[1] * T.S + u; });
  return q && (pen.markalone || !pieceAt(a, 0)) ? q : null;
}
function edgeAt(a, near) {
  const u = 1 / cssPt(), y = snapTop(), l = [...anchors().map(q => [Math.hypot(q.x - a[0], q.y - a[1]) / 1.3, q]), ...sideLines().map(q => [Math.max(Math.abs(q.x - a[0]) - 8 * u, Math.abs(y - a[1]) - 4 * u), q])];
  return l.filter(q => q[0] < Math.max(near, 10 * u)).sort((p, q) => p[0] - q[0])[0]?.[1] || markAt(a);
}
function paintEdges(g) {
  const u = 1 / cssPt(), top = -view.y / scale, end = top + g.canvas.height / scale, y = snapTop(), dark = root.dataset.theme === 'dark'; g.save(); g.direction = 'ltr';
  for (const q of sideLines()) {
    const col = q.grip || q.inward ? K.join : dark ? '#ff9a5c' : '#d9480f'; g.strokeStyle = g.fillStyle = col; g.lineWidth = 1.2 * u; g.setLineDash([4 * u, 3 * u]); g.beginPath(); g.moveTo(q.x, top); g.lineTo(q.x, end); g.stroke(); g.setLineDash([]);
    g.beginPath(); g.roundRect(q.x - 15 * u, y - 11 * u, 30 * u, 22 * u, 7 * u); g.fill(); g.strokeStyle = dark ? '#12141a' : '#fff'; g.lineWidth = 2 * u; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(q.x - 8 * u, y); g.lineTo(q.x + 8 * u, y); for (const s of [-1, 1]) { g.moveTo(q.x + s * 4.5 * u, y - 4 * u); g.lineTo(q.x + s * 8.5 * u, y); g.lineTo(q.x + s * 4.5 * u, y + 4 * u); } g.stroke();
    if (q.v) { g.fillStyle = col; g.font = `700 ${12 * u}px Alexandria, sans-serif`; g.textBaseline = 'middle'; g.textAlign = q.side === 'r' ? 'left' : 'right'; g.fillText((q.v > 0 ? '+' : '−') + Math.abs(q.v), q.x + (q.side === 'r' ? 20 : -20) * u, y); }
  }
  const spots = anchors();
  for (const q of spots) {
    const f = faintMark(q); if (f) { g.save(); g.translate(f.x, f.y); g.scale(T.S, -T.S); g.globalAlpha = .3; g.fillStyle = K.ink; g.fill(glyphPath(f.o)); g.restore(); }
    const r = 9 * u; for (const [w, c] of [[4.5, dark ? '#12141a' : '#fff'], [2, q.mine ? '#c11574' : dark ? '#eef1f8' : '#12141a']]) { g.strokeStyle = c; g.lineWidth = w * u; g.beginPath(); g.moveTo(q.x - r, q.y); g.lineTo(q.x + r, q.y); g.moveTo(q.x, q.y - r); g.lineTo(q.x, q.y + r); g.rect(q.x - 4 * u, q.y - 4 * u, 8 * u, 8 * u); g.stroke(); }
    const t = cur.k === 'mark' ? tr('تقع على الحرف هنا', 'Meets the letter here') : q.k ? tr('حركات تحت', 'Marks below') : tr('حركات فوق', 'Marks above'); g.font = `600 ${12 * u}px Alexandria, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineWidth = 3 * u; g.strokeStyle = dark ? '#12141a' : '#fff'; g.strokeText(t, q.x + 14 * u, q.y); g.fillStyle = q.mine ? (dark ? '#ff8ac4' : '#c11574') : K.ink; g.fillText(t, q.x + 14 * u, q.y);
  }
  g.restore();
}
// Units to the em: the drawings stay as they are, only the numbers they are counted in change, here and in the font
function upmInfo() { $('upm').value = gaps.upm; for (const e of $('upmbox').querySelectorAll('input,button')) e.disabled = !!opened; }
function setUpm(v) { if (v == null || opened) return upmInfo(); v = upmOf(v); if (v !== gaps.upm) { gaps.upm = v; roomed(); repaint(); numBar(true); if (finding()) findInfo(); } upmInfo(); }
on($('upm'), 'change', () => setUpm(readNum($('upm').value))); on($('upm'), 'keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('upm').blur(); } e.stopPropagation(); });
for (const b of $('upmbox').querySelectorAll('button')) on(b, 'click', () => setUpm(+b.textContent));
function edgeInfo() { $('edgereset').hidden = !gaps.side[cur.id] && !gaps.anc[cur.id] && !join.over[cur.id]; }
on($('edgereset'), 'click', () => { const prev = { ...get(cur.id) }; delete gaps.side[cur.id]; const all = gaps.anc[cur.id] ? mates(cur).filter(o => gaps.anc[o.id]) : [cur]; for (const o of all) { for (const k of [0, 1]) { const l = gaps.lift[o.id]?.[k]; if (l) carryHand({ o, hand: handOn(o, k) }, [-l[0], -l[1]]); } delete gaps.anc[o.id]; delete gaps.lift[o.id]; delete gaps.by[o.id]; } dress(cur); dressSoon(all.filter(o => o !== cur).map(o => o.id)); if (join.over[cur.id]) { delete join.over[cur.id]; saveJoin(); freshSoon(); joinSample(); } roomed(); roomStep(prev); });

// ---------- the points of a shape ----------
// Every stroke, and every outline of an uploaded letter, is listed with the shift that places it on the sheet.
const ringed = s => { const N = s.nodes; return N?.length > 3 && Math.hypot(N[0][0] - N.at(-1)[0], N[0][1] - N.at(-1)[1]) < .01; };      // a line the pen closed: its first point and its last are one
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
const nodeCache = new WeakMap();
function nodesOf(s, level) {                                // the points simplify leaves; with simplify off, a light thinning so they can be grabbed
  if (held(s, level)) return s.nodes; const o = nodeCache.get(s); if (o?.level === level && o.n === s.p.length) return o.nodes;
  const nodes = simplify(s.p, level, s.closed).nodes; nodeCache.set(s, { level, n: s.p.length, nodes }); return nodes;
}
function editable(w, ids) {                                     // a copy of the drawing in which the listed pieces may be changed
  const clone = l => l.filter(s => s.m !== 'snap').map(s => s.items ? { ...s, items: clone(s.items), ...(s.comp && { was: s.items }) } : s.loops ? { ...s, loops: [...s.loops] } : { ...s }), t = { ...w, strokes: clone(w.strokes), mask: w.mask, redo: [] };
  const own = ids.map(i => {
    const e = entries(t)[i]; for (const c of e.up) c.edited = 1;
    if (!e.shape && e.s.closed) { const shape = { m: 'shape', loops: loopsOf(e.h.mask).map(l => ({ ...l })) }; e.h.mask = null; e.list.unshift(shape); return shape.loops[e.k]; }
    return e.shape ? (e.shape.loops[e.k] = { ...e.s }) : e.s;
  });
  return { t, own };
}
// A changed letter keeps a mark of how it was before: dress() tells from it that dots were taken out by hand. Undo has a history of its own, see record().
const stateOf = w => ({ strokes: w.strokes, mask: w.mask, jn: w.jn, simp: w.simp, nd: w.nd });
const stamped = (prev, strokes, more) => [...strokes.filter(s => s.m !== 'snap'), { m: 'snap', prev: stateOf(prev), n: ++editSeq, ...more }];
function commit(prev, t) { const p = plain(prev); if (present) { if (p) present.work.set(cur.id, p); else present.work.delete(cur.id); } work.set(cur.id, { ...t, strokes: stamped(prev, tied(t.strokes)), redo: [] }); changed(); step1(); }      // one step in undo, whatever changed
function added() { const w = get(cur.id); w.strokes = stamped({ ...w, strokes: w.strokes.slice(0, -1) }, w.strokes); w.redo = []; }      // the last stroke has just been drawn
function tidy() {                                           // before pieces are handled: old moves and erasures are worked in, and every blob becomes a piece
  const w = get(cur.id); if (clean(w.strokes, w.mask)) return w; const t = { ...w, strokes: flat(w.strokes, w.mask, w.simp || 0), mask: null, redo: [] }; t.strokes = stamped(w, t.strokes, { quiet: 1 }); work.set(cur.id, t); return t;
}
// Chosen points are kept as "piece:point" so several can be handled at once.
const sel = new Set(), at = (e, i) => `${e}:${i}`, chosen = () => { const m = new Map(); for (const k of sel) { const [e, i] = k.split(':').map(Number); if (!m.has(e)) m.set(e, []); m.get(e).push(i); } return m; };
const cssPt = () => scale / dense();                       // screen pixels per sheet point
const level = () => work.get(cur.id)?.simp || 0, count1 = (N, closed) => Math.max(0, N.length - (closed ? 1 : 0)), ptsOf = e => e.up[0]?.comp ? [] : nodesOf(e.s, level());      // the points of a component are edited in the glyph it comes from
const len = v => Math.hypot(v[0], v[1]), points = n => en ? many(n, 'point') : n === 1 ? 'نقطة واحدة' : n === 2 ? 'نقطتان' : n % 100 > 2 && n % 100 < 11 ? `${n} نقاط` : `${n} نقطة`;
const showHandles = (q, i, N, closed) => [q[4] != null || (!q[3] && (closed || i)), q[6] != null || (!q[3] && (closed || i < N.length - 1))];
let ctrl = false; const white = () => ctrl && (tool === 'path' || tool === 'move' || tool === 'width');      // Ctrl lends the pen and the black arrow the white arrow
const onNodes = () => tool === 'edit' || white() || tool === 'knife' || (tool === 'erase' && pen.rubs === 'node');      // the points are on show
// Every piece in a colour of its own, see-through and edged, so overlaps and the way a letter is put together show. On the board only.
const TINTS = [[88, 46], [186, 48], [28, 78], [268, 52], [342, 62], [48, 80], [150, 45], [12, 60]], edges = new WeakMap(), gT = el('canvas').getContext('2d');
const moved = new WeakMap();                               // the points of a carried piece -> the points it was carried from, and how far
function edgeOf(s, level) {                                 // the outline of a piece, kept until its points, width or nib change
  const key = s.loops ? s.loops[0].p : s.p, sigOf = a => [level, s.w, a, s.rn, s.br, s.sd, s.vw, s.wp, s.lc, s.le, s.turn?.length, s.lean?.length, s.loops?.length].join(), sig = sigOf(s.a), o = edges.get(key); if (o?.sig === sig && (!s.loops || s.loops.every((l, i) => l.p === o.ps[i]))) return o.path;
  const was = moved.get(key), b = was && edges.get(was.p), ls = s.loops || [s]; if (b && b.sig === (was.deg != null ? sigOf(was.a) : sig) && ls.every((l, i) => { const m = moved.get(l.p); return m && m.x === was.x && m.y === was.y && m.deg === was.deg && m.p === (b.ps ? b.ps[i] : was.p); })) {
    const path = new Path2D(); path.addPath(b.path, was.deg != null ? new DOMMatrix().translateSelf(was.x, was.y).rotateSelf(was.deg).translateSelf(-was.x, -was.y) : { a: 1, b: 0, c: 0, d: 1, e: was.x, f: was.y }); edges.set(key, { sig, path, ps: s.loops?.map(l => l.p) }); return path; }      // only carried or turned
  const path = new Path2D(); for (const q of s.loops ? [s] : toShapes([s], null, level)) for (const l of q.loops) { const p = simpler(l, level).p; path.moveTo(p[0], p[1]); for (let i = 3; i < p.length; i += 3) path.lineTo(p[i], p[i + 1]); path.closePath(); }
  edges.set(key, { sig, path, ps: s.loops?.map(l => l.p) }); return path;
}
function paintTinted(g, w) {                                // g already in points
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, g.canvas.width, g.canvas.height); g.restore(); if (!w) return;
  const L = layers.get(cur.id); if (L) for (const [j, l] of L.list.entries()) if (j !== L.i && !l.h && l.w) { g.fillStyle = g.strokeStyle = K.ink; paintItems(g, l.w.strokes, l.w.mask, l.w.simp || 0); }      // the other layers are plain ink under the tinted one
  const lv = w.simp || 0, now = live?.s, night = K === NIGHT, u = 1 / cssPt(); let n = 0;
  (function walk(items, mask, x, y, comp) {                 // a component is grey, as in font editors
    for (const s of flat(items.filter(s => s !== now && !s.no), mask, lv)) {
      if (s.m === 'copy') { walk(s.items, s.mask, x + s.x, y + s.y, comp || s.comp); continue; }
      const [h, c] = comp ? [215, 14] : TINTS[n++ % TINTS.length], p = edgeOf(s, lv); g.save(); g.translate(x, y); g.fillStyle = `hsl(${h} ${c}% ${night ? 62 : 58}% / .58)`; g.fill(p, 'evenodd'); g.strokeStyle = `hsl(${h} ${c}% ${night ? 80 : 24}%)`; g.lineWidth = 1.2 * u; g.lineJoin = 'round'; g.stroke(p); g.restore();
    }
  })(w.strokes, w.mask, 0, 0); tintN = n;
  if (!now || live.wet && !live.snap) return; if (now.m === 'erase') { paintItems(g, [now], null, 0); return; }
  const c = gT.canvas; if (c.width !== g.canvas.width || c.height !== g.canvas.height) { c.width = g.canvas.width; c.height = g.canvas.height; }      // the line being drawn: one even colour, its edge comes when the hand lifts
  paintInk(gT, scale, { strokes: [now], simp: lv }, view); gT.setTransform(1, 0, 0, 1, 0, 0); gT.globalCompositeOperation = 'source-in'; const [h, k] = TINTS[n % TINTS.length]; gT.fillStyle = `hsl(${h} ${k}% ${night ? 62 : 58}%)`; gT.fillRect(0, 0, c.width, c.height); gT.globalCompositeOperation = 'source-over';
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = .7; g.drawImage(c, 0, 0); g.restore();
}
function joinOutline(g, c, o, a) {                           // only what the font adds as the join: a wash, and its edge drawn all round; the letter is left alone
  if (!o.added?.length) return; const u = 1 / cssPt(), q = inkPath(c, { contours: o.added, x0: o.x0 });
  g.save(); g.globalAlpha = a; g.fillStyle = K.join; g.fill(q); g.globalAlpha = 1; g.strokeStyle = K.join; g.lineWidth = 1.6 * u; g.lineJoin = 'round'; g.stroke(q); g.restore();
}
function tintFinal(g, c) {                                  // what the font leaves out fades, and the join it adds shows in blue
  const o = glyph(c); if (!o) return; const p = inkPath(c, o), out = new Path2D(); out.rect(-2999, -2999, 8999, 8999); out.addPath(p);
  g.save(); g.clip(out, 'evenodd'); g.globalCompositeOperation = 'destination-in'; g.fillStyle = '#00000030'; g.fillRect(-2999, -2999, 8999, 8999); g.restore();
  joinOutline(g, c, o, .35);
}
// ---------- wet ink ----------
// While a line is being drawn the board is left alone. The line grows on a layer of its own, and each frame adds only what the hand did since the last
// one, so a long line costs no more than a short one. When the hand lifts it is laid on the board at once, and the slow work waits for a pause.
const wet = el('div', { id: 'wet' }), gW = el('canvas').getContext('2d'), gL = el('canvas').getContext('2d'); wet.append(gW.canvas, gL.canvas); $('ink').after(wet);      // gL: the last bit up to the pen, drawn anew each frame
let tintN = 0, wetFrame = 0, settling = null, settleTimer = 0, lifted = -1e9;
const handBusy = () => !!live || performance.now() - lifted < 900;      // between two strokes of one letter, nothing heavy may start
const viewKey = () => [scale, view.x, view.y, gI.canvas.width, gI.canvas.height].join();
function wetInk() { const [h, c] = TINTS[tintN % TINTS.length]; return pen.tint ? [`hsl(${h} ${c}% ${K === NIGHT ? 62 : 58}%)`, .7] : [K.ink, 1]; }
function wipeWet() {
  cancelAnimationFrame(wetFrame); wetFrame = 0; if (!wet.on) return; wet.on = false; for (const g of [gW, gL]) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, g.canvas.width, g.canvas.height); }
}
function startWet() {
  wipeWet(); const { width: w, height: h } = gI.canvas, rub = live.s.m === 'erase'; for (const g of [gW, gL]) if (g.canvas.width !== w || g.canvas.height !== h) { g.canvas.width = w; g.canvas.height = h; }
  wet.on = true; live.wet = { i: 0, key: viewKey(), box: null, q: null, n: 0 }; const [col, a] = wetInk(); wet.style.opacity = rub ? 1 : a;
  for (const g of [gW, gL]) { g.setTransform(scale, 0, 0, scale, view.x, view.y); g.fillStyle = g.strokeStyle = col; g.lineCap = g.lineJoin = 'round'; }
  if (rub) { const w0 = work.get(cur.id); if (pen.tint) { gI.setTransform(scale, 0, 0, scale, view.x, view.y); paintTinted(gI, tried(cur, w0)); } else paintInk(gI, scale, w0, view, cur.id); gW.setTransform(scale, 0, 0, scale, view.x, view.y); paintBare(gW, w0); paintEdges(gW); }      // the side lines move to the upper layer, out of the eraser's way
  layWet();
}
const wetSoon = () => { if (!wetFrame) wetFrame = requestAnimationFrame(() => { wetFrame = 0; if (live?.wet && !live.snap) layWet(); }); };
/** The flat face of a nib between two places, always wound the same way so that overlaps stay filled. q: [x, y, half width along x, along y] */
function face4(g, a, b) {
  const p = [a[0] + a[2], a[1] + a[3], b[0] + b[2], b[1] + b[3], b[0] - b[2], b[1] - b[3], a[0] - a[2], a[1] - a[3]]; let z = 0; for (let i = 0, j = 6; i < 8; j = i, i += 2) z += p[j] * p[i + 1] - p[i] * p[j + 1];
  if (z >= 0) { g.moveTo(p[0], p[1]); for (let i = 2; i < 8; i += 2) g.lineTo(p[i], p[i + 1]); } else { g.moveTo(p[6], p[7]); for (let i = 4; i >= 0; i -= 2) g.lineTo(p[i], p[i + 1]); } g.closePath();
}
function layWet() {
  const s = live.s, W = live.wet, p = s.p, n = p.length / 3, rub = s.m === 'erase'; if (W.key !== viewKey()) { redraw(); return; }
  if (live.from != null || n < W.i) { gW.save(); gW.setTransform(1, 0, 0, 1, 0, 0); if (!rub) gW.clearRect(0, 0, gW.canvas.width, gW.canvas.height); gW.restore(); W.i = 0; W.q = null; }      // a straight line being pulled starts over
  if (s.br || s.vw) {                                       // a brush is laid out along the whole line, so the line is painted anew
    const l = live.from == null && live.raw && Math.hypot(live.raw[0] - p.at(-3), live.raw[1] - p.at(-2)) > .3 ? { ...s, p: [...p, ...live.raw] } : s, b = boxOf(l); if (W.box) gW.clearRect(...W.box); W.box = [b[0] - 3, b[1] - 3, b[2] - b[0] + 6, b[3] - b[1] + 6]; stroke(gW, l, wetInk()[0]); return;
  }
  const g = rub ? gI : gW, X = i => p[i * 3], Y = i => p[i * 3 + 1], F = i => (tip && i === n - 1 ? tip[2] : p[i * 3 + 2]) * s.w; let tip = null; if (rub) { g.setTransform(scale, 0, 0, scale, view.x, view.y); g.globalCompositeOperation = 'destination-out'; g.lineCap = g.lineJoin = 'round'; }
  const along = s.m === 'reed' ? nibAngles(s) : s.lean?.length ? alongLean(s) : null;      // each point as it will be painted for good, not as the pen is held now
  const half = i => s.m === 'reed' ? nibOf(s, F(i))[0] : along(i)[2] * s.w / 2, line = i => s.m === 'reed' ? nibOf(s, s.w)[1] : F(i);
  const piece = (g, i, x0, y0, x1, y1, keep) => {           // from one middle to the next, bending at point i
    const dir = along?.(i); if (!dir) { g.lineWidth = F(i); g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(X(i), Y(i), x1, y1); g.stroke(); return; }
    let q = W.q || [x0, y0, dir[0] * half(i), dir[1] * half(i)]; const h = i < n - 1 ? (half(i) + half(i + 1)) / 2 : half(i), [, , u, v] = q; g.beginPath(); g.lineWidth = line(i);      // from the width and angle it had to the new ones, never in a step
    for (let k = 1; k <= 4; k++) { const t = k / 4, m = 1 - t, b = [m * m * x0 + 2 * m * t * X(i) + t * t * x1, m * m * y0 + 2 * m * t * Y(i) + t * t * y1, m * u + t * dir[0] * h, m * v + t * dir[1] * h]; face4(g, q, b); q = b; } g.fill(); g.stroke(); if (keep) W.q = q;
  };
  const M = i => i ? [(X(i - 1) + X(i)) / 2, (Y(i - 1) + Y(i)) / 2] : [X(0), Y(0)];
  for (; W.i < n - 1; W.i++) piece(g, W.i, ...M(W.i), ...M(W.i + 1), true);
  if (rub) { piece(g, n - 1, ...M(n - 1), X(n - 1) + (n < 2 ? .01 : 0), Y(n - 1)); g.globalCompositeOperation = 'source-over'; return; }
  const at = live.from == null && live.raw || [X(n - 1), Y(n - 1)], a = M(n - 1), r = s.w * 2 * (1 + (along?.(n - 1)[2] || 0)) + 3, b = W.box;      // the steadied ink trails the hand a little: the gap is closed on the upper layer, so the ink always touches the pen
  if (b) gL.clearRect(...b); W.box = [Math.min(a[0], at[0], X(n - 1)) - r, Math.min(a[1], at[1], Y(n - 1)) - r, Math.abs(Math.max(a[0], at[0], X(n - 1)) - Math.min(a[0], at[0], X(n - 1))) + 2 * r, Math.abs(Math.max(a[1], at[1], Y(n - 1)) - Math.min(a[1], at[1], Y(n - 1))) + 2 * r];
  tip = live.from == null && live.raw; piece(gL, n - 1, ...a, at[0] + (n < 2 ? .01 : 0), at[1]);      // only the loose end takes the pressure of this moment
}
function bakeWet() {                                        // the finished line joins the board as it looks, without painting anything again
  if (wetFrame) { cancelAnimationFrame(wetFrame); wetFrame = 0; } if (!wet.on) return; gI.setTransform(1, 0, 0, 1, 0, 0); const c = gT.canvas; if (c.width !== gW.canvas.width || c.height !== gW.canvas.height) { c.width = gW.canvas.width; c.height = gW.canvas.height; }
  gT.setTransform(1, 0, 0, 1, 0, 0); gT.clearRect(0, 0, c.width, c.height); gT.drawImage(gW.canvas, 0, 0); gT.drawImage(gL.canvas, 0, 0); gI.globalAlpha = wetInk()[1]; gI.drawImage(c, 0, 0); gI.globalAlpha = 1; wipeWet(); tintN++;
}
function settleSoon(s, wait) { settling = { id: cur.id, s }; clearTimeout(settleTimer); settleTimer = setTimeout(function go() { if (live) { settleTimer = setTimeout(go, wait); return; } settle(); }, wait); }
function settle() {                                         // what was put off while the hand was writing
  clearTimeout(settleTimer); const o = settling; settling = null; if (!o) return; traced.delete(o.id); if (has(o.id)) stale.add(o.id); const t = document.querySelector(`.tile[data-id="${CSS.escape(o.id)}"]`); if (t && byId.has(o.id)) thumb(t); if (o.id !== cur.id) return;
  if (guided !== has(cur.id)) { guided = has(cur.id); paintGuide(gG, scale, cur, false, view); } redraw(); buttons(); count(); if (o.s.m !== 'erase' && get(cur.id).strokes.includes(o.s)) checkWidth(o.s);
}
function inked(s, wait) {                                   // changed(), for a line just drawn
  bakeWet(); lifted = performance.now(); const id = cur.id; syncSoon(id); feedSoon(id); store.put(id); measureSoon(); versions.set(id, (versions.get(id) || 0) + 1); freshSoon(); $('undo').disabled = $('clear').disabled = false; $('redo').disabled = true; settleSoon(s, wait);
}
// Space held, or three fingers: the letter alone, filled as it will be in the font, with no points and no guides, as in FontLab
let peek = null, peekWait = 0;
function peeking(on) {
  if (!on) { peek?.remove(); peek = null; return; }
  if (peek || live) return; settle(); peek = el('canvas', { id: 'peek' }); $('paper').append(peek); paintPeek();
}
function paintPeek() {
  const g = peek.getContext('2d'), { width: w, height: h } = $('ink'); if (peek.width !== w || peek.height !== h) { peek.width = w; peek.height = h; } else { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); }      // not made anew at every step of a pan
  const o = has(cur.id) && glyph(cur.blank ? { ...cur, blank: false } : cur); if (!o) return;      // a blank glyph is a space in the font, but what was drawn in it can still be seen
  g.setTransform(scale, 0, 0, scale, view.x, view.y); g.fillStyle = K.ink; g.fill(inkPath(cur, o));
}
function paintBare(g, w) {                                  // paths without a stroke: a thin line, on the board only
  const u = 1 / cssPt(); g.save(); g.globalCompositeOperation = 'source-over'; g.lineCap = g.lineJoin = 'round'; for (const { s, x, y } of w ? entries(w) : []) if (s.no) { g.beginPath(); for (let i = 0; i < s.p.length; i += 3) g.lineTo(s.p[i] + x, s.p[i + 1] + y); g.strokeStyle = '#fff'; g.lineWidth = 3 * u; g.stroke(); g.strokeStyle = '#1f7bff'; g.lineWidth = 1.5 * u; g.stroke(); } g.restore();
}
function redraw() {
  if (peek) paintPeek();
  if (live?.wet && !live.snap) { const l = live; live = null; const w = work.get(cur.id); if (w) { w.strokes.pop(); redraw(); w.strokes.push(l.s); } live = l; startWet(); return; }      // the view changed under the pen
  wipeWet(); actsSoon();
  const w = work.get(cur.id); if (pen.tint) { gI.setTransform(scale, 0, 0, scale, view.x, view.y); paintTinted(gI, tried(cur, w)); } else paintInk(gI, scale, w, view, cur.id); gI.setTransform(scale, 0, 0, scale, view.x, view.y); paintBare(gI, w); if ((!onNodes() || paneNow === 'join') && (!live || live.jh || live.path || live.edge) && has(cur.id) && joins(cur)) { if (glyphFresh(cur)) { (pen.tint ? tintFinal : paintFinal)(gI, cur); paintGrips(gI); } else traceLater(cur.id); } paintEdges(gI); if (live?.low) paintBase(gI); if (tool === 'move' && w && !white()) paintPicked(gI, w); if (tool === 'path') { paintDraft(gI); if (!onNodes()) paintMarks(gI); } if (tool === 'width' && w && !white() && paneNow !== 'join') paintWidth(gI); if (!onNodes() || !w || paneNow === 'join') return;
  const g = gI, u = 1 / cssPt(), few = sel.size <= 8; g.setTransform(scale, 0, 0, scale, view.x, view.y);
  const all = entries(w).map(e => [e, ptsOf(e)]), lit = chosen(), hot = live?.edit;
  if (live?.t && hot?.e != null && live.prev) { const e = entries(live.prev)[hot.e]; if (e) ghost(g, e.s.p, e.x, e.y); }
  for (const [e, N] of all) {
    if (!N.length) continue;
    const p = held(e.s, level()) ? e.s.p : curve(N, e.s.closed); g.save(); g.translate(e.x, e.y); g.beginPath(); for (let i = 0; i < p.length; i += 3) g.lineTo(p[i], p[i + 1]);
    g.strokeStyle = '#fff'; g.lineWidth = 3 * u; g.stroke(); g.strokeStyle = '#1f7bff'; g.lineWidth = 1.5 * u; g.stroke(); g.restore();
  }
  all.forEach(([e, N], k) => {
    g.save(); g.translate(e.x, e.y); g.lineWidth = 1.5 * u;
    if ((lit.has(k) || hot?.e === k) && few12(N)) for (let i = 0; i < count1(N, e.s.closed); i++) for (const d of [4, 6]) if (N[i][d] != null && !(few && sel.has(at(k, i)))) { faintHandle(g, N[i], N[i][d], N[i][d + 1]); if (hot?.kind === 'handle' && hot.e === k && hot.i === i) sayHandle(g, N[i], N[i][d], N[i][d + 1]); }
    for (let i = 0; i < count1(N, e.s.closed); i++) {
      const q = N[i], on = sel.has(at(k, i)), r = (on ? 6 : 4.5) * u;
      if (on && few && N.length > 1) { const h = handles(N, i, e.s.closed), vis = showHandles(q, i, N, e.s.closed); [0, 1].forEach(d => { if (!vis[d]) return; const x = q[0] + h[d * 2], y = q[1] + h[d * 2 + 1]; g.strokeStyle = '#f04438'; g.beginPath(); g.moveTo(q[0], q[1]); g.lineTo(x, y); g.stroke(); g.beginPath(); g.arc(x, y, 5 * u, 0, 7); g.fillStyle = '#f04438'; g.fill(); g.strokeStyle = '#fff'; g.stroke(); if (sel.size <= 2) sayHandle(g, q, h[d * 2], h[d * 2 + 1]); }); }
      g.beginPath(); if (q[3]) g.rect(q[0] - r, q[1] - r, 2 * r, 2 * r); else g.arc(q[0], q[1], r, 0, 7); g.fillStyle = on ? '#1f7bff' : '#fff'; g.fill(); g.strokeStyle = on ? '#fff' : '#1f7bff'; g.stroke();
    }
    g.restore();
  });
  if (few && (tool === 'edit' || white())) for (const q of cornerGrips(w)) { if (live?.edit?.kind === 'round') break; g.beginPath(); g.arc(q.at[0], q.at[1], 4 * u, 0, 7); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#1f7bff'; g.lineWidth = 1.5 * u; g.stroke(); g.beginPath(); g.arc(q.at[0], q.at[1], 1.6 * u, 0, 7); g.fillStyle = '#1f7bff'; g.fill(); }
  if (live?.edit?.kind === 'round' && live.radius != null) { const a = live.at || live.from0; g.font = `600 ${12 * u}px system-ui`; const t = 'R: ' + Math.round(live.radius * 10) / 10, m = g.measureText(t).width; g.fillStyle = '#1f2433e6'; g.fillRect(a[0] + 10 * u, a[1] + 8 * u, m + 10 * u, 18 * u); g.fillStyle = '#fff'; g.fillText(t, a[0] + 15 * u, a[1] + 21 * u); }      // the radius, as Illustrator shows it
  paintBox(g, u); paintMarks(g); paintKnife(g, u);
}
function paintBox(g, u) { if (!live?.box) return; const [x0, y0, x1, y1] = live.box; g.fillStyle = '#1f7bff22'; g.strokeStyle = '#1f7bff'; g.lineWidth = u; g.setLineDash([4 * u, 3 * u]); g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.fill(); g.stroke(); g.setLineDash([]); }
function under(a, finger) {                                 // what the pointer is on: a handle, a point or the line between two points
  const w = work.get(cur.id), z = 1 / cssPt(), all = entries(w); let best = null, d;
  if (sel.size <= 8) { d = (finger ? 20 : 11) * z; for (const [k, l] of chosen()) { const e = all[k], N = e && nodesOf(e.s, level()); if (N?.length > 1) for (let i = 0; i < count1(N, e.s.closed); i++) { const on = l.includes(i); if (!on && (finger || !few12(N))) continue; const h = handles(N, i, e.s.closed), vis = on ? showHandles(N[i], i, N, e.s.closed) : [N[i][4] != null, N[i][6] != null]; [0, 1].forEach(s => { const t = (on ? 0 : 3 * z) + Math.hypot(N[i][0] + h[s * 2] + e.x - a[0], N[i][1] + h[s * 2 + 1] + e.y - a[1]); if (vis[s] && t < d) { d = t; best = { kind: 'handle', e: k, i, side: s, d: t }; } }); } } }
  const grip = best; best = null; d = (finger ? 22 : 11) * z; all.forEach((e, k) => { const N = ptsOf(e); for (let i = 0; i < count1(N, e.s.closed); i++) { const t = Math.hypot(N[i][0] + e.x - a[0], N[i][1] + e.y - a[1]); if (t < d) { d = t; best = { kind: 'node', e: k, i }; } } }); if (grip && (!best || grip.d < d * .8)) return grip; if (best) return best;       // the nearer of the two
  d = (finger ? 18 : 9) * z; all.forEach((e, k) => { const N = ptsOf(e); for (let i = 0; i < N.length - 1; i++) { const P = segment(N, i, e.s.closed); for (let t = 1; t < 24; t++) { const q = bezier(P, t / 24), f = Math.hypot(q[0] + e.x - a[0], q[1] + e.y - a[1]); if (f < d) { d = f; best = { kind: 'line', e: k, i, t: t / 24 }; } } } }); return best;
}
const full = q => [...q, ...Array(Math.max(0, 8 - q.length)).fill(null)];
/** A corner that can be rounded, as in Illustrator's live corners: its two arms as directions, the angle between, and how far it may be cut back. */
function cornerOf(s, N, i) {
  const ring = s.closed || ringed(s), n = N.length, q = N[i]; if (!q[3] || n < 3 || i === n - 1 && ring) return null;
  const A = i ? N[i - 1] : ring ? N[n - 2] : null, C = i < n - 1 ? N[i + 1] : null; if (!A || !C) return null;
  const dir = (h, o) => { const v = h[0] != null && (h[0] || h[1]) ? h : [o[0] - q[0], o[1] - q[1]], l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; }, u = dir([q[4], q[5]], A), v = dir([q[6], q[7]], C);
  const th = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))); if (th < .08 || th > Math.PI - .08) return null;
  const b = [u[0] + v[0], u[1] + v[1]], bl = Math.hypot(b[0], b[1]) || 1;
  return { P: [q[0], q[1]], u, v, th, bis: [b[0] / bl, b[1] / bl], max: .5 * Math.min(Math.hypot(A[0] - q[0], A[1] - q[1]), Math.hypot(C[0] - q[0], C[1] - q[1])) };
}
const CORNER = 14;                                          // how far the round grip sits inside its corner, in screen pixels
const cornerGrip = (c, e) => [c.P[0] + c.bis[0] * CORNER / cssPt() + e.x, c.P[1] + c.bis[1] * CORNER / cssPt() + e.y];
function cornerGrips(w) {                                   // the round grips of every corner on a line that has a point chosen
  const out = [], on = new Set([...chosen().keys()]); entries(w).forEach((e, k) => { if (!on.has(k)) return; const N = nodesOf(e.s, level()); for (let i = 0; i < count1(N, e.s.closed); i++) { const c = cornerOf(e.s, N, i); if (c) out.push({ k, i, c, at: cornerGrip(c, e), e }); } }); return out.length <= 40 ? out : [];
}
function rounded(o, B, i, c, r) {                           // the corner at i becomes an arc of radius r: two points with handles in place of one
  const N = B.map(q => [...q]); let t = r / Math.tan(c.th / 2); if (t > c.max) t = c.max; r = t * Math.tan(c.th / 2); if (t < .05) return { N, r: 0 };
  const q = B[i], k = 4 / 3 * Math.tan((Math.PI - c.th) / 4) * r, P1 = [c.P[0] + c.u[0] * t, c.P[1] + c.u[1] * t], P2 = [c.P[0] + c.v[0] * t, c.P[1] + c.v[1] * t];
  N.splice(i, 1, [P1[0], P1[1], q[2], 1, null, null, -c.u[0] * k, -c.u[1] * k], [P2[0], P2[1], q[2], 1, -c.v[0] * k, -c.v[1] * k, null, null]);
  if (i === 0 && (o.closed || ringed(o))) N[N.length - 1] = [...N[0]]; return { N, r };
}
function bake(o, N) {
  if (o.closed) N[N.length - 1] = [...N[0]];
  else if (ringed(o) && N.length === o.nodes?.length) { const z = N.length - 1, a = o.nodes[0]; if (N[0].some((v, k) => v !== a[k])) N[z] = [...N[0]]; else N[0] = [...N[z]]; }      // whichever of the two was moved, the other goes with it
  o.nodes = N; o.nl = level(); o.p = curve(N, o.closed, o.vw); }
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
  editNodes([k], m => { const { o, N } = m.get(k); splitLine(N, i, t, o.closed); });
  sel.clear(); sel.add(at(k, i + 1));
}
function bendLine(k, i, t) {                                // Alt on a straight line gives it two handles, as in FontLab; on one that bends already, a new point
  const { s } = entries(work.get(cur.id))[k], N = nodesOf(s, level()); if (!N[i][3] || N[i][6] != null || !N[i + 1][3] || N[i + 1][4] != null) return addNode(k, i, t); const ring = s.closed || ringed(s);
  editNodes([k], m => { const { N } = m.get(k), q = N[i], r = N[i + 1], x = (r[0] - q[0]) / 3, y = (r[1] - q[1]) / 3; q[6] = x; q[7] = y; r[4] = -x; r[5] = -y; if (ring && i + 2 === N.length) { N[0][4] = -x; N[0][5] = -y; } });
  sel.clear(); sel.add(at(k, i)); sel.add(at(k, ring && i + 2 === N.length ? 0 : i + 1));
}
function selectAll() { sel.clear(); entries(work.get(cur.id)).forEach((e, k) => { for (let i = 0, n = count1(ptsOf(e), e.s.closed); i < n; i++) sel.add(at(k, i)); }); }
function reducePoints() {                                   // the button: fewer points in the chosen strokes, or in the whole letter. Press again for fewer still
  const w = work.get(cur.id), all = entries(w); if (!all.length) return; const picked = [...chosen().keys()], size = k => ptsOf(all[k]).length, ids = (picked.length ? picked : all.map((_, k) => k)).filter(k => size(k) > (all[k].s.closed ? 4 : 2));
  const was = ids.reduce((n, k) => n + size(k), 0); let now = 0; const best = new Map(); for (const k of ids) { const s = all[k].s, n = size(k), p = held(s, level()) ? s.p : simplify(s.p, level(), s.closed).p, N = fewer(p, n, s.closed); if (N && N.length >= (s.closed ? 4 : 2)) { best.set(k, N); now += N.length; } else now += n; }
  if (best.size) { sel.clear(); editNodes([...best.keys()], m => { for (const [k, N] of best) m.get(k).N = N; }); }
  $('fewtext').textContent = best.size ? tr(`من ${points(was)} إلى ${now}. اضغط مرة أخرى لتقليل أكثر.`, `From ${points(was)} to ${now}. Press again for fewer.`) : tr('هذا أقل عدد يحافظ على شكل الحرف.', 'This is the fewest that keep the letter’s shape.'); $('fewtext').hidden = false; nodeBar(); redraw();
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
// ---------- guides and measures, as in FontLab ----------
// A point being laid or dragged lines up with the points around it; arrows say with which and how far, and handles and corners say their length and angle.
let guide = null;                                           // {at, hits: [{k: 0 across or 1 up, p}]}
const few12 = N => N.length > 1 && N.length <= 12;
function pointsOn(w, skip) {                                // the points worth lining up with: a line full of points would catch everything
  const l = []; entries(w).forEach((e, k) => { const N = ptsOf(e); if (N.length <= 24) N.forEach((q, i) => { if (!skip?.(k, i, N, e)) l.push([q[0] + e.x, q[1] + e.y]); }); }); return l;
}
function lineUp(a, pts) {
  guide = null; if (!pen.guides) return a; const R = 6 / cssPt(), at = [...a], hits = [], far = pts.filter(p => Math.hypot(p[0] - a[0], p[1] - a[1]) > 2 * R);
  for (const k of [0, 1]) { let b = null, best = 1e9; for (const p of far) { const d = Math.abs(p[k] - a[k]), s = Math.round(d * 100) * 1e4 + Math.abs(p[1 - k] - a[1 - k]); if (d < R && s < best) { best = s; b = p; } } if (b) { at[k] = b[k]; hits.push({ k, p: b }); } }
  guide = { at, hits }; return at;
}
function guideLow(low) { if (!guide || Math.abs(low) < .03) return; guide.at[1] += low; guide.hits = guide.hits.filter(h => !h.k); }      // the baseline comes before a neighbour
function tagAt(g, t, x, y, turn = 0, off = 0, col = '#5a6272') {      // a small number on the board, along a line and never upside down
  const u = 1 / cssPt(); if (turn > Math.PI / 2) turn -= Math.PI; else if (turn <= -Math.PI / 2) turn += Math.PI; g.save(); g.translate(x, y); g.rotate(turn); g.font = `600 ${10.5 * u}px Alexandria, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'ltr'; g.lineJoin = 'round';
  g.lineWidth = 3 * u; g.strokeStyle = '#fff'; g.strokeText(t, 0, off * u); g.fillStyle = col; g.fillText(t, 0, off * u); g.restore();
}
function sayHandle(g, q, x, y) {                            // its length on one side, its angle on the other
  if (!pen.guides || Math.hypot(x, y) * cssPt() < 34) return; const t = Math.atan2(y, x), X = q[0] + x / 2, Y = q[1] + y / 2; tagAt(g, nice(Math.hypot(x, y) / unit()), X, Y, t, -9, '#1f4fd8'); tagAt(g, nice(Math.atan2(-y, x) * 180 / Math.PI) + '°', X, Y, t, 10);
}
function faintHandle(g, q, x, y) { const u = 1 / cssPt(), r = 4 * u; g.save(); g.lineWidth = 1.2 * u; g.strokeStyle = '#6f8fc9'; g.beginPath(); g.moveTo(q[0], q[1]); g.lineTo(q[0] + x, q[1] + y); g.stroke(); g.translate(q[0] + x, q[1] + y); g.beginPath(); g.moveTo(0, -r); g.lineTo(r, 0); g.lineTo(0, r); g.lineTo(-r, 0); g.closePath(); g.fillStyle = '#ffe9a8'; g.fill(); g.strokeStyle = '#8a6d1c'; g.stroke(); g.restore(); }
function ghost(g, p, x = 0, y = 0) { g.save(); g.beginPath(); for (let i = 0; i < p.length; i += 3) g.lineTo(p[i] + x, p[i + 1] + y); g.strokeStyle = '#8a92a2'; g.lineWidth = 1 / cssPt(); g.stroke(); g.restore(); }      // where the line was before the drag
function sayCorners(g, N, ring) {
  if (!pen.guides || !few12(N)) return; const u = 1 / cssPt(), M = ring ? [...N, N[0]] : N; for (let i = ring ? 0 : 1; i < N.length - (ring ? 0 : 1); i++) {
    const c = cornerOf({ closed: ring }, M, i); if (!c || c.max * cssPt() < 14) continue; const a = Math.atan2(c.u[1], c.u[0]), b = Math.atan2(c.v[1], c.v[0]), d = Math.sin(b - a) < 0; g.save(); g.beginPath(); g.arc(c.P[0], c.P[1], 13 * u, a, b, d); g.strokeStyle = '#8a92a2'; g.lineWidth = u; g.stroke(); g.restore();
    tagAt(g, Math.round(c.th * 180 / Math.PI) + '°', c.P[0] + c.bis[0] * 28 * u, c.P[1] + c.bis[1] * 28 * u);
  }
}
function paintMarks(g) {
  if (!guide || !pen.guides || !(live?.path || live?.edit || draft?.hover)) return; const u = 1 / cssPt(), [x, y] = guide.at, C = g.canvas; g.save(); g.setTransform(scale, 0, 0, scale, view.x, view.y); g.globalCompositeOperation = 'source-over'; g.lineWidth = u;
  g.strokeStyle = '#8a92a288'; g.beginPath(); g.moveTo(x, -view.y / scale); g.lineTo(x, (C.height - view.y) / scale); g.moveTo(-view.x / scale, y); g.lineTo((C.width - view.x) / scale, y); g.stroke();
  for (const { k, p } of guide.hits) {
    const d = p[1 - k] - guide.at[1 - k], s = Math.sign(d), q = [...p]; q[k] = guide.at[k]; const e = [...q]; e[1 - k] -= s * 9 * u; const side = m => { const r = [...e]; r[k] += m * 3.5 * u; r[1 - k] -= s * 7 * u; return r; };
    g.strokeStyle = g.fillStyle = '#e8590c'; g.setLineDash([2 * u, 3 * u]); g.beginPath(); g.moveTo(x, y); g.lineTo(...e); g.stroke(); g.setLineDash([]); g.beginPath(); g.moveTo(...e); g.lineTo(...side(1)); g.lineTo(...side(-1)); g.closePath(); g.fill(); g.beginPath(); g.arc(q[0], q[1], 7 * u, 0, 7); g.stroke();
    if (Math.abs(d) * cssPt() > 40 && live?.edit?.kind !== 'handle' && (!live?.path || live.path === 'move' || !live.go)) tagAt(g, nice(Math.abs(d) / unit()), (x + q[0]) / 2, (y + q[1]) / 2, k ? 0 : -Math.PI / 2, -9, '#c2410c');
  }
  g.restore();
}

// ---------- the baseline holds what comes near it ----------
// What counts is the ink: the lowest edge of a line rests on the baseline, not the middle of the line. Marks and dots have no baseline of their own.
// Nor do joined forms: their joins are drawn along the blue line, and a letter moved off it would no longer meet its neighbours.
const baseReach = () => pen.base && cur.k !== 'mark' && cur.k !== 'dots' && cur.jr == null && cur.jl == null ? Math.min(3, 8 / cssPt()) : 0;
function nodeShift(y, o) {                                  // how far a point at height y moves, so that the ink of its line rests on the baseline
  const R = baseReach(), d = R && Math.abs(cur.base - y) < R + (o.w || 0) ? cur.base - y - inkBelow(o) : 1e9, on = Math.abs(d) < R; if (live) live.low = on; return on ? d : 0;
}
const gF = el('canvas').getContext('2d', { willReadFrequently: true });
function footOf(items) {                                    // how low the ink reaches: painted in strips from the bottom up, until one has ink
  if (items.length && items.every(s => s.no)) return Math.max(...items.map(lowest));      // no ink: the line itself
  const b = boxAll(items), q = 10, h = 120, W = Math.ceil((b[2] - b[0] + 2) * q), lv = level(); gF.canvas.width = W; gF.canvas.height = h;
  for (let y = b[3] + 1 - h / q; y > b[1] - 1 - h / q; y -= h / q) {
    gF.setTransform(1, 0, 0, 1, 0, 0); gF.clearRect(0, 0, W, h); gF.setTransform(q, 0, 0, q, (1 - b[0]) * q, -y * q); paintItems(gF, items, null, lv); const d = gF.getImageData(0, 0, W, h).data;
    for (let r = h - 1; r >= 0; r--) { let a = 0; for (let i = r * W * 4 + 3, end = i + W * 4; i < end; i += 4) if (d[i] > a) a = d[i]; if (a > 40) return y + (r + a / 255) / q; }      // the last row is only partly covered
  }
  return -1e9;
}
const lowest = s => s.p.reduce((m, v, i) => i % 3 === 1 ? Math.max(m, v) : m, -1e9), inkBelow = o => o.w && !o.closed ? footOf([o]) - lowest(o) : 0;      // measured, as brushes and cut ends differ
function baseShift(s, rest) {                                   // a line just drawn settles on the baseline when its lowest ink ends close to it
  const R = baseReach(); if (!R || !s.p || Math.abs(boxOf(s)[3] - cur.base) > R + s.w) return 0; const d = cur.base - footOf([s]); return Math.abs(d) < R || (rest != null && Math.abs(lowest(s) - rest) < .3) ? d : 0;      // rest: the height at which a point of it was put on the baseline
}
function paintBase(g) { const u = 1 / cssPt(); g.save(); g.strokeStyle = '#e5178f'; g.lineWidth = 1.5 * u; g.beginPath(); g.moveTo(-view.x / scale, cur.base); g.lineTo((g.canvas.width - view.x) / scale, cur.base); g.stroke(); g.restore(); }

// ---------- the pen tool: a path laid point by point ----------
// A click sets a corner, a drag a curve. The path stays a draft until it is closed or finished; the last one can still change its width or fill.
let draft = null, laid = null;                              // draft: { id, N, hover }; laid: { id, N, item }
const blank = v => Array(v).fill(null), pathKind = () => pen.path;
const LOOK = { lc: 'round', lj: 'round', al: 'center' };   // ends, corners and side of a path line; the defaults are left unsaved
const kindOf = k => BRUSHES.includes(k) ? { m: 'pen', br: k } : k === 'none' ? { m: 'pen', no: 1 } : { m: k }, nameOf = s => s.no ? 'none' : BRUSHES.includes(s.br) ? s.br : s.m;      // a brush by its name, and back
const lookOf = o => Object.fromEntries(Object.keys(LOOK).filter(k => o[k] && o[k] !== LOOK[k]).map(k => [k, o[k]]));
function lookBar(box, o) { for (const b of $(box).querySelectorAll('[data-g]')) b.setAttribute('aria-pressed', (o[b.dataset.g] || LOOK[b.dataset.g]) === b.dataset.v); }
const seed = () => 1 + Math.floor(Math.random() * 99), texOf = s => ({ sd: s.sd ?? (s.br ? 1 : seed()), ...(s.fl && { fl: 1 }), ...(s.vw && { vw: 1 }) });      // what makes the grain of one brush line its own
function pathItem(N, ring, kind = pathKind(), tex) {              // nodes -> a stroke of the drawing, or a filled shape
  N = N.map(q => [...q]); if (ring) N.push([...N[0]]); const nl = level();
  if (kind === 'fill') { if (!ring) N.push([...N[0]]); return { m: 'shape', loops: [{ closed: 1, p: curve(N, true), nodes: N, nl, ex: 1 }] }; }
  if (kind === 'none') return { ...kindOf(kind), w: inkSize, p: curve(N), nodes: N, nl, ex: 1 };
  const set = handSet(kind, true), vw = set.vw || tex?.vw; return { ...kindOf(kind), w: inkSize, p: curve(N, false, vw), nodes: N, nl, ex: 1, ...(kind === 'reed' && { a: pen.angle, ...reedRound() }), ...(kind === 'pen' && lookOf(pen)), ...set, ...(BRUSHES.includes(kind) && tex), ...(vw && { vw: 1 }) };
}
function endPath(ring) {
  const d = draft; draft = null; if (!d || d.id !== cur.id) { if (d) { redraw(); buttons(); } return; }
  if (d.N.length < 2) { if (d.prev) work.set(cur.id, d.prev); changed(); return; }      // a line taken up again and then undone to nothing comes back as it was
  const off = d.off || [0, 0], N = d.N.map(q => [q[0] - off[0], q[1] - off[1], ...q.slice(2)]); let item = pathItem(N, ring, undefined, d.tex);
  const low = item.w ? baseShift(shift(item, ...off), d.rest) : 0; if (low) { for (const q of N) q[1] += low; item = pathItem(N, ring, undefined, d.tex); }
  if (d.prev) { const w = work.get(cur.id), all = [...w.strokes]; all.splice(d.at != null ? Math.min(d.at, all.length) : all.length, 0, item); commit(d.prev, { ...w, strokes: all }); }      // in its old place, so erasing done after it still holds
  else { const w = get(cur.id); commit(w, { ...w, strokes: [...w.strokes, item] }); }
  laid = { id: cur.id, N, ring, item, off, tex: d.tex }; redraw(); pathBar(); if (item.w && !item.no) checkWidth(item);
}
/** The loose end of a line drawn before, near a: the pen can carry on from it, or close a gap to it. */
function openEnd(a, near) {
  const w = work.get(cur.id); if (!w) return null; let best = null;
  for (const e of entries(w)) {
    if (e.up.length || e.list !== w.strokes || e.shape || e.s.closed || !e.s.nodes || e.s.nodes.length < 2) continue; const N = e.s.nodes, f = N[0], l = N.at(-1); if (Math.hypot(f[0] - l[0], f[1] - l[1]) < .01) continue;
    for (const [q, first] of [[l, false], [f, true]]) { const d = Math.hypot(q[0] + e.x - a[0], q[1] + e.y - a[1]); if (d < near && (!best || d < best.d)) best = { d, e, first, at: [q[0] + e.x, q[1] + e.y] }; }
  }
  return best;
}
const flipNodes = N => N.reverse().map(q => [q[0], q[1], q[2], q[3], q[6], q[7], q[4], q[5]]);      // the same line, walked from its other end
const nodesAt = (e, first) => { const N = e.e.s.nodes.map(q => { const r = [...q]; while (r.length < 8) r.push(null); r[0] += e.e.x; r[1] += e.e.y; return r; }); return first ? flipNodes(N) : N; };
function resume(end) {                                      // take a finished line up again from one of its ends
  const w = work.get(cur.id), s = end.e.s; draft = { id: cur.id, N: nodesAt(end, end.first), prev: w, at: w.strokes.indexOf(s), off: [end.e.x, end.e.y], tex: texOf(s) }; work.set(cur.id, { ...w, strokes: w.strokes.filter(q => q !== s) });
  takeLook(s); if (end.first && !s.no) { const [a, z] = endsOf(s), h = pen.hand.path; if (s.m === 'reed') h.reed = [cutOr(z), cutOr(a)]; else if (!s.br) { pen.lc = z; pen.le = a === z ? null : cutOr(a); } if (h.wp) h.wp.reverse(); savePen(); nibInfo(); }      // walked from its other end
  pathHot = null; redraw(); buttons();
}
function joinEnd(end) {                                     // the line being drawn runs on into another one, and the two become one
  const w = work.get(cur.id), s = end.e.s, i = w.strokes.indexOf(s); draft.prev ||= w; if (draft.at != null && i < draft.at) draft.at--;
  work.set(cur.id, { ...work.get(cur.id), strokes: work.get(cur.id).strokes.filter(q => q !== s) }); draft.N.push(...nodesAt(end, !end.first)); pathHot = null; endPath(false);
}
let pathHot = null;                                         // the loose end under the pointer
function relay() {                                          // width, nib or fill changed: the last path follows
  const w = work.get(cur.id); if (tool !== 'path' || draft || laid?.id !== cur.id || !w?.strokes.includes(laid.item)) { redraw(); return; }
  const item = pathItem(laid.N, laid.ring, undefined, laid.tex); if (JSON.stringify(item) === JSON.stringify(laid.item)) return; const t = { ...w, strokes: w.strokes.filter(s => s.m !== 'snap').map(s => s === laid.item ? item : s) }; laid.item = item; commit(w, t);
}
function unlay() { draft.N.pop(); draft.hover = null; if (!draft.N.length) { if (draft.prev) work.set(cur.id, draft.prev); draft = null; changed(); return; } redraw(); buttons(); }
const evenAngle = (a, o) => { const d = Math.hypot(a[0] - o[0], a[1] - o[1]), t = Math.round(Math.atan2(a[1] - o[1], a[0] - o[0]) / (Math.PI / 4)) * Math.PI / 4; return [o[0] + d * Math.cos(t), o[1] + d * Math.sin(t)]; };
const nodeNear = (N, a, near) => { let b = -1; N.forEach((q, i) => { const d = Math.hypot(q[0] - a[0], q[1] - a[1]); if (d < near) { near = d; b = i; } }); return b; };
function lineNear(N, a, near) { let b = null; for (let i = 0; i < N.length - 1; i++) { const P = segment(N, i); for (let t = 1; t < 24; t++) { const q = bezier(P, t / 24), d = Math.hypot(q[0] - a[0], q[1] - a[1]); if (d < near) { near = d; b = { i, t: t / 24 }; } } } return b; }
function draftGrab(a, near) {                               // a point or any handle of the line being drawn
  const N = draft.N; let b = null; N.forEach((q, i) => { for (const side of [0, 1]) if (q[4 + side * 2] != null) { const d = Math.hypot(q[0] + q[4 + side * 2] - a[0], q[1] + q[5 + side * 2] - a[1]); if (d < near && (!b || d < b.d)) b = { d, path: 'handle', i, side }; } });
  const i = nodeNear(N, a, b ? Math.min(near, b.d) : near); return i >= 0 ? { path: 'move', i, at: N[i].slice(0, 2) } : b;
}
function turnPoint(N, i) {                                  // corner <-> curve on the line being drawn
  const q = N[i], a = N[i - 1] || q, b = N[i + 1] || q; if (q[4] != null || q[6] != null) { q[3] = 1; q[4] = q[5] = q[6] = q[7] = null; return; }
  const x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1, p = Math.hypot(q[0] - a[0], q[1] - a[1]) / 3 || l / 3, r = Math.hypot(q[0] - b[0], q[1] - b[1]) / 3 || l / 3; q[3] = 0; q[4] = -x / l * p; q[5] = -y / l * p; q[6] = x / l * r; q[7] = y / l * r;
}
function takeLook(s) { pen.path = nameOf(s); if (s.no) { savePen(); nibInfo(); return; } if (s.m === 'pen' && !s.br) { for (const k in LOOK) pen[k] = s[k] || LOOK[k]; pen.le = s.le || null; } pen.hand.path.wp = s.wp ? [...s.wp] : null; if (s.m === 'reed') pen.hand.path.reed = endsOf(s).map(cutOr); if (s.w) setSize(s.w); if (s.m === 'reed' && s.a != null) { pen.angle = s.a; $('angle').value = s.a; pen.round = s.rn ? Math.round(s.rn * 100) : 16; } savePen(); nibInfo(); }      // the tool goes on with the settings of this line
let lentW = null;                                            // the width the pens had before a line's own was taken up; it comes back with the next tool
function layHold(k) {                                       // a line touched while the pen is out: its width, ends and corners can now be set from the pen's own settings
  const w = work.get(cur.id), e = w && entries(w)[k], s = e?.s; if (tool !== 'path' || !s?.nodes || s.closed || e.up.length || e.list !== w.strokes || s.lean || s.turn || !['pen', 'reed'].includes(s.m)) return;
  const N = s.nodes.map(full), ring = N.length > 2 && Math.hypot(N[0][0] - N.at(-1)[0], N[0][1] - N.at(-1)[1]) < .01; if (ring) N.pop(); laid = { id: cur.id, N, ring, item: s, off: [e.x, e.y], tex: texOf(s) }; const was = lentW ? lentW.was : inkSize; takeLook(s); lentW = { was, now: inkSize }; pathBar();
}
function pathDown(e, start, near) {
  let a = pos(e); guide = null; if (draft && draft.id !== cur.id) draft = null; const N = draft?.N || [], hit = N.map((q, i) => [Math.hypot(q[0] - a[0], q[1] - a[1]), i]).filter(q => q[0] < near).sort((p, q) => p[0] - q[0])[0]?.[1];
  if (e.altKey) {                                           // Alt: a point turns corner or curve, a line gets a new point
    if (draft) { const l = hit == null && lineNear(N, a, near); if (hit != null) { turnPoint(N, hit); draft.hover = null; redraw(); buttons(); return; } if (l) { splitLine(N, l.i, l.t); draft.hover = null; redraw(); buttons(); return; } }
    else { const h = some(cur.id) && under(a, e.pointerType !== 'mouse'); if (h?.kind === 'line') { tidy(); addNode(h.e, h.i, h.t); layHold(h.e); sel.clear(); redraw(); return; } if (h) { tidy(); editDown(e, start); return; } }
  }
  const was = draft && { ...draft, N: N.map(q => [...q]) }; laid = null;
  if (hit != null && hit === N.length - 1) { live = { ...start, path: 'out', i: hit, from0: a, was }; return; }      // the last point again: a drag pulls a new handle out of it, a click cuts the one it has, a second click ends the line
  if (hit === 0 && N.length > 1) { live = { ...start, path: 'close', from0: a, was }; draft.hover = null; redraw(); return; }
  if (hit != null) { live = { ...start, path: 'move', i: hit, at: N[hit].slice(0, 2), from0: a, was }; return; }
  const end = openEnd(a, near); if (end) { if (draft) joinEnd(end); else resume(end); return; }
  let low = 0; if (e.shiftKey && N.length) a = evenAngle(a, N.at(-1)); else { if (N.length) a = lineUp(a, around(N)); a[1] += low = nodeShift(a[1], pathItem([...N, [a[0], a[1], 1, 1, ...blank(4)]], false)); guideLow(low); } draft ||= { id: cur.id, N: [], tex: { sd: seed() } }; if (low) draft.rest = a[1]; draft.hover = null; draft.N.push([+a[0].toFixed(2), +a[1].toFixed(2), 1, 1, ...blank(4)]); live = { ...start, path: 'bend', i: draft.N.length - 1, from0: a, was }; redraw(); buttons();
}
const around = N => [...pointsOn(work.get(cur.id)), ...N];
function pathMove(e) {
  let a = pos(e); const l = live, b = l.tip || l.from0; l.tip = a; if (l.hold && l.path === 'bend') { const x = a[0] - b[0], y = a[1] - b[1], q = draft.N[l.i]; q[0] += x; q[1] += y; l.from0 = [l.from0[0] + x, l.from0[1] + y]; redraw(); return; }      // Space held: the point goes along
  if (!l.go && Math.hypot(a[0] - l.from0[0], a[1] - l.from0[1]) * cssPt() < 4) return; l.go = true; const q = draft.N[l.path === 'close' ? 0 : l.i]; guide = null; if (!e.shiftKey && l.path !== 'move') a = lineUp(a, around(draft.N));
  if (l.path === 'handle') { if (e.shiftKey) a = evenAngle(a, q); setHandle(draft.N, l.i, l.side, [a[0] - q[0], a[1] - q[1]], false, e.altKey); redraw(); return; }
  if (l.path === 'move') { q[0] = l.at[0] + a[0] - l.from0[0]; q[1] = l.at[1] + a[1] - l.from0[1]; [q[0], q[1]] = lineUp([q[0], q[1]], around(draft.N.filter(p => p !== q))); const low = nodeShift(q[1], pathItem(draft.N, false)); q[1] += low; guideLow(low); if (low) draft.rest = q[1]; redraw(); return; }
  if (l.path === 'out') { if (e.shiftKey) a = evenAngle(a, q); q[6] = a[0] - q[0]; q[7] = a[1] - q[1]; q[3] = 1; redraw(); return; }      // only the way on turns: the way in stays
  if (e.shiftKey) a = evenAngle(a, q); const x = a[0] - q[0], y = a[1] - q[1];
  if (l.path === 'close') { q[4] = -x; q[5] = -y; if (q[6] != null && !e.altKey) { const o = l.was.N[0], k = Math.hypot(o[6], o[7]) / (Math.hypot(x, y) || 1); q[6] = x * k; q[7] = y * k; q[3] = 0; } else q[3] = 1; }
  else { q[6] = x; q[7] = y; if (e.altKey) q[3] = 1; else { q[3] = 0; q[4] = -x; q[5] = -y; } } redraw();
}
function paintDraft(g) {
  if (pathHot) { const u = 1 / cssPt(); g.save(); g.lineWidth = 2 * u; g.strokeStyle = '#1f7bff'; g.fillStyle = '#fff'; g.beginPath(); g.arc(pathHot.at[0], pathHot.at[1], 7 * u, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.arc(pathHot.at[0], pathHot.at[1], 2.5 * u, 0, 7); g.fillStyle = '#1f7bff'; g.fill(); g.restore(); }      // a loose end the pen can take up
  if (!draft || draft.id !== cur.id) { if (laid?.id === cur.id && work.get(cur.id)?.strokes.includes(laid.item)) { const o = laid.off || [0, 0]; g.save(); g.translate(o[0], o[1]); paintPath(g, laid.N, laid.ring); g.restore(); } return; } const { N, hover } = draft, ring = live?.path === 'close';
  if (N.length > 1) paintItems(g, [pathItem(N, ring, undefined, draft.tex)], null, level()); if (live?.go && live.was && (live.path === 'move' || live.path === 'handle')) ghost(g, curve(live.was.N)); paintPath(g, N, ring, hover); sayCorners(g, N, ring);
}
function paintPath(g, N, ring, hover) {
  const u = 1 / cssPt(), line = (N, dash) => { const p = curve(N); g.beginPath(); for (let i = 0; i < p.length; i += 3) g.lineTo(p[i], p[i + 1]); g.setLineDash(dash ? [5 * u, 4 * u] : []); if (!dash) { g.strokeStyle = '#fff'; g.lineWidth = 3 * u; g.stroke(); } g.strokeStyle = '#1f7bff'; g.lineWidth = 1.5 * u; g.stroke(); g.setLineDash([]); };
  g.save(); g.globalCompositeOperation = 'source-over'; if (N.length > 1) line(ring ? [...N, N[0]] : N);
  if (draft && !ring && hover) { const first = N.length > 1 && Math.hypot(hover[0] - N[0][0], hover[1] - N[0][1]) < 9 * u; line([N.at(-1), first ? N[0] : [hover[0], hover[1], 1, 1, ...blank(4)]], true); }
  g.lineWidth = 1.5 * u; N.forEach((q, i) => {
    const near = draft && (white() || i === N.length - 1 || live?.i === i || (ring && !i)); if (near) for (const k of [4, 6]) if (q[k] != null) { g.strokeStyle = '#f04438'; g.beginPath(); g.moveTo(q[0], q[1]); g.lineTo(q[0] + q[k], q[1] + q[k + 1]); g.stroke(); g.beginPath(); g.arc(q[0] + q[k], q[1] + q[k + 1], 4 * u, 0, 7); g.fillStyle = '#f04438'; g.fill(); if (live?.i === i || !live) sayHandle(g, q, q[k], q[k + 1]); }
    const r = (draft && !i && N.length > 1 ? 6.5 : 4.5) * u; g.beginPath(); if (q[3]) g.rect(q[0] - r, q[1] - r, 2 * r, 2 * r); else g.arc(q[0], q[1], r, 0, 7); g.fillStyle = draft && i === N.length - 1 ? '#1f7bff' : '#fff'; g.fill(); g.strokeStyle = '#1f7bff'; g.stroke();
  }); g.restore();
}
function pathBar() {
  quickBar(); const on = tool === 'path'; $('pathbox').hidden = $('pathhelp').hidden = !on; if (!on) return; for (const b of $('pathkind').children) b.setAttribute('aria-pressed', b.dataset.k === pen.path); $('pathlook').hidden = pen.path !== 'pen'; lookBar('pathlook', pen);
  const n = draft?.N.length || 0; $('pathend').disabled = $('pathring').disabled = n < 2; $('pathpop').disabled = !n; const again = !n && laid?.id === cur.id && work.get(cur.id)?.strokes.includes(laid.item);
  $('pathtext').textContent = again && pen.path === 'none' ? tr('انتهى المسار بلا ستروك. اختر فرشاة من الأعلى لتطبيقها عليه الآن، أو حدّده لاحقًا بأداة «نقاط» أو «تحريك» واختر الفرشاة، أو اسحب سُمكه بأداة «سُمك». المسار المجرد لا يدخل الخط.', 'Path finished, with no stroke. Choose a brush above to put one on it now, or later choose the path with the Points or Move tool and pick a brush, or pull its width out with the Width tool. A bare path stays out of the font.') : again ? tr('انتهى المسار. ما زلت تستطيع تغيير نوعه أو سمكه من هنا، أو ابدأ مسارًا جديدًا.', 'Path finished. You can still change its type or width here, or start a new one.') : !n ? tr('اضغط لوضع نقطة زاوية، أو اضغط واسحب لتصنع منحنى. ولتعديل ما رسمته اضغط Ctrl فيظهر السهم الأبيض.', 'Click to place a corner, or press and drag to make a curve. To adjust what you drew, hold Ctrl for the white arrow.') : n === 1 ? tr('ضع النقطة التالية. السحب يثني الخط.', 'Place the next point. Dragging bends the line.') : tr('اضغط النقطة الأخيرة لتلغي مقبضها وتكمل بزاوية، أو اسحب منها مقبضًا جديدًا. اضغطها مرة أخرى لتنهي الخط، أو اضغط النقطة الأولى لتغلقه، أو طرف خط آخر لتصله به.', 'Click the last point to drop its handle and go on from a corner, or drag a new handle out of it. Click it again to end the line, the first point to close it, or the end of another line to join the two.');
}
on($('pathkind'), 'click', e => { const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return; pen.path = k; savePen(); nibInfo(); pathBar(); relay(); });
function setLook(k, v) {                                     // of the path in hand, or of the lines that are chosen
  if (tool === 'path') { pen[k] = v; if (k === 'lc') pen.le = null; savePen(); pathBar(); relay(); return; }
  strokeEdit(o => { if (o.m !== 'pen' || o.br || o.no) return; if (k === 'lc') delete o.le; if (v === LOOK[k]) delete o[k]; else o[k] = v; }); strokeDone(); strokeBar(); quickBar();
}
for (const id of ['pathlook', 'strokelook', 'quick']) on($(id), 'click', e => { const b = e.target.closest('[data-g]'); if (b) setLook(b.dataset.g, b.dataset.v); });
$('quicklook').append(...[...$('pathlook').querySelectorAll('.seg')].slice(0, 2).map(q => q.cloneNode(true)));
function quickBar() {                                       // ends and corners on the board itself, for when the panel is out of sight
  const s = tool === 'path' ? (pen.path === 'pen' ? pen : null) : strokeUnits().find(u => u.item.m === 'pen' && !u.item.br && !u.item.no)?.item, n = tool === 'path' && draft?.id === cur.id ? draft.N.length : 0;
  const look = s && !phone.matches; $('quicklook').hidden = !look; $('quickring').hidden = $('quickend').hidden = n < 2; $('quick').hidden = paneNow === 'join' || (!look && n < 2);      // a phone keeps the looks in the tool's own panel
  if (s) lookBar('quicklook', s);
}
on($('quickring'), 'click', () => endPath(true)); on($('quickend'), 'click', () => endPath(false));
on($('pathend'), 'click', () => endPath(false)); on($('pathring'), 'click', () => endPath(true)); on($('pathpop'), 'click', unlay);

// ---------- the eraser that takes points and leaves the shape ----------
const rubSay = t => { $('rubtext').textContent = t || RUB[pen.rubs]; };
const RUB = { ink: tr('الدائرة على اللوحة هي حجم الممحاة بالضبط.', 'The circle on the board is the exact size of the eraser.'), piece: tr('المس أي خط أو نقطة لحذفها كاملة.', 'Touch any stroke or dot to delete all of it.'), node: tr('مرّر على النقاط فتُحذف الزائدة منها ويبقى الشكل. واضغط نقطة واحدة لحذفها مهما كانت.', 'Sweep over points to remove the spare ones and keep the shape. Click a single point to remove it whatever it is.') };
function rubNodes(a) {                                      // gathers the points the ring passed over since the last event
  const l = live, b = l.prevAt, R = +$('size').value / 2, x = a[0] - b[0], y = a[1] - b[1], z = x * x + y * y; let more = false; l.prevAt = a;
  l.all.forEach((e, k) => { const N = l.nodes[k]; for (let i = 0; i < count1(N, e.s.closed); i++) { const u = N[i][0] + e.x - b[0], v = N[i][1] + e.y - b[1], t = z ? Math.max(0, Math.min(1, (u * x + v * y) / z)) : 0; if (Math.hypot(u - x * t, v - y * t) > R) continue; if (!l.hits.has(k)) l.hits.set(k, new Set()); if (!l.hits.get(k).has(i)) { l.hits.get(k).add(i); more = true; } } });
  if (more) takeNodes(l.hits, pen.slack);
}
function takeNodes(hits, tol) {
  const l = live; let was = 0, now = 0; const out = new Map(); for (const [k, g] of hits) { const N = l.nodes[k], M = without(N, g, l.all[k].s.closed, tol); if (M.length < N.length) out.set(k, M); }
  if (out.size) { const ids = [...out.keys()], { t, own } = editable(l.prev, ids); ids.forEach((k, n) => bake(own[n], out.get(k).map(full))); l.t = t; work.set(cur.id, t); }
  l.nodes.forEach((N, k) => { const closed = l.all[k].s.closed; was += count1(N, closed); now += count1(out.get(k) || N, closed); });
  rubSay(now < was ? tr(`من ${points(was)} إلى ${now}.`, `From ${points(was)} to ${now}.`) : tol === Infinity ? tr('هذا أقل عدد ممكن. لحذف القطعة كلها اختر «قطعة».', 'This is the fewest possible. To delete the whole piece, choose “Piece”.') : tr('هذه النقاط تحفظ الشكل فبقيت. زد «السماح»، أو اضغط النقطة نفسها لحذفها.', 'These points hold the shape, so they stayed. Raise “Tolerance”, or click the point itself to remove it.')); redraw();
}
function rubDown(e, start) {
  if (!some(cur.id)) return; const a = pos(e), w = tidy(), all = entries(w); live = { ...start, from0: a, prevAt: a, prev: w, rubs: true, all, nodes: all.map(ptsOf), hits: new Map() }; redraw();
}
function rubTap(near) {                                     // pressed without moving: the nearest point goes, needed or not
  const l = live, a = l.from0; let d = Math.max(near, +$('size').value / 2), hit = null; l.all.forEach((e, k) => { const N = l.nodes[k]; for (let i = 0; i < count1(N, e.s.closed); i++) { const t = Math.hypot(N[i][0] + e.x - a[0], N[i][1] + e.y - a[1]); if (t < d) { d = t; hit = [k, i]; } } }); if (hit) takeNodes(new Map([[hit[0], new Set([hit[1]])]]), Infinity);
}
on($('rubs'), 'click', e => { const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return; pen.rubs = k; savePen(); rubBar(); redraw(); });
function rubBar() { for (const b of $('rubs').children) b.setAttribute('aria-pressed', b.dataset.k === pen.rubs); $('slackbox').hidden = pen.rubs !== 'node'; $('slack').value = pen.slack; $('slackv').textContent = pen.slack; rubSay(); }
on($('slack'), 'input', () => { pen.slack = +$('slack').value; $('slackv').textContent = pen.slack; savePen(); });

let tap = null;
function editDown(e, start) {
  guide = null;
  const a0 = pos(e), round = some(cur.id) && cornerGrips(work.get(cur.id)).find(q => Math.hypot(q.at[0] - a0[0], q.at[1] - a0[1]) < (e.pointerType !== 'mouse' ? 16 : 8) / cssPt());
  if (round) { live = { ...start, from0: a0, prev: get(cur.id), edit: { kind: 'round', e: round.k, i: round.i, c: round.c }, keep: new Set(sel) }; return; }      // a corner grip: drag it in to round the corner
  const a = a0, finger = e.pointerType !== 'mouse', hit = some(cur.id) ? under(a, finger) : null, again = tap && e.timeStamp - tap.t < 380 && Math.hypot(a[0] - tap.a[0], a[1] - tap.a[1]) * cssPt() < (finger ? 22 : 8); tap = again ? null : { t: e.timeStamp, a };
  if (again && hit?.kind === 'node') { sel.clear(); sel.add(at(hit.e, hit.i)); toggleCurve(chosen()); return; }
  if (again && hit?.kind === 'line') return addNode(hit.e, hit.i, hit.t);
  if (hit?.kind === 'line' && e.altKey) return bendLine(hit.e, hit.i, hit.t);
  if (hit?.kind === 'node') { const k = at(hit.e, hit.i); if (e.shiftKey || multi) { if (sel.has(k)) sel.delete(k); else sel.add(k); } else if (!sel.has(k)) { sel.clear(); sel.add(k); } }
  else if (!hit && !e.shiftKey && !multi) sel.clear();
  live = { ...start, from0: a, prev: get(cur.id), edit: hit?.kind === 'node' && e.altKey ? { ...hit, kind: 'pull' } : hit || { kind: 'box' }, keep: new Set(sel) };      // Alt on a point: pull handles out of it, as in Illustrator
}
function editMove(e, dx, dy) {
  const h = live.edit, a = pos(e); live.low = false;
  if (h.kind === 'box') {
    const [x0, x1] = [live.from0[0], a[0]].sort((p, q) => p - q), [y0, y1] = [live.from0[1], a[1]].sort((p, q) => p - q); live.box = [x0, y0, x1, y1]; sel.clear(); for (const k of live.keep) sel.add(k);
    entries(live.prev || null).forEach((s, k) => { const N = ptsOf(s); for (let i = 0; i < count1(N, s.s.closed); i++) { const x = N[i][0] + s.x, y = N[i][1] + s.y; if (x >= x0 && x <= x1 && y >= y0 && y <= y1) sel.add(at(k, i)); } }); return;
  }
  if (!live.t) {
    if (h.kind === 'node' && !sel.has(at(h.e, h.i))) sel.add(at(h.e, h.i)); live.pick = chosen(); const ids = h.kind === 'node' ? [...live.pick.keys()] : [h.e], r = editable(live.prev, ids); live.t = r.t; live.ids = ids; live.own = r.own; live.N = r.own.map(o => nodesOf(o, level()).map(full)); work.set(cur.id, r.t);
  }
  guide = null; if (!e.shiftKey && (h.kind === 'handle' || (h.kind === 'node' && sel.size === 1))) {      // a point, or the tip of a handle, lines up with the other points
    const n = live.ids.indexOf(h.e), o = live.own[n], q = live.N[n][h.i], f = entries(live.prev)[h.e], v = h.kind === 'handle' ? handles(live.N[n], h.i, o.closed).slice(h.side * 2) : [0, 0], x = q[0] + v[0] + f.x, y = q[1] + v[1] + f.y, soft = +$('reach').value;
    live.near ||= pointsOn(live.prev, (k, i, N, e) => h.kind === 'node' && k === h.e && (soft || Math.hypot(N[i][0] + e.x - x, N[i][1] + e.y - y) < .01)); const s = lineUp([x + dx, y + dy], live.near); dx = s[0] - x; dy = s[1] - y;
  }
  const put = dy => live.own.forEach((o, n) => {
    const B = live.N[n], N = B.map(q => [...q]);
    if (h.kind === 'handle') { const v = handles(B, h.i, o.closed); setHandle(N, h.i, h.side, [v[h.side * 2] + dx, v[h.side * 2 + 1] + dy], o.closed, e.altKey); }
    else if (h.kind === 'pull') { const p = N[h.i]; p[3] = 0; p[4] = -dx; p[5] = -dy; p[6] = dx; p[7] = dy; }
    else if (h.kind === 'round') { const c = h.c, m = Math.max(0, dx * c.bis[0] + dy * c.bis[1]), r0 = m / (1 / Math.sin(c.th / 2) - 1), R = rounded(o, B, h.i, c, r0); live.radius = R.r; live.at = a; bake(o, R.N); return; }      // the grip rides the middle of the arc
    else if (h.kind === 'line') {                           // pull the line itself: both handles share the bend
      const t = h.t, p = 3 * t * (1 - t) ** 2, q = 3 * t * t * (1 - t), z = p * p + q * q, i = h.i, j = i + 1, u = handles(B, i, o.closed), v = handles(B, j, o.closed); setHandle(N, i, 1, [u[2] + dx * p / z, u[3] + dy * p / z], o.closed); const J = o.closed && j === N.length - 1 ? 0 : j; setHandle(N, J, 0, [v[0] + dx * q / z, v[1] + dy * q / z], o.closed);
    } else {
      const on = new Set(live.pick.get(live.ids[n])), R = +$('reach').value * 3.2, c = [0]; for (let k = 1; k < B.length; k++) c.push(c[k - 1] + Math.hypot(B[k][0] - B[k - 1][0], B[k][1] - B[k - 1][1])); const L = c.at(-1);
      N.forEach((q, k) => { let d = 1e9; for (const i of on) { let g = Math.abs(c[k] - c[i]); if (o.closed) g = Math.min(g, L - g); d = Math.min(d, g); } const f = on.has(k) ? 1 : R && d < R ? (1 + Math.cos(Math.PI * d / R)) / 2 : 0; q[0] += dx * f; q[1] += dy * f; });
    }
    bake(o, N);
  });
  put(dy); if (h.kind !== 'node' || (e.shiftKey && !dy)) return;
  const n = live.ids.indexOf(h.e), y = live.N[n][h.i][1] + entries(live.prev)[h.e].y; for (let k = 0; k < 3; k++) { const low = nodeShift(y + dy, live.own[n]); if (Math.abs(low) < .03) return; guideLow(low); put(dy += low); }      // again, as the ends of a brush change a little with its length
}
function editUp(e) {
  const { prev, t, edit, box } = live; live = null; if (t && edit.kind === 'round') { sel.clear(); sel.add(at(edit.e, edit.i)); sel.add(at(edit.e, edit.i + 1)); } if (t) { commit(prev, t); if (tool === 'path') { layHold(edit.e); if (!ctrl) sel.clear(); redraw(); } return; }
  if (edit.kind === 'pull') { sel.clear(); sel.add(at(edit.e, edit.i)); toggleCurve(chosen()); if (tool === 'path') { layHold(edit.e); sel.clear(); redraw(); } return; }      // Alt and a click, no drag: corner or curve
  if (tool === 'path' && edit.e != null) layHold(edit.e);
  if (!box && edit.kind === 'line' && some(cur.id)) { const all = entries(work.get(cur.id))[edit.e], n = all ? count1(nodesOf(all.s, level()), all.s.closed) : 0; if (!e.shiftKey && !multi) sel.clear(); sel.add(at(edit.e, edit.i)); sel.add(at(edit.e, (edit.i + 1) % n)); }
  nodeBar(); redraw();
}
function nodeBar() {
  actsSoon();   const w = work.get(cur.id), open = tool === 'edit'; $('nodes').hidden = $('nodehelp').hidden = !open; if (!open) return; strokeBar(); quickBar();
  const all = entries(w).map(e => [ptsOf(e), e.s.closed]), n = all.reduce((c, [N, o]) => c + count1(N, o), 0); for (const k of [...sel]) { const [e, i] = k.split(':'); if (!all[e] || +i >= count1(...all[e])) sel.delete(k); }
  $('nodetext').textContent = !n && has(cur.id) ? tr('هذا الحرف مكوّنات فقط. عدّل نقاطها في أصلها، أو فُكّها بأداة التحريك.', 'This glyph is all components. Edit their points in the source, or decompose them with the Move tool.') : !n ? tr('ارسم حرفًا أولًا، ثم عدّل نقاطه هنا.', 'Draw a letter first, then edit its points here.') : sel.size ? tr(`المحدد ${sel.size} من أصل ${n}.`, `${sel.size} of ${n} selected.`) : tr(`${points(n)}. اسحب نقطة لتحريكها، أو اسحب الخط نفسه لثنيه، أو ارسم مربعًا لتحديد عدة نقاط.`, `${points(n)}. Drag a point to move it, drag the line itself to bend it, or draw a box to select several.`);
  $('ndel').disabled = $('ncorner').disabled = $('nsmooth').disabled = !sel.size; $('nall').disabled = !n; $('nall').lastChild.textContent = n && sel.size === n ? tr('إلغاء', 'None') : tr('الكل', 'All'); $('nadd').disabled = !sel.size; numBar();
}
let multi = false;                                          // the on-screen Shift, for touch
on($('nmulti'), 'click', () => { multi = !multi; $('nmulti').setAttribute('aria-pressed', multi); });
on($('nall'), 'click', () => { if ($('nall').lastChild.textContent === tr('إلغاء', 'None')) sel.clear(); else selectAll(); nodeBar(); redraw(); });
on($('ndel'), 'click', dropNodes); on($('nsmooth'), 'click', smoothChosen); on($('ncorner'), 'click', () => toggleCurve(chosen()));
on($('nadd'), 'click', () => { const [k, l] = [...chosen()][0] || []; if (l) { const e = entries(work.get(cur.id))[k], n = nodesOf(e.s, level()).length; if (n > 1) addNode(k, Math.min(l[0], n - 2), .5); } });
function nudge(dx, dy) { const m = chosen(); editNodes([...m.keys()], l => { for (const [k, v] of m) for (const i of v) { const q = l.get(k).N[i]; q[0] += dx; q[1] += dy; } }); }

// ---------- handling whole pieces: choose, move, copy, mirror, delete ----------
const picked = new Set();                                   // entry numbers of the chosen pieces
function pieceAt(a, slack = 5 / cssPt()) {                  // the stroke, dot or outline nearest to the pointer, as entry numbers; the one on top wins
  const all = entries(work.get(cur.id)); let best = null, d = slack;
  const edge = (p, x, y, r) => { let m = 1e9; for (let i = 0; i < p.length; i += 3) { const j = Math.max(0, i - 3), ux = p[i] - p[j], uy = p[i + 1] - p[j + 1], l = ux * ux + uy * uy || 1, t = Math.max(0, Math.min(1, ((x - p[j]) * ux + (y - p[j + 1]) * uy) / l)); m = Math.min(m, Math.hypot(p[j] + t * ux - x, p[j + 1] + t * uy - y) - p[i + 2] * r); } return m; };
  for (const u of unitsOf(all).reverse()) {
    const x = a[0] - u.x, y = a[1] - u.y, s = u.item; let k;
    if (s.m === 'shape') { const n = s.loops.filter(l => inside(l.p, x, y)).length; k = n % 2 ? 0 : Math.max(.01, Math.min(...s.loops.map(l => edge(l.p, x, y, 0)))); } else k = Math.max(0, edge(s.p, x, y, s.no ? 0 : s.w / 2));
    if (k < d || (!best && k <= d)) { d = k; best = u.idx; } if (!d && best) break;
  }
  return best && whole(all, best);
}
const whole = (all, idx) => { const on = new Set(idx.map(i => all[i]?.up[0]).filter(c => c?.comp)); return on.size ? [...new Set([...idx, ...all.flatMap((e, i) => on.has(e.up[0]) ? [i] : [])])] : idx; };      // a component is chosen all together or not at all
function unitsOf(all, only) {                               // entries gathered into the items they belong to; only: entry numbers to look at
  const m = new Map(); all.forEach((e, i) => { const it = e.shape || e.s; if (!m.has(it)) m.set(it, { item: it, x: e.x, y: e.y, list: e.list, idx: [], comp: e.up[0]?.comp }); m.get(it).idx.push(i); }); return [...m.values()].filter(u => !only || u.idx.some(i => only.has(i)));
}
const chosenPieces = () => tool === 'edit' || tool === 'width' ? new Set(chosen().keys()) : picked, boxOfEntry = e => boxOf(e.s.closed ? { m: 'shape', loops: [e.s] } : e.s);
function paintPicked(g, w) {
  const all = entries(w), u = 1 / cssPt(); for (const i of [...picked]) if (i >= all.length) picked.delete(i); let b = null; g.lineCap = g.lineJoin = 'round';
  for (const i of picked) {
    const e = all[i], p = e.s.p, c = boxOfEntry(e); g.save(); g.translate(e.x, e.y); g.beginPath(); for (let k = 0; k < p.length; k += 3) g.lineTo(p[k], p[k + 1]); if (p.length === 3) g.lineTo(p[0] + .01, p[1]);
    if (!e.s.closed && !e.s.no) { g.strokeStyle = '#1f7bff66'; g.lineWidth = e.s.w; g.stroke(); } g.strokeStyle = '#1f7bff'; g.lineWidth = 1.6 * u; g.stroke(); g.restore();
    const q = [c[0] + e.x, c[1] + e.y, c[2] + e.x, c[3] + e.y]; b = b ? [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[2]), Math.max(b[3], q[3])] : q;
  }
  const spin = live?.sc?.h.turn && live.t ? live.sc : null, turned = spin ? spin.h.deg : tiltOf(all); g.save(); if (spin) { g.translate(spin.h.cx, spin.h.cy); g.rotate(spin.deg * Math.PI / 180); g.translate(-spin.h.cx, -spin.h.cy); }      // the box turns with what is in it, and stays turned
  if (b) { b = spin ? spin.h.b : pickedBox(w, turned); g.rotate(turned * Math.PI / 180); }
  if (b && tool === 'move' && !live?.lasso && (!live?.sc || live.sc.h.turn)) paintTurn(g, spin ? spin.h : turnGrip(w), u);
  if (b) { const k = 5 * u; g.strokeStyle = '#1f7bff'; g.lineWidth = u; g.setLineDash([5 * u, 4 * u]); g.strokeRect(b[0] - k, b[1] - k, b[2] - b[0] + 2 * k, b[3] - b[1] + 2 * k); g.setLineDash([]); }
  if (b && tool === 'move' && !live?.lasso) for (const h of scaleGrips(b, u)) { const r = (h.c ? 5 : 4) * u; g.beginPath(); g.rect(h.x - r, h.y - r, 2 * r, 2 * r); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 1.5 * u; g.strokeStyle = '#1f7bff'; g.stroke(); } g.restore(); paintBox(g, u);
}
function startMove(w, ids) {                                // {t, go(dx, dy)}: a body moved as a whole stays tied to its letter, only its place changes
  const all = entries(w), on = new Set(ids), whole = w.strokes.filter(s => s.m === 'copy').filter(c => { const l = all.map((e, i) => [e, i]).filter(([e]) => e.up[0] === c); return l.length && l.every(([, i]) => on.has(i)); }), rest = ids.filter(i => !whole.includes(all[i].up[0]));
  const { t, own } = editable(w, rest), from = own.map(o => ({ ...o })), src = w.strokes.filter(s => s.m !== 'snap'), cops = whole.map(c => t.strokes[src.indexOf(c)]), at = cops.map(c => [c.x, c.y]);
  return { t, go: (dx, dy) => { own.forEach((o, i) => { shifted(o, from[i], dx, dy); moved.set(o.p, { p: from[i].p, x: dx, y: dy }); }); cops.forEach((c, i) => { c.x = at[i][0] + dx; c.y = at[i][1] + dy; }); } };
}
let clip = null;
function grab() {                                           // the chosen pieces, or the chosen stretch of a stroke, as loose items
  const w = tidy(), only = chosenPieces(); if (!only.size) return null; const all = entries(w), pts = tool === 'edit' ? chosen() : null;
  const seen = new Set(); return unitsOf(all, only).flatMap(u => {
    let s = u.item; const c = all[u.idx[0]].up[0]; if (c?.comp) { if (seen.has(c)) return []; seen.add(c); return [structuredClone(c)]; }
    if (pts && s.m !== 'shape') {
      const l = [...pts.get(u.idx[0])].sort((a, b) => a - b), N = nodesOf(s, level());
      if (l.length > 1 && l.length < N.length && l.at(-1) - l[0] === l.length - 1) { const M = N.slice(l[0], l.at(-1) + 1).map(full); M[0][3] = 1; M.at(-1)[3] = 1; const { turn, lean, wp, le, ...o } = s; s = { ...o, nodes: M, nl: level(), p: curve(M, false, o.vw) }; }
    }
    return structuredClone(shift(s, u.x, u.y));
  });
}
function drop(items, dx, dy) {                              // lays loose items on the sheet and chooses them
  const w = tidy(), n = entries(w).length, { t } = editable(w, []); t.strokes.push(...structuredClone(items).map(s => shift(s, dx, dy))); if (tool !== 'move') setTool('move'); commit(w, t); picked.clear(); for (let i = n, e = entries(work.get(cur.id)).length; i < e; i++) picked.add(i); redraw(); pieceBar();
}
function copyPieces() { const l = grab(); if (!l) return false; clip = { items: l, w: cur.w, base: cur.base, id: cur.id, n: 0 }; away = false; acts.mode = null; navigator.clipboard?.writeText(MARK).catch(() => {}); say1(tr('نسخت. افتح أي حرف والصق فيه.', 'Copied. Open any letter and paste it there.')); pieceBar(); return true; }
let away = false; for (const t of ['blur', 'pagehide']) on(window, t, () => { away = true; });
const pasteHere = at => clip && !away ? pastePieces(at) : pasteAny();      // asking for the system clipboard makes an iPad ask back, so it is read only when something may have been copied elsewhere
function pastePieces(at) {
  if (!clip) return; if (at) { const b = boxAll(open(clip.items, null, 0)); drop(clip.items, at[0] - (b[0] + b[2]) / 2, at[1] - (b[1] + b[3]) / 2); return; } const same = clip.id === cur.id, k = same ? 8 * ++clip.n : 0; drop(clip.items, same ? k : (cur.w - clip.w) / 2, same ? k : cur.base - clip.base);
}
function doublePieces(d = 8) { const l = grab(); if (l) drop(l, d, d); }
const unhold = (t, gone) => { for (const u of gone) u.list.splice(u.list.indexOf(u.item), 1); t.strokes = t.strokes.filter(s => s.m !== 'copy' || s.items.length); };
function deletePieces() {
  const w = tidy(), ids = chosenPieces(); if (!ids.size) return; const all = unitsOf(entries(w), ids).flatMap(u => u.idx), { t } = editable(w, all); unhold(t, unitsOf(entries(t), new Set(all))); picked.clear(); sel.clear(); commit(w, t);
}
function flipPieces(side) {                                 // the chosen pieces, or the whole letter when none is chosen
  const w = tidy(), all = entries(w); if (!all.length) return; const only = chosenPieces(), ids = (only.size ? unitsOf(all, only) : unitsOf(all)).flatMap(u => u.idx), k = side === 'h' ? 0 : 1; let a = 1e9, b = -1e9;
  for (const i of ids) { const e = all[i], q = boxOfEntry(e), o = k ? e.y : e.x; a = Math.min(a, q[k] + o); b = Math.max(b, q[k + 2] + o); }
  const { t, own } = editable(w, ids); own.forEach((o, n) => { const e = all[ids[n]]; mirror(o, side, (a + b) / 2 - (k ? e.y : e.x)); }); commit(w, t);
}
// ---------- align and distribute, as in Illustrator ----------
// What is lined up: the chosen points with the white arrow, the chosen pieces with the black one, and otherwise the letter as one.
// A linked group of dots chosen whole counts as one beside other things; chosen alone, its dots are lined up with each other.
function alignGroups(all) {                                 // the pieces that each move as one, as entry numbers
  const only = tool === 'move' && picked.size ? picked : null, groups = new Map();
  for (const u of unitsOf(all, only)) {
    const c = all[u.idx[0]].up[0], together = !only || c && all.every((e, i) => e.up[0] !== c || only.has(i)) && (c.comp || [...only].some(i => all[i]?.up[0] !== c)), key = !only || (together ? c : u);
    if (!groups.has(key)) groups.set(key, []); groups.get(key).push(...u.idx);
  }
  return [...groups.values()];
}
function alignItems() {                                     // each with its box
  if (!some(cur.id)) return []; const all = entries(work.get(cur.id));
  if (tool === 'edit') return [...chosen()].flatMap(([k, l]) => { const e = all[k], N = e && nodesOf(e.s, level()); return l.filter(i => N?.[i]).map(i => { const x = N[i][0] + e.x, y = N[i][1] + e.y; return { k, i, box: [x, y, x, y] }; }); });
  return alignGroups(all).map(idx => ({ idx, box: boxOfAll(all, idx) }));
}
const alignLeast = kind => kind === 'd' ? 3 : tool === 'edit' ? 2 : 1;      // one point alone is never thrown to the edge of the cell
/** kind: 'a' align, 'd' distribute. k: 0 across, 1 down. f: the near edge 0, the middle .5, the far edge 1. One thing alone is aligned to the letter's cell. */
function alignDo(kind, k, f) {
  if (tool !== 'edit') { endPath(false); if (some(cur.id)) tidy(); }
  const it = alignItems(); if (it.length < alignLeast(kind)) return;
  const edge = b => b[k] + (b[k + 2] - b[k]) * f, d = it.map(() => [0, 0]);
  if (kind === 'a') { const to = edge(it.length > 1 ? it.reduce((b, q) => growBox(b, q.box), null) : [0, cur.base - 300 * T.S, cur.w, cur.base]); it.forEach((q, n) => { d[n][k] = to - edge(q.box); }); }
  else { const o = it.map((_, n) => n).sort((p, q) => edge(it[p].box) - edge(it[q].box)), a = edge(it[o[0]].box), z = edge(it[o.at(-1)].box); o.forEach((n, j) => { d[n][k] = a + (z - a) * j / (o.length - 1) - edge(it[n].box); }); }
  if (d.every(v => Math.abs(v[k]) < .01)) return;
  if (tool === 'edit') editNodes([...new Set(it.map(q => q.k))], m => { it.forEach((q, n) => { const p = m.get(q.k).N[q.i]; p[0] += d[n][0]; p[1] += d[n][1]; }); });
  else { const w = work.get(cur.id); let t = w; it.forEach((q, n) => { const m = startMove(t, q.idx); m.go(...d[n]); t = m.t; }); commit(w, t); }
}
function alignBar() {                                      // runs as the board is repainted, so it counts and measures nothing
  if (live) return; const n = tool === 'edit' ? sel.size : !some(cur.id) ? 0 : tool === 'move' && picked.size ? alignGroups(entries(work.get(cur.id))).length : 1; for (const b of $('align').children) b.disabled = n < alignLeast(b.dataset.d ? 'd' : 'a'); }
{ const names = [[tr('محاذاة لليسار', 'Align left'), tr('توسيط أفقي', 'Align centres across'), tr('محاذاة لليمين', 'Align right')], [tr('محاذاة للأعلى', 'Align top'), tr('توسيط عمودي', 'Align centres down'), tr('محاذاة للأسفل', 'Align bottom')],
    [tr('توزيع الحواف العليا', 'Distribute tops'), tr('توزيع المراكز عموديًا', 'Distribute centres down'), tr('توزيع الحواف السفلى', 'Distribute bottoms')], [tr('توزيع الحواف اليسرى', 'Distribute lefts'), tr('توزيع المراكز أفقيًا', 'Distribute centres across'), tr('توزيع الحواف اليمنى', 'Distribute rights')]];
  [['a', 0], ['a', 1], ['d', 1], ['d', 0]].forEach(([kind, k], g) => [0, .5, 1].forEach((f, j) => {
    const rect = (x, y, w, h) => `<rect ${k ? `x="${y}" y="${x}" width="${h}" height="${w}"` : `x="${x}" y="${y}" width="${w}" height="${h}"`}/>`;
    const art = kind === 'a' ? rect(1.5 + 16 * f, 1, 1.5, 18) + [[14, 4], [9, 11]].map(([w, y]) => rect(3 + 14 * f - w * f, y, w, 5)).join('') : [0, 1].map(i => rect(3 + 9 * i, i ? 5 : 3, 5, i ? 10 : 14) + rect(2 + 9 * i + 6 * f, 1, 1.2, 18)).join('');
    const b = el('button', { title: names[g][j], innerHTML: `<svg viewBox="0 0 20 20" aria-hidden="true">${art}</svg>` }); b.setAttribute('aria-label', b.title); if (kind === 'd') b.dataset.d = 1; on(b, 'click', () => alignDo(kind, k, f)); $('align').append(b);
  })); }
function convert() {
  const w = get(cur.id); if (!has(cur.id)) return; if (onlyShapes(w.strokes, w.mask)) { say1(tr('هذا الحرف شكل بالفعل، عدّل نقاطه.', 'This letter is already an outline. Edit its points.')); setTool('edit'); return; }
  picked.clear(); sel.clear(); commit(w, { ...w, strokes: toShapes(w.strokes.flatMap(untied), w.mask, level()), mask: null }); setTool('edit'); say1(tr('صار شكلًا: اسحب نقاط حوافه أو احذفها.', 'Now an outline: drag its points or delete them.'));
}
const convertAll = () => bulk(outlineAll);
async function outlineAll() {
  const b = $('shapeall'), todo = [...DOTS, ...T.cells].filter(c => has(c.id) && !onlyShapes(work.get(c.id).strokes, work.get(c.id).mask)); if (!todo.length) { say1(tr('كل حروفك أشكال بالفعل.', 'All your letters are already outlines.')); return; } b.disabled = true; const old = new Map();
  for (let i = 0; i < todo.length; i++) { const id = todo[i].id, w = work.get(id); if (!w) continue; old.set(id, w); work.set(id, { ...w, strokes: toShapes(w.strokes, w.mask, w.simp || 0), mask: null, redo: [] }); touched(id); if (i % 4 === 3) { b.textContent = tr(`أحوّل ${i + 1} من ${todo.length}`, `Converting ${i + 1} of ${todo.length}`); await new Promise(r => setTimeout(r)); } }
  b.disabled = false; b.textContent = tr('حوّل كل الحروف', 'All to outlines'); before = old; old.n = ++editSeq; step1(); buttons(); $('notetext').textContent = tr(`الحروف التي صارت أشكالًا قابلة للتعديل: ${old.size}.`, `Letters turned into editable outlines: ${old.size}.`); $('note').hidden = false; clearTimeout(noteTimer); noteTimer = setTimeout(() => { $('note').hidden = true; }, 30000); setTool('edit'); fit(); count();
}
// The box around the chosen pieces has eight handles; a side stretches one way only. A corner with a mouse stretches freely and Shift keeps the
// proportions, as in Illustrator. With a finger or a pen it keeps them unless the lock in the piece bar is open, and Shift on a keyboard flips that.
// A piece keeps how far it was turned in tl, and its box leans with it, as in Illustrator. Such a box is measured on a sheet turned back by that much.
const spun = (x, y, deg) => { const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return [x * c - y * s, x * s + y * c]; };
const lean1 = (o, deg) => { deg = ((deg + 180) % 360 + 360) % 360 - 180; if (Math.abs(deg) < .05) delete o.tl; else o.tl = +deg.toFixed(3); };
function tiltOf(all, ids = [...picked]) { const l = ids.map(i => all[i]).filter(Boolean), t = l[0]?.s.tl || 0; return l.every(e => (e.s.tl || 0) === t && !e.up[0]?.comp) ? t : 0; }      // pieces turned by different amounts share a straight box
function pickedBox(w, deg = 0, ids = [...picked]) {
  const all = entries(w); let b = null; for (const i of ids) { const e = all[i]; if (!e) continue; const c = boxOfEntry(deg ? { s: rotate({ ...e.s }, -deg, -e.x, -e.y) } : e); b = growBox(b, [c[0] + e.x, c[1] + e.y, c[2] + e.x, c[3] + e.y]); } return b;
}
function leaning(w) { const deg = tiltOf(entries(w)), b = pickedBox(w, deg); return b && [[0, 1], [2, 1], [2, 3], [0, 3]].reduce((r, [i, j]) => { const [x, y] = spun(b[i], b[j], deg); return growBox(r, [x, y, x, y]); }, null); }      // all the room a leaning box takes on the board
function scaleGrips(b, u) {
  const k = 5 * u, x0 = b[0] - k, y0 = b[1] - k, x1 = b[2] + k, y1 = b[3] + k, xm = (x0 + x1) / 2, ym = (y0 + y1) / 2, out = [];
  for (const [sx, sy] of [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]]) out.push({ sx, sy, c: sx && sy, x: sx < 0 ? x0 : sx > 0 ? x1 : xm, y: sy < 0 ? y0 : sy > 0 ? y1 : ym, ax: sx < 0 ? x1 : sx > 0 ? x0 : xm, ay: sy < 0 ? y1 : sy > 0 ? y0 : ym });
  return out;
}
function turnGrip(w) {                                      // the round handle that turns what is chosen: above the box, or at the first other side where neither the bar nor the edge of the board hides it
  const deg = tiltOf(entries(w)), b = pickedBox(w, deg), k = cssPt(), q = dense(), x0 = view.x / q, y0 = view.y / q, P = $('paper'), top = small.matches ? 104 : 72, mx = (b[0] + b[2]) / 2, my = (b[1] + b[3]) / 2, n = 5 / k, far = 32 / k, [cx, cy] = spun(mx, my, deg), h = { turn: 1, deg, b, cx, cy };
  const seen = (x, y) => [Math.max(14, Math.min(P.clientWidth - 14, x * k + x0)), Math.max(top, Math.min(P.clientHeight - 24, y * k + y0))], at = (sx, sy, x, y) => ({ ...h, sx, sy, x, y, X: spun(x, y, deg)[0], Y: spun(x, y, deg)[1] });
  const l = [at(mx, b[1] - n, mx, b[1] - far), at(mx, b[3] + n, mx, b[3] + far), at(b[2] + n, my, b[2] + far, my), at(b[0] - n, my, b[0] - far, my)], ok = l.find(t => { const [x, y] = seen(t.X, t.Y); return Math.hypot(x - t.X * k - x0, y - t.Y * k - y0) < 1; }); if (ok) return ok;
  const t = l[1], [x, y] = seen(t.X, t.Y); return at(t.sx, t.sy, ...spun((x - x0) / k, (y - y0) / k, -deg));
}
function paintTurn(g, h, u) {                               // g is turned as the box is
  g.strokeStyle = '#1f7bff'; g.lineWidth = u; g.beginPath(); g.moveTo(h.sx, h.sy); g.lineTo(h.x, h.y); g.stroke(); g.beginPath(); g.arc(h.x, h.y, 9 * u, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 1.5 * u; g.stroke();
  const r = 4.2 * u, a = -.5, x = h.x + r * Math.cos(a), z = h.y + r * Math.sin(a); g.beginPath(); g.arc(h.x, h.y, r, .6, a + 2 * Math.PI); g.stroke(); g.beginPath(); g.moveTo(x - 3.4 * u, z); g.lineTo(x + .4 * u, z + .4 * u); g.lineTo(x + .6 * u, z - 3.4 * u); g.stroke();
}
function scaleGripAt(a, near) {
  if (tool !== 'move' || !picked.size || !some(cur.id)) return null; const w = work.get(cur.id); if (!pickedBox(w)) return null;
  const t = turnGrip(w); if (Math.hypot(t.X - a[0], t.Y - a[1]) < Math.max(near, 11 / cssPt())) return t; a = spun(a[0], a[1], -t.deg); return scaleGrips(t.b, 1 / cssPt()).map(h => [Math.max(Math.abs(h.x - a[0]), Math.abs(h.y - a[1])), { ...h, deg: t.deg }]).filter(h => h[0] < near).sort((p, q) => p[0] - q[0] || q[1].c - p[1].c)[0]?.[1] || null;
}
function scaleStart(w, h) {                                 // the chosen pieces, ready to be stretched from their originals at every move
  const ids = unitsOf(entries(w), picked).flatMap(u => u.idx), all = entries(w), { t, own } = editable(w, ids);
  return { h, t, own, at: ids.map(i => [all[i].x, all[i].y]), from: own.map(o => ({ ...o })) };
}
function scaleDrag(sc, a, free) {
  const h = sc.h, dx = h.x - h.ax, dy = h.y - h.ay; a = spun(a[0], a[1], -h.deg); const ok = v => Math.max(.05, Math.min(40, v)); let fx = 1, fy = 1;
  if (h.c && !free) fx = fy = ok(((a[0] - h.ax) * dx + (a[1] - h.ay) * dy) / (dx * dx + dy * dy));
  else { if (h.sx) fx = ok((a[0] - h.ax) / dx); if (h.sy) fy = ok((a[1] - h.ay) / dy); }
  sc.own.forEach((o, i) => { const [x, y] = sc.at[i]; Object.assign(o, sc.from[i]); if (h.deg) rotate(o, -h.deg, -x, -y); resize(o, fx, fy, h.ax - x, h.ay - y); if (h.deg) rotate(o, h.deg, -x, -y); }); work.set(cur.id, sc.t);      // along the sides of the box, however it leans
  say1(fx === fy ? `${Math.round(fx * 100)}%` : `${Math.round(fx * 100)}% × ${Math.round(fy * 100)}%`);
}
function turnDrag(sc, a, step) {                             // around the middle of the box, as freely as the hand goes; only Shift goes by 15 degrees
  const h = sc.h, way = Math.atan2(a[1] - h.cy, a[0] - h.cx) * 180 / Math.PI; sc.way ??= way; const d = way - sc.way; sc.deg = (((step ? Math.round(d / 15) * 15 : d) + 180) % 360 + 360) % 360 - 180;      // from where the drag was noticed, so nothing jumps
  sc.own.forEach((o, i) => { const was = sc.from[i], x = h.cx - sc.at[i][0], y = h.cy - sc.at[i][1]; rotate(Object.assign(o, was), sc.deg, x, y); lean1(o, h.deg + sc.deg); moved.set(o.p, { p: was.p, x, y, deg: sc.deg, a: was.a }); }); work.set(cur.id, sc.t); say1(`${sc.deg < 0 ? '↺' : '↻'} ${Math.abs(Math.round(sc.deg))}°`);
}
function turnPieces(deg, pin) {                             // the chosen pieces, or the whole letter when none is chosen, around their middle or the point marked beside the numbers
  const w = tidy(), all = entries(w); if (!all.length) return; const only = chosenPieces(), ids = (only.size ? unitsOf(all, only) : unitsOf(all)).flatMap(u => u.idx), lean = tiltOf(all, ids), b = pickedBox(w, lean, ids), [cx, cy] = pin ? refAt(boxOfAll(all, ids)) : spun((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, lean);
  const { t, own } = editable(w, ids); own.forEach((o, n) => { const e = all[ids[n]]; rotate(o, deg, cx - e.x, cy - e.y); lean1(o, lean + deg); }); commit(w, t);
}
function resize(o, fx, fy, cx, cy) {                        // a stroke or an outline stretched around cx, cy, in place
  o.p = o.p.map((v, i) => i % 3 === 0 ? cx + (v - cx) * fx : i % 3 === 1 ? cy + (v - cy) * fy : v);
  if (o.nodes) o.nodes = o.nodes.map(q => q.map((v, i) => i === 0 ? cx + (v - cx) * fx : i === 1 ? cy + (v - cy) * fy : i > 3 && v != null ? v * (i % 2 ? fy : fx) : v)); if (o.w) o.w = Math.max(.3, o.w * Math.sqrt(fx * fy)); return o;
}
function scalePieces(f) {                                   // the chosen pieces, or the whole letter when none is chosen
  const w = tidy(), all = entries(w); if (!all.length) return; const only = chosenPieces(), ids = (only.size ? unitsOf(all, only) : unitsOf(all)).flatMap(u => u.idx); let b = null;
  for (const i of ids) { const e = all[i], q = boxOfEntry(e), r = [q[0] + e.x, q[1] + e.y, q[2] + e.x, q[3] + e.y]; b = b ? [Math.min(b[0], r[0]), Math.min(b[1], r[1]), Math.max(b[2], r[2]), Math.max(b[3], r[3])] : r; }
  const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, { t, own } = editable(w, ids); own.forEach((o, n) => { const e = all[ids[n]]; resize(o, f, f, cx - e.x, cy - e.y); }); commit(w, t);
}
// ---------- shapes from vector programs: Illustrator, Inkscape, Figma, Affinity… ----------
// They copy SVG. Each path becomes a piece of this letter, scaled to sit where the model letter sits, ready to move or to edit point by point.
function importSvg(text, c) {                                // c: the letter it is meant for, when it is not the one on the board
  if (c && c !== cur) show(c, true);
  let r; try { r = readSvg(text); } catch { r = { els: [], text: 0 }; }
  if (!r.els.length) { say1(r.text ? tr('هذا نص لم يُحوَّل. حوّله إلى مسارات (Create Outlines) في برنامجك ثم انسخه.', 'That’s live text. Turn it into outlines in your program, then copy it again.') : tr('لم أجد شكلًا أستطيع لصقه.', 'I found no shape to paste.')); return false; }
  const b = boxOfSubs(r.els.flatMap(e => e.subs)), bw = Math.max(b[2] - b[0], 1e-6), bh = Math.max(b[3] - b[1], 1e-6);
  let m = cur.path ? boxOfSubs(parseD(cur.path)) : null; if (!m || !(m[2] - m[0] > 1) || !(m[3] - m[1] > 1)) m = [cur.w * .25, cur.base - 300 * T.S, cur.w * .75, cur.base];
  const k = Math.min((m[3] - m[1]) / bh, (m[2] - m[0]) / bw), items = svgItems(r.els, k, (m[0] + m[2]) / 2 - (b[0] + b[2]) / 2 * k, (m[1] + m[3]) / 2 - (b[1] + b[3]) / 2 * k, level(), inkSize);
  if (!items.length) { say1(tr('لم أجد شكلًا أستطيع لصقه.', 'I found no shape to paste.')); return false; }
  endPath(false); drop(items, 0, 0); say1(tr('لصقت الشكل بحجم الحرف. حرّكه أو كبّره وصغّره، أو عدّل نقاطه بأداة النقاط.', 'Pasted at the letter’s size. Move or resize it, or edit its points with the Points tool.')); return true;
}
// An SVG file for one letter: the + on its tile, the File menu for the one on the board, or a drop on its tile. Each file lands where the model letter sits.
let svgTarget = null, dropTile = null; const isSvgFile = f => f.type === 'image/svg+xml' || /\.svg$/i.test(f.name);
async function importSvgFiles(files, c) { for (const f of files) importSvg(await f.text(), c); }
// Many files at once: each goes to the letter its name says. "ب.svg", "ب-أول.svg" (ini, med, fin, iso also work), "ا-زخرفة.svg", "باء.svg", or the code point "064E.svg" for what a file name cannot hold.
const FORMTOK = new Map([['iso', 'iso'], ['منفصل', 'iso'], ['ini', 'ini'], ['أول', 'ini'], ['اول', 'ini'], ['med', 'med'], ['وسط', 'med'], ['fin', 'fin'], ['آخر', 'fin'], ['اخر', 'fin']]), fold = s => s.replace(/[أإآٱ]/g, 'ا');
function cellOfName(file) {
  const parts = file.replace(/\.svg$/i, '').normalize('NFC').trim().split(/[-_.\s]+/).filter(Boolean); let f = 'iso', swash = false;
  while (parts.length > 1) { const w = parts.at(-1).toLowerCase(), k = FORMTOK.get(fold(w)) || FORMTOK.get(w); if (k) f = k; else if (w === 'swash' || w === 'زخرفة') swash = true; else break; parts.pop(); }
  const base = parts.join(' '), hex = /^(?:u\+)?([0-9a-f]{4,6})$/i.exec(base), n = hex ? parseInt(hex[1], 16) : -1, code = n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : null, named = Object.keys(T.names).find(k => fold(T.names[k]) === fold(base));
  return T.cells.find(c => (c.t === base || c.t === code || c.t === named || (c.k === 'own' && c.n === base)) && c.f === f && (c.k === 'swash') === swash) || null;
}
async function importSvgSorted(files) {
  const done = new Set(), left = []; let bad = 0;
  for (const f of files) { const c = cellOfName(f.name); if (!c) { left.push(f.name); continue; } if (importSvg(await f.text(), c)) done.add(c.id); else bad++; }
  say1(tr(`استوردت ${done.size} من ${files.length}.`, `Imported ${done.size} of ${files.length}.`) + (left.length ? tr(` لم أتعرّف على الاسم: ${left.slice(0, 3).join(comma)}${left.length > 3 ? '…' : ''}.`, ` Name not recognised: ${left.slice(0, 3).join(', ')}${left.length > 3 ? '…' : ''}.`) : '') + (bad ? tr(` ${bad} بلا شكل صالح.`, ` ${bad} had no usable shape.`) : ''));
  if (left.length || bad) say1($('cheer').textContent, 10000);
}
const plusHit = (e, t) => { const r = t.getBoundingClientRect(), x = getComputedStyle(t).direction === 'rtl' ? e.clientX - r.left : r.right - e.clientX; return x < 26 && e.clientY - r.top < 26; };      // the + is drawn in the tile's corner
on($('svgpick'), 'click', () => { svgTarget = null; });
const svgChosen = (e, sorted) => { const f = [...e.target.files].filter(isSvgFile), c = svgTarget; svgTarget = null; e.target.value = ''; $('filemenu').hidePopover?.(); if (!f.length) say1(tr('اختر ملف SVG.', 'Choose an SVG file.')); else if (sorted) importSvgSorted(f); else importSvgFiles(f, c); };
on($('svgin'), 'change', e => svgChosen(e, false)); on($('svgmore'), 'change', e => svgChosen(e, true));
// ---------- layers panel ----------
// Every step ends in changed(), so the board, the tiles, the saved copy and the font follow. Undo steps belong to the layer they were made on; no layer is reordered.
function layerName(n) { return tr('طبقة ', 'Layer ') + n; }
function layersOf(id) { if (!layers.has(id)) layers.set(id, { i: 0, list: [{ n: layerName(1), h: false, w: null }] }); return layers.get(id); }
function layerTo(id, j) {                                   // draw on layer j; the glyph-level parts (join grips, point editing) go with the drawing
  const L = layersOf(id), w = get(id), n = L.list[j]; if (j === L.i) return;
  L.list[L.i].w = w; n.h = false; work.set(id, { ...(n.w || { strokes: [], mask: null }), redo: [], jn: w.jn || null, nd: w.nd || 0 }); n.w = null; L.i = j;
}
function layerAdd(id, dup) {
  const L = layersOf(id), w = get(id), i = L.i + 1, n = dup ? { ...w, strokes: structuredClone(w.strokes.filter(s => s.m !== 'snap')), redo: [] } : { strokes: [], redo: [], mask: null, jn: w.jn || null, nd: w.nd || 0 };
  L.list[L.i].w = w; L.list.splice(i, 0, { n: dup ? L.list[L.i].n + tr(' نسخة', ' copy') : layerName(L.list.length + 1), h: false, w: null }); L.i = i; work.set(id, n);
}
function layerDel(id) {
  const L = layers.get(id); if (!L || L.list.length < 2) return; const w = work.get(id), k = Math.min(L.i, L.list.length - 2);
  L.list.splice(L.i, 1); const n = L.list[k]; n.h = false; work.set(id, { ...n.w, redo: [], jn: w?.jn || null, nd: w?.nd || 0 }); n.w = null; L.i = k;
}
function layerHide(id, j) {
  const L = layersOf(id), l = L.list[j];
  if (!l.h && j === L.i) { const k = L.list.findIndex((q, x) => x !== j && !q.h); if (k < 0) return say1(tr('لا يمكن إخفاء الطبقة الوحيدة الظاهرة.', 'The only visible layer can’t be hidden.')); layerTo(id, k); }
  l.h = !l.h;
}
function layerDo(f) { endPath(false); sel.clear(); picked.clear(); layerSel.clear(); layerMulti = false; f(cur.id); changed(); }
function layerPicked() { layerBar.sig = ''; layerBar(); }
const layerGroup = () => { const L = layers.get(cur.id); return L && L.list.length > 1 && layerSel.size ? [...new Set([...layerSel, L.i])].filter(j => L.list[j]).sort((a, b) => a - b) : []; };
$('paper').addEventListener('pointerdown', e => {            // with several layers chosen, the black arrow carries all they hold: a move laid over each, shown while it is dragged
  const g = tool === 'move' && !e.button ? layerGroup() : []; if (g.length < 2) return; e.stopImmediatePropagation(); e.preventDefault(); endPath(false);
  const L = layers.get(cur.id), p0 = pos(e), mv = { m: 'move', x: 0, y: 0 }, parts = g.map(j => j === L.i ? work.get(cur.id) : L.list[j].w); parts.forEach(w => w.strokes.push(mv));
  const step = ev => { const p = pos(ev); mv.x = p[0] - p0[0]; mv.y = p[1] - p0[1]; redraw(); };
  const end = () => {
    removeEventListener('pointermove', step); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); parts.forEach(w => w.strokes.splice(w.strokes.indexOf(mv), 1));
    if (Math.hypot(mv.x, mv.y) < .5) return redraw(); const one = () => ({ m: 'move', x: mv.x, y: mv.y }), w0 = work.get(cur.id);
    for (const j of g) if (j !== L.i) L.list[j].w = { ...L.list[j].w, strokes: stamped(L.list[j].w, [...L.list[j].w.strokes, one()]), redo: [] };
    commit(w0, { ...w0, strokes: [...w0.strokes, one()] });
  };
  addEventListener('pointermove', step); addEventListener('pointerup', end); addEventListener('pointercancel', end);
}, true);
function layerBar() {
  const id = cur.id, L = layers.get(id), list = L?.list || [{ n: layerName(1), h: false }], i = L?.i || 0; if (layerBar.id !== id) { layerBar.id = id; layerSel.clear(); layerMulti = false; } const sig = JSON.stringify([id, i, list.map(l => [l.n, l.h]), [...layerSel]]); if (layerBar.sig === sig) return; layerBar.sig = sig;
  const add = el('div', { className: 'ly add', textContent: '+  ' + tr('طبقة جديدة', 'New layer') }); on(add, 'click', () => layerDo(q => layerAdd(q)));
  $('layerlist').replaceChildren(add, ...list.map((l, j) => j).reverse().map(j => {
    const l = list[j], row = el('div', { className: 'ly' + (l.h ? ' off' : '') + (layerSel.has(j) ? ' pick' : '') }), body = el('div', { className: 'in' }), name = el('span', { className: 'nm', textContent: l.n }), eye = el('button', { type: 'button', className: 'eye', title: l.h ? tr('أظهر الطبقة', 'Show the layer') : tr('أخفِ الطبقة', 'Hide the layer'), innerHTML: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z M12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z${l.h ? ' M4 4l16 16' : ''}"/></svg>` });
    const dup = el('button', { type: 'button', className: 'dup', title: tr('كرّر الطبقة', 'Duplicate the layer'), innerHTML: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h10v10H4z M10 10h10v10H10z"/></svg>' }), del = el('button', { type: 'button', className: 'del', title: tr('احذف الطبقة', 'Delete the layer'), hidden: list.length < 2, innerHTML: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14 M10 7V4h4v3 M7 7l1 13h8l1-13"/></svg>' });
    row.setAttribute('aria-current', j === i); row.setAttribute('role', 'listitem'); eye.setAttribute('aria-pressed', l.h); eye.setAttribute('aria-label', eye.title); dup.setAttribute('aria-label', dup.title); del.setAttribute('aria-label', del.title);
    let x0 = null, dx = 0, moved = false; const to = v => { body.style.transform = `translateX(${v}px)`; };      // drag the layer to the left: a green copy button and a red delete button show behind it
    on(body, 'pointerdown', e => { if (e.target.closest('.eye') || name.isContentEditable) return; x0 = e.clientX; dx = 0; moved = false; body.style.transition = 'none'; });
    on(body, 'pointermove', e => { if (x0 == null) return; dx = e.clientX - x0; if (!moved && Math.abs(dx) > 6) { moved = true; body.setPointerCapture(e.pointerId); } if (moved) to(Math.max(-96, Math.min(0, (row.classList.contains('open') ? -96 : 0) + dx))); });
    on(body, 'pointerup', () => { if (x0 == null) return; x0 = null; body.style.transition = ''; if (moved) { const was = row.classList.contains('open'); row.classList.toggle('open', was ? dx < 40 : dx < -40); to(row.classList.contains('open') ? -96 : 0); if (!was && dx > 40) { layerMulti = true; if (j !== i) layerSel.add(j); layerPicked(); } } });      // a swipe to the right starts choosing layers
    on(body, 'click', e => { if (moved) { moved = false; return; } if (row.classList.contains('open')) { row.classList.remove('open'); to(0); } else if (e.shiftKey || layerMulti) { if (j !== i) { if (!layerSel.delete(j)) layerSel.add(j); } if (!layerSel.size) layerMulti = false; layerPicked(); } else if (j !== i) layerDo(q => layerTo(q, j)); else if (layerSel.size) { layerSel.clear(); layerPicked(); } });
    on(eye, 'click', e => { e.stopPropagation(); layerDo(q => layerHide(q, j)); });
    on(dup, 'click', () => layerDo(q => { layerTo(q, j); layerAdd(q, true); }));
    on(del, 'click', () => {
      const L2 = layers.get(id), was = { i: L2.i, list: L2.list.map(q => ({ ...q })), w: work.get(id) };
      layerDo(q => { layerTo(q, j); layerDel(q); });
      backSay(tr('حذفت الطبقة.', 'Layer deleted.'), () => { layers.set(id, { i: was.i, list: was.list.map(q => ({ ...q })) }); work.set(id, was.w); touched(id); if (cur.id === id) { redraw(); buttons(); } backSay(''); });
    });
    on(name, 'dblclick', () => { name.contentEditable = 'plaintext-only'; name.focus(); getSelection().selectAllChildren(name); });
    on(name, 'keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); name.blur(); } else if (e.key === 'Escape') { name.textContent = l.n; name.blur(); } });
    on(name, 'blur', () => { name.contentEditable = 'false'; const t = name.textContent.trim().slice(0, 40); if (t && t !== l.n) layerDo(q => { layersOf(q).list[j].n = t; }); else name.textContent = l.n; });
    body.append(eye, name); row.append(dup, del, body); return row;
  }));
}
const MARK = 'yadawi:pieces'; let pasteWait = 0;
async function pasteAny() {                                 // the system clipboard first, for shapes copied in other programs; then pieces copied here
  let s = '', mine = false;
  try {
    for (const it of await navigator.clipboard.read()) {
      if (it.types.includes('image/svg+xml')) { s = await (await it.getType('image/svg+xml')).text(); break; }
      if (it.types.includes('text/plain')) { const t = await (await it.getType('text/plain')).text(); if (t === MARK) mine = true; else if (looksSvg(t)) { s = t; break; } }
    }
  } catch { try { const t = await navigator.clipboard.readText(); if (t === MARK) mine = true; else if (looksSvg(t)) s = t; } catch { /* reading the clipboard is not allowed */ } }
  if (s && !mine) importSvg(s); else if (clip) pastePieces(); else say1(tr('لا شيء للصق. انسخ الشكل في برنامج الرسم بصيغة SVG، ثم الصقه هنا.', 'Nothing to paste. Copy the shape as SVG in your drawing program, then paste it here.'));
}
on(document, 'paste', e => {
  if (e.target?.closest?.('input, textarea, [contenteditable=""], [contenteditable="true"]')) return; clearTimeout(pasteWait); pasteWait = 0; const d = e.clipboardData; if (!d) { pasteAny(); return; }
  const files = [...d.files], svgFile = files.find(f => f.type === 'image/svg+xml' || /\.svg$/i.test(f.name)), x = d.getData('image/svg+xml'), t = d.getData('text/plain'), h = d.getData('text/html'); e.preventDefault();
  if (looksSvg(x)) importSvg(x); else if (looksSvg(t)) importSvg(t); else if (svgFile) svgFile.text().then(importSvg); else if (/<svg[\s>]/i.test(h)) importSvg(h);
  else if (t === MARK && clip) pastePieces(); else if (files.length || !clip) pasteAny(); else pastePieces();
});
const touchy = () => matchMedia('(any-pointer: coarse)').matches || pen.only != null;          // a finger or a pen, where Shift is out of reach
// ---------- the line on a chosen path: a pasted or drawn path can take the round pen, the reed, or become a filled shape ----------
// Filled shapes are left to the points tool. Sliders show the change at once and make one step in undo when let go.
const strokeUnits = () => ['move', 'edit', 'width'].includes(tool) && some(cur.id) ? unitsOf(entries(work.get(cur.id)), tool === 'width' && !sel.size && entries(work.get(cur.id)).length === 1 ? new Set([0]) : chosenPieces()).filter(u => (u.item.m === 'pen' || u.item.m === 'reed') && !u.comp) : [];
let sEdit = null;
function strokeBar() {
  if (sEdit) return; cardBar(); const l = strokeUnits(); $('strokebox').hidden = !l.length; if (!l.length) return; const s = l[0].item, same = l.every(u => nameOf(u.item) === nameOf(s)), reed = l.find(u => u.item.m === 'reed')?.item;
  for (const b of $('strokekind').children) b.setAttribute('aria-pressed', same && b.dataset.k === nameOf(s)); $('strokew').value = s.w; $('strokewv').textContent = +(+s.w).toFixed(1);
  const line = l.find(u => u.item.m === 'pen' && !u.item.br && !u.item.no)?.item; $('strokelook').hidden = !line; if (line) lookBar('strokelook', line);
  $('strokeabox').hidden = !reed; if (reed) { $('strokea').value = reed.a ?? pen.angle; $('strokeav').textContent = $('strokea').value + '°'; }
}
function strokeEdit(f) {                                     // f changes one stroke in place; every call starts again from the strokes as they were
  if (!sEdit) { const w = tidy(), ids = strokeUnits().flatMap(u => u.idx); if (!ids.length) return; const { t, own } = editable(w, ids); sEdit = { w, t, own, from: own.map(o => ({ ...o })) }; }
  sEdit.own.forEach((o, i) => { for (const k of Object.keys(o)) delete o[k]; Object.assign(o, sEdit.from[i]); f(o); }); work.set(cur.id, sEdit.t); redraw();
}
function strokeDone() { if (!sEdit) return; const { w, t } = sEdit; sEdit = null; commit(w, t); }
function toFill(o) {                                        // a stroke becomes the edge of a filled shape
  const N = nodesOf(o, level()).map(full), same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < .01, ring = N.length > 2 && same(N[0], N.at(-1)), sh = pathItem(ring ? N.slice(0, -1) : N, ring, 'fill');
  for (const k of Object.keys(o)) delete o[k]; Object.assign(o, sh);
}
on($('strokekind'), 'click', e => {
  const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return;
  strokeEdit(o => { if (k === 'fill') return toFill(o); if (nameOf(o) !== k) { delete o.lean; delete o.turn; delete o.br; delete o.no; } Object.assign(o, kindOf(k)); if (o.br) o.sd ??= seed(); if (k === 'reed') { o.a ??= pen.angle; Object.assign(o, reedRound()); } else delete o.rn; }); strokeDone();
  if (k === 'fill') say1(tr('صار شكلًا مملوءًا. عدّل نقاطه بأداة النقاط.', 'Now a filled shape. Edit its points with the Points tool.'));
});
on($('strokew'), 'input', () => { const v = +$('strokew').value; $('strokewv').textContent = v; strokeEdit(o => { o.w = v; delete o.no; }); });      // a width given to a bare path is its stroke
on($('strokea'), 'input', () => { const v = +$('strokea').value; $('strokeav').textContent = v + '°'; strokeEdit(o => { if (o.m === 'reed') { o.a = v; delete o.turn; } }); });
for (const id of ['strokew', 'strokea']) on($(id), 'change', strokeDone);
function pieceBar() {
  actsSoon();   compBar(); strokeBar(); quickBar(); numBar(); if (tool === 'width') $('movehint').textContent = !some(cur.id) ? tr('ارسم خطًا أولًا، ثم غيّر سُمكه هنا.', 'Draw a line first, then change its width here.') : tr('اسحب المقبض عند أي نقطة لتوسيع الخط أو تضييقه هناك. اضغط الخط مرتين لإضافة نقطة، والمقبض مرتين ليعود لسُمك الفرشاة. واضغط Ctrl لتحرّك النقاط نفسها.', 'Drag the grip at any point to make the line wider or thinner there. Press the line twice for a new point, and a grip twice to go back to the width of the brush. Hold Ctrl to move the points themselves.'); if (tool === 'knife') $('movehint').textContent = !some(cur.id) ? tr('ارسم حرفًا أولًا، ثم اقطعه هنا.', 'Draw a letter first, then cut it here.') : tr('اسحب السكين عبر الحرف من خارجه إلى خارجه. Shift يبقي خط القطع مستقيمًا بزوايا منتظمة. واضغط على الخط لإضافة نقطة.', 'Drag the knife right across the letter, starting and ending outside it. Shift keeps the cut at an even angle. Press on the line to add a point.'); const open = tool === 'move' || tool === 'edit'; $('piecebar').hidden = $('piecefold').hidden = !open; if (!open) return; const fold = $('piecefold'); fold.firstElementChild.hidden = tool === 'move'; fold.open = tool === 'move' || !!pen.folds.piecefold; const n = chosenPieces().size, any = some(cur.id);
  $('pcopy').disabled = !n; $('pfliph').disabled = $('pflipv').disabled = $('pbig').disabled = $('psmall').disabled = $('pright').disabled = $('pleft').disabled = $('shapeone').disabled = $('pall').disabled = !any; $('pall').hidden = tool === 'edit'; $('pratio').hidden = tool !== 'move' || !touchy(); $('pratio').setAttribute('aria-pressed', pen.ratio); $('pratio').disabled = !any;
  const k = tool === 'move' && any ? unitsOf(entries(work.get(cur.id)), picked).length : 0; $('movehint').textContent = !any ? tr('ارسم حرفًا أولًا، أو الصق فيه قطعة نسختها.', 'Draw a letter first, or paste a piece you copied.') : k ? tr(`المحدد: ${k === 1 ? 'قطعة واحدة' : k === 2 ? 'قطعتان' : `${k} قطع`}. اسحبها لتحريكها.`, `Selected: ${many(k, 'piece')}. Drag to move.`) : tr('اضغط خطًا أو نقطة لتحديدها واسحبها. اسحب من مكان فارغ لتحديد عدة قطع.', 'Press a stroke or dot to select it, then drag. Drag from an empty spot to select several.');
}
function pickAll() { const n = entries(tidy()).length; if (picked.size === n) picked.clear(); else for (let i = 0; i < n; i++) picked.add(i); redraw(); pieceBar(); }
on($('pcopy'), 'click', copyPieces); on($('ppaste'), 'click', () => pasteHere()); on($('pbig'), 'click', () => scalePieces(1.1)); on($('pratio'), 'click', () => { pen.ratio = !pen.ratio; savePen(); pieceBar(); say1(pen.ratio ? tr('مقابض الزوايا تحافظ على النسب.', 'Corner handles keep the proportions.') : tr('مقابض الزوايا تكبّر بحرية.', 'Corner handles now stretch freely.')); }); on($('psmall'), 'click', () => scalePieces(1 / 1.1)); on($('pright'), 'click', () => turnPieces(15)); on($('pleft'), 'click', () => turnPieces(-15)); on($('pdup'), 'click', () => doublePieces()); on($('pdel'), 'click', () => { if (tool === 'edit') dropNodes(); else deletePieces(); }); on($('pfliph'), 'click', () => flipPieces('h')); on($('pflipv'), 'click', () => flipPieces('v'));
on($('pall'), 'click', pickAll); on($('shapeone'), 'click', convert); on($('shapeall'), 'click', convertAll);

// ---------- the knife ----------
// As in FontLab, but a plain drag cuts: there it only adds points, and Ctrl cuts. Here Ctrl and Alt pick a way of cutting for one stroke of the knife, and the panel for all of them.
const CUTS = { ink: tr('يقطع ما يمر عليه، وتبقى حافة القطع على خط السكين. الخط المرسوم بالفرشاة يصير شكلًا مملوءًا.', 'Cuts whatever it passes over, with the edge right along the knife. A line drawn with a brush becomes a filled shape.'), line: tr('يقسم الخط إلى خطين يبقيان بفرشاتهما وسُمكهما. الأشكال المملوءة تُقطع كالعادة.', 'Splits a line into two that keep their brush and width. Filled shapes are cut as usual.'), node: tr('يضيف نقطة عند كل تقاطع ولا يقطع شيئًا.', 'Adds a point at every crossing and cuts nothing.') };
function cutBar() { for (const b of $('cuts').children) b.setAttribute('aria-pressed', b.dataset.k === pen.cuts); $('cuttext').textContent = CUTS[pen.cuts]; }
on($('cuts'), 'click', e => { const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return; pen.cuts = k; savePen(); cutBar(); });
/** The drawing cut along a-b: { t, marks, cuts, n: pieces cut, parts: what they became, comp: a component was in the way }. made keeps the outlines of strokes while the knife is dragged. */
function carve(w, a, b, how, made = new Map()) {
  const lv = level(), out = { marks: [], cuts: [], n: 0, parts: 0, comp: false }, K = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  const one = (s, a, b) => {
    if (how === 'node') return score(s, nodesOf, lv, a, b); if (s.m === 'shape') return slice(s, nodesOf, lv, a, b); if (s.no || (how === 'line' && s.al !== 'in' && s.al !== 'out')) return divide(s, nodesOf, lv, a, b);
    if (!made.has(s)) made.set(s, toShapes([s], null, lv)); const l = made.get(s).map(q => [q, slice(q, nodesOf, lv, a, b)]), hit = l.filter(q => q[1]); if (!hit.length) return null;
    return { marks: hit.flatMap(q => q[1].marks), cuts: hit.flatMap(q => q[1].cuts), items: hit.some(q => q[1].items) ? l.flatMap(([q, r]) => r?.items || [q]).map(q => ({ ...q, w: s.w })) : null };
  };
  const walk = (list, x, y) => list.filter(s => s.m !== 'snap').flatMap(s => {
    if (s.m === 'copy' && !s.comp) { const n = out.n, items = walk(s.items, x + s.x, y + s.y); return [out.n > n ? { ...s, items, edited: 1 } : s]; }
    if (s.comp) { if (carve({ strokes: flat(s.items, s.mask, lv) }, [a[0] - x - s.x, a[1] - y - s.y], [b[0] - x - s.x, b[1] - y - s.y], 'node').marks.length) out.comp = true; return [s]; }
    const c = boxOf(s); if (c[0] + x > K[2] || c[2] + x < K[0] || c[1] + y > K[3] || c[3] + y < K[1]) return [s];
    const r = one(s, [a[0] - x, a[1] - y], [b[0] - x, b[1] - y]); if (!r) return [s]; const put = q => [q.x + x, q.y + y]; out.marks.push(...r.marks.map(put)); out.cuts.push(...r.cuts.map(l => l.map(put))); if (!r.items) return [s]; out.n++; out.parts += r.items.length; return r.items;
  });
  out.t = { ...w, strokes: walk(w.strokes, 0, 0), redo: [] }; return out;
}
function knifeMove(e, a) {
  const k = live.knife; k.b = e.shiftKey ? evenAngle(a, live.from0) : a; k.how = e.ctrlKey || e.metaKey ? 'ink' : e.altKey ? 'line' : pen.cuts; k.cut = carve(live.prev, live.from0, k.b, k.how, k.made); redraw();
}
function knifeUp(l) {
  const c = l.knife.cut; if (!c) { const h = under(l.from0, l.touch); if (h?.kind === 'line') { addNode(h.e, h.i, h.t); sel.clear(); redraw(); say1(tr('أضفت نقطة على الخط.', 'Added a point on the line.')); } return; }
  if (c.n) { commit(l.prev, c.t); say1(l.knife.how === 'node' ? tr(`أضفت ${points(c.marks.length)}.`, `Added ${points(c.marks.length)}.`) : c.parts > c.n ? tr('قُطع. حرّك القطع بأداة «تحريك».', 'Cut. Move the pieces with the Move tool.') : tr('قُطع، وبقيت قطعة واحدة لأنه متصل من جهة أخرى.', 'Cut, but still one piece: it is joined elsewhere.')); return; }
  redraw(); say1(c.comp && !c.marks.length ? tr('هذا مكوّن مرتبط بأصله. فُكّه أولًا لتقطعه هنا.', 'This is a component tied to its source. Unlink it first to cut it here.') : c.marks.length ? tr('ابدأ السكين خارج الشكل وأنهها خارجه لتقطعه.', 'Start and end the knife outside the shape to cut it.') : tr('لم تمر السكين على شيء.', 'The knife did not cross anything.'));
}
function paintKnife(g, u) {
  const k = live?.knife; if (!k?.cut) return; const line = (a, b, c, w) => { g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.strokeStyle = c; g.lineWidth = w * u; g.stroke(); }; g.save(); g.lineCap = 'round';
  line(live.from0, k.b, '#fff', 4); line(live.from0, k.b, '#f04438', 1.5); for (const [a, b] of k.cut.cuts) { line(a, b, '#fff', 6); line(a, b, '#f04438', 3.5); }      // thick where the ink will part
  for (const q of k.cut.marks) { g.beginPath(); g.arc(q[0], q[1], 4 * u, 0, 7); g.fillStyle = k.cut.n ? '#f04438' : '#fff'; g.fill(); g.strokeStyle = k.cut.n ? '#fff' : '#f04438'; g.lineWidth = 1.5 * u; g.stroke(); } g.restore();
}
// ---------- the width tool: how wide a line is at each of its points ----------
// As in FontLab: every point carries a grip on either side of the ink; pulling one makes the line wider or thinner there, and the width glides on to the next point.
const evenly = s => !s.vw && s.m === 'pen' && !s.br && !s.lean && !!(s.lc || s.lj || s.al);      // painted as one even line, whatever the hand pressed
function wide(o) {                                          // from now on the widths of its points count, and its ends can differ; its look stays as it is
  delete o.no; if (o.vw) return; if (evenly(o)) { o.p = o.p.map((v, i) => i % 3 === 2 ? 1 : v); if (o.nodes) o.nodes = o.nodes.map(q => q.map((v, i) => i === 2 ? 1 : v)); } o.vw = 1;
}
function widthGrips() {
  const w = work.get(cur.id), out = [], on = chosen(), z = 7 / cssPt(); if (!w) return out;
  entries(w).forEach((e, k) => {
    const s = e.s; if (e.shape || s.closed || e.up[0]?.comp || (s.m !== 'pen' && s.m !== 'reed') || (on.size && !on.has(k))) return;
    const N = nodesOf(s, level()), p = s.p, n = p.length / 3, end = N.length - (ringed(s) ? 1 : 0); if (n < 2) return; const dir = s.m === 'reed' ? nibAngles(s) : null, f = s.wp ? profiled(s) : p; let j = 0;
    for (let i = 0; i < end; i++) {
      let d = 1e9, b = j; for (let t = j; t < n && d > .02; t++) { const h = Math.hypot(p[t * 3] - N[i][0], p[t * 3 + 1] - N[i][1]); if (h < d) { d = h; b = t; } } if (i === N.length - 1) b = n - 1; j = b;
      let v; if (dir) v = dir(b); else { const a = Math.max(0, b - 2) * 3, c = Math.min(n - 1, b + 2) * 3, x = p[c] - p[a], y = p[c + 1] - p[a + 1], l = Math.hypot(x, y) || 1; v = [-y / l, x / l]; }
      const own = evenly(s) ? 1 : p[b * 3 + 2] || .02, now = evenly(s) ? 1 : f[b * 3 + 2], h = s.no ? 0 : now * s.w / 2, cx = N[i][0] + e.x, cy = N[i][1] + e.y; for (const g of [1, -1]) out.push({ k, i, g, cx, cy, vx: v[0] * g, vy: v[1] * g, h, part: now / own, x: cx + v[0] * g * (h + z), y: cy + v[1] * g * (h + z) });
    }
  }); return out;
}
const gripAt = (a, near) => widthGrips().map(q => [Math.hypot(q.x - a[0], q.y - a[1]), q]).filter(q => q[0] < near).sort((p, q) => p[0] - q[0])[0]?.[1];
function dragWidth(a) {
  const q = live.wd, h = Math.max(.1, q.h + (a[0] - live.from0[0]) * q.vx + (a[1] - live.from0[1]) * q.vy);
  if (!live.t) { const { t, own } = editable(live.prev, [q.k]); live.t = t; live.o = own[0]; live.bare = live.o.no; wide(live.o); live.N = nodesOf(live.o, level()).map(full); work.set(cur.id, t); }
  const o = live.o, N = live.N.map(p => [...p]); if (live.bare) { o.w = Math.max(.5, Math.min(40, +(2 * h).toFixed(1))); N.forEach(p => { p[2] = 1; }); bake(o, N); return; }      // pulled out of a bare path: a stroke, even all along
  N[q.i][2] = Math.max(.02, Math.min(6, 2 * h / (o.w * q.part))); if (!q.i && ringed(o)) N.at(-1)[2] = N[0][2]; bake(o, N);
}
let gripOn = null, gripHot = null;                          // the grip last taken, and the one under the pointer: only these say their width
const sameGrip = (q, o) => !!o && q.k === o.k && q.i === o.i;
function widthDown(e, start, near) {
  if (!some(cur.id)) return; tidy(); const a = pos(e), g = gripAt(a, near * 1.4), again = tap && e.timeStamp - tap.t < 380 && Math.hypot(a[0] - tap.a[0], a[1] - tap.a[1]) * cssPt() < (start.touch ? 22 : 8), hold = k => { sel.clear(); if (k != null) sel.add(at(k, 0)); }; tap = again ? null : { t: e.timeStamp, a };
  if (g && again) { editNodes([g.k], m => { const { o, N } = m.get(g.k); if (evenly(o)) N.forEach(q => { q[2] = 1; }); wide(o); N[g.i][2] = 1; if (!g.i && ringed(o)) N.at(-1)[2] = 1; }); return; }      // twice on a grip: the width of the brush again
  gripOn = g || null; if (g) { hold(g.k); live = { ...start, from0: a, prev: get(cur.id), wd: g }; redraw(); return; }
  sel.clear(); const hit = under(a, start.touch), k = hit?.e ?? pieceAt(a, near)?.[0]; if (again && hit?.kind === 'line') { addNode(hit.e, hit.i, hit.t); gripOn = { k: hit.e, i: hit.i + 1, g: 1 }; }      // twice on the line: a new point, with grips of its own
  hold(k); const s = k != null && entries(work.get(cur.id))[k]; if (s && (s.shape || s.s.closed)) say1(tr('هذا شكل مملوء لا سُمك له. الأداة للخطوط المرسومة بالفرشاة أو بالمسار.', 'This is a filled shape, so it has no line width. The tool is for lines drawn with a brush or the pen tool.')); buttons(); redraw();
}
function paintWidth(g) {
  const u = 1 / cssPt(), w = work.get(cur.id), l = widthGrips(), ks = new Set(l.map(q => q.k)), held1 = live?.wd || (gripOn && sel.has(at(gripOn.k, 0)) ? gripOn : null); g.save(); g.setTransform(scale, 0, 0, scale, view.x, view.y); g.globalCompositeOperation = 'source-over'; g.lineJoin = g.lineCap = 'round';
  entries(w).forEach((e, k) => {                            // the line inside, with its points and handles
    if (!ks.has(k)) return; const p = e.s.p; g.beginPath(); for (let i = 0; i < p.length; i += 3) g.lineTo(p[i] + e.x, p[i + 1] + e.y); g.strokeStyle = '#fff'; g.lineWidth = 3 * u; g.stroke(); g.strokeStyle = '#1f7bff'; g.lineWidth = 1.5 * u; g.stroke();
    const N = ptsOf(e); if (few12(N)) for (const q of N) for (const d of [4, 6]) if (q[d] != null) faintHandle(g, [q[0] + e.x, q[1] + e.y], q[d], q[d + 1]);
  });
  const far = (g.canvas.width + g.canvas.height) / scale; if (live?.wd) { const q = live.wd; g.strokeStyle = '#8a92a288'; g.lineWidth = u; g.beginPath(); g.moveTo(q.cx - q.vx * far, q.cy - q.vy * far); g.lineTo(q.cx + q.vx * far, q.cy + q.vy * far); g.stroke(); }      // the way the grip runs
  for (const q of l) {
    const on = !!held1 && sameGrip(q, held1), red = on && q.g === held1.g, X = d => q.cx + q.vx * (q.h + d * u), Y = d => q.cy + q.vy * (q.h + d * u), b = 5.5 * u; g.strokeStyle = on ? '#f04438' : '#5a6272'; g.lineWidth = u; g.beginPath(); g.moveTo(q.cx, q.cy); g.lineTo(X(0), Y(0)); g.stroke();
    g.beginPath(); g.moveTo(X(1), Y(1)); g.lineTo(X(12) - q.vy * b, Y(12) + q.vx * b); g.lineTo(X(12) + q.vy * b, Y(12) - q.vx * b); g.closePath(); g.fillStyle = red ? '#f04438' : on ? '#5a6272' : '#fff'; g.fill(); g.lineWidth = 1.5 * u; g.strokeStyle = on ? '#fff' : '#12141a'; g.stroke();
    if (q.g > 0) { g.beginPath(); g.arc(q.cx, q.cy, 3.5 * u, 0, 7); g.fillStyle = on ? '#f04438' : '#fff'; g.fill(); g.strokeStyle = on ? '#fff' : '#1f7bff'; g.stroke(); }
  }
  for (const o of live?.wd ? [live.wd] : [held1, gripHot]) { const q = o && l.find(q => sameGrip(q, o) && q.g === o.g); if (!q || (o === gripHot && held1 && sameGrip(q, held1))) continue; const d = q.h + (q.h * cssPt() > 30 ? -12 : 24) * u; tagAt(g, nice(2 * q.h / unit()), q.cx + q.vx * d, q.cy + q.vy * d, 0, 0, sameGrip(q, held1) ? '#d92d20' : '#1f4fd8'); }      // in font units; inside the ink, or beyond the grip where the line is thin
  g.restore();
}

// ---------- the brush card: the nib, the width along the line and its two ends, set by hand on a picture of the brush ----------
const ONES = [1, 1, 1, 1, 1], card = el('div', { id: 'brushcard' }), handOf = path => pen.hand[path ? 'path' : 'free'], cutOr = v => v === 'round' ? v : 'butt';
const capsNow = (kind, path) => path && kind === 'pen' ? endsOf({ m: 'pen', lc: pen.lc, le: pen.le }) : handOf(path)[kind];
function setEnds(o, [a, z]) { delete o.lc; delete o.le; if (a !== (o.m === 'reed' ? 'butt' : 'round')) o.lc = a; if (z !== a) o.le = cutOr(z); }
function handSet(kind, path) {                              // what the card says, for a line about to be drawn; nothing when it was left alone
  const o = {}, wp = handOf(path).wp; if (wp) { o.wp = [...wp]; o.vw = 1; } if (kind !== 'pen' && kind !== 'reed') return o;
  const c = capsNow(kind, path), q = { m: kind }; setEnds(q, c); if (q.le || (q.lc && !(path && kind === 'pen'))) o.vw = 1; if (o.vw) { if (q.lc) o.lc = q.lc; if (q.le) o.le = q.le; } return o;
}
function cardNow() {
  if (['edit', 'move', 'width'].includes(tool)) { const s = strokeUnits()[0]?.item; return s && !s.no ? { on: true, kind: nameOf(s), a: s.a ?? 60, r: s.rn ? Math.round(s.rn * 100) : 16, wp: s.wp || ONES, ends: s.br ? null : endsOf(s) } : null; }
  const path = tool === 'path'; if (!path && tool !== 'pen' && tool !== 'reed') return null; const kind = path ? pen.path : tool === 'reed' ? 'reed' : pen.brush; if (kind === 'fill' || kind === 'none') return null;
  return { path, kind, a: pen.angle, r: pen.round, wp: handOf(path).wp || ONES, ends: kind === 'pen' || kind === 'reed' ? capsNow(kind, path) : null };
}
const CX = i => en ? 34 + 48 * i : 226 - 48 * i, nibTall = c => c.kind === 'reed' ? 112 : 0;      // the start of the line is where writing starts
function cardBar() {
  const c = cardNow(); card.hidden = !c; if (!c) return; const home = c.on ? $('strokebox') : $('reedbox').parentElement; if (card.parentElement !== home) { if (c.on) $('strokekind').after(card); else $('reedbox').before(card); }
  const top = nibTall(c), y0 = top + 34, grip = (d, x, y, body, label, now, min, max) => `<g data-d="${d}" tabindex="0" role="${d[0] === 'e' ? 'button' : 'slider'}" aria-label="${label}"${d[0] === 'e' ? ` aria-pressed="${now === 'round'}"` : ` aria-valuenow="${now}" aria-valuemin="${min}" aria-valuemax="${max}"`}><circle cx="${x}" cy="${y}" r="${d[0] === 'p' ? 20 : 16}"/>${body}</g>`, dot = (x, y) => `<circle class="dot" cx="${x}" cy="${y}" r="6"/>`; let h = '';
  if (top) {
    const t = c.a * Math.PI / 180, u = [Math.cos(t), -Math.sin(t)], ry = Math.max(2.5, 46 * c.r / 100), tip = [130 + 46 * u[0], 56 + 46 * u[1]], side = [130 - u[1] * ry, 56 + u[0] * ry];
    h += `<ellipse class="body" cx="130" cy="56" rx="46" ry="${ry}" transform="rotate(${-c.a} 130 56)"/><text x="30" y="60">${c.a}°</text><text x="230" y="60">${c.r}%</text>` + grip('r', side[0], side[1], dot(...side), tr('استدارة السن', 'Roundness of the nib'), c.r, 5, 100) + grip('a', tip[0], tip[1], dot(...tip), tr('زاوية السن', 'Angle of the nib'), c.a, 0, 179);
  }
  const f = glide([0, .25, .5, .75, 1], c.wp), at = i => [CX(i / 12), 22 * f(i / 48)], up = [], down = []; for (let i = 0; i <= 48; i++) { const [x, z] = at(i); up.push(`${x} ${(y0 - z).toFixed(2)}`); down.unshift(`${x} ${(y0 + z).toFixed(2)}`); }
  const ends = c.ends || ['round', 'round'], cap = (k, z) => ends[k] === 'round' ? `A${Math.min(14, z)} ${z} 0 0 ${en ? 1 : 0} ` : 'L';
  h += `<path class="body" d="M${up.join('L')}${cap(1, at(48)[1])}${down.join('L')}${cap(0, at(0)[1])}${up[0]}Z"/><path class="rail" d="M34 ${y0}H226"/>`;
  c.wp.forEach((v, i) => { const x = CX(i), n = Math.round(v * 100); h += `<text x="${x}" y="${y0 + 42}">${n}%</text>` + grip('p' + i, x, y0 - 22 * v, dot(x, y0 - 22 * v), tr(`السُّمك عند ${i * 25}% من الخط`, `Width at ${i * 25}% of the line`), n, 2, 100); });
  if (c.ends) c.ends.forEach((v, i) => { const x = CX(i ? 4.45 : -.45); h += grip('e' + i, x, y0, v === 'round' ? dot(x, y0) : `<rect class="cutend" x="${x - 5}" y="${y0 - 5}" width="10" height="10"/>`, (i ? tr('نهاية الخط مدوّرة', 'Round end') : tr('بداية الخط مدوّرة', 'Round start')), v); });
  h += `<text x="${CX(-.45)}" y="${y0 - 17}">${tr('بداية', 'Start')}</text>`; h = `<svg viewBox="0 0 260 ${y0 + 48}" role="group" aria-label="${tr('شكل الفرشاة', 'Shape of the brush')}">${h}</svg>`;
  if (card.was === h) return; card.was = h; const k = card.contains(document.activeElement) && document.activeElement.dataset.d; card.innerHTML = h; if (k) card.querySelector(`[data-d=${k}]`)?.focus({ preventScroll: true });
}
let layTry = null;
function layLive(done) {                                    // the last path follows while the card is dragged, and it all makes one step in undo
  if (!layTry) { const w = work.get(cur.id); if (tool !== 'path' || draft || laid?.id !== cur.id || !w?.strokes.includes(laid.item)) { if (draft) redraw(); return; } layTry = { w, item: laid.item }; }
  const { w, item } = layTry; if (done) { layTry = null; work.set(cur.id, w); relay(); return; } const now = pathItem(laid.N, laid.ring, undefined, laid.tex); work.set(cur.id, { ...w, strokes: w.strokes.map(s => s === item ? now : s) }); redraw();
}
function cardSet(d, v, done) {
  const c = cardNow(), i = +d[1]; if (!c) return; const steps = l => { const q = [...(l || ONES)]; q[i] = v; return q.every(x => x === 1) ? null : q; };
  if (c.on) {
    strokeEdit(o => {
      if (d === 'a') { if (o.m === 'reed') { o.a = v; delete o.turn; } } else if (d === 'r') { if (o.m === 'reed') { if (v === 16) delete o.rn; else o.rn = v / 100; } }
      else if (d[0] === 'p') { const q = steps(o.wp); wide(o); if (q) o.wp = q; else delete o.wp; } else if (!o.br) { const q = endsOf(o); wide(o); q[i] = v; setEnds(o, q); }
    }); if (done) strokeDone(); cardBar(); return;
  }
  const own = handOf(c.path); if (d === 'a') pen.angle = v; else if (d === 'r') pen.round = v; else if (d[0] === 'p') own.wp = steps(own.wp); else { const q = [...c.ends]; q[i] = v; if (c.path && c.kind === 'pen') { pen.lc = q[0]; pen.le = q[1] === q[0] ? null : cutOr(q[1]); } else own[c.kind] = q; }
  savePen(); nibInfo(); pathBar(); layLive(done);
}
{
  let hold = null, last = null; const value = e => {
    const c = cardNow(), r = card.firstChild.getBoundingClientRect(), k = 260 / r.width, x = (e.clientX - r.left) * k, y = (e.clientY - r.top) * k; if (hold[0] === 'p') return Math.max(2, Math.min(100, Math.round((nibTall(c) + 34 - y) / 22 * 100))) / 100;
    const dx = x - 130, dy = 56 - y; if (hold === 'a') return Math.round((Math.atan2(dy, dx) * 180 / Math.PI + 360) % 180) % 180; const t = c.a * Math.PI / 180; return Math.max(5, Math.min(100, Math.round(Math.abs(dx * Math.sin(t) - dy * Math.cos(t)) / 46 * 100)));
  }, flip = d => cardSet(d, cardNow().ends[+d[1]] === 'round' ? 'butt' : 'round', true);
  on(card, 'pointerdown', e => { const d = e.target.closest('[data-d]')?.dataset.d; if (!d || e.button || hold) return; e.preventDefault(); if (d[0] === 'e') { flip(d); return; } hold = d; last = null; card.setPointerCapture(e.pointerId); });
  on(card, 'pointermove', e => { if (!hold) return; const v = value(e); if (v !== last) cardSet(hold, last = v, false); });
  for (const t of ['pointerup', 'pointercancel']) on(card, t, () => { const d = hold, v = last; hold = last = null; if (d && v != null) cardSet(d, v, true); });
  on(card, 'keydown', e => {
    const g = e.target.closest('[data-d]'), d = g?.dataset.d; if (!d) return; if (d[0] === 'e') { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); flip(d); } return; }
    const s = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]; if (!s) return; e.preventDefault(); e.stopPropagation(); const now = +g.getAttribute('aria-valuenow'), v = Math.max(+g.getAttribute('aria-valuemin'), Math.min(+g.getAttribute('aria-valuemax'), now + s * (e.shiftKey ? 10 : d[0] === 'p' ? 5 : 1))); cardSet(d, d[0] === 'p' ? v / 100 : v, true);
  });
}

// ---------- coordinates ----------
// In font units, as font editors count them: up from the baseline, and sideways from the middle of the board, where the small crosses are measured from too.
const upk = () => gaps.upm / 1000, shown = v => Math.round(v * upk()), unit = () => T.S / upk();      // all is kept with 1000 units to the em; shown: such a number as the person counts it; unit: one of their units in points
const toX = x => (x - cur.w / 2) / unit(), toY = y => (cur.base - y) / unit(), nice = v => String(+v.toFixed(1) || 0).replace('-', '\u2212');
const growBox = (b, q) => b ? [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[2]), Math.max(b[3], q[3])] : q;
const boxOfAll = (all, ids) => ids.reduce((b, i) => { const e = all[i], q = e && boxOfEntry(e); return q ? growBox(b, [q[0] + e.x, q[1] + e.y, q[2] + e.x, q[3] + e.y]) : b; }, null);
const movable = all => picked.size ? [...picked] : all.map((_, i) => i);                      // with nothing chosen, the numbers speak of the whole letter
function numFrame() {                                       // what the numbers describe: the chosen points, the chosen pieces or the letter
  if (!some(cur.id)) return null; const all = entries(work.get(cur.id)); if (tool === 'move') return boxOfAll(all, movable(all)); if (tool !== 'edit' || !sel.size) return null;
  let b = null; for (const [k, l] of chosen()) { const e = all[k], N = e && nodesOf(e.s, level()); for (const i of l) if (N?.[i]) { const x = N[i][0] + e.x, y = N[i][1] + e.y; b = growBox(b, [x, y, x, y]); } } return b;
}
const refAt = b => [b[0] + (b[2] - b[0]) * (pen.ref % 3) / 2, b[1] + (b[3] - b[1]) * Math.floor(pen.ref / 3) / 2];
const NUMS = ['nx', 'ny', 'nw', 'nh', 'na'];
function numBar(force) {
  hudSoon(); const b = numFrame(); $('numbox').hidden = !b; if (!b) return; const dots = tool === 'edit', [x, y] = refAt(b), v = [toX(x), toY(y), (b[2] - b[0]) / unit(), (b[3] - b[1]) / unit(), 0];
  NUMS.forEach((k, i) => { if (force || document.activeElement !== $(k) || $(k).value === $(k).was) $(k).value = $(k).was = nice(v[i]); });
  $('numhead').textContent = dots ? sel.size === 1 ? tr('موضع النقطة', 'Point position') : tr('موضع النقاط المحددة', 'Position of the chosen points') : picked.size ? tr('موضع المحدد وأبعاده', 'Position and size of the selection') : tr('موضع الحرف كله وأبعاده', 'Position and size of the whole letter');
  $('numhead').hidden = dots || !!picked.size; $('numbox').setAttribute('aria-label', $('numhead').textContent);      // the line above already says what is chosen
  for (const q of $('numbox').querySelectorAll('.wh')) q.hidden = dots; $('ref').hidden = dots && sel.size === 1; $('nlock').setAttribute('aria-pressed', pen.lock);
  [...$('ref').children].forEach((q, i) => q.setAttribute('aria-pressed', i === pen.ref)); if (document.activeElement !== $('nstep')) $('nstep').value = pen.step;
}
function readNum(t) {                                       // a number in either kind of digits, or a small sum: 120+15, 300/2. null when it is neither
  t = t.replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 0x6f0).replace(/[٫,،]/g, '.').replace(/[−–ـ]/g, '-').replace(/×/g, '*').replace(/÷/g, '/').replace(/[\s\u200e\u200f\u061c]/g, '');
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+))(?:([-+*/])(\d+\.?\d*|\.\d+))?$/.exec(t); if (!m) return null; const a = +m[1], b = +m[3], v = !m[2] ? a : m[2] === '+' ? a + b : m[2] === '-' ? a - b : m[2] === '*' ? a * b : a / b; return Number.isFinite(v) ? v : null;
}
function carry(dx, dy) {                                    // the chosen points or pieces, or the whole letter, by an exact distance; never out of reach of the board
  const b = numFrame(); if (!b) return; const keep = (d, lo, hi, end) => Math.max(Math.min(0, -FAR - lo), Math.min(Math.max(0, end + FAR - hi), d)); dx = keep(dx, b[0], b[2], cur.w); dy = keep(dy, b[1], b[3], T.h); if (!dx && !dy) return;
  if (tool === 'edit') nudge(dx, dy); else { const w = tidy(), ids = movable(entries(w)), alone = dotsAlone(ids), m = startMove(w, ids); m.go(dx, dy); alone?.([dx, dy]); commit(w, m.t); }
}
function resizeTo(W, H) {                                   // in points; null leaves that side to the lock. A line's own width counts in the box, so the size is closed in on
  const w = tidy(), all = entries(w), ids = unitsOf(all, new Set(movable(all))).flatMap(u => u.idx), b = boxOfAll(all, ids); if (!b) return; const { t, own } = editable(w, ids), from = own.map(o => ({ p: o.p, nodes: o.nodes, w: o.w })), w0 = b[2] - b[0], h0 = b[3] - b[1];
  const dotty = own.every(o => o.p.length < 6 || o.p.every((v, i) => i % 3 === 2 || Math.abs(v - o.p[i % 3]) < .05)), one = pen.lock || dotty, lim = (v, m) => Math.max(T.S, Math.min(m + FAR, v)); W = W && lim(W, cur.w); H = H && lim(H, T.h); const [ax, ay] = refAt(b); let fx = 1, fy = 1, q = b;
  const put = () => { own.forEach((o, i) => { Object.assign(o, from[i]); resize(o, fx, fy, ax - all[ids[i]].x, ay - all[ids[i]].y); }); q = own.reduce((r, o, i) => { const e = all[ids[i]], c = boxOfEntry({ s: o }); return growBox(r, [c[0] + e.x, c[1] + e.y, c[2] + e.x, c[3] + e.y]); }, null); }, ok = f => Math.max(.02, Math.min(50, f));
  for (let n = 0; n < 24; n++) { if (one) fx = fy = ok(fx * (W ? W / (q[2] - q[0]) : H / (q[3] - q[1]))); else { fx = ok(fx * (W || w0) / (q[2] - q[0])); fy = ok(fy * (H || h0) / (q[3] - q[1])); } put(); }
  const [rx, ry] = refAt(q); own.forEach(o => shifted(o, { p: o.p, nodes: o.nodes }, ax - rx, ay - ry)); commit(w, t);
}
function numSet(k) {
  const q = $(k), v = readNum(q.value), b = numFrame(); if (v == null || !b || q.value === q.was) { numBar(true); return; } const [x, y] = refAt(b);
  if (k === 'nx') carry(v * unit() + cur.w / 2 - x, 0); else if (k === 'ny') carry(0, cur.base - v * unit() - y); else if (k === 'na') { if (v % 360) turnPieces(-v, true); } else if (v > 0) resizeTo(k === 'nw' ? v * unit() : null, k === 'nh' ? v * unit() : null); numBar(true);
}
for (const k of NUMS) {
  on($(k), 'change', () => numSet(k)); on($(k), 'focus', () => $(k).select());
  on($(k), 'keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); numSet(k); $(k).select(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); $(k).value = $(k).was; $('ink').focus({ preventScroll: true }); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { const v = readNum($(k).value); if (v == null) return; e.preventDefault(); $(k).value = nice(v + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)); numSet(k); }
  });
}
on($('nstep'), 'change', () => { const v = readNum($('nstep').value); if (v > 0) { pen.step = Math.max(.1, Math.min(1000, +v.toFixed(1))); savePen(); } $('nstep').value = pen.step; });
on($('nstep'), 'keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('nstep').blur(); $('ink').focus({ preventScroll: true }); } });
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
function arrowKey(e, key = e.key) { const [x, y] = ARROWS[key], d = pen.step * unit() * (e.shiftKey ? 10 : 1); carry(x * d, y * d); }
for (const [id, key] of [['nleft', 'ArrowLeft'], ['nright', 'ArrowRight'], ['nup', 'ArrowUp'], ['ndown', 'ArrowDown']]) on($(id), 'click', e => arrowKey(e, key));
on($('nlock'), 'click', () => { pen.lock = !pen.lock; savePen(); numBar(); });
{ const v = [tr('أعلى', 'Top'), tr('وسط', 'Middle'), tr('أسفل', 'Bottom')], h = [tr('يسار', 'left'), tr('منتصف', 'centre'), tr('يمين', 'right')];
  for (let i = 0; i < 9; i++) { const b = el('button', { title: `${v[i / 3 | 0]} ${h[i % 3]}` }); b.setAttribute('aria-label', b.title); on(b, 'click', () => { pen.ref = i; savePen(); numBar(); }); $('ref').append(b); } }
// The chip on the board: where the pointer is, or where the thing being carried is and how far it has gone
let hudFrame = 0, hudHot = null; const hudSoon = () => { if (!hudFrame) hudFrame = requestAnimationFrame(() => { hudFrame = 0; hud(); }); };
function hud() {
  const h = $('hud'), e = hudHot; h.hidden = !pen.coords || !e; if (h.hidden) return; const a = pos(e), say = (...l) => h.replaceChildren(...l.map(([k, v]) => el('span', {}, el('b', { textContent: k }), v))), xy = p => [['X', nice(toX(p[0]))], ['Y', nice(toY(p[1]))]];
  const b = live?.t && !live.jh ? numFrame() : null;
  if (b && live.sc) { if (live.sc.h.turn) say(['\u2220', nice(-live.sc.deg) + '°']); else say(['W', nice((b[2] - b[0]) / unit())], ['H', nice((b[3] - b[1]) / unit())]); numBar(); cancelAnimationFrame(hudFrame); hudFrame = 0; return; }
  if (b && (live.go || live.edit?.kind === 'node')) { const p = refAt(b), o = live.hud0 ||= (() => { const keep = work.get(cur.id); work.set(cur.id, live.prev); const q = refAt(numFrame()); work.set(cur.id, keep); return q; })(); say(...xy(p), ['\u0394', `${nice((p[0] - o[0]) / unit())}, ${nice((o[1] - p[1]) / unit())}`]); numBar(); cancelAnimationFrame(hudFrame); hudFrame = 0; return; }
  const last = tool === 'path' && draft?.id === cur.id && !live && draft.N.at(-1), p = last && draft.hover || a; if (!last) { say(...xy(p)); return; }
  const dx = p[0] - last[0], dy = last[1] - p[1]; say(...xy(p), ['L', nice(Math.hypot(dx, dy) / unit())], ['\u2220', nice(Math.atan2(dy, dx) * 180 / Math.PI) + '°']);      // how long the next piece of the path is, and its angle
}
for (const t of ['pointermove', 'pointerdown']) on($('ink'), t, e => { if (live?.s && e.pointerType !== 'mouse') { if (hudHot) { hudHot = null; hudSoon(); } return; } hudHot = { clientX: e.clientX, clientY: e.clientY }; hudSoon(); }, { passive: true });
for (const t of ['pointerleave', 'pointerup', 'pointercancel']) on($('ink'), t, e => { if (t === 'pointerleave' ? !live : e.pointerType !== 'mouse') hudHot = null; hudSoon(); });

// ---------- drawing board ----------
let left = null; try { left = sessionStorage.getItem('khat-at'); sessionStorage.removeItem('khat-at'); } catch { /* storage is off */ }
let cur = byId.get(left) || T.cells.find(c => c.t === 'ب'), group = 'letter', scale = 1, tool = 'pen', live = null;
const gG = $('guide').getContext('2d'), gI = $('ink').getContext('2d');
// The board is an open space around the model letter: zoomed and moved freely, drawn on anywhere, and redrawn sharp at every size
const view = { z: 1, x: 0, y: 0, free: false }; let base = 1, zoomFrame = 0;                // x, y: where the sheet's corner is, in canvas pixels; free: not resting in the middle
const rest = () => [($('ink').width - cur.w * base) / 2, ($('ink').height - T.h * base) / 2];
function repaint() { if (!zoomFrame) zoomFrame = requestAnimationFrame(() => { zoomFrame = 0; paintGuide(gG, scale, cur, false, view); redraw(); }); }
function place(x, y) {                                      // the middle of the board stays within the space that can be drawn on
  const c = $('ink'), X = c.width / 2, Y = c.height / 2, f = FAR * scale; view.x = Math.min(X + f, Math.max(X - f - cur.w * scale, x)); view.y = Math.min(Y + f, Math.max(Y - f - T.h * scale, y));
  const [a, b] = rest(); view.free = view.z !== 1 || Math.hypot(view.x - a, view.y - b) > 1; $('zoom').hidden = !view.free; $('zoom').firstChild.textContent = Math.round(view.z * 100) + '%'; repaint();
}
const zoomIn = z => Math.max(.4, Math.min(8, z)), near1 = z => Math.abs(z - 1) < .04 ? 1 : z;
function zoomTo(z, px, py, qx = px, qy = py, from = view) { // the spot of the sheet at (px, py) in the 'from' view goes to (qx, qy); all in canvas pixels
  z = zoomIn(z); const k = z / from.z, x = qx - (px - from.x) * k, y = qy - (py - from.y) * k; view.z = z; scale = base * z; place(x, y);
}
let glideZ = null;                                          // the zoom under way: { aim, x, y, t, z }
function wheelZoom(by, x, y) {                              // the board glides to the new size, and turns of the wheel add up on the way
  const on = glideZ?.z === view.z; if (!on) { cancelAnimationFrame(glideZ?.f); glideZ = { aim: view.z, z: view.z, t: performance.now() }; } const o = glideZ; o.aim = zoomIn(o.aim * Math.exp(by)); o.x = x; o.y = y; if (on && o.f) return;
  o.f = requestAnimationFrame(function go(t) {
    if (glideZ !== o || o.z !== view.z) return; const to = near1(o.aim), k = 1 - Math.exp(-Math.max(8, Math.min(34, t - o.t)) / 55), z = view.z * (to / view.z) ** k; o.t = t; const end = Math.abs(z / to - 1) < .003; zoomTo(end ? to : z, o.x, o.y); o.z = view.z; o.f = end ? 0 : requestAnimationFrame(go);
  }); o.t = performance.now();
}
function home() { view.z = 1; scale = base; place(...rest()); }
function onCanvas(x, y) { const r = $('ink').getBoundingClientRect(), k = $('ink').width / r.width; return [(x - r.left) * k, (y - r.top) * k]; }
on($('zoom'), 'click', home);
// Holding the mouse wheel down, or the space bar with the left button, carries the sheet about
let pan = null, space = false; const hold = () => { $('paper').classList.toggle('pan', !!pan || space); $('paper').classList.toggle('drag', !!pan); };
on($('paper'), 'pointerdown', e => {
  if (e.pointerType !== 'mouse' || live || pan || !(e.button === 1 || (space && !e.button)) || e.target.closest('button')) return; e.preventDefault(); e.stopPropagation();
  pan = { id: e.pointerId, at: onCanvas(e.clientX, e.clientY), x: view.x, y: view.y }; try { $('paper').setPointerCapture(e.pointerId); } catch { /* synthetic event */ } $('tip').hidden = true; hold();
}, true);
on($('paper'), 'pointermove', e => { if (!pan || e.pointerId !== pan.id) return; e.stopPropagation(); const [x, y] = onCanvas(e.clientX, e.clientY); place(pan.x + x - pan.at[0], pan.y + y - pan.at[1]); }, true);
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) on($('paper'), t, e => { if (!pan || e.pointerId !== pan.id) return; e.stopPropagation(); pan = null; hold(); }, true);
on($('paper'), 'mousedown', e => { if (e.button === 1) e.preventDefault(); }); on($('paper'), 'auxclick', e => { if (e.button === 1) e.preventDefault(); });      // no scroll wheel mark from the browser
let clicked = false; on(document, 'pointerdown', () => { clicked = true; }, true); on(document, 'keydown', e => { if (e.key === 'Tab') clicked = false; }, true);      // reached with Tab, a button keeps the space bar
on(document, 'keydown', e => { if (e.code !== 'Space' || !(e.target === document.body || e.target === $('ink') || clicked && e.target.tagName === 'BUTTON')) return; e.preventDefault(); if (live?.path) live.hold = true; if (!space && !live) { space = true; hold(); peeking(true); } });      // a button clicked by mouse keeps the focus, not the space bar
on(document, 'keyup', e => { if (e.code === 'Space' && live) live.hold = false; if (e.code === 'Space' && space) { e.preventDefault(); space = false; hold(); peeking(false); } }); on(window, 'blur', () => { peeking(false); if (space || pan) { space = false; pan = null; hold(); } });
on($('paper'), 'wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const [x, y] = onCanvas(e.clientX, e.clientY); wheelZoom(Math.max(-.16, Math.min(.16, -e.deltaY * (e.deltaMode ? .05 : .01))), x, y); }, { passive: false });      // trackpad pinch, or Ctrl and the wheel: a notch of a mouse is a hundred pixels at once, so one event goes no further than about a sixth
function fit() {
  const b = $('paper'); b.style.aspectRatio = `${cur.w}/${T.h}`;
  const r = b.getBoundingClientRect(), css = Math.min(r.width / cur.w, r.height / T.h), k = dense(), old = $('ink'), mid = [(old.width / 2 - view.x) / scale, (old.height / 2 - view.y) / scale]; base = css * k * (cur.zoom || 1); scale = base * view.z;
  for (const c of [$('guide'), $('ink')]) { c.width = Math.round(r.width * k); c.height = Math.round(r.height * k); c.style.width = r.width + 'px'; c.style.height = r.height + 'px'; }
  if (view.free) place(old.width / 2 - mid[0] * scale, old.height / 2 - mid[1] * scale); else home();
  guided = has(cur.id); paintGuide(gG, scale, cur, false, view); redraw(); buttons();
}
function buttons() {
  if (odd && !work.get(cur.id)?.strokes.includes(odd.s)) warn(null);                // the stroke was undone or cleared
  nodeBar(); pieceBar(); pathBar(); const w = work.get(cur.id); $('cform').textContent = pending(cur) ? sub(cur) + (lacks(cur) ? tr('، ينقصه: ', ', missing: ') + lacks(cur) : tr('، ارسم بقيته لإكماله', ', draw the rest to finish it')) : sub(cur); histBar(); $('clear').disabled = !draft && !some(cur.id); simpInfo(); joinInfo(); sources(); ownBar(); syncBar(); layerBar(); }
function show(c, focus) {
  settle(); if (c !== cur) acts.mode = acts.touch && clip && clip.id !== c.id ? 'offer' : null;   $('fewtext').hidden = true; if (c !== cur) { view.z = 1; view.free = false; } if (c !== cur) { endPath(false); laid = null; pathHot = null; warn(null); sel.clear(); picked.clear(); }
  if (c.k === 'dots' && cur.k !== 'dots') dotsFrom = cur; if (!wanted(c)) { pen.langs = [...pen.langs, c.langs[0]]; savePen(); }
  cur = c; $('cname').textContent = title(c); $('letterbtn').disabled = formsOf(c).length < 2 && !siblings(c).length;
  if (group !== sect(c)) { group = sect(c); tabs(); tiles(); } else document.querySelectorAll('.tile').forEach(t => t.setAttribute('aria-current', t.dataset.id === c.id));
  photoOpen(); fit(); edgeInfo(); liveText(); letterInfo(); if (focus) setPage('draw');
}
// ---------- the screens ----------
// One page in three states: simple, one letter at a time with four tools; all the tools, everything in its place; and full screen, where the whole window is the board and the tools float.
let nowPage = 'draw', sideOff = false; try { sideOff = !!localStorage.getItem('khat-noside'); } catch { /* storage is off */ }
const small = matchMedia('(max-width:900px),(max-height:500px)'), LAND = '(max-height:500px) and (orientation:landscape),(max-width:900px) and (max-height:640px) and (orientation:landscape)', land = matchMedia(LAND), phone = matchMedia('(max-width:599px) and (orientation:portrait),' + LAND), isEasy = () => !pen.alltools;
function layout() {
  const easy = isEasy(), full = !easy && !!pen.full && nowPage === 'draw' && !phone.matches, B = document.body.classList; flyShut(); B.toggle('easy', easy); B.toggle('full', full); B.toggle('noside', !easy && (full || small.matches || sideOff)); $('full').setAttribute('aria-pressed', full);
  if (easy && !['pen', 'reed', 'erase'].includes(tool)) setTool('pen'); if (paneNow !== 'tool' && (easy || noSide())) pane('tool');
  $('alltools').setAttribute('aria-pressed', !easy); $('alltools').textContent = easy ? tr('كل الأدوات', 'All tools') : tr('الوضع البسيط', 'Simple mode');
  if ((full && !small.matches) || (land.matches && !easy && nowPage === 'draw')) { $('hstart').append($('letterbtn')); $('hbar').prepend($('hist'), $('win')); } else { const cap = document.querySelector('.cap'); cap.prepend($('letterbtn')); cap.append($('hist'), $('win')); }
  if (full || (small.matches && !easy)) $('moremenu').prepend($('alltools')); else $('filebtn').before($('alltools'));      // a phone and the full screen have no room for it in the bar
  $('side').setAttribute('aria-pressed', sideOff); $('side').title = $('side').ariaLabel = sideOff ? tr('أظهر القائمة (Tab)', 'Show the panel (Tab)') : tr('أخفِ القائمة لتتسع اللوحة (Tab)', 'Hide the panel for a bigger board (Tab)');
  if (nowPage !== 'draw') $('hbar').prepend($('hist'));      // what is done on the other screens is undone there
  seatTiles(); fit(); liveFit(); optsShow();
}
function seatTiles() { const to = nowPage === 'draw' && !document.body.classList.contains('full') && !isEasy() ? $('strip') : $('tilehome'); if ($('tiles').parentElement !== to) to.append($('tiles')); tileInSight(); }      // the same tiles are the strip under the board and the page of letters
function tileInSight() {
  const t = $('tiles').querySelector('[aria-current=true]'), s = $('strip'); if (!t || document.body.dataset.page === 'try') return;
  if (nowPage === 'letters') t.scrollIntoView({ block: 'center', behavior: 'instant' }); else if (s.contains(t)) { const r = t.getBoundingClientRect(), b = s.getBoundingClientRect(); const m = Math.min(70, b.width / 4), d = Math.min(0, r.left - b.left - m) || Math.max(0, r.right - b.right + m); if (d) s.scrollBy({ left: d }); }      // it moves only when the chosen one nears an end, so the mark walks from letter to letter
}
{ const s = $('strip'); let d = null;                       // pulled with the mouse, or turned with the wheel; fingers and pens scroll it by themselves
  on(s, 'pointerdown', e => { d = e.pointerType === 'mouse' && !e.button ? { x: e.clientX, at: s.scrollLeft } : null; });
  on(s, 'pointermove', e => { if (!d || !e.buttons) { d = null; return; } const x = e.clientX - d.x; if (!d.go) { if (Math.abs(x) < 6) return; d.go = true; s.classList.add('pulled'); try { s.setPointerCapture(e.pointerId); } catch { /* synthetic event */ } } s.scrollLeft = d.at - x; });
  for (const t of ['pointerup', 'pointercancel']) on(s, t, () => { d = null; setTimeout(() => s.classList.remove('pulled')); });
  s.addEventListener('click', e => { if (s.classList.contains('pulled')) { e.stopPropagation(); e.preventDefault(); } }, true);
  s.addEventListener('wheel', e => { if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return; e.preventDefault(); s.scrollLeft += e.deltaY * (e.deltaMode ? 30 : 1) * (document.documentElement.dir === 'ltr' ? 1 : -1); }, { passive: false });
}
function setPage(v) {
  if (picking && v !== 'letters') pickMode(false); if (nowPage !== v) flyShut(); nowPage = v; if (v !== 'draw') $('totext').hidden = true; document.body.dataset.page = v; for (const b of $('steps').children) if (b.dataset.v === v) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  scrollTo({ top: 0, behavior: 'instant' }); layout(); if (v !== 'try') return;
  const any = T.cells.some(ready); $('trytext').textContent = any ? tr('أجهّز خطك…', 'Getting your font ready…') : tr('ارسم حرفًا واحدًا على الأقل، ثم جرّب خطك هنا.', 'Draw at least one letter, then try your font here.'); $('trydraw').hidden = any; if (!$('result').hidden) grow(); else if (any) make(true).then(() => { if ($('result').hidden && !making) { $('trytext').textContent = tr('لم يكتمل الخط بعد. ارسم حرفًا واضحًا ثم جرّب مرة أخرى.', 'The font is not ready yet. Draw a clear letter, then try again.'); $('trydraw').hidden = false; } });
}
function letterInfo() {                                     // what the one-letter-at-a-time layout says beside the board
  const l = cur.k === 'dots' ? dotCells() : T.cells.filter(c => sect(c) === sect(cur) && wanted(c)); $('gnum').textContent = tr(`الشكل ${l.indexOf(cur) + 1} من ${l.length}`, `Glyph ${l.indexOf(cur) + 1} of ${l.length}`); $('gname').textContent = title(cur);
  $('gsub').textContent = [sub(cur), tr('ارسم فوق الحرف الرمادي أو بطريقتك.', 'Draw over the grey letter, or your own way.')].filter(Boolean).join('. '); tileInSight();
}
function sidePanel(hide) { if (document.body.classList.contains('full') || isEasy() || small.matches) return; sideOff = hide; try { localStorage.setItem('khat-noside', hide ? '1' : ''); } catch { /* private mode */ } layout(); if (hide) say1(tr('اضغط مطولًا على أداة لترى خصائصها.', 'Press and hold a tool to see its settings.')); }
on($('side'), 'click', () => sidePanel(!sideOff));
function fullscreen(v) { if (isEasy() || nowPage !== 'draw' || v === !!pen.full) return; pen.full = v; savePen(); layout(); }
on($('ink'), 'keydown', () => $('ink').classList.remove('hand')); on($('steps'), 'click', e => { const v = e.target.closest('[data-v]')?.dataset.v; if (v) setPage(v); }); on(document.querySelector('.brand'), 'click', e => { e.preventDefault(); setPage('draw'); }); on($('allbtn'), 'click', () => setPage('letters')); on($('trydraw'), 'click', () => setPage('draw'));
on($('alltools'), 'click', () => { $('moremenu').hidePopover(); pen.alltools = !pen.alltools; savePen(); layout(); }); for (const q of [small, land, phone]) on(q, 'change', () => layout());
on($('helpbtn'), 'click', () => { $('moremenu').hidePopover(); setPage('help'); }); for (const b of $('moremenu').querySelectorAll('[data-menu]')) on(b, 'click', () => { $('moremenu').hidePopover(); $(b.dataset.menu).showPopover(); });
on($('letterrows'), 'click', e => { const k = e.target.closest('[data-pane]')?.dataset.pane; if (k) pane(k); }); on($('paneback'), 'click', () => pane('tool'));
on($('bulkbtn'), 'click', () => { if (isEasy()) { pen.alltools = true; savePen(); layout(); } setPage('draw'); setTool('pen'); $('fewfold').open = true; if (noSide()) flyOpen('pen'); $('thickbox').scrollIntoView({ block: 'nearest' }); });      // their effect shows on the board before it is applied, so they live beside it
for (const id of ['brushes', 'pathkind', 'strokekind']) on($(id), 'click', e => { const b = e.target.closest('[data-k]'); if (!b) return; const open = b.getAttribute('aria-pressed') === 'true' && !$(id).classList.contains('open'); $(id).classList.toggle('open', open); for (const k of $(id).children) k.setAttribute('aria-expanded', open); }, true);      // folded to the brush in hand; pressing it shows the others
const step = d => { if (cur.k === 'dots') { const l = dotCells(); show(l[l.indexOf(cur) + d] || dotsFrom || T.cells[0]); return; } let i = T.cells.indexOf(cur) + d; while (T.cells[i] && !wanted(T.cells[i])) i += d; if (T.cells[i]) show(T.cells[i]); };
function touched(id) { const t = document.querySelector(`.tile[data-id="${CSS.escape(id)}"]`); traced.delete(id); if (has(id)) stale.add(id); else { widths.delete(id); kept.delete(id); store.keep('#t:' + id, null); } store.put(id); if (t && byId.has(id)) thumb(t); feedSoon(id); measureSoon(); versions.set(id, (versions.get(id) || 0) + 1); freshSoon(); }
const versions = new Map();                                 // how often each drawing changed
function changed() { clearTimeout(settleTimer); settling = null; if (guided !== has(cur.id)) { guided = has(cur.id); paintGuide(gG, scale, cur, false, view); } syncSoon(cur.id); touched(cur.id); redraw(); buttons(); count(); }
const pos = e => {
  const r = live ? live.rect ||= $('ink').getBoundingClientRect() : $('ink').getBoundingClientRect(); let f = pen.pressure && e.pointerType === 'pen' && tool !== 'erase' ? .35 + 1.1 * Math.max(.05, e.pressure) : 1;
  const lim = (v, m) => +Math.max(-FAR, Math.min(m + FAR, v)).toFixed(2);
  return [lim(((e.clientX - r.left) * $('ink').width / r.width - view.x) / scale, cur.w), lim(((e.clientY - r.top) * $('ink').height / r.height - view.y) / scale, T.h), +f.toFixed(2)];
};
// Pen options. Pressure only comes from real pens (Apple Pencil, Wacom, S Pen); mouse and finger report none.
const pen = { v: 3, few: false, pressure: true, tilt: true, angle: 60, round: 16, steady: 2, rub: 10, rubs: 'ink', cuts: 'ink', slack: .5, path: 'pen', brush: 'pen', base: false, sync: true, preview: true, langs: [], only: null, exact: false, tint: true, nums: true, dots: true, edges: true, anchors: false, ratio: true, coords: true, guides: true, tkeys: true, step: 5, ref: 4, lock: true, flypin: false, liveh: 64, livebig: 220, jpop: true, jmin: false, jbox: null, folds: {}, le: null, hand: { path: { wp: null, reed: ['butt', 'butt'] }, free: { wp: null, pen: ['round', 'round'], reed: ['butt', 'butt'] } } };      // only: draw with the pen alone; null until a pen is seen
try { const old = JSON.parse(localStorage.getItem('khat-pen') || '{}'); if (!(old.v >= 2)) delete old.tilt; if (old.v !== 3) { delete old.few; delete old.base; delete old.exact; old.v = 3; } if (old.whole) old.rubs = 'piece'; delete old.whole; Object.assign(pen, old); } catch { /* storage is off */ }      // tilt used to be off unless asked for; since 3 nothing touches a line once it is drawn unless asked to
const savePen = () => { try { localStorage.setItem('khat-pen', JSON.stringify(pen)); } catch { /* storage is off */ } };
// Stabiliser: the ink is pulled by a short string, so tremor inside its length never shows, then eased a little.
function steady(a, end) {
  const o = live.soft, L = pen.steady * .5, R = pen.steady * .28; if (!o || !L) { live.soft = { at: a, raw: a }; return [a]; }
  const pull = k => { o.at = o.at.map((v, i) => v + (a[i] - v) * k); return o.at.map(v => +v.toFixed(2)); };
  if (end) { const left = Math.hypot(a[0] - o.at[0], a[1] - o.at[1]), n = Math.ceil(left / .8); return Array.from({ length: n }, (_, i) => pull(1 / (n - i))); }
  const d = Math.hypot(a[0] - o.raw[0], a[1] - o.raw[1]), far = Math.hypot(a[0] - o.at[0], a[1] - o.at[1]); o.raw = a;
  return far <= R ? [] : [pull((far - R) / far * (1 - Math.exp(-d / L)))];
}
// Tilt reaches a page in different ways. Safari may leave it out of some pointer events and give it only in touch events, so each source of the same
// moment is read, and one that claims the pen is nearly upright is not believed while another says it leans. A reading from before is never used: Safari
// says nothing of a pen held above the glass, and the last lean would look like a tip that is stuck.
let hand = null, parent = null;                             // last tilt seen in a touch event; the event that holds the coalesced ones
function lean(e) {                                          // how far the pen stands up, where it points and how it is rolled, in radians
  const now = e.timeStamp ?? performance.now(), l = [], fresh = parent && parent !== e && Math.abs(parent.timeStamp - now) < 120, roll = (e.twist || (fresh && parent.twist) || 0) * Math.PI / 180;
  for (const q of fresh ? [e, parent] : [e]) {
    if (q.altitudeAngle > 0 && q.altitudeAngle < 1.55) l.push({ up: q.altitudeAngle, to: q.azimuthAngle || 0, fine: true });
    if (q.tiltX || q.tiltY) { const x = Math.tan(q.tiltX * Math.PI / 180), y = Math.tan(q.tiltY * Math.PI / 180); l.push({ up: Math.atan(1 / Math.hypot(x, y)), to: Math.atan2(y, x) }); }
  }
  if (hand && Math.abs(hand.t - now) < 120) l.push(hand); const a = l.reduce((a, b) => b.up < a.up - .1 ? b : a, l[0] || { up: Math.PI / 2, to: 0 }); return { up: a.up, to: a.to, roll, fine: a.fine };
}
for (const t of ['touchstart', 'touchmove']) on($('ink'), t, e => {
  for (const q of e.touches) if (q.touchType === 'stylus' || (q.altitudeAngle > 0 && q.altitudeAngle < 1.55)) { hand = { up: q.altitudeAngle, to: q.azimuthAngle || 0, t: e.timeStamp, fine: true }; sawPen(); tiltInfo(hand); }
}, { passive: true });
let pens = 0, leaned = false;
function sawPen() { pens++; if (pen.only == null) { pen.only = true; savePen(); panel(); say1(tr('رأيت قلمك! الإصبع الآن لا يرسم: ضغطة بإصبعين تتراجع، وضغطة مطولة على الخط تنسخه.', 'I see your pen! Fingers no longer draw: tap with two to undo, or hold one on a line to copy it.')); } }
function tiltInfo(l) { if (l.up < 1.5) leaned = true; if ($('options').open) $('tiltv').textContent = leaned ? `${Math.round(90 - l.up * 180 / Math.PI)}°` : pens > 25 ? tr('قلمك لا يرسل الميلان', 'Your pen doesn’t report tilt') : ''; }
on(document, 'pointermove', e => { if (e.pointerType === 'pen') { if (pen.only == null) sawPen(); pens++; if ($('options').open) tiltInfo(lean(e)); } }, { passive: true });
const spread1 = l => 2.2 * Math.max(0, 1 - l.up / 1.25);      // starts once the pen leans about 18 degrees
const nibFor = l => pen.angle - Math.atan2(Math.sin(l.to + l.roll - Math.PI / 4), Math.cos(l.to + l.roll - Math.PI / 4)) * 180 / Math.PI;
let tipAt = null; on($('ink'), 'pointermove', e => { tipAt = e; }, { passive: true }); on($('ink'), 'pointerleave', () => { tipAt = null; });
let held0 = null;                                           // how the pen was last held on the glass: Safari tells nothing of its lean above it, and the next line will most likely start so
function showTip(e) {                                       // the pen's own tip, drawn where it is and turned as it is held
  const t = $('tip'), rub = tool === 'erase', draws = rub || tool === 'pen' || tool === 'reed', l = !rub && pen.tilt && e.pointerType === 'pen' && (tool === 'reed' || !BRUSHES.includes(pen.brush)) ? lean(e) : null, tilted = l && (l.up < 1.5 || !!l.roll); if (tilted) held0 = l; const as = tilted ? l : tool === 'reed' && e.pointerType === 'pen' && pen.tilt ? held0 : null; t.classList.toggle('rub', rub); if (!draws || (e.pointerType === 'touch' && !(rub && live))) { t.hidden = true; return; }
  if (live?.s && !rub && !tilted) { t.hidden = true; return; }      // the ink itself shows where the pen is; only the way it leans is worth showing over it
  const b = $('paper').getBoundingClientRect(), k = cssPt(), w = +$('size').value * k, reed = tool === 'reed', a = reed ? (as ? nibFor(as) : pen.angle) : tilted ? -l.to * 180 / Math.PI : 0, long = reed ? w : w * (1 + (tilted ? spread1(l) : 0));
  t.hidden = false; t.style.width = long + 'px'; t.style.height = (reed ? Math.max(3, w * pen.round / 100) : w) + 'px'; t.style.transform = `translate(${e.clientX - b.left - long / 2}px,${e.clientY - b.top - (reed ? Math.max(3, w * pen.round / 100) : w) / 2}px) rotate(${-a}deg)`;
  if (reed && tilted) nibInfo(Math.round((a % 180 + 180) % 180));
}
for (const t of ['pointermove', 'pointerdown', 'pointerover']) on($('ink'), t, showTip, { passive: true });
on($('ink'), 'pointerleave', () => { $('tip').hidden = true; }); on($('ink'), 'pointerup', e => { if (e.pointerType !== 'mouse') $('tip').hidden = true; });
function soFar() {                                          // how long the line is, without measuring it all again
  const p = live.s.p, m = live.from != null ? null : live.run, o = live.run = m && m.n <= p.length ? m : { n: 3, L: 0 }; for (; o.n < p.length; o.n += 3) o.L += Math.hypot(p[o.n] - p[o.n - 3], p[o.n + 1] - p[o.n - 2]); return o.L;
}
function leanPen(e) {                                       // records the lean of a round pen along the stroke
  const s = live.s; if (!pen.tilt || s.m !== 'pen' || s.br || e.pointerType !== 'pen') return; const l = lean(e), x = spread1(l); if (x < .04 && !s.lean) return;
  const L = soFar(); let d = l.to * 180 / Math.PI; s.lean ||= L > .5 ? [0, d, 0] : []; const t = s.lean; if (t.length) while (d - t.at(-2) > 90) d -= 180; if (t.length) while (d - t.at(-2) < -90) d += 180;
  const r = [+L.toFixed(1), +d.toFixed(1), +x.toFixed(2)]; if (!t.length || L > t.at(-3) + .8) t.push(...r); else if (t.length > 3) t.splice(-2, 2, r[1], r[2]);
}
function turnNib(e) {                                       // turning the pen in the hand turns the nib, starting from the chosen angle
  const s = live.s; if (!pen.tilt || s.m !== 'reed' || e.pointerType !== 'pen') return; const l = lean(e), h = l.to + l.roll;
  if (l.up > 1.45 && !l.roll) return;                       // upright: the direction means nothing
  // the slider's angle is for a pen that leans to the lower right, as a right hand holds it; lean it elsewhere and the nib turns with it
  if (live.hold == null) { live.hold = h; live.nib = live.face = nibFor(l); live.faceAt = 0; s.turn = [0, +live.nib.toFixed(1)]; s.a = Math.round(live.nib); return; }
  const d = Math.atan2(Math.sin(h - live.hold), Math.cos(h - live.hold)); live.hold = h; live.nib -= d * 180 / Math.PI; const L = soFar();
  live.face += (live.nib - live.face) * (1 - Math.exp((live.faceAt - L) / (l.fine && l.up < 1.3 ? .8 : 3))); live.faceAt = L; const to = +live.face.toFixed(1);      // tilt may come in whole degrees, which shakes a long nib: it follows over about 3 points of line, and nearly at once when the angle comes exact
  if (L > s.turn.at(-2) + .8 || s.turn.length < 4 && L > .1) s.turn.push(+L.toFixed(1), to); else if (s.turn.length > 2) s.turn[s.turn.length - 1] = to;
}
// the other language: the page opens again in it, on the same letter
$('lang').textContent = en ? 'العربية' : 'English'; $('lang').lang = en ? 'ar' : 'en';
on($('lang'), 'click', async () => {
  endPath(false); const u = new URL(location.href); u.searchParams.delete('lang'); try { localStorage.setItem('khat-lang', en ? 'ar' : 'en'); sessionStorage.setItem('khat-at', cur.id); } catch { u.searchParams.set('lang', en ? 'ar' : 'en'); }
  await new Promise(r => setTimeout(r, 350)); await store.settled(); if (u.href === location.href) location.reload(); else location.replace(u.href);
});
// ---------- the brushes ----------
const BRUSH = { pen: [tr('قلم', 'Pen'), tr('خط مدوّر الأطراف بالسمك الذي تختاره', 'A round-ended line in the width you choose')], reed: [tr('قصبة', 'Reed'), tr('خط برأس القصبة، يرقّ ويغلظ مع اتجاهه، Q', 'A flat nib: thin and thick by its direction, Q')], taper: [tr('مدبّبة', 'Tapered'), tr('تبدأ رفيعة وتمتلئ ثم تنتهي رفيعة', 'Thin at both ends and full in between')],
  thread: [tr('خيوط', 'Threads'), tr('أربعة خيوط تلتفّ حول بعضها وتلتقي عند الطرفين', 'Four threads that twist and meet at the ends')], dry: [tr('جافة', 'Dry'), tr('شعيرات يخفّ حبرها كلما طال الخط', 'Bristles that run out of ink along the line')], rough: [tr('خشنة', 'Rough'), tr('حوافها متعرّجة كالطباشير', 'Uneven edges, like chalk')],
  hollow: [tr('مفرّغة', 'Outline'), tr('حدود الخط فقط، ووسطه فارغ', 'Only the edges of the line')], stripe: [tr('مخطّطة', 'Striped'), tr('ثلاثة خطوط متوازية', 'Three lines side by side')], beads: [tr('خرز', 'Beads'), tr('حبات متتالية على طول الخط', 'Round beads along the line')] };
function brushArt(k) {                                      // a short wave drawn with the brush, as a mask that takes the colour of its button
  const c = el('canvas', { width: 168, height: 78 }), g = c.getContext('2d'), p = []; g.scale(3, 3); for (let i = 0; i <= 24; i++) { const t = i / 24; p.push(49 - 42 * t, 13 + 5.5 * Math.sin(t * Math.PI * 2), 1); } stroke(g, { ...kindOf(k), w: 8, a: 60, sd: 3, p }, '#000'); return `url(${c.toDataURL()})`;
}
for (const id of ['brushes', 'pathkind', 'strokekind']) $(id).prepend(...Object.entries(BRUSH).map(([k, [n, title]]) => { const b = el('button', { title }, el('i'), el('span', { textContent: n })); b.dataset.k = k; return b; }));
requestAnimationFrame(() => setTimeout(() => { for (const i of document.querySelectorAll('#brushes [data-k] > i, #pathkind [data-k] > i, #strokekind [data-k] > i')) { const k = i.parentNode.dataset.k; if (BRUSH[k]) i.style.setProperty('--art', BRUSH[k][2] ||= brushArt(k)); } }));      // the brush pictures after the page shows: drawing them took a third of the start
let otherBrush = 'pen';                                     // what Q goes back to from the reed
function pickBrush(k) { if (k !== 'reed') otherBrush = k; pen.brush = k; savePen(); }
on($('brushes'), 'click', e => { const k = e.target.closest('[data-k]')?.dataset.k; if (k) { pickBrush(k); setTool('pen'); if (!fly && small.matches) flyOpen('pen'); } });      // the row has room for one brush, the panel for all
if (!BRUSH[pen.brush]) pen.brush = 'pen'; if (pen.brush === 'reed') tool = 'reed'; else otherBrush = pen.brush;
let paneNow = 'tool';
// Beside the tools stand two sections, the bodies with their dots and the join: pressing one shows it in the panel, pressing it again goes back to the tool
function pane(k) { if (k !== 'tool') endPath(false); paneNow = k; document.body.dataset.pane = k; for (const q of ['tool', 'copy', 'join', 'layers', 'photo']) $('p-' + q).hidden = q !== k; for (const b of $('tool').querySelectorAll('[data-p]')) b.setAttribute('aria-pressed', b.dataset.p === k); dotBar(); joinInfo(); redraw(); if (fly) flyPlace(); }
function nibInfo(now = pen.angle) {
  const draws = ['pen', 'reed', 'erase'].includes(tool); $('size').parentElement.hidden = !draws; $('brushes').hidden = tool !== 'pen' && tool !== 'reed'; for (const b of $('brushes').children) b.setAttribute('aria-pressed', b.dataset.k === pen.brush); $('exactbox').hidden = tool !== 'pen' && tool !== 'reed'; $('options').hidden = !draws; $('rubbox').hidden = tool !== 'erase'; $('movehint').hidden = tool !== 'move' && tool !== 'width' && tool !== 'knife'; $('knifebox').hidden = tool !== 'knife'; $('fewbox').hidden = tool === 'move' || tool === 'erase' || tool === 'width' || tool === 'knife'; if (tool === 'erase') $('options').hidden = true;
  if (tool === 'path') { $('size').parentElement.hidden = pen.path === 'fill' || pen.path === 'none'; $('fewbox').hidden = true; } $('thickbox').hidden = tool !== 'pen' && tool !== 'reed'; const reed = tool === 'reed' || (tool === 'path' && pen.path === 'reed'); $('reedbox').hidden = !reed; $('angle').value = pen.angle; $('anglev').textContent = now + '°'; $('round').value = pen.round; $('roundv').textContent = pen.round + '%'; cardBar();
}
on($('angle'), 'input', () => { pen.angle = +$('angle').value; nibInfo(); savePen(); if (draft) redraw(); }); on($('angle'), 'change', () => relay());
const reedRound = () => pen.round === 16 ? {} : { rn: pen.round / 100 };      // the flat nib is left unsaid, so older drawings and new ones are alike
on($('round'), 'input', () => { pen.round = +$('round').value; nibInfo(); savePen(); if (draft) redraw(); }); on($('round'), 'change', () => relay());
// As in Procreate: keep holding at the end of a stroke and it becomes the exact shape. Moving on turns and sizes it; Shift, or a tap with another finger, makes it regular.
const SHAPES = { line: tr('خط مستقيم', 'Straight line'), ellipse: tr('بيضاوي مضبوط', 'Exact ellipse'), rect: tr('مستطيل مضبوط', 'Exact rectangle'), triangle: tr('مثلث مضبوط', 'Exact triangle'), poly: tr('مضلّع مضبوط', 'Exact polygon'), corners: tr('خطوط مستقيمة', 'Straight lines'), arc: tr('انحناء مضبوط', 'Exact curve'), curve: tr('منحنى ناعم', 'Smooth curve') };
function rested(e) {                                        // called at every move: the clock starts again when the hand does
  const l = live; if (!pen.exact || !l?.s || l.s.m === 'erase' || l.snap || l.from != null) return; const at = [e.clientX, e.clientY];
  if (l.at && Math.hypot(at[0] - l.at[0], at[1] - l.at[1]) < (e.pointerType === 'mouse' ? 3 : 5)) return; l.at = at; clearTimeout(l.clock); l.clock = setTimeout(() => { if (live === l && !l.snap && l.from == null) snap(); }, 600);
}
function snap() {
  const s = live.s, end = live.raw || s.p.slice(-3), p = [...s.p, ...end]; let L = 0; for (let i = 3; i < p.length; i += 3) L += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2]); if (L * cssPt() < 34) return;
  const o = perfect(p); if (!o) return; const f = s.p.filter((_, i) => i % 3 === 2).sort((a, b) => a - b); live.snap = { o, f: f[f.length >> 1], from: end.slice(0, 2), now: end.slice(0, 2), even: false }; delete s.lean; delete s.turn;      // one width all along
  resnap(false); $('tip').hidden = true; say1(SHAPES[o.kind] + (['line', 'ellipse', 'rect', 'triangle', 'arc'].includes(o.kind) ? { line: tr('. مع Shift بزوايا منتظمة.', '. Shift keeps its angle even.'), ellipse: tr('. مع Shift دائرة كاملة.', '. Shift makes it a circle.'), rect: tr('. مع Shift مربع.', '. Shift makes it a square.'), triangle: tr('. مع Shift متساوي الأضلاع.', '. Shift makes its sides equal.'), arc: tr('. مع Shift جزء من دائرة.', '. Shift makes it part of a circle.') }[o.kind] : '.'));
}
function resnap(shift) {
  const { o, f, from, now, even } = live.snap, s = live.s, reg = !!shift !== even; let N;
  if (Math.hypot(now[0] - from[0], now[1] - from[1]) * cssPt() > 7) live.snap.go = true; const go = live.snap.go;      // a hand that only trembles changes nothing
  if (o.kind === 'line') {
    let b = go ? [o.end[0] + now[0] - from[0], o.end[1] + now[1] - from[1]] : o.end; const a = o.c, d = Math.hypot(b[0] - a[0], b[1] - a[1]), t = Math.atan2(b[1] - a[1], b[0] - a[0]), st = Math.PI / (reg ? 12 : 2), r = Math.round(t / st) * st; if (reg || Math.abs(t - r) < .06) b = [a[0] + d * Math.cos(r), a[1] + d * Math.sin(r)]; N = o.nodes().map((q, i) => i ? [b[0], b[1], ...q.slice(2)] : q);
  } else {
    N = o.nodes(reg); if (go) { const u = [from[0] - o.c[0], from[1] - o.c[1]], v = [now[0] - o.c[0], now[1] - o.c[1]]; let t = Math.atan2(v[1], v[0]) - Math.atan2(u[1], u[0]); t = Math.atan2(Math.sin(t), Math.cos(t)); if (Math.abs(t) < .1) t = 0; N = turned(N, o.c, Math.max(.1, Math.hypot(...v) / (Math.hypot(...u) || 1)), t); }
  }
  const put = dy => { s.nodes = N.map(q => [q[0], q[1] + dy, f, ...q.slice(3)]); s.nl = level(); s.p = curve(s.nodes); }; put(0); const low = nodeShift(lowest(s), s); if (low) put(low); redraw();
}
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
function dropStroke() { if (!live) return; if (live.edge) { if (live.was) { const [w, { over, ...room }] = live.was; Object.assign(gaps, room); join.over = over; work.set(cur.id, w); saveJoin(); live = null; roomed(); touched(cur.id); } } else if (live.path) draft = live.was; else if (live.s) { const l = get(cur.id).strokes; if (l.at(-1) === live.s) l.pop(); } else if (live.prev) work.set(cur.id, live.prev); live = null; redraw(); buttons(); }
const spot = $('paper').parentElement;
on(spot, 'pointerdown', e => {
  if (e.pointerType !== 'touch' || e.target.closest('button, #photograb')) return; if (!fingers.size) gesture = { t: performance.now(), most: 0, moved: false };
  holdStop(); if (!fingers.size && e.target === $('ink')) holdStart(e); fingers.set(e.pointerId, [e.clientX, e.clientY, e.clientX, e.clientY]); gesture.pinch = null; gesture.most = Math.max(gesture.most, fingers.size); if (live?.snap) { gesture.moved = gesture.still = true; live.snap.even = !live.snap.even; resnap(false); return; } if (fingers.size > 1 && live?.touch) dropStroke();       // the first finger had begun a line
  if (fingers.size === 3) peekWait = setTimeout(() => { gesture.moved = true; peeking(true); }, 250);      // held, not tapped: a tap still redoes
}, true);
on(document, 'pointermove', e => { const a = fingers.get(e.pointerId); if (!a) return; a[2] = e.clientX; a[3] = e.clientY; if (Math.hypot(e.clientX - a[0], e.clientY - a[1]) > 10) holdStop();
  if (gesture.still) return;                                // a finger that made the shape regular
  if (fingers.size === 2 && gesture.most === 2) {           // two fingers: spread to zoom, slide to move
    const [p, q] = [...fingers.values()], d = Math.hypot(p[2] - q[2], p[3] - q[3]), m = [(p[2] + q[2]) / 2, (p[3] + q[3]) / 2], s = gesture.pinch ||= { d, m, go: false, zoom: false };
    if (!s.go && (Math.abs(d - s.d) > 12 || Math.hypot(m[0] - s.m[0], m[1] - s.m[1]) > 14)) { s.go = gesture.moved = true; s.d = d; s.m = m; s.view = { ...view }; }
    if (s.go && !s.zoom && Math.abs(d / s.d - 1) > .07) { s.zoom = true; s.d = d; s.m = m; s.view = { ...view }; }                      // until the fingers clearly spread, the sheet only moves
    if (s.go) zoomTo(near1(s.zoom ? s.view.z * d / s.d : s.view.z), ...onCanvas(...s.m), ...onCanvas(...m), s.view); return;
  }
  if (Math.hypot(e.clientX - a[0], e.clientY - a[1]) > 18) gesture.moved = true;
}, { passive: true });
for (const t of ['pointerup', 'pointercancel']) on(document, t, e => {
  if (!fingers.delete(e.pointerId)) return; if (fingers.size < 3) { clearTimeout(peekWait); peeking(space); } if (fingers.size) return; holdStop(); const g = gesture, now = performance.now(), quick = t === 'pointerup' && !g.moved && now - g.t < 450; gesture = null;
  if (!quick) { if (pen.only && g.most === 1 && g.moved && !g.held && !view.free) say1(tr('الإصبع لا يرسم الآن. تغيّره من «خيارات القلم».', 'Fingers don’t draw now. Change it in “Pen options”.')); lastTap = 0; return; }
  if (g.most === 2) act(undo, 'undo'); else if (g.most === 3) act(redo, 'redo'); else if (pen.only && now - lastTap < 350) { lastTap = 0; act(undo, 'undo'); } else lastTap = now;
}, true);
function act(f, id) { const can = !$(id).disabled; if (can) f(); say1(can ? (id === 'undo' ? tr('تراجعت خطوة.', 'One step back.') : tr('أعدت الخطوة.', 'Step redone.')) : id === 'undo' ? tr('لا شيء لأتراجع عنه.', 'Nothing to undo.') : tr('لا شيء لأعيده.', 'Nothing to redo.')); }
on($('ink'), 'pointerdown', e => {
  if (e.pointerType === 'pen') sawPen();
  if (e.pointerType === 'touch' && fingers.size > 1) return;                        // part of a gesture
  if (live && live.touch && e.pointerType === 'pen') dropStroke();      // the palm landed first
  if (e.button || live || (pen.only && e.pointerType === 'touch')) return;
  e.preventDefault(); $('ink').focus({ preventScroll: true }); $('ink').classList.add('hand'); try { $('ink').setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
  const start = { id: e.pointerId, touch: e.pointerType === 'touch' }, near = (e.pointerType === 'touch' ? 22 : e.pointerType === 'pen' ? 14 : 8) / cssPt();
  const edge = edgeAt(pos(e), near); if (edge) { if (edge.grip) live = { ...start, from0: pos(e), prev: work.get(cur.id), jh: edge.grip }; else live = { ...start, from0: pos(e), edge, v: edge.get() }; return; }
  if (paneNow === 'join' || tool === 'move') {              // the two handles of a join
    const a = pos(e), q = joinGrips().map(g => [Math.hypot(g.x - a[0], g.y - a[1]) / (g.kind.endsWith('h') ? 1.3 : 1), g]).filter(g => g[0] < near * 1.4).sort((x, y) => x[0] - y[0])[0]?.[1]; if (q) live = { ...start, from0: a, prev: work.get(cur.id), jh: q }; if (q || (paneNow === 'join' && has(cur.id))) return;
  }
  if (white() && draft?.id === cur.id) { const g = draftGrab(pos(e), near); if (g) { live = { ...start, ...g, from0: pos(e), was: { ...draft, N: draft.N.map(q => [...q]) } }; redraw(); return; } endPath(false); if (!some(cur.id) || !under(pos(e))) { redraw(); return; } }      // on the line being drawn; beside it, the line ends
  if (tool === 'width' && !white()) return widthDown(e, start, near);
  if (tool === 'knife') { if (some(cur.id)) live = { ...start, from0: pos(e), prev: tidy(), knife: { made: new Map() } }; return; }
  if (tool === 'edit' || white()) {
    if (some(cur.id)) tidy(); editDown(e, start); nodeBar(); redraw(); return;
  }
  if (tool === 'move') {
    if (!some(cur.id)) return; const grip = scaleGripAt(pos(e), near); if (grip) { const w = tidy(); live = { ...start, from0: pos(e), prev: w, sc: { ...scaleStart(w, grip), mouse: e.pointerType === 'mouse' } }; return; }
    const w = tidy(), a = pos(e), hit = pieceAt(a, near), add = e.shiftKey, twice = hit && tap && e.timeStamp - tap.t < 380 && Math.hypot(a[0] - tap.a[0], a[1] - tap.a[1]) * cssPt() < (start.touch ? 22 : 8); tap = twice ? null : { t: e.timeStamp, a };
    if (twice && !add) { const c = entries(w)[hit[0]].up[0]; if (c?.comp) { openSource(c); return; } setTool('edit'); const i = hit[0], N = nodesOf(entries(work.get(cur.id))[i].s, level()); let d = 1e9, b = 0; const o = entries(work.get(cur.id))[i]; N.forEach((q, k) => { const t = Math.hypot(q[0] + o.x - a[0], q[1] + o.y - a[1]); if (t < d && k < count1(N, o.s.closed)) { d = t; b = k; } }); sel.add(at(i, b)); buttons(); redraw(); return; }      // twice on a piece: on to its points
    if (hit) { if (add && picked.has(hit[0])) { hit.forEach(i => picked.delete(i)); redraw(); pieceBar(); return; } if (!add && !picked.has(hit[0])) picked.clear(); hit.forEach(i => picked.add(i)); live = { ...start, from0: a, prev: w, piece: [...picked] }; }
    else { if (!add) picked.clear(); live = { ...start, from0: a, prev: w, lasso: new Set(picked) }; } redraw(); pieceBar(); return;
  }
  if (tool === 'path') return pathDown(e, start, near);
  if (tool === 'erase' && pen.rubs === 'node') return rubDown(e, start);
  if (tool === 'erase' && pen.rubs === 'piece') { if (!some(cur.id)) return; live = { ...start, from0: pos(e), prev: tidy(), wipe: true }; wipePiece(pos(e)); return; }
  parent = null; const size = +$('size').value; const a = pos(e); live = { id: e.pointerId, touch: e.pointerType === 'touch', born: performance.now(), soft: { at: a, raw: a }, s: { m: tool, w: size, p: [...a], ...(tool === 'reed' && { a: pen.angle, ...reedRound() }), ...(tool === 'pen' && BRUSHES.includes(pen.brush) && { br: pen.brush, sd: seed() }), ...(tool !== 'erase' && handSet(tool === 'reed' ? 'reed' : pen.brush, false)) } }; turnNib(e); leanPen(e);
  $('tip').hidden = true; get(cur.id).strokes.push(live.s); rested(e); startWet();
});
function wipePiece(a) {                                     // the eraser that takes the whole stroke or dot it touches
  const hit = pieceAt(a, +$('size').value / 2); if (!hit) return; const { t } = editable(work.get(cur.id), hit); unhold(t, unitsOf(entries(t), new Set(hit))); live.t = t; work.set(cur.id, t); redraw();
}
on($('ink'), 'pointermove', e => {
  if (!live && e.pointerType !== 'touch') { setCtrl(e.ctrlKey || e.metaKey); hover(e, pos(e)); }
  if (!live || e.pointerId !== live.id) return; if (live.path) return pathMove(e);
  if (live.edge) { const a = pos(e), d = [a[0] - live.from0[0], a[1] - live.from0[1]]; if (!live.on && Math.hypot(...d) * cssPt() < 3) return; if (!live.on) { live.on = true; live.was = [{ ...get(cur.id) }, roomNow()]; } live.edge.set(live.v, d); roomed(); redraw(); return; }
  if (live.prev) {                                          // dragging a point or one piece
    const a = pos(e); if (live.rubs) { if (!live.go && Math.hypot(a[0] - live.from0[0], a[1] - live.from0[1]) * cssPt() < 4) return; live.go = true; for (const q of e.getCoalescedEvents?.() || []) rubNodes(pos(q)); rubNodes(a); return; }
    if (live.wipe) { for (const q of e.getCoalescedEvents?.() || []) wipePiece(pos(q)); wipePiece(a); return; }
    let dx = a[0] - live.from0[0], dy = a[1] - live.from0[1]; if (!live.t && !live.box && !live.knife?.cut && Math.hypot(dx, dy) * cssPt() < 3) return; tap = null;
    if (live.wd) { dragWidth(a); redraw(); return; } if (live.knife) return knifeMove(e, a);
    if (live.jh) { dragJoin(dx, dy); return; }
    if (live.sc) { live.t = live.sc.t; if (live.sc.h.turn) turnDrag(live.sc, a, e.shiftKey); else scaleDrag(live.sc, a, live.sc.mouse ? !e.shiftKey : pen.ratio === e.shiftKey); redraw(); return; }
    if (live.lasso) {
      const [x0, x1] = [live.from0[0], a[0]].sort((p, q) => p - q), [y0, y1] = [live.from0[1], a[1]].sort((p, q) => p - q); live.box = [x0, y0, x1, y1]; picked.clear(); live.lasso.forEach(i => picked.add(i));
      for (const u of unitsOf(entries(live.prev))) if ((u.item.loops || [u.item]).some(o => { for (let i = 0; i < o.p.length; i += 3) { const x = o.p[i] + u.x, y = o.p[i + 1] + u.y; if (x >= x0 && x <= x1 && y >= y0 && y <= y1) return true; } return false; })) u.idx.forEach(i => picked.add(i)); for (const i of whole(entries(live.prev), [...picked])) picked.add(i); redraw(); pieceBar(); return;
    }
    if (e.shiftKey && live.edit?.kind !== 'box') { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
    if (live.edit) { editMove(e, dx, dy); if (live.box) nodeBar(); redraw(); return; }
    if (!live.t) { if (e.altKey) { const keep = live; live = null; doublePieces(0); live = { ...keep, prev: work.get(cur.id), piece: [...picked] }; } live.alone = dotsAlone(live.piece); const m = startMove(live.prev, live.piece); live.t = m.t; live.go = m.go; work.set(cur.id, m.t); }
    if (!(e.shiftKey && !dy)) { live.foot ??= footOf(unitsOf(entries(live.prev), new Set(live.piece)).map(u => shift(u.item.m ? u.item : { m: 'shape', loops: [u.item] }, u.x, u.y))); dy += nodeShift(live.foot + dy, 0); }
    live.go(dx, dy); live.d = [dx, dy];
    redraw(); return;
  }
  if (live.snap) { live.snap.now = pos(e); resnap(e.shiftKey); return; } rested(e);
  parent = e; const all = e.getCoalescedEvents?.() || [], straight = e.shiftKey;
  for (const q of all.length && !straight ? all : [e]) { const a = pos(q); live.raw = a; if (straight) { live.soft = { at: a, raw: a }; extend(a, true); } else for (const b of live.s.m === 'erase' ? [a] : steady(a)) extend(b, false); if (!straight) { turnNib(q); leanPen(q); } }
  wetSoon();
});
for (const t of ['pointerup', 'pointercancel']) on($('ink'), t, e => { if (!live || e.pointerId !== live.id) return; const s = live.s;
  if (live.edge) { const q = live.edge, was = live.was; live = null; if (was) { q.done?.(); roomed(); roomStep(was[0]); } edgeInfo(); redraw(); return; }
  if (live.path) { const l = live, k = l.path; live = null; if (k === 'close') endPath(true);
    else if (k === 'out' && !l.go) { const q = draft?.N[l.i]; if (q && q[6] != null) { q[6] = q[7] = null; q[3] = 1; redraw(); buttons(); } else if (draft?.N.length > 1) endPath(false); else { redraw(); buttons(); } }      // cut the handle; with none left, end the line
    else { redraw(); buttons(); } return; }
  if (live.rubs && !live.go && t === 'pointerup') rubTap((live.touch ? 22 : 10) / cssPt());
  if (live.edit) return editUp(e);
  if (live.knife) { const l = live; live = null; if (t === 'pointerup') knifeUp(l); else redraw(); return; }
  if (live.prev) { const { prev, t, alone, d } = live; live = null; if (t) { alone?.(d); commit(prev, t); } else { redraw(); pieceBar(); } return; }
  if (s.m === 'erase') { lifted = performance.now();                                    // cut for good, so what is left can be moved and edited
    live = null; const w = get(cur.id); w.strokes.pop(); const was = flat(w.strokes, w.mask, w.simp || 0), now = erase(was, s, w.simp || 0); if (now.length === was.length && now.every((q, i) => q === was[i])) { redraw(); return; } commit(w, { ...w, strokes: now.slice(), mask: null }); return;
  }
  clearTimeout(live.clock); if (live.snap) { live = null; added(); changed(); checkWidth(s); return; }
  if (s.p && live.raw && live.from == null && pen.steady) for (const b of steady(live.raw, true)) extend(b, false);   // let the ink catch up with the hand
  const drawnAs = s.p, low = baseShift(s); if (low) s.p = s.p.map((v, i) => i % 3 === 1 ? v + low : v);
  if (pen.few && s.p) { const v = level(), from = v ? simplify(s.p, v).p : s.p, N = thin(from); if (N) { s.nodes = N; s.nl = v; s.p = pressed(curve(N), from); } }       // keep only the points the line needs
  if (live.wet) { live.raw = null; if (s.p !== drawnAs) live.wet.i = Infinity; layWet(); } live = null; added(); inked(s, e.pointerType === 'mouse' ? 160 : 600); });      // other points now: laid from the start, or the old end would be tied to the middle of the new line
function dragJoin(dx, dy) {
  const { s, side, kind } = live.jh, out = side === 'r' ? 1 : -1, f = { x: s.end - .5 / Q, ax: s.at[0], ay: s.at[1], eh: s.c[0], hx: s.c[1], hy: s.c[2] }, lim = (v, a, b) => Math.max(a, Math.min(b, v)), between = (v, a, b) => lim(v, Math.min(a, b), Math.max(a, b));
  const gap = Math.max(6, joinWidth() * 1.5);                // a join shorter than this is no join, only a blob
  if (kind === 'end') f.x = out > 0 ? lim(f.x + dx, f.ax + gap, cur.w + FAR) : lim(f.x + dx, -FAR, f.ax - gap);
  else if (kind === 'eh') f.eh = between(f.x - out + f.eh + dx, f.x - out, f.ax) - (f.x - out);
  else if (kind === 'h') { f.hx = between(f.ax + f.hx + dx, f.x - out, f.ax) - f.ax; f.hy = lim(f.hy + dy, -FAR, FAR); }
  else { f.ax = out > 0 ? lim(f.ax + dx, -FAR, f.x - gap) : lim(f.ax + dx, f.x + gap, cur.w + FAR); f.ay = lim(f.ay + dy, -FAR, T.h + FAR); }      // the start stops short of the side line and never pushes it
  live.t = { ...live.prev, strokes: live.prev.strokes.filter(q => q.m !== 'snap'), jn: { ...live.prev.jn, [side]: f } }; work.set(cur.id, live.t); redraw();
}
// ---------- one history for the whole site ----------
// The state of everything a person can change is compared after each thing they do, and the state before it is kept when it differs. What follows by itself a moment
// later (sister letters, components, dots) joins the step it came from. Strokes are never changed in place, so a state holds lists of them and no copies.
const OPTS = ['few', 'pressure', 'tilt', 'angle', 'round', 'steady', 'rub', 'slack', 'base', 'sync', 'allspots', 'markalone', 'dotalone', 'exact', 'tint', 'nums', 'dots', 'edges', 'anchors', 'coords', 'guides', 'tkeys', 'mates', 'keepw', 'only', 'preview'], FIELDS = ['fs', 'lh', 'liga', 'swsh'];
function plain(w) { const l = w ? w.strokes.filter(s => s.m !== 'snap') : []; return l.length || w?.mask || w?.nd ? { strokes: l, mask: w.mask || null, jn: w.jn || null, simp: w.simp || 0, nd: w.nd || 0 } : null; }
const alike = (a, b) => a === b || !!a && !!b && ['mask', 'jn', 'simp', 'nd'].every(k => a[k] === b[k]) && a.strokes.length === b.strokes.length && a.strokes.every((s, i) => s === b.strokes[i]);
function shot(was) {                                        // what is the same as before is the same object, so two states are quickly compared; due: what had still to follow by itself
  const o = { due: [[...syncing], [...dressing]], work: new Map(), ly: new Map(), opened, oinfo: JSON.stringify(opened?.info || null) };
  for (const [id, w] of work) { const a = was?.work.get(id), b = plain(w); if (b) o.work.set(id, alike(a, b) ? a : b); }
  for (const [id, L] of layers) { const a = was?.ly.get(id), b = { i: L.i, list: L.list.map((l, j) => ({ n: l.n, h: l.h, w: j === L.i ? null : plain(l.w) })) }; o.ly.set(id, a && a.i === b.i && a.list.length === b.list.length && a.list.every((l, j) => l.n === b.list[j].n && l.h === b.list[j].h && alike(l.w, b.list[j].w)) ? a : b); }
  const J = { own, gaps, join, info, name: $('family').value, text: $('try').dataset.auto ? '' : $('try').value, opts: [inkSize, ...OPTS.map(k => pen[k] ?? null)], view: FIELDS.map(k => $(k).type === 'checkbox' ? $(k).checked : $(k).value) }; for (const k in J) o[k] = JSON.stringify(J[k]); return o;
}
const turnedOf = (a, b) => [...new Set([...a.work.keys(), ...b.work.keys(), ...a.ly.keys(), ...b.ly.keys()])].filter(id => a.work.get(id) !== b.work.get(id) || a.ly.get(id) !== b.ly.get(id)), SETS = ['opened', 'oinfo', 'own', 'gaps', 'join', 'info', 'name', 'text', 'opts', 'view'];
function record() {
  if (!present || live || draft || bulks || filling) return; const was = present, next = shot(was), ids = turnedOf(was, next), sets = SETS.filter(k => was[k] !== next[k]), mine = acted; acted = false; if (!ids.length && !sets.length) { was.due = next.due; return; }
  next.at = ids.includes(cur.id) ? cur.id : ids.length === 1 ? ids[0] : ids.length ? null : sets.includes('gaps') && nowPage === 'draw' ? cur.id : null; present = next;
  if (!mine || onInk && !ids.length && sets.join() === 'opts') next.at = was.at; else { past.push(was); if (past.length > 300) past.shift(); ahead.length = 0; }      // choosing a line takes its look over: no step
  histBar();
}
function byItself(f) { record(); f(); acted = false; record(); }      // what follows from a step is part of it, whatever key is held meanwhile
function step1() { acted = true; onInk = false; record(); }
/** a change that takes a while, to many letters: one step, however long it takes */
async function bulk(f) { record(); bulks++; try { return await f(); } finally { bulks--; step1(); } }
function histBar() { $('undo').disabled = !draft && !past.length; $('redo').disabled = !!draft || !ahead.length; }
function putBack(t, at) {
  const was = present, ids = turnedOf(was, t), on = k => t[k] !== was[k], J = k => JSON.parse(t[k]), word = w => w && { ...w, strokes: [...w.strokes], redo: [] }; present = t; settle(); sel.clear(); picked.clear(); warn(null); before = gapsWas = null; $('note').hidden = true; syncing.clear(); feeding.clear(); dressing.clear();
  if (on('own')) { own.splice(0, own.length, ...J('own')); syncOwn(); } if (on('opened') || on('oinfo')) { opened = t.opened; if (opened) opened.info = J('oinfo'); syncFeat(opened?.map); saveBase(); }
  for (const id of ids) { const w = word(t.work.get(id)), L = t.ly.get(id); if (w) work.set(id, w); else work.delete(id); if (L) { get(id); layers.set(id, { i: L.i, list: L.list.map((l, j) => ({ ...l, w: j === L.i ? null : word(l.w) || { strokes: [], redo: [], mask: null } })) }); } else layers.delete(id); }
  if (on('gaps')) { gaps = J('gaps'); roomed(); upmInfo(); } if (on('join')) { Object.assign(join, J('join')); shownJoin = 0; joinChanged(); joinSample(); } if (on('info')) { info = J('info'); saveInfo(); } if (on('name')) { $('family').value = J('name'); saveName(); } if (on('opened')) fontMode();
  if (on('info') || on('oinfo')) { infoShow(); for (const i of infoIn()) i.value = (opened ? opened.info : info)[i.dataset.k]; }
  if (on('opts')) { const [w, ...l] = J('opts'); OPTS.forEach((k, i) => { pen[k] = l[i]; }); inkSize = w; savePen(); setSize(tool === 'erase' ? pen.rub : w); panel(); rubBar(); for (const [k, id] of [['sync', 'syncon'], ['allspots', 'allspots'], ['markalone', 'markalone'], ['dotalone', 'dotalone'], ['keepw', 'keepw'], ['preview', 'liveon']]) $(id).checked = !!pen[k]; $('slack').value = $('slackv').textContent = pen.slack; repaint(); hudSoon(); actsSoon(); liveText(); }
  if (on('view')) { const v = J('view'); FIELDS.forEach((k, i) => { if ($(k).type === 'checkbox') $(k).checked = v[i]; else $(k).value = v[i]; }); } if (thickK !== 1 || dotK !== 1) tryWidths(1, 1); if (ids.length > 1) untick(); if (on('text')) { $('try').value = J('text'); delete $('try').dataset.auto; if (!J('text') && font) sampleText(); }
  for (const id of ids) touched(id); t.due[0].forEach(syncSoon); dressSoon(t.due[1]); if (ids.length) measureSoon();
  const c = byId.get(at) || byId.get(cur.id) || T.cells.find(c => c.t === 'ب'); if (c !== cur) show(c); else if (ids.length) fit(); else redraw(); if (on('own') || on('opened') || ids.length > 1) tiles(); pickBar(); edgeInfo(); layerBar(); count(); buttons(); if (on('view') || on('text')) grow(); freshSoon(); acted = false;
}
function travel(from, to, back) { record(); if (live || bulks || filling || !from.length) return; const t = from.pop(), at = back ? present.at : t.at; to.push(present); putBack(t, at); }
const undo = () => draft ? unlay() : travel(past, ahead, true), redo = () => { if (!draft) travel(ahead, past); };
// Undo works in every screen, in the boxes one types in too. A box whose words are only taken when it is left keeps its own undo until then.
const kept1 = t => t === $('try') || t === $('family') || !!t.closest?.('#infofold'), ownUndo = t => t.closest?.('#finder, dialog, [contenteditable]') || t === $('livetry') || typing === t && !kept1(t);
on(document, 'keydown', e => { if (!(e.ctrlKey || e.metaKey) || e.altKey || e.code !== 'KeyZ' && e.code !== 'KeyY' || ownUndo(e.target)) return; e.preventDefault(); e.stopImmediatePropagation(); const back = e.code === 'KeyZ' && !e.shiftKey; if (nowPage === 'draw') (back ? undo : redo)(); else act(back ? undo : redo, back ? 'undo' : 'redo'); }, true);
on(document, 'beforeinput', e => { if (!/^history/.test(e.inputType) || ownUndo(e.target)) return; e.preventDefault(); (e.inputType === 'historyUndo' ? undo : redo)(); }, true);
let typeTimer = 0; const isText = t => t.matches?.('textarea, input:not([type=range], [type=checkbox], [type=file], [type=radio])');
for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'click', 'change', 'keydown', 'keyup', 'drop', 'input']) on(document, t, e => {
  if (e.target === $('undo') || $('undo').contains(e.target) || $('redo').contains(e.target) || t.startsWith('key') && (isText(e.target) || ['Control', 'Meta', 'Shift', 'Alt'].includes(e.key))) return;
  if (t === 'input' || t === 'change') typing = t === 'input' && isText(e.target) ? e.target : null; if (t === 'pointerdown' || t === 'keydown') record(); acted = true; onInk = e.target === $('ink') && t.startsWith('pointer');
  if (t === 'input') { clearTimeout(typeTimer); if (typing) typeTimer = setTimeout(record, 700); } else if (t !== 'pointerdown' && t !== 'keydown') setTimeout(record);
}, true);
on($('undo'), 'click', undo); on($('redo'), 'click', redo); on($('prev'), 'click', () => step(-1)); on($('full'), 'click', () => fullscreen(!document.body.classList.contains('full'))); on($('next'), 'click', () => step(1));
on($('clear'), 'click', () => { if (draft?.prev) work.set(cur.id, draft.prev); draft = null; if (!some(cur.id)) { work.delete(cur.id); changed(); return; } const w = get(cur.id); sel.clear(); picked.clear(); commit(w, { ...w, strokes: [], mask: null, jn: null }); });      // undo brings it back
// The pointer is the tool itself, with a small mark for what a press would do here
const drawn = (body, x, y, plain) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`)}") ${x} ${y}, ${plain}`;
const CUR = (() => {
  const nib = '<g transform="translate(2 2) rotate(-45)"><path d="M0 0L5.200 8.500C6 12.500 4.600 15 3.600 17H-3.600C-4.600 15-6 12.500-5.200 8.500Z M-3.600 19.500H3.600V22.500H-3.600Z" fill="#111" stroke="#fff" stroke-width="1.300"/><path d="M0 2V9.500" stroke="#fff" stroke-width="1.100"/><circle cy="10.800" r="1.500" fill="#fff"/></g>';
  const arrow = (a, b) => `<path d="M3 2V21L7.700 16.800L10.700 23.600L13.800 22.200L10.800 15.500H17Z" fill="${a}" stroke="${b}" stroke-width="1.300"/>`, black = arrow('#111', '#fff'), hollow = arrow('#fff', '#111');
  const mark = d => `<path d="${d}" fill="none" stroke="#fff" stroke-width="4.500"/><path d="${d}" fill="none" stroke="#111" stroke-width="1.800"/>`, box = (a, b) => `<path d="M20.500 20.500h6v6h-6z" fill="${a}" stroke="${b}" stroke-width="1.500"/>`;
  const signs = { '': '', fresh: mark('M25 21v8M21.500 23l7 4M28.500 23l-7 4'), add: mark('M25 21v8M21 25h8'), close: mark('M25 21.500a3.500 3.500 0 1 0 .01 0z'), on: mark('M22 28.500l6-7'), turn: mark('M21.500 27.500l3.500-5 3.500 5'), move: mark('M22 22h6v6h-6z') }, pen = {};
  for (const k in signs) pen[k] = drawn(nib + signs[k], 2, 2, k === 'add' || k === 'on' ? 'copy' : 'crosshair');
  return { pen, black: drawn(black, 3, 2, 'default'), blackon: drawn(black + box('#111', '#fff'), 3, 2, 'move'), white: drawn(hollow, 3, 2, 'default'), whiteon: drawn(hollow + box('#fff', '#111'), 3, 2, 'pointer'), knife: drawn('<g transform="translate(2 2) rotate(-45)"><path d="M0 0C5 5 5.500 10 5 16H-2Z" fill="#fff" stroke="#111" stroke-width="1.300"/><path d="M-2.500 16H5.500V25H-2.500Z" fill="#111" stroke="#fff" stroke-width="1.300"/></g>', 2, 2, 'crosshair'), whiteline: drawn(hollow + mark('M20.500 27c1-6 5-6 7 0'), 3, 2, 'pointer') };
})();
let over = '';                                              // what the pointer rests on
const toolCursor = () => tool === 'edit' || white() ? CUR[over === 'node' || over === 'handle' ? 'whiteon' : over === 'line' ? 'whiteline' : 'white'] : tool === 'width' ? CUR[over === 'grip' ? 'whiteon' : 'white'] : tool === 'move' ? CUR[over === 'piece' ? 'blackon' : 'black'] : tool === 'knife' ? CUR.knife : tool === 'path' ? CUR.pen[over in CUR.pen ? over : draft ? '' : 'fresh'] : tool === 'erase' ? 'none' : '';
function hover(e, a) {
  const was = over, z = 1 / cssPt(), w = some(cur.id); let cursor = null; over = '';
  if (tool === 'edit' || white()) over = white() && draft?.id === cur.id && draftGrab(a, 9 * z) ? 'node' : w && under(a)?.kind || '';
  else if (tool === 'move') { const h = e.pointerType === 'mouse' && scaleGripAt(a, 8 * z); if (h) cursor = h.turn ? 'grab' : ['ew', 'nwse', 'ns', 'nesw'][(Math.round(Math.atan2(h.sy, h.sx) * 4 / Math.PI + h.deg / 45) % 4 + 4) % 4] + '-resize'; else if (markAt(a)) cursor = 'move'; else if (w && pieceAt(a, 8 * z)) over = 'piece'; }
  else if (tool === 'width') { const q = w ? gripAt(a, 11 * z) || null : null, was = gripHot; gripHot = q; over = q ? 'grip' : ''; if (q ? !sameGrip(q, was) : was) redraw(); }
  else if (tool === 'path') {
    const N = draft?.id === cur.id ? draft.N : [], i = nodeNear(N, a, 9 * z), hot = i < 0 && !e.altKey ? openEnd(a, 9 * z) : null, old = pathHot; pathHot = hot;
    if (e.altKey) { const h = N.length ? (i >= 0 ? { kind: 'node' } : lineNear(N, a, 8 * z) && { kind: 'line' }) : w && under(a); over = h?.kind === 'line' ? 'add' : h ? 'turn' : ''; }
    else if (hot) over = 'on'; else if (i >= 0) over = i === N.length - 1 ? 'turn' : i ? 'move' : 'close';
    if (draft) { guide = null; draft.hover = i > 0 && i < N.length ? null : e.shiftKey ? evenAngle(a, draft.N.at(-1)) : i < 0 && !hot && !e.altKey ? lineUp(a, around(N)) : a; redraw(); } else if (!!old !== !!hot || (hot && old && (hot.e.s !== old.e.s || hot.first !== old.first))) redraw();
  } else if (!was) return;
  const c = cursor || toolCursor(); if (hover.last !== c || $('ink').style.cursor === '') $('ink').style.cursor = hover.last = c;
}
function setCtrl(v) { if (ctrl === v || live) return; ctrl = v; if (!['path', 'move', 'width'].includes(tool)) return; over = ''; if (!v) sel.clear(); pathHot = null; if (draft) draft.hover = null; $('ink').style.cursor = hover.last = toolCursor(); redraw(); }
for (const t of ['keydown', 'keyup']) on(document, t, e => { if (e.key === 'Control' || e.key === 'Meta') setCtrl(t === 'keydown'); else if (e.key === 'Alt' && (tool === 'path' || tool === 'knife')) e.preventDefault(); });      // Alt would open the browser's menu
on(window, 'blur', () => setCtrl(false)); for (const t of ['pointerup', 'pointercancel']) on($('ink'), t, e => setTimeout(() => { if (e.pointerType !== 'touch') setCtrl(e.ctrlKey || e.metaKey); }));
function setTool(t) {
  if (t === 'reed') pickBrush('reed'); else if (t === 'pen' && pen.brush === 'reed') t = 'reed';
  if (t !== tool) keysUp();   pathHot = null; over = ''; if (t !== 'path') { endPath(false); laid = null; if (lentW && inkSize === lentW.now) inkSize = lentW.was; lentW = null; } tool = t; if (t !== 'edit' && t !== 'width') sel.clear(); if (t !== 'move') picked.clear(); const rub = t === 'erase'; $('size').min = rub ? 1 : 2; $('size').max = rub ? 40 : 16; $('size').value = rub ? pen.rub : inkSize; $('sizev').textContent = +$('size').value;
  $('ink').style.cursor = hover.last = toolCursor(); $('tip').hidden = true; rubBar(); cutBar(); nibInfo(); for (const b of $('tool').querySelectorAll('[data-t]')) b.setAttribute('aria-pressed', b.dataset.t === toolNow()); $('toolname').textContent = $('tool').querySelector(`[data-t=${toolNow()}]`).textContent.trim(); pane('tool'); buttons(); if (fly) flyPlace();
}
// With the side panel hidden, holding a tool, pressing it again or right-clicking it opens its settings beside it: the panel itself, floating and showing this tool alone
let fly = false; const toolNow = () => tool === 'reed' ? 'pen' : tool, noSide = () => document.body.classList.contains('noside');
const toolKey = b => b.dataset.p || b.dataset.t, spotNow = () => paneNow === 'tool' ? toolNow() : paneNow, spotBtn = () => $('tool').querySelector(`[data-${paneNow === 'tool' ? 't' : 'p'}=${spotNow()}]`);      // the button whose settings are in the panel
function flyOpen(t) {
  if (!noSide()) return; const first = !fly; fly = true; if (t === 'copy' || t === 'join' || t === 'layers' || t === 'photo') { if (t !== paneNow) pane(t); } else if (t !== toolNow() || paneNow !== 'tool') setTool(t); document.body.classList.add('fly'); $('flyhead').hidden = false; $('panel').scrollTop = 0; flyPlace(); if (first) { $('panel').classList.remove('pop'); void $('panel').offsetWidth; $('panel').classList.add('pop'); }
}
// On a phone held upright the row of settings lies over the foot of the board when a tool is chosen, and goes by itself or when drawing starts
let optsTimer = 0; const optsRow = () => phone.matches && !land.matches && noSide() && !($('size').parentElement.hidden && $('movehint').hidden);
function optsHide() { clearTimeout(optsTimer); document.body.classList.remove('toolrow'); }
function optsShow() {
  clearTimeout(optsTimer); if (!optsRow()) { optsHide(); return; } document.body.classList.add('toolrow');
  optsTimer = setTimeout(() => { if ($('panel').matches(':active') || document.activeElement === $('livetry')) optsShow(); else optsHide(); }, 4000);
}
function flyShut() { if (!fly) return; fly = false; document.body.classList.remove('fly'); $('flyhead').hidden = true; $('panel').removeAttribute('style'); $('panel').classList.remove('pop'); for (const b of $('tool').children) b.removeAttribute('aria-expanded'); if (paneNow !== 'tool') pane('tool'); }
function flyPlace() {                                       // level with its tool, or above the row of tools on a narrow screen, and always in sight
  const p = $('panel'), b = spotBtn(), r = b.getBoundingClientRect(), s = document.querySelector('.studio').getBoundingClientRect(), row = !land.matches && (small.matches || document.body.classList.contains('full')), end = Math.min(s.bottom, innerHeight) - 8, top = Math.max(s.top, 0) + 8;
  for (const q of $('tool').children) if (q === b) q.setAttribute('aria-expanded', 'true'); else q.removeAttribute('aria-expanded'); $('flyname').textContent = b.textContent.trim(); $('flyicon').replaceChildren(b.querySelector('svg').cloneNode(true)); $('flypin').setAttribute('aria-pressed', pen.flypin);
  if (row) { const t = $('tool').getBoundingClientRect().top; p.style.maxHeight = Math.max(180, Math.min(innerHeight * .6, t - top - 10)) + 'px'; p.style.top = 'auto'; p.style.bottom = s.bottom - t + 10 + 'px'; p.style.transformOrigin = `${r.left + r.width / 2 - s.left - 8}px 100%`; if (!small.matches) p.style.left = Math.max(16, Math.min(s.width - p.offsetWidth - 16, r.left + r.width / 2 - s.left - p.offsetWidth / 2)) + 'px'; return; }
  p.style.bottom = 'auto'; p.style.maxHeight = Math.max(200, end - top) + 'px'; const y = Math.max(top, Math.min(r.top - 10, end - p.offsetHeight)); p.style.top = y - s.top + 'px'; p.style.transformOrigin = `${document.dir === 'rtl' ? '0' : '100%'} ${r.top + r.height / 2 - y}px`;
}
{
  let wait = 0, from = null, held = false; const stop = () => { clearTimeout(wait); wait = 0; for (const b of $('tool').children) b.classList.remove('hold'); };
  on($('tool'), 'pointerdown', e => { held = false; const b = e.target.closest('button'); if (!b || e.button || !noSide()) return; stop(); from = [e.clientX, e.clientY]; b.classList.add('hold'); wait = setTimeout(() => { stop(); held = true; flyOpen(toolKey(b)); }, 380); });
  on($('tool'), 'pointermove', e => { if (wait && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 12) stop(); }); for (const t of ['pointerup', 'pointercancel', 'pointerleave']) on($('tool'), t, stop);
  on($('tool'), 'contextmenu', e => { const b = e.target.closest('button'); if (!b || !noSide()) return; e.preventDefault(); stop(); if (e.pointerType !== 'mouse') held = true; flyOpen(toolKey(b)); });
  on($('tool'), 'click', e => { const b = e.target.closest('button'); if (!b) return; if (held && e.detail) { held = false; return; } held = false; const k = toolKey(b), p = !!b.dataset.p; if (!p && k === toolNow() && !fly && optsRow() && !document.body.classList.contains('toolrow')) optsShow(); else if (noSide() && (p || k === toolNow())) { if (fly && k === spotNow()) flyShut(); else flyOpen(k); } else if (p) pane(paneNow === k ? 'tool' : k); else { setTool(k); optsShow(); } });
  for (const t of ['pointerdown', 'input']) on($('panel'), t, () => { if (document.body.classList.contains('toolrow')) optsShow(); }); on($('ink'), 'pointerdown', optsHide);
  on(document, 'pointerdown', e => { if (fly && !pen.flypin && !e.target.closest(paneNow === 'join' ? '#panel, #tool, .menu, #paper' : '#panel, #tool, .menu')) flyShut(); }, true);
  on(document, 'keydown', e => { if (!fly || e.key !== 'Escape' || live || e.target.matches?.('input[type=text], textarea') || document.querySelector('.menu:popover-open')) return; e.preventDefault(); e.stopPropagation(); const b = spotBtn(); flyShut(); b.focus({ preventScroll: true }); }, true);
  on($('flyx'), 'click', flyShut); on($('flypin'), 'click', () => { pen.flypin = !pen.flypin; savePen(); flyPlace(); });
  new ResizeObserver(() => { if (fly) flyPlace(); }).observe($('p-tool')); for (const q of ['p-copy', 'p-join']) new ResizeObserver(() => { if (fly) flyPlace(); }).observe($(q)); on(window, 'resize', () => { if (fly) flyPlace(); });
}
on($('ink'), 'pointerleave', () => { if ((draft?.hover || pathHot) && !live) { if (draft) draft.hover = null; pathHot = null; redraw(); } });
for (const t of ['keydown', 'keyup']) on(document, t, e => {                         // Shift pressed or released while the pointer rests
  if (e.key === 'Shift' && live?.snap) { if (!e.repeat) resnap(t === 'keydown'); return; }
  if (e.key === 'Shift' && live?.last && !e.repeat) { extend(live.last, t === 'keydown'); wetSoon(); }
});
on(document, 'keydown', e => {
  if (/INPUT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'range' && !(e.target.type === 'checkbox' && (e.ctrlKey || e.metaKey))) return;
  const mod = e.ctrlKey || e.metaKey; if (draft && !live && tool === 'path') { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); endPath(false); return; } if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); unlay(); return; } }
  if (nowPage !== 'draw' && !(e.shiftKey && e.code === 'KeyF') && !(mod && (e.code === 'KeyZ' || e.code === 'KeyY'))) return;
  const keyTool = { KeyB: 'pen', KeyQ: 'reed', KeyP: 'path', KeyE: 'erase', KeyV: 'move', KeyW: 'width', KeyJ: 'knife', KeyA: 'edit', KeyD: 'edit' }[e.code];      // by the key's place, so an Arabic keyboard works too
  if (!mod && !e.altKey && !e.shiftKey && !live && keyTool) { e.preventDefault(); if (isEasy() && !['pen', 'reed', 'erase'].includes(keyTool)) return; if (keyTool === 'reed' && tool === 'reed') pickBrush(otherBrush); setTool(keyTool === 'reed' && tool === 'reed' ? 'pen' : keyTool); return; }
  if (!mod && !e.altKey && e.shiftKey && !live && e.code === 'KeyB') { e.preventDefault(); $('base').click(); say1(pen.base ? tr('الالتصاق بخط السطر يعمل في الأشكال غير المتصلة.', 'Snap to baseline is on, for forms that do not join.') : tr('أوقفت الالتصاق بخط السطر.', 'Snap to baseline is off.')); return; }
  if (!mod && !e.altKey && !live && (e.code === 'BracketLeft' || e.code === 'BracketRight') && ['pen', 'reed', 'erase', 'path'].includes(tool)) {      // [ and ] make the brush thinner and thicker, Shift in bigger steps
    e.preventDefault(); const d = (e.code === 'BracketRight' ? 1 : -1) * (e.shiftKey ? 2 : .5); penWas ??= inkSize; setSize(Math.max(2, Math.min(16, +$('size').value + d))); if (draft) redraw(); relay(); applySizes(); if (tipAt) showTip(tipAt);
    say1(tr('سُمك الفرشاة: ', 'Brush width: ') + $('size').value); return;
  }
  if (!mod && !e.altKey && e.shiftKey && !live && e.code === 'KeyC') { e.preventDefault(); findOpen('add'); return; }
  if (!mod && !e.altKey && e.shiftKey && !live && e.code === 'KeyF') { e.preventDefault(); if (finding()) $('fq').select(); else findOpen(); return; }
  if (!mod && !e.altKey && !e.shiftKey && !live && e.code === 'KeyF') { e.preventDefault(); fullscreen(!document.body.classList.contains('full')); return; }
  if (!mod && !e.altKey && !live && (e.key === 'PageUp' || e.key === 'PageDown')) { e.preventDefault(); step(e.key === 'PageUp' ? 1 : -1); return; }
  if (!mod && !e.altKey && !e.shiftKey && !live && e.key === 'Tab' && (e.target === document.body || e.target === $('ink'))) { e.preventDefault(); sidePanel(!sideOff); return; }
  if (e.key === 'Escape') { if (document.querySelector('.menu:popover-open')) return; if (sel.size || picked.size) { sel.clear(); picked.clear(); nodeBar(); pieceBar(); redraw(); } else fullscreen(false); }
  if (mod && e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
  else if (mod && e.code === 'KeyY') { e.preventDefault(); redo(); }
  else if (mod && e.code === 'KeyV') { clearTimeout(pasteWait); pasteWait = setTimeout(() => { pasteWait = 0; pasteAny(); }, 150); }                 // the paste event usually comes first and cancels this
  else if (mod && chosenPieces().size && e.code === 'KeyC') { e.preventDefault(); copyPieces(); }
  else if (mod && chosenPieces().size && e.code === 'KeyX') { e.preventDefault(); if (copyPieces()) deletePieces(); }
  else if (mod && chosenPieces().size && e.code === 'KeyD') { e.preventDefault(); doublePieces(); }
  else if (!mod && (tool === 'move' || tool === 'edit') && (e.key === ']' || e.key === '[')) { e.preventDefault(); scalePieces(e.key === ']' ? 1.1 : 1 / 1.1); }
  else if (!mod && e.shiftKey && (tool === 'move' || tool === 'edit') && (e.code === 'KeyH' || e.code === 'KeyV')) { e.preventDefault(); flipPieces(e.code === 'KeyH' ? 'h' : 'v'); }
  else if (tool === 'move' && mod && e.code === 'KeyA') { e.preventDefault(); picked.clear(); pickAll(); }
  else if (picked.size && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); deletePieces(); }
  else if (picked.size && /^Arrow/.test(e.key)) { e.preventDefault(); arrowKey(e); }
  else if (tool === 'edit' && mod && e.code === 'KeyA') { e.preventDefault(); selectAll(); nodeBar(); redraw(); }
  else if (sel.size && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); dropNodes(); }
  else if (sel.size && /^Arrow/.test(e.key)) { e.preventDefault(); arrowKey(e); }
  else if (e.target === $('ink') && e.key === 'ArrowLeft') step(en ? -1 : 1);
  else if (e.target === $('ink') && e.key === 'ArrowRight') step(en ? 1 : -1);
});

// ---------- shortcuts for touch ----------
// Holding a finger on a line chooses it from any tool, and the bar of the selection opens; on an empty place, paste and select all open beside the finger. Shift, Alt and Ctrl are keys on the edge of the board: held with one hand while the pen draws, or tapped to stay down.
const acts = { mode: null, at: null, touch: matchMedia('(pointer: coarse)').matches, frame: 0 };      // mode: 'spot' after holding an empty place, 'offer' when a letter opens with something to paste
const icon = id => $(id).querySelector('svg').cloneNode(true), bar = el('div', { id: 'acts', role: 'toolbar', hidden: true, ariaLabel: tr('أوامر المحدد', 'Actions for the selection') }), keyBar = el('div', { id: 'tkeybar', role: 'toolbar', hidden: true, ariaLabel: tr('مفاتيح اللمس', 'Touch keys') }); $('paper').append(bar, keyBar);
const actBtn = (id, t, f) => { const b = el('button', {}, icon(id), el('span', { textContent: t })); on(b, 'click', f); b.dataset.a = id; return b; };
const ACTS = {
  paste: actBtn('ppaste', tr('لصق', 'Paste'), () => { const at = acts.mode === 'spot' ? acts.at : null; acts.mode = null; pasteHere(at); actsSoon(); }),
  all: actBtn('pall', tr('تحديد الكل', 'Select all'), () => { acts.mode = null; setTool('move'); picked.clear(); pickAll(); }),
};
bar.append(...Object.values(ACTS));
const selCopy = actBtn('pcopy', tr('نسخ', 'Copy'), copyPieces), selPaste = actBtn('ppaste', tr('لصق', 'Paste'), () => { pasteHere(); actsSoon(); }); for (const b of [selCopy, selPaste]) b.title = b.textContent; $('selacts').prepend(selCopy, $('pdup'), selPaste);
function actsSoon() { if (!acts.frame) acts.frame = requestAnimationFrame(() => { acts.frame = 0; paintActs(); alignBar(); }); }
function paintActs() {
  const keys = acts.touch && pen.tkeys && ['path', 'move', 'edit', 'knife'].includes(tool); if (keyBar.hidden === keys) { keyBar.hidden = !keys; if (!keys) keysUp(); } if (keys) keyNames();
  const w = work.get(cur.id), b = !w || !some(cur.id) ? null : tool === 'move' && picked.size ? leaning(w) : tool === 'edit' && sel.size ? numFrame() : null, mode = b ? null : acts.mode, busy = !!live && mode !== 'offer';
  document.body.classList.toggle('chosen', !!b && !live); bar.hidden = !acts.touch || !mode || busy || (tool === 'path' && !!draft); if (bar.hidden && (!b || live)) return;
  const W = $('paper').clientWidth, H = $('paper').clientHeight, k = cssPt(), q = dense(), X = x => view.x / q + x * k, Y = y => view.y / q + y * k, low = ($('quick').offsetParent ? 62 : 10) + ($('zoom').offsetParent ? 48 : 0);
  if (b) {                                                  // one bar for what is chosen, at the first of these places that hides least of it: the top of the board, below the selection, the very top, the foot
    const s = $('selbar'), top = small.matches ? 44 : 10, h = s.offsetHeight, turn = tool === 'move' ? Y(turnGrip(w).Y) : Y(b[1]), over = Math.min(Y(b[1]) - 8, turn - 12), under = Math.max(Y(b[3]) + 10, turn + 14), foot = H - low - h, hides = y => Math.max(0, Math.min(y + h, under) - Math.max(y, over)); selPaste.hidden = !clip; $('pdup').disabled = $('pdel').disabled = false;
    s.style.top = [top, Math.max(top, Math.min(foot, under)), 4, foot].reduce((a, y) => hides(y) < hides(a) ? y : a) + 'px'; return;
  }
  ACTS.paste.hidden = false; ACTS.all.hidden = mode !== 'spot' || !has(cur.id); const bw = bar.offsetWidth, bh = bar.offsetHeight; let x = W / 2, y = H - bh - low;
  if (mode === 'spot') { x = X(acts.at[0]); y = Y(acts.at[1]) - bh - 22; if (y < 34) y = Y(acts.at[1]) + 26; }
  bar.style.left = Math.max(8, Math.min(W - bw - 8, x - bw / 2)) + 'px'; bar.style.top = Math.max(8, Math.min(H - bh - 8, y)) + 'px';
}
on(document, 'pointerdown', e => { const t = e.pointerType !== 'mouse'; if (t !== acts.touch) { acts.touch = t; actsSoon(); } }, true);
on($('ink'), 'pointerdown', () => { if (acts.mode) { acts.mode = null; } actsSoon(); }); for (const t of ['pointerup', 'pointercancel']) on($('ink'), t, actsSoon);
on($('ink'), 'contextmenu', e => { if (e.pointerType !== 'mouse') e.preventDefault(); });
let holdTimer = 0; function holdStop() { clearTimeout(holdTimer); holdTimer = 0; }
function holdStart(e) { const { clientX, clientY } = e; holdStop(); holdTimer = setTimeout(() => { holdTimer = 0; held1(clientX, clientY); }, 520); }
function held1(clientX, clientY) {                          // a finger rested on the board
  if (!gesture || fingers.size !== 1 || draft || paneNow === 'join' || live && (!live.touch || live.snap || live.path || live.edge || live.jh || live.sc || live.t)) return;
  dropStroke(); settle(); gesture.moved = gesture.held = true; lastTap = 0; const a = pos({ clientX, clientY }), hit = some(cur.id) ? (tidy(), pieceAt(a, 22 / cssPt())) : null; acts.mode = null;
  if (hit) { const keep = tool === 'move' && hit.every(i => picked.has(i)); if (tool !== 'move') setTool('move'); if (!keep) { picked.clear(); hit.forEach(i => picked.add(i)); } redraw(); pieceBar(); }
  else { if (picked.size || sel.size) { picked.clear(); sel.clear(); redraw(); pieceBar(); } acts.mode = 'spot'; acts.at = a; }
  navigator.vibrate?.(8); actsSoon();
}
const softKeys = new Map(), KEYS = { Shift: 'shiftKey', Alt: 'altKey', Control: 'ctrlKey' }, softBtn = {};      // key -> held or locked
for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) on(window, t, e => { if (softKeys.size && e.target === $('ink')) for (const k of softKeys.keys()) Object.defineProperty(e, KEYS[k], { value: true }); }, true);
function softKey(k, down, lock) {
  if (down) softKeys.set(k, lock ? 'lock' : 'hold'); else if (!softKeys.delete(k)) return; softBtn[k].setAttribute('aria-pressed', down); softBtn[k].classList.toggle('lock', !!(down && lock));
  document.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: k, shiftKey: softKeys.has('Shift'), altKey: softKeys.has('Alt'), ctrlKey: softKeys.has('Control'), cancelable: true }));
}
function keysUp() { for (const k of [...softKeys.keys()]) softKey(k, false); }
function keyNames() {
  const m = { path: [tr('زاوية', 'Angle'), tr('تحويل', 'Convert'), tr('النقاط', 'Points')], move: [tr('استقامة', 'Straight'), tr('نسخة', 'Copy'), tr('النقاط', 'Points')], edit: [tr('أضف', 'Add'), tr('تحويل', 'Convert'), null], knife: [tr('استقامة', 'Straight'), tr('تقسيم', 'Split'), tr('قطع', 'Cut')] }[tool];
  Object.keys(KEYS).forEach((k, i) => { softBtn[k].hidden = !m[i]; softBtn[k].lastChild.textContent = m[i] || ''; });
}
for (const [k, n] of [['Shift', 'Shift'], ['Alt', 'Alt'], ['Control', 'Ctrl']]) {
  const b = softBtn[k] = el('button', { title: tr('اضغط مع الرسم، أو المس مرة ليبقى مضغوطًا', 'Hold while you work, or tap once to keep it down') }, el('b', { textContent: n }), el('span')); b.setAttribute('aria-pressed', 'false'); let t = 0, was = false, used = false;
  on(b, 'pointerdown', e => { if (e.button) return; e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* synthetic event */ } was = softKeys.has(k); t = performance.now(); used = false; softKey(k, true); on($('ink'), 'pointerdown', () => { used = true; }, { once: true }); });
  for (const u of ['pointerup', 'pointercancel']) on(b, u, () => { if (!t) return; const tap = u === 'pointerup' && !used && performance.now() - t < 350; t = 0; if (tap && !was) softKey(k, true, true); else softKey(k, false); });
  on(b, 'click', e => { if (!e.detail) softKey(k, !softKeys.has(k), true); }); keyBar.append(b);      // from a keyboard or a screen reader
}
on(window, 'blur', keysUp);

// ---------- a photo behind the letter, to draw over ----------
// One for each cell, kept apart from the drawings on this device only: {b: the picture's bytes, x, y, s: cell points to a pixel, f: s when it fits the cell, a: transparency %, h: hidden}
let photo = null, photoTurn = 0; const photoPts = new Map();
const photoNow = c => photo?.id === c.id && !photo.h ? photo : null;
const photoKeep = () => { const { id, img, ...d } = photo; store.keep('#p:' + id, d); };
const photoImg = async blob => { const img = new Image(), u = URL.createObjectURL(blob); try { img.src = u; await img.decode(); if (!img.naturalWidth) throw new Error('no size'); return img; } finally { URL.revokeObjectURL(u); } };
async function photoOpen() {                                // the photo of the letter that was just opened
  if (photo?.id === cur.id) return; const id = cur.id, n = ++photoTurn; photo = null; photoMove(false); photoInfo();
  const d = await store.read('#p:' + id), img = d && await photoImg(new Blob([d.b])).catch(() => null); if (!img || n !== photoTurn) return; photo = { ...d, id, img }; photoInfo(); repaint();
}
async function photoTake(file) {
  const id = cur.id, c = cur, n = ++photoTurn; let img, b;
  try {                                                     // drawn again no larger than the board needs, on white, so a sheet from a camera stays light to keep
    const big = await photoImg(file), k = Math.min(1, 2000 / Math.max(big.naturalWidth, big.naturalHeight)), v = el('canvas', { width: Math.max(1, Math.round(big.naturalWidth * k)), height: Math.max(1, Math.round(big.naturalHeight * k)) }), g = v.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, v.width, v.height); g.drawImage(big, 0, 0, v.width, v.height); const j = await new Promise(r => v.toBlob(r, 'image/jpeg', .85)); b = await j.arrayBuffer(); img = await photoImg(j);
  } catch { say1(tr('تعذّر فتح الصورة. جرّب صورة JPG أو PNG.', 'Couldn’t open the photo. Try a JPG or PNG.')); return; }
  if (n !== photoTurn || cur.id !== id) return; const f = .9 * Math.min(c.w / img.naturalWidth, T.h / img.naturalHeight);
  photo = { id, img, b, s: f, f, x: (c.w - img.naturalWidth * f) / 2, y: (T.h - img.naturalHeight * f) / 2, a: photo?.a ?? 60, h: false }; photoKeep(); photoInfo(); photoMove(true);
}
function photoInfo() {
  $('photobox').hidden = !photo; $('photoadd').textContent = photo ? tr('استبدل الصورة', 'Replace the photo') : tr('أضف صورة', 'Add a photo'); if (!photo) return;
  $('photoa').value = photo.a; $('photoav').textContent = photo.a + '%'; const z = Math.round(photo.s / photo.f * 100); $('photos').value = z; $('photosv').textContent = z + '%'; $('photohide').textContent = photo.h ? tr('أظهر الصورة', 'Show the photo') : tr('أخفِ الصورة', 'Hide the photo');
}
function photoTo(k, ax, ay, dx = 0, dy = 0) {               // stretched about a point of the cell, then moved; some of it always stays over the cell
  const p = photo, s = Math.max(p.f * .1, Math.min(p.f * 6, p.s * k)), q = s / p.s, W = p.img.naturalWidth * s, H = p.img.naturalHeight * s, hold = (v, size, room) => Math.max(room * .2 - size, Math.min(room * .8, v));
  p.x = hold(ax + (p.x - ax) * q + dx, W, cur.w); p.y = hold(ay + (p.y - ay) * q + dy, H, T.h); p.s = s; photoInfo(); repaint();
}
function photoMove(on) { on &&= !!photo; photoPts.clear(); $('photograb').hidden = !on; if (!on) return; if (photo.h) { photo.h = false; photoKeep(); photoInfo(); } endPath(false); flyShut(); repaint(); $('photodone').focus({ preventScroll: true }); }
on($('photoadd'), 'click', () => $('photoin').click()); on($('photoin'), 'change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) photoTake(f); });
on($('photoa'), 'input', () => { photo.a = +$('photoa').value; photoInfo(); repaint(); }); on($('photos'), 'input', () => photoTo($('photos').value / 100 * photo.f / photo.s, photo.x + photo.img.naturalWidth * photo.s / 2, photo.y + photo.img.naturalHeight * photo.s / 2)); for (const k of ['photoa', 'photos']) on($(k), 'change', photoKeep);
on($('photomove'), 'click', () => photoMove(true)); on($('photodone'), 'click', () => { photoMove(false); $('ink').focus({ preventScroll: true }); });
on($('photohide'), 'click', () => { photo.h = !photo.h; if (photo.h) photoMove(false); photoKeep(); photoInfo(); repaint(); });
on($('photodel'), 'click', () => { store.keep('#p:' + photo.id, null); photo = null; photoMove(false); photoInfo(); repaint(); say1(tr('حُذفت الصورة، ورسمك باقٍ.', 'Photo deleted. Your drawing stays.')); });
{
  const g = $('photograb'), at = p => { const l = [...p.values()], m = [0, 1].map(i => l.reduce((n, q) => n + q[i], 0) / l.length); return { m, d: l.length > 1 ? Math.hypot(l[0][0] - l[1][0], l[0][1] - l[1][1]) : 0 }; };
  const unit = ([x, y]) => { const r = $('ink').getBoundingClientRect(), q = dense(); return [((x - r.left) * q - view.x) / scale, ((y - r.top) * q - view.y) / scale]; };
  on(g, 'pointerdown', e => { if (e.target.closest('#photobar') || e.button) return; e.preventDefault(); try { g.setPointerCapture(e.pointerId); } catch { /* synthetic event */ } if (photoPts.size < 2) photoPts.set(e.pointerId, [e.clientX, e.clientY]); });
  on(g, 'pointermove', e => { if (!photo || !photoPts.has(e.pointerId)) return; const a = at(photoPts); photoPts.set(e.pointerId, [e.clientX, e.clientY]); const b = at(photoPts), p = unit(a.m), q = unit(b.m); photoTo(a.d > 8 ? b.d / a.d : 1, ...p, q[0] - p[0], q[1] - p[1]); });
  for (const t of ['pointerup', 'pointercancel']) on(g, t, e => { if (photoPts.delete(e.pointerId) && photo) photoKeep(); });
  let keep = 0; on(g, 'wheel', e => { e.preventDefault(); e.stopPropagation(); if (!photo) return; photoTo(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * .002), ...unit([e.clientX, e.clientY])); clearTimeout(keep); const was = photo; keep = setTimeout(() => { if (photo === was) photoKeep(); }, 300); }, { passive: false });
  on(document, 'keydown', e => { if (g.hidden || e.key !== 'Escape') return; e.preventDefault(); e.stopPropagation(); $('photodone').click(); }, true);
}

// ---------- the menu under the letter's name ----------
const formsOf = c => c.k === 'dots' ? dotCells() : c.k === 'own' ? [c] : T.cells.filter(o => o.k === c.k && o.t === c.t && o.n === c.n);
function letterMenu() {
  const part = (head, l, text) => l.length ? [el('p', { textContent: head }), el('div', {}, ...l.map(c => {
    const t = el('button', { className: 'lt' }, el('canvas', { width: 168, height: Math.round(168 * T.h / c.w) }), el('span', { textContent: text(c) })); t.dataset.id = c.id; if (c === cur) t.setAttribute('aria-current', 'true'); thumb(t);
    const state = !has(c.id) ? tr('لم يُرسم بعد', 'Not drawn yet') : pending(c) ? (lacks(c) ? tr('ينقصه: ', 'Missing: ') + lacks(c) : tr('غير مكتمل', 'Unfinished')) : tr('مرسوم', 'Drawn'); t.title = [title(c), sub(c), state].filter(Boolean).join(comma); t.setAttribute('aria-label', t.title);
    on(t, 'click', () => { $('lettermenu').hidePopover(); if (c !== cur) show(c); $('ink').focus({ preventScroll: true }); }); return t;
  }))] : [];
  const forms = formsOf(cur); $('lettermenu').replaceChildren(...part(cur.k === 'dots' ? tr('النقاط', 'Dots') : tr('أشكال الحرف', 'Forms of this letter'), forms.length > 1 ? forms : [], c => c.k === 'dots' ? c.n : FORM[c.f]), ...part(tr('حروف لها الهيكل نفسه', 'Letters with the same body'), siblings(cur), title));
}
// ---------- cells overview ----------
function tabs() {
  if (group === 'feat' && !T.cells.some(c => c.k === 'feat')) group = 'letter';
  $('tabs').replaceChildren(...GROUPS.filter(([k]) => k !== 'feat' || T.cells.some(c => c.k === 'feat')).map(([k, n]) => {      // the features of a font one opened, while it is open
    const all = k === 'dots' ? dotCells() : T.cells.filter(c => sect(c) === k && wanted(c)), b = el('button', { role: 'tab' }, n, el('small', { textContent: all.length ? `${all.filter(ready).length}/${all.length}` : '' }));
    b.setAttribute('aria-selected', k === group); on(b, 'click', () => { const c = !picking && (all.find(q => !has(q.id)) || all[0]); if (c) show(c); else { group = k; tabs(); tiles(); } }); return b;
  }));
}
// Only the tiles in sight, or nearly, are painted; the others wait until they are scrolled to
const inSight = new IntersectionObserver(l => { for (const e of l) { const t = e.target; t.near = e.isIntersecting; if (t.near && t.late) thumb(t); } }, { rootMargin: '500px' });
function thumb(t) {
  const c = byId.get(t.dataset.id), v = t.firstChild, k = v.width / c.w, g = v.getContext('2d'), h = has(c.id);
  t.classList.toggle('has', h); t.classList.toggle('wait', h && pending(c)); t.late = !t.near && t.classList.contains('tile'); if (t.late) return; if (c.k === 'dots') paintDots(g, c); else if (h) paintWhole(g, c, work.get(c.id)); else paintGuide(g, k, c, true);
}
const KINDS = ['letter', 'digit', 'sign', 'lig'];
function cardCounts() { for (const c of $('tiles').querySelectorAll('.lcard')) { const l = [...c.lastChild.children], n = l.filter(t => ready(byId.get(t.dataset.id))).length; c.querySelector('small').textContent = tr(`${n} من ${l.length}`, `${n} of ${l.length}`); } }
function tiles() {
  inSight.disconnect(); $('tiles').className = group === 'swash' || group === 'own' ? 'wide' : '';
  $('langs').hidden = group !== 'ext'; if (group === 'ext') {
    const l = T.cells.filter(c => sect(c) === 'ext' && wanted(c)); $('langs').replaceChildren(el('p', { textContent: l.length ? tr('تظهر هنا حروف اللغات التي اخترتها. وإن نسخت هيكل حرف عربي مثل «ب» فسيصل إلى أخواته هنا أيضًا.', 'The letters of the languages you chose appear here. Copying the body of an Arabic letter such as “ب” reaches its sisters here too.') : tr('اختر لغة أو أكثر لتظهر حروفها التي ليست في العربية.', 'Choose one or more languages to see the letters they add to Arabic.') }), el('div', {}, ...X.langs.map(([k, n]) => { const b = el('button', { textContent: named(n) }); b.setAttribute('aria-pressed', pen.langs.includes(k)); on(b, 'click', () => { pen.langs = pen.langs.includes(k) ? pen.langs.filter(q => q !== k) : [...pen.langs, k]; savePen(); tabs(); tiles(); count(); }); return b; })));
  }
  const cards = ['letter', 'ext', 'swash'].includes(group), made = (group === 'dots' ? dotCells() : T.cells.filter(c => sect(c) === group && wanted(c))).sort((a, b) => group === 'ext' ? KINDS.indexOf(a.k) - KINDS.indexOf(b.k) : 0).map(c => {
    const w = c.w > 200 ? 440 : 240, t = el('button', { className: 'tile' }, el('canvas', { width: w, height: Math.round(w * T.h / c.w) }), el('span', { textContent: cards ? sub(c).replace(' الكلمة', '') || title(c) : [title(c), sub(c)].filter(Boolean).join(comma) })); t.title = [title(c), sub(c)].filter(Boolean).join(comma); if (cards) t.setAttribute('aria-label', t.title);
    t.dataset.id = c.id; t.setAttribute('aria-current', c === cur); on(t, 'click', e => { if (!picking && nowPage === 'letters' && e.detail && plusHit(e, t)) { $('svgin').click(); svgTarget = c; return; } if (!picking && (e.ctrlKey || e.metaKey || e.shiftKey)) { if (nowPage !== 'letters') setPage('letters'); picking = new Set(); tabs(); } if (!picking) show(c, true); else if (canDrop(c)) pickTile(c, e.shiftKey); }); thumb(t); inSight.observe(t); return t;
  }); const sets = []; if (cards) for (const t of made) { const c = byId.get(t.dataset.id), k = c.k + c.t; if (sets.at(-1)?.k !== k) sets.push({ k, name: title(c), l: [] }); sets.at(-1).l.push(t); }      // the forms of a letter on one card
  $('tiles').replaceChildren(...(cards ? sets.map(o => el('div', { className: 'lcard' }, el('h3', {}, o.name, el('small')), el('div', {}, ...o.l))) : made)); cardCounts();
  if (group === 'own' && !picking) { const b = el('button', { id: 'addown', className: 'tile', innerHTML: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>' }, tr('أضف محرفًا', 'Add a glyph')); on(b, 'click', openOwn); $('tiles').append(b); }
  pickBar(); tileInSight();
}
// ---------- glyphs of one's own ----------
function openOwn() { const d = $('owndlg'); $('ownt').value = $('ownn').value = ''; $('ownerr').hidden = true; d.querySelector('[value=draw]').checked = true; ownKind(); d.showModal(); }
function ownKind() { const blank = document.querySelector('[name=ownk]:checked').value === 'blank'; $('ownwrow').hidden = !blank; $('ownwv').textContent = $('ownw').value; }
for (const r of document.querySelectorAll('[name=ownk]')) on(r, 'change', ownKind); on($('ownw'), 'input', ownKind); on($('owncancel'), 'click', () => $('owndlg').close());
on($('ownform'), 'submit', e => {
  e.preventDefault(); const blank = document.querySelector('[name=ownk]:checked').value === 'blank', bad = m => { $('ownerr').textContent = m; $('ownerr').hidden = false; }; let t = $('ownt').value.normalize('NFC').trim();
  const there = t && T.cells.find(c => c.t === t && c.k !== 'swash'); if (there) { if (there.k === 'own') return bad(tr('أضفت هذا المحرف من قبل.', 'You have already added this glyph.')); $('owndlg').close(); show(there, true); say1(tr('هذا موجود في الخانات أصلًا، فتحته لك.', 'This one is already on the list, so I opened it.')); return; }
  if ([...t].length > 24) return bad(tr('اكتب 24 حرفًا كحد أقصى.', 'Type 24 characters at most.')); if (blank && [...t].length > 1) return bad(tr('المحرف الفارغ يكون لحرف واحد، أو اترك الخانة فارغة.', 'A blank glyph stands for a single character, or leave the box empty.'));
  let uid; if (!t) { t = newCode(); uid = newUid(); }                        // no character given: a private code of its own
  const o = { id: 'own:' + t, t, n: $('ownn').value.trim() || (/[\ue000-\uf8ff]/.test(t) ? tr(`محرف ${own.length + 1}`, `Glyph ${own.length + 1}`) : t), ...(blank && { blank: true, adv: +$('ownw').value }), ...(uid && { uid }) }, c = cellOf(o);
  own.push(o); saveOwn(); T.cells.push(c); byId.set(c.id, c); $('owndlg').close(); group = 'own'; show(c, true); tiles(); count(); say1(blank ? tr('أضفت محرفًا فارغًا.', 'Blank glyph added.') : tr('محرف جديد! ارسمه كما تحب.', 'A new glyph! Draw it any way you like.'));
});
function ownBar() {
  const c = cur.k === 'own' ? cur : null; $('ownbar').hidden = !c; if (!c) return; const one = [...c.t].length === 1, code = one ? 'U+' + c.t.codePointAt(0).toString(16).toUpperCase().padStart(4, '0') : '';
  $('partname').hidden = !c.part; if (c.part && document.activeElement !== $('partname')) $('partname').value = c.n; $('owncopy').hidden = $('owntry').hidden = !!c.part;
  $('owntext').textContent = c.part ? tr('جزء مشترك: عدّله هنا فيتغير في كل حرف يستعمله. لا يدخل الخط وحده.', 'A shared part: change it here and every glyph that uses it changes. It is not a glyph of the font by itself.') : c.blank ? tr(`محرف فارغ بعرض ${c.adv} (${code}).`, `Blank glyph, ${c.adv} wide (${code}).`) : !one ? tr(`عندما تُكتب «${c.t}» يظهر رسمك مكانها كلها.`, `Whenever “${c.t}” is typed, your drawing takes its place.`) : /[\ue000-\uf8ff]/.test(c.t) ? tr(`محرف خاص بك (${code}). ليس له زر في لوحة المفاتيح، فانسخه والصقه حيث تريد.`, `A glyph of your own (${code}). No key types it, so copy it and paste it where you want.`) : tr(`يظهر عند كتابة «${c.t}» (${code}).`, `Appears when you type “${c.t}” (${code}).`);
}
on($('owncopy'), 'click', async () => { try { await navigator.clipboard.writeText(cur.t); $('owncopy').textContent = tr('نُسخ', 'Copied'); } catch { $('owncopy').textContent = tr('تعذّر النسخ', 'Couldn’t copy'); } setTimeout(() => { $('owncopy').textContent = tr('انسخ المحرف', 'Copy glyph'); }, 1500); });
on($('owntry'), 'click', async () => { if (!T.cells.some(ready)) return; await make(); $('try').value += ($('try').value ? ' ' : '') + cur.t; delete $('try').dataset.auto; grow(); });
let delArm = 0; on($('owndel'), 'click', () => {
  if (!delArm) { $('owndel').textContent = tr('اضغط مرة أخرى', 'Press again'); delArm = setTimeout(() => { delArm = 0; $('owndel').textContent = tr('احذف المحرف', 'Delete glyph'); }, 3500); return; } clearTimeout(delArm); delArm = 0; $('owndel').textContent = tr('احذف المحرف', 'Delete glyph');
  dropCells([cur]);
});
function dropCells(list) {                                  // drawings go, and a glyph of one's own leaves the list with them; the note takes it all back
  endPath(false); settle(); sel.clear(); picked.clear(); warn(null); const ids = new Set(list.map(c => c.id)), old = new Map(), tab = group;
  old.ly = new Map(); old.gone = [...own.entries()].filter(([, o]) => ids.has(o.id)); for (const [, o] of old.gone) spent.add(o.t); for (const id of ids) { old.set(id, work.get(id)); work.delete(id); if (layers.has(id)) { old.ly.set(id, layers.get(id)); layers.delete(id); } }
  if (old.gone.length) {
    own.splice(0, own.length, ...own.filter(o => !ids.has(o.id))); syncOwn();
    for (const o of [...T.cells, ...DOTS]) { const w = work.get(o.id), l = w?.strokes.some(s => s.comp && ids.has(s.src)) && renew(o.id, w.strokes, ids); if (l) { old.set(o.id, w); work.set(o.id, { ...w, strokes: l }); touched(o.id); } }      // what was built on it keeps its shape
  }
  for (const id of ids) touched(id); old.then = new Map([...old.keys()].map(id => [id, versions.get(id)]));      // what is drawn again after this is not undone
  $('notetext').textContent = tr(`المحارف المحذوفة: ${ids.size}.`, `Glyphs deleted: ${ids.size}.`);
  before = old; old.n = ++editSeq; step1(); buttons(); gapsWas = null; show(byId.has(cur.id) ? cur : T.cells.find(q => q.k === 'own') || T.cells.find(q => q.t === 'ب')); group = picking ? tab : group; tiles(); count();
  $('note').hidden = false; clearTimeout(noteTimer); noteTimer = setTimeout(() => { $('note').hidden = true; }, 30000);
}
// ---------- choosing many glyphs in the list, to size, turn or delete them ----------
let picking = null, pickFrom = null, pickArm = 0;           // the ids that are chosen, or null when the list just opens glyphs
const canDrop = c => !!c && wanted(c) && (has(c.id) || c.k === 'own');
function pickMode(on) { picking = on ? new Set() : null; pickFrom = null; tabs(); tiles(); if (!on) $('pickbtn').focus({ preventScroll: true }); }
function pickTile(c, range) {
  const ids = [...document.querySelectorAll('#tiles .tile[data-id]')].map(t => t.dataset.id), a = ids.indexOf(pickFrom), b = ids.indexOf(c.id);
  if (range && a >= 0) ids.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(id => picking.add(id)); else if (!picking.delete(c.id)) picking.add(c.id); pickFrom = c.id; pickBar();
}
function pickBar() {
  clearTimeout(pickArm); pickArm = 0; $('pickbtn').hidden = !!picking; $('pickbar').hidden = !picking; $('tiles').classList.toggle('picking', !!picking); if (!picking) return;
  for (const id of picking) if (!canDrop(byId.get(id))) picking.delete(id); const here = [...document.querySelectorAll('#tiles .tile[data-id]')], free = here.filter(t => canDrop(byId.get(t.dataset.id))), n = picking.size;
  for (const t of here) { t.setAttribute('aria-pressed', picking.has(t.dataset.id)); t.setAttribute('aria-disabled', !free.includes(t)); }
  const undo = !n && before?.then; $('picktext').textContent = n ? tr(`المحدد: ${n}`, `Selected: ${n}`) : undo ? $('notetext').textContent : tr('اضغط المحارف التي تريدها.', 'Press the glyphs you want.'); $('pickundo').hidden = !undo;
  $('pickall').disabled = !free.length; $('pickall').textContent = free.length && free.every(t => picking.has(t.dataset.id)) ? tr('ألغِ التحديد', 'Clear') : tr('حدّد الكل هنا', 'Select all here');
  const i = $('pickwide'), l = [...picking].map(id => widthNow(byId.get(id))).filter(Boolean).map(v => Math.round(v * 10) / 10), lo = Math.min(...l), hi = Math.max(...l); i.placeholder = l.length && lo !== hi ? lo + '–' + hi : ''; if (i.value === (i.dataset.was || '')) i.value = i.dataset.was = l.length && lo === hi ? lo : '';      // a width typed by hand stays
  $('pickgo').disabled = !n; $('pickdel').disabled = !n; $('pickdel').textContent = tr('احذف', 'Delete'); $('pickdel').classList.remove('sure');
}
function reshaped(w, [cx, py, cy], f, deg) {                // a whole drawing made f times as large from cx, py, then turned around its middle
  const my = py + (cy - py) * f, fm = w.strokes.filter(s => s.fm).map(s => { const [x, y] = middle(boxAll(open([s], null, 0))), [a, b] = spun((x - cx) * f, py + (y - py) * f - my, deg); return shift(s, cx + a - x, my + b - y); });      // a dot the open font sets by its own rules is one glyph for all letters: it goes along and keeps its size
  w = { ...w, strokes: w.strokes.filter(s => !s.fm) }; if (!clean(w.strokes, w.mask)) w = { ...w, strokes: flat(w.strokes, w.mask, w.simp || 0), mask: null }; const all = entries(w), { t, own } = editable(w, all.map((_, i) => i));
  own.forEach((o, i) => { const e = all[i], lean = e.s.tl || 0; resize(o, f, f, cx - e.x, py - e.y); if (deg) { rotate(o, deg, cx - e.x, my - e.y); lean1(o, lean + deg); } }); return { ...t, strokes: [...tied(t.strokes), ...fm], redo: [] };
}
const smallCell = c => c.k === 'mark' || c.k === 'dots', widthNow = c => unitOf(smallCell(c), [c]);
/** the lines of one glyph f times as wide. What was tied to another glyph is marked as changed here, or the next update from there would undo it */
function widened(c, strokes, f) {
  const l = strokes.filter(s => s.m !== 'snap'); return sized(c, l, f, smallCell(c) ? f : 1).strokes.flatMap((s, i) => s === l[i] || s.m !== 'copy' || s.dot != null ? [s] : s.comp ? untied(s) : [{ ...s, edited: 1 }]);
}
const reshapeMany = (list, f, deg, wide) => bulk(async () => {      // wide: the width every glyph ends with, or null to leave it
  const moves = f !== 1 || deg; let n = 0, t = performance.now();
  for (const c of list) {
    const w = work.get(c.id); if (!w || !has(c.id)) continue; const L = layers.get(c.id), parts = [w, ...(L ? L.list.filter((l, j) => j !== L.i && l.w).map(l => l.w) : [])];
    const b = parts.reduce((b, w) => { const all = entries(clean(w.strokes, w.mask) ? w : { ...w, strokes: flat(w.strokes, w.mask, w.simp || 0), mask: null }), q = boxOfAll(all, all.map((_, i) => i)); return q ? growBox(b, q) : b; }, null); if (!b) continue;
    const small = smallCell(c), cy = (b[1] + b[3]) / 2, at = [(b[0] + b[2]) / 2, small ? cy : c.base, cy];      // letters keep standing on the line; marks and dots keep their middle
    const go = g => { const l = layers.get(c.id); if (l) layers.set(c.id, { ...l, list: l.list.map((q, j) => j === l.i || !q.w ? q : { ...q, w: g(q.w) }) }); work.set(c.id, g(work.get(c.id))); };
    if (moves) go(w => reshaped(w, at, f, deg)); const now = wide && widthNow(c), k = now ? wide / now : 1; if (!moves && Math.abs(k - 1) < .001) continue;
    const a = c.k === 'mark' && gaps.anc[c.id]; if (a) gaps.anc[c.id] = a.map(p => p && [at[0] + (p[0] - at[0]) * f, at[1] + (p[1] - at[1]) * f].map(v => Math.round(v * 100) / 100));
    if (k !== 1) { const w0 = work.get(c.id); go(w => ({ ...w, strokes: widened(c, solid(w).strokes, k), mask: null, redo: [] })); spotsFollow(c, w0, work.get(c.id)); }
    touched(c.id); syncSoon(c.id); n++; if (performance.now() - t > 30) { await new Promise(r => setTimeout(r)); t = performance.now(); }
  }
  if (!n) { if (!list.some(widthNow)) say1(tr('لا حبر هنا يتغيّر سُمكه.', 'There is no ink here whose width can change.')); return; } roomed(); redraw(); count(); say1(tr(`تغيّرت المحارف المحددة، وعددها ${n}.`, `Changed ${many(n, 'glyph')}.`));
});
on($('pickgo'), 'click', async () => {
  const f = readNum($('picksize').value), deg = readNum($('pickturn').value); if (f == null || deg == null || f < 10 || f > 500) { say1(tr('اكتب حجمًا بين 10 و500، وزاوية بالأرقام.', 'Type a size from 10 to 500, and an angle in digits.')); return; }
  const t = $('pickwide'), wide = t.value === (t.dataset.was || '') || !t.value.trim() ? null : readNum(t.value) ?? NaN; if (wide != null && !(wide >= 1 && wide <= 40)) { say1(tr('اكتب سُمكًا بين 1 و40.', 'Type a width from 1 to 40.')); return; }
  const list = [...picking].map(id => byId.get(id)).filter(canDrop); if (!list.length || (f === 100 && !(deg % 360) && wide == null)) return; $('pickgo').disabled = true; try { await reshapeMany(list, f / 100, -deg % 360 || 0, wide); } finally { $('picksize').value = 100; $('pickturn').value = 0; t.value = t.dataset.was = ''; pickBar(); }
});
for (const k of ['pickwide', 'picksize', 'pickturn']) on($(k), 'keydown', e => { if (e.key === 'Escape') return; e.stopPropagation(); if (e.key === 'Enter') $('pickgo').click(); });
on($('pickbtn'), 'click', () => pickMode(true)); on($('pickdone'), 'click', () => pickMode(false)); on($('pickundo'), 'click', () => $('unfill').click());
on($('pickall'), 'click', () => { const l = [...document.querySelectorAll('#tiles .tile[data-id]')].map(t => t.dataset.id).filter(id => canDrop(byId.get(id))), all = l.every(id => picking.has(id)); for (const id of l) if (all) picking.delete(id); else picking.add(id); pickBar(); });
on($('pickdel'), 'click', () => {
  if (!pickArm) { pickBar(); if (!picking.size) return; $('pickdel').textContent = tr(`اضغط مرة أخرى لحذف ${picking.size}`, `Press again to delete ${picking.size}`); $('pickdel').classList.add('sure'); pickArm = setTimeout(pickBar, 4000); return; }
  clearTimeout(pickArm); pickArm = 0; const l = [...picking].map(id => byId.get(id)).filter(canDrop); picking.clear(); if (l.length) dropCells(l); else pickBar();
});
for (const id of ['tiles', 'pickbar']) on($(id), 'keydown', e => { if (!picking) return; if (e.key === 'Escape') pickMode(false); else if (e.key === 'Delete' || e.key === 'Backspace') $('pickdel').click(); else return; e.preventDefault(); e.stopPropagation(); });      // these keys belong to the list now, not to the board
function count() {
  const n = T.cells.filter(c => ready(c) && !c.part).length, all = T.cells.filter(c => !c.part && (!c.ex || (c.ex === 'lang' && wanted(c)) || ready(c))).length; teach(n);
  $('done').textContent = n; $('total').textContent = tr(`من ${all} شكلًا، ولا يلزم إكمالها`, `of ${all} glyphs, no need to do them all`);
  $('fill').style.width = n / all * 100 + '%'; if (!making) $('make').disabled = !n; tabs(); cardCounts();
}
// One short message at a time, over whatever screen is open
let cheerTimer = 0, said = -1, taught = false; function say1(t, ms = 3500) { $('cheer').textContent = t; $('cheer').hidden = false; clearTimeout(cheerTimer); cheerTimer = setTimeout(() => { $('cheer').hidden = true; }, ms); }
function teach(n) {                                         // the first letter drawn with a join
  const more = said >= 0 && n > said; said = n; if (!more || taught || !join.on || !joins(cur) || !has(cur.id) || rawOf(cur)) return;
  taught = true; say1(tr('الأزرق طرف الوصلة، والباهت زائد لا يدخل في الخط. غيّر طولها من قسم «الوصلة».', 'Blue is the end of the join, and the faint part stays out of the font. Change its length under “Join”.'), 7000);
}
let armed = 0, making = false;
on($('wipe'), 'click', () => {
  const reset = () => { clearTimeout(armed); armed = 0; $('wipe').textContent = tr('حذف كل الرسومات', 'Delete all drawings'); $('wipe').classList.remove('sure'); };
  if (!armed) { $('wipe').textContent = tr('اضغط للتأكيد', 'Press to confirm'); $('wipe').classList.add('sure'); armed = setTimeout(reset, 4000); return; }
  reset(); (before = new Map(work)).n = ++editSeq; gapsWas = gaps; gaps = { ...roomOf(), upm: gaps.upm }; saveRoom(); const n = T.cells.filter(c => has(c.id)).length; before.ly = new Map(layers); layers.clear(); work.clear(); traced.clear(); widths.clear(); store.clear(); saveBase(); $('result').hidden = true; tiles(); fit(); count();
  if (n) { $('notetext').textContent = tr(`حُذفت كل الرسومات (${n}).`, `All drawings deleted (${n}).`); $('note').hidden = false; clearTimeout(noteTimer); noteTimer = setTimeout(() => { $('note').hidden = true; }, 30000); $('filemenu').hidePopover?.(); $('note').scrollIntoView({ block: 'nearest' }); }
});

// ---------- worksheet down and up ----------
// The sheet and the code that reads it are files of their own, fetched the first time they are needed
const here = document.currentScript.src, sheetUrl = new URL(__PDF__, here).href, fetched = new Map();
const script = src => { if (!fetched.has(src)) fetched.set(src, new Promise((ok, no) => { const s = el('script', { src: new URL(src, here).href }); s.onload = ok; s.onerror = () => { fetched.delete(src); s.remove(); no(new Error('not loaded: ' + src)); }; document.head.append(s); })); return fetched.get(src); };      // plain scripts, as modules do not open from a folder
async function getReader() { const folder = location.protocol === 'file:', [, pdf] = await Promise.all([script(__READER__), folder ? script(__PDFJS__).then(() => Uint8Array.from(atob(globalThis.yadawiSheet), c => c.charCodeAt(0))) : fetch(sheetUrl).then(async r => { if (!r.ok) throw new Error('sheet ' + r.status); return new Uint8Array(await r.arrayBuffer()); })]); return new globalThis.yadawiReader.Reader(T, pdf, tr); }
function download(bytes, type, name) {
  const a = el('a', { href: URL.createObjectURL(new Blob([bytes], { type })), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
on($('get'), 'click', () => { const a = el('a', { href: sheetUrl, download: 'Arabic_worksheet.pdf' }); document.body.append(a); a.click(); a.remove(); });
let reader, busy = false;
function say(t, v) { const s = $('status'), bar = s.lastElementChild; s.hidden = !t; s.firstElementChild.textContent = t || ''; bar.hidden = v == null; if (v != null) bar.value = v; }
const take = files => bulk(() => readSheets(files));
async function readSheets(files) {
  files = [...files]; if (!files.length || busy) return;
  for (const f of files) if (await isBackup(f).catch(() => false)) return restore(f);             // a saved copy of the drawings, not a sheet
  for (const f of files) if (/\.(ttf|otf)$/i.test(f.name)) return openFont(f);                    // a font to edit
  busy = true; setPage('draw');
  try {
    say(tr('أقرأ الملف…', 'Reading the file…'), 0); reader ||= await getReader().catch(e => { console.error(e); throw Object.assign(e, { net: true }); });
    const r = await reader.read(files, (i, n) => say(tr(`أقرأ الصفحة ${i} من ${n}`, `Reading page ${i} of ${n}`), i / n));
    for (const [id, a] of r.ink) {
      const c = byId.get(id), m = crop(a, Math.round(c.w * Q), Math.round(T.h * Q));
      if (m) { work.set(id, { strokes: [], redo: [], mask: m }); traced.delete(id); store.put(id); }
    }
    const first = T.cells.find(c => r.ink.has(c.id)); if (first) show(first);
    tiles(); count();
    const bad = r.failed.length ? tr(` لم أتعرّف على: ${r.failed.slice(0, 4).join(comma)}${r.failed.length > 4 ? '…' : ''}. تأكد من ظهور المربعات السوداء الأربعة ومن أن الورقة منزّلة من هذا الموقع.`, ` Not recognised: ${r.failed.slice(0, 4).join(', ')}${r.failed.length > 4 ? '…' : ''}. Make sure all four black squares are visible and the sheet came from this site.`) : '';
    if (r.ink.size) { say(tr(`الأشكال المرسومة التي وجدتها: ${r.ink.size}.${bad}`, `Drawn glyphs found: ${r.ink.size}.${bad}`)); await make(); }
    else if (r.read.length) say(tr(`قرأت الورقة ولم أجد فيها رسمًا. إن رسمت في تطبيق آخر فاحفظ الملف بعد الرسم ثم ارفعه.${bad}`, `I read the sheet but found no drawing on it. If you drew in another app, save the file after drawing, then upload it.${bad}`));
    else say(bad.trim() || tr('لا توجد في الملف صفحات رسم من ورقة هذا الموقع.', 'The file has no drawing pages from this site’s sheet.'));
  } catch (e) { console.error(e); say(e.net ? tr('تعذّر تحميل قارئ الورقة. تأكد من اتصالك ثم حدّث الصفحة وأعد المحاولة.', 'Couldn’t load the sheet reader. Check your connection, refresh the page and try again.') : tr('تعذّرت قراءة الملف. تأكد أنه PDF أو صورة، وأنه غير محمي بكلمة مرور.', 'Couldn’t read the file. Make sure it is a PDF or an image and isn’t password protected.')); }
  busy = false;
}
on($('file'), 'change', e => { take(e.target.files); e.target.value = ''; });
const overTile = t => { if (t === dropTile) return; dropTile?.classList.remove('dropto'); dropTile = t; t?.classList.add('dropto'); };
on(document, 'dragover', e => { e.preventDefault(); document.body.classList.add('drop'); overTile(e.dataTransfer?.types.includes('Files') ? e.target.closest?.('.tile[data-id]') : null); });
on(document, 'dragleave', e => { if (!e.relatedTarget) { document.body.classList.remove('drop'); overTile(null); } });
on(document, 'drop', e => {
  e.preventDefault(); document.body.classList.remove('drop'); const c = dropTile && byId.get(dropTile.dataset.id); overTile(null); const f = [...e.dataTransfer.files];
  if (f.length && f.every(isSvgFile)) { if (f.length > 1) importSvgSorted(f); else importSvgFiles(f, c); return; } take(f);
});

// ---------- components ----------
// A component is a live copy of another glyph: {m: 'copy', comp, src, x, y, kx, ky, items}. It is moved, stretched and mirrored as one piece, its points are those of its source,
// and it changes whenever the source does. items keeps what the source looks like now, so painting, tracing and the font know it only as a drawing.
const untied = s => s.comp ? s.items.map(q => shift(q, s.x, s.y)) : [s], flips = (o, kx, ky) => { if (kx < 0) mirror(o, 'h', 0); if (ky < 0) mirror(o, 'v', 0); return resize(o, Math.abs(kx), Math.abs(ky), 0, 0); };
function leans(id, on) {                                    // does this glyph take anything from that one, however far down?
  const seen = new Set([id]); for (const k of seen) { if (k === on) return true; for (const s of work.get(k)?.strokes || []) if (s.src && (s.comp || s.dot != null || (s.body && !s.free))) seen.add(s.src); } return false;
}
function compItems(id, kx, ky) {                            // a glyph as it looks now, stretched
  const w = work.get(id), lv = w.simp || 0, set = o => { if (lv && !held(o, lv)) { o.p = [...simpler(o, lv).p]; delete o.nodes; } return flips(o, kx, ky); };
  return structuredClone(open(w.strokes, w.mask, lv)).map(s => { for (const k of ['src', 'body', 'dot', 'comp']) delete s[k]; if (s.m === 'shape') s.loops.forEach(set); else set(s); return s; });
}
const compOf = (src, kx, ky, x, y) => ({ m: 'copy', comp: 1, src, kx, ky, x, y, w: widthOf(work.get(src)), items: compItems(src, kx, ky), mask: null });
function renew(id, strokes, only) {                         // the components of a glyph as their sources look now; null when nothing changed
  let n = 0; const out = strokes.flatMap(s => {
    if (!s.comp || (only && !only.has(s.src))) return [s]; if (!byId.has(s.src) || leans(s.src, id)) { n++; return untied(s); } if (!has(s.src)) return [s];      // a source that was wiped leaves its last shape behind
    const items = compItems(s.src, s.kx || 1, s.ky || 1); if (bodySig(items) === bodySig(s.items)) return [s]; n++; return [{ ...s, items, w: widthOf(work.get(s.src)) }];
  }); return n ? out : null;
}
const feeding = new Set(); let feedTimer = 0;
function feedSoon(id) { feeding.add(id); clearTimeout(feedTimer); feedTimer = setTimeout(feedNow, 140); }
function feedNow() {                                        // never under the pen; what was changed here is passed on in turn
  if (handBusy()) { feedTimer = setTimeout(feedNow, 200); return; } byItself(feedAll);
}
function feedAll() {
  const ids = new Set(feeding); feeding.clear(); let here = false;
  for (const o of [...T.cells, ...DOTS]) { const w = work.get(o.id), l = w?.strokes.some(s => s.comp && ids.has(s.src)) && renew(o.id, w.strokes, ids); if (!l) continue; work.set(o.id, { ...w, strokes: l }); touched(o.id); syncSoon(o.id); here ||= o === cur; }
  if (here) { picked.clear(); sel.clear(); redraw(); buttons(); } else compBar();
}
function fitted2(was, now) {                                // the stretch and shift that turn one set of points into the other, or null when it was reshaped
  const pts = l => l.flatMap(s => s.m === 'shape' ? s.loops.flatMap(o => o.p) : s.p), a = pts(was), b = pts(now); if (was.length !== now.length || a.length !== b.length || !a.length) return null;
  const ends = [0, 1].map(i => { let lo = i, hi = i; for (let j = i; j < a.length; j += 3) { if (a[j] < a[lo]) lo = j; if (a[j] > a[hi]) hi = j; } return [lo, hi]; }), k = ends.map(([lo, hi]) => a[hi] - a[lo] > .01 ? (b[hi] - b[lo]) / (a[hi] - a[lo]) : 0);
  const n = was.findIndex(s => s.w), r = n < 0 ? 1 : now[n].w / was[n].w; if (!k[0] && !k[1]) k[0] = k[1] = r; else for (const i of [0, 1]) k[i] ||= r * r / Math.abs(k[1 - i]);      // points all on one line, or a lone dot: the width tells the rest, see resize
  const t = ends.map(([lo], i) => b[lo] - k[i] * a[lo]); for (let j = 0; j < a.length; j++) if (j % 3 < 2 && Math.abs(k[j % 3] * a[j] + t[j % 3] - b[j]) > .05) return null; return [...k, ...t];
}
function tied(strokes) {                                    // after an edit: a component that was only stretched or mirrored stays one, one that was cut becomes loose pieces
  let cut = 0; const out = strokes.flatMap(s => { if (!s.comp) return [s]; const { was, edited, ...c } = s; if (!byId.has(c.src)) return untied(c); if (!edited) return [c]; const f = was && has(c.src) && fitted2(was, c.items); if (f) return [compOf(c.src, (c.kx || 1) * f[0], (c.ky || 1) * f[1], c.x + f[2], c.y + f[3])]; cut++; return untied(c); });
  if (cut) say1(tr('تغيّر شكل المكوّن هنا فانفصل عن أصله. تراجع إن لم ترد ذلك.', 'The component was reshaped here, so it is no longer tied to its source. Undo if you didn’t mean that.')); return out;
}
const pickedComps = () => { const all = entries(work.get(cur.id)); return [...new Set([...chosenPieces()].map(i => all[i]?.up[0]).filter(c => c?.comp))]; };
function placeComp(c) {
  const old = findMode === 'swap' ? pickedComps()[0] : null; findShut(); if (c === cur || !has(c.id) || leans(c.id, cur.id)) return; const w = tidy(), [kx, ky] = old ? [old.kx || 1, old.ky || 1] : [1, 1], o = compOf(c.id, kx, ky, 0, 0), b = boxAll(o.items), m = middle(b);
  if (old) { const q = middle(boxAll(old.items)); o.x = old.x + q[0] - m[0]; o.y = old.y + (c.k === 'dots' || c.k === 'mark' ? q[1] - m[1] : 0); }
  else if (c.k === 'mark' && cur.k !== 'mark' && has(cur.id)) { const k = +isLow(c.t), p = spotOf(cur, k), q = spotOf(c, k); if (p && q) { o.x = p[0] - q[0]; o.y = p[1] - q[1]; } }      // a mark goes where the font would hang it
  else if (c.k === 'dots' && has(cur.id)) { const p = spotOf(cur, 0); o.x = (p ? p[0] : cur.w / 2) - m[0]; o.y = (p ? p[1] : T.h / 2) - m[1]; }
  else [o.x, o.y] = align(c, cur);
  commit(w, { ...w, strokes: old ? w.strokes.map(s => s === old ? o : s) : [...w.strokes, o] }); pickComp(); say1(tr(`أضفت «${name(c)}» مكوّنًا، ويتغير هنا كلما عدّلت أصله.`, `Added “${name(c)}” as a component. It changes here whenever you edit its source.`));
  function pickComp() { setTool('move'); picked.clear(); const l = work.get(cur.id).strokes.filter(s => s.comp), t = old ? l.find(s => s.src === c.id && s.x === o.x && s.y === o.y) : l.at(-1); entries(work.get(cur.id)).forEach((e, i) => { if (e.up[0] === t) picked.add(i); }); redraw(); pieceBar(); }
}
function makePart() {                                       // the chosen pieces become a part of their own, and a component of it takes their place
  const items = grab(); if (!items) return; const t0 = newCode(), o = { id: 'own:' + t0, t: t0, n: tr(`جزء ${own.filter(q => q.part).length + 1}`, `Part ${own.filter(q => q.part).length + 1}`), part: true, uid: newUid() }, c = cellOf(o), dx = (c.w - cur.w) / 2, dy = c.base - cur.base;
  own.push(o); saveOwn(); T.cells.push(c); byId.set(c.id, c); work.set(c.id, { strokes: items.map(s => shift(s, dx, dy)), redo: [], mask: null, simp: level() }); touched(c.id);
  const w = tidy(), all = unitsOf(entries(w), chosenPieces()).flatMap(q => q.idx), { t } = editable(w, all); unhold(t, unitsOf(entries(t), new Set(all))); t.strokes.push(compOf(c.id, 1, 1, -dx, -dy)); picked.clear(); sel.clear(); commit(w, t);
  entries(work.get(cur.id)).forEach((e, i) => { if (e.up[0]?.src === c.id) picked.add(i); }); redraw(); pieceBar(); tiles(); count(); say1(tr(`صار «${o.n}» جزءًا مشتركًا في «محارفي». أضفه إلى أي حرف.`, `“${o.n}” is now a shared part under “My glyphs”. Add it to any glyph.`));
}
function openSource(s) { const c = byId.get(s.src); if (c) { show(c); say1(tr(`هذا أصل المكوّن: ${[name(c), c.k === 'letter' ? sub(c) : ''].filter(Boolean).join(comma)}.`, `This is the component’s source: ${[name(c), c.k === 'letter' ? sub(c) : ''].filter(Boolean).join(comma)}.`)); } }
function compBar() {
  if ($('compbox').hidden = tool !== 'move') return; const l = pickedComps(), one = l.length === 1 ? l[0] : null, c = one && byId.get(one.src), n = picked.size, used = T.cells.filter(o => work.get(o.id)?.strokes.some(s => s.comp && s.src === cur.id));
  $('compopen').hidden = $('compswap').hidden = !one; $('compfree').hidden = !l.length; $('compmake').hidden = !n || !!one && entries(work.get(cur.id)).every((e, i) => !picked.has(i) || e.up[0] === one);
  $('comptext').textContent = one ? tr(`مكوّن من: ${c ? [name(c), c.k === 'letter' ? sub(c) : ''].filter(Boolean).join(comma) : ''}. عدّل الأصل فيتغير هنا.`, `A component of ${c ? [name(c), c.k === 'letter' ? sub(c) : ''].filter(Boolean).join(comma) : ''}. Edit the source and it changes here.`) : l.length ? tr(`المحدد فيه ${l.length} مكوّنات.`, `${l.length} components selected.`) : tr('ضع محرفًا داخل محرف آخر، ويبقى مرتبطًا به.', 'Put one glyph inside another, and it stays tied to it.');
  $('compused').hidden = !used.length; $('compused').replaceChildren(el('p', { textContent: tr(`«${name(cur)}» مكوّن في:`, `“${name(cur)}” is a component in:`) }), ...used.slice(0, 24).map(o => { const b = el('button', { textContent: name(o) + (o.k === 'letter' ? comma + sub(o) : '') }); on(b, 'click', () => show(o)); return b; }));
}
on($('compadd'), 'click', () => findOpen('add')); on($('compswap'), 'click', () => findOpen('swap')); on($('compmake'), 'click', makePart); on($('compopen'), 'click', () => { const c = pickedComps()[0]; if (c) openSource(c); });
on($('compfree'), 'click', () => { const l = pickedComps(), w = work.get(cur.id); if (!l.length) return; picked.clear(); commit(w, { ...w, strokes: w.strokes.flatMap(s => l.includes(s) ? untied(s) : [s]) }); say1(tr('فُكّ المكوّن، وصارت قطعه ملكًا لهذا الحرف.', 'Decomposed. Its pieces now belong to this glyph.')); });
on($('partname'), 'input', () => { const o = own.find(q => q.id === cur.id), n = $('partname').value.trim(); if (!o?.part || !n) return; o.n = cur.n = n.slice(0, 60); saveOwn(); $('cname').textContent = title(cur); }); on($('partname'), 'change', () => tiles());

// ---------- finding glyphs, and the sides of many at once ----------
const finding = () => !$('finder').hidden, picks = new Set(), findWas = []; let found = [], findAt = 0;
const findNames = c => { const n = c.k === 'lig' || c.k === 'swash' || c.k === 'own' || c.k === 'feat' || c.k === 'dots' ? c.n || '' : c.n || T.names[c.t] || ''; return [n, EN.names[n] || '']; };
const sideOf = (c, i) => c.k === 'mark' || c.t === '\u0640' ? null : loose(c)[i] ? gaps.side : (i ? c.jl : c.jr) != null ? join.over : null;      // a free side has room beside it, a joined one a join that is pulled in or drawn out
const sideVal = (c, i) => sideOf(c, i)?.[c.id]?.[i] || 0;
const sideCut = (c, i, v) => { const a = traced.get(c.id)?.g?.adv, least = a == null ? -FREE : Math.min(0, (loose(c)[i] ? 0 : 40) - a - sideVal(c, 1 - i)); return Math.max(least, Math.min(FREE, v)); };      // the two sides may meet but not cross: no font has a width below nothing
const ready2 = c => has(c.id) || c.blank, pickable = c => ready2(c) && !!(sideOf(c, 0) || sideOf(c, 1));
const findSight = new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting) { findSight.unobserve(e.target); thumb(e.target); } }, { root: $('ftiles'), rootMargin: '300px' });
let findMode = null;                                        // 'add' or 'swap' while a component is being chosen
function findOpen(mode = null) {
  findMode = mode; $('fh').textContent = mode === 'add' ? tr('أضف مكوّنًا', 'Add a component') : mode ? tr('استبدل المكوّن', 'Replace the component') : tr('بحث في المحارف', 'Find glyphs'); if (mode) $('fq').value = '';
  $('finder').hidden = false; try { $('finder').showPopover(); } catch { /* shown as a plain panel */ } if (!mode && !$('fq').value) $('fq').value = '.medi'; if (font) $('ftry').style.fontFamily = $('livetry').style.fontFamily; findNow(); $('fq').select(); $('fq').focus(); freshSoon();
}
function findShut() { try { $('finder').hidePopover(); } catch { /* was a plain panel */ } $('finder').hidden = true; $('ink').focus({ preventScroll: true }); }
function findNow() {
  const from = findMode ? [...T.cells, ...DOTS].filter(c => c !== cur && has(c.id) && !leans(c.id, cur.id)) : T.cells.filter(c => wanted(c) && c.t !== '\u0640');
  found = (findMode && !$('fq').value.trim() ? from : find($('fq').value, from, findNames)).sort((a, b) => ready2(b) - ready2(a)); picks.clear(); for (const c of found) if (pickable(c)) picks.add(c); findSight.disconnect();
  $('ftiles').replaceChildren(...found.map(c => { const w = 150, t = el('button', { className: 'ft', title: [title(c), sub(c)].filter(Boolean).join(comma) }, el('canvas', { width: w, height: Math.round(w * T.h / c.w) }), el('span', { textContent: name(c) })); t.dataset.id = c.id; if (findMode) { on(t, 'click', () => placeComp(c)); findSight.observe(t); return t; } if (pickable(c)) on(t, 'click', () => { if (picks.has(c)) picks.delete(c); else picks.add(c); findInfo(); }); else on(t, 'click', () => show(c, true)); on(t, 'dblclick', () => show(c, true)); findSight.observe(t); return t; }));
  for (const b of $('fforms').children) b.setAttribute('aria-pressed', $('fq').value.split(/\s+/).includes(b.dataset.q)); delete $('ftry').dataset.own; $('ftiles').scrollTop = 0; findInfo();
}
function findInfo() {
  if (findMode) { $('fcount').textContent = found.length ? tr('اضغط محرفًا ليدخل هنا ويبقى مرتبطًا بأصله.', 'Press a glyph to put it here, tied to its source.') : tr('لا محارف مرسومة بهذا الاسم يمكن إضافتها هنا.', 'No drawn glyph by that name can go in here.'); $('fall').hidden = $('fset').hidden = true; return; }
  const n = found.length, d = found.filter(ready2).length, l = [...picks];
  $('fcount').textContent = !$('fq').value.trim() ? tr('اكتب ما تبحث عنه.', 'Type what you are looking for.') : !n ? tr('لا نتائج. جرّب ‎.medi أو اسم الحرف أو الحرف نفسه.', 'Nothing found. Try .medi, a letter, or its name.') : tr(`النتائج ${n}، المرسوم منها ${d}، والمحدد ${l.length}`, `${n} found, ${d} drawn, ${l.length} selected`);
  for (const t of $('ftiles').children) { const c = byId.get(t.dataset.id); if (pickable(c)) t.setAttribute('aria-pressed', picks.has(c)); }
  $('fall').hidden = !found.some(pickable); $('fall').textContent = l.length === found.filter(pickable).length ? tr('ألغِ التحديد', 'Select none') : tr('حدّد الكل', 'Select all'); $('fset').hidden = !found.some(pickable);
  for (const i of [0, 1]) {
    const m = l.filter(c => sideOf(c, i)), v = new Set(m.map(c => shown(sideVal(c, i)))), f = $('fs' + i); if (document.activeElement !== f || v.size === 1 && readNum(f.value) !== [...v][0]) f.value = v.size === 1 ? [...v][0] : ''; f.placeholder = v.size > 1 ? tr('متعدد', 'Mixed') : ''; for (const q of $('fr' + i).querySelectorAll('input, button')) q.disabled = !m.length;
  }
  $('fundo').disabled = !findWas.length; $('fzero').disabled = !l.some(c => sideVal(c, 0) || sideVal(c, 1));
  if (!$('ftry').dataset.own) {                             // each selected form between neighbours, as a word would set it
    const b = ['ب', 'س', 'ن', 'م', 'ل'].find(q => ['ini', 'med', 'fin'].every(f => has(`letter:${q}:${f}`))) || 'ب', one = []; for (const c of l) if (c.k !== 'swash' && !one.some(q => q.t === c.t && q.f === c.f) && one.length < 6) one.push(c);
    $('ftry').value = one.map(c => c.k !== 'letter' && c.k !== 'lig' ? c.t : (c.jr != null ? b : '') + c.t + (c.f === 'med' && c.k === 'letter' ? c.t : '') + (c.jl != null ? b : '')).join(' ');
  }
}
function setSides(f) {                                      // f(value, side) -> new value or null to leave it
  const l = [...picks], was = { side: structuredClone(gaps.side), over: structuredClone(join.over) }; let n = 0;
  for (const c of l) for (const i of [0, 1]) {
    const o = sideOf(c, i); if (!o) continue; const v = sideVal(c, i), to = f(v, i); if (to == null) continue; const k = fine(Math.round(sideCut(c, i, to) * upk()) / upk()); if (k === v) continue;
    const s = [...(o[c.id] || [0, 0])]; s[i] = k; if (s[0] || s[1]) o[c.id] = s; else delete o[c.id]; n++;
  }
  if (!n) { findInfo(); return; } if (performance.now() - findAt > 900 || !findWas.length) findWas.push(was); if (findWas.length > 40) findWas.shift(); findAt = performance.now(); findDone();
}
function findDone() { saveJoin(); roomed(); freshSoon(); joinSample(); findInfo(); }
for (const [q, t] of [['.init', FORM.ini], ['.medi', FORM.med], ['.fina', FORM.fin], ['.isol', FORM.iso]]) { const b = el('button', { type: 'button', textContent: t }); b.dataset.q = q; on(b, 'click', () => { const rest = $('fq').value.split(/\s+/).filter(w => w && w[0] !== '.'), off = b.getAttribute('aria-pressed') === 'true'; $('fq').value = [...rest, ...(off ? [] : [q])].join(' '); findNow(); }); $('fforms').append(b); }
on($('fq'), 'input', findNow); on($('fx'), 'click', findShut); on($('findbtn'), 'click', () => { $('viewmenu').hidePopover?.(); findOpen(); }); on($('findbtn2'), 'click', () => findOpen()); on($('ftry'), 'input', () => { $('ftry').dataset.own = '1'; });
on($('fall'), 'click', () => { const l = found.filter(pickable), all = picks.size === l.length; picks.clear(); if (!all) for (const c of l) picks.add(c); findInfo(); });
for (const i of [0, 1]) {
  const f = $('fs' + i), put = () => { const v = readNum(f.value); if (v != null) setSides((_, k) => k === i ? v / upk() : null); }; on(f, 'change', put);
  on(f, 'keydown', e => { if (e.key === 'Enter') { e.preventDefault(); put(); f.select(); } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const d = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1) / upk(); setSides((v, k) => k === i ? v + d : null); } });
  for (const b of $('fr' + i).querySelectorAll('button')) on(b, 'click', () => setSides((v, k) => k === i ? v + b.dataset.d / upk() : null));
}
on($('fzero'), 'click', () => { findAt = 0; setSides(() => 0); findAt = 0; });
on($('fundo'), 'click', () => { const w = findWas.pop(); if (!w) return; gaps.side = w.side; join.over = w.over; findAt = 0; findDone(); });
on($('finder'), 'keydown', e => { if (e.key === 'Escape') { e.preventDefault(); findShut(); } else if (e.shiftKey && e.code === 'KeyF' && e.target.tagName !== 'INPUT') return; else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && e.target !== $('fq') && e.target !== $('ftry')) { e.preventDefault(); $('fundo').click(); } e.stopPropagation(); });

// ---------- font ----------
const WORDS = 'سلام محمد نور كتاب قلم بيت باب جميل شمس ورد دار مدرسة عطر غزال حفظ صحن نظيف هذه ضخم مثلث حلم بحر سماء خط ليل قمر'.split(' ');
const PRE = {
  [tr('نص كامل', 'Full text')]: 'نص حكيم له سر قاطع وذو شأن عظيم مكتوب على ثوب أخضر ومغلف بجلد أزرق', [tr('بسملة', 'Basmala')]: 'بسم الله الرحمن الرحيم',
  [tr('تشكيل', 'Marks')]: 'الْعِلْمُ نُورٌ وَالْجَهْلُ ظَلَامٌ', [tr('أرقام', 'Digits')]: '٠١٢٣٤٥٦٧٨٩ 0123456789', [tr('تراكيب', 'Ligatures')]: 'محمد في الجبل، لمحة من الحب، كل سلام',
};
let font = null, face = null, seq = 0, lastDrawn = null;
const glyphKey = c => (join.on && (joins(c) || c.t === '\u0640') ? joinWidth() : 0) + '/' + join.len + '/' + thickK + '/' + dotK + '/' + capKey() + (rawOf(c) ? '/raw' : '');
const APP = document.currentScript?.src || '', traceSig = (key, w) => APP + '|' + key + '|' + hash(JSON.stringify(w ? [w.strokes.filter(s => s.m !== 'snap'), w.simp || 0, w.jn || null, w.mask] : null,(_, v) => ArrayBuffer.isView(v) ? hash(new TextDecoder('latin1').decode(v)) : v));      // all a tracing hangs on; the app's own name, so a new version traces again
const glyphFresh = c => c.blank || traced.get(c.id)?.key === glyphKey(c);
let traceTimer = 0; function traceLater(id) { clearTimeout(traceTimer); traceTimer = setTimeout(() => { if (cur.id !== id || handBusy()) return traceLater(id); glyph(cur); redraw(); }, 30); }      // a letter one only passes over is not traced: the board shows first, the join after
function glyph(c) {
  if (c.blank) return { contours: [], adv: c.adv, box: [0, 0, 0, 0] };
  const th = join.on && (joins(c) || c.t === '\u0640') ? joinWidth() : 0, raw = rawOf(c), key = glyphKey(c);
  if (traced.get(c.id)?.key !== key) {
    const w = tried(c, merged(c.id)), k = traceSig(key, w), p = kept.get(c.id), g = !w ? null : p?.k === k ? p.g : traceOf(c, w, th, raw); traced.set(c.id, { key, g });
    if (w && g && p?.k !== k) { kept.set(c.id, { k, g }); store.keep('#t:' + c.id, { k, g }); }
  }
  const e = traced.get(c.id), ov = e.g && joins(c) && join.over[c.id]; if (!ov) return e.g;
  const k = ov.join(); if (e.tk !== k) { e.tk = k; e.tg = overlap(e.g, c, ov); } return e.tg;
}
// A joined side can be pulled in, the join kept as it is: the ink then runs past the edge of the letter and into its neighbour. Pushed out, the end of the join goes
// along with it and the join grows longer, so the letters never come apart. [right, left] in font units, below 0 inwards.
function overlap(g, c, [r, l]) {
  let R = c.jr != null ? -r : 0, L = c.jl != null ? -l : 0; const room = Math.max(0, g.adv - 40), all = Math.max(0, R) + Math.max(0, L); if (all > room) { const k = room / all; if (R > 0) R *= k; if (L > 0) L *= k; }
  const th = joinWidth() / T.S, end = Math.min(g.adv / 4, th / 2 + 8), far = p => Math.abs(p.y - T.join) > th * .9 ? 0 : R < 0 && p.x > g.adv - end ? -R : L < 0 && p.x < end ? L : 0;      // what of the outline is the end of a join
  const grow = cs => cs && cs.map(q => { const X = q.map(p => p.x), mid = (Math.min(...X) + Math.max(...X)) / 2, right = mid > g.adv / 2; return q.map(p => ({ ...p, x: p.x - L + (right ? (R < 0 && p.x > mid ? -R : 0) : L < 0 && p.x < mid ? L : 0) })); });      // the added piece stays where it meets the ink
  const shift = cs => cs && (L || R < 0) ? cs.map(q => q.map(p => ({ ...p, x: p.x - L + far(p) }))) : cs;
  return { ...g, adv: g.adv - R - L, x0: g.x0 + L * T.S, box: [g.box[0] - Math.max(0, L), g.box[1], g.box[2] - L - Math.min(0, R), g.box[3]], contours: shift(g.contours), added: grow(g.added) };
}
// For the font a letter is taken apart: the bare body, and each of its marks with the place where it hangs. A mark that touches the body stays in it.
const aparts = new WeakMap();
function apart(c, g) {
  if (!g?.contours?.length || !mayTake(c) || thickK !== 1 || dotK !== 1) return g; if (aparts.has(g)) return aparts.get(g); const w = get(c.id), P = places(c).slots, left = new Set(g.contours), marks = []; aparts.set(g, g);
  const boxes = new Map(g.contours.map(q => { const X = q.map(p => p.x), Y = q.map(p => p.y); return [q, [g.x0 + Math.min(...X) * T.S, c.base - Math.max(...Y) * T.S, g.x0 + Math.max(...X) * T.S, c.base - Math.min(...Y) * T.S]]; }));
  const take = l => { const b = boxAll(l); return [...left].filter(q => { const k = boxes.get(q); return k[0] > b[0] - 2 && k[1] > b[1] - 2 && k[2] < b[2] + 2 && k[3] < b[3] + 2; }); };
  const put = (l, key, at) => { if (!l.length) return; const x = Math.round((at[0] - g.x0) / T.S), y = Math.round((c.base - at[1]) / T.S); for (const q of l) left.delete(q); marks.push({ key, x, y, contours: l.map(q => q.map(p => ({ ...p, x: p.x - x, y: p.y - y }))) }); };
  for (const s of w.strokes) if (s.dot != null && s.items?.length) { const l = open([s], null, w.simp || 0); if (l.length) put(take(l), s.edited ? null : s.src.slice(5) + (P[s.dot]?.flip ? 'v' : '') + '/' + bodySig(s.items) + (w.simp || 0), s.edited ? middle(boxAll(l)) : [s.x, s.y]); }
  if (handDots(c)) { const [body, , loose] = splitDots(c), own = body.filter(s => s.dot == null), y = own.length ? middle(boxAll(own))[1] : c.base; for (const k of [0, 1]) { const l = loose.filter(s => +(middle(boxOf(s))[1] > y) === k), q = [...new Set(l.flatMap(s => take([s])))]; if (q.length) put(q, null, middle(boxAll(l))); } }
  if (!left.size || !marks.length) return g; const o = { ...g, body: [...left], marks }; aparts.set(g, o); return o;
}
const familyName = () => $('family').value.trim() || tr('خط يدي', 'My Handwriting');
// A letter drawn in some of its forms only: the missing joined form is borrowed from the nearest one, with a join added, so words never fall apart.
const lent = new Map();
function borrow(from, to) {
  const th = join.on ? joinWidth() : 0, key = th + '/' + join.len + '/' + thickK + '/' + dotK + '/' + capKey(), v = versions.get(from.id) || 0, o = lent.get(to.id); if (o && o.key === key && o.v === v && o.from === from.id) return o.g;
  const c = { ...from, id: to.id, f: to.f, jr: Math.min(from.w - 8, from.r0 + 27) }, g = traceOf(c, tried(from, merged(from.id)), th); lent.set(to.id, { key, v, from: from.id, g }); return g;
}
async function lend(drawn, step) {                          // a few at a time: a change in a shared dot reaches them all
  let t = performance.now(); for (const ch of Object.keys(T.names)) {
    if (performance.now() - t > (step ? 24 : 8)) { do await new Promise(r => setTimeout(r, step ? 0 : 12)); while (handBusy() && !step); t = performance.now(); }
    const [iso, ini, med, fin] = ['iso', 'ini', 'med', 'fin'].map(f => byId.get(`letter:${ch}:${f}`)), ok = c => c && ready(c) && drawn.has(c.id), add = (to, g, from) => { if (g) drawn.set(to.id, from ? apart(from, g) : g); };
    try { if (fin && !ok(fin) && ok(iso)) add(fin, borrow(iso, fin), iso); if (med && !ok(med) && ok(ini)) add(med, borrow(ini, med), ini); else if (ini && !ok(ini) && ok(med)) add(ini, drawn.get(med.id)); } catch (e) { console.error(ch, e); skipped.push(iso || ini); }
  }
}
let building = false; const skipped = [];                   // letters that could not be made into a glyph: the font is put together without them
async function install() {
  const o = buildFont(T, lastDrawn, familyName(), gaps, infoNames(info)), name = 'mine' + ++seq, f = new FontFace(name, o.bytes); await f.load(); font = o; document.fonts.add(f); if (face) document.fonts.delete(face); face = f;
  $('try').style.fontFamily = $('livetry').style.fontFamily = $('ftry').style.fontFamily = `${name}, Alexandria, sans-serif`;
}
async function build(step) {                                // everything drawn -> a font, ready for use on the page
  building = true;
  try {
    skipped.length = 0; if (opened) return await buildBase(); const todo = T.cells.filter(c => ready(c) && !c.part), drawn = new Map();
    if (join.on) for (let i = 0; i < todo.length; i++) if (joins(todo[i]) && has(todo[i].id) && unmeasured(todo[i])) { measure(todo[i]); if (i % (step ? 12 : 3) === 0) { step?.(tr('أقيس الوصلات…', 'Measuring the joins…')); await new Promise(r => setTimeout(r)); } }
    let t = performance.now(); for (let i = 0; i < todo.length; i++) { while (handBusy() && !step) await new Promise(r => setTimeout(r, 60)); if (!has(todo[i].id) && !todo[i].blank) continue; try { const g = glyph(todo[i]); if (g) drawn.set(todo[i].id, apart(todo[i], g)); } catch (e) { console.error(todo[i].id, e); skipped.push(todo[i]); } if (performance.now() - t > (step ? 24 : 8)) { step?.(tr(`أركّب الخط ${Math.round(i / todo.length * 100)}%`, `Building the font ${Math.round(i / todo.length * 100)}%`)); await new Promise(r => setTimeout(r)); t = performance.now(); } }
    if (!drawn.size) return null; while (handBusy() && !step) await new Promise(r => setTimeout(r, 60)); await lend(drawn, step); lastDrawn = drawn; await install(); return todo;
  } finally { building = false; }
}
const usable = c => !!font && font.codes.has(c.codePointAt(0)) && !font.missing.has(c);
function sampleText() {                                     // words the letters drawn are enough for, until the person types their own
  const w = WORDS.filter(q => [...q].every(usable)).slice(0, 6), one = [...new Set(T.cells.filter(c => ready(c) && c.k !== 'mark' && c.k !== 'swash' && !c.part).map(c => c.t))];
  $('try').value = w.length ? w.join(' ') : one.slice(0, 16).join(' '); $('try').dataset.auto = '1';
}
async function make(quiet) {
  let made = false; const b = $('make'), label = tr('أنشئ الخط', 'Make font'); if (!T.cells.some(ready) || making) return; settle(); making = b.disabled = true;
  try {
    endPath(false); while (building) await new Promise(r => setTimeout(r, 30)); const todo = await build(t => { b.textContent = t; });
    if (!todo) { say(tr('الرسم الموجود صغير جدًا، فارسم حرفًا واحدًا على الأقل.', 'What you drew is too small. Draw at least one letter.')); return; }
    if (!$('try').value || $('try').dataset.auto) sampleText();
    $('rtitle').textContent = tr('هذا خط يدك. اكتب به شيئًا!', 'This is your handwriting. Type something with it!'); $('result').hidden = false; say(skipped.length ? tr('ركّبت الخط من دون: ', 'The font was made without: ') + skipped.map(c => [title(c), sub(c)].filter(Boolean).join(' ')).join(comma) + tr('. في رسمها خلل، فأعد رسمها.', '. Something is wrong with their drawings. Draw them again.') : ''); made = true;
  } catch (e) { console.error(e); say(tr('حدث خطأ أثناء تركيب الخط. جرّب مرة أخرى.', 'Something went wrong while building the font. Try again.') + ` (${String(e.message || e).slice(0, 120)})`); if (!font) setPage('draw'); }
  finally { making = false; b.textContent = label; b.disabled = false; }
  if (made) { if (!quiet) setPage('try'); grow(); liveText(); }
}
// The preview follows the drawing: a moment after each change the font is put together again, without getting in the way.
let freshTimer = 0;
function freshSoon() { if (!pen.preview && $('result').hidden && !finding()) return; clearTimeout(freshTimer); freshTimer = setTimeout(fresh, 350); }
async function fresh() {
  if (handBusy() || making || building || filling || dressing.size) { freshTimer = setTimeout(fresh, 300); return; }
  try { if (!T.cells.some(ready) || !await build()) font = null; } catch (e) { console.error(e); } if (!font) $('result').hidden = true; grow(); liveText();
}
function liveText() {                                       // the letter at hand among neighbours, then words made of what has been drawn
  const b = $('livebox'), t = $('livetry'); b.classList.toggle('off', !pen.preview); $('liveon').checked = pen.preview; $('livehint').hidden = !!font || !pen.preview; t.hidden = $('livebig').hidden = $('livegrip').hidden = !font || !pen.preview; liveSize(); if (t.hidden) return; t.style.fontFeatureSettings = cur.k === 'swash' ? '"dlig" 1, "swsh" 1' : '"dlig" 1'; if (t.dataset.own) { liveFit(); return; }
  const near = f => { const l = T.cells.filter(c => c.k === 'letter' && c.f === f && c.t !== cur.t && ready(c)); return l[0]?.t || ''; }, here = !ready(cur) || cur.k === 'dots' ? '' : cur.k === 'mark' ? (near('iso') || 'ـ') + cur.t : cur.f === 'ini' ? cur.t + near('med') + near('fin') : cur.f === 'med' ? near('ini') + cur.t + near('fin') : cur.f === 'fin' ? near('ini') + near('med') + cur.t : cur.t;
  const w = WORDS.filter(q => [...q].every(usable)), with1 = w.filter(q => q.includes(cur.t)), l = [here, ...new Set([...with1, ...w])].filter(Boolean).slice(0, 5); t.value = l.length > 1 || here ? l.join(' ') : [...new Set(T.cells.filter(c => ready(c) && c.k !== 'mark' && c.k !== 'swash').map(c => c.t))].slice(0, 10).join(' '); liveFit();
}
// The preview can be made taller, by its edge or its button; the words grow to fill it and the board gives way
const LIVE = 64; let livePx = LIVE;
function liveSize(h = pen.liveh) {
  const want = Math.round(Math.max(LIVE, Math.min(Math.max(LIVE, innerHeight * .55), h))), big = want > LIVE + 12, b = $('livebig'), shown = $('livetry').hidden ? LIVE : want, d = document.querySelector('.studio');
  $('livetry').style.height = want + 'px'; $('livebox').classList.toggle('big', big && !$('livetry').hidden); b.setAttribute('aria-pressed', big); b.title = big ? tr('صغّر المعاينة', 'Make the preview smaller') : tr('كبّر المعاينة', 'Make the preview bigger'); b.setAttribute('aria-label', b.title);
  if (shown === livePx) return; livePx = shown; d.style.setProperty('--livex', shown - LIVE + 'px'); if (!live) fit(); liveFit();
}
let fitted = '';
function liveFit() {                                        // the largest size at which all the text shows; a long text stops shrinking and scrolls
  const t = $('livetry'); if (t.hidden || !t.clientHeight) return; const key = [t.value, t.clientWidth, t.clientHeight, t.style.fontFamily, t.style.fontFeatureSettings].join('|'); if (key === fitted) return; fitted = key; let lo = 24, hi = Math.max(32, Math.floor(t.clientHeight / 1.95)); const fits = v => { t.style.fontSize = v + 'px'; return t.scrollHeight <= t.clientHeight + 1 && t.scrollWidth <= t.clientWidth + 1; };
  if (!fits(hi)) { while (hi - lo > 1) { const m = (lo + hi) >> 1; if (fits(m)) lo = m; else hi = m; } fits(lo); }
}
new ResizeObserver(() => liveFit()).observe($('livetry')); on($('livetry'), 'input', liveFit); on(window, 'resize', () => liveSize());
on($('livebig'), 'click', () => { pen.liveh = $('livebox').classList.contains('big') ? LIVE : pen.livebig; savePen(); liveSize(); });
{
  const g = $('livegrip'); let d = null; const stacked = () => small.matches && !document.body.classList.contains('full');      // there the page grows, so it is pulled down from below
  const keep = () => { if (pen.liveh <= LIVE + 12) pen.liveh = LIVE; else pen.livebig = pen.liveh; savePen(); liveSize(); };
  on(g, 'pointerdown', e => { if (e.button) return; e.preventDefault(); g.setPointerCapture(e.pointerId); d = { y: e.clientY, h: $('livetry').offsetHeight, k: stacked() ? 1 : -1 }; });
  on(g, 'pointermove', e => { if (!d) return; pen.liveh = Math.max(LIVE, Math.min(innerHeight * .55, d.h + (e.clientY - d.y) * d.k)); liveSize(); });
  for (const t of ['pointerup', 'pointercancel']) on(g, t, () => { if (d) { d = null; keep(); } });
  on(g, 'dblclick', () => $('livebig').click());
  on(g, 'keydown', e => { if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return; e.preventDefault(); e.stopPropagation(); pen.liveh = Math.max(LIVE, $('livetry').offsetHeight + (e.key === 'ArrowUp' ? 24 : -24)); keep(); });
}
on($('livehide'), 'click', () => { $('liveon').click(); say1(tr('أخفيت المعاينة. تعيدها من قائمة «عرض» ← «معاينة حية».', 'Preview hidden. Bring it back from View → Live preview.'), 6000); }); on($('liveon'), 'change', () => { pen.preview = $('liveon').checked; savePen(); liveText(); freshSoon(); }); on($('livetry'), 'input', () => { if ($('livetry').value.trim()) $('livetry').dataset.own = '1'; else { delete $('livetry').dataset.own; } });
on($('syncon'), 'change', () => { pen.sync = $('syncon').checked; savePen(); if (pen.sync) syncSoon(cur.id); buttons(); });
on($('dotalone'), 'change', () => { pen.dotalone = $('dotalone').checked; savePen(); });
for (const k of ['allspots', 'markalone']) on($(k), 'change', () => { pen[k] = $(k).checked; if (pen[k]) pen.anchors = $('anchors').checked = true; savePen(); redraw(); });      // what is to be moved has to be on show
on($('syncfree'), 'change', () => { const w = work.get(cur.id), s = w?.strokes.find(q => q.body && q.src); if (!s) return; const free = !$('syncfree').checked; commit(w, { ...w, strokes: w.strokes.map(q => q === s ? { ...s, free: free || undefined, edited: undefined } : q) }); });
function syncBar() { for (const k of ['allspots', 'markalone', 'dotalone']) $(k).checked = !!pen[k]; const s = work.get(cur.id)?.strokes.find(q => q.body && q.src), src = s && byId.get(s.src); $('syncon').checked = pen.sync; $('syncthis').hidden = !src || !pen.sync; if (src) { $('syncfree').checked = !s.free; $('syncname').textContent = name(src); } }
function neededForms(text) {                                // joined forms the text asks for that have not been drawn
  const l = [...text].filter(c => !/\p{M}/u.test(c)), is = c => c != null && c in T.names && c !== 'ء', out = new Set();
  l.forEach((c, i) => { if (!(c in T.names)) return; const a = is(l[i - 1]) && is(c) && !T.rightOnly.includes(l[i - 1]), b = is(c) && is(l[i + 1]) && !T.rightOnly.includes(c), q = byId.get(`letter:${c}:${a && b ? 'med' : a ? 'fin' : b ? 'ini' : 'iso'}`); if (q && !ready(q)) out.add(q); }); return [...out];
}
function grow() {
  const t = $('try'); if (!font || $('result').hidden) return;
  t.style.fontSize = $('fs').value + 'px'; t.style.lineHeight = $('lh').value;
  t.style.fontFeatureSettings = `"dlig" ${+$('liga').checked}, "swsh" ${+$('swsh').checked}`;
  proof(); t.style.height = 'auto'; t.style.height = t.scrollHeight + 4 + 'px';                     // proof() first: a hidden box has no height
  const miss = [...new Set(t.value)].filter(c => /\S/.test(c) && (!font.codes.has(c.codePointAt(0)) || font.missing.has(c)));
  const word = own.filter(o => [...o.t].length > 1 && t.value.includes(o.t) && has(o.id)).map(o => o.t).join(''), rest = miss.filter(ch => !word.includes(ch)); miss.splice(0, miss.length, ...rest); const known = miss.map(ch => T.cells.find(c => c.t === ch)).filter(Boolean), lack = miss.length ? [] : neededForms(t.value); $('miss').hidden = !miss.length && !lack.length;
  const go = c => { const b = el('button', { textContent: [title(c), sub(c)].filter(Boolean).join(comma) }); on(b, 'click', () => show(c, true)); return b; }; if (lack.length) { $('miss').replaceChildren(tr('أشكال في النص لم ترسمها بعد، فوضعت مكانها أقرب شكل رسمته. اضغط لرسمها: ', 'Some forms in this text aren’t drawn yet, so the nearest one you drew stands in. Press to draw: '), ...lack.slice(0, 12).map(go)); return; }
  $('miss').replaceChildren(known.length ? tr('حروف في النص لم ترسمها بعد وتظهر بخط بديل. اضغط لرسمها: ', 'Some letters in this text aren’t drawn yet and show in another font. Press to draw: ') : tr('في النص رموز غير موجودة في الورقة، وتظهر بخط بديل.', 'This text has symbols that aren’t on the sheet, so they show in another font.'),
    ...known.map(c => { const b = el('button', { textContent: title(c) }); on(b, 'click', () => show(c, true)); return b; }));
}
on($('make'), 'click', () => make());
on($('save'), 'click', async () => { await make(true); if (font) download(font.bytes, font.ext === 'otf' ? 'font/otf' : 'font/ttf', familyName().replace(/[\\/:*?"<>|]/g, '') + '.' + (font.ext || 'ttf')); });
on($('try'), 'input', () => { delete $('try').dataset.auto; grow(); });
for (const i of ['fs', 'lh', 'liga', 'swsh']) on($(i), 'input', grow);
$('presets').append(...Object.entries(PRE).map(([k, v]) => { const b = el('button', { textContent: k }); on(b, 'click', () => { $('try').value = v; delete $('try').dataset.auto; grow(); }); return b; }));
$('family').value = tr('خط يدي', 'My Handwriting');
try { $('family').value = localStorage.getItem('khat-name') || tr('خط يدي', 'My Handwriting'); on($('family'), 'change', () => localStorage.setItem('khat-name', $('family').value)); } catch { /* storage is off */ }

// What the font says of its designer. A font one opened has words of its own: they stay, and only what is typed for that font replaces them.
let info = infoOf(); try { info = infoOf(JSON.parse(localStorage.getItem('khat-info'))); } catch { /* storage is off */ }
const saveInfo = () => { try { localStorage.setItem('khat-info', JSON.stringify(info)); } catch { /* storage is off */ } }, infoIn = () => $('infofold').querySelectorAll('[data-k]');
function infoShow() {
  const d = opened ? opened.info : info, was = opened?.F.names || {}, by = d.by.trim(), hint = { by: was[9], site: was[12] || (opened ? '' : SITE), about: was[10], ver: opened ? (was[5] || '').replace(/^Version /i, '') : '1.000', copy: opened ? was[0] : by && infoNames({ by })[0], lictext: was[13], licurl: was[14] };
  for (const i of infoIn()) { const k = i.dataset.k; if (document.activeElement !== i) i.value = d[k]; if (k !== 'lic') i.placeholder = (hint[k] || '').slice(0, 120); } $('infolic').hidden = d.lic !== 'own'; $('infokeep').hidden = !opened; $('nolic').textContent = opened ? tr('كما هي في الخط الأصلي', 'As in the original font') : tr('بلا رخصة مكتوبة', 'None written');
}
for (const t of ['input', 'change']) on($('infofold'), t, e => {
  const k = e.target.dataset.k; if (!k) return; const d = opened ? opened.info : info, v = e.target.value; d[k] = t === 'input' ? v : k === 'ver' ? versionOf(v) : k === 'site' || k === 'licurl' ? linkOf(v) : v.trim();
  if (t === 'change') { e.target.value = d[k]; if (opened) saveBase(); else saveInfo(); } infoShow();
});
infoShow();

// ---------- the text as a way in: press a letter to redraw it, or set the room between letters ----------
let mode = 'type', chosenSpot = null, spots = [], sig = '', spacing = false, again = false, roomUndo = null;      // chosenSpot: {id} or {pair, a, b}
const fontScale = () => $('fs').value / 1000, label = c => [title(c), sub(c)].filter(Boolean).join(comma);
function setMode(m) { mode = m; chosenSpot = null; sig = ''; for (const b of $('mode').children) b.setAttribute('aria-pressed', b.dataset.m === m); grow(); }
on($('mode'), 'click', e => { const b = e.target.closest('[data-m]'); if (b) setMode(b.dataset.m); });
function proof() {
  const active = mode !== 'type', space = mode === 'space'; $('try').hidden = active; $('proof').hidden = !active; $('spacebox').hidden = !space; $('modehint').hidden = !active; if (!active) return;
  $('modehint').textContent = space ? tr('اضغط حرفًا لتغيّر المسافة حوله في كل الكلمات، أو اسحب العلامة ↔ بين حرفين لتغيّر المسافة بينهما فقط.', 'Press a letter to change the gaps around it in every word, or drag the ↔ mark between two letters to change that pair only.') : tr('اضغط أي حرف أو حركة لتفتح رسمتها في اللوحة.', 'Press any letter or mark to open its drawing on the board.');
  const p = $('prooftext'), t = $('try'), text = t.value, s = fontScale(); for (const k of ['fontFamily', 'fontSize', 'lineHeight', 'fontFeatureSettings']) p.style[k] = t.style[k]; if (p.textContent !== text) p.textContent = text;
  const items = text ? font.shape(text, { ligatures: $('liga').checked, swash: $('swsh').checked }) : [], node = p.firstChild, o = $('proof').getBoundingClientRect(), r = document.createRange(), bases = items.filter(i => !i.mark); spots = [];
  const out = space && lastDrawn ? bases.filter(b => /\S/.test(b.t) && !lastDrawn.has(b.id)).length : 0; if (out) $('modehint').textContent = out === bases.filter(b => /\S/.test(b.t)).length ? tr('حروف هذا النص لم ترسمها بعد وتظهر بخط بديل، فلن يغيّرها التباعد. اكتب نصًا من حروف رسمتها، أو ارسم هذه الحروف أولًا.', 'None of these letters are drawn yet, so they show in another font and spacing cannot change them. Type letters you have drawn, or draw these first.') : $('modehint').textContent + ' ' + tr('الحروف التي لم ترسمها تظهر بخط بديل ولا يغيّرها التباعد.', 'Letters you haven’t drawn show in another font, and spacing doesn’t change them.');
  bases.forEach((b, i) => {                                 // measured with the marks on it: the two cannot be told apart in the page
    r.setStart(node, b.from); r.setEnd(node, Math.max(b.to, bases[i + 1]?.from ?? text.length)); const l = [...r.getClientRects()].filter(q => q.width > 0); b.rect = l[0] && { left: Math.min(...l.filter(q => Math.abs(q.top - l[0].top) < 4).map(q => q.left)), right: Math.max(...l.filter(q => Math.abs(q.top - l[0].top) < 4).map(q => q.right)), top: l[0].top, bottom: l[0].bottom };
    if (!b.rect) return; const g = b.g != null && font.glyphs[b.g], ink = g && g.contours?.length; b.line = b.rect.top + font.bytes.asc * s; b.x0 = b.rect.left + (b.next && !b.gapLtr ? b.kern * s : 0);
    b.ink = ink && !g.name.startsWith('missing') ? [b.x0 + g.box[0] * s, b.line - g.box[3] * s, b.x0 + g.box[2] * s, b.line - g.box[1] * s] : [b.rect.left, b.rect.top, b.rect.right, b.rect.bottom];
    if (byId.has(b.id)) spots.push({ id: b.id, box: b.ink });
  });
  if (space) bases.forEach((b, i) => {
    const n = bases[i + 1]; if (!b.next || !b.rect || !n?.rect || !byId.has(b.id) || !byId.has(n.id) || Math.abs(b.rect.top - n.rect.top) > 4) return; const x = b.gapLtr ? (b.ink[2] + n.ink[0]) / 2 : (b.ink[0] + n.ink[2]) / 2;
    spots.push({ pair: b.next, a: b.id, b: n.id, ltr: b.gapLtr, x, y0: Math.min(b.ink[1], n.ink[1]), y1: Math.max(b.line, b.ink[3], n.ink[3]) + 6 });
  }); else {
    let base = null, top = 0, low = 0;
    for (const m of items) {
      if (!m.mark) { base = m; top = low = null; continue; }
      if (m.dx != null) { if (!base?.rect || !byId.has(m.id)) continue; const g = font.glyphs[m.g].box; spots.push({ id: m.id, mark: true, box: [base.x0 + (m.dx + g[0]) * s, base.line - (m.dy + g[3]) * s, base.x0 + (m.dx + g[2]) * s, base.line - (m.dy + g[1]) * s] }); continue; }      // a font one opened says where it put each mark
      const k = font.marks.get(m.g), a = base?.rect && font.bases.get(base.g); if (!k || !a || !byId.has(m.id)) continue;
      const [x, y0] = a[k.c], y = (k.c ? low : top) ?? y0, g = font.glyphs[m.g].box, d = y - k.y; if (k.c) low = g[1] - 30 + d; else top = g[3] + 30 + d;
      const z = x - k.x; spots.push({ id: m.id, mark: true, box: [base.x0 + (z + g[0]) * s, base.line - (g[3] + d) * s, base.x0 + (z + g[2]) * s, base.line - (g[1] + d) * s] });
    }
  }
  const h = $('hits'), now = mode + spots.map(q => q.pair ? 'p' : 'c').join('');
  if (sig !== now) { sig = now; h.replaceChildren(...spots.map(q => el('button', { type: 'button', className: q.pair ? 'gap' : 'hit' }))); }
  spots.forEach((q, i) => {                                 // the same buttons move with the letters, so a drag or the focus is not lost
    const b = h.children[i], y = b.style; b.dataset.i = i; let t;
    if (q.pair) { t = tr(`المسافة بين ${label(byId.get(q.a))} و${label(byId.get(q.b))}`, `Room between ${label(byId.get(q.a))} and ${label(byId.get(q.b))}`); y.left = q.x - o.left - 14 + 'px'; y.top = q.y0 - o.top + 'px'; y.height = q.y1 - q.y0 + 28 + 'px'; b.classList.toggle('set', !!gaps.kern[q.pair]); }
    else { t = space ? label(byId.get(q.id)) : tr(`عدّل ${label(byId.get(q.id))}`, `Edit ${label(byId.get(q.id))}`); let [x0, y0, x1, y1] = q.box; const w = Math.max(0, (q.mark ? 20 : 24) - (x1 - x0)) / 2 + 3, v = Math.max(0, (q.mark ? 20 : 24) - (y1 - y0)) / 2 + 3; x0 -= w; x1 += w; y0 -= v; y1 += v; Object.assign(y, { left: x0 - o.left + 'px', top: y0 - o.top + 'px', width: x1 - x0 + 'px', height: y1 - y0 + 'px', zIndex: q.mark ? 3 : (x1 - x0) * (y1 - y0) < (70 * 70) ? 2 : 1 }); b.classList.toggle('set', space && !!gaps.side[q.id]); }
    b.title = t; b.setAttribute('aria-label', t); if (space) b.setAttribute('aria-pressed', !!chosenSpot && (q.pair ? q.pair === chosenSpot.pair : q.id === chosenSpot.id));
  });
  if (space) spaceInfo();
}
let dragGap = null;
on($('hits'), 'click', e => {
  const b = e.target.closest('button'), q = b && spots[b.dataset.i]; if (!q) return;
  if (mode === 'space') { chosenSpot = q.pair ? { pair: q.pair, a: q.a, b: q.b } : { id: q.id }; proof(); return; }
  wayBack(); show(byId.get(q.id), true);
});
let backWait = 0;
function wayBack() { $('totext').hidden = false; clearTimeout(backWait); backWait = setTimeout(() => { $('totext').hidden = true; }, 8000); }      // offered for a moment, then out of the way
on($('totext'), 'click', () => setPage('try'));
on($('hits'), 'pointerdown', e => { const b = e.target.closest('.gap'), q = b && spots[b.dataset.i]; if (!q || e.button) return; b.setPointerCapture(e.pointerId); dragGap = { x: e.clientX, v: gaps.kern[q.pair] || 0, pair: q.pair, way: q.ltr ? 1 : -1 }; chosenSpot = { pair: q.pair, a: q.a, b: q.b }; proof(); });
on($('hits'), 'pointermove', e => { if (!dragGap) return; const d = e.clientX - dragGap.x; if (!dragGap.on && Math.abs(d) < 4) return; dragGap.on = true; setKern(dragGap.pair, dragGap.v + dragGap.way * d / fontScale()); });
for (const t of ['pointerup', 'pointercancel']) on($('hits'), t, () => { dragGap = null; });
function saveRoom() { try { localStorage.setItem('khat-space', JSON.stringify(gaps)); } catch { /* storage is off */ } }
function roomed() { roomUndo = null; saveRoom(); spaceInfo(); respace(); edgeInfo(); if (!live) redraw(); }
async function respace() {                                  // same drawings, other room: no need to trace anything again
  again = true; if (spacing) return; spacing = true;
  try { while (again) { again = false; if (opened || building || making || !lastDrawn || !font) { freshSoon(); break; } building = true; try { await install(); } finally { building = false; } grow(); } } catch (e) { console.error(e); } finally { spacing = false; }
}
const cut = (v, d) => Math.round(d.cut ? d.cut(v) : Math.max(d.min, Math.min(d.max, v)));      // cut: these go further than their slider
function setKern(k, v) { v = cut(v, dials.kern); if (v) gaps.kern[k] = v; else delete gaps.kern[k]; roomed(); }
function setSide(i, v) { const s = [...(gaps.side[chosenSpot.id] || [0, 0])]; s[i] = v; if (s[0] || s[1]) gaps.side[chosenSpot.id] = s; else delete gaps.side[chosenSpot.id]; roomed(); }
const dials = {
  track: { text: tr('بين كل الحروف', 'Between all letters'), min: -120, max: 300, get: () => gaps.track, set: v => { gaps.track = v; roomed(); } }, words: { text: tr('بين الكلمات', 'Between words'), min: 60, max: 900, get: () => gaps.space, set: v => { gaps.space = v; roomed(); } },
  kern: { text: tr('المسافة بينهما', 'Room between them'), min: -500, max: 500, cut: v => Math.max(-FREE, Math.min(FREE, v)), get: () => gaps.kern[chosenSpot?.pair] || 0, set: v => setKern(chosenSpot.pair, v) },
  right: { text: tr('يمين الحرف', 'Right of the letter'), min: -300, max: 500, cut: v => sideCut(byId.get(chosenSpot.id), 0, v), get: () => gaps.side[chosenSpot?.id]?.[0] || 0, set: v => setSide(0, v) }, left: { text: tr('يسار الحرف', 'Left of the letter'), min: -300, max: 500, cut: v => sideCut(byId.get(chosenSpot.id), 1, v), get: () => gaps.side[chosenSpot?.id]?.[1] || 0, set: v => setSide(1, v) },
};
for (const [k, d] of Object.entries(dials)) {
  d.bar = el('input', { type: 'range', min: d.min, max: d.max, step: 5, id: 'd-' + k }); d.out = el('output'); const nudge = (t, n, w) => { const b = el('button', { type: 'button', textContent: t, className: 'nudge' }); b.setAttribute('aria-label', w + comma + d.text); on(b, 'click', () => d.set(cut(d.get() + n, d))); return b; };
  d.row = el('div', { className: 'dial' }, el('label', { htmlFor: d.bar.id, textContent: d.text }), nudge('−', -5, tr('أقل', 'Less')), d.bar, nudge('+', 5, tr('أكثر', 'More')), d.out); on(d.bar, 'input', () => d.set(cut(+d.bar.value, d)));
  $(k === 'track' || k === 'words' ? 'roomall' : 'roomrows').append(d.row);
}
function spaceInfo() {
  if (chosenSpot && !(chosenSpot.pair ? [chosenSpot.a, chosenSpot.b] : [chosenSpot.id]).every(id => byId.has(id))) chosenSpot = null;      // its glyph was taken away since the font was made
  for (const d of Object.values(dials)) { d.bar.min = Math.min(d.min, d.get()); d.bar.max = Math.max(d.max, d.get()); d.bar.value = d.get(); d.out.textContent = shown(d.get()); }
  const c = chosenSpot?.id && byId.get(chosenSpot.id), drawn = !c || !!lastDrawn?.has(c.id), free = c && drawn ? loose(c) : [false, false]; $('spot').hidden = !chosenSpot; $('roomreset').textContent = roomUndo ? tr('تراجع', 'Undo') : tr('أزل كل تعديلات التباعد', 'Remove all spacing changes'); $('roomreset').hidden = !roomUndo && !gaps.track && gaps.space === 260 && !Object.keys(gaps.side).length && !Object.keys(gaps.kern).length; if (!chosenSpot) return;
  $('spotname').textContent = c ? label(c) : `${label(byId.get(chosenSpot.a))} + ${label(byId.get(chosenSpot.b))}`; dials.kern.row.hidden = !!c; dials.right.row.hidden = !free[0]; dials.left.row.hidden = !free[1]; $('spotedit').hidden = !c; $('spotedit').textContent = drawn ? tr('عدّل رسمته', 'Edit its drawing') : tr('ارسمه', 'Draw it');
  $('spotnote').textContent = !c ? tr('يتغير هذان الحرفان فقط عندما يتجاوران بهذا الشكل.', 'Changes only these two, when they stand side by side in these forms.') : !drawn ? tr('لم ترسم هذا الشكل بعد، فلا يغيّره التباعد. ارسمه أولًا.', 'You haven’t drawn this form yet, so spacing cannot change it. Draw it first.') : !free[0] && !free[1] ? tr('هذا الحرف متصل من الجهتين. طول الوصلة يتغير من قسم «الوصلة» في أدوات اللوحة.', 'This letter is joined on both sides. The length of the join is set under “Join” in the board tools.') : free[0] && free[1] ? tr('يتغير في كل كلمة فيها هذا الشكل.', 'Changes every word with this form.') : tr('يتغير في كل كلمة فيها هذا الشكل. الجهة الأخرى متصلة، وطولها من قسم «الوصلة».', 'Changes every word with this form. The other side is joined; its length is set under “Join”.');
  $('spotreset').hidden = c ? !gaps.side[chosenSpot.id] : !gaps.kern[chosenSpot.pair];
}
on($('spotreset'), 'click', () => { if (chosenSpot.pair) delete gaps.kern[chosenSpot.pair]; else delete gaps.side[chosenSpot.id]; roomed(); });
on($('spotedit'), 'click', () => { wayBack(); show(byId.get(chosenSpot.id), true); });
on($('roomreset'), 'click', () => { const was = gaps; gaps = roomUndo || { ...roomOf(), upm: gaps.upm, anc: gaps.anc, lift: gaps.lift, by: gaps.by }; const back = roomUndo ? null : was; roomed(); roomUndo = back; spaceInfo(); });

// ---------- all drawings in one file ----------
let loaded = null, undoBack = null, backTimer = 0;          // loaded: settles when the stored drawings are in
function backSay(t, undo) { $('backtext').textContent = t; $('backmsg').hidden = !t; undoBack = undo || null; $('backundo').hidden = !undo; clearTimeout(backTimer); if (t) backTimer = setTimeout(() => { undoBack = null; $('backmsg').hidden = true; }, undo ? 60000 : 12000); }
on($('backup'), 'click', async () => {
  endPath(false);
  await loaded; const cells = [...DOTS, ...T.cells].filter(c => some(c.id)).map(c => [c.id, { ...get(c.id), ly: layers.get(c.id) }]); if (!cells.length && !own.length) return backSay(tr('لا توجد رسومات بعد. ارسم حرفًا أولًا.', 'No drawings yet. Draw a letter first.'));
  try { download(await pack({ cells, own, join, name: familyName(), room: gaps, info, font: opened && { b: opened.F.b, map: opened.map, sig: opened.sig, name: opened.name, fam: opened.fam, info: opened.info } }), 'application/octet-stream', familyName().replace(/[\\/:*?"<>|]/g, '') + '.yadawi'); backSay(tr(`حفظت نسخة فيها كل رسوماتك (${cells.length}). افتحها من «استعد نسخة» على أي جهاز.`, `Saved a copy with all your drawings (${cells.length}). Open it with “Restore a copy” on any device.`)); }
  catch (e) { console.error(e); backSay(tr('تعذّر حفظ النسخة. جرّب مرة أخرى.', 'Couldn’t save the copy. Try again.')); }
});
on($('restore'), 'change', e => { const f = e.target.files[0]; if (f) restore(f); });
on($('fontin'), 'change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) openFont(f); });
on($('fontdrop'), 'click', dropFont);
const restore = file => bulk(() => bringBack(file));
async function bringBack(file) {
  endPath(false);
  await loaded; let d; $('restore').value = ''; const see = () => $('backmsg').scrollIntoView({ block: 'nearest' });
  try { d = await unpack(file); } catch (e) { backSay({ old: tr('هذا المتصفح قديم ولا يستطيع فتح النسخة. حدّثه ثم جرّب مرة أخرى.', 'This browser is too old to open the copy. Update it and try again.'), new: tr('هذه النسخة محفوظة من إصدار أحدث للموقع. حدّث الصفحة ثم جرّب مرة أخرى.', 'This copy was saved by a newer version of the site. Refresh the page and try again.') }[e.why] || tr('هذا الملف ليس نسخة رسومات من هذا الموقع، أو أنه تالف.', 'This file isn’t a copy of drawings from this site, or it is damaged.')); return see(); }
  const known = d.cells.length + d.own.length; if (!known) { backSay(tr('هذه النسخة فارغة، فلم أغيّر شيئًا.', 'This copy is empty, so nothing was changed.')); return see(); }
  if (!mayReplace()) return;
  const was = clearAll(), base = d.font && baseOf(d.font); own.push(...d.own); if (base) { opened = base; syncFeat(base.map); } syncOwn(); saveBase(); let n = 0, lost = d.lost;
  for (const [id, { ly, ...w }] of d.cells) { if (!byId.has(id)) { lost++; continue; } if (ly) layers.set(id, ly); work.set(id, w); n++; }
  heal(); fontSpots(); if (d.join) Object.assign(join, d.join); if (d.room) gaps = d.room; if (d.name) $('family').value = d.name; info = infoOf(d.info); saveInfo(); saveRoom(); fontMode();
  $('result').hidden = true; for (const id of new Set([...was.work.keys(), ...was.ly.keys(), ...work.keys()])) touched(id); cur = byId.get(cur.id) || byId.get('letter:ب:iso'); joinChanged(); saveName(); upmInfo(); tabs(); tiles(); show(has(cur.id) ? cur : T.cells.find(c => has(c.id)) || cur); count();
  backSay(tr(`فتحت النسخة كما حُفظت: ${n === 1 ? 'شكل واحد' : n + ' من الأشكال'}.${was.work.size ? ' وحلّت محل ما كان مفتوحًا.' : ''}${lost ? ` وتخطيت ${lost} لأنها تالفة أو غير معروفة.` : ''}`, `Opened the copy as it was saved: ${many(n, 'glyph')}.${was.work.size ? ' It took the place of what was open.' : ''}${lost ? ` Skipped ${lost} that were damaged or unknown.` : ''}`), () => backTo(was)); see();
}
const mayReplace = () => ![...work.keys()].some(has) || confirm(tr('سيُفتح هذا الملف كما حُفظ، ويحلّ محل كل الرسومات المفتوحة الآن. إن أردت الاحتفاظ بها فألغِ واحفظ نسخة منها أولًا. هل أفتحه؟', 'This file opens as it was saved, in the place of all the drawings that are open now. To keep them, cancel and save a copy first. Open it?'));
/** an empty board with settings as new, for a file that is opened; returns the state before, for backTo */
function clearAll() {
  const was = present || shot(); for (const o of own) spent.add(o.t); own.length = 0; syncOwn(); work.clear(); layers.clear(); syncing.clear(); feeding.clear(); dressing.clear(); for (const m of [traced, widths, lent, accepted]) m.clear(); autoW = 0; before = gapsWas = null; $('note').hidden = true; sel.clear(); picked.clear(); warn(null);
  opened = null; syncFeat(null); gaps = roomOf(); Object.assign(join, { on: true, w: null, len: 6, cap: 'flat', cut: .25, raw: false, mine: {}, over: {} }); shownJoin = 0; thickK = dotK = 1; untick(); return was;
}
function backTo(was) { record(); past.push(present); ahead.length = 0; putBack(was); $('result').hidden = true; backSay(tr('تراجعت، وعادت رسوماتك كما كانت.', 'Undone. Your drawings are back as they were.')); }
// ---------- a font one already has ----------
// Its glyphs come onto the board as shapes, while the font itself is kept: what leaves is that font with only the glyphs drawn again changed,
// so its ligatures, contextual forms and mark positions stay as they were. Letters it lacks are added after its last glyph.
const FONT_ERR = { woff: tr('هذا ملف WOFF مضغوط للمواقع. افتح ملف TTF أو OTF الأصلي للخط.', 'That’s a WOFF web font. Open the font’s original TTF or OTF file.'), collection: tr('هذا ملف يجمع عدة خطوط (TTC). افتح خطًا واحدًا بصيغة TTF أو OTF.', 'That file holds several fonts (TTC). Open one font as TTF or OTF.'), variable: tr('هذا خط متغيّر، وتعديل حروفه يفسد محاوره. افتح نسخة ثابتة منه (Static).', 'That’s a variable font, and editing its glyphs would break its axes. Open a static version of it.'), cid: tr('هذا خط CID مبني للغات الشرق الآسيوية، ولا أستطيع تعديله بعد.', 'That’s a CID-keyed font, which can’t be edited here yet.'), big: tr('جداول هذا الخط أكبر من أن أضيف إليها. الحروف المعدّلة محفوظة، لكن الحروف الجديدة لم تُضف.', 'This font’s tables are too large to add to.'), bad: tr('لم أستطع قراءة هذا الملف كخط TTF أو OTF.', 'I couldn’t read that file as a TTF or OTF font.') };
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36) + '.' + s.length; };
const drawingKey = id => { const w = merged(id); return w?.mask ? 'mask' : hash(JSON.stringify(w?.strokes.filter(s => s.m !== 'snap' && !s.fm) || [])); };      // fm: a mark glyph of the font, set on the letter by its own rules: not part of the letter's glyph
const keyAt = new Map();
function edited(id) { const v = versions.get(id) || 0, o = keyAt.get(id); if (o?.v !== v) keyAt.set(id, { v, k: drawingKey(id) }); return keyAt.get(id).k !== opened.sig[id]; }
let hbWait = null;
const hbLoad = () => hbWait ||= script(__HB__).then(() => window.yadawiHB).catch(() => null);      // the shaper, fetched only for a font one opens
function shaperOf(F, hb) {                                  // -> run(text, features): the glyphs the font draws for it, left to right, each with where it sits
  const face = new hb.Face(new hb.Blob(F.b)), font = new hb.Font(face), cls = new Map();
  const run = (text, feats = [], lang) => { const b = new hb.Buffer(); b.addText(text); b.guessSegmentProperties(); if (lang) b.setLanguage(lang); hb.shape(font, b, feats.map(f => hb.Feature.fromString(f))); const p = b.getGlyphPositions(); let x = 0; return b.getGlyphInfos().map((q, i) => { const o = { g: q.codepoint, cl: q.cluster, x: x + p[i].xOffset, y: p[i].yOffset, ax: p[i].xAdvance }; x += p[i].xAdvance; return o; }); };
  return { run, mark: g => { if (!cls.has(g)) cls.set(g, face.getGlyphClass(g)); return cls.get(g) === 3; } };
}
function shapeMap(F, S) {                                   // what the font itself draws for each letter: its one glyph, and the marks its rules set on it. Dots split off by the font are marks too
  const Z = '\u200d', ctx = c => c.f === 'ini' ? c.t + Z : c.f === 'med' ? Z + c.t + Z : c.f === 'fin' ? Z + c.t : c.t, ids = new Map(), marks = {}, fam = {}, famOf = new Map();
  const one = (t, feats) => { const r = S.run(t, feats); if (r.some(q => q.g === 0)) return null; const l = r.filter(q => F.subs(q.g).length), b = l.filter(q => !S.mark(q.g)); return b.length === 1 ? { g: b[0].g, ms: l.filter(q => S.mark(q.g)).map(q => [q.g, q.x - b[0].x, q.y - b[0].y]) } : null; };
  for (const d of DOTS) { const o = one(d.ch); if (o?.ms.length === 1) { const g = o.ms[0][0]; ids.set(d.id, g); fam[d.dn] = [[g, 0]]; famOf.set(g, [d.dn, 0]); } }      // the dots cells hold the font's own dot glyphs
  for (const c of T.cells) {
    if (c.part || !['letter', 'lig', 'swash'].includes(c.k)) continue; const o = one(ctx(c), c.k === 'swash' ? ['swsh'] : c.k === 'lig' ? ['dlig'] : []); if (!o) continue;
    if (c.k === 'swash' && one(ctx(c))?.g === o.g) continue;      // no swash of its own
    ids.set(c.id, o.g); if (!o.ms.length) continue; marks[c.id] = o.ms; const P = places(c).slots;
    if (o.ms.length === 1 && P.length === 1 && !famOf.has(o.ms[0][0]) && fam[P[0].n]) { famOf.set(o.ms[0][0], [P[0].n, P[0].flip ? 1 : 0]); fam[P[0].n].push([o.ms[0][0], P[0].flip ? 1 : 0]); }      // another glyph of the same dots, below the line or turned
  }
  return { ids, marks, fam, famOf };
}
function gidsOf(F) {                                        // which glyph of the font each cell shows
  const out = new Map(), u = ch => F.cmap.get(ch.codePointAt(0)), K = { ini: 'init', med: 'medi', fin: 'fina' }, arabic = q => q in T.names && q !== 'ء';
  const form = (ch, f) => { const g = u(ch); return g == null ? null : f === 'iso' ? F.forms.isol.get(g) ?? g : F.forms[K[f]].get(g) ?? null; };
  const lig = c => {
    const ch = [...c.t], joins = i => i >= 0 && i < ch.length - 1 && arabic(ch[i]) && arabic(ch[i + 1]) && !T.rightOnly.includes(ch[i]);
    const from = ch.map((q, i) => { const pre = i ? joins(i - 1) : c.f === 'fin' || c.f === 'med', post = i < ch.length - 1 ? joins(i) : c.f === 'ini' || c.f === 'med'; return form(q, pre && post ? 'med' : pre ? 'fin' : post ? 'ini' : 'iso') ?? u(q); });
    for (const seq of [from, ch.map(u)]) { const l = F.ligs.find(o => o.from.length === seq.length && o.from.every((g, i) => g === seq[i])); if (l) return l.to; } return null;
  };
  for (const c of T.cells) {
    if (c.part || c.k === 'own' || c.k === 'feat') continue;
    const g = c.k === 'swash' ? F.feats.swsh?.map.get(form(c.t, c.f)) : c.k === 'letter' ? form(c.t, c.f) : c.k === 'lig' ? lig(c) : [...c.t].length === 1 ? u(c.t) : null;
    if (g != null && g < F.n && F.subs(g).length) out.set(c.id, g);
  }
  return out;
}
const AUTO = new Set(['ccmp', 'locl', 'rlig', 'liga', 'clig', 'aalt']);      // rules the text applies by itself; a swash that found no swash cell is listed with the features
const FEAT = { swsh: ['سواش', 'Swash'], calt: ['بدائل السياق', 'Contextual alternates'], rclt: ['بدائل السياق', 'Contextual alternates'], dlig: ['تراكيب اختيارية', 'Optional ligatures'], titl: ['عناوين', 'Titling'], salt: ['بدائل', 'Alternates'], jalt: ['بدائل المدّ', 'Justification alternates'], cswh: ['سواش في السياق', 'Contextual swash'], pnum: ['أرقام متناسبة', 'Proportional digits'], tnum: ['أرقام متساوية', 'Tabular digits'], lnum: ['أرقام بارتفاع الحروف', 'Lining digits'], onum: ['أرقام قديمة', 'Oldstyle digits'], frac: ['كسور', 'Fractions'], sups: ['فوق السطر', 'Superscript'], subs: ['تحت السطر', 'Subscript'], ordn: ['ترتيبي', 'Ordinals'], zero: ['صفر مشطوب', 'Slashed zero'], smcp: ['حروف صغيرة', 'Small caps'], c2sc: ['حروف صغيرة', 'Small caps'], case: ['حسب حالة الحرف', 'Case forms'], hist: ['تاريخية', 'Historical'], ornm: ['زخارف', 'Ornaments'], mset: ['علامات', 'Marks'] };
const featName = t => /^ss\d\d$/.test(t) ? tr(`مجموعة ${+t.slice(2)}`, `Set ${+t.slice(2)}`) : /^cv\d\d$/.test(t) ? tr(`بديل ${+t.slice(2)}`, `Variant ${+t.slice(2)}`) : FEAT[t] ? tr(...FEAT[t]) : t;
function featsOf(F, taken) {                                // the glyphs the font's own features bring, each once: [id, gid, its name, width of its cell]
  const ch = new Map(), out = [], k = T.S * 1000 / F.upm; for (const [u, g] of F.cmap) if (!ch.has(g)) ch.set(g, String.fromCodePoint(u)); for (const m of Object.values(F.forms)) for (const [a, b] of m) if (ch.has(a) && !ch.has(b)) ch.set(b, ch.get(a));
  for (const [tag, f] of Object.entries(F.feats).sort((a, b) => (b[0] === 'swsh') - (a[0] === 'swsh'))) {      // a glyph in several features is listed once, under swash if it is one
    if (AUTO.has(tag)) continue;
    for (const [g, from] of f.out) {
      if (taken.has(g) || g >= F.n || !F.subs(g).length) continue; taken.add(g); const b = boxOfSubs(F.subs(g)), t = from.map(q => ch.get(q) || '').join('');
      out.push([`feat:${tag}:${g}`, g, `${featName(tag)} (${tag})${t ? ' · ' + t : ''}`, +Math.max(168.97, Math.min(700, (b[2] - b[0]) * k + 100)).toFixed(2)]);
    }
  }
  return out;
}
const featCell = (id, m) => { const w = m[3]; return { id, k: 'feat', t: '', f: 'iso', n: m[4], ex: 'feat', p: 0, w, base: T.cells[0].base, path: '', l0: 46.6, r0: w - 46.6, b0: 50, b1: w - 50, red: [], num: [] }; };
function syncFeat(map) {                                    // the cells of those glyphs follow the font that is open
  for (const c of T.cells.filter(c => c.k === 'feat')) byId.delete(c.id);
  T.cells.splice(0, T.cells.length, ...T.cells.filter(c => c.k !== 'feat'), ...Object.entries(map || {}).filter(([id]) => id.startsWith('feat:')).map(([id, m]) => featCell(id, m)));
  for (const c of T.cells) byId.set(c.id, c); cur = byId.get(cur.id) || byId.get('letter:ب:iso');
}
function fontItems(subs, map) {                             // outlines -> shapes of the board: each outline on its own, its holes with it, so overlapping outlines still add up
  const loops = subs.map(sp => {
    const P = q => map(q), N = [[...P(sp.s), 1, 1, null, null, null, null]];
    for (const s of sp.segs) { const a = N.at(-1), p = P(s.p); if (s.c1) { const c = P(s.c1); a[6] = c[0] - a[0]; a[7] = c[1] - a[1]; } const c2 = s.c2 && P(s.c2); N.push([...p, 1, 1, c2 ? c2[0] - p[0] : null, c2 ? c2[1] - p[1] : null, null, null]); }
    const z = N.at(-1); if (Math.hypot(z[0] - N[0][0], z[1] - N[0][1]) > 1e-3) N.push([N[0][0], N[0][1], 1, 1, null, null, null, null]); else { z[0] = N[0][0]; z[1] = N[0][1]; N[0][4] = z[4]; N[0][5] = z[5]; }
    for (const q of N) if (q[4] != null && q[6] != null) { const a = Math.hypot(q[4], q[5]), b = Math.hypot(q[6], q[7]); if (a > 1e-3 && b > 1e-3 && Math.abs(q[4] * q[7] - q[5] * q[6]) / (a * b) < .035 && q[4] * q[6] + q[5] * q[7] < 0) q[3] = 0; }
    const p = curve(N, true); return N.length > 2 ? { closed: 1, p, nodes: N, nl: 0, ex: 1, z: area(p) } : null;
  }).filter(Boolean).sort((a, b) => Math.abs(b.z) - Math.abs(a.z)), items = [];
  for (const l of loops) {
    const host = loops.filter(o => o !== l && Math.abs(o.z) > Math.abs(l.z) && inside(o.p, l.p[0], l.p[1])).at(-1);
    if (host?.item && Math.sign(host.z) !== Math.sign(l.z)) host.item.loops.push(l); else items.push(l.item = { m: 'shape', loops: [l] });
  }
  for (const l of loops) { delete l.z; delete l.item; } return items;
}
function nodeSubs(N) {                                      // board nodes -> one outline in points
  if (!N || N.length < 3) return null; const segs = [];
  for (let i = 0; i < N.length - 1; i++) { const [a, c1, c2, p] = segment(N, i, true), L = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, off = q => Math.abs((p[0] - a[0]) * (q[1] - a[1]) - (p[1] - a[1]) * (q[0] - a[0])) / L; segs.push(off(c1) < .01 && off(c2) < .01 ? { c1: null, c2: null, p } : { c1, c2, p }); }
  return { s: [N[0][0], N[0][1]], segs, closed: 1 };
}
function subsOf(c, x0, k) {                                 // a cell's drawing in units of the font, measured from x0 and the baseline
  const w0 = work.get(c.id), w = { ...w0, strokes: w0.strokes.filter(s => !s.fm) }, fu = p => p && [(p[0] - x0) / k, (c.base - p[1]) / k], to = sp => sp && { s: fu(sp.s), closed: 1, segs: sp.segs.map(q => ({ c1: fu(q.c1), c2: fu(q.c2), p: fu(q.p) })) };
  if (onlyShapes(w.strokes, w.mask)) return open(w.strokes, null, w.simp || 0).flatMap(s => s.m === 'shape' ? s.loops.map(l => to(nodeSubs(l.nodes?.length > 2 ? l.nodes : fitLoop(l.p, .12)))) : []).filter(Boolean);
  const g = traceOf(c, w, 0, true); if (!g) return null;       // drawn with the pen or rubbed out: traced like any drawing
  return g.contours.map(q => quadSubs(q.map(p => { const [x, y] = fu([g.x0 + p.x * T.S, c.base - p.y * T.S]); return { x, y, on: p.on }; }))).filter(Boolean);
}
const itemSubs = (items, fu) => (onlyShapes(items) ? open(items, null, 0) : toShapes(items, null, 0)).flatMap(s => s.m === 'shape' ? s.loops.map(l => nodeSubs(l.nodes?.length > 2 ? l.nodes : fitLoop(l.p, .12))) : []).filter(Boolean)
  .map(sp => ({ s: fu(sp.s), closed: 1, segs: sp.segs.map(q => ({ c1: q.c1 && fu(q.c1), c2: q.c2 && fu(q.c2), p: fu(q.p) })) }));      // drawn items -> outlines in units of the font
function shapeText(text, { ligatures = true, swash = false } = {}) {                                  // the text as the open font draws it, in reading order: which cell each glyph belongs to, so a press on it can open that cell
  const S = font?.S || opened?.S; if (!S || !text) return []; const F = opened.F, u = 1000 / F.upm, on = [...(ligatures ? ['dlig'] : []), ...(swash ? ['swsh'] : [])], r = S.run(text, on).filter(q => q.g), plain = S.run(text, [...on, '-calt', '-rclt', '-cswh']).filter(q => !S.mark(q.g)) /* the letters before the font swaps them for their neighbours, for a glyph with no cell of its own */, ends = [...new Set(r.map(q => q.cl))].sort((a, b) => a - b), out = []; let base = null;
  const rev = opened.rev ||= (() => { const m = new Map(); for (const [id, v] of Object.entries(opened.map)) { if (!m.has(v[0])) m.set(v[0], []); m.get(v[0]).push(id); } for (const [n, l] of Object.entries(opened.fam || {})) for (const [g] of l) if (!m.has(g)) m.set(g, ['dots:' + n]); return m; })();
  const cellOf = (g, t) => { const l = rev.get(g) || []; return l.find(id => byId.get(id)?.t === t) || l.find(id => byId.get(id)?.t === [...t][0]) || l[0]; };
  for (const q of [...r].sort((a, b) => a.cl - b.cl || S.mark(a.g) - S.mark(b.g))) {
    const to = ends.find(e => e > q.cl) ?? text.length;
    if (!S.mark(q.g)) out.push(base = { t: text.slice(q.cl, to), from: q.cl, to, g: q.g, id: cellOf(q.g, text.slice(q.cl, to)) || cellOf(plain.find(o => o.cl === q.cl)?.g, text.slice(q.cl, to)), mark: false, x: q.x });
    else if (base?.from === q.cl) out.push({ mark: true, g: q.g, from: q.cl, to, id: cellOf(q.g, ''), dx: (q.x - base.x) * u, dy: q.y * u });
  }
  return out;
}
const SIDES = 'بتثجحخسشصضطظعغفقكلمنهي', ALL = SIDES + 'ادذرزو';
function basesOf(c, g, mark) {                              // the glyphs a letter takes in words, next to other letters, while that mark is on it (0: any): the font may swap its form by its neighbours
  const S = opened.S, out = new Set([g]), key = c.id + '|' + mark, seen = opened.vars ||= new Map(); if (!S || c.k !== 'letter') return [...out];      /* shortcut: only letters look at their neighbours; a ligature keeps its own glyph */ if (seen.has(key)) return seen.get(key);
  const words = c.f === 'iso' ? [...ALL.replace(SIDES, '')].map(a => [a + c.t, 1]) : c.f === 'ini' ? [...ALL].map(b => [c.t + b, 0]) : c.f === 'fin' ? [...SIDES].map(a => [a + c.t, 1]) : [...SIDES].flatMap(a => [...ALL].map(b => [a + c.t + b, 1]));
  for (const [t, at] of words) { const r = S.run(t).filter(q => q.cl === at); if (mark && !r.some(q => q.g === mark)) continue; for (const q of r) if (q.g !== mark && !S.mark(q.g)) out.add(q.g); }
  for (const b of out) for (const a of opened.F.alts?.get(b) || []) if (!S.mark(a)) out.add(a);      /* and the forms the font's rules can swap them for, in words longer than these */
  for (const q of opened.F.ligs) if (out.has(q.from[0])) out.add(q.to);      /* and the ligatures it begins */
  const l = [...out]; seen.set(key, l); return l;
}
const hexOf = s => [...s].map(q => q.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')).join('_');
function drawnSubs(c, x0, k) { try { return subsOf(c, x0, k); } catch (e) { console.error(c.id, e); skipped.push(c); return null; } }
async function buildBase() {
  const todo = T.cells.filter(c => ready(c) && !c.part), here = new Set(todo), F = opened.F, k = T.S * 1000 / F.upm, edits = new Map(), adds = [], more = new Map(), K = { ini: 'init', med: 'medi', fin: 'fina' }, forms = { init: new Map(), medi: new Map(), fina: new Map() };
  for (const c of todo) { const m = opened.map[c.id]; if (!m || !edited(c.id)) continue; const subs = drawnSubs(c, m[1], k); if (subs?.length) edits.set(m[0], { subs, adv: m[2] }); }
  for (const [n, l] of Object.entries(opened.fam || {})) {  // a dots cell drawn again: every glyph of those dots takes it, turned where the font turns them, on the spot the old one filled
    const id = 'dots:' + n, a = opened.map[id] && has(id) && edited(id) && art(/^\d+$/.test(n) ? +n : n); if (!a) continue;
    for (const [g, flip] of l) { const it = flip ? art(/^\d+$/.test(n) ? +n : n, true).items : a.items, b = boxOfSubs(F.subs(g)), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, subs = itemSubs(it, p => [p[0] / k + cx, -p[1] / k + cy]); if (subs.length) edits.set(g, { subs, adv: F.adv(g) }); }
  }
  for (const ch of Object.keys(T.names)) {                  // letters the font lacks: drawn here, or bodies taken from its own letters
    if (F.cmap.has(ch.codePointAt(0))) continue; const got = {}, all = ['iso', 'ini', 'med', 'fin'].map(f => byId.get(`letter:${ch}:${f}`)).filter(Boolean);
    if (!all.every(c => here.has(c))) continue;                // only whole letters: a missing form would break the words it is in
    for (const f of ['iso', 'ini', 'med', 'fin']) {
      const c = byId.get(`letter:${ch}:${f}`); if (!c || !here.has(c) || opened.map[c.id]) continue; const s = linked(work.get(c.id)), from = s && opened.map[s.src];
      let x0 = from ? from[1] + s.x : c.jl; if (x0 == null) { const l = drawnSubs(c, 0, k); if (!l?.length) continue; x0 = (boxOfSubs(l)[0] - 50) * k; }      // drawn here: joined sides end at the joins, free ones get a margin
      const subs = drawnSubs(c, x0, k); if (!subs?.length) continue; const adv = from?.[2] ?? (c.jr != null ? (c.jr - x0) / k : boxOfSubs(subs)[2] + 50);
      got[f] = F.n + adds.push({ subs, adv, name: 'uni' + hexOf(ch) + (f === 'iso' ? '' : '.' + K[f]) }) - 1;
    }
    const g0 = got.iso ?? got.ini ?? got.fin ?? got.med; if (g0 == null) continue; more.set(ch.codePointAt(0), g0); for (const f of ['ini', 'med', 'fin']) if (got[f] != null && got[f] !== g0) forms[K[f]].set(g0, got[f]);
  }
  const marks = []; for (const c of todo) { const m = opened.map[c.id]; if (m) for (const s of work.get(c.id).strokes) if (s.fm && s.fx != null && Math.hypot(s.x - s.fx, s.y - s.fy) > .3) marks.push({ bases: basesOf(c, m[0], s.fm), mark: s.fm, dx: (s.x - s.fx) / k, dy: (s.fy - s.y) / k }); }      // dots moved where the font's own rules set them
  const unit = k, moved = new Map(), vowels = [0, 1].map(k => T.cells.filter(c => c.k === 'mark' && +isLow(c.t) === k && opened.map[c.id]).map(c => opened.map[c.id][0]));
  for (const c of todo) for (const k of [0, 1]) {           // vowel marks moved by their spot: one rule for all letters moved as far, whether a dot stands between or not
    const m = opened.map[c.id], b = gaps.by[c.id]?.[k]; if (!m || !b || !vowels[k].length || !(b[0] || b[1])) continue; const dots = work.get(c.id)?.strokes.filter(s => s.fm).map(s => s.fm) || [], key = [k, ...b].join(), q = moved.get(key) || { bases: new Set(), via: new Set(), mark: vowels[k], dx: b[0] / unit, dy: -b[1] / unit }; moved.set(key, q); basesOf(c, m[0], 0).forEach(g => q.bases.add(g)); dots.forEach(g => q.via.add(g));
  }
  for (const q of moved.values()) { marks.push({ ...q, bases: [...q.bases], via: null }); if (q.via.size) marks.push({ ...q, bases: [...q.bases], via: [...q.via] }); }
  let bytes; try { bytes = patchFont(F, { edits, adds, cmap: more, forms, marks, family: familyName(), info: infoNames(opened.info, true) }); } catch (e) { if (e.why !== 'big') throw e; bytes = patchFont(F, { edits, family: familyName(), info: infoNames(opened.info, true) }); say1(FONT_ERR.big); }
  const name = 'mine' + ++seq, f = new FontFace(name, bytes); await f.load();
  const hb = await hbLoad(); if (opened?.F !== F) return build();      // another font, or none, was opened meanwhile
  if (!opened.S) opened.S = hb && shaperOf(F, hb);
  const gb = new Map(), glyphs = new Proxy({}, { get: (_, g) => { g = +g; if (!gb.has(g)) { const s = F.subs(g); gb.set(g, { box: s.length ? boxOfSubs(s).map(v => v * 1000 / F.upm) : [0, 0, 0, 0], contours: s, name: '' }); } return gb.get(g); } });
  font = { bytes, ext: F.cff ? 'otf' : 'ttf', shape: shapeText, S: marks.length && hb ? shaperOf({ b: bytes }, hb) : null /* the font as built, when marks were moved, so they are pressed where they now are */, glyphs, marks: new Map(), bases: new Map(), codes: new Set([...F.cmap.keys(), ...more.keys()]), missing: new Set(), count: edits.size + adds.length };
  document.fonts.add(f); if (face) document.fonts.delete(face); face = f; $('try').style.fontFamily = $('livetry').style.fontFamily = $('ftry').style.fontFamily = `${name}, Alexandria, sans-serif`;
  const m = el('canvas').getContext('2d'); m.font = `1000px ${name}`; bytes.asc = m.measureText('\u0628').fontBoundingBoxAscent;      // where the page puts the baseline, as it measures this font
  return todo;
}
function saveBase() { store.keep('#base', opened && { b: opened.F.b, map: opened.map, sig: opened.sig, name: opened.name, fam: opened.fam, info: opened.info }); }
function baseOf(o) { try { return o?.b && { F: readFont(o.b), map: o.map || {}, sig: o.sig || {}, name: o.name || '', fam: o.fam || {}, info: infoOf(o.info) }; } catch { return null; } }
function fontSpots() { if (opened) for (const id of Object.keys(opened.map)) for (const s of work.get(id)?.strokes || []) if (s.fm && s.fx == null) { s.fx = s.x; s.fy = s.y; } }      // a font opened before the font's own spot of its marks was kept: where they are now is where the font put them
async function loadBase() { opened = baseOf(await store.read('#base')); syncFeat(opened?.map); fontSpots(); if (T.cells.some(c => c.k === 'feat')) await store.load(); fontMode(); }      // their drawings were passed over while their cells were not there yet
function fontMode() {                                       // what changes on the page while a font is open
  if (opened) { gaps.upm = opened.F.upm; if (mode === 'space') setMode('type'); } for (const b of $('mode').children) b.hidden = !!opened && b.dataset.m === 'space';
  $('save').textContent = opened?.F.cff ? tr('نزّل الخط OTF', 'Download OTF') : tr('نزّل الخط TTF', 'Download TTF');
  infoShow(); $('fontbox').hidden = !opened; if (opened) $('fontname').textContent = opened.name || tr('خط بلا اسم', 'An unnamed font'); upmInfo();
}
const reserved = F => /reserved font name/i.test((F.names[0] || '') + (F.names[13] || ''));
function licence(F) {
  return F.fsType & 2 ? tr('تنبيه: رخصة هذا الخط تمنع تعديله. لا تنشر نسخة معدّلة منه إلا بإذن صاحبه.', 'Careful: this font’s licence forbids changing it. Don’t publish an edited copy without its owner’s permission.')
    : reserved(F) ? tr('رخصته OFL وتحجز اسمه، فسمّيته اسمًا جديدًا لا يحمله. أبقِ الرخصة مع الخط إن نشرته.', 'Its OFL licence reserves its name, so I gave it a new one without it. Keep the licence with the font if you publish it.')
    : /open font licen[cs]e|\bOFL\b/i.test((F.names[13] || '') + (F.names[14] || '')) ? tr('رخصته OFL: يجوز تعديله ونشره بشرط أن تبقى الرخصة معه.', 'Its licence is the OFL: you may change and share it as long as the licence goes with it.')
    : tr('تأكد أن رخصته تسمح بالتعديل قبل أن تنشره.', 'Make sure its licence allows changes before you publish it.');
}
const openFont = file => bulk(() => bringFont(file));
async function bringFont(file) {
  endPath(false); await loaded; let F;
  try { F = readFont(new Uint8Array(await file.arrayBuffer())); } catch (e) { backSay(FONT_ERR[e.why] || FONT_ERR.bad); $('backmsg').scrollIntoView({ block: 'nearest' }); return; }
  const hb = await hbLoad(), S = hb && shaperOf(F, hb), sm = S && shapeMap(F, S), ids = gidsOf(F);
  if (sm) { for (const id of [...ids.keys()]) if (/^(letter|lig|swash):/.test(id)) ids.delete(id); for (const [id, g] of sm.ids) ids.set(id, g); }      // shaped like a browser would; without the shaper, the font's tables alone
  if (!ids.size) { backSay(tr('لم أجد في هذا الخط حروفًا أستطيع وضعها في الخانات.', 'I found no glyphs in this font that fit the cells.')); return; }
  if (!mayReplace()) return;
  const was = clearAll(), k = T.S * 1000 / F.upm, map = {}, sig = {};
  for (const [id, g, n, w] of featsOf(F, new Set(ids.values()))) { map[id] = [g, 0, 0, w, n]; ids.set(id, g); } syncFeat(map);
  for (const [id, g] of ids) {
    const c = byId.get(id), subs = F.subs(g), b = boxOfSubs(subs), adv = F.adv(g);
    if (c.k === 'dots') { const m = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; work.set(id, { strokes: fontItems(subs, p => [c.w / 2 + (p[0] - m[0]) * k, T.h / 2 - (p[1] - m[1]) * k]), redo: [], mask: null, simp: 0 }); map[id] = [g, 0, adv]; continue; }
    const x0 = c.jl != null ? c.jl : c.jr != null ? c.jr - adv * k : (c.b0 != null ? (c.b0 + c.b1) / 2 : c.w / 2) - (b[0] + b[2]) / 2 * k, at = (dx, dy) => p => [x0 + (p[0] + dx) * k, c.base - (p[1] + dy) * k];
    const ms = (sm?.marks[id] || []).map(([mg, dx, dy], i) => {    // the marks the font sets on it, where it sets them: tied to their dots cell when there is one
      const it = fontItems(F.subs(mg), at(dx, dy)), m = middle(boxAll(it)), f = sm.famOf.get(mg), items = it.map(s => shift(s, -m[0], -m[1]));
      return { m: 'copy', x: +m[0].toFixed(2), y: +m[1].toFixed(2), items, mask: null, fm: mg, fx: +m[0].toFixed(2), fy: +m[1].toFixed(2), ...(f && i === 0 && places(c).slots.length === 1 && { src: 'dots:' + f[0], dot: 0, px: m[0], py: m[1], print: printOf(items), fixed: 1, font: 1 }) };
    });
    work.set(id, { strokes: [...fontItems(subs, at(0, 0)), ...ms], redo: [], mask: null, simp: 0 }); map[id] = [g, +x0.toFixed(3), adv, ...(map[id]?.slice(3) || [])];
  }
  const byG = new Map(); for (const [id, g] of ids) if (id.startsWith('letter:')) { if (!byG.has(g)) byG.set(g, []); byG.get(g).push(byId.get(id)); }
  for (const [s, ...rest] of byG.values()) for (const o of rest) {      // letters drawn by one glyph share one body: a change to one reaches the others
    const [ax, ay] = align(s, o), dx = map[o.id][1] - map[s.id][1], dy = o.base - s.base; if (!kin(s, o) || Math.hypot(ax - dx, ay - dy) > .5) continue; const sw = work.get(s.id);
    work.set(o.id, { ...work.get(o.id), strokes: [{ m: 'copy', x: +dx.toFixed(2), y: +dy.toFixed(2), w: widthOf(sw), items: structuredClone(sw.strokes.filter(q => !q.fm)), mask: null, body: 1, src: s.id }, ...work.get(o.id).strokes.filter(q => q.fm)] });
  }
  opened = { F, map, sig, name: F.names[16] || F.names[1] || file.name.replace(/\.\w+$/, ''), fam: sm?.fam || {}, info: infoOf(), S };
  for (const d of DOTS) { if (map[d.id]) continue;                                   // the dots and the hamza for letters the font lacks, taken from its own letters
    const l = [byId.get(`letter:${d.ch}:iso`), ...T.cells].filter(c => { const P = c && map[c.id] && mayTake(c) ? places(c).slots : []; return P.length === 1 && 'dots:' + P[0].n === d.id && !P[0].flip; }).map(c => splitDots(c)[2]).find(l => l.length); if (!l) continue;
    const b = boxAll(l), dx = d.w / 2 - (b[0] + b[2]) / 2, dy = T.h / 2 - (b[1] + b[3]) / 2; work.set(d.id, { strokes: l.map(s => shift(structuredClone(s), dx, dy)), redo: [], mask: null, simp: 0 });
  }
  for (const id of new Set([...was.work.keys(), ...was.ly.keys(), ...work.keys()])) touched(id); for (const id of ids.keys()) if (!sm?.marks[id]) linkDots(byId.get(id)); for (const id of ids.keys()) sig[id] = drawingKey(id);
  gaps = { ...gaps, upm: F.upm }; saveRoom(); join.on = false; $('family').value = reserved(F) ? tr('خطي المعدّل', 'My Edited Font') : opened.name + ' ' + tr('يدوي', 'Yadawi'); saveName(); saveBase(); fontMode(); joinChanged();
  $('result').hidden = true; tabs(); tiles(); show(byId.get('letter:ب:iso') && map['letter:ب:iso'] ? byId.get('letter:ب:iso') : byId.get(ids.keys().next().value)); count(); fit(); $('filemenu').hidePopover?.();
  backSay(tr(`فتحت «${opened.name}»: ${ids.size} شكلًا في خاناتها، وبقيت أشكاله الأخرى (${F.n - ids.size}) وكل تراكيبه وقواعده كما هي. ${licence(F)}`, `Opened “${opened.name}”: ${ids.size} glyphs in their cells; its other ${F.n - ids.size} glyphs and all its ligatures and rules stay as they are. ${licence(F)}`), () => backTo(was));
  $('backmsg').scrollIntoView({ block: 'nearest' });
}
function linkDots(c) {                                     // a letter's own dots, when they are the dots of the dots cell, become that cell's: a change there reaches every letter
  const P = places(c).slots, a = P.length === 1 && art(P[0].n, P[0].flip); if (!a) return; const w = work.get(c.id); if (w.strokes.some(s => s.dot != null)) return;
  const aw = a.box[2] - a.box[0], ah = a.box[3] - a.box[1], l = open(w.strokes, null, 0), fits = q => { const b = boxOf(q); return b[2] - b[0] <= aw * 1.15 + 1 && b[3] - b[1] <= ah * 1.15 + 1; };      // a dot is no bigger than the dots of its cell
  const loose = l.filter(fits), body = l.filter(q => !fits(q)); if (!loose.length || !body.length) return;
  const f = printOf(loose), m = middle(boxAll(loose)), same = Math.abs(f[1] - aw) < .8 && Math.abs(f[2] - ah) < .8; work.set(c.id, { ...w, strokes: body }); const auto = seatOf(c, work.get(c.id))(0) || m;
  const own = !same && structuredClone(loose).map(s => shift(s, -m[0], -m[1]));      // dots this letter draws otherwise keep their shape, and still move with the others
  work.set(c.id, { ...w, strokes: [...body, { m: 'copy', x: m[0], y: m[1], items: own || structuredClone(a.items), mask: null, src: 'dots:' + P[0].n, dot: 0, px: auto[0], py: auto[1], print: own ? null : a.print, fixed: 1, font: 1, ...(own && { edited: 1 }) }] }); touched(c.id);
}
function dropFont() {                                       // the drawings stay; the font they came from is let go
  const was = opened; for (const id of Object.keys(was.map)) { const w = work.get(id); if (w && !w.nd) { work.set(id, { ...w, nd: 1 }); store.put(id); } }      // their dots are in them already: none are added once they are ordinary drawings
  opened = null; saveBase(); syncFeat(null); fontMode(); tiles(); show(cur); count(); $('result').hidden = true; $('filemenu').hidePopover?.();
  backSay(tr('أغلقت الخط المفتوح. بقيت حروفه على اللوحة كرسومات عادية.', 'Closed the font. Its glyphs stay on the board as ordinary drawings.'), () => { opened = was; saveBase(); syncFeat(opened.map); fontMode(); tiles(); show(cur); count(); backSay(''); });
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
on(window, 'resize', () => { if (!live) fit(); }); new ResizeObserver(() => { if (!live) fit(); }).observe($('paper'));
if (!pen.calm) { pen.calm = true; pen.nums = pen.dots = false; }      // the order of the strokes and the red dots wait in the View menu
if (phone.matches && !pen.phone && (innerWidth < 600 || innerHeight <= 500)) { pen.phone = true; pen.coords = pen.tkeys = false; }      // so do the numbers and the touch keys on a phone, where they would lie over the letter
panel();
for (const d of document.querySelectorAll('.fold')) { d.open = !!pen.folds[d.id]; on(d.firstElementChild, 'click', () => { pen.folds[d.id] = !d.open; savePen(); }); }      // a folded part stays as it was left
for (const m of document.querySelectorAll('.menu')) {       // opens under its button
  const b = document.querySelector(`[popovertarget=${m.id}]`); on(m, 'beforetoggle', e => { if (e.newState !== 'open') return; if (m.id === 'lettermenu') letterMenu(); if (m.id === 'viewmenu') upmInfo(); const r = (b.offsetParent ? b : $('morebtn')).getBoundingClientRect(), w = Math.min(m.id === 'lettermenu' ? 356 : 272, innerWidth - 16); m.style.maxHeight = innerHeight - r.bottom - 16 + 'px'; m.style.width = w + 'px'; m.style.top = r.bottom + 6 + 'px'; m.style.left = Math.max(8, Math.min(innerWidth - w - 8, document.dir === 'rtl' ? r.right - w : r.left)) + 'px'; });
  on(window, 'scroll', () => { if (m.matches(':popover-open')) m.hidePopover(); }, { passive: true });
}
for (const b of document.querySelectorAll('#toasts .shut')) on(b, 'click', () => { b.parentElement.hidden = true; });
show(cur); theme(root.dataset.theme); count(); setPage('draw');
let width = 0;
new ResizeObserver(() => { if (width === innerWidth || live) return; width = innerWidth; fit(); grow(); }).observe(document.body);
function reseat() {                                         // once: the models of these joined forms were corrected, so bodies copied into them move to where they belong
  try { if (localStorage.getItem('khat-high')) return; localStorage.setItem('khat-high', 1); } catch { return; } const ids = ['ٵ:fin', 'ٶ:fin', 'ٷ:fin', 'ٸ:fin', 'ٸ:med', 'ٸ:ini'].map(k => 'letter:' + k).filter(copied);
  for (const id of ids) { const w = work.get(id), s = linked(w), from = byId.get(s.src); if (!from) continue; const [x, y] = align(from, byId.get(id)); work.set(id, { ...w, nd: 0, strokes: w.strokes.filter(q => q.dot == null && q.m !== 'snap').map(q => q === s ? { ...s, x: +x.toFixed(2), y: +y.toFixed(2) } : q) }); touched(id); } if (ids.length) dressSoon(ids);
}
loaded = store.load().then(loadBase).then(() => { present = shot(); heal(); reseat(); for (const w of work.values()) for (const s of w.strokes) if (s.comp) feedSoon(s.src); tiles(); fit(); count(); measureSoon(); liveText(); freshSoon(); if (pen.alltools == null) { pen.alltools = work.size > 0; savePen(); layout(); } });      // a newcomer starts simple; who has drawn here before keeps every tool
document.fonts?.ready.then(() => fit());
