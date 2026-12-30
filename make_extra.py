# -*- coding: utf-8 -*-
"""Cells beyond the first 52 pages of the worksheet -> src/extra.json, and their pages, added to src/worksheet.pdf. Run make_template.py first.
 - every sister of a worksheet ligature (the worksheet has ـبن; here are ـتن ـثن ـنن ـين ـئن)
 - letters, digits and signs of other languages written in the Arabic script
 - shadda together with a vowel, and the marks the worksheet leaves out
 - on a last page, so that no cell of an earlier print moves: the flat meem, * and ~
 - a swash for every letter that has none on the pages before. Only their places go to extra.json: the app takes the rest from the letter itself"""
import io, itertools, json, os, re, sys, unicodedata, zlib
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.dirname(HERE))
import build_sample as B
import build_ligatures_swash as G
import strokes
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import parse_path
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfgen import canvas

Z = B.ZWJ
FIRST, PAGES = 52, 147                                       # pages before these, and in all; PAGES stands in make_template.py too


def page_code(n, code=G.page_code):
    """as in make_template.py"""
    return code(n & 63)[:7] + code(n)[7:] + [n >> i & 1 for i in (8, 7, 6)]*2


G.page_code = page_code
# The font has no joined forms for the letters with a high hamza and shows the isolated ones instead (and leaves yeh without its dots at the start of a word).
# They are put together here: the joined letter, a little kashida where there is no room, and the hamza. text: joined letter, room, where the hamza goes, width
HAMZA = {Z + 'ٵ': (Z + 'ـا', 95, None), Z + 'ٶ': (Z + 'ــو', 290, None), Z + 'ٷ': (Z + 'ــۇ', 290, None), Z + 'ٸ': (Z + 'ي', 250, None), Z + 'ٸ' + Z: (Z + 'ـي' + Z, 120, None), 'ٸ' + Z: ('ي' + Z, 120, 501)}


# The font has no flat meem either. Its head is that of the meem that joins on; the left end is drawn out along the line and lifted a little at the tip.
# text: glyph, width. The forms carry the start and the red points of the meem they are made from.
FLAT, FLAT_FORMS, TAIL = {}, {}, 22.6


class Drawn:
    def __init__(s, path, move): s.path, s.move = path, move
    def draw(s, pen): parse_path(s.path, TransformPen(pen, s.move))


class Glyphs(dict):
    def __missing__(s, k, real=B.GS): return real[k]


B.GS = Glyphs()
for k, like, text, old in (('iso', 'ini', 'مـ', 'Q70.9 89.1 70.2 87.3Q68.8 83 70.1 81.8Q70.6 81.4 71.5 81.4'), ('fin', 'med', Z + 'مـ', 'Q63.7 89.1 63.3 87.7Q62.3 83.8 63.4 82.2Q64 81.4 64.6 81.4')):
    o = next(c for c in json.load(open(os.path.join(HERE, 'src', 'template.json'), encoding='utf8'))['cells'] if c['id'] == f'letter:م:{like}'); e = float(old.split()[-2].split('Q')[-1]); x = e - TAIL; assert old in o['path']
    path = o['path'].replace(old, f'L{x} 89.1Q{x-10} 89.1 {x-16.4} 83.6Q{x-17.6} 82 {x-16.6} 80.8Q{x-15.4} 79.6 {x-13.6} 80.3Q{x-7} 81.9 {x} 81.7L{e} 81.4')
    room = 64 - (x-17.2-o['l0'])/B.S; at = lambda q: (q[0]+room, *q[1:]) if isinstance(q, tuple) else q; f = G.form('م', like); name = 'flat.' + k      # room: as much beside the tip as beside the letter itself
    B.GS[name] = Drawn(path, (1/B.S, 0, 0, -1/B.S, room - o['l0']/B.S, o['base']/B.S)); FLAT[text] = name, (o['r0'] if k == 'fin' else o['b1'] + 5.5)/B.S - o['l0']/B.S + room
    FLAT_FORMS[k] = dict(text=text, start=at(f['start']), end=(room + (x-13-o['l0'])/B.S, 85), red=[at(tuple(q)) for q in f['red']])


def joined(text, shape=B.shape):
    if text in FLAT: return [(FLAT[text][0], 0, 0)], FLAT[text][1]
    if text not in HAMZA: return shape(text)
    t, x, w = HAMZA[text]; run, adv = shape(t); return [q for q in run if q[0] != 'space'] + [(shape('ٴ')[0][0][0], x, 30)], w or adv


B.shape = joined
real_cell, real_shape = B.form_cell, B.shape


class Sheet:
    """The printed pages. Rows of forms for letters (table), a running grid for everything else (flow)."""
    last = None                                              # the heading of the last page, which takes glyphs of any kind
    def __init__(s): s.c = canvas.Canvas(io.BytesIO(), pagesize=(B.W, B.H)); s.n = FIRST; s.row = s.col = 0; s.kind = None
    def end(s):
        if s.kind is None: return
        c, lx = s.c, B.W - B.MX - B.LETTER_W; rows = s.row + (s.col > 0 or s.flow is False and s.open); bot = s.top - rows*B.ROW_H
        for y in [s.t0] + [s.top - i*B.ROW_H for i in range(rows+1)]: B.line(c, B.MX, y, B.W-B.MX, y, B.GRID, .7)
        for x in (B.MX, lx, B.W-B.MX): B.line(c, x, s.t0, x, bot, B.GRID, .7)
        if not s.wide:
            for i in (2,) if s.kind in SWASH else (1, 2, 3): B.line(c, lx-i*G.FW, s.t0 if not s.flow else s.top, lx-i*G.FW, bot, B.GRID, .7)
        B.legend(c); c.showPage(); s.kind = None
    def start(s, kind, flow, sub, title):
        new = s.seen != kind if hasattr(s, 'seen') else True; s.end(); s.n += 1; s.seen = s.kind = kind; s.flow = flow; s.row = s.col = 0; s.open = s.wide = False
        if new: s.c.bookmarkPage(kind); s.c.addOutlineEntry(kind, kind)
        s.t0 = G.frame(s.c, s.n, PAGES, sub); s.top = s.t0 - B.COLHEAD; lx = B.W - B.MX - B.LETTER_W
        G.head(s.c, lx+B.LETTER_W/2, s.top+8.5, *(('Set', 'المجموعة') if flow else ('Letter', 'الحرف')))
        if flow: G.head(s.c, (B.MX+lx)/2, s.top+8.5, *title)
        else:
            for i, (en, ar) in enumerate([('Isolated swash', 'منفصل'), ('Final swash', 'نهاية الكلمة')] if kind in SWASH else [q[1:] for q in B.COLS]): G.head(s.c, lx-(i+.5)*G.FW*(2 if kind in SWASH else 1), s.top+8.5, en, ar)
    def label(s, t, n):
        """the letter at the start of a row; returns the top of the row"""
        c, lx = s.c, B.W - B.MX - B.LETTER_W; s.open = True; y = s.top - s.row*B.ROW_H; en = unicodedata.name(t).replace('ARABIC LETTER ', '').title()
        cx = lx + B.LETTER_W/2; ar2, en2 = ('يتصل من اليمين فقط', 'Joins on the right only') if t in ro or t in G.RIGHT_ONLY else ('يتصل من الجهتين', 'Joins both sides')
        G.fit(c, t, cx, y-18, y-80, 90, 62, B.TEXT); B.draw_ar(c, n, cx, y-97, 14, B.TEXT); B.txt(c, en, cx, y-117, min(9, 9*108/pdfmetrics.stringWidth(en, 'UIB', 9)), B.TEXT, 'UIB', 'm'); B.draw_ar(c, ar2, cx, y-132, 10, B.SUB); B.txt(c, f'{en2}  ·  U+{ord(t):04X}', cx, y-144, 6.5, B.SUB, 'UI', 'm')
        return y
    def swash(s, kind, t, form, f, n):
        if form == 'iso':
            if s.kind and s.open: s.row += 1; s.open = False
            if s.kind != kind or s.row == 3: s.start(kind, False, (SWASH[kind] + '.   Grey is the normal form, for size and joining only: draw your own swash around it.', '', ''), None)
            s.label(t, n)
        y = s.top - s.row*B.ROW_H; x = B.W - B.MX - B.LETTER_W - (1 if form == 'iso' else 2)*B.FORM_W; real_cell(s.c, x, y, form, dict(f))
        B.txt(s.c, f'uni{ord(t):04X}' + ('.fina' if form == 'fin' else '') + '.swsh', x+B.FORM_W-5, y-B.ROW_H+5, 6, B.SUB, 'UI', 'r'); return [s.n, R(x), R(B.H - y)]
    def place(s, kind, t, form, f, n):
        """draws one cell and returns page, x, y"""
        c, lx = s.c, B.W - B.MX - B.LETTER_W; size = B.FORM_W
        if kind == 'letter':
            key = t if size < 200 else t + ('12' if form in ('iso', 'ini') else '34')
            if getattr(s, 'key', None) != key or s.kind is None:
                if s.kind and s.open: s.row += 1; s.open = False
                if s.kind != 'Letters of other languages' or s.row == 3 or s.wide != (size > 200): s.start('Letters of other languages', False, ('Letters of other languages. Draw only the ones your languages use.', '', ''), None); s.wide = size > 200
                s.key = key; y = s.label(t, n)
                if t in ro:
                    for i in (1, 2): G.no_form(c, lx-(i+1)*G.FW, y)
            y = s.top - s.row*B.ROW_H; i = ['iso', 'ini', 'med', 'fin'].index(form); x = lx - (i+1)*size if size < 200 else lx - (i % 2 + 1)*size - 8
        else:
            what = s.last or {'lig': ('More ligatures', ('More ligatures: the sisters of the ligatures on the pages before', '', ''), ('Ligatures', 'التراكيب')), 'mark': ('More marks', ('Marks, shown over a dotted circle: do not trace the circle', '', ''), ('Marks', 'التشكيل'))}.get(kind, ('More digits and signs', ('Digits and signs of other languages', '', ''), ('Digits and signs', 'الأرقام والعلامات')))
            if s.kind and not s.flow and s.open: s.row += 1; s.open = False
            if s.kind != what[0] or s.row == 3: s.start(what[0], True, *what[1:])
            y = s.top - s.row*B.ROW_H; x = lx - (s.col+1)*size
            _, en, ar = next(q for q in B.COLS if q[0] == form) if kind == 'lig' else (0, '', n)
            G.fit(c, f['text'], lx + B.LETTER_W/2 + (1.5-s.col)*27, y-48, y-100, 25, 24, B.TEXT)
        shape = B.shape
        if kind == 'mark':                                   # the dotted circle comes first, and there is no start or end to number
            def first(q): run, adv = shape(q); return sorted(run, key=lambda g: g[0] != CIRCLE), adv
            dot, B.shape = B.dot, first; B.dot = lambda *a: None
            real_cell(c, x, y, form, dict(f)); B.dot, B.shape = dot, shape; B.draw_ar(c, ar, x+size-6, y-B.ROW_H+5, 10, B.SUB, 'r')
        else: real_cell(c, x, y, form, dict(f))
        if size > 200: en, ar = next(q for q in B.COLS if q[0] == form)[1:]
        if kind not in ('letter', 'mark') or size > 200: B.shape = real_shape; B.draw_ar(c, ar, x+size-6, y-13, 10.5, B.SUB, 'r'); B.shape = shape; B.txt(c, en, x+6, y-12, 7.5, B.SUB)
        if kind != 'letter': s.col += 1; s.row, s.col = s.row + s.col//4, s.col % 4
        return s.n, x, B.H - y
    def save(s):
        s.end(); assert s.n == PAGES, s.n; return s.c.getpdfdata()


SWASH = {'More swashes': 'Swash (swsh): the letters that share a body with the ones on the pages before, and the rest', 'Swashes of other languages': 'Swash (swsh): letters of other languages. Draw only the ones your languages use'}
sheet = Sheet()
board = canvas.Canvas(io.BytesIO(), pagesize=(B.W, B.H))            # the sample draws on this; only the geometry is kept
CMAP = B.TT.getBestCmap()
R = lambda v: round(v, 2)

# ---- letters: character, name, the worksheet letter with the same skeleton ('' = its own) ----
LETTERS = [l.split('/') for l in '''پ/پي/ب|ٹ/ٹي/ب|ٺ/ٺهي/ب|ټ/ټي/ب|ٽ/ٽي/ب|ٿ/ٿي/ب|ٻ/ٻي/ب|ڀ/ڀي/ب
چ/چيم/ح|ڃ/ڃي/ح|ڄ/ڄي/ح|ڇ/ڇي/ح|ځ/ځي/ح|څ/څي/ح
ڈ/ڈال/د|ډ/ډال/د|ڊ/ڊال/د|ڌ/ڌال/د|ڍ/ڍال/د|ڎ/ڎال/د|ڏ/ڏال/د
ڑ/ڑي/ر|ړ/ړي/ر|ڕ/ڕي/ر|ږ/ږي/ر|ڙ/ڙي/ر|ژ/ژي/ر|ښ/ښين/س|ڠ/ڠا/ع
ڤ/ڤي/ف|ڦ/ڦي/ف|ڢ/فاء مغربية/ف|ڥ/ڥي/ف|ڧ/قاف مغربية/ق|ڨ/ڨاف/ق
ک/كاف فارسية/|گ/گاف/|ګ/ګاف/|ڳ/ڳي/|ڱ/ڱي/|ڪ/ڪي/|ڭ/ڭاف/ك|ڬ/ڬي/ك|ݢ/ݢاف/|ݣ/ݣاف/
ڵ/ڵام/ل|ں/نون غنّة/ن|ڼ/ڼون/ن|ڻ/ڻون/ن|ڽ/ڽا/ن|ݨ/ݨون/ن
ھ/هاء دوچشمي/|ہ/هاء أوردية/|ۂ/ہاء بهمزة/|ۃ/تاء مربوطة أوردية/|ە/هاء كردية/ه|ۀ/هاء بياء صغيرة/ه
ۆ/واو مفتوحة/و|ۇ/واو بضمة/و|ۈ/واو بألف/و|ۋ/واو بثلاث/و|ۊ/واو بنقطتين/و|ۏ/واو بنقطة/و|ۅ/واو قرغيزية/و|ۉ/واو يو/و|ۄ/واو بحلقة/و|ٶ/واو بهمزة عالية/و|ٷ/واو بضمة وهمزة/و
ی/ياء فارسية/ى|ێ/ياء مفتوحة/ى|ې/ياء بنقطتين رأسيتين/ى|ۍ/ياء بذيل/ى|ے/ياء كبيرة/|ۓ/ياء كبيرة بهمزة/|ؠ/ياء كشميرية/ى|ٸ/ياء بهمزة عالية/ى
ٱ/ألف وصل/ا|ٲ/ألف بهمزة مموجة/ا|ٳ/ألف بهمزة مموجة تحتها/ا|ٵ/ألف بهمزة عالية/ا'''.replace('\n', '|').split('|')]
FA = '۰۱۲۳۴۵۶۷۸۹'
LANGS = [('fa', 'فارسي', 'پچژکگیۀ', FA + '٫٬'), ('ur', 'أوردو', 'پٹچڈڑژکگںھہۂۃیےۓ', FA + '۔٫٬'), ('ku', 'كردي', 'پچژڤڕڵۆۊێەکگیھڎ', ''),
         ('ps', 'بشتو', 'پټچځڅډړژږښکګگڼیېۍۀ', FA + '۔'), ('sd', 'سندي', 'ٻڀٺٽٿپڄڃچڇڌڏڊڍڙڦکڪگڳڱڻھی', FA + '۽۾۔'), ('ug', 'أويغوري', 'پچژگڭھەېۇۆۈۋ', ''),
         ('pa', 'بنجابي', 'پٹچڈڑژکگںݨھہۃیے', FA + '۔'), ('kk', 'كازاخي وقرغيزي', 'پچگڭھەۆۇۋۅۉٵٶٷٸ', ''), ('ms', 'جاوي', 'چڠڤݢڬڽۏک', ''),
         ('ma', 'مغاربي وأمازيغي', 'پچژڤڢڥڧڨڭگݣ', ''), ('ks', 'كشميري', 'پٹچڈڑژکگںھہیےٲٳۄۆؠ', FA + '۔'), ('ar', 'ألف الوصل وعلامات المصحف', 'ٱ', 'ۥۦ﴿﴾٭')]
SIGNS = {'٫': 'فاصلة عشرية', '٬': 'فاصلة الآلاف', '۔': 'نقطة أوردية', '۽': 'واو العطف السندية', '۾': 'في السندية', '﴿': 'قوس قرآني فاتح', '﴾': 'قوس قرآني غالق', '٭': 'نجمة', 'ۥ': 'واو صغيرة', 'ۦ': 'ياء صغيرة'}
DIGITS = dict(zip(FA, 'صفر واحد اثنان ثلاثة أربعة خمسة ستة سبعة ثمانية تسعة'.split()))
SH = 'ّ'
MARKS = [(SH + 'َ', 'شدة وفتحة'), (SH + 'ُ', 'شدة وضمة'), (SH + 'ِ', 'شدة وكسرة'), (SH + 'ً', 'شدة وفتحتان'), (SH + 'ٌ', 'شدة وضمتان'), (SH + 'ٍ', 'شدة وكسرتان'), (SH + 'ٰ', 'شدة وألف خنجرية'),
         ('َٔ', 'همزة وفتحة'), ('ُٔ', 'همزة وضمة'), ('ْٔ', 'همزة وسكون'), ('ِٕ', 'همزة وكسرة'),
         ('ٖ', 'ألف خنجرية تحت'), ('ٗ', 'ضمة مقلوبة'), ('٘', 'علامة الغنة'), ('ٚ', 'علامة رقم سبعة'), ('ۡ', 'سكون المصحف'), ('ࣰ', 'فتحتان متتابعتان'), ('ࣱ', 'ضمتان متتابعتان'), ('ࣲ', 'كسرتان متتابعتان'),
         ('ۥ', 'واو صغيرة'), ('ۦ', 'ياء صغيرة'), ('ۖ', 'علامة صلى'), ('ۗ', 'علامة قلى'), ('ۚ', 'علامة جواز الوقف'), ('ۘ', 'علامة الوقف اللازم'), ('ۙ', 'علامة لا')]

CIRCLE = B.shape('\u25cc')[0][0][0]
out, skipped = [], []


def right_only(ch):                                          # does a following beh stay isolated?
    run = [g for g, *_ in B.shape(ch + 'ب')[0]]; return any(g in run for g, *_ in B.shape('ب')[0] if g != 'space') and not set(g for g, *_ in B.shape(Z + 'ب')[0]) <= set(run)


def svg(run, x, y, k):
    pen = SVGPathPen(B.GS, ntos=lambda v: ('%.1f' % v).rstrip('0').rstrip('.'))
    for g, gx, gy in run: B.GS[g].draw(TransformPen(pen, (k, 0, 0, -k, x+gx*k, y-gy*k)))
    return pen.getCommands()


def analyse(text, k, like):
    """the numbered start and end and the red points, with the hints of the worksheet form of the same skeleton"""
    o = G.P.get(like, {}).get(k, {})
    for q in (o, {}):
        try:
            s, e, r = strokes.analyse(text, k, q.get('s'), q.get('e'), q.get('v', ()))
            if 'lift' in q: e = s + q['lift']
            return dict(text=text, start=s, end=e, red=r + q.get('x', []))
        except Exception: pass
    cs, _ = B.outline(text); p = [q for c in cs for q in c]; a, b = max(p), min(p)
    return dict(text=text, start='R' if k in ('med', 'fin') else a[:2], end='L' if k in ('ini', 'med') else b[:2], red=[])


def cell(kind, t, form, f, **more):
    f = dict(f); B.FORM_W, B.JOIN_X = (G.FW*1.9, 850) if t == 'ڪ' else (G.FW, 440); text = f['text']
    f0 = dict(f); B.form_cell(board, 0, B.H, form, f); g = f['_geo']; base = B.DRAW_H - B.BASE_OFF
    rel = lambda x, y: [R(x), R(B.H-y)]; run, adv = B.shape(text); ox = g['X'](0)
    p, px, py = sheet.place(kind, t, form, f0, more.get('n') or names.get(t)); o = dict(p=p, x=R(px), y=R(py), w=R(B.FORM_W), base=R(base), k=kind, t=t, f=form)
    if kind == 'mark': o['circle'] = svg([q for q in run if q[0] == CIRCLE], ox, base, B.S); run = [q for q in run if q[0] != CIRCLE]
    o['path'] = svg(run, ox, base, B.S)
    if form in ('med', 'fin'): o['jr'] = R(g['J']['R'])
    if form in ('med', 'ini'): o['jl'] = R(g['J']['L'])
    o['l0'], o['r0'] = R(ox), R(ox+adv*B.S)
    xs = [q[0] for k in B.outline(text)[0] for q in k]; o['b0'], o['b1'] = R(ox+min(xs)*B.S), R(ox+max(xs)*B.S)
    o['red'] = [rel(g['X'](q[0]), g['Y'](q[1])) for q in f['red']]; o['num'] = [rel(x, y) for x, y, *_ in g['nums']]
    out.append({**o, **more, 'id': f'{kind}:{t}:{form}'})


def rows(kind, t, ks, like, **more):
    forms = {k: analyse((Z if k in ('med', 'fin') else '') + t + (Z if k in ('ini', 'med') else ''), k, like) for k in ks}
    if kind == 'letter': FORMS[t] = forms
    B.FORM_W, B.BASE_OFF = G.FW, G.STD
    try: B.BASE_OFF = G.baseline_for(dict(char=t, forms=forms))
    except AssertionError: skipped.append(t); return
    for k in ks: cell(kind, t, k, forms[k], **more)
    B.BASE_OFF = G.STD


have = lambda t: all(ord(c) in CMAP for c in t)
langs = lambda chars: [l[0] for l in LANGS if all(c in l[2]+l[3] for c in chars)]
names, ro, FORMS = {}, '', {}
for ch, n, like in LETTERS:
    if not have(ch): skipped.append(ch); continue
    names[ch] = n; r = right_only(ch); ro += ch if r else ''
    rows('letter', ch, ['iso', 'fin'] if r else ['iso', 'ini', 'med', 'fin'], like, ex='lang', langs=langs(ch))
for ch in FA + ''.join(SIGNS):
    if have(ch): rows('digit' if ch in DIGITS else 'sign', ch, ['iso'], '', ex='lang', langs=langs(ch), n=DIGITS.get(ch) or SIGNS[ch])
    else: skipped.append(ch)

# ---- ligatures ----
START = ['بتثنيئ', 'جحخ', 'سش', 'صض', 'عغ', 'فق']; END = ['اأإآ', 'جحخ', 'رز', 'يىئ']
NEW = {'ب': 'پ', 'ج': 'چ', 'ك': 'کگ', 'ي': 'ی'}             # the letters of other languages that take part
glyphs = lambda t: [g for g, *_ in B.shape(t)[0] if g != 'space']
def plain(t, k):                                             # the same letters, simply joined
    n = []
    for i, ch in enumerate(t):
        a = i > 0 and t[i-1] not in G.RIGHT_ONLY or i == 0 and k in ('med', 'fin'); b = (i < len(t)-1 or k in ('ini', 'med')) and ch not in G.RIGHT_ONLY; n = glyphs((Z if a else '') + ch + (Z if b else '')) + n
    return n
listed = {t for t, _ in G.LIGS}; done = set()
for t, ks in G.LIGS:
    if t in G.WORDS or t in G.LIKE: continue
    opts = []
    for i, ch in enumerate(t):
        s = next((g for g in (START if i < len(t)-1 else END) if ch in g), ch); opts.append(s + ''.join(v for k, v in NEW.items() if k in s))
    for c in itertools.product(*opts):
        u = ''.join(c); new = [q for q in u if q not in G.NAME]
        if u in listed or u in done or (u.startswith('ل') and u[1:] in ('ا', 'أ', 'إ', 'آ')): continue
        fk = [G.FK[k] for k in ks if sorted(glyphs((Z if k in 'mf' else '') + u + (Z if k in 'nm' else ''))) != sorted(plain(u, G.FK[k]))]
        l = langs(new) if new else []
        if not fk or new and not l: continue
        done.add(u); rows('lig', u, fk, t, after=t, ex='lang' if new else 'lig', **(dict(langs=l) if new else {}))

# ---- marks ----
B.BASE_OFF = G.STD
for t, n in MARKS:
    if not have(t): skipped.append(n); continue
    s = '◌' + t; cs, _ = B.outline(s); run, adv = B.shape(s); f = dict(text=s, start=(0, 0), end=(0, 0), red=[], faint=True)
    ink = [q for q in cs if not (max(p[0] for p in q)-min(p[0] for p in q) < 50 and -130 < q[0][1] < 470)]; ys = [p[1] for q in ink for p in q]
    if t in (SH + '\u0650', SH + '\u064d'):                  # drawn as one sign the vowel sits right under the shadda, above the letter
        real, box = B.shape, lambda g: (lambda b: (B.GS[g].draw(b), b.bounds)[1])(BoundsPen(B.GS))
        c, a, b = [next(q for q in run if q[0] == real('\u25cc' + m)[0][-1][0] or q[0] == m) if m else next(q for q in run if q[0] == CIRCLE) for m in ('', *t)]
        A, V = box(a[0]), box(b[0]); bottom = 620; kas = (b[0], a[1] + (A[0]+A[2])/2 - (V[0]+V[2])/2, bottom - V[1]); sh = (a[0], a[1], bottom + V[3]-V[1] + 30 - A[1]); one = [c, kas, sh], adv
        B.shape = lambda q, real=real, one=one, s=s: ([*one[0]], one[1]) if q == s else real(q); ys = [bottom, sh[2] + A[3]]
        B.BASE_OFF = min(max(G.STD, -min(ys)*B.S + 2), B.DRAW_H - max(ys)*B.S - 2); cell('mark', t, 'iso', f, ex='mark', n=n); out[-1]['num'] = []; B.BASE_OFF, B.shape = G.STD, real; continue
    if not ink: skipped.append(n); continue
    B.BASE_OFF = min(max(G.STD, -min(ys)*B.S + 2), B.DRAW_H - max(ys)*B.S - 2); cell('mark', t, 'iso', f, ex='mark', n=n); out[-1]['num'] = []; B.BASE_OFF = G.STD

# ---- swashes: the cell of the letter, twice as wide, with the letter in the middle ----
where = {o['id']: o for o in json.load(open(os.path.join(HERE, 'src', 'template.json'), encoding='utf8'))['cells'] + out}; swash = {}
for kind, l in zip(SWASH, ([t for t in 'اأإآتثجخدذزشضطظغةؤىئ'], list(names))):
    for t in l:
        for k in ('iso', 'fin'):
            o = where[f'letter:{t}:{k}']; B.FORM_W, B.JOIN_X, B.BASE_OFF = G.FW*2, 850 if t == 'ڪ' else 440, B.DRAW_H - o['base']; f = dict(FORMS[t][k] if t in FORMS else G.form(t, k))
            swash[f'swash:{t}:{k}'] = sheet.swash(kind, t, k, f, names.get(t) or G.NAME[t][0])
            B.form_cell(board, 0, B.H, k, f); g = f['_geo']; x = (B.FORM_W - o['w'])/2; assert all(abs(a+x-u) < .02 and abs(b-B.H+v) < .02 for (a, b), (u, v, *_) in zip(o['num'], g['nums'])), t      # what the app works out is what is printed
B.FORM_W, B.JOIN_X, B.BASE_OFF = G.FW, 440, G.STD

# ---- added after the sheet was first handed out ----
sheet.last = 'Added glyphs', ('Added glyphs. The flat meem is typed as a meem with one kashida after it, at the end of a word', '', ''), ('Glyphs', 'المحارف')
for k in ('iso', 'fin'): cell('lig', 'مـ', k, FLAT_FORMS[k], ex='more', n='ميم منبسطة', after='مم')
for t, n in (('*', 'علامة النجمة'), ('~', 'تلدة')): rows('sign', t, ['iso'], '', ex='more', n=n, after='=')

assert len({o['id'] for o in out}) == len(out)
json.dump(dict(pages=PAGES, names=names, rightOnly=ro, langs=[[a, b] for a, b, *_ in LANGS], swash=swash, cells=out), open(os.path.join(HERE, 'src', 'extra.json'), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
from collections import Counter
print(Counter((o['k'], o['ex']) for o in out), os.path.getsize(os.path.join(HERE, 'src', 'extra.json'))); print('right only', ro); print('skipped', skipped)

# ---- one file for print: the first pages, then these, written compactly ----
from pypdf import PdfReader, PdfWriter
from pypdf.generic import NameObject, StreamObject
path = os.path.join(HERE, 'src', 'worksheet.pdf'); w = PdfWriter()
w.append(path, pages=(0, FIRST)); w.append(io.BytesIO(sheet.save()))
number = re.compile(rb'(?<![\w.#/])-?\d*\.\d{3,}')
short = lambda m: (b'%.2f' % float(m[0])).rstrip(b'0').rstrip(b'.') or b'0'
for k, page in enumerate(w.pages):                         # the first pages keep every digit: sheets handed out earlier are compared with them, pixel by pixel
    data = page['/Contents'].get_object().get_data()
    if k >= FIRST: data = b''.join(q if i % 2 else number.sub(short, q) for i, q in enumerate(re.split(rb'(\((?:\\.|[^\\()])*\))', data)))      # text in brackets stays as it is
    s = StreamObject(); s._data = zlib.compress(data, 9); s[NameObject('/Filter')] = NameObject('/FlateDecode'); page[NameObject('/Contents')] = w._add_object(s)
w.compress_identical_objects(remove_identicals=True, remove_orphans=True)
w.add_metadata({'/Title': 'Arabic Handwritten Typeface Worksheet'}); w.write(path); print(len(w.pages), 'pages', os.path.getsize(path))
