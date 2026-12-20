// Runs inside the app, at the end of src/app.js, so it sees everything the app does.
(async () => {
  const out = [], wait = ms => new Promise(r => setTimeout(r, ms)), L = (t, f = 'iso') => byId.get(`letter:${t}:${f}`), dot = DOTS.find(c => c.id === 'dots:1');
  addEventListener('error', e => out.push(['no page errors', e.message])); addEventListener('unhandledrejection', e => out.push(['no page errors', String(e.reason?.stack || e.reason)]));
  const line = (...p) => ({ m: 'pen', w: 7, p: p.flatMap(q => [...q, 1]) }), draw = (c, ...s) => { work.set(c.id, { strokes: s, redo: [], mask: null, simp: 0 }); touched(c.id); };
  const look = c => { const w = work.get(c.id); return w ? open(w.strokes, w.mask, 0).map(s => [s.m, +(s.w || 0).toFixed(1), ...(s.p || s.loops.flatMap(o => o.p)).map(v => +v.toFixed(1))].join()).sort().join('|') : ''; };
  const eq = (a, b, why) => { if (a !== b) throw new Error(`${why}: ${JSON.stringify(a)} is not ${JSON.stringify(b)}`); }, comps = c => (work.get(c.id)?.strokes || []).filter(s => s.comp), all = () => JSON.stringify([...T.cells, ...DOTS].filter(c => has(c.id)).map(c => [c.id, look(c), comps(c).length]));
  const test = async (name, f) => {
    own.splice(0); syncOwn(); spent.clear(); work.clear(); store.clear(); show(L('ا')); draw(L('ا'), line([84, 30], [86, 60], [85, 90])); draw(dot, line([85, 70])); show(L('ا'));
    try { await f(); out.push([name, '']); } catch (e) { out.push([name, e.stack.split('\n').slice(0, 2).join(' ')]); }
  };
  await loaded; pen.langs = [];

  await test('undo goes back to the first step and redo returns', async () => {
    const s0 = look(cur), seen = [s0]; const put = s => { const w = get(cur.id); commit(w, { ...w, strokes: [...w.strokes, s] }); seen.push(look(cur)); };
    for (let i = 0; i < 30; i++) put(line([20 + i, 30], [40 + i, 60])); picked.clear(); scalePieces(1.2); seen.push(look(cur)); await wait(600);
    for (let i = seen.length - 2; i >= 0; i--) { undo(); eq(look(cur), seen[i], `step ${i}`); } undo(); eq(look(cur), s0, 'one more undo'); for (let i = 1; i < seen.length; i++) { redo(); eq(look(cur), seen[i], `redo ${i}`); }
  });
  await test('a component follows its source, also through another one', async () => {
    show(L('س')); placeComp(L('ا')); show(L('ص')); placeComp(L('س')); const a = look(L('ص')); draw(L('ا'), line([84, 30], [100, 90])); await wait(2500); eq(look(L('ص')) === a, false, 'unchanged'); eq(comps(L('ص')).length, 1, 'still a component');
    show(L('ا')); placeComp(L('ص')); eq(comps(L('ا')).length, 0, 'a circle was let in');
  });
  await test('a component is stretched and mirrored, a lone dot too', async () => {
    show(L('س')); placeComp(dot); const w = () => open(work.get(cur.id).strokes, null, 0)[0].w; scalePieces(2); eq(w(), 14, 'width'); eq(comps(cur).length, 1, 'tied'); undo(); eq(w(), 7, 'undone');
    draw(dot, line([80, 70]), line([90, 70])); show(L('ص')); placeComp(dot); scalePieces(2); const o = open(work.get(cur.id).strokes, null, 0); eq(Math.round(o[0].w * 10), 140, 'two dots, width'); eq(Math.round(Math.abs(o[0].p[0] - o[1].p[0])), 20, 'two dots, room');
  });
  await test('another form copied from a letter keeps its components', async () => {
    show(L('س')); placeComp(L('ا')); show(L('س', 'ini')); copyFrom(L('س')); eq(comps(cur).length, 1, 'components'); const a = look(cur); draw(L('ا'), line([84, 30], [100, 90])); await wait(1500); eq(look(L('س', 'ini')) === a, false, 'unchanged');
  });
  const part = () => { setTool('move'); entries(work.get(cur.id)).forEach((_, i) => picked.add(i)); makePart(); return own.at(-1); };
  await test('undo takes a new part away, and leaves one that was drawn on', async () => {
    const a = look(cur), p = part(); eq(own.length, 1, 'made'); eq(look(cur), a, 'same look'); undo(); eq(own.length, 0, 'taken away'); eq(look(cur), a, 'letter back'); redo(); eq(own.length, 1, 'returned'); eq(comps(cur).length, 1, 'tied again'); eq(has(p.id), true, 'drawn');
    await wait(500); draw(byId.get(p.id), line([60, 60], [90, 60])); await wait(1200); undo(); eq(own.length, 1, 'kept'); show(L('ا'));
  });
  await test('a code is not given twice, so undo never ties to another part', async () => {
    const p = part(); dropCells([byId.get(p.id)]); show(L('س')); draw(L('س'), line([10, 10], [20, 20])); const q = part(); eq(p.id === q.id, false, 'same code');
  });
  await test('many glyphs are deleted and all come back', async () => {
    const p = part(); show(L('س')); placeComp(byId.get(p.id)); await wait(1200); const a = all(), s = look(L('س')); dropCells([byId.get(p.id), L('ا'), dot]); await wait(600); eq(own.length, 0, 'own'); eq(has(L('ا').id), false, 'letter'); eq(look(L('س')), s, 'what was built on it'); eq(comps(L('س')).length, 0, 'loose');
    $('unfill').click(); await wait(600); eq(all(), a, 'undone'); eq(own.length, 1, 'own back');
  });
  await test('a backup comes back whole, and never over the part of another device', async () => {
    const p = part(), a = all(), file = async () => new File([await pack({ cells: [...work].filter(([id]) => has(id)), own, join, name: 'x', room: gaps })], 'a.yadawi'), f = await file(); draw(byId.get(p.id), line([60, 60], [90, 60])); await wait(1200); await restore(f); await wait(1200); eq(all(), a, 'same device'); eq(own.length, 1, 'one part');
    own.splice(0); syncOwn(); work.clear(); spent.clear(); draw(L('د'), line([50, 50], [90, 80])); show(L('د')); const q = part(), d = look(L('د')); eq(q.id, p.id, 'same code as on the other device'); eq(q.n, p.n, 'same name'); await restore(f); await wait(1200); eq(look(L('د')), d, 'changed by the other device'); eq(own.length, 2, 'both parts'); eq(comps(L('ا'))[0].src === q.id, false, 'tied to the wrong part');
    const b = all(); await restore(f); await wait(1200); eq(own.length, 2, 'restored twice'); eq(all(), b, 'restored twice');
  });
  await test('every letter has both swash forms, with one body and shared dots', async () => {
    const sw = (t, f) => byId.get(`swash:${t}:${f}`), l = T.cells.filter(c => c.k === 'swash'); const n = 2 * (35 + Object.keys(X.names).length); eq(l.length, n, 'cells'); eq(new Set(l.map(c => c.id)).size, n, 'ids'); eq(new Set(l.map(c => [c.p, c.x, c.y].join())).size, n, 'places on the sheet'); eq(l.filter(c => !(c.p > 0 && c.p <= T.pages)).length, 0, 'pages'); eq(l.filter(c => places(c).slots.length !== places(L(c.t, c.f)).slots.length).length, 0, 'dots as on the letter');
    const p = [[200, 72], [170, 85], [136, 68]]; show(sw('ب', 'fin')); draw(cur, line(...p)); spread(); await wait(1000); for (const t of 'بتث') eq(has(sw(t, 'fin').id), true, t); eq(has(sw('پ', 'fin').id), false, 'a language not chosen'); pen.langs = ['fa']; spread(); await wait(1000); eq(has(sw('پ', 'fin').id), true, 'پ'); pen.langs = []; eq(has(L('ت', 'fin').id), false, 'kept to the swashes'); eq(dotted(sw('ب', 'fin'), work.get('swash:ب:fin')), true, 'dot');
    draw(byId.get('dots:2'), line([75, 70], [95, 70])); draw(L('ت'), line([114, 58], [57, 63])); draw(L('ا', 'fin'), line([80, 30], [80, 80])); draw(L('ت', 'fin'), line([122, 72], [51, 68])); await wait(1500); dress(sw('ت', 'fin')); eq(ready(sw('ت', 'fin')), true, 'ready');
    const a = look(sw('ت', 'fin')); draw(sw('ب', 'fin'), line([200, 72], [170, 100], [136, 68])); syncSoon('swash:ب:fin'); await wait(1500); eq(look(sw('ت', 'fin')) === a, false, 'body follows'); await build(); const id = o => font.shape('بت', { swash: o })[1].id; eq(id(false), 'letter:ت:fin', 'in the font, off'); eq(id(true), 'swash:ت:fin', 'in the font, on');
  });
  await test('every brush paints, reaches the font and comes back from a backup', async () => {
    const p = [[122, 60], [110, 78], [86, 82], [62, 76], [51, 58]], ink = s => open([s], null, 0).length, seen = new Set();
    for (const br of BRUSHES) { const s = { ...line(...p), br, sd: 3 }; show(L('ب')); draw(cur, s); const o = toShapes([s], null, 0); eq(o.length > 0 && o[0].loops.length > 0, true, br); seen.add(bodySig(o)); eq(bodySig(toShapes([structuredClone(s)], null, 0)), bodySig(o), `${br} is the same every time`); eq(ink(s), 1, 'one line'); await build(); eq(font.shape('ب', {})[0].id, 'letter:ب:iso', `${br} in the font`); }
    eq(seen.size, BRUSHES.length, 'looks'); const f = new File([await pack({ cells: [...work].filter(([id]) => has(id)), own, join, name: 'x', room: gaps })], 'a.yadawi'); draw(L('ب'), line([50, 50], [90, 80])); await restore(f); await wait(600); eq(work.get(L('ب').id).strokes[0].br, BRUSHES.at(-1), 'brush kept'); eq(work.get(L('ب').id).strokes[0].sd, 3, 'seed kept');
    const N = [[50, 60, 1, 1, null, null, null, null], [90, 60, 1, 1, null, null, null, null]]; eq(pathItem(N, false, 'dry', texOf({ br: 'dry', sd: 7 })).sd, 7, 'a line carried on keeps its grain'); const m = { ...line(...p), br: 'dry', sd: 3 }, i = JSON.stringify(m); mirror(m, 'h', 86); eq(m.fl, 1, 'grain turned over'); mirror(m, 'h', 86); eq(JSON.stringify(m), i, 'mirrored twice');
    work.get(L('ب').id).strokes[0].br = 'unknown'; const g = new File([await pack({ cells: [...work].filter(([id]) => has(id)), own, join, name: 'x', room: gaps })], 'a.yadawi'); work.clear(); await restore(g); await wait(600); eq('br' in work.get(L('ب').id).strokes[0], false, 'an unknown brush becomes the pen');
  });
  await test('ink near the baseline settles on it, unless that is turned off', async () => {
    show(L('ب')); const foot = s => Math.max(...toShapes([s], null, 0).flatMap(q => q.loops).map(l => Math.max(...l.p.filter((_, i) => i % 3 === 1)))), low = y => line([50, y], [80, y], [110, y]), b = cur.base, was = pen.base, k = baseReach();
    pen.base = true; eq(k > 0, true, 'reach'); for (const s of [low(b - 3.5 - k * .6), { ...low(b - 3.5 + k * .6), br: 'taper' }, { ...low(b - 3), m: 'reed', a: 60 }]) { const d = baseShift(s); eq(d !== 0, true, 'moves'); eq(Math.abs(foot(shift(s, 0, d)) - b) < .3, true, 'rests on it'); }
    eq(baseShift(low(b - 3.5 - k * 2)), 0, 'far above'); pen.base = false; eq(baseShift(low(b - 3.5 - k * .6)), 0, 'off'); pen.base = true; const path = (kind, ...y) => { pen.path = kind; setTool('path'); const at = cssPt(), r = $('ink').getBoundingClientRect(); for (const v of y) { const o = pos({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }); pathDown({ clientX: r.left + r.width / 2 + (80 - o[0]) * at, clientY: r.top + r.height / 2 + (v - o[1]) * at }, {}, 0); live = null; } endPath(false); return work.get(cur.id).strokes.findLast(q => q.p); };
    const inkSizeWas = inkSize; for (const [kind, gap] of [['taper', .4], ['thread', .5], ['pen', 3.75]]) for (const turn of [0, 1]) { work.delete(cur.id); const y = [b - 60, b - gap - k * .5], s = path(kind, ...(turn ? [b - 3.75 - k * .5, b - 60] : y)); eq(Math.abs(foot(s) - b) < .3, true, `path, ${kind}, ${turn ? 'upwards' : 'downwards'}: ${foot(s) - b}`); }
    work.delete(cur.id); eq(Math.abs(foot(path('pen', b - 30, b + 30)) - b) > 10, true, 'a line that runs on below stays'); pen.path = 'pen'; setTool('pen'); inkSize = inkSizeWas;
    show(L('ب', 'ini')); for (const w of [4, 5, 9]) eq(baseShift({ ...low(cur.base - T.join * T.S), w }), 0, `on the blue line, ${w} wide`);
    pen.base = was; show(dot); eq(baseShift(low(cur.base - 4)), 0, 'a dot');
  });
  await test('the units to the em change the numbers and the font, not the drawing', async () => {
    const em = () => { const b = font.bytes, d = new DataView(b.buffer), n = d.getUint16(4); for (let i = 0; i < n; i++) if (String.fromCharCode(...b.subarray(12 + i * 16, 16 + i * 16)) === 'head') return d.getUint16(d.getUint32(20 + i * 16) + 18); }, wide = async () => { await build(); const g = $('try').ownerDocument.createElement('canvas').getContext('2d'); g.font = `100px "${face.family}"`; return Math.round(g.measureText('ا').width * 2) / 2; };
    const set = async () => { await build(); const g = document.createElement('canvas').getContext('2d'), at = t => { const m = g.measureText(t); return [m.width, m.actualBoundingBoxAscent, m.actualBoundingBoxLeft]; }; g.font = `500px "${face.family}"`; g.direction = 'rtl'; return [at('ادا'), at('اَ')].flat(); }, mark = T.cells.find(c => c.k === 'mark' && c.t === '\u064e'); draw(L('د'), line([100, 50], [60, 85])); draw(mark, line([70, 60], [90, 55])); const loose0 = await set(); gaps.kern['letter:ا:iso\nletter:د:iso'] = 150; const set0 = await set(); eq(set0[0] - loose0[0] > 60, true, 'the pair is set apart'); eq(set0[4] > set0[1] + 20, true, 'the mark stands above');
    setUpm(2048); (await set()).forEach((v, i) => eq(Math.abs(v - set0[i]) < 2, true, `pairs and marks at 2048, ${i}: ${v}, ${set0[i]}`)); setUpm(1000); gaps.kern = {};
    const a = look(cur), w = await wide(), x = toX(cur.w / 2 + 10); eq(em(), 1000, 'at first'); setUpm(2048); eq(look(cur), a, 'drawing'); eq(Math.abs(await wide() - w) <= .5, true, 'size in a text'); eq(em(), 2048, 'in the font'); eq(Math.round(toX(cur.w / 2 + 10) / x * 1000), 2048, 'coordinates'); eq(shown(300), 614, 'guide');
    picks.clear(); picks.add(cur); setSides((_, k) => k ? null : 101 / upk()); eq(shown(sideVal(cur, 0)), 101, 'a side as typed'); eq(shown(roomOf(JSON.parse(JSON.stringify(gaps))).side[cur.id][0]), 101, 'a side as kept'); eq(roomOf(JSON.parse(JSON.stringify(gaps))).upm, 2048, 'kept'); setUpm(9e9); eq(gaps.upm, 4096, 'the most'); setUpm(null); eq(gaps.upm, 4096, 'no number'); setUpm(1000); eq(roomOf({}).upm, 1000, 'an old copy'); gaps.side = {}; picks.clear();
  });
  await fetch('/', { method: 'POST', body: JSON.stringify(out) });
})();
