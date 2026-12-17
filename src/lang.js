// Two languages. Arabic is written in the code and the page; English sits beside it in tr(), and in EN for the fixed parts of the page.
import EN from './en.js';
export const en = document.documentElement.lang === 'en';
export const tr = (ar, e) => en ? e : ar;
export const comma = en ? ', ' : '، ';
export const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;                 // English only
export const named = n => (en && EN.names[n]) || n;         // names of letters, marks and signs
if (en) {
  const say = t => { const k = t.trim().replace(/\s+/g, ' '), v = EN.page[k]; return v == null ? t : t.replace(t.trim(), () => v); };
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT), l = []; while (walk.nextNode()) l.push(walk.currentNode);
  for (const n of l) if (n.nodeType === 3) { if (n.data.trim() && !/SCRIPT|STYLE/.test(n.parentNode.tagName)) n.data = say(n.data); } else for (const a of ['title', 'aria-label', 'placeholder']) if (n.hasAttribute(a)) n.setAttribute(a, say(n.getAttribute(a)));
  document.title = 'Yadawi'; document.querySelector('meta[name=description]').content = 'Draw the Arabic letters online or on a PDF sheet, and get a font file ready to use.';
}
