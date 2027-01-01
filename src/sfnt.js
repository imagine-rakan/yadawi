// A font one already has (TrueType or OpenType with CFF outlines): its glyphs are read for the board, and it is written back with only what was
// edited changed. Every table nobody touched keeps its bytes, and the glyph numbers never move, so the ligatures, contextual forms, mark
// positions and hinting of the original all survive. New letters go at the end, with rules of their own added after the font's rules.
import { revision } from './info.js';
export class FontError extends Error { constructor(why) { super(why); this.why = why; } }

const dv = t => new DataView(t.buffer, t.byteOffset, t.byteLength);
const tagAt = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
const bad = () => new FontError('bad');

/** bytes -> the font: { n, upm, cff, cmap: Map(code -> gid), forms: {isol, init, medi, fina: Map(gid -> gid)}, ligs: [{from, to}], adv(g), subs(g) } */
export function readFont(input) {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input); if (b.length < 12) throw bad();
  const sig = tagAt(b, 0), d = dv(b);
  if (sig === 'wOFF' || sig === 'wOF2') throw new FontError('woff'); if (sig === 'ttcf') throw new FontError('collection');
  if (sig !== 'OTTO' && sig !== 'true' && d.getUint32(0) !== 0x10000) throw bad();
  const t = {}, order = [];
  for (let i = 0, n = d.getUint16(4); i < n; i++) {
    const o = 12 + i * 16; if (o + 16 > b.length) throw bad(); const off = d.getUint32(o + 8), len = d.getUint32(o + 12); if (off + len > b.length) throw bad();
    const k = tagAt(b, o); t[k] = b.subarray(off, off + len); order.push(k);
  }
  for (const k of ['head', 'hhea', 'hmtx', 'maxp', 'cmap']) if (!t[k]) throw bad();
  if (t.fvar || t.gvar || t.CFF2) throw new FontError('variable');
  const cff = !!t['CFF ']; if (!cff && (!t.glyf || !t.loca)) throw bad();
  const n = dv(t.maxp).getUint16(4), upm = dv(t.head).getUint16(18), nh = Math.min(n, dv(t.hhea).getUint16(34)), hm = dv(t.hmtx);
  if (!n || !nh || upm < 16 || hm.byteLength < nh * 4) throw bad();
  const adv = g => hm.getUint16(4 * Math.min(g, nh - 1)), lsb = g => g < nh ? hm.getInt16(4 * g + 2) : nh * 4 + (g - nh) * 2 + 2 <= hm.byteLength ? hm.getInt16(nh * 4 + (g - nh) * 2) : 0;
  const C = cff ? readCFF(t['CFF ']) : null, os2 = t['OS/2'] ? dv(t['OS/2']) : null;
  const f = { b, t, order, n, upm, cff, adv, lsb, cmap: cmapOf(t.cmap), ...layoutOf(t.GSUB), C, fsType: os2 && os2.byteLength > 9 ? os2.getUint16(8) : 0, names: namesOf(t.name) };
  const read = cff ? g => C.subs(g) : glyfReader(t, n), seen = new Map(); f.subs = g => { if (!seen.has(g)) seen.set(g, read(g)); return seen.get(g); };      // each glyph is read once: opening a font asks for many twice. Callers must not change what they get
  return f;
}

// ---------- reading ----------
function namesOf(t) {                                       // id -> text, from the Windows records first
  const out = {}; if (!t) return out; const v = dv(t), n = v.getUint16(2), s = v.getUint16(4);
  for (let i = 0; i < n; i++) {
    const o = 6 + i * 12; if (o + 12 > t.length) break; const p = v.getUint16(o), id = v.getUint16(o + 6), len = v.getUint16(o + 8), at = s + v.getUint16(o + 10); if (at + len > t.length) continue;
    if (p === 3 || p === 0) { let x = ''; for (let k = 0; k + 1 < len; k += 2) x += String.fromCharCode(v.getUint16(at + k)); out[id] = x; }
    else if (p === 1 && out[id] == null) out[id] = String.fromCharCode(...t.subarray(at, at + len));
  }
  return out;
}
function cmapOf(t) {
  const v = dv(t), out = new Map(); let best = -1, rank = 0;
  for (let i = 0, n = v.getUint16(2); i < n; i++) {
    const p = v.getUint16(4 + i * 8), e = v.getUint16(6 + i * 8), off = v.getUint32(8 + i * 8); if (off + 4 > t.length) continue; const f = v.getUint16(off), uni = p === 0 || (p === 3 && (e === 1 || e === 10));
    const r = uni && f === 12 ? 3 : uni && f === 4 ? 2 : 0; if (r > rank) { rank = r; best = off; }
  }
  if (best < 0) return out;
  if (rank === 2) {
    const x2 = v.getUint16(best + 6), E = best + 14, S = E + x2 + 2, D = S + x2, R = D + x2;
    for (let i = 0; i < x2; i += 2) {
      const end = v.getUint16(E + i), start = v.getUint16(S + i), delta = v.getUint16(D + i), ro = v.getUint16(R + i);
      for (let c = start; c <= end && c !== 0xFFFF; c++) { let g; if (!ro) g = (c + delta) & 0xFFFF; else { const at = R + i + ro + 2 * (c - start); if (at + 2 > t.length) continue; g = v.getUint16(at); if (g) g = (g + delta) & 0xFFFF; } if (g) out.set(c, g); }
    }
  } else for (let i = 0, n = v.getUint32(best + 12); i < n; i++) { const o = best + 16 + i * 12, a = v.getUint32(o), z = Math.min(v.getUint32(o + 4), 0x10FFFF), g = v.getUint32(o + 8); for (let c = a; c <= z; c++) out.set(c, g + c - a); }
  return out;
}
function coverage(v, o) {                                   // coverage index -> gid
  const f = v.getUint16(o), n = v.getUint16(o + 2), out = [];
  if (f === 1) for (let i = 0; i < n; i++) out.push(v.getUint16(o + 4 + i * 2));
  else if (f === 2) for (let i = 0; i < n; i++) { const r = o + 4 + i * 6, a = v.getUint16(r), z = v.getUint16(r + 2), s = v.getUint16(r + 4); for (let g = a; g <= z; g++) out[s + g - a] = g; }
  return out;
}
function lookupsOf(v) {                                     // [[type, [subtable offsets]]], extensions opened
  const ll = v.getUint16(8), out = [];
  for (let i = 0, n = v.getUint16(ll); i < n; i++) {
    const o = ll + v.getUint16(ll + 2 + i * 2), type = v.getUint16(o), subs = [];
    for (let k = 0, m = v.getUint16(o + 4); k < m; k++) { let s = o + v.getUint16(o + 6 + k * 2), ty = type; if (ty === 7) { ty = v.getUint16(s + 2); s += v.getUint32(s + 4); } subs.push([ty, s]); }
    out.push(subs);
  }
  return out;
}
function layoutOf(t) {                                      // the forms of the letters and the ligatures, as the font's own rules give them
  const forms = { isol: new Map(), init: new Map(), medi: new Map(), fina: new Map() }, ligs = [], feats = {}, alts = new Map(); if (!t) return { forms, ligs, feats, alts };      // alts: gid -> the gids any one-for-one rule turns it into, rules called by others included      // feats: the other features, {tag: {map: Map(gid -> gid), out: [[gid, from gids]]}}
  try {
    const v = dv(t), L = lookupsOf(v), fl = v.getUint16(6);
    const single = (s, to) => { const f = v.getUint16(s), cov = coverage(v, s + v.getUint16(s + 2)); cov.forEach((g, i) => { if (g == null || to.has(g)) return; to.set(g, f === 1 ? (g + v.getInt16(s + 4)) & 0xFFFF : v.getUint16(s + 6 + i * 2)); }); };
    const alternate = (s, to, all) => coverage(v, s + v.getUint16(s + 2)).forEach((g, i) => { const set = s + v.getUint16(s + 6 + i * 2); if (g == null) return; if (!to.has(g) && v.getUint16(set)) to.set(g, v.getUint16(set + 2)); if (all) for (let k = 0; k < v.getUint16(set); k++) all.push([v.getUint16(set + 2 + k * 2), [g]]); });      // the first of the choices, and all of them when asked
    const ligsOf = (s, out) => { const cov = coverage(v, s + v.getUint16(s + 2)); for (let i = 0, n = v.getUint16(s + 4); i < n; i++) { const set = s + v.getUint16(s + 6 + i * 2); for (let k = 0, m = v.getUint16(set); k < m; k++) { const l = set + v.getUint16(set + 2 + k * 2), c = v.getUint16(l + 2), from = [cov[i]]; for (let q = 1; q < c; q++) from.push(v.getUint16(l + 4 + (q - 1) * 2)); out.push({ from, to: v.getUint16(l) }); } } };
    for (let i = 0, n = v.getUint16(fl); i < n; i++) {
      const tag = tagAt(t, fl + 2 + i * 6), ft = fl + v.getUint16(fl + 6 + i * 6), idx = []; for (let k = 0, m = v.getUint16(ft + 2); k < m; k++) idx.push(v.getUint16(ft + 4 + k * 2));
      if (forms[tag]) { for (const j of idx.sort((a, b) => a - b)) for (const [ty, s] of L[j] || []) if (ty === 1) single(s, forms[tag]); else if (ty === 3) alternate(s, forms[tag]); continue; }
      const f = feats[tag] ||= { map: new Map(), out: [] };      // a feature is listed once per script and language: the same lookups again, kept apart later by glyph
      for (const j of idx.sort((a, b) => a - b)) for (const [ty, s] of L[j] || []) { if (ty === 1) { const m = new Map(); single(s, m); for (const [a, b] of m) { if (!f.map.has(a)) f.map.set(a, b); f.out.push([b, [a]]); } } else if (ty === 3) alternate(s, f.map, f.out); else if (ty === 4) { const l = []; ligsOf(s, l); for (const q of l) f.out.push([q.to, q.from]); } }
    }
    for (const subs of L) for (const [ty, s] of subs) if (ty === 4) ligsOf(s, ligs); else if (ty === 1 || ty === 3) { const m = new Map(), all = []; if (ty === 1) single(s, m); else alternate(s, m, all); for (const [a, b] of [...m, ...all.map(q => [q[1][0], q[0]])]) { if (!alts.has(a)) alts.set(a, new Set()); alts.get(a).add(b); } }
  } catch { /* a broken table: the letters keep only what cmap gives */ }
  return { forms, ligs, feats, alts };
}

// TrueType outlines -> subpaths of cubic segments { s, segs: [{ c1, c2, p }], closed }, in font units
function glyfReader(t, n) {
  const g = dv(t.glyf), lc = dv(t.loca), long = dv(t.head).getInt16(50) === 1, at = i => long ? lc.getUint32(i * 4) : lc.getUint16(i * 2) * 2;
  const read = (gid, depth) => {
    if (gid >= n || depth > 8) return []; const a = at(gid), z = at(gid + 1); if (z <= a || z > g.byteLength) return [];
    const nc = g.getInt16(a);
    if (nc >= 0) {
      const ends = []; for (let i = 0; i < nc; i++) ends.push(g.getUint16(a + 10 + i * 2)); const N = nc ? ends.at(-1) + 1 : 0; let p = a + 12 + nc * 2 + g.getUint16(a + 10 + nc * 2);
      const fl = []; while (fl.length < N) { const f = g.getUint8(p++); fl.push(f); if (f & 8) for (let r = g.getUint8(p++); r > 0; r--) fl.push(f); }
      const xs = [], ys = []; let v = 0;
      for (const f of fl) { if (f & 2) { const d = g.getUint8(p++); v += f & 16 ? d : -d; } else if (!(f & 16)) { v += g.getInt16(p); p += 2; } xs.push(v); } v = 0;
      for (const f of fl) { if (f & 4) { const d = g.getUint8(p++); v += f & 32 ? d : -d; } else if (!(f & 32)) { v += g.getInt16(p); p += 2; } ys.push(v); }
      const out = []; let s = 0; for (const e of ends) { const q = []; for (let i = s; i <= e; i++) q.push({ x: xs[i], y: ys[i], on: fl[i] & 1 }); s = e + 1; const sp = quadSubs(q); if (sp) out.push(sp); }
      return out;
    }
    const out = []; let p = a + 10, f;
    do {
      f = g.getUint16(p); const ci = g.getUint16(p + 2); p += 4; let dx, dy;
      if (f & 1) { dx = g.getInt16(p); dy = g.getInt16(p + 2); p += 4; } else { dx = g.getInt8(p); dy = g.getInt8(p + 1); p += 2; }
      if (!(f & 2)) dx = dy = 0;                            // matched by points, which outlines alone cannot do: put at the origin
      let m = [1, 0, 0, 1]; const F = o => g.getInt16(o) / 16384;
      if (f & 8) { m = [F(p), 0, 0, F(p)]; p += 2; } else if (f & 0x40) { m = [F(p), 0, 0, F(p + 2)]; p += 4; } else if (f & 0x80) { m = [F(p), F(p + 2), F(p + 4), F(p + 6)]; p += 8; }
      const T = q => q && [m[0] * q[0] + m[2] * q[1] + dx, m[1] * q[0] + m[3] * q[1] + dy];
      for (const sp of read(ci, depth + 1)) out.push({ s: T(sp.s), closed: 1, segs: sp.segs.map(q => ({ c1: T(q.c1), c2: T(q.c2), p: T(q.p) })) });
    } while (f & 0x20);
    return out;
  };
  return gid => read(gid, 0);
}
export function quadSubs(q) {                       // TrueType points {x, y, on} -> one subpath
  if (q.length < 2) return null; const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, on: 1 }), k = q.findIndex(p => p.on);
  const P = k < 0 ? [mid(q.at(-1), q[0]), ...q] : [...q.slice(k), ...q.slice(0, k)], L = P.length, segs = []; let cur = P[0];
  for (let i = 1; i <= L; i++) {
    const p = P[i % L];
    if (p.on) { segs.push({ c1: null, c2: null, p: [p.x, p.y] }); cur = p; continue; }
    const nx = P[(i + 1) % L], end = nx.on ? nx : mid(p, nx);
    segs.push({ c1: [cur.x + 2 / 3 * (p.x - cur.x), cur.y + 2 / 3 * (p.y - cur.y)], c2: [end.x + 2 / 3 * (p.x - end.x), end.y + 2 / 3 * (p.y - end.y)], p: [end.x, end.y] }); cur = end; if (nx.on) i++;
  }
  return { s: [P[0].x, P[0].y], segs, closed: 1 };
}

// ---------- CFF ----------
function index(b, p) {                                      // -> { items: [[start, end]], end }
  const v = dv(b), n = v.getUint16(p); if (!n) return { items: [], end: p + 2 };
  const os = b[p + 2], off = i => { let x = 0; for (let k = 0; k < os; k++) x = x * 256 + b[p + 3 + i * os + k]; return x; }, base = p + 2 + (n + 1) * os;
  const items = []; for (let i = 0; i < n; i++) items.push([base + off(i), base + off(i + 1)]); return { items, end: base + off(n) };
}
function dict(b, a, z) {                                    // -> [[op, [values], start, end]]
  const out = []; let vals = [], s = a;
  for (let p = a; p < z;) {
    const c = b[p];
    if (c <= 21) { let op = c; p++; if (c === 12) op = 1200 + b[p++]; out.push([op, vals, s, p]); vals = []; s = p; }
    else if (c === 28) { vals.push((b[p + 1] << 24 | b[p + 2] << 16) >> 16); p += 3; }
    else if (c === 29) { vals.push(b[p + 1] << 24 | b[p + 2] << 16 | b[p + 3] << 8 | b[p + 4]); p += 5; }
    else if (c === 30) { let t = ''; p++; for (let done = false; !done; p++) for (const nb of [b[p] >> 4, b[p] & 15]) { if (nb === 15) { done = true; break; } t += '0123456789.EE?-'[nb] + (nb === 12 ? '-' : ''); } vals.push(parseFloat(t)); }
    else if (c >= 32 && c <= 246) { vals.push(c - 139); p++; }
    else if (c >= 247 && c <= 250) { vals.push((c - 247) * 256 + b[p + 1] + 108); p += 2; }
    else if (c >= 251 && c <= 254) { vals.push(-(c - 251) * 256 - b[p + 1] - 108); p += 2; }
    else throw bad();
  }
  return out;
}
function readCFF(b) {
  const name = index(b, b[2]), top = index(b, name.end), str = index(b, top.end), gs = index(b, str.end); if (!top.items.length) throw bad();
  const T = dict(b, ...top.items[0]), get = op => T.find(q => q[0] === op)?.[1];
  if (get(1230)) throw new FontError('cid');
  const cs = index(b, get(17)?.[0] ?? 0), pr = get(18), P = pr ? dict(b, pr[1], pr[1] + pr[0]) : [], pget = op => P.find(q => q[0] === op)?.[1];
  const ls = pget(19) ? index(b, pr[1] + pget(19)[0]) : { items: [] }, bias = n => n < 1240 ? 107 : n < 33900 ? 1131 : 32768;
  const gsub = gs.items, lsub = ls.items;
  function subs(gid) {
    const out = []; if (gid >= cs.items.length) return out; let x = 0, y = 0, sp = null, stems = 0;
    const st = [], move = (dx, dy) => { x += dx; y += dy; sp = { s: [x, y], segs: [], closed: 1 }; out.push(sp); };
    const line = (dx, dy) => { x += dx; y += dy; sp.segs.push({ c1: null, c2: null, p: [x, y] }); };
    const curve = (a, c, d, e, f, g) => { const c1 = [x + a, y + c]; const c2 = [c1[0] + d, c1[1] + e]; x = c2[0] + f; y = c2[1] + g; sp.segs.push({ c1, c2, p: [x, y] }); };
    const run = (s, z, depth) => {
      if (depth > 10) throw bad();
      for (let p = s; p < z;) {
        const c = b[p];
        if (c >= 32 || c === 28) {
          if (c === 28) { st.push((b[p + 1] << 24 | b[p + 2] << 16) >> 16); p += 3; } else if (c <= 246) { st.push(c - 139); p++; } else if (c <= 250) { st.push((c - 247) * 256 + b[p + 1] + 108); p += 2; } else if (c <= 254) { st.push(-(c - 251) * 256 - b[p + 1] - 108); p += 2; }
          else { st.push((b[p + 1] << 24 | b[p + 2] << 16 | b[p + 3] << 8 | b[p + 4]) / 65536); p += 5; }
          continue;
        }
        p++; const odd = st.length % 2;
        switch (c) {
          case 1: case 3: case 18: case 23: stems += st.length >> 1; st.length = 0; break;
          case 19: case 20: stems += st.length >> 1; st.length = 0; p += (stems + 7) >> 3; break;
          case 21: move(st.at(-2), st.at(-1)); st.length = 0; break;
          case 22: move(st.at(-1), 0); st.length = 0; break;
          case 4: move(0, st.at(-1)); st.length = 0; break;
          case 5: for (let i = 0; i + 1 < st.length; i += 2) line(st[i], st[i + 1]); st.length = 0; break;
          case 6: case 7: { let h = c === 6; for (const v of st) { if (h) line(v, 0); else line(0, v); h = !h; } st.length = 0; break; }
          case 8: for (let i = 0; i + 5 < st.length; i += 6) curve(...st.slice(i, i + 6)); st.length = 0; break;
          case 24: { let i = 0; for (; i + 7 < st.length; i += 6) curve(...st.slice(i, i + 6)); line(st[i], st[i + 1]); st.length = 0; break; }
          case 25: { let i = 0; for (; i + 7 < st.length; i += 2) line(st[i], st[i + 1]); curve(...st.slice(i, i + 6)); st.length = 0; break; }
          case 26: { let i = 0, d1 = 0; if (odd) d1 = st[i++]; for (; i + 3 < st.length; i += 4) { curve(d1, st[i], st[i + 1], st[i + 2], 0, st[i + 3]); d1 = 0; } st.length = 0; break; }
          case 27: { let i = 0, d1 = 0; if (odd) d1 = st[i++]; for (; i + 3 < st.length; i += 4) { curve(st[i], d1, st[i + 1], st[i + 2], st[i + 3], 0); d1 = 0; } st.length = 0; break; }
          case 30: case 31: {                               // vhcurveto, hvcurveto: alternating, a last odd value ends the final curve
            let h = c === 31, i = 0; const n = st.length;
            for (; i + 3 < n; i += 4) { const last = n - i === 5 ? st[i + 4] : 0; if (h) curve(st[i], 0, st[i + 1], st[i + 2], last, st[i + 3]); else curve(0, st[i], st[i + 1], st[i + 2], st[i + 3], last); h = !h; }
            st.length = 0; break;
          }
          case 10: case 29: { const L = c === 10 ? lsub : gsub, i = st.pop() + bias(L.length); if (!L[i]) throw bad(); if (!run(L[i][0], L[i][1], depth + 1)) return false; break; }
          case 11: return true;
          case 14: return false;
          case 12: {
            const e = b[p++], q = st.slice(); st.length = 0;
            if (e === 35) { curve(...q.slice(0, 6)); curve(...q.slice(6, 12)); }
            else if (e === 34) { const y0 = y; curve(q[0], 0, q[1], q[2], q[3], 0); curve(q[4], 0, q[5], y0 - y, q[6], 0); }
            else if (e === 36) { const y0 = y; curve(q[0], q[1], q[2], q[3], q[4], 0); curve(q[5], 0, q[6], q[7], q[8], y0 - y - q[7]); }
            else if (e === 37) {
              const x0 = x, y0 = y; let dx = 0, dy = 0; for (let k = 0; k < 10; k += 2) { dx += q[k]; dy += q[k + 1]; }
              curve(...q.slice(0, 6)); const h = Math.abs(dx) > Math.abs(dy); curve(q[6], q[7], q[8], q[9], h ? q[10] : x0 - x - q[6] - q[8], h ? y0 - y - q[7] - q[9] : q[10]);
            }
            break;
          }
          default: st.length = 0;
        }
      }
      return true;
    };
    run(...cs.items[gid], 0); return out.filter(q => q.segs.length);
  }
  return { subs, name, top, str, gs, T, cs, priv: { nominal: pget(21)?.[0] ?? 0, dflt: pget(20)?.[0] ?? 0 }, count: cs.items.length };
}

// ---------- writing ----------
class Out {
  constructor() { this.a = []; }
  get n() { return this.a.length; }
  u8(...v) { for (const x of v) this.a.push(x & 255); return this; }
  u16(...v) { for (const x of v) this.a.push(x >> 8 & 255, x & 255); return this; }
  u32(...v) { for (const x of v) this.a.push(x >>> 24 & 255, x >>> 16 & 255, x >>> 8 & 255, x & 255); return this; }
  tag(s) { for (const c of s) this.a.push(c.charCodeAt(0)); return this; }
  put(b) { for (const x of b) this.a.push(x); return this; }
  pad(k = 4) { while (this.a.length % k) this.a.push(0); return this; }
  bytes() { return Uint8Array.from(this.a); }
}
const r = Math.round;
function boxOf(cs) { const b = [1e9, 1e9, -1e9, -1e9]; for (const c of cs) for (const p of c) { b[0] = Math.min(b[0], p.x); b[1] = Math.min(b[1], p.y); b[2] = Math.max(b[2], p.x); b[3] = Math.max(b[3], p.y); } return b[0] > b[2] ? [0, 0, 0, 0] : b; }
/** cubic subpaths -> TrueType contours, each curve split until the quadratic stays within a fifth of a unit */
export function toQuad(subs) {
  const out = [];
  for (const sp of subs) {
    const c = [{ x: r(sp.s[0]), y: r(sp.s[1]), on: 1 }]; let a = sp.s;
    for (const s of sp.segs) {
      if (!s.c1 && !s.c2) { c.push({ x: r(s.p[0]), y: r(s.p[1]), on: 1 }); a = s.p; continue; }
      const c1 = s.c1 || a, c2 = s.c2 || s.p, d = Math.hypot(s.p[0] - 3 * c2[0] + 3 * c1[0] - a[0], s.p[1] - 3 * c2[1] + 3 * c1[1] - a[1]), k = Math.max(1, Math.min(16, Math.ceil(Math.cbrt(Math.sqrt(3) / 36 * d / .2))));
      const at = t => { const m = 1 - t; return [0, 1].map(i => m * m * m * a[i] + 3 * m * m * t * c1[i] + 3 * m * t * t * c2[i] + t * t * t * s.p[i]); };
      const dt = t => { const m = 1 - t; return [0, 1].map(i => 3 * m * m * (c1[i] - a[i]) + 6 * m * t * (c2[i] - c1[i]) + 3 * t * t * (s.p[i] - c2[i])); };
      for (let j = 0; j < k; j++) {                         // each piece: the control point where the tangents at its two ends meet, or the middle estimate when they run parallel
        const t0 = j / k, t1 = (j + 1) / k, P0 = at(t0), P3 = at(t1), D0 = dt(t0).map(v => v / k), D3 = dt(t1).map(v => v / k);
        const C1 = [P0[0] + D0[0] / 3, P0[1] + D0[1] / 3], C2 = [P3[0] - D3[0] / 3, P3[1] - D3[1] / 3], q = [(3 * (C1[0] + C2[0]) - P0[0] - P3[0]) / 4, (3 * (C1[1] + C2[1]) - P0[1] - P3[1]) / 4];
        c.push({ x: r(q[0]), y: r(q[1]), on: 0 }, { x: r(P3[0]), y: r(P3[1]), on: 1 });
      }
      a = s.p;
    }
    const z = c.at(-1); if (c.length > 1 && z.on && z.x === c[0].x && z.y === c[0].y) c.pop();
    const k = c.filter((p, i) => { const q = c[(i + c.length - 1) % c.length]; return !(p.on && q.on && p.x === q.x && p.y === q.y); }); if (k.length > 2) out.push(k);
  }
  return out;
}
function glyfBytes(cs) {
  const o = new Out(); if (!cs.length) return o.bytes(); const P = cs.flat(), b = boxOf(cs); let e = -1;
  o.u16(cs.length, b[0], b[1], b[2], b[3]); for (const c of cs) o.u16(e += c.length); o.u16(0); for (const p of P) o.u8(p.on ? 1 : 0);
  let v = 0; for (const p of P) { o.u16(p.x - v); v = p.x; } v = 0; for (const p of P) { o.u16(p.y - v); v = p.y; }
  return o.pad(2).bytes();
}
const csNum = (o, v) => { v = r(v); if (v >= -107 && v <= 107) o.u8(v + 139); else if (v >= 108 && v <= 1131) { v -= 108; o.u8((v >> 8) + 247, v); } else if (v >= -1131 && v <= -108) { v = -v - 108; o.u8((v >> 8) + 251, v); } else o.u8(28).u16(v); };
function charstring(subs, adv, priv) {
  const o = new Out(); let x = 0, y = 0, first = true;
  const ops = (vals, op) => { if (first && adv !== priv.dflt) csNum(o, adv - priv.nominal); first = false; for (const v of vals) csNum(o, v); o.u8(op); };
  for (const sp of subs) {
    const R = p => [r(p[0]), r(p[1])], s = R(sp.s); ops([s[0] - x, s[1] - y], 21); [x, y] = s;
    for (const q of sp.segs) {
      const p = R(q.p); if (!q.c1 && !q.c2) { ops([p[0] - x, p[1] - y], 5); [x, y] = p; continue; }
      const c1 = R(q.c1 || [x, y]), c2 = R(q.c2 || q.p); ops([c1[0] - x, c1[1] - y, c2[0] - c1[0], c2[1] - c1[1], p[0] - c2[0], p[1] - c2[1]], 8); [x, y] = p;
    }
  }
  if (first && adv !== priv.dflt) csNum(o, adv - priv.nominal); o.u8(14); return o.bytes();
}
function indexBytes(items) {
  const o = new Out(); o.u16(items.length); if (!items.length) return o.bytes();
  const total = items.reduce((n, x) => n + x.length, 1), os = total < 256 ? 1 : total < 65536 ? 2 : total < 1 << 24 ? 3 : 4; o.u8(os);
  let at = 1; const off = v => { for (let k = os - 1; k >= 0; k--) o.u8(Math.floor(v / 256 ** k)); };
  off(at); for (const x of items) { at += x.length; off(at); } for (const x of items) o.put(x); return o.bytes();
}
const int5 = v => [29, v >>> 24 & 255, v >>> 16 & 255, v >>> 8 & 255, v & 255];
function cffPatch(F, glyphs, names, ps) {                   // glyphs: Map(gid -> charstring bytes), new ones past the end; names: the new glyphs' names; ps: the font's new name
  const b = F.t['CFF '], C = F.C, N = C.count + names.length, strs = C.str.items.map(([a, z]) => b.subarray(a, z)), nStd = 391;
  let charset = null;
  if (names.length) {                                       // a charset that names every glyph, the new ones with strings of their own
    const cs = C.T.find(q => q[0] === 15)?.[1]?.[0] ?? 0, sid = [0]; if (cs === 1 || cs === 2) throw new FontError('cid');
    if (!cs) for (let g = 1; g < C.count; g++) sid.push(g);
    else { const f = b[cs]; let p = cs + 1; const v = dv(b); if (f === 0) for (let g = 1; g < C.count; g++, p += 2) sid.push(v.getUint16(p)); else while (sid.length < C.count) { const s = v.getUint16(p), k = f === 1 ? b[p + 2] : v.getUint16(p + 2); p += f === 1 ? 3 : 4; for (let i = 0; i <= k; i++) sid.push(s + i); } sid.length = C.count; }
    for (const nm of names) { sid.push(nStd + strs.length); strs.push(new TextEncoder().encode(nm)); }
    charset = new Out().u8(0).u16(...sid.slice(1)).bytes();
  }
  const items = []; for (let g = 0; g < N; g++) items.push(glyphs.get(g) || b.subarray(...C.cs.items[g]));
  const CS = indexBytes(items), rest = b.subarray(C.gs.end), head = ps ? Uint8Array.from([...b.subarray(0, b[2]), ...indexBytes([new TextEncoder().encode(ps)])]) : b.subarray(0, C.name.end);
  const top = d => { const o = new Out(); for (const [op, vals, a, z] of C.T) { if ([15, 16, 17, 18].includes(op) && !(op === 15 && vals[0] <= 2 && !charset) && !(op === 16 && vals[0] <= 1)) { for (const v of d(op, vals)) o.u8(...(typeof v === 'number' ? int5(v) : v)); o.u8(op); } else o.put(b.subarray(a, z)); } return o.bytes(); };
  const S = indexBytes(strs), G = b.subarray(C.str.end, C.gs.end), size = head.length + indexBytes([top((op) => op === 18 ? [0, 0] : [0])]).length + S.length + G.length, delta = size - C.gs.end;
  const end = size + rest.length, at = { cs: end + (charset ? charset.length : 0), set: end };
  const T2 = top((op, vals) => op === 15 ? [charset ? at.set : vals[0] + delta] : op === 16 ? [vals[0] + delta] : op === 17 ? [at.cs] : [vals[0], vals[1] + delta]);
  const o = new Out().put(head).put(indexBytes([T2])).put(S).put(G).put(rest); if (charset) o.put(charset); o.put(CS); return o.bytes();
}

function cmapBytes(F, more) {                               // the old subtables for other systems, and two new ones that know every code
  const all = new Map([...F.cmap, ...more]), codes = [...all.keys()].sort((a, b) => a - b), bmp = codes.filter(u => u < 0xFFFF), seg = [];
  for (const u of bmp) { const s = seg.at(-1); if (s && s[1] === u - 1 && all.get(u) - u === s[2]) s[1] = u; else seg.push([u, u, all.get(u) - u]); }
  seg.push([0xFFFF, 0xFFFF, 1]); const n = seg.length, p = 2 ** Math.floor(Math.log2(n)) * 2;
  const f4 = new Out().u16(4, 16 + n * 8, 0, n * 2, p, Math.log2(p / 2), n * 2 - p, ...seg.map(s => s[1]), 0, ...seg.map(s => s[0]), ...seg.map(s => s[2]), ...seg.map(() => 0));
  const grp = []; for (const u of codes) { const g = grp.at(-1); if (g && g[1] === u - 1 && all.get(u) - u === g[2] - g[0]) g[1] = u; else grp.push([u, u, all.get(u)]); }
  const f12 = new Out().u16(12, 0).u32(16 + grp.length * 12, 0, grp.length); for (const g of grp) f12.u32(...g);
  const v = dv(F.t.cmap), keep = [];
  for (let i = 0, k = v.getUint16(2); i < k; i++) {
    const pl = v.getUint16(4 + i * 8), e = v.getUint16(6 + i * 8), off = v.getUint32(8 + i * 8), f = v.getUint16(off); if ((pl === 0 && f !== 14) || (pl === 3 && (e === 1 || e === 10))) continue;
    const len = f === 14 || f >= 8 ? v.getUint32(off + (f === 14 ? 2 : 4)) : v.getUint16(off + 2); keep.push([pl, e, F.t.cmap.subarray(off, off + len)]);
  }
  const A = f4.bytes(), B = f12.bytes(), recs = [[0, 3, A], [0, 4, B], [3, 1, A], [3, 10, B], ...keep].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const o = new Out().u16(0, recs.length), body = new Out(); let at = 4 + recs.length * 8; const where = new Map();
  for (const [pl, e, t] of recs) { const x = t; if (!where.has(x)) { where.set(x, at); body.put(x).pad(4); at = 4 + recs.length * 8 + body.n; } o.u16(pl, e).u32(where.get(x)); }
  return o.put(body.a).bytes();
}
// New rules after the font's own, each subtable behind an extension so no offset overflows. lookups(n) gets the count the font has, so a new rule can call another new one:
// -> [{tag: feature to join or null, type, subs: [subtable bytes]}]. GSUB and GPOS share this layout; ext is 7 or 9.
function hasFeature(t, tag) { const v = dv(t), fl = v.getUint16(6); for (let i = 0, n = v.getUint16(fl); i < n; i++) if (tagAt(t, fl + 2 + i * 6) === tag) return true; return false; }
function layoutBytes(t, lookups, ext) {
  const v = dv(t), ver = v.getUint32(0), hl = ver === 0x10001 ? 14 : 10, sl = v.getUint16(4), fl = v.getUint16(6), ll = v.getUint16(8), nl = v.getUint16(ll), added = lookups(nl);
  const feats = []; for (let i = 0, n = v.getUint16(fl); i < n; i++) { const tag = tagAt(t, fl + 2 + i * 6), ft = fl + v.getUint16(fl + 6 + i * 6), idx = []; for (let k = 0, m = v.getUint16(ft + 2); k < m; k++) idx.push(v.getUint16(ft + 4 + k * 2)); feats.push({ tag, ft, params: v.getUint16(ft), idx }); }
  added.forEach((a, k) => { for (const f of feats) if (a.tag && f.tag === a.tag) f.idx.push(nl + k); });
  const size = a => 6 + a.subs.length * 10, LLsize = 2 + (nl + added.length) * 2, FLsize = 2 + feats.length * 6 + feats.reduce((n, f) => n + 4 + f.idx.length * 2, 0), LKsize = added.reduce((n, a) => n + size(a), 0);
  const shift = LLsize + FLsize + LKsize;                // the old table, after its header, moves on by this much
  const o = new Out(), newLL = hl, newFL = newLL + LLsize, newLK = newFL + FLsize, old = x => x + shift;
  if (old(sl) > 65535) throw new FontError('big'); o.u16(1, ver === 0x10001 ? 1 : 0, old(sl), newFL, newLL); if (ver === 0x10001) o.u32(v.getUint32(10) ? v.getUint32(10) + shift : 0);
  o.u16(nl + added.length); for (let i = 0; i < nl; i++) { const x = old(ll + v.getUint16(ll + 2 + i * 2)) - newLL; if (x > 65535) throw new FontError('big'); o.u16(x); }
  let lk = newLK; for (const a of added) { o.u16(lk - newLL); lk += size(a); }
  o.u16(feats.length); let at = 2 + feats.length * 6; for (const f of feats) { o.tag(f.tag).u16(at); at += 4 + f.idx.length * 2; }
  for (const f of feats) { const pos = o.n; o.u16(f.params ? old(f.ft + f.params) - pos : 0, f.idx.length, ...f.idx); if (f.params && old(f.ft + f.params) - pos > 65535) throw new FontError('big'); }
  const tail = new Out(), end = old(t.length);
  for (const a of added) { const n = a.subs.length, here = o.n; o.u16(ext, 0, n); for (let j = 0; j < n; j++) o.u16(6 + n * 2 + j * 8); for (let j = 0; j < n; j++) { const e = here + 6 + n * 2 + j * 8; o.u16(1, a.type).u32(end + tail.n - e); tail.put(a.subs[j]).pad(2); } }
  o.put(t.subarray(hl)); o.put(tail.a); return o.bytes();
}
const cover = gs => new Out().u16(1, gs.length, ...gs).bytes(), sorted = l => [...new Set(l)].sort((a, b) => a - b);
function singleSub(m) { const keys = sorted(m.keys()); return new Out().u16(2, 6 + keys.length * 2, keys.length, ...keys.map(g => m.get(g))).put(cover(keys)).bytes(); }
// A mark the person moved: after the font's own placing, nudged by dx, dy, but only after one of the bases named. Each nudge is a single adjustment; a chained rule calls it.
const nudge = (mark, dx, dy) => new Out().u16(1, 10, 3, r(dx), r(dy)).put(cover(sorted([mark].flat()))).bytes();
function chain(bases, mark, call, via) { const b = cover(sorted(bases)), m = cover(sorted([mark].flat())), v = via ? cover(sorted(via)) : new Uint8Array(0), h = via ? 20 : 18; return new Out().u16(3, ...(via ? [2, h + b.length + m.length] : [1]), h, 1, h + b.length, 0, 1, 0, call).put(b).put(m).put(v).bytes(); }
export const psName = family => { const s = family.replace(/[^A-Za-z0-9]/g, '').slice(0, 40); return (/Yadawi$/.test(s) ? s : s + 'Yadawi') + '-Regular'; };      // never the original's own name
function nameBytes(t, family, info) {
  const ps = psName(family), set = { ...info, 1: family, 3: ps + '-' + Date.now().toString(36), 4: family, 6: ps }, recs = [];
  if (t) { const v = dv(t), s = v.getUint16(4); for (let i = 0, n = v.getUint16(2); i < n; i++) { const o = 6 + i * 12, id = v.getUint16(o + 6); if (id in set || id === 16 || id === 17) continue; const len = v.getUint16(o + 8), at = s + v.getUint16(o + 10); recs.push([v.getUint16(o), v.getUint16(o + 2), v.getUint16(o + 4), id, t.subarray(at, at + len)]); } }
  for (const [id, s] of Object.entries(set)) { const x = new Out(); for (let i = 0; i < s.length; i++) x.u16(s.charCodeAt(i)); recs.push([3, 1, 0x409, +id, x.bytes()]); }
  recs.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]);
  const o = new Out().u16(0, recs.length, 6 + recs.length * 12), str = new Out(); for (const [p, e, l, id, x] of recs) { o.u16(p, e, l, id, x.length, str.n); str.put(x); } return o.put(str.a).bytes();
}
function postBytes(t, n, names) {                           // version 2 lists a name for every glyph: the new ones are added
  const v = dv(t); if (v.getUint32(0) !== 0x20000) { const o = new Out().put(t.subarray(0, 32)); o.a[0] = 0; o.a[1] = 3; o.a[2] = o.a[3] = 0; return o.bytes(); }
  const old = v.getUint16(32), idx = []; for (let i = 0; i < old; i++) idx.push(v.getUint16(34 + i * 2)); let k = 0; const strs = t.subarray(34 + old * 2); for (let p = 0; p < strs.length; p += strs[p] + 1) k++;
  const o = new Out().put(t.subarray(0, 32)).u16(n, ...idx, ...names.map((_, i) => 258 + k + i)).put(strs); for (const s of names) o.u8(s.length).tag(s); return o.bytes();
}
const sum = b => { let s = 0; for (let i = 0; i < b.length; i += 4) s = (s + ((b[i] << 24) | (b[i + 1] << 16) | ((b[i + 2] || 0) << 8) | (b[i + 3] || 0))) >>> 0; return s; };

/** The font again, with edits: Map(gid -> {subs, adv}); adds: [{subs, adv, name}] after the last glyph; cmap: Map(code -> gid) to add;
 *  forms: {init, medi, fina: Map(gid -> gid)} for new rules; marks: [{bases, mark, dx, dy, via}] marks (one or a list) moved after those bases, or after them and a mark of via, in font units; family: the new name; info: { name id: text } to write over the font's own. Untouched tables keep their bytes. */
export function patchFont(F, { edits = new Map(), adds = [], cmap: more = new Map(), forms = {}, marks = [], family = '', info = {} } = {}) {
  const t = { ...F.t }, N = F.n + adds.length, all = new Map([...edits, ...adds.map((a, i) => [F.n + i, a])]), names = adds.map((a, i) => a.name || 'glyph' + (F.n + i));
  const box = new Map(); for (const [g, a] of all) box.set(g, F.cff ? boxOf(toQuad(a.subs)) : null);
  const contours = new Map(); if (!F.cff) for (const [g, a] of all) { const cs = toQuad(a.subs); contours.set(g, cs); box.set(g, boxOf(cs)); }
  if (all.size) {
    const hm = new Out(); let maxAdv = 0, minL = 32767, minR = 32767, ext = -32768;
    for (let g = 0; g < N; g++) {
      const e = all.get(g), a = e ? r(e.adv) : F.adv(g), l = e ? box.get(g)[0] : F.lsb(g); hm.u16(a, l); maxAdv = Math.max(maxAdv, a);
      if (e) { const b = box.get(g); minL = Math.min(minL, b[0]); minR = Math.min(minR, a - b[2]); ext = Math.max(ext, b[2]); }
    }
    t.hmtx = hm.bytes(); const hh = Uint8Array.from(F.t.hhea), hv = dv(hh); hv.setUint16(34, N); hv.setUint16(10, Math.max(hv.getUint16(10), maxAdv));
    hv.setInt16(12, Math.min(hv.getInt16(12), minL)); hv.setInt16(14, Math.min(hv.getInt16(14), minR)); hv.setInt16(16, Math.max(hv.getInt16(16), ext)); t.hhea = hh;
    const mp = Uint8Array.from(F.t.maxp), mv = dv(mp); mv.setUint16(4, N);
    const hd = Uint8Array.from(F.t.head), dh = dv(hd); for (const b of box.values()) { if (b[0] > b[2] || (!b[0] && !b[2] && !b[1] && !b[3])) continue; dh.setInt16(36, Math.min(dh.getInt16(36), b[0])); dh.setInt16(38, Math.min(dh.getInt16(38), b[1])); dh.setInt16(40, Math.max(dh.getInt16(40), b[2])); dh.setInt16(42, Math.max(dh.getInt16(42), b[3])); }
    if (F.cff) { const cs = new Map(); for (const [g, a] of all) cs.set(g, charstring(a.subs, r(a.adv), F.C.priv)); t['CFF '] = cffPatch(F, cs, names, family && psName(family)); }
    else {
      const lc = dv(F.t.loca), long = dh.getInt16(50) === 1, at = i => long ? lc.getUint32(i * 4) : lc.getUint16(i * 2) * 2, gl = new Out(), loca = new Out();
      for (let i = 0; i < N; i++) { loca.u32(gl.n); const cs = contours.get(i); if (cs) { gl.put(glyfBytes(cs)); if (mv.byteLength >= 10) { mv.setUint16(6, Math.max(mv.getUint16(6), cs.flat().length)); mv.setUint16(8, Math.max(mv.getUint16(8), cs.length)); } } else gl.put(F.t.glyf.subarray(at(i), at(i + 1))); gl.pad(4); }
      loca.u32(gl.n); t.glyf = gl.bytes(); t.loca = loca.bytes(); dh.setInt16(50, 1);
      for (const k of ['hdmx', 'LTSH', 'VDMX']) delete t[k];
      if (t.post && adds.length) t.post = postBytes(F.t.post, N, names);
    }
    t.maxp = mp; t.head = hd; delete t.DSIG;
  }
  if (more.size) t.cmap = cmapBytes(F, more);
  const rules = ['init', 'medi', 'fina'].filter(k => forms[k]?.size); if (F.t.GSUB && rules.length) t.GSUB = layoutBytes(F.t.GSUB, () => rules.map(k => ({ tag: k, type: 1, subs: [singleSub(forms[k])] })), 7);
  const pos = marks.filter(q => q.bases.length && (q.dx || q.dy)), tag = F.t.GPOS && ['mark', 'kern', 'dist'].find(k => hasFeature(F.t.GPOS, k));
  if (pos.length && tag) t.GPOS = layoutBytes(F.t.GPOS, n => [{ tag, type: 8, subs: pos.map((q, i) => chain(q.bases, q.mark, n + 1 + i, q.via)) }, ...pos.map(q => ({ tag: null, type: 1, subs: [nudge(q.mark, q.dx, q.dy)] }))], 9);
  if (family) { t.name = nameBytes(F.t.name, family, info); if (info[5]) { t.head = Uint8Array.from(t.head); dv(t.head).setUint32(4, revision(info)); } delete t.DSIG; if (F.cff && !all.size) t['CFF '] = cffPatch(F, new Map(), [], psName(family)); }      // a signature no longer holds once anything changed
  return assemble(F, t);
}
function assemble(F, t) {
  const tags = Object.keys(t).sort(), n = tags.length, p = 2 ** Math.floor(Math.log2(n)), o = new Out();
  const hd = Uint8Array.from(t.head); dv(hd).setUint32(8, 0); t.head = hd;
  o.u32(F.cff ? 0x4F54544F : 0x10000).u16(n, p * 16, Math.log2(p), n * 16 - p * 16); let at = 12 + n * 16;
  for (const k of tags) { o.tag(k).u32(sum(t[k]), at, t[k].length); at += (t[k].length + 3) & ~3; }
  for (const k of tags) o.put(t[k]).pad(4);
  const b = o.bytes(), h = 12 + n * 16 + tags.slice(0, tags.indexOf('head')).reduce((s, k) => s + ((t[k].length + 3) & ~3), 0); dv(b).setUint32(h + 8, (0xB1B0AFBA - sum(b)) >>> 0); return b;
}
