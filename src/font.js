// Assembles whatever was drawn into one font. Nothing is required: missing glyphs are simply left out.
import { writeTTF, single, ligature, lookup } from './ttf.js';

const hex = s => [...s].map(c => c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')).join('_');
const FEAT = { iso: '', ini: '.init', med: '.medi', fin: '.fina' };
const BELOW = new Set(['\u0650', '\u064d', '\u0655', '\u0656', '\u08f2', '\u0655\u0650']);

/** drawn: Map(cell id -> traced glyph) */
export function buildFont(T, drawn, family) {
  const glyphs = [{ name: '.notdef', adv: 500, box: [60, 0, 440, 700], contours: frame(60, 0, 440, 700, 40) }], uni = new Map(), gid = new Map();
  const add = g => glyphs.push(g) - 1;
  uni.set(32, add({ name: 'space', adv: 260 })); uni.set(0xA0, uni.get(32));
  for (const c of T.cells) {
    const g = drawn.get(c.id); if (!g) continue;
    const o = { name: 'uni' + hex(c.t) + (FEAT[c.f] || '') + (c.k === 'swash' ? '.swsh' : ''), adv: g.adv, contours: g.contours, box: g.box, cls: c.k === 'mark' ? 3 : c.k === 'lig' || [...c.t].length > 1 ? 2 : 1 };
    if (c.k === 'mark') {                                  // centre a mark on x = 0, no width
      const d = Math.round((g.box[0] + g.box[2]) / 2);
      o.adv = 0; o.contours = g.contours.map(k => k.map(p => ({ ...p, x: p.x - d }))); o.box = [g.box[0] - d, g.box[1], g.box[2] - d, g.box[3]];
    }
    gid.set(c.id, add(o));
  }
  for (const c of T.cells) if (c.k === 'own' && gid.has(c.id) && [...c.t].length === 1) uni.set(c.t.codePointAt(0), gid.get(c.id));
  const L = (ch, f) => gid.get(`letter:${ch}:${f}`), letters = Object.keys(T.names);
  for (const c of T.cells) if (['digit', 'sign', 'mark'].includes(c.k) && gid.has(c.id) && [...c.t].length === 1) uni.set(c.t.codePointAt(0), gid.get(c.id));
  for (const ch of letters) {                              // the isolated form, or another drawn form when it is missing
    const g = L(ch, 'iso') ?? L(ch, 'ini') ?? L(ch, 'fin') ?? L(ch, 'med'); if (g != null) uni.set(ch.codePointAt(0), g);
  }
  const ligs = T.cells.filter(c => (c.k === 'lig' || (c.k === 'own' && [...c.t].length > 1)) && gid.has(c.id));      // a whole word of one's own is a ligature too
  for (const c of ligs) for (const ch of c.t) {            // a ligature needs its letters in the font: show a box for undrawn ones
    const u = ch.codePointAt(0); if (!uni.has(u)) uni.set(u, add({ name: 'missing' + hex(ch), adv: 300, box: [50, 0, 250, 260], contours: frame(50, 0, 250, 260, 22) }));
  }
  const pairs = T.cells.filter(c => c.k === 'mark' && [...c.t].length > 1 && gid.has(c.id));      // shadda with a vowel, drawn as one: each half must exist, if only as nothing
  for (const c of pairs) for (const ch of c.t) { const u = ch.codePointAt(0); if (!uni.has(u)) uni.set(u, add({ name: 'missing' + hex(ch), adv: 0, cls: 3 })); }
  const base = ch => uni.get(ch.codePointAt(0)), subs = { ini: new Map(), med: new Map(), fin: new Map() };
  for (const ch of letters) for (const f in subs) { const g = L(ch, f); if (g != null && g !== base(ch)) subs[f].set(base(ch), g); }
  const gsub = [], feats = [], put = (type, flag, sub, ...tags) => { const i = gsub.push(lookup(type, flag, sub)) - 1; for (const t of tags) feats.push([t, [i]]); };
  if (pairs.length) put(4, 0, ligature(pairs.flatMap(c => { const [a, b] = [...c.t].map(base), to = gid.get(c.id); return [{ from: [a, b], to }, { from: [b, a], to }]; })), 'ccmp');      // typed in either order
  for (const [f, t] of [['ini', 'init'], ['med', 'medi'], ['fin', 'fina']]) if (subs[f].size) put(1, 0, single(subs[f]), t);

  const seen = new Set(), rules = { rlig: [], liga: [] };
  for (const f of ['iso', 'fin', 'ini', 'med']) for (const c of ligs.filter(q => q.f === f)) {
    const ch = [...c.t], arabic = q => q in T.names && q !== 'ء', joins = i => i >= 0 && i < ch.length - 1 && arabic(ch[i]) && arabic(ch[i + 1]) && !T.rightOnly.includes(ch[i]);
    const from = ch.map((q, i) => {
      const before = i ? joins(i - 1) : f === 'fin' || f === 'med', after = i < ch.length - 1 ? joins(i) : f === 'ini' || f === 'med';
      const k = before && after ? 'med' : before ? 'fin' : after ? 'ini' : 'iso';
      return k === 'iso' ? base(q) : subs[k].get(base(q)) ?? base(q);
    });
    if (seen.has(from.join())) continue; seen.add(from.join());
    rules[/^ل[اأإآ]$/.test(c.t) ? 'rlig' : 'liga'].push({ from, to: gid.get(c.id) });
  }
  if (rules.rlig.length) put(4, 8, ligature(rules.rlig), 'rlig');                       // lam-alef joins across vowel marks
  if (rules.liga.length) put(4, 0, ligature(rules.liga), 'liga');                       // the others only in unvowelled text

  const sw = new Map();
  for (const c of T.cells) if (c.k === 'swash' && gid.has(c.id)) { const g = c.f === 'iso' ? base(c.t) : subs.fin.get(base(c.t)) ?? (L(c.t, 'fin') != null ? base(c.t) : null); if (g != null && !sw.has(g)) sw.set(g, gid.get(c.id)); }
  if (sw.size) put(1, 0, single(sw), 'swsh', 'ss01');

  const marks = new Map(), mk = new Map(), bases = new Map();
  for (const c of T.cells) if (c.k === 'mark' && gid.has(c.id)) {
    const i = gid.get(c.id), b = glyphs[i].box, low = BELOW.has(c.t);
    marks.set(i, low ? { c: 1, x: 0, y: b[3] } : { c: 0, x: 0, y: b[1] }); mk.set(i, [[0, b[3] + 30], [0, b[1] - 30]]);
  }
  if (marks.size) glyphs.forEach((g, i) => { if (i && g.cls !== 3 && g.contours?.length) { const x = Math.round((Math.max(0, g.box[0]) + Math.min(g.adv, g.box[2])) / 2); bases.set(i, [[x, Math.max(330, g.box[3] + 60)], [x, Math.min(0, g.box[1]) - 60]]); } });
  return { bytes: writeTTF({ glyphs, uni, gsub, feats, pos: marks.size && bases.size ? { marks, mk, bases } : null, family }), count: gid.size, codes: new Set(uni.keys()), missing: new Set(glyphs.filter(g => g.name.startsWith('missing')).map(g => String.fromCodePoint(parseInt(g.name.slice(7), 16)))) };
}

function frame(x0, y0, x1, y1, t) {
  const r = (a, b, c, d, cw) => { const p = [[a, b], [a, d], [c, d], [c, b]]; return (cw ? p : p.reverse()).map(([x, y]) => ({ x, y, on: true })); };
  return [r(x0, y0, x1, y1, true), r(x0 + t, y0 + t, x1 - t, y1 - t, false)];
}
