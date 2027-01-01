// All drawings in one file, to keep or to carry to another device: JSON, packed with gzip where the browser can.
// A picture shared by several cells is written once. Everything read back is checked, since a broken drawing would be stored and break each visit.
import { infoOf } from './info.js';
import { BRUSHES } from './brush.js';
const num = Number.isFinite, nums = (a, n) => Array.isArray(a) && a.length > 0 && a.length % n === 0 && a.every(num);
const b64 = a => { let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(s); };
const through = (blob, t) => new Response(blob.stream().pipeThrough(t));
export class BackupError extends Error { constructor(why) { super(why); this.why = why; } }

export const upmOf = v => within(v, 500, 4096, 1000), fine = v => Math.round(v * 1000) / 1000;      // units to the em. Widths are kept as if there were 1000, with room for what another count makes of them
const within = (v, a, b, or) => num(v) ? Math.round(Math.max(a, Math.min(b, v))) : or;
export const FREE = 3000;                                  // how far a side may be moved: three ems, more than any letter needs
export function roomOf(d) {                                // spacing as kept or read back: {track, space, side, kern}, all in font units
  const o = { upm: upmOf(d?.upm), track: within(d?.track, -120, 300, 0), space: within(d?.space, 60, 900, 260), side: {}, kern: {}, anc: {}, lift: {}, by: {} };
  for (const [k, v] of Object.entries(d?.side || {})) if (Array.isArray(v)) { const s = v.slice(0, 2).map(n => num(n) ? fine(Math.max(-FREE, Math.min(FREE, n))) : 0); if (s[0] || s[1]) o.side[k] = s; }
  for (const [k, v] of Object.entries(d?.kern || {})) { const n = within(v, -FREE, FREE, 0); if (n && k.split('\n').length === 2) o.kern[k] = n; }
  for (const of of ['anc', 'lift', 'by']) for (const [k, v] of Object.entries(d?.[of] || {})) if (Array.isArray(v)) { const s = [0, 1].map(i => Array.isArray(v[i]) && v[i].length === 2 && v[i].every(num) ? v[i].map(n => Math.max(-2000, Math.min(2000, n))) : null); if (s[0] || s[1]) o[of][k] = s; }      // where marks sit, in points on the sheet, how far the dots were carried along with them, and how far the marks were moved in all
  return o;
}

export async function pack({ cells, own, join, name, room, font, info }) {    // font: the font one opened, {b: bytes, map, sig, name}    // cells: [id, {strokes, mask, simp}]
  const masks = [], at = new Map(), put = m => { if (!m) return null; if (!at.has(m)) { at.set(m, masks.length); masks.push({ x: m.x, y: m.y, w: m.w, h: m.h, a: b64(m.a) }); } return at.get(m); };
  const items = l => l.filter(s => s.m !== 'snap').map(s => s.m === 'copy' ? { ...s, items: items(s.items), mask: put(s.mask) } : s);
  const out = cells.map(([id, w]) => [id, { strokes: items(w.strokes), mask: put(w.mask), simp: w.simp || 0, ...(w.nd && { nd: 1 }), ...(w.jn && { jn: w.jn }), ...(w.ly && { ly: { i: w.ly.i, list: w.ly.list.map((l, j) => ({ n: l.n, h: l.h, w: j === w.ly.i ? null : { strokes: items(l.w.strokes), mask: put(l.w.mask), simp: l.w.simp || 0 } })) } }) }]);
  const text = JSON.stringify({ yadawi: 1, date: new Date().toISOString(), name, join: { on: join.on, w: join.w, len: join.len, cap: join.cap, cut: join.cut, raw: !!join.raw, mine: join.mine || {}, over: join.over || {} }, room, own, info, cells: out, masks, ...(font && { font: { b: b64(font.b), map: font.map, sig: font.sig, name: font.name, fam: font.fam, info: font.info } }) });
  const blob = new Blob([text]); if (typeof CompressionStream === 'undefined') return blob;
  return through(blob, new CompressionStream('gzip')).blob();
}

export async function isBackup(file) {
  const h = new Uint8Array(await file.slice(0, 10).arrayBuffer()); return (h[0] === 0x1f && h[1] === 0x8b) || new TextDecoder().decode(h) === '{"yadawi":';
}

function nodesOk(l) { return Array.isArray(l) && l.length > 0 && l.every(q => Array.isArray(q) && q.length >= 3 && q.slice(0, 3).every(num) && q.slice(3).every(v => v == null || num(v) || typeof v === 'boolean')); }
function line(s, closed) {
  if (!s || !nums(s.p, 3)) throw 0; const o = { ...s }; if (closed) o.closed = 1; else delete o.closed;
  if (!nodesOk(o.nodes) || !num(o.nl)) { delete o.nodes; delete o.nl; } if (!nums(o.turn, 2)) delete o.turn; if (!nums(o.lean, 3)) delete o.lean; if (!num(o.a)) delete o.a; if (!num(o.tl)) delete o.tl; if (!num(o.rn) || o.rn <= 0 || o.rn > 1) delete o.rn; if (!BRUSHES.includes(o.br)) delete o.br; if (o.fl !== 1) delete o.fl; if (!num(o.sd)) delete o.sd;
  if (!Array.isArray(o.wp) || o.wp.length !== 5 || !o.wp.every(v => num(v) && v > 0 && v <= 1)) delete o.wp; if (o.no !== 1 || o.m !== 'pen') delete o.no; if (o.vw !== 1) { delete o.vw; delete o.wp; } if (!['round', 'butt'].includes(o.le)) delete o.le; return o;
}
function items(list, mask, deep = 0) {
  if (!Array.isArray(list) || deep > 60) throw 0;
  return list.map(s => {
    if (s?.m === 'pen' || s?.m === 'reed' || s?.m === 'erase') { if (!num(s.w) || s.w <= 0) throw 0; return line(s); }
    if (s?.m === 'shape' && Array.isArray(s.loops)) return { ...s, loops: s.loops.map(l => line(l, true)) };
    if (!num(s?.x) || !num(s?.y)) throw 0; if (s.m === 'move') return { m: 'move', x: s.x, y: s.y };
    if (s.m === 'copy') return { ...s, ...(s.comp && { kx: num(s.kx) && s.kx ? s.kx : 1, ky: num(s.ky) && s.ky ? s.ky : 1 }), items: items(s.items, mask, deep + 1), mask: mask(s.mask) }; throw 0;
  });
}
const grips = jn => { const l = ['r', 'l'].filter(k => [jn?.[k]?.x, jn?.[k]?.ax, jn?.[k]?.ay].every(num)); return l.length ? Object.fromEntries(l.map(k => [k, { x: jn[k].x, ax: jn[k].ax, ay: jn[k].ay, ...Object.fromEntries(['eh', 'hx', 'hy'].filter(h => num(jn[k][h])).map(h => [h, jn[k][h]])) }])) : null; };
const overOf = o => { const out = {}; if (o && typeof o === 'object' && !Array.isArray(o)) for (const [k, v] of Object.entries(o)) if (k.length < 80 && Array.isArray(v) && v.length === 2 && v.every(n => typeof n === 'number' && isFinite(n))) { const s = v.map(n => fine(Math.max(-FREE, Math.min(FREE, n)))); if (s[0] || s[1]) out[k] = s; } return out; };
function fontOf(f) {                                        // checked here; whether it is a font at all, the app finds out by reading it
  if (typeof f?.b !== 'string' || !f.map || typeof f.map !== 'object') return null; let b; try { b = Uint8Array.from(atob(f.b), c => c.charCodeAt(0)); } catch { return null; }
  const map = {}, sig = {}; for (const [k, v] of Object.entries(f.map)) if (Array.isArray(v) && (v.length === 3 || v.length === 5) && Number.isInteger(v[0]) && v.slice(0, 4).every(num) && (v.length === 3 || typeof v[4] === 'string')) map[k] = v.length === 5 ? [...v.slice(0, 4), v[4].slice(0, 80)] : v;      // a glyph of a feature also keeps its cell's width and name
  for (const [k, v] of Object.entries(f.sig || {})) if (typeof v === 'string' && k in map) sig[k] = v;
  const fam = {}; for (const [k, v] of Object.entries(f.fam || {})) if (Array.isArray(v) && v.every(q => Array.isArray(q) && Number.isInteger(q[0]) && (q[1] === 0 || q[1] === 1))) fam[k] = v.map(q => [q[0], q[1]]);      // which glyphs each dots cell draws
  return { b, map, sig, name: typeof f.name === 'string' ? f.name.slice(0, 80) : '', fam, info: infoOf(f.info) };
}
export async function unpack(file) {
  let d; const h = new Uint8Array(await file.slice(0, 2).arrayBuffer()), zip = h[0] === 0x1f && h[1] === 0x8b;
  if (zip && typeof DecompressionStream === 'undefined') throw new BackupError('old');
  try { d = JSON.parse(await (zip ? through(file, new DecompressionStream('gzip')) : file).text()); } catch { throw new BackupError('bad'); }
  if (!num(d?.yadawi) || !Array.isArray(d.cells) || !Array.isArray(d.masks)) throw new BackupError('bad'); if (d.yadawi > 1) throw new BackupError('new');
  const masks = d.masks.map(m => {
    try { const a = Uint8Array.from(atob(m.a), c => c.charCodeAt(0)); return [m.x, m.y, m.w, m.h].every(Number.isInteger) && m.w > 0 && m.h > 0 && a.length === m.w * m.h ? { x: m.x, y: m.y, w: m.w, h: m.h, a } : null; } catch { return null; }
  }), mask = i => { if (i == null) return null; if (!masks[i]) throw 0; return masks[i]; };
  const ly = o => {                                         // the other layers of a letter; if they are damaged the letter keeps the one it was drawn on
    try {
      const n = Array.isArray(o?.list) ? o.list.length : 0; if (n < 1 || n > 24) return null; const i = Math.max(0, Math.min(n - 1, o.i | 0));
      return { i, list: o.list.map((l, j) => ({ n: String(l.n ?? '').slice(0, 40), h: j !== i && !!l.h, w: j === i ? null : { strokes: items(l.w.strokes, mask), mask: mask(l.w.mask), simp: num(l.w.simp) ? Math.max(0, Math.min(10.5, l.w.simp)) : 0, redo: [] } })) };
    } catch { return null; }
  };
  const cells = []; let lost = 0;
  for (const e of d.cells) try { const [id, w] = e; if (typeof id !== 'string') throw 0; cells.push([id, { strokes: items(w.strokes, mask), mask: mask(w.mask), simp: num(w.simp) ? Math.max(0, Math.min(10.5, w.simp)) : 0, nd: w.nd ? 1 : 0, jn: grips(w.jn), redo: [], ly: ly(w.ly) }]); } catch { lost++; }
  const own = (Array.isArray(d.own) ? d.own : []).filter(o => typeof o?.t === 'string' && o.t && [...o.t].length <= 24 && (!o.blank || num(o.adv)))
    .map(o => ({ id: 'own:' + o.t, t: o.t, n: String(o.n || o.t).slice(0, 60), ...(o.blank && { blank: true, adv: Math.max(0, Math.min(2000, o.adv)) }), ...(o.part && { part: true }), ...(typeof o.uid === 'string' && o.uid && { uid: o.uid.slice(0, 20) }) }));
  return { cells, own, lost, info: d.info ? infoOf(d.info) : null, font: fontOf(d.font), room: d.room ? roomOf(d.room) : null, name: typeof d.name === 'string' ? d.name.slice(0, 40) : '', join: d.join && typeof d.join.on === 'boolean' ? { on: d.join.on, w: num(d.join.w) ? Math.max(2, Math.min(16, d.join.w)) : null, len: num(d.join.len) ? Math.max(2, Math.min(24, d.join.len)) : 6, cap: ['flat', 'bevel', 'round'].includes(d.join.cap) ? d.join.cap : 'flat', cut: num(d.join.cut) ? Math.max(.1, Math.min(.5, d.join.cut)) : .25, raw: d.join.raw === true, mine: d.join.mine && typeof d.join.mine === 'object' && !Array.isArray(d.join.mine) ? Object.fromEntries(Object.entries(d.join.mine).filter(([k, v]) => typeof v === 'boolean' && k.length < 80)) : {}, over: overOf(d.join.over) } : null };
}
