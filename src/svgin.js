// Shapes copied from a vector program (Illustrator, Inkscape, Figma, Affinity…) arrive as SVG text. Every path, rect, circle,
// ellipse, line, polyline and polygon becomes a piece of the drawing with its own points, so it can be edited like one drawn here.
// Filled outlines become shapes; lines with only a stroke become pen strokes as wide as the stroke.
import { curve } from './simplify.js';

/** Does the text look like SVG, or like bare path data such as "M10 10 L20 20"? */
export const looksSvg = t => !!t && (/<svg[\s>]/i.test(t) || /^\s*[Mm]\s*[-+.\d][-+.\deE\s,MmLlHhVvCcSsQqTtAaZz]*$/.test(t));

/** Path data -> subpaths: { s: [x, y], segs: [{ c1, c2, p }], closed }. c1 and c2 are null on straight segments. */
export function parseD(d) {
  const out = [], n = d.length; let i = 0, cmd = '', x = 0, y = 0, sp = null, lc = null, lq = null;
  const ws = () => { while (i < n && /[\s,]/.test(d[i])) i++; };
  const more = () => { ws(); return i < n && /[-+.\d]/.test(d[i]); };
  const num = () => { ws(); const m = /^[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/.exec(d.slice(i, i + 48)); if (!m) throw new Error('number'); i += m[0].length; return +m[0]; };
  const flag = () => { ws(); const c = d[i++]; if (c !== '0' && c !== '1') throw new Error('flag'); return +c; };
  const open = () => { if (!sp) { sp = { s: [x, y], segs: [], closed: 0 }; out.push(sp); } };
  const line = (X, Y) => { open(); sp.segs.push({ c1: null, c2: null, p: [X, Y] }); x = X; y = Y; };
  const cubic = (c1, c2, X, Y) => { open(); sp.segs.push({ c1, c2, p: [X, Y] }); x = X; y = Y; };
  try {
    while (true) {
      ws(); if (i >= n) break;
      if (/[a-zA-Z]/.test(d[i])) cmd = d[i++]; else if (!cmd) break;
      const r = cmd === cmd.toLowerCase(), ox = r ? x : 0, oy = r ? y : 0, C = cmd.toUpperCase(); let kept = null, keptQ = null;
      if (C === 'Z') { if (sp) { sp.closed = 1; x = sp.s[0]; y = sp.s[1]; } sp = null; lc = lq = null; continue; }
      do {
        if (C === 'M') { const X = ox + num(), Y = oy + num(); x = X; y = Y; sp = { s: [x, y], segs: [], closed: 0 }; out.push(sp); cmd = r ? 'l' : 'L'; break; }
        else if (C === 'L') line((r ? x : 0) + num(), (r ? y : 0) + num());
        else if (C === 'H') line((r ? x : 0) + num(), y);
        else if (C === 'V') line(x, (r ? y : 0) + num());
        else if (C === 'C') { const bx = r ? x : 0, by = r ? y : 0, c1 = [bx + num(), by + num()], c2 = [bx + num(), by + num()]; cubic(c1, c2, bx + num(), by + num()); kept = c2; }
        else if (C === 'S') { const bx = r ? x : 0, by = r ? y : 0, c1 = (kept || lc) ? [2 * x - (kept || lc)[0], 2 * y - (kept || lc)[1]] : [x, y], c2 = [bx + num(), by + num()]; cubic(c1, c2, bx + num(), by + num()); kept = c2; }
        else if (C === 'Q' || C === 'T') {
          const bx = r ? x : 0, by = r ? y : 0, prev = keptQ || lq, q = C === 'Q' ? [bx + num(), by + num()] : prev ? [2 * x - prev[0], 2 * y - prev[1]] : [x, y], X = bx + num(), Y = by + num();
          cubic([x + 2 / 3 * (q[0] - x), y + 2 / 3 * (q[1] - y)], [X + 2 / 3 * (q[0] - X), Y + 2 / 3 * (q[1] - Y)], X, Y); keptQ = q;
        } else if (C === 'A') {
          const rx = num(), ry = num(), rot = num(), large = flag(), sweep = flag(), X = (r ? x : 0) + num(), Y = (r ? y : 0) + num();
          const l = arc(x, y, rx, ry, rot, large, sweep, X, Y); if (!l.length) line(X, Y); else for (const c of l) cubic(c[0], c[1], c[2][0], c[2][1]);
        } else throw new Error('command ' + cmd);
        if (C !== 'C' && C !== 'S') kept = null; if (C !== 'Q' && C !== 'T') keptQ = null;
      } while (more());
      lc = kept; lq = keptQ;
    }
  } catch { /* keep what was read before the fault */ }
  return out.filter(s => s.segs.length);
}

// SVG arc as cubic pieces [[c1, c2, end], …], after the SVG spec's endpoint-to-centre conversion
function arc(x1, y1, rx, ry, deg, large, sweep, x2, y2) {
  rx = Math.abs(rx); ry = Math.abs(ry); if (!rx || !ry || (x1 === x2 && y1 === y2)) return [];
  const f = deg * Math.PI / 180, cs = Math.cos(f), sn = Math.sin(f), dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, xp = cs * dx + sn * dy, yp = -sn * dx + cs * dy;
  const L = xp * xp / (rx * rx) + yp * yp / (ry * ry); if (L > 1) { rx *= Math.sqrt(L); ry *= Math.sqrt(L); }
  let k = Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp) / (rx * rx * yp * yp + ry * ry * xp * xp))); if (large === sweep) k = -k;
  const cxp = k * rx * yp / ry, cyp = -k * ry * xp / rx, cx = cs * cxp - sn * cyp + (x1 + x2) / 2, cy = sn * cxp + cs * cyp + (y1 + y2) / 2;
  const ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = ang(1, 0, (xp - cxp) / rx, (yp - cyp) / ry); let dt = ang((xp - cxp) / rx, (yp - cyp) / ry, (-xp - cxp) / rx, (-yp - cyp) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI; else if (sweep && dt < 0) dt += 2 * Math.PI;
  const m = Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9), h = dt / m, a = 4 / 3 * Math.tan(h / 4), at = t => [cx + rx * Math.cos(t) * cs - ry * Math.sin(t) * sn, cy + rx * Math.cos(t) * sn + ry * Math.sin(t) * cs];
  const dv = t => [-rx * Math.sin(t) * cs - ry * Math.cos(t) * sn, -rx * Math.sin(t) * sn + ry * Math.cos(t) * cs], out = [];
  for (let j = 0; j < m; j++) { const s = t1 + j * h, e = s + h, p0 = at(s), p1 = at(e), d0 = dv(s), d1 = dv(e); out.push([[p0[0] + a * d0[0], p0[1] + a * d0[1]], [p1[0] - a * d1[0], p1[1] - a * d1[1]], p1]); }
  return out;
}

const K = .5522847498;
function ellipseD(cx, cy, rx, ry) { const a = rx * K, b = ry * K; return `M${cx + rx} ${cy}C${cx + rx} ${cy + b} ${cx + a} ${cy + ry} ${cx} ${cy + ry}C${cx - a} ${cy + ry} ${cx - rx} ${cy + b} ${cx - rx} ${cy}C${cx - rx} ${cy - b} ${cx - a} ${cy - ry} ${cx} ${cy - ry}C${cx + a} ${cy - ry} ${cx + rx} ${cy - b} ${cx + rx} ${cy}Z`; }
function dOf(el) {                                          // any basic shape as path data
  const v = k => parseFloat(el.getAttribute(k)) || 0, t = el.tagName.toLowerCase();
  if (t === 'path') return el.getAttribute('d') || '';
  if (t === 'circle') return ellipseD(v('cx'), v('cy'), v('r'), v('r'));
  if (t === 'ellipse') return ellipseD(v('cx'), v('cy'), v('rx'), v('ry'));
  if (t === 'line') return `M${v('x1')} ${v('y1')}L${v('x2')} ${v('y2')}`;
  if (t === 'polyline' || t === 'polygon') { const p = (el.getAttribute('points') || '').trim(); return p ? 'M' + p + (t === 'polygon' ? 'Z' : '') : ''; }
  if (t === 'rect') {
    const x = v('x'), y = v('y'), w = v('width'), h = v('height'); let rx = el.hasAttribute('rx') ? v('rx') : v('ry'), ry = el.hasAttribute('ry') ? v('ry') : rx; rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
    if (!rx || !ry) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`; const a = rx * K, b = ry * K;
    return `M${x + rx} ${y}H${x + w - rx}C${x + w - rx + a} ${y} ${x + w} ${y + ry - b} ${x + w} ${y + ry}V${y + h - ry}C${x + w} ${y + h - ry + b} ${x + w - rx + a} ${y + h} ${x + w - rx} ${y + h}H${x + rx}C${x + rx - a} ${y + h} ${x} ${y + h - ry + b} ${x} ${y + h - ry}V${y + ry}C${x} ${y + ry - b} ${x + rx - a} ${y} ${x + rx} ${y}Z`;
  }
  return '';
}

const white = c => /^rgba?\(\s*255,\s*255,\s*255/.test(c) || /^#fff(fff)?$/i.test(c) || c === 'white';
/** SVG text -> { els: [{ subs, fill, sw }], text: number of <text> elements left as letters } in the SVG's own units */
export function readSvg(src) {
  let t = src.trim(); if (!/<svg[\s>]/i.test(t)) t = `<svg xmlns="http://www.w3.org/2000/svg"><path d="${t.replace(/"/g, '')}"/></svg>`;
  else { const a = t.search(/<svg[\s>]/i), b = t.lastIndexOf('</svg>'); t = t.slice(a, b < 0 ? undefined : b + 6); }
  let doc = new DOMParser().parseFromString(t, 'image/svg+xml');
  if (doc.querySelector('parsererror')) doc = new DOMParser().parseFromString(t, 'text/html');
  const root = doc.querySelector('svg'); if (!root) return { els: [], text: 0 };
  for (const s of root.querySelectorAll('script, foreignObject')) s.remove();
  // laid out off screen, so the browser works out styles, classes and transforms the way the program meant them
  const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:-10000px;top:0;width:1000px;height:1000px;opacity:0;pointer-events:none;overflow:hidden;contain:strict';
  const svg = document.importNode(root, true); host.append(svg); document.body.append(host);
  const els = [];
  try {
    for (const el of svg.querySelectorAll('path, rect, circle, ellipse, line, polyline, polygon')) {
      if (el.closest('defs, clipPath, mask, symbol, marker, pattern')) continue; const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue;
      const fill = cs.fill !== 'none' && +cs.fillOpacity !== 0 && !white(cs.fill), sw = parseFloat(cs.strokeWidth) || 0, stroke = cs.stroke !== 'none' && sw > 0 && +cs.strokeOpacity !== 0 && !white(cs.stroke); if (!fill && !stroke) continue;
      const m = el.getCTM() || { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }, at = p => p && [m.a * p[0] + m.c * p[1] + m.e, m.b * p[0] + m.d * p[1] + m.f];
      const subs = parseD(dOf(el)).map(s => ({ s: at(s.s), closed: s.closed || (fill && !stroke ? 1 : 0), segs: s.segs.map(q => ({ c1: at(q.c1), c2: at(q.c2), p: at(q.p) })) })); if (!subs.length) continue;
      els.push({ subs, fill, sw: stroke && !fill ? sw * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) : 0 });
    }
    return { els, text: svg.querySelectorAll('text').length };
  } finally { host.remove(); }
}

const bz = (a, s, t) => { const c1 = s.c1 || a, c2 = s.c2 || s.p, m = 1 - t; return [0, 1].map(k => m * m * m * a[k] + 3 * m * m * t * c1[k] + 3 * m * t * t * c2[k] + t * t * t * s.p[k]); };
/** [x0, y0, x1, y1] of subpaths, measured on the curves rather than their handles */
export function boxOfSubs(subs) {
  let b = [1e9, 1e9, -1e9, -1e9]; const add = p => { b = [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])]; };
  for (const sp of subs) { let a = sp.s; add(a); for (const s of sp.segs) { if (s.c1 || s.c2) for (let k = 1; k < 8; k++) add(bz(a, s, k / 8)); add(s.p); a = s.p; } }
  return b;
}

// subpath -> nodes [x, y, f, corner, inX, inY, outX, outY] with handles relative to their point
function nodes(sp, closed) {
  const eq = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-4, N = [[...sp.s, 1, 1, null, null, null, null]];
  for (const s of sp.segs) {
    const a = N.at(-1); if (eq(a, s.p) && (!s.c1 || eq(s.c1, a)) && (!s.c2 || eq(s.c2, a))) continue;
    if (s.c1) { a[6] = s.c1[0] - a[0]; a[7] = s.c1[1] - a[1]; }
    N.push([...s.p, 1, 1, s.c2 ? s.c2[0] - s.p[0] : null, s.c2 ? s.c2[1] - s.p[1] : null, null, null]);
  }
  if (closed && N.length > 2 && eq(N[0], N.at(-1))) { const z = N.pop(); N[0][4] = z[4]; N[0][5] = z[5]; }
  for (const q of N) if (q[4] != null && q[6] != null) {      // handles in one line through the point make it smooth
    const a = Math.hypot(q[4], q[5]), b = Math.hypot(q[6], q[7]); if (a > 1e-3 && b > 1e-3 && Math.abs(q[4] * q[7] - q[5] * q[6]) / (a * b) < .035 && q[4] * q[6] + q[5] * q[7] < 0) q[3] = 0;
  }
  if (closed) N.push([...N[0]]);
  return N;
}

/** the pieces of the SVG, scaled by k and shifted by dx, dy into sheet points */
export function svgItems(els, k, dx, dy, nl, penWidth) {
  const map = p => p && [+(p[0] * k + dx).toFixed(2), +(p[1] * k + dy).toFixed(2)], out = [];
  for (const e of els) {
    const subs = e.subs.map(s => ({ ...s, s: map(s.s), segs: s.segs.map(q => ({ c1: map(q.c1), c2: map(q.c2), p: map(q.p) })) }));
    if (e.fill) { const loops = subs.map(s => nodes(s, true)).filter(N => N.length > 3).map(N => ({ closed: 1, p: curve(N, true), nodes: N, nl })); if (loops.length) out.push({ m: 'shape', loops }); }
    else for (const s of subs) { const N = nodes(s, s.closed); if (N.length > 1) { const w = +(e.sw * k).toFixed(1); out.push({ m: 'pen', w: w >= 1.5 && w <= 40 ? w : penWidth, p: curve(N), nodes: N, nl }); } }   // a hairline after scaling takes the board's pen width
  }
  return out;
}
