import { build } from 'esbuild';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
// index.html holds the page and its styles. Everything heavy is a file in assets/, named after its content so browsers keep it for good.
// The worksheet and the code that reads it (PDF.js) are fetched only when someone downloads or uploads a sheet.
const kept = new Set();
function asset(name, data) {
  const i = name.lastIndexOf('.'), file = `${name.slice(0, i)}-${createHash('sha256').update(data).digest('hex').slice(0, 10)}${name.slice(i)}`;
  fs.mkdirSync('assets', { recursive: true }); if (!fs.existsSync('assets/' + file)) fs.writeFileSync('assets/' + file, data); kept.add(file); return file;
}
const json = { name: 'json', setup(b) { b.onLoad({ filter: /\.json$/ }, a => ({ contents: `export default JSON.parse(${JSON.stringify(JSON.stringify(JSON.parse(fs.readFileSync(a.path, 'utf8'))))})`, loader: 'js' })); } };      // read faster than the same data as code
const bundle = async (entry, define, globalName) => (await build({ entryPoints: [entry], bundle: true, minify: true, write: false, format: 'iife', globalName, target: ['es2022'], legalComments: 'none', logLevel: 'warning', charset: 'utf8', plugins: [json], define, external: ['canvas', 'fs', 'http', 'https', 'url', 'module', 'path2d'] })).outputFiles[0].contents;
const F = 'node_modules/@fontsource-variable/alexandria/files/alexandria-', font = f => 'assets/' + asset(f + '.woff2', fs.readFileSync(F + f + '-wght-normal.woff2')), arabic = font('arabic');
const face = (src, range) => `@font-face{font-family:Alexandria;font-weight:100 900;font-display:swap;src:url(${src}) format("woff2");unicode-range:${range}}`;
const css = face(arabic, 'U+0600-06FF,U+0750-077F,U+200C-200E,U+2010-2011,U+FB50-FDFF,U+FE70-FEFF') + face(font('latin'), 'U+0000-00FF,U+2000-206F') + fs.readFileSync('src/style.css', 'utf8') + fs.readFileSync('src/ui.css', 'utf8');
const reader = asset('reader.js', await bundle('src/read.js', { 'import.meta.url': '""' }, 'yadawiReader')), sheet = fs.readFileSync('src/worksheet.pdf'), pdf = asset('worksheet.pdf', sheet);
const pdfjs = asset('folder.js', `yadawiSheet=${JSON.stringify(sheet.toString('base64'))}`);      // the same sheet for a page opened straight from its folder, where fetch is not allowed; kept out of git and the site
const inline = { name: 'wasm', setup(b) { b.onLoad({ filter: /harfbuzzjs[\\/]dist[\\/]index\.mjs$/ }, a => {      // the wasm goes inside the script, handed over at start instead of fetched
  const s = fs.readFileSync(a.path, 'utf8'), t = s.replace('init(await createHarfBuzz());', 'import wasm from "./harfbuzz.wasm"; const ready = createHarfBuzz({ wasmBinary: wasm, locateFile: () => "" }).then(init);').replace('export { ', 'export { ready, ');
  if (t === s || !t.includes('export { ready')) throw new Error('harfbuzzjs changed: check src/hb.js'); return { contents: t, loader: 'js' }; }); } };
const hb = asset('hb.js', (await build({ entryPoints: ['src/hb.js'], bundle: true, minify: true, write: false, format: 'iife', target: ['es2022'], legalComments: 'none', logLevel: 'error', loader: { '.wasm': 'binary' }, plugins: [inline], external: ['module', 'fs', 'path', 'url'] })).outputFiles[0].contents);
const app = asset('app.js', await bundle('src/app.js', { __READER__: JSON.stringify('./' + reader), __PDF__: JSON.stringify('./' + pdf), __PDFJS__: JSON.stringify('./' + pdfjs), __HB__: JSON.stringify('./' + hb) }));
const put = { '/*CSS*/': css, '/*FONT*/': arabic, '/*APP*/': 'assets/' + app, '/*VER*/': new Date().toLocaleString('en-GB', { timeZone: 'Asia/Riyadh', dateStyle: 'short', timeStyle: 'short' }) };
let html = fs.readFileSync('src/index.html', 'utf8'); for (const k in put) html = html.replace(k, () => put[k]);
fs.writeFileSync('index.html', html); for (const f of fs.readdirSync('assets')) if (!kept.has(f)) fs.rmSync('assets/' + f);
const size = f => (fs.statSync(f).size / 1e6).toFixed(2); console.log(`index.html ${size('index.html')} MB, ${[...kept].map(f => f + ' ' + size('assets/' + f)).join(', ')}`);
