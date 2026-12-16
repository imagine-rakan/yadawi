// Simplify a drawn stroke: same shape, far fewer control points, no hand tremor. Sharp corners stay sharp.
// Points come flat as [x, y, f, ...] in worksheet points; level is 0 (off) to 10.
export const tolerance = level => .12 * level + .013 * level * level;

export function simplify(p, level, closed) {
  const raw = []; for (let i = 0; i < p.length; i += 3) raw.push([p[i], p[i + 1], p[i + 2]]);
  const tol = tolerance(level), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const asIs = () => ({ p, knots: raw.length, nodes: raw.filter((q, i) => !i || dist(q, raw[i - 1]) > .01).map(q => [...q, 1]) }); if (raw.length < 3 || !level) return asIs();

  // even spacing; a repeated point is a corner made by the straight-line tool
  const at = [0], fixed = []; for (let i = 1; i < raw.length; i++) { const d = dist(raw[i], raw[i - 1]); if (d < .01) fixed.push(at[i - 1]); at.push(at[i - 1] + d); }
  const L = at.at(-1); if (L < 3) return { p, knots: 1, nodes: [[...raw[raw.length >> 1], 1]] };      // a dot is one point
  const n = Math.max(4, Math.round(L / .6)), step = L / n, S = []; let j = 1;
  for (let i = 0; i <= n; i++) {
    const s = Math.min(L, i * step); while (j < raw.length - 1 && at[j] < s) j++;
    const a = raw[j - 1], b = raw[j], t = at[j] > at[j - 1] ? (s - at[j - 1]) / (at[j] - at[j - 1]) : 0; S.push([0, 1, 2].map(k => a[k] + (b[k] - a[k]) * t));
  }

  const K = Math.max(2, Math.round(4 / step)), turn = S.map((q, i) => {
    if (i < K || i > n - K) return 0; const a = S[i - K], b = S[i + K], u = Math.atan2(q[1] - a[1], q[0] - a[0]), v = Math.atan2(b[1] - q[1], b[0] - q[0]);
    return Math.abs(Math.atan2(Math.sin(v - u), Math.cos(v - u)));
  });
  const cut = new Set([0, n, ...fixed.map(s => Math.round(s / step))]);
  turn.forEach((t, i) => { if (t > 1.05 && turn.slice(Math.max(0, i - K), i + K + 1).every(o => o <= t)) cut.add(i); });
  const ends = [...cut].sort((a, b) => a - b).filter((c, i, a) => !i || c - a[i - 1] > 1 || c === n), nodes = [];

  for (let e = 1; e < ends.length; e++) {
    const A = ends[e - 1], B = ends[e], part = S.slice(A, B + 1), m = part.length - 1, sig = tol * 1.6 / step, R = Math.ceil(sig * 2.5);
    const soft = part.map((q, i) => {                      // blur along the stroke, narrowing towards the pinned ends
      const r = Math.min(R, i, m - i); if (!r) return q; const o = [0, 0, 0]; let w = 0;
      for (let k = -r; k <= r; k++) { const g = Math.exp(-k * k / (2 * sig * sig)); w += g; for (let c = 0; c < 3; c++) o[c] += part[i + k][c] * g; }
      return o.map(v => v / w);
    });
    const keep = [0], split = (a, b) => {
      const dx = soft[b][0] - soft[a][0], dy = soft[b][1] - soft[a][1], l = Math.hypot(dx, dy) || 1; let far = 0, k = -1;
      for (let i = a + 1; i < b; i++) { const d = Math.abs((soft[i][0] - soft[a][0]) * dy - (soft[i][1] - soft[a][1]) * dx) / l + Math.abs(soft[i][2] - (soft[a][2] + (soft[b][2] - soft[a][2]) * (i - a) / (b - a))) * 2; if (d > far) { far = d; k = i; } }
      if (far > tol * .6) { split(a, k); split(k, b); } else keep.push(b);
    };
    split(0, m); if (!nodes.length) nodes.push([...soft[0], 1]);
    keep.slice(1).forEach((i, k, l) => nodes.push([...soft[i], k === l.length - 1 ? 1 : 0]));
  }
  if (closed) {                                             // the seam of a closed outline is a corner only if the shape has one there
    const a = nodes.at(-2), b = nodes[0], c = nodes[1], u = Math.atan2(b[1] - a[1], b[0] - a[0]), v = Math.atan2(c[1] - b[1], c[0] - b[0]);
    b[3] = Math.abs(Math.atan2(Math.sin(v - u), Math.cos(v - u))) > 1.05 ? 1 : 0; nodes[nodes.length - 1] = [...b];
  }
  return { p: curve(nodes, closed), knots: nodes.length, nodes };
}

// Nodes [x, y, f, corner] -> dense points: centripetal Catmull-Rom, broken at corners.
export function curve(N, closed) {
  const n = N.length, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), out = [N[0].slice(0, 3)];
  for (let i = 0; i < n - 1; i++) {
    const b = N[i], c = N[i + 1], a = (!b[3] && (N[i - 1] || (closed && N[n - 2]))) || [2 * b[0] - c[0], 2 * b[1] - c[1]], d = (!c[3] && (N[i + 2] || (closed && N[1]))) || [2 * c[0] - b[0], 2 * c[1] - b[1]];
    if (i && b[3]) out.push(b.slice(0, 3));                 // a repeated point keeps the corner sharp when painted
    const t1 = Math.sqrt(dist(a, b)) || .1, t2 = t1 + (Math.sqrt(dist(b, c)) || .1), t3 = t2 + (Math.sqrt(dist(c, d)) || .1), q = Math.max(1, Math.round(dist(b, c) / (closed ? .6 : 1.3)));
    for (let k = 1; k <= q; k++) {
      const t = t1 + (t2 - t1) * k / q, mix = (u, v, x, y) => [0, 1].map(z => (u[z] * (y - t) + v[z] * (t - x)) / (y - x));
      const a1 = mix(a, b, 0, t1), a2 = mix(b, c, t1, t2), a3 = mix(c, d, t2, t3), b1 = mix(a1, a2, 0, t2), b2 = mix(a2, a3, t1, t3), r = mix(b1, b2, t1, t2);
      out.push([r[0], r[1], b[2] + (c[2] - b[2]) * k / q]);
    }
  }
  return out.flat();
}

// The same idea for ink that came from a photo or an upload: smooth the edge of the shape itself.
export function soften(a, W, H, r) {
  const g = [], R = Math.ceil(r * 2); let sum = 0; for (let k = -R; k <= R; k++) { const v = Math.exp(-k * k / (2 * r * r)); g.push(v); sum += v; }
  const t = new Float32Array(a.length), o = new Uint8ClampedArray(a.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let k = Math.max(-R, -x), e = Math.min(R, W - 1 - x); k <= e; k++) s += a[y * W + x + k] * g[k + R]; t[y * W + x] = s / sum; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let k = Math.max(-R, -y), e = Math.min(R, H - 1 - y); k <= e; k++) s += t[(y + k) * W + x] * g[k + R]; o[y * W + x] = (s / sum - 128) * Math.max(1, r) * 1.6 + 128; }
  return o;
}
