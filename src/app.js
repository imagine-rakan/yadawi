import T from './template.json';
import { Q, traceCell } from './trace.js';
import { buildFont } from './font.js';
import { Reader } from './read.js';

const $ = id => document.getElementById(id), on = (e, t, f, o) => e.addEventListener(t, f, o);
const el = (tag, p = {}, ...kids) => { const e = Object.assign(document.createElement(tag), p); e.append(...kids); return e; };
const byId = new Map(T.cells.map(c => [c.id, c]));
const GROUPS = [['letter', 'الحروف'], ['lig', 'التراكيب'], ['swash', 'السواش'], ['digit', 'الأرقام'], ['sign', 'الترقيم والرموز'], ['mark', 'التشكيل']];
const FORM = { iso: 'منفصل', ini: 'أول الكلمة', med: 'وسط الكلمة', fin: 'آخر الكلمة' };
const title = c => c.n || (c.k === 'lig' ? c.t : T.names[c.t] || c.t);
const sub = c => c.n ? '' : (c.k === 'swash' ? 'سواش، ' : '') + FORM[c.f];

// ---------- what has been drawn: id -> {strokes, redo, mask} ----------
const work = new Map(), traced = new Map();
const get = id => { if (!work.has(id)) work.set(id, { strokes: [], redo: [], mask: null }); return work.get(id); };
const has = id => { const w = work.get(id); return !!w && (w.strokes.some(s => s.m !== 'erase') || !!w.mask); };

function maskOf(m) {                                        // cropped alpha -> small canvas
  const c = el('canvas', { width: m.w, height: m.h }), x = c.getContext('2d'), d = x.createImageData(m.w, m.h);
  for (let i = 0; i < m.a.length; i++) d.data[i * 4 + 3] = m.a[i];
  x.putImageData(d, 0, 0); return { ...m, c };
}
function crop(a, W, H) {
  let x0 = W, x1 = -1, y0 = H, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (a[y * W + x] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1, o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) o.set(a.subarray((y + y0) * W + x0, (y + y0) * W + x0 + w), y * w);
  return maskOf({ x: x0, y: y0, w, h, a: o });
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
      if (!w || (!w.strokes.length && !m)) s.delete(id); else s.put({ strokes: w.strokes, mask: m && { x: m.x, y: m.y, w: m.w, h: m.h, a: m.a } }, id);
    }),
    clear: () => tx(s => s.clear()),
    load: async () => {
      const d = await open; if (!d) return;
      await new Promise(r => {
        const q = d.transaction('cells').objectStore('cells').openCursor(); q.onerror = r;
        q.onsuccess = () => { const c = q.result; if (!c) return r(); if (byId.has(c.key) && !work.has(c.key)) work.set(c.key, { strokes: c.value.strokes || [], redo: [], mask: c.value.mask ? maskOf(c.value.mask) : null }); c.continue(); };
      });
    },
  };
})();

// ---------- painting ----------
function stroke(g, s) {
  const p = s.p, n = p.length / 3, X = i => p[i * 3], Y = i => p[i * 3 + 1], F = i => p[i * 3 + 2] * s.w;
  const mid = (i, j) => [(X(i) + X(j)) / 2, (Y(i) + Y(j)) / 2];
  g.globalCompositeOperation = s.m === 'erase' ? 'destination-out' : 'source-over';
  g.fillStyle = g.strokeStyle = '#12141a'; g.lineCap = g.lineJoin = 'round';
  if (s.m === 'reed') {                                     // flat nib, held at the angle that makes a fatha thin
    const nx = .5, ny = -.866, q = [];
    for (let i = 0; i < n; i++) {
      const a = i ? mid(i - 1, i) : [X(0), Y(0)], b = i < n - 1 ? mid(i, i + 1) : [X(i), Y(i)];
      for (let k = 0; k <= 6; k++) { const t = k / 6, m = 1 - t; q.push([m * m * a[0] + 2 * m * t * X(i) + t * t * b[0], m * m * a[1] + 2 * m * t * Y(i) + t * t * b[1], F(i) / 2]); }
    }
    g.lineWidth = Math.max(1, s.w * .16);
    for (let i = 0; i < q.length; i++) {
      const a = q[Math.max(0, i - 1)], b = q[i]; g.beginPath();
      g.moveTo(a[0] + nx * a[2], a[1] + ny * a[2]); g.lineTo(b[0] + nx * b[2], b[1] + ny * b[2]); g.lineTo(b[0] - nx * b[2], b[1] - ny * b[2]); g.lineTo(a[0] - nx * a[2], a[1] - ny * a[2]);
      g.closePath(); g.fill(); g.stroke();
    }
  } else if (n === 1) { g.beginPath(); g.arc(X(0), Y(0), F(0) / 2, 0, 7); g.fill(); }
  else for (let i = 0; i < n; i++) {
    g.beginPath(); g.lineWidth = F(i);
    if (i) g.moveTo(...mid(i - 1, i)); else g.moveTo(X(0), Y(0));
    if (i < n - 1) g.quadraticCurveTo(X(i), Y(i), ...mid(i, i + 1)); else g.lineTo(X(i), Y(i));
    g.stroke();
  }
  g.globalCompositeOperation = 'source-over';
}
function paintInk(g, k, w) {                                // k: pixels per point
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, g.canvas.width, g.canvas.height); if (!w) return;
  g.setTransform(k, 0, 0, k, 0, 0);
  if (w.mask) g.drawImage(w.mask.c, w.mask.x / Q, w.mask.y / Q, w.mask.w / Q, w.mask.h / Q);
  for (const s of w.strokes) stroke(g, s);
}
const paths = new Map(), P = d => { if (!paths.has(d)) paths.set(d, new Path2D(d)); return paths.get(d); };
function paintGuide(g, k, c, small) {
  const jy = c.base - T.join * T.S, e = 90 * T.S;
  const ln = (y, col, w, dash) => { g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.beginPath(); g.moveTo(0, y); g.lineTo(c.w, y); g.stroke(); g.setLineDash([]); };
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, g.canvas.width, g.canvas.height); g.setTransform(k, 0, 0, k, 0, 0);
  if (!small) { ln(c.base - 300 * T.S, '#d6dce3', .5, [2.5, 2.5]); ln(c.base, '#e1e4e9', .6); }
  g.fillStyle = '#e6e8ec'; if (c.circle) g.fill(P(c.circle));
  if (c.jr != null) g.fillRect(c.r0 - 2, c.base - e, c.jr - c.r0 + 2, e);
  if (c.jl != null) g.fillRect(c.jl, c.base - e, c.l0 + 2 - c.jl, e);
  g.fillStyle = '#cfd2d8'; g.fill(P(c.path)); if (small) return;
  ln(jy, '#4a9fe8', .7);
  const dot = (x, y, r, col) => { g.fillStyle = col; g.strokeStyle = '#fff'; g.lineWidth = .5; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke(); };
  for (const [x, y] of c.red) dot(x, y, 1.4, '#e5242a');
  for (const j of [c.jr, c.jl]) if (j != null) dot(j, jy, 2.4, '#ffd400');
  g.font = '700 5.6px Alexandria, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  c.num.forEach(([x, y], i) => { dot(x, y, 3.7, ['#12b76a', '#f79009'][i]); g.fillStyle = '#fff'; g.fillText(i + 1, x, y + .3); });
}

// ---------- drawing board ----------
let cur = T.cells.find(c => c.t === 'ب'), group = 'letter', scale = 1, tool = 'pen', live = null;
const gG = $('guide').getContext('2d'), gI = $('ink').getContext('2d');
function fit() {
  const b = $('paper'); b.style.aspectRatio = `${cur.w}/${T.h}`;
  const r = b.getBoundingClientRect(), css = Math.min(r.width / cur.w, r.height / T.h); scale = css * Math.min(3, devicePixelRatio || 1);
  for (const c of [$('guide'), $('ink')]) { c.width = Math.round(cur.w * scale); c.height = Math.round(T.h * scale); c.style.width = cur.w * css + 'px'; c.style.height = T.h * css + 'px'; }
  paintGuide(gG, scale, cur); paintInk(gI, scale, work.get(cur.id)); buttons();
}
function buttons() { const w = work.get(cur.id); $('undo').disabled = !w?.strokes.length; $('redo').disabled = !w?.redo.length; $('clear').disabled = !w || (!w.strokes.length && !w.mask); }
function show(c, focus) {
  cur = c; $('cname').textContent = title(c); $('cform').textContent = sub(c);
  if (group !== c.k) { group = c.k; tabs(); tiles(); } else document.querySelectorAll('.tile').forEach(t => t.setAttribute('aria-current', t.dataset.id === c.id));
  fit(); if (focus) (innerWidth > 960 ? $('draw') : document.querySelector('.studio')).scrollIntoView({ block: 'start' });
}
const step = d => { const c = T.cells[T.cells.indexOf(cur) + d]; if (c) show(c); };
function changed() {
  const id = cur.id, t = document.querySelector(`.tile[data-id="${CSS.escape(id)}"]`);
  traced.delete(id); store.put(id); paintInk(gI, scale, work.get(id)); if (t) thumb(t); buttons(); count();
}
const pos = e => {
  const r = $('ink').getBoundingClientRect(), f = e.pointerType === 'pen' && e.pressure ? .55 + .7 * e.pressure : 1;
  return [+((e.clientX - r.left) / r.width * cur.w).toFixed(2), +((e.clientY - r.top) / r.height * T.h).toFixed(2), +f.toFixed(2)];
};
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
on($('ink'), 'pointerdown', e => {
  if (e.button || live) return;
  e.preventDefault(); $('ink').focus({ preventScroll: true }); try { $('ink').setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
  const size = +$('size').value; live = { id: e.pointerId, s: { m: tool, w: tool === 'erase' ? size * 2 : size, p: pos(e) } };
  get(cur.id).strokes.push(live.s); paintInk(gI, scale, work.get(cur.id));
});
on($('ink'), 'pointermove', e => {
  if (!live || e.pointerId !== live.id) return;
  const all = e.getCoalescedEvents?.() || [], straight = ruler || e.shiftKey;
  for (const q of all.length && !straight ? all : [e]) extend(pos(q), straight);
  paintInk(gI, scale, work.get(cur.id));
});
for (const t of ['pointerup', 'pointercancel']) on($('ink'), t, e => { if (!live || e.pointerId !== live.id) return; live = null; get(cur.id).redo = []; changed(); });
const undo = () => { const w = work.get(cur.id); if (w?.strokes.length) { w.redo.push(w.strokes.pop()); changed(); } };
const redo = () => { const w = work.get(cur.id); if (w?.redo.length) { w.strokes.push(w.redo.pop()); changed(); } };
on($('undo'), 'click', undo); on($('redo'), 'click', redo); on($('prev'), 'click', () => step(-1)); on($('next'), 'click', () => step(1));
on($('clear'), 'click', () => { work.delete(cur.id); changed(); });
on($('tool'), 'click', e => { if (!e.target.dataset.t) return; tool = e.target.dataset.t; for (const b of $('tool').children) b.setAttribute('aria-pressed', b === e.target); });
for (const t of ['keydown', 'keyup']) on(document, t, e => {                         // Shift pressed or released while the pointer rests
  if (e.key === 'Shift' && live?.last && !e.repeat && !ruler) { extend(live.last, t === 'keydown'); paintInk(gI, scale, work.get(cur.id)); }
});
on($('ruler'), 'click', () => { ruler = !ruler; $('ruler').setAttribute('aria-pressed', ruler); });
on(document, 'keydown', e => {
  if (/INPUT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'range') return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
  else if (mod && e.code === 'KeyY') { e.preventDefault(); redo(); }
  else if (e.target === $('ink') && e.key === 'ArrowLeft') step(1);
  else if (e.target === $('ink') && e.key === 'ArrowRight') step(-1);
});

// ---------- cells overview ----------
function tabs() {
  $('tabs').replaceChildren(...GROUPS.map(([k, n]) => {
    const all = T.cells.filter(c => c.k === k), b = el('button', { role: 'tab' }, n, el('small', { textContent: `${all.filter(c => has(c.id)).length}/${all.length}` }));
    b.setAttribute('aria-selected', k === group); on(b, 'click', () => show(all.find(q => !has(q.id)) || all[0])); return b;
  }));
}
function thumb(t) {
  const c = byId.get(t.dataset.id), v = t.firstChild, k = v.width / c.w, g = v.getContext('2d'), h = has(c.id);
  t.classList.toggle('has', h); if (h) paintInk(g, k, work.get(c.id)); else paintGuide(g, k, c, true);
}
function tiles() {
  $('tiles').className = group === 'swash' ? 'wide' : '';
  $('tiles').replaceChildren(...T.cells.filter(c => c.k === group).map(c => {
    const w = c.w > 200 ? 440 : 240, t = el('button', { className: 'tile' }, el('canvas', { width: w, height: Math.round(w * T.h / c.w) }), [title(c), sub(c)].filter(Boolean).join('، '));
    t.dataset.id = c.id; t.setAttribute('aria-current', c === cur); on(t, 'click', () => show(c, true)); thumb(t); return t;
  }));
}
function count() {
  const n = T.cells.filter(c => has(c.id)).length;
  $('done').textContent = n; $('total').textContent = `من ${T.cells.length} شكلًا، ولا يلزم إكمالها`;
  $('fill').style.width = n / T.cells.length * 100 + '%'; if (!making) $('make').disabled = !n; tabs();
}
let armed = 0, making = false;
on($('wipe'), 'click', () => {
  const reset = () => { clearTimeout(armed); armed = 0; $('wipe').textContent = 'حذف كل رسوماتي'; };
  if (!armed) { $('wipe').textContent = 'اضغط مرة أخرى لتأكيد الحذف'; armed = setTimeout(reset, 4000); return; }
  reset(); work.clear(); traced.clear(); store.clear(); $('result').hidden = true; tiles(); fit(); count();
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
const gR = el('canvas').getContext('2d', { willReadFrequently: true });
function glyph(c) {
  if (!traced.has(c.id)) {
    const W = gR.canvas.width = Math.round(c.w * Q), H = gR.canvas.height = Math.round(T.h * Q); paintInk(gR, Q, work.get(c.id));
    const d = gR.getImageData(0, 0, W, H).data, a = new Uint8ClampedArray(W * H); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
    traced.set(c.id, traceCell(T, c, a));
  }
  return traced.get(c.id);
}
const familyName = () => $('family').value.trim() || 'خط يدي';
async function make(quiet) {
  const todo = T.cells.filter(c => has(c.id)), b = $('make'), label = 'أرسل رسوماتي وأنشئ الخط'; if (!todo.length || making) return;
  making = b.disabled = true; const drawn = new Map();
  try {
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
    $('rtitle').textContent = 'خطك جاهز، جرّبه'; $('result').hidden = false; grow(); if (!quiet) $('result').scrollIntoView({ block: 'start' });
  } catch (e) { console.error(e); font = null; say('حدث خطأ أثناء تركيب الخط. جرّب مرة أخرى.'); $('draw').scrollIntoView({ block: 'start' }); }
  finally { making = false; b.textContent = label; b.disabled = false; }
}
function grow() {
  const t = $('try'); if (!font || $('result').hidden) return;
  t.style.fontSize = $('fs').value + 'px'; t.style.lineHeight = $('lh').value;
  t.style.fontFeatureSettings = `"liga" ${+$('liga').checked}, "swsh" ${+$('swsh').checked}`;
  t.style.height = 'auto'; t.style.height = t.scrollHeight + 4 + 'px';
  const miss = [...new Set(t.value)].filter(c => /\S/.test(c) && (!font.codes.has(c.codePointAt(0)) || font.missing.has(c)));
  const known = miss.map(ch => T.cells.find(c => c.t === ch)).filter(Boolean); $('miss').hidden = !miss.length;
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

// ---------- start ----------
show(cur); tiles(); count();
let width = 0;
new ResizeObserver(() => { if (width === innerWidth || live) return; width = innerWidth; fit(); grow(); }).observe(document.body);
store.load().then(() => { tiles(); fit(); count(); });
document.fonts?.ready.then(() => fit());
