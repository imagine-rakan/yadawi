// Hold still at the end of a stroke and the hand-drawn shape becomes the exact one: a line, an ellipse, a rectangle, a triangle,
// an arc, a bowl or, when it is none of these, the same curve without its tremor.
import { thin } from './simplify.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), sum = (l, f) => l.reduce((n, v, i) => n + f(v, i), 0);
function evenly(P, n) {
  const c = [0]; for (let i = 1; i < P.length; i++) c.push(c[i - 1] + dist(P[i], P[i - 1])); const L = c.at(-1), out = []; let k = 1;
  for (let i = 0; i < n; i++) { const d = L * i / (n - 1); while (k < P.length - 1 && c[k] < d) k++; const t = (d - c[k - 1]) / (c[k] - c[k - 1] || 1); out.push([P[k - 1][0] + (P[k][0] - P[k - 1][0]) * t, P[k - 1][1] + (P[k][1] - P[k - 1][1]) * t]); }
  return [out, L];
}
const toLine = (p, a, b) => { const x = b[0] - a[0], y = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1))); return Math.hypot(p[0] - a[0] - x * t, p[1] - a[1] - y * t); };
const toPoly = (p, V, ring) => { let d = 1e9; for (let i = 0; i < V.length - (ring ? 0 : 1); i++) d = Math.min(d, toLine(p, V[i], V[(i + 1) % V.length])); return d; };
const spread = l => [sum(l, v => v) / l.length, l.slice().sort((a, b) => a - b)[Math.floor(l.length * .95)]];       // mean, and nearly the largest
function corners(P, tol) {                                  // the few points a line of straight sides needs
  let k = 0, far = 0; for (let i = 1; i < P.length - 1; i++) { const d = toLine(P[i], P[0], P.at(-1)); if (d > far) { far = d; k = i; } }
  return far < tol ? [P[0], P.at(-1)] : [...corners(P.slice(0, k + 1), tol).slice(0, -1), ...corners(P.slice(k), tol)];
}
const DEG = Math.PI / 180, near = (a, step, tol) => { const r = Math.round(a / step) * step; return Math.abs(a - r) <= tol ? r : a; };
const corner = p => [p[0], p[1], 1, 1, null, null, null, null];
/** an arc of an ellipse with axes a, b turned by t, from angle u over the sweep w, as curve nodes */
function arc([x, y], a, b, t, u, w) {
  const n = Math.max(1, Math.ceil(Math.abs(w) / (Math.PI / 2) - 1e-6)), h = w / n, k = 4 / 3 * Math.tan(h / 4), c = Math.cos(t), s = Math.sin(t), N = [];
  for (let i = 0; i <= n; i++) { const q = u + h * i, px = a * Math.cos(q), py = b * Math.sin(q), dx = -a * Math.sin(q) * k, dy = b * Math.cos(q) * k, H = [dx * c - dy * s, dx * s + dy * c]; N.push([x + px * c - py * s, y + px * s + py * c, 1, 0, ...(i ? [-H[0], -H[1]] : [null, null]), ...(i < n ? H : [null, null])]); }
  return N;
}

function ring(P, size) {
  const n = P.length; let A = 0, cx = 0, cy = 0; P.forEach((p, i) => { const q = P[(i + 1) % n], k = p[0] * q[1] - q[0] * p[1]; A += k; cx += (p[0] + q[0]) * k; cy += (p[1] + q[1]) * k; }); cx /= 3 * A; cy /= 3 * A; const dir = Math.sign(A) || 1;
  let xx = 0, yy = 0, xy = 0; P.forEach((p, i) => { const q = P[(i + 1) % n], a = [p[0] - cx, p[1] - cy], b = [q[0] - cx, q[1] - cy], k = a[0] * b[1] - b[0] * a[1]; xx += k * (a[0] ** 2 + a[0] * b[0] + b[0] ** 2); yy += k * (a[1] ** 2 + a[1] * b[1] + b[1] ** 2); xy += k * (a[0] * b[1] + 2 * a[0] * a[1] + 2 * b[0] * b[1] + b[0] * a[1]) / 2; });
  xx /= 6 * A; yy /= 6 * A; xy /= 6 * A; let t = Math.atan2(2 * xy, xx - yy) / 2; const m = (xx + yy) / 2, r = Math.hypot((xx - yy) / 2, xy); let a = 2 * Math.sqrt(m + r), b = 2 * Math.sqrt(Math.max(0, m - r));
  if (a < b * 1.12) { t = 0; a = 2 * Math.sqrt(xx); b = 2 * Math.sqrt(yy); } t = near(t, Math.PI / 2, 9 * DEG);
  const c = Math.cos(t), s = Math.sin(t), round = spread(P.map(p => { const x = (p[0] - cx) * c + (p[1] - cy) * s, y = (p[1] - cy) * c - (p[0] - cx) * s, l = Math.hypot(x / a, y / b); return Math.abs(l - 1) * Math.hypot(x, y) / (l || 1); }))[0] / size;
  const first = [(P[0][0] - cx) * c + (P[0][1] - cy) * s, (P[0][1] - cy) * c - (P[0][0] - cx) * s], from = Math.atan2(first[1] / b, first[0] / a);
  // straight sides: split at the point farthest from the start, then drop corners that hardly turn
  let best = null; for (const tol of [.07, .1, .13]) {
    let k = 0; P.forEach((p, i) => { if (dist(p, P[0]) > dist(P[k], P[0])) k = i; }); let V = [...corners(P.slice(0, k + 1), tol * size).slice(0, -1), ...corners([...P.slice(k), P[0]], tol * size).slice(0, -1)];
    for (let go = true; go && V.length > 3;) { go = false; for (let i = 0; i < V.length; i++) { const u = V[(i + V.length - 1) % V.length], v = V[i], w = V[(i + 1) % V.length], d = Math.atan2(w[1] - v[1], w[0] - v[0]) - Math.atan2(v[1] - u[1], v[0] - u[0]); if (Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) < 28 * DEG || dist(v, w) < size * .12) { V.splice(i, 1); go = true; break; } } }
    if (V.length < 3 || V.length > 6) continue; const off = spread(P.map(p => toPoly(p, V, true)))[0] / size, cost = off + V.length * .002; if (!best || cost < best.cost) best = { V: refine(P, V), off, cost };
  }
  if (best && best.off < .04 && best.cost < round * (best.V.length < 5 ? .85 : .7)) return poly(best.V);
  return { kind: 'ellipse', c: [cx, cy], nodes: even => { const q = Math.sqrt(a * b); return arc([cx, cy], even ? q : a, even ? q : b, t, from, dir * 2 * Math.PI); } };
}
function refine(P, V) {                                     // each side becomes the best line through its own points, and the corners are where sides meet
  const n = V.length, L = V.map((v, i) => { const w = V[(i + 1) % n], l = dist(v, w), own = P.filter(p => toPoly(p, V, true) === toLine(p, v, w) && dist(p, v) > l * .15 && dist(p, w) > l * .15); if (own.length < 3) return [v, w]; const x = sum(own, p => p[0]) / own.length, y = sum(own, p => p[1]) / own.length, t = Math.atan2(2 * sum(own, p => (p[0] - x) * (p[1] - y)), sum(own, p => (p[0] - x) ** 2 - (p[1] - y) ** 2)) / 2; return [[x, y], [x + Math.cos(t), y + Math.sin(t)]]; });
  const out = L.map((b, i) => { const a = L[(i + n - 1) % n], d = (a[1][0] - a[0][0]) * (b[1][1] - b[0][1]) - (a[1][1] - a[0][1]) * (b[1][0] - b[0][0]), t = ((b[0][0] - a[0][0]) * (b[1][1] - b[0][1]) - (b[0][1] - a[0][1]) * (b[1][0] - b[0][0])) / d; return [a[0][0] + (a[1][0] - a[0][0]) * t, a[0][1] + (a[1][1] - a[0][1]) * t]; });
  return out.every((p, i) => Number.isFinite(p[0] + p[1]) && dist(p, V[i]) < dist(V[0], V[1 % n]) * .5 + 3) ? out : V;
}
function poly(V) {
  const n = V.length, c = [sum(V, p => p[0]) / n, sum(V, p => p[1]) / n], close = l => [...l, l[0]].map(corner), side = i => [V[(i + 1) % n][0] - V[i][0], V[(i + 1) % n][1] - V[i][1]], dir = Math.sign(side(0)[0] * side(1)[1] - side(0)[1] * side(1)[0]) || 1;
  const square = n === 4 && V.every((_, i) => { const a = side(i), b = side((i + 1) % 4); return Math.abs(a[0] * b[0] + a[1] * b[1]) < .34 * Math.hypot(...a) * Math.hypot(...b); });
  if (square) {                                             // four right angles
    let t = Math.atan2(sum([0, 1, 2, 3], i => Math.sin(4 * Math.atan2(side(i)[1], side(i)[0])) * Math.hypot(...side(i))), sum([0, 1, 2, 3], i => Math.cos(4 * Math.atan2(side(i)[1], side(i)[0])) * Math.hypot(...side(i)))) / 4; t = near(t, Math.PI / 4, 8 * DEG);
    const at = p => [(p[0] - c[0]) * Math.cos(t) + (p[1] - c[1]) * Math.sin(t), (p[1] - c[1]) * Math.cos(t) - (p[0] - c[0]) * Math.sin(t)], R = V.map(at), w = sum(R, p => Math.abs(p[0])) / 4, h = sum(R, p => Math.abs(p[1])) / 4;
    return { kind: 'rect', c, nodes: even => close(R.map(p => { const a = even ? Math.sqrt(w * h) : w, b = even ? a : h, x = Math.sign(p[0]) * a, y = Math.sign(p[1]) * b; return [c[0] + x * Math.cos(t) - y * Math.sin(t), c[1] + x * Math.sin(t) + y * Math.cos(t)]; })) };
  }
  return { kind: n === 3 ? 'triangle' : 'poly', c, nodes: even => { if (!even) return close(V); const r = sum(V, p => dist(p, c)) / n, t = Math.atan2(sum(V, (p, i) => Math.sin(Math.atan2(p[1] - c[1], p[0] - c[0]) - dir * i * 2 * Math.PI / n)), sum(V, (p, i) => Math.cos(Math.atan2(p[1] - c[1], p[0] - c[0]) - dir * i * 2 * Math.PI / n))), up = near(t + Math.PI / 2, Math.PI / n, 10 * DEG) - Math.PI / 2; return close(V.map((_, i) => [c[0] + r * Math.cos(up + dir * i * 2 * Math.PI / n), c[1] + r * Math.sin(up + dir * i * 2 * Math.PI / n)])); } };
}

/** p: flat [x, y, f, ...] of one stroke -> { kind, c, nodes(even) } or null. c: the point it grows and turns around; even: the regular form, as with Shift */
export function perfect(p) {
  const raw = []; for (let i = 0; i < p.length; i += 3) raw.push([p[i], p[i + 1]]); if (raw.length < 2) return null;
  let [P, L] = evenly(raw, 96); if (!(L > 1)) return null; const a = P[0], b = P.at(-1), d = dist(a, b);
  const xs = P.map(q => q[0]), ys = P.map(q => q[1]), size = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  if (L < d * 1.25 && Math.max(...P.map(q => toLine(q, a, b))) < d * .075) {
    return { kind: 'line', c: a, end: b, nodes: () => [corner(a), corner(b)] };
  }
  if (d < L * .17) {                                        // it comes back to its start; a little overlap is cut off
    let end = 95, m = d; for (let i = 78; i < 96; i++) if (dist(P[i], a) < m) { m = dist(P[i], a); end = i; } [P] = evenly(P.slice(0, end + 1), 96); return ring(P.slice(0, 95), size);
  }
  // straight sides with clear corners: an angle, a zigzag, an open box
  const V = corners(P, size * .08), bent = V.slice(1, -1).every((v, i) => { const u = V[i], w = V[i + 2], q = Math.atan2(w[1] - v[1], w[0] - v[0]) - Math.atan2(v[1] - u[1], v[0] - u[0]); return Math.abs(Math.atan2(Math.sin(q), Math.cos(q))) > 35 * DEG; }), sides = V.length < 7 && bent ? spread(P.map(q => toPoly(q, V)))[0] / size : 9;
  // a part of a circle, through both ends
  const opts = [], mx = sum(P, q => q[0]) / 96, my = sum(P, q => q[1]) / 96; let uu = 0, vv = 0, uv = 0, ru = 0, rv = 0; for (const q of P) { const u = q[0] - mx, v = q[1] - my, z = u * u + v * v; uu += u * u; vv += v * v; uv += u * v; ru += u * z / 2; rv += v * z / 2; }
  const D = uu * vv - uv * uv; if (Math.abs(D) > 1e-6) {
    const g = [mx + (ru * vv - rv * uv) / D, my + (rv * uu - ru * uv) / D], half = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n = [-(b[1] - a[1]) / d, (b[0] - a[0]) / d], k = (g[0] - half[0]) * n[0] + (g[1] - half[1]) * n[1], c = [half[0] + n[0] * k, half[1] + n[1] * k], r = dist(a, c);
    let w = 0; for (let i = 1; i < 96; i++) { const t = Math.atan2(P[i][1] - c[1], P[i][0] - c[0]) - Math.atan2(P[i - 1][1] - c[1], P[i - 1][0] - c[0]); w += Math.atan2(Math.sin(t), Math.cos(t)); }
    const N = arc(c, r, r, 0, Math.atan2(a[1] - c[1], a[0] - c[0]), w); if (Math.abs(w) < 2 * Math.PI) opts.push({ off: spread(P.map(q => Math.abs(dist(q, c) - r))), N, even: N });
    // half of an ellipse standing on the line between the ends: the bowl of a beh or a noon
    const e = [(b[0] - a[0]) / d, (b[1] - a[1]) / d], R = P.map(q => [(q[0] - half[0]) * e[0] + (q[1] - half[1]) * e[1], (q[0] - half[0]) * n[0] + (q[1] - half[1]) * n[1]]), sign = Math.sign(sum(R, q => q[1])) || 1, deep = R.filter(q => Math.abs(q[0]) < d * .3), h = deep.length ? sum(deep, q => q[1] * sign / Math.sqrt(1 - (2 * q[0] / d) ** 2)) / deep.length : 0;
    if (h > d * .06) { const t = Math.atan2(e[1], e[0]), mk = h => arc(half, d / 2, h, t, Math.PI, -sign * Math.PI); opts.push({ off: spread(R.map(q => { const l = Math.hypot(2 * q[0] / d, q[1] / h); return Math.abs(l - 1) * Math.hypot(...q) / (l || 1); })), N: mk(h), even: mk(d / 2) }); }
  }
  const o = opts.sort((x, y) => x.off[0] - y.off[0])[0];
  if (sides < .014 && sides < (o ? o.off[0] / size : 9) * .8) return { kind: 'corners', c: a, nodes: () => V.map(corner) };
  if (o && o.off[0] < size * .035 && o.off[1] < size * .09) return { kind: 'arc', c: a, nodes: even => even ? o.even : o.N };
  let S = P; for (let k = 0; k < 14; k++) S = S.map((q, i) => i && i < 95 ? [(S[i - 1][0] + 2 * q[0] + S[i + 1][0]) / 4, (S[i - 1][1] + 2 * q[1] + S[i + 1][1]) / 4] : q);      // free curve: only the tremor goes
  const N = thin(S.flatMap(q => [...q, 1])); return N ? { kind: 'curve', c: a, nodes: () => N } : null;
}
/** the nodes grown by k and turned by t around c */
export const turned = (N, c, k, t) => { const x = Math.cos(t) * k, y = Math.sin(t) * k, v = (a, b) => [a * x - b * y, a * y + b * x]; return N.map(q => { const p = v(q[0] - c[0], q[1] - c[1]); return [c[0] + p[0], c[1] + p[1], q[2], q[3], ...(q[4] == null ? [null, null] : v(q[4], q[5])), ...(q[6] == null ? [null, null] : v(q[6], q[7]))]; }); };
