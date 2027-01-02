// Minimal TrueType writer with Arabic shaping (GSUB init/medi/fina/rlig/liga/dlig/swsh, GPOS mark/mkmk).
import { revision } from './info.js';
class Buf {
  constructor() { this.b = []; }
  get n() { return this.b.length; }
  u8(...v) { for (const x of v) this.b.push(x & 255); return this; }
  u16(...v) { for (const x of v) this.b.push(x >> 8 & 255, x & 255); return this; }
  u32(...v) { for (const x of v) this.b.push(x >>> 24 & 255, x >>> 16 & 255, x >>> 8 & 255, x & 255); return this; }
  tag(s) { for (const c of s) this.b.push(c.charCodeAt(0)); return this; }
  add(o) { for (const x of o.b) this.b.push(x); return this; }
  pad() { while (this.b.length & 3) this.b.push(0); return this; }
}
// 16-bit offset table: header words, then children placed after it. Items are numbers or Buf (written as offsets).
function tbl(...items) {
  const o = new Buf(), kids = []; let at = items.length * 2;
  for (const i of items) if (i instanceof Buf) { if (at > 65535) throw Error('offset overflow'); o.u16(at); kids.push(i); at += i.n; } else o.u16(i);
  kids.forEach(k => o.add(k)); return o;
}
const num = (a, b) => a - b;
const coverage = g => new Buf().u16(1, g.length, ...g);
const single = map => { const k = [...map.keys()].sort(num); return tbl(2, coverage(k), k.length, ...k.map(i => map.get(i))); };
function ligature(list) {                                  // [{from:[gid..], to}]
  const by = new Map(); for (const l of list) { if (!by.has(l.from[0])) by.set(l.from[0], []); by.get(l.from[0]).push(l); }
  const k = [...by.keys()].sort(num);
  return tbl(1, coverage(k), k.length, ...k.map(g => {
    const s = by.get(g).sort((a, b) => b.from.length - a.from.length);
    return tbl(s.length, ...s.map(l => new Buf().u16(l.to, l.from.length, ...l.from.slice(1))));
  }));
}
const multiple = map => { const k = [...map.keys()].sort(num); return tbl(1, coverage(k), k.length, ...k.map(g => new Buf().u16(map.get(g).length, ...map.get(g)))); };      // one glyph -> several
const lookup = (type, flag, ...subs) => tbl(type, flag, subs.length, ...subs);
function layout(lookups, feats) {                          // feats: [[tag, [lookup indices]]]
  feats = feats.slice().sort((a, b) => a[0] < b[0] ? -1 : 1);
  const lang = () => new Buf().u16(0, 0xFFFF, feats.length, ...feats.map((_, i) => i));
  const recs = (list, mk) => {
    const o = new Buf().u16(list.length), kids = list.map(mk); let at = 2 + list.length * 6;
    list.forEach((x, i) => { o.tag(x[0]).u16(at); at += kids[i].n; }); kids.forEach(q => o.add(q)); return o;
  };
  const scripts = recs([['DFLT'], ['arab'], ['latn']], () => tbl(lang(), 0));
  const fl = recs(feats, f => new Buf().u16(0, f[1].length, ...f[1]));
  return tbl(1, 0, scripts, fl, tbl(lookups.length, ...lookups));
}
// Pairs: first gid -> [[second gid, shift, advance]]. In a right-to-left run the first glyph moves along with its wider advance, so that the room opens between the two.
function pairPos(by) {
  const k = [...by.keys()].sort(num);
  return tbl(1, coverage(k), 5, 0, k.length, ...k.map(g => { const l = by.get(g).sort((a, b) => a[0] - b[0]); return new Buf().u16(l.length, ...l.flat()); }));
}
const anchor = (x, y) => new Buf().u16(1, x, y);
function markPos(marks, bases, classes) {                  // marks: gid -> {c,x,y}; bases: gid -> [[x,y]..] per class
  const m = [...marks.keys()].sort(num), b = [...bases.keys()].sort(num);
  const arr = new Buf().u16(m.length), an = m.map(g => anchor(marks.get(g).x, marks.get(g).y)); let at = 2 + m.length * 4;
  m.forEach((g, i) => { arr.u16(marks.get(g).c, at); at += an[i].n; }); an.forEach(x => arr.add(x));
  return tbl(1, coverage(m), coverage(b), classes, arr, tbl(b.length, ...b.flatMap(g => bases.get(g).map(([x, y]) => anchor(x, y)))));
}

function glyf(g) {
  const o = new Buf(); if (!g.contours?.length) return o;
  if (g.parts) { o.u16(-1, ...g.box); g.parts.forEach(([i, x, y], k) => o.u16(k < g.parts.length - 1 ? 0x23 : 3, i, x, y)); return o.pad(); }      // put together from other glyphs
  const P = g.contours.flat(); let e = -1;
  o.u16(g.contours.length, ...g.box); for (const c of g.contours) o.u16(e += c.length);
  o.u16(0); for (const p of P) o.u8(p.on ? 1 : 0);
  let v = 0; for (const p of P) { o.u16(p.x - v); v = p.x; } v = 0; for (const p of P) { o.u16(p.y - v); v = p.y; }
  return o.pad();
}

function cmap(map) {
  const c = [...map.keys()].sort(num), seg = [];
  for (const u of c) { const s = seg.at(-1); if (s && s[1] === u - 1 && map.get(u) - u === s[2]) s[1] = u; else seg.push([u, u, map.get(u) - u]); }
  seg.push([0xFFFF, 0xFFFF, 1]);
  const n = seg.length, p = 2 ** Math.floor(Math.log2(n)) * 2, t = new Buf();
  t.u16(4, 16 + n * 8, 0, n * 2, p, Math.log2(p / 2), n * 2 - p, ...seg.map(s => s[1]), 0, ...seg.map(s => s[0]), ...seg.map(s => s[2]), ...seg.map(() => 0));
  return new Buf().u16(0, 2).u16(0, 3).u32(20).u16(3, 1).u32(20).add(t);
}

function nameTable(family, date, info) {
  const ps = family.replace(/[^A-Za-z0-9]/g, '') || 'MyArabicHandwriting';
  const rec = Object.entries({ ...info, 1: family, 2: 'Regular', 3: `${ps}-${date}`, 4: family, 6: ps + '-Regular' });      // whole numbers as keys come out in order, as the table wants them
  const o = new Buf().u16(0, rec.length, 6 + rec.length * 12), s = new Buf();
  for (const [id, v] of rec) { const at = s.n; for (const ch of v) for (let i = 0; i < ch.length; i++) s.u16(ch.charCodeAt(i)); o.u16(3, 1, 0x409, id, s.n - at, at); }
  return o.add(s);
}

/** glyphs: [{name, adv, contours, box, cls}] with glyphs[0] = .notdef; uni: Map(code -> gid) */
export function writeTTF({ glyphs, uni, gsub, feats, pos, family, upm = 1000, info = { 5: 'Version 1.000' } }) {      // a glyph with parts: [[gid, x, y]..] is made of those, and its contours are only what they come to
  // Everything comes in with 1000 units to the em and is written with upm of them
  const n = glyphs.length, T = {}, z = v => Math.round(v * upm / 1000), each = (map, f) => new Map([...map].map(([g, v]) => [g, f(v)])), spots = l => l.map(q => q.map(z)), hooks = map => each(map, m => ({ ...m, x: z(m.x), y: z(m.y) }));
  const G = glyphs.map(g => ({ ...g, adv: z(g.adv || 0), box: (g.box || [0, 0, 0, 0]).map(z), contours: (g.contours || []).map(c => c.map(p => ({ ...p, x: z(p.x), y: z(p.y) }))), ...(g.parts && { parts: g.parts.map(([i, x, y]) => [i, z(x), z(y)]) }) }));
  for (const g of G) if (g.parts) g.box = [0, 1, 2, 3].map(k => Math[k < 2 ? 'min' : 'max'](...g.parts.map(([i, x, y]) => G[i].box[k] + (k % 2 ? y : x))));      // rounded part by part
  if (pos) pos = { ...pos, ...(pos.kern && { kern: each(pos.kern, l => l.map(([g, a, b]) => [g, z(a), z(b)])) }), ...(pos.marks && { marks: hooks(pos.marks), mk: each(pos.mk, spots), bases: each(pos.bases, spots) }), ...(pos.dots && { dots: pos.dots.map(q => ({ marks: hooks(q.marks), bases: each(q.bases, spots) })) }) };
  const ink = G.filter(g => g.contours.length);
  const lo = k => Math.min(0, ...ink.map(g => g.box[k])), hi = k => Math.max(0, ...ink.map(g => g.box[k]));
  const asc = Math.max(z(1000), hi(3) + z(20)), desc = Math.min(z(-500), lo(1) - z(20));
  const gl = new Buf(), loca = new Buf().u32(0); for (const g of G) { gl.add(glyf(g)); loca.u32(gl.n); }
  T.glyf = gl.n ? gl : gl.u32(0); T.loca = loca;
  const now = Math.floor(Date.now() / 1000) + 2082844800, hi32 = Math.floor(now / 2 ** 32);
  T.head = new Buf().u32(0x10000, revision(info), 0, 0x5F0F3CF5).u16(3, upm).u32(hi32, now, hi32, now).u16(lo(0), lo(1), hi(2), hi(3), 0, 8, 2, 1, 0);
  T.hhea = new Buf().u32(0x10000).u16(asc, desc, 0, Math.max(...G.map(g => g.adv)), lo(0), Math.min(0, ...ink.map(g => g.adv - g.box[2])), hi(2), 1, 0, 0, 0, 0, 0, 0, 0, n);
  T.hmtx = new Buf(); for (const g of G) T.hmtx.u16(g.adv, g.contours.length ? g.box[0] : 0);
  const most = (l, f) => l.reduce((m, g) => Math.max(m, f(g)), 0), plain = G.filter(g => !g.parts), made = G.filter(g => g.parts), pts = g => g.contours.reduce((s, c) => s + c.length, 0), cs = g => g.contours.length;
  T.maxp = new Buf().u32(0x10000).u16(n, most(plain, pts), most(plain, cs), most(made, pts), most(made, cs), 1, 0, 0, 0, 0, 0, 0, most(made, g => g.parts.length), made.length ? 2 : 0);
  const codes = [...uni.keys()].sort(num);
  T['OS/2'] = new Buf().u16(4, Math.round(G.reduce((s, g) => s + g.adv, 0) / n), 400, 5, 0, ...[650, 600, 0, 75, 650, 600, 0, 350, 50, 300].map(z), 0).u8(0, 0, 0, 0, 0, 0, 0, 0, 0, 0)
    .u32(1 << 6 | 1, 0, 0, 0).tag('NONE').u16(0x40, codes[0], codes.at(-1), asc, desc, 0, asc, -desc).u32(1 << 6 | 1, 0).u16(z(450), z(700), 0, 32, 4);
  T.cmap = cmap(uni); T.name = nameTable(family, now, info);
  const names = new Buf(); for (const g of G) { const s = g.name.slice(0, 60); names.u8(s.length).tag(s); }
  T.post = new Buf().u32(0x20000, 0).u16(z(-100), z(50)).u32(0, 0, 0, 0, 0).u16(n, ...G.map((_, i) => 258 + i)).add(names);
  const cls = G.map((g, i) => [i, g.cls || 1]).slice(1);
  T.GDEF = tbl(1, 0, new Buf().u16(2, cls.length, ...cls.flatMap(([i, c]) => [i, i, c])), 0, 0, 0);
  if (gsub.length) T.GSUB = layout(gsub, feats);
  if (pos) {
    const l = [], f = [], put = (tag, ...a) => f.push([tag, [l.push(lookup(...a)) - 1]]);
    if (pos.kern) put('kern', 2, 8, pairPos(pos.kern));                                   // looks past vowel marks
    const mark = []; if (pos.marks) mark.push(l.push(lookup(4, 0, markPos(pos.marks, pos.bases, 2))) - 1); if (pos.dots) mark.push(l.push(lookup(4, 0, ...pos.dots.map(q => markPos(q.marks, q.bases, 1)))) - 1); if (mark.length) f.push(['mark', mark]);
    if (pos.marks) { put('mkmk', 6, 0, markPos(pos.marks, pos.mk, 2)); }
    T.GPOS = layout(l, f);
  }
  const tags = Object.keys(T).sort(), k = tags.length, p = 2 ** Math.floor(Math.log2(k)) * 16;
  const sum = b => { let s = 0; for (let i = 0; i < b.length; i += 4) s = (s + ((b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3]) >>> 0)) >>> 0; return s; };
  const size = tags.map(t => T[t].n); tags.forEach(t => T[t].pad());
  const o = new Buf().u32(0x10000).u16(k, p, Math.log2(p / 16), k * 16 - p); let at = 12 + k * 16, head = 0;
  tags.forEach((t, i) => { if (t === 'head') head = at; o.tag(t).u32(sum(T[t].b), at, size[i]); at += T[t].n; });
  tags.forEach(t => o.add(T[t]));
  const out = Uint8Array.from(o.b), adj = (0xB1B0AFBA - sum(out)) >>> 0;
  new DataView(out.buffer).setUint32(head + 8, adj); out.asc = asc * 1000 / upm; return out;
}
export { single, multiple, ligature, lookup };
