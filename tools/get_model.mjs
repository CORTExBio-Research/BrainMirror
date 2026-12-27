// Downloads Google's face model once, during setup, and checks it is the exact file this app was tested with.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const URL_ = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const SHA = '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff';
const dir = fileURLToPath(new URL('../public/models/', import.meta.url)), file = dir + 'face_landmarker.task';
const ok = (b) => createHash('sha256').update(b).digest('hex') === SHA;

if (existsSync(file) && ok(readFileSync(file))) process.exit(0);
try {
  console.log('Downloading the face model from Google (3.8 MB)…');
  const r = await fetch(URL_); if (!r.ok) throw new Error(`the server answered ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer()); if (!ok(b)) throw new Error('the file does not match the expected checksum');
  mkdirSync(dir, { recursive: true }); writeFileSync(file, b);
} catch (e) { console.error(`Could not get the face model: ${e.message}. Check your connection and run npm install again.`); process.exit(1); }
