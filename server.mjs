// Local-only static server. The CSP keeps the page from contacting any other host.
// Imported brains are personal, so they live outside this folder and are only served to pages opened on this computer.
import { spawn } from 'node:child_process';
import http from 'node:http';
import { createReadStream, readdirSync, readFileSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const data = process.platform === 'win32' ? process.env.APPDATA || path.join(os.homedir(), 'AppData/Roaming') : process.platform === 'darwin' ? path.join(os.homedir(), 'Library/Application Support') : process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local/share');
const brains = process.env.BRAINS || path.join(data, 'BrainMirror/brains');
const mounts = [
  ['/brains/', brains],
  ['/vendor/three/', 'node_modules/three/'],
  ['/vendor/vision/', 'node_modules/@mediapipe/tasks-vision/'],
  ['/', 'public/'],
];
const types = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css',
  json: 'application/json', wasm: 'application/wasm', png: 'image/png' };
const csp = "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' blob: data:; media-src 'self' blob:; worker-src 'self' blob:; connect-src 'self' blob: data:";
const port = Number(process.env.PORT) || 5178;

// Imported brains: [{ id, name }]. A folder without a readable meta.json is left out.
function listBrains() {
  let ids = []; try { ids = readdirSync(brains); } catch { /* none imported yet */ }
  return ids.filter((id) => /^[a-z0-9-]+$/.test(id)).flatMap((id) => {
    try { return [{ id, name: JSON.parse(readFileSync(path.join(brains, id, 'meta.json'), 'utf8')).person.name }]; } catch { return []; }
  }).sort((a, b) => a.name.localeCompare(b.name));
}

http.createServer((req, res) => {
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '')) { res.writeHead(403).end('Local use only'); return; } // stops other websites reaching in under their own name
  let url;
  try { url = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { res.writeHead(400).end(); return; }
  if (url === '/') url = '/index.html';
  if (url === '/brains.json') { res.writeHead(200, { 'Content-Type': types.json, 'Cache-Control': 'no-store' }).end(JSON.stringify(listBrains())); return; }
  const [prefix, dir] = mounts.find(([p]) => url.startsWith(p));
  const base = path.resolve(root, dir) + path.sep;
  const file = path.join(base, url.slice(prefix.length));
  let st;
  try { st = statSync(file); } catch { /* handled below */ }
  if (!file.startsWith(base) || !st?.isFile()) { res.writeHead(404).end('Not found'); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(file).slice(1)] || 'application/octet-stream',
    'Content-Length': st.size, 'Content-Security-Policy': csp, 'Cache-Control': prefix === '/brains/' ? 'no-store' : 'no-cache' });
  createReadStream(file).pipe(res);
}).on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is in use. If BrainMirror is already running, open http://localhost:${port}` : e.message); process.exit(1); })
  .listen(port, '127.0.0.1', () => {
    const url = `http://localhost:${port}`; console.log(`BrainMirror: ${url}\nKeep this window open while you use it.`);
    if (process.argv.includes('--open')) spawn(...{ win32: ['cmd', ['/c', 'start', '""', url]], darwin: ['open', [url]] }[process.platform] ?? ['xdg-open', [url]], { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  });
