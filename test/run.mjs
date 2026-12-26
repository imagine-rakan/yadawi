// Opens the page in the Chrome of this computer with test/page.js added to the app, and waits for what it reports.
import { build } from 'esbuild'; import fs from 'node:fs'; import http from 'node:http'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';
const chrome = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(f => f && fs.existsSync(f));
if (!chrome) { console.error('Chrome was not found. Set CHROME to its path.'); process.exit(1); }
const join = { name: 'join', setup(b) { b.onLoad({ filter: /src[\\/]app\.js$/ }, a => ({ contents: fs.readFileSync(a.path, 'utf8') + '\n' + fs.readFileSync('test/page.js', 'utf8') })); } };
const app = (await build({ entryPoints: ['src/app.js'], bundle: true, write: false, format: 'iife', target: ['es2022'], plugins: [join], define: { __ONLY__: JSON.stringify(process.argv[2] || ''), __MODE__: JSON.stringify(process.argv[3] || 'all'), __READER__: '""', __PDF__: '""', __PDFJS__: '""', __HB__: JSON.stringify('./' + fs.readdirSync('assets').find(f => /^hb-.*\.js$/.test(f))) }, external: ['canvas', 'fs', 'http', 'https', 'url', 'module', 'path2d'], logLevel: 'error' })).outputFiles[0].contents;
const types = { html: 'text/html', js: 'text/javascript', woff2: 'font/woff2', wasm: 'application/wasm' }; let told; const said = new Promise(r => { told = r; });
const server = http.createServer((q, r) => {
  if (q.method === 'POST') { let t = ''; q.on('data', d => { t += d; }); q.on('end', () => { r.end(); told(JSON.parse(t)); }); return; }
  const f = /^\/(\?|$)/.test(q.url) ? 'index.html' : decodeURIComponent(q.url.slice(1).split('?')[0]), data = /^assets\/app-/.test(f) ? app : f === 'index.html' || /^assets\/[\w.-]+$/.test(f) && fs.existsSync(f) ? fs.readFileSync(f) : null;
  r.writeHead(data ? 200 : 404, { 'content-type': types[f.split('.').pop()] || 'application/octet-stream' }); r.end(data || '');
}).listen(0, '127.0.0.1');
await new Promise(r => server.on('listening', r)); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yadawi-test-'));
const p = spawn(chrome, ['--headless=new', '--no-first-run', '--window-size=1400,900', `--user-data-dir=${dir}`, `http://127.0.0.1:${server.address().port}/`], { stdio: 'ignore' });
const out = await Promise.race([said, new Promise(r => setTimeout(() => r([['the page answered within 90 seconds', 'no answer']]), 90000))]);
const gone = new Promise(r => p.on('exit', r)); p.kill(); await gone; server.close(); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* Chrome still holds it */ }
for (const [name, bad] of out) console.log(bad ? `FAIL  ${name}\n      ${bad}` : `ok    ${name}`); process.exit(out.some(o => o[1]) ? 1 : 0);
