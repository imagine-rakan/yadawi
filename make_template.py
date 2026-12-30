# -*- coding: utf-8 -*-
"""Builds the worksheet PDF and a map of every drawing cell for the website -> src/worksheet.pdf, src/template.json"""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.dirname(HERE))
import build_sample as B
import build_ligatures_swash as G
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

cells, page = [], [0]
real_frame, real_cell = G.frame, B.form_cell
PAGES = 147                                                  # with the pages that make_extra.py adds after these


def page_code(n):
    """13 cells as before: start, 6 bits page, 4 bits check, gap, stop. Then the page's higher bits, twice: blank up to page 63."""
    return CODE(n & 63)[:7] + CODE(n)[7:] + [n >> i & 1 for i in (8, 7, 6)]*2


CODE, G.page_code = G.page_code, page_code
LIG = {t for t, _ in G.LIGS}
GROUP = {'mark': 'marks', 'sign': None}


def frame(c, n, N, sub): page[0] = n; return real_frame(c, n, PAGES, sub)


def svg(run, x, y, k):
    pen = SVGPathPen(B.GS, ntos=lambda v: ('%.1f' % v).rstrip('0').rstrip('.'))
    for g, gx, gy in run: B.GS[g].draw(TransformPen(pen, (k, 0, 0, -k, x+gx*k, y-gy*k)))
    return pen.getCommands()


def form_cell(c, x0, ytop, form, f):
    w, off = B.FORM_W, B.BASE_OFF
    real_cell(c, x0, ytop, form, f)
    g = f['_geo']; text = f['text'].replace(G.Z, ''); base = B.DRAW_H - off
    R = lambda v: round(v, 2); rel = lambda x, y: [R(x-x0), R(ytop-y)]
    sign = 'faint' in f; t = text.replace('\u25cc', '')
    kind = 'mark' if f.get('faint') else 'sign' if sign else 'swash' if w > G.FW*1.5 else 'lig' if t in LIG else 'letter'
    run, adv = B.shape(f['text']); ox = g['X'](0) - x0
    o = dict(p=page[0], x=R(x0), y=R(B.H-ytop), w=R(w), base=R(base), k=kind, t=t, f=form)
    if kind == 'mark': o['circle'] = svg(run[:1], ox, base, B.S); run = run[1:]
    o['path'] = svg(run, ox, base, B.S)
    if form in ('med', 'fin'): o['jr'] = R(g['J']['R']-x0)
    if form in ('med', 'ini'): o['jl'] = R(g['J']['L']-x0)
    o['l0'], o['r0'] = R(ox), R(ox+adv*B.S)
    xs = [q[0] for k in B.outline(f['text'])[0] for q in k]; o['b0'], o['b1'] = R(ox+min(xs)*B.S), R(ox+max(xs)*B.S)     # ink extent of the model
    reds = B.red_points(B.outline(f['text'])[0], form) if f['red'] == 'auto' else f['red']
    o['red'] = [rel(g['X'](q[0]), g['Y'](q[1])) for q in reds]
    o['num'] = [rel(x, y) for x, y, *_ in g['nums']]
    cells.append(o)


G.frame, B.form_cell = frame, form_cell
G.main(os.path.join(HERE, 'src', 'worksheet.pdf'))
sets = [G.D.AR_DIGITS, G.D.EN_DIGITS, G.D.PUNCT, G.D.SYMBOLS, G.D.MARKS]
label = {i[0]: i[1].split('  ')[0] for s in sets for i in s}
label['ـ'] = 'تطويل (كشيدة)'                             # people look for it by either name
digits = {i[0] for s in sets[:2] for i in s}
for o in cells:
    if o['k'] in ('sign', 'mark'): o['n'] = label[o['t']]
    if o['k'] == 'sign' and o['t'] in digits: o['k'] = 'digit'
    o['id'] = f"{o['k']}:{o['t']}:{o['f']}"
assert len({o['id'] for o in cells}) == len(cells)
out = dict(W=B.W, H=B.H, h=B.DRAW_H, S=B.S, join=B.JOIN_Y, pages=page[0], names={c: n[0] for c, n in G.NAME.items()},
           rightOnly=''.join(sorted(G.RIGHT_ONLY)), cells=cells)
json.dump(out, open(os.path.join(HERE, 'src', 'template.json'), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
from collections import Counter
print(Counter(o['k'] for o in cells), os.path.getsize(os.path.join(HERE, 'src', 'template.json')))
