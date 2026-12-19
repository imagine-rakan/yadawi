// Finds the ink on uploaded worksheet pages: a PDF drawn on with any app, a scan of a printed copy, or phone photos.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as worker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import { Q } from './trace.js';
globalThis.pdfjsWorker = worker;                                                     // no separate worker file
let tr = ar => ar;                                                                   // given by the page, so this file does not need the page’s own code

const open = data => pdfjs.getDocument({ data, isEvalSupported: false, verbosity: 0 }).promise;
const rest = () => new Promise(r => setTimeout(r));
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.round(w), height: Math.round(h) });
const ctxOf = c => c.getContext('2d', { willReadFrequently: true });

async function paint(page, width, c) {
  const v = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
  c ||= canvas(v.width, v.height); c.width = Math.round(v.width); c.height = Math.round(v.height);
  const x = ctxOf(c); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: x, viewport: v }).promise; return c;
}

export class Reader {
  constructor(T, worksheet, say) { tr = say; this.T = T; this.bytes = worksheet; this.cells = new Map(); for (const c of T.cells) { if (!this.cells.has(c.p)) this.cells.set(c.p, []); this.cells.get(c.p).push(c); } }
  async template(n) {
    this.doc ||= await open(this.bytes.slice());
    if (this.tn !== n) { this.tc = await paint(await this.doc.getPage(n), this.T.W * Q, this.tc); this.tn = n; }
    return this.tc;
  }

  /** files -> {ink: Map(id -> alpha mask), read: [page], failed: [label]} */
  async read(files, step = () => {}) {
    const out = { ink: new Map(), read: [], failed: [] };
    for (const f of files) {
      const buf = new Uint8Array(await f.arrayBuffer()), isPdf = String.fromCharCode(...buf.subarray(0, 1024)).includes('%PDF');
      if (isPdf) {
        const doc = await open(buf); let shared;
        for (let i = 1; i <= doc.numPages; i++) {
          step(i, doc.numPages, f.name); await rest();
          const page = await doc.getPage(i), text = (await page.getTextContent()).items.map(t => t.str).join(' ');
          const m = /Page\s*(\d+)\s*\/\s*(\d+)/.exec(text); let n = m ? +m[1] : 0;
          if (m && +m[2] === 37 && n === 37) n = 38;                                 // the marks page of an earlier edition
          if (n && n <= this.T.pages && !this.cells.has(n)) { page.cleanup(); continue; }      // list and test pages hold no cells
          if (n && this.cells.has(n)) {
            shared = await paint(page, this.T.W * Q, shared);
            if (await this.digital(n, shared, out.ink)) { out.read.push(n); page.cleanup(); continue; }
          }
          const v = page.getViewport({ scale: 1 }), img = await paint(page, v.width >= v.height ? 2600 : 2600 * v.width / v.height);
          const k = await this.photo(img, out.ink); if (k) out.read.push(k); else out.failed.push(tr(`${f.name}، صفحة ${i}`, `${f.name}, page ${i}`));
          page.cleanup();
        }
        doc.destroy();
      } else {
        step(1, 1, f.name); await rest();
        let k = 0;
        try {
          const b = await createImageBitmap(f), s = Math.min(1, 2600 / Math.max(b.width, b.height)), img = canvas(b.width * s, b.height * s);
          ctxOf(img).drawImage(b, 0, 0, img.width, img.height); k = await this.photo(img, out.ink);
        } catch { /* not an image this browser can read */ }
        if (k) out.read.push(k); else out.failed.push(f.name);
      }
    }
    return out;
  }

  // Same page, drawn on: whatever differs from the blank worksheet is ink, in any colour.
  async digital(n, page, ink) {
    const t = await this.template(n), W = t.width, H = Math.min(t.height, page.height);
    if (Math.abs(t.height - page.height) > 8) return false;
    const A = ctxOf(t), B = ctxOf(page), found = []; let seen = 0, same = 0;
    for (const c of this.cells.get(n)) {
      const w = Math.round(c.w * Q), h = Math.round(this.T.h * Q), x = Math.round(c.x * Q), y = Math.round(c.y * Q);
      const a = A.getImageData(x, y, w, h).data, b = B.getImageData(x, y, w, h).data, m = new Uint8ClampedArray(w * h); let k = 0;
      for (let i = 0, p = 0; i < m.length; i++, p += 4) {
        const d = Math.max(Math.abs(a[p] - b[p]), Math.abs(a[p + 1] - b[p + 1]), Math.abs(a[p + 2] - b[p + 2]));
        if (a[p] + a[p + 1] + a[p + 2] < 620) { seen++; if (d < 40) same++; }
        m[i] = d * 1.34; if (m[i] > 127) k++;
      }
      if (k > 3 * Q * Q) found.push([c.id, m]);
    }
    if (seen && same / seen < .12 && found.length > 1) {                              // nothing lines up: not a clean digital copy
      const a = A.getImageData(0, 0, W, 60 * Q).data, b = B.getImageData(0, 0, W, Math.min(60 * Q, H)).data; let s = 0, e = 0;
      for (let p = 0; p < b.length; p += 4) if (a[p] < 170) { s++; if (Math.abs(a[p] - b[p]) < 60) e++; }
      if (e / s < .5) return false;
    }
    for (const [id, m] of found) ink.set(id, m); return true;
  }

  // Printed copy: find the corner squares, undo rotation and perspective, read the page code, keep dark ink only.
  async photo(img, ink) {
    const w = img.width, h = img.height, d = ctxOf(img).getImageData(0, 0, w, h).data, raw = new Float32Array(w * h);
    for (let i = 0, p = 0; i < raw.length; i++, p += 4) raw[i] = .3 * d[p] + .59 * d[p + 1] + .11 * d[p + 2];
    const L = locate(raw, w, h, this.T); if (!L || !this.cells.has(L.n)) return L ? L.n : 0;
    const t = ctxOf(await this.template(L.n)), M = L.M, g = box3(raw, w, h);
    for (const c of this.cells.get(L.n)) {
      const W = Math.round(c.w * Q), H = Math.round(this.T.h * Q), v = new Float32Array(W * H);
      for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) v[i] = sample(g, w, h, M, c.x + (x + .5) / Q, c.y + (y + .5) / Q);
      const s = Float32Array.from(v.filter((_, i) => i % 37 === 0)).sort(), paper = Math.max(40, s[Math.floor(s.length * .85)]);
      const b = t.getImageData(Math.round(c.x * Q), Math.round(c.y * Q), W, H).data, dark = new Float32Array(W * H);
      for (let i = 0, p = 0; i < dark.length; i++, p += 4) dark[i] = 1 - (.3 * b[p] + .59 * b[p + 1] + .11 * b[p + 2]) / 255;
      const near = maxFilter(dark, W, H, 6), m = new Uint8ClampedArray(W * H); let k = 0;
      for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
        if (x < 6 || y < 6 || x > W - 7 || y > H - 5) continue;                       // the cell's own border
        const lo = Math.min(.7, Math.max(.42, near[i] + .18)); m[i] = 255 * (1 - v[i] / paper - lo + .1) / .2; if (m[i] > 127) k++;
      }
      if (k > 4 * Q * Q) ink.set(c.id, m);
    }
    return L.n;
  }
}

function box3(a, w, h) {
  const o = Float32Array.from(a);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; o[i] = (a[i - w - 1] + a[i - w] + a[i - w + 1] + a[i - 1] + 2 * a[i] + a[i + 1] + a[i + w - 1] + a[i + w] + a[i + w + 1]) / 10; }
  return o;
}
function maxFilter(a, W, H, r) {
  const t = new Float32Array(a.length), o = new Float32Array(a.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let m = 0; for (let k = Math.max(0, x - r); k <= Math.min(W - 1, x + r); k++) m = Math.max(m, a[y * W + k]); t[y * W + x] = m; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let m = 0; for (let k = Math.max(0, y - r); k <= Math.min(H - 1, y + r); k++) m = Math.max(m, t[k * W + x]); o[y * W + x] = m; }
  return o;
}
const proj = (M, x, y) => { const k = M[6] * x + M[7] * y + 1; return [(M[0] * x + M[1] * y + M[2]) / k, (M[3] * x + M[4] * y + M[5]) / k]; };
function sample(g, w, h, M, X, Y) {
  let [x, y] = proj(M, X, Y); x -= .5; y -= .5; const i = Math.floor(x), j = Math.floor(y);
  if (i < 0 || j < 0 || i >= w - 1 || j >= h - 1) return 255;
  const u = x - i, v = y - j, k = j * w + i; return (g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + w] * (1 - u) + g[k + w + 1] * u) * v;
}
function homography(src, dst) {
  const A = []; src.forEach(([x, y], i) => { const [u, v] = dst[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); });
  for (let i = 0; i < 8; i++) {
    let p = i; for (let r = i; r < 8; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]]; if (Math.abs(A[i][i]) < 1e-12) return null;
    for (let r = 0; r < 8; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let k = i; k < 9; k++) A[r][k] -= f * A[i][k]; }
  }
  return A.map((r, i) => r[8] / r[i]);
}

export function locate(g, w, h, T) {
  const I = new Float64Array((w + 1) * (h + 1)), R = Math.round(Math.max(w, h) / 24), bin = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; } }
  const mean = (x, y) => { const a = Math.max(0, x - R), b = Math.min(w, x + R), c = Math.max(0, y - R), e = Math.min(h, y + R); return (I[e * (w + 1) + b] - I[c * (w + 1) + b] - I[e * (w + 1) + a] + I[c * (w + 1) + a]) / ((b - a) * (e - c)); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) bin[y * w + x] = g[y * w + x] < .6 * mean(x, y) ? 1 : 0;
  const size = Math.max(w, h), cand = [], st = new Int32Array(w * h);
  for (let s = 0; s < bin.length; s++) {
    if (bin[s] !== 1) continue;
    let top = 0, n = 0, sx = 0, sy = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; st[top++] = s; bin[s] = 2;
    while (top) {
      const q = st[--top], x = q % w, y = (q / w) | 0; n++; sx += x; sy += y;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x && bin[q - 1] === 1) { bin[q - 1] = 2; st[top++] = q - 1; } if (x < w - 1 && bin[q + 1] === 1) { bin[q + 1] = 2; st[top++] = q + 1; }
      if (y && bin[q - w] === 1) { bin[q - w] = 2; st[top++] = q - w; } if (y < h - 1 && bin[q + w] === 1) { bin[q + w] = 2; st[top++] = q + w; }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, e = Math.max(bw, bh) / size;
    if (e > .0035 && e < .03 && bw / bh > .5 && bw / bh < 2 && n / (bw * bh) > .5) cand.push({ x: sx / n + .5, y: sy / n + .5, n });
  }
  if (cand.length < 4) return null;
  const page = [[12.5, 12.5], [T.W - 12.5, 12.5], [T.W - 12.5, T.H - 12.5], [12.5, T.H - 12.5]];
  const test = q => {                                                                // q: image corners, clockwise from any corner
    for (let r = 0; r < 4; r++) {
      const M = homography(page, [0, 1, 2, 3].map(i => { const c = q[(i + r) % 4]; return [c.x, c.y]; })); if (!M) continue;
      const v = Array.from({ length: 19 }, (_, i) => sample(g, w, h, M, 563.5 + i * 9, 26.5)), gaps = Array.from({ length: 19 }, (_, i) => sample(g, w, h, M, 559 + i * 9, 26.5));
      const paper = gaps.slice().sort((a, b) => a - b)[10], bit = v.map(x => x < .58 * paper ? 1 : 0);
      if (!bit[0] || bit[11] || !bit[12] || paper < 50 || gaps.some(x => x < .55 * paper)) continue;
      const num = l => l.reduce((a, b) => a * 2 + b, 0), high = num(bit.slice(13, 16)), n = high * 64 + num(bit.slice(1, 7)), k = bit.slice(7, 11).reduce((a, b) => a * 2 + b, 0);
      if (high === num(bit.slice(16, 19)) && n >= 1 && n <= T.pages && k === (n * 7 + 5) % 16) return { n, M };
    }
    return null;
  };
  const ext = (set, f) => set.reduce((a, b) => f(b) < f(a) ? b : a);
  const quad = s => [ext(s, c => c.x + c.y), ext(s, c => c.y - c.x), ext(s, c => -c.x - c.y), ext(s, c => c.x - c.y)];
  // strays (ink blots, things on the desk) can sit outside the sheet: peel them off one by one
  const seen = new Set(), queue = [cand.sort((a, b) => b.n - a.n).slice(0, 160)]; let tries = 0;
  while (queue.length && tries++ < 400) {
    const s = queue.shift(); if (s.length < 4) continue;
    const q = quad(s), key = q.map(c => cand.indexOf(c)).join(); if (seen.has(key)) continue; seen.add(key);
    if (new Set(q).size === 4) { const r = test(q); if (r) return r; }
    for (const c of new Set(q)) queue.push(s.filter(o => o !== c));
  }
  return null;
}
