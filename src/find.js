// Finding glyphs by what one would type in a font editor: a form (.medi .init .fina .isol), a letter, its name, its code point, or several of them together.
const FORMS = [['med', ['medi', 'midi', 'middle', 'medial'], ['وسط', 'وسطي', 'وسطيه', 'متوسط', 'متوسطه']], ['ini', ['init', 'initial'], ['اول', 'اولي', 'اوليه', 'بدايه', 'ابتدائي', 'ابتدائيه', 'استهلالي', 'استهلاليه']],
  ['fin', ['fina', 'final'], ['اخر', 'نهائي', 'نهائيه', 'نهايه', 'اخيره']], ['iso', ['isol', 'isolated'], ['منفصل', 'منفصله', 'مفرد', 'مفرده', 'معزول', 'معزوله']]];
const SORTS = [['lig', ['liga', 'ligature'], ['تراكيب', 'تركيب']], ['swash', ['swsh', 'swash'], ['سواش']], ['mark', ['mark'], ['تشكيل', 'حركات', 'حركه']], ['digit', ['digit', 'number'], ['ارقام', 'رقم']], ['sign', ['sign', 'punct'], ['ترقيم', 'رموز']]];
const plain = s => s.normalize('NFC').toLowerCase().replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\u064b-\u0652]/g, ''), bare = s => s.replace(/^ال(?=..)/, '');
function word(w, cells) {                                        // one word of the search -> does this cell answer to it?
  const dot = w[0] === '.', s = dot ? w.slice(1).toLowerCase() : w.toLowerCase(), p = bare(plain(dot ? w.slice(1) : w)); if (!s) return () => true;
  const hits = l => l.filter(([, en, ar]) => en.some(n => dot ? n.startsWith(s) : n === s || n === s + 'l') || ar.some(n => dot ? n.startsWith(p) : n === p)).map(q => q[0]), f = hits(FORMS), k = hits(SORTS);
  if (f.length || k.length) return c => (f.includes(c.f) && (c.k === 'letter' || c.k === 'lig' || c.k === 'swash')) || k.includes(c.k); if (dot) return () => false;
  const u = s.match(/^(?:u\+?|uni|0x)?([0-9a-f]{4,6})$/); if (u) { const ch = String.fromCodePoint(Math.min(0x10FFFF, parseInt(u[1], 16))); return c => c.t.includes(ch); }
  const raw = w.normalize('NFC'); return [...raw].length === 1 ? c => c.k === 'letter' ? c.t === raw : c.t.includes(raw) : cells.some(c => c.t.includes(raw)) ? c => c.t.includes(raw) : (c, names) => names.some(n => plain(n).includes(p));
}
/** cells that answer to every word; names(c) -> what the cell is called, in any language */
export function find(text, cells, names) {
  const w = text.trim().replace(/(?<=[^\s.])\./g, ' .').split(/[\s،,_-]+/).filter(Boolean).map(q => word(q, cells)); return w.length ? cells.filter(c => { const n = names(c); return w.every(f => f(c, n)); }) : [];
}
