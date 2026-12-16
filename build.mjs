import { build } from 'esbuild';
import fs from 'node:fs';
const r = await build({ entryPoints: ['src/app.js'], bundle: true, minify: true, write: false, format: 'iife', target: ['es2022'], legalComments: 'none', logLevel: 'warning',
  define: { 'import.meta.url': '""' }, loader: { '.json': 'json' }, external: ['canvas', 'fs', 'http', 'https', 'url', 'module', 'path2d'] });
const b64 = f => fs.readFileSync(f).toString('base64'), F = 'node_modules/@fontsource-variable/alexandria/files/alexandria-';
const face = (f, range) => `@font-face{font-family:Alexandria;font-weight:100 900;font-display:swap;src:url(data:font/woff2;base64,${b64(F + f + '-wght-normal.woff2')}) format("woff2");unicode-range:${range}}`;
const css = face('arabic', 'U+0600-06FF,U+0750-077F,U+200C-200E,U+2010-2011,U+FB50-FDFF,U+FE70-FEFF') + face('latin', 'U+0000-00FF,U+2000-206F') + fs.readFileSync('src/style.css', 'utf8');
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const put = { '/*CSS*/': css, '/*PDF*/': b64('src/worksheet.pdf'), '/*JS*/': js, '/*VER*/': new Date().toLocaleString('en-GB', { timeZone: 'Asia/Riyadh', dateStyle: 'short', timeStyle: 'short' }) };
let html = fs.readFileSync('src/index.html', 'utf8'); for (const k in put) html = html.replace(k, () => put[k]);
fs.writeFileSync('index.html', html); console.log('index.html', (html.length / 1e6).toFixed(2), 'MB');
