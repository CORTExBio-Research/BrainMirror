// Builds dist/: everything BrainMirror needs in one folder of plain files, with compressed data.
// npm run site: for any https website. The browser then gets the face model from Google when the camera is first used.
// With --app: the copy inside the Mac app, which may not contact any other host.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const forApp = process.argv.includes('--app'), root = fileURLToPath(new URL('..', import.meta.url)), out = path.join(root, 'dist'), at = (...p) => path.join(root, ...p);
if (!existsSync(at('node_modules/three'))) { console.error('Run npm install first.'); process.exit(1); }
rmSync(out, { recursive: true, force: true }); mkdirSync(out);
cpSync(at('public'), out, { recursive: true, filter: (f) => !f.endsWith('.DS_Store') && !/public\/(data\/.+|models)/.test(f.split(path.sep).join('/')) });
const copy = (from, to) => { mkdirSync(path.dirname(path.join(out, to)), { recursive: true }); cpSync(at(from), path.join(out, to)); };
for (const f of ['LICENSE', 'build/three.module.js', 'build/three.core.js', 'examples/jsm/controls/OrbitControls.js']) copy(`node_modules/three/${f}`, `vendor/three/${f}`);
for (const f of ['LICENSE', 'NOTICE', 'vision_bundle.mjs', ...readdirSync(at('node_modules/@mediapipe/tasks-vision/wasm')).filter((f) => f.startsWith('vision_wasm_internal')).map((f) => `wasm/${f}`)]) copy(`node_modules/@mediapipe/tasks-vision/${f}`, `vendor/vision/${f}`);
for (const f of ['THIRD_PARTY.md', 'LICENSE', 'NOTICE']) copy(f, f);

const meta = JSON.parse(readFileSync(at('public/data/meta.json'), 'utf8')); let bytes = 0;
for (const f of readdirSync(at('public/data')).filter((f) => f.endsWith('.bin'))) { const z = gzipSync(readFileSync(at('public/data', f)), { level: 9 }); bytes += z.length; writeFileSync(path.join(out, 'data', `${f}.gz`), z); }
writeFileSync(path.join(out, 'data/meta.json'), JSON.stringify({ ...meta, packed: true, bytes }));

// A website cannot send its own headers everywhere, so the rule that keeps the page from contacting other hosts goes into the page.
const csp = readFileSync(at('server.mjs'), 'utf8').match(/const csp = ([\s\S]*?);\r?\n/)[1].split('" +').map((s) => s.trim().replace(/^"|"$/g, '')).join(' ').replace(/ +/g, ' ').replace(/connect-src 'self'/, (m) => (forApp ? m : `${m} https://storage.googleapis.com`));
const page = path.join(out, 'index.html'); writeFileSync(page, readFileSync(page, 'utf8').replace(/<meta charset="?utf-8"?>/i, (m) => `${m}\n<meta http-equiv="Content-Security-Policy" content="${csp}">`));
if (!readFileSync(page, 'utf8').includes('Content-Security-Policy')) throw new Error('index.html has no charset tag to put the content rule after');
const size = (d) => readdirSync(d, { withFileTypes: true }).reduce((t, e) => t + (e.isDirectory() ? size(path.join(d, e.name)) : statSync(path.join(d, e.name)).size), 0);
console.log(`Built dist/ (${Math.round(size(out) / 1e6)} MB)`);
