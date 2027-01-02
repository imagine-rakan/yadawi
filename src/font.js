// Assembles whatever was drawn into one font. Nothing is required: missing glyphs are simply left out.
import { writeTTF, single, multiple, ligature, lookup } from './ttf.js';

const hex = s => [...s].map(c => c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')).join('_');
const FEAT = { iso: '', ini: '.init', med: '.medi', fin: '.fina' };
const BELOW = new Set(['\u0650', '\u064d', '\u0655', '\u0656', '\u08f2', '\u0655\u0650']);

const TATWEEL = '\u0640', LTR = /[\p{Nd}\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}]/u;
// Room can be added only where a glyph is not joined to its neighbour: [right, left]
export const loose = c => c.k === 'mark' || c.t === TATWEEL ? [false, false] : [c.f === 'iso' || c.f === 'ini', c.f === 'iso' || c.f === 'fin'];
export const pairKey = (a, b) => a + '\n' + b;

const MARK = { 1: 'onedot', 2: 'twodots', 3: 'threedots', h: 'hamza', m: 'madda', k: 'kafmark', g: 'gafbar', t: 'smalltah', o: 'ring', v: 'smallv', u: 'smalldamma', i: 'smallalef', w: 'wavyhamza', s: 'wasla' };
export const isLow = t => BELOW.has(t);
/** drawn: Map(cell id -> traced glyph); room: {track, space, side: {id: [right, left]}, kern: {pairKey: value}} */
export function buildFont(T, drawn, family, room = { track: 0, space: 260, side: {}, kern: {}, anc: {} }, info) {
  const at = new Map();                                    // gid -> a spot on the sheet, in points, as a spot of the glyph
  const glyphs = [{ name: '.notdef', adv: 500, box: [60, 0, 440, 700], contours: frame(60, 0, 440, 700, 40) }], uni = new Map(), gid = new Map();
  const add = g => glyphs.push(g) - 1;
  // A letter is written as a bare body and marks of its own, and put together from them again. Text turns into the body followed by its marks, each hung on its
  // place by the same means as the vowel marks; whatever program cannot do that still shows the whole letter. A mark is shared by all letters that use it, once
  // for each place in the order (a letter with two single dots needs two different places to hang them on).
  const bodies = new Map(), split = new Map(), hung = [], shared = new Map(), boxOf = cs => { const b = [1e9, 1e9, -1e9, -1e9]; for (const c of cs) for (const p of c) { b[0] = Math.min(b[0], p.x); b[1] = Math.min(b[1], p.y); b[2] = Math.max(b[2], p.x); b[3] = Math.max(b[3], p.y); } return b; }, carried = (cs, x, y) => cs.map(c => c.map(p => ({ ...p, x: p.x + x, y: p.y + y })));
  function markGlyph(m, k, of) {
    const key = m.key ?? of + '/' + k, all = shared.get(key) || shared.set(key, []).get(key); if (all[k] != null) return all[k];
    const n = [...shared.keys()].filter(q => m.key && q.split('/')[0] === m.key.split('/')[0]).length, first = all.find(v => v != null), name = first != null ? glyphs[first].name.replace(/\.p\d$/, '') : m.key ? (MARK[m.key[0]] || 'mark') + (m.key[1] === 'v' ? '.flip' : '') + (n > 1 ? '.alt' + (n - 1) : '') : of + '.marks';
    const cs = first != null ? glyphs[first].contours : m.contours; return all[k] = add({ name: name + (k ? '.p' + (k + 1) : ''), adv: 0, cls: 3, contours: cs, box: boxOf(cs), ...(first != null && { parts: [[first, 0, 0]] }) });
  }
  function takeApart(o, i, g, left) {
    const cs = left ? carried(g.body, left, 0) : g.body, b = add({ name: o.name + '.dotless', adv: o.adv, contours: cs, box: boxOf(cs), cls: o.cls }), out = [b]; o.parts = [[b, 0, 0]]; o.contours = [...cs];
    g.marks.forEach((m, k) => { const q = markGlyph(m, k, o.name), x = m.x + left; out.push(q); o.parts.push([q, x, m.y]); o.contours.push(...carried(glyphs[q].contours, x, m.y)); const h = hung[k] ||= { marks: new Map(), bases: new Map() }; h.marks.set(q, { c: 0, x: 0, y: 0 }); h.bases.set(b, [[x, m.y]]); });
    o.box = boxOf(o.contours); bodies.set(i, b); split.set(i, out);
  }
  uni.set(32, add({ name: 'space', adv: room.space })); uni.set(0xA0, uni.get(32));
  for (const c of T.cells) {
    const g = drawn.get(c.id); if (!g) continue;
    const o = { name: 'uni' + hex(c.t) + (FEAT[c.f] || '') + (c.k === 'swash' ? '.swsh' : ''), adv: g.adv, contours: g.contours, box: g.box, cls: c.k === 'mark' ? 3 : c.k === 'lig' || [...c.t].length > 1 ? 2 : 1 };
    let dx = 0; if (c.k === 'mark') {                      // centre a mark on x = 0, no width
      const d = Math.round((g.box[0] + g.box[2]) / 2);
      dx = -d; o.adv = 0; o.contours = g.contours.map(k => k.map(p => ({ ...p, x: p.x - d }))); o.box = [g.box[0] - d, g.box[1], g.box[2] - d, g.box[3]];
    }
    const [r, l] = loose(c), s = room.side[c.id] || [0, 0], right = r ? s[0] : 0, left = l ? s[1] + room.track : 0;
    if (right || left) { o.adv = Math.max(0, o.adv + right + left); if (left) { o.contours = o.contours.map(k => k.map(p => ({ ...p, x: p.x + left }))); o.box = [o.box[0] + left, o.box[1], o.box[2] + left, o.box[3]]; } }
    const i = add(o); gid.set(c.id, i); if (g.marks?.length && c.k !== 'mark') takeApart(o, i, g, left); if (g.x0 != null) at.set(i, p => [Math.round((p[0] - g.x0) / T.S + dx + left), Math.round((c.base - p[1]) / T.S)]);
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
  const base = ch => uni.get(ch.codePointAt(0)), subs = { ini: new Map(), med: new Map(), fin: new Map() }, lone = { ini: new Map(), med: new Map(), fin: new Map() };
  for (const ch of letters) for (const f in subs) { const g = L(ch, f); if (g != null && g !== base(ch)) subs[f].set(base(ch), g); }
  // A kashida that ends a word is a glyph of its own, so that a meem with one after it turns flat there and not inside a word
  if (ligs.some(c => c.t.includes(TATWEEL))) { const g = base(TATWEEL); subs.fin.set(g, add({ ...glyphs[g], name: 'uni0640.fina', parts: [[g, 0, 0]] })); }
  const gsub = [], feats = [], put = (type, flag, sub, ...tags) => { const i = gsub.push(lookup(type, flag, sub)) - 1; for (const t of tags) feats.push([t, [i]]); };
  if (pairs.length) put(4, 0, ligature(pairs.flatMap(c => { const [a, b] = [...c.t].map(base), to = gid.get(c.id); return [{ from: [a, b], to }, { from: [b, a], to }]; })), 'ccmp');      // typed in either order
  for (const [f, t] of [['ini', 'init'], ['med', 'medi'], ['fin', 'fina']]) if (subs[f].size) put(1, 0, single(subs[f]), t);

  const seen = new Set(), rules = { rlig: [], liga: [], dlig: [] };      // liga: only the words people added themselves; the ligatures of the site are for those who ask for them
  for (const f of ['iso', 'fin', 'ini', 'med']) for (const c of ligs.filter(q => q.f === f)) {
    const ch = [...c.t], arabic = q => q === TATWEEL || q in T.names && q !== 'ء', joins = i => i >= 0 && i < ch.length - 1 && arabic(ch[i]) && arabic(ch[i + 1]) && !T.rightOnly.includes(ch[i]);
    const from = ch.map((q, i) => {
      const before = i ? joins(i - 1) : f === 'fin' || f === 'med', after = i < ch.length - 1 ? joins(i) : f === 'ini' || f === 'med';
      const k = before && after ? 'med' : before ? 'fin' : after ? 'ini' : 'iso';
      return k === 'iso' ? base(q) : subs[k].get(base(q)) ?? base(q);
    });
    const tag = c.k === 'own' ? 'liga' : /^ل[اأإآ]$/.test(c.t) ? 'rlig' : 'dlig', key = tag + from.join(); if (seen.has(key)) continue; seen.add(key);
    rules[tag].push({ from, to: gid.get(c.id) });
  }
  if (rules.rlig.length) put(4, 8, ligature(rules.rlig), 'rlig');                       // lam-alef joins across vowel marks
  for (const tag of ['liga', 'dlig']) if (rules[tag].length) put(4, 0, ligature(rules[tag]), tag);      // the others only in unvowelled text

  const sw = new Map();
  for (const c of T.cells) if (c.k === 'swash' && gid.has(c.id)) { const g = c.f === 'iso' ? base(c.t) : subs.fin.get(base(c.t)) ?? (L(c.t, 'fin') != null ? base(c.t) : null); if (g != null && !sw.has(g)) sw.set(g, gid.get(c.id)); }
  if (sw.size) put(1, 0, single(sw), 'swsh');

  // The bodies can be typed on their own too, by the dotless letters of Unicode
  for (const [u, ch] of [[0x66E, 'ب'], [0x6A1, 'ف'], [0x66F, 'ق'], [0x6BA, 'ن']]) { const b = bodies.get(L(ch, 'iso')); if (b == null || uni.has(u)) continue; uni.set(u, b); for (const f in subs) { const g = L(ch, f); if (g != null) lone[f].set(b, bodies.get(g) ?? g); } }
  for (const [f, t] of [['ini', 'init'], ['med', 'medi'], ['fin', 'fina']]) if (lone[f].size) { const i = gsub.push(lookup(1, 0, single(lone[f]))) - 1, q = feats.find(q => q[0] === t); if (q) q[1].push(i); else feats.push([t, [i]]); }
  if (split.size) put(2, 0, multiple(split), 'clig', 'mset');      // after everything else, so that ligatures still see whole letters

  const marks = new Map(), mk = new Map(), bases = new Map();
  for (const c of T.cells) if (c.k === 'mark' && gid.has(c.id)) {
    const i = gid.get(c.id), b = glyphs[i].box, low = BELOW.has(c.t);
    const own = room.anc[c.id]?.[+low], [mx, my] = own && at.has(i) ? at.get(i)(own) : [0, low ? b[3] : b[1]]; marks.set(i, { c: +low, x: mx, y: my }); mk.set(i, [[0, b[3] + 30], [0, b[1] - 30]]);
  }
  if (marks.size) glyphs.forEach((g, i) => { if (i && g.cls !== 3 && g.contours?.length) { const x = Math.round((Math.max(0, g.box[0]) + Math.min(g.adv, g.box[2])) / 2); bases.set(i, [[x, Math.max(330, g.box[3] + 60)], [x, Math.min(0, g.box[1]) - 60]]); } });
  for (const [id, v] of Object.entries(room.anc)) { const b = bases.get(gid.get(id)), f = at.get(gid.get(id)); if (b && f) [0, 1].forEach(k => { if (v[k]) b[k] = f(v[k]); }); }
  for (const [i, b] of bodies) if (bases.has(i)) bases.set(b, bases.get(i));      // the marks stand clear of the dots, whole or apart
  { const g = base(TATWEEL), end = subs.fin.get(g); if (end != null && bases.has(g)) bases.set(end, bases.get(g)); }
  const kern = new Map(), gidOf = id => gid.get(id) ?? (/^letter:.+:iso$/su.test(id) ? base([...id.slice(7)][0]) : null);
  for (const [k, v] of Object.entries(room.kern)) {
    const [a, b] = k.split('\n'), ga = gidOf(a), gb = gidOf(b); if (!v || ga == null || gb == null) continue;
    const pa = bodies.get(ga), pb = bodies.get(gb), ltr = [a, b].some(id => LTR.test(T.cells.find(c => c.id === id)?.t || ''));
    for (const [x, y] of pa != null || pb != null ? [[ga, gb], [pa ?? ga, pb ?? gb]] : [[ga, gb]]) { const l = kern.get(x) || kern.set(x, []).get(x); if (!l.some(q => q[0] === y)) l.push([y, ltr ? 0 : v, v]); }
  }
  const pos = { ...(marks.size && bases.size && { marks, mk, bases }), ...(kern.size && { kern }), ...(hung.length && { dots: hung }) };

  // What the font makes of a text: which drawing stands where, so that a press on a letter can find it. Follows the rules written above, in their order.
  const idOf = new Map([...gid].map(([id, g]) => [g, id])), arabic = c => c in T.names && c !== 'ء', byLength = l => l.slice().sort((a, b) => b.from.length - a.from.length);
  const other = new Map(); for (const c of T.cells) if (c.k !== 'letter' && c.k !== 'swash' && !other.has(c.t)) other.set(c.t, c.id);
  const rlig = byLength(rules.rlig), liga = byLength(rules.liga), dlig = byLength(rules.dlig);
  function shape(text, { ligatures = true, swash = false } = {}) {
    let at = 0, l = [...text].map(t => ({ t, from: at, to: at += t.length, mark: /\p{M}/u.test(t), g: uni.get(t.codePointAt(0)), id: other.get(t) }));
    for (let i = 0; i + 1 < l.length; i++) { const c = l[i].mark && l[i + 1].mark && pairs.find(c => c.t === l[i].t + l[i + 1].t || c.t === l[i + 1].t + l[i].t); if (c) l.splice(i, 2, { ...l[i], t: c.t, to: l[i + 1].to, g: gid.get(c.id), id: c.id }); }
    const b = l.filter(o => !o.mark), dual = o => !!o && (o.t === TATWEEL || (arabic(o.t) && !T.rightOnly.includes(o.t))), any = o => !!o && (o.t === TATWEEL || arabic(o.t));
    b.forEach((o, i) => {
      o.pre = dual(b[i - 1]) && any(o); o.post = dual(o) && any(b[i + 1]); if (o.t === TATWEEL && o.pre && !o.post) o.g = subs.fin.get(o.g) ?? o.g; if (!(o.t in T.names)) return;
      const k = o.pre && o.post ? 'med' : o.pre ? 'fin' : o.post ? 'ini' : 'iso'; o.id = `letter:${o.t}:${k}`; if (k !== 'iso') o.g = subs[k].get(o.g) ?? o.g;
    });
    const join = (list, past) => {
      for (let i = 0; i < l.length; i++) for (const r of list) {
        if (l[i].g !== r.from[0]) continue; const hit = [i]; for (let j = i + 1; hit.length < r.from.length && j < l.length; j++) { if (past && l[j].mark) continue; if (l[j].g !== r.from[hit.length]) break; hit.push(j); }
        if (hit.length < r.from.length) continue; const z = l[hit.at(-1)]; Object.assign(l[i], { g: r.to, id: idOf.get(r.to), to: z.to, post: z.post }); l = l.filter((_, j) => j === i || !hit.includes(j)); break;
      }
    };
    join(rlig, true); join(liga, false); if (ligatures) join(dlig, false);
    if (swash) for (const o of l) if (sw.has(o.g)) { o.g = sw.get(o.g); o.id = idOf.get(o.g); }
    const run = l.filter(o => !o.mark); run.forEach((o, i) => { const n = run[i + 1]; o.ltr = LTR.test(o.t); if (n && o.id && n.id && o.g != null && n.g != null && !o.post && o.t !== TATWEEL && n.t !== TATWEEL) { o.next = pairKey(o.id, n.id); o.gapLtr = o.ltr || LTR.test(n.t); o.kern = room.kern[o.next] || 0; } });
    return l;
  }
  return { shape, glyphs, marks, mk, bases, bytes: writeTTF({ glyphs, uni, gsub, feats, pos: pos.marks || pos.kern || pos.dots ? pos : null, family, upm: room.upm, info }), count: gid.size, codes: new Set(uni.keys()), missing: new Set(glyphs.filter(g => g.name.startsWith('missing')).map(g => String.fromCodePoint(parseInt(g.name.slice(7), 16)))) };
}

function frame(x0, y0, x1, y1, t) {
  const r = (a, b, c, d, cw) => { const p = [[a, b], [a, d], [c, d], [c, b]]; return (cw ? p : p.reverse()).map(([x, y]) => ({ x, y, on: true })); };
  return [r(x0, y0, x1, y1, true), r(x0 + t, y0 + t, x1 - t, y1 - t, false)];
}
