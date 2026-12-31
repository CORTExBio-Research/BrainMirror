// Saves what is on screen as a picture or a short video. Everything stays on this computer until the person shares it.
import { $, app, el, status } from './state.js';
import { camera, hooks, isFace, renderer, scene, st, wake } from './stage.js';
import { labels } from './look.js';

const NOTE = () => (app.brain.meta.person ? 'BrainMirror · brain shape from an MRI scan; fibers from an average template' : 'BrainMirror · average template brain, not a personal scan');
let heading = () => '';
export const setHeading = (f) => { heading = f; };

function compose(c, maxW = Infinity) {
  const src = renderer.domElement, k = Math.min(1, maxW / src.width), W = Math.round((src.width * k) / 2) * 2, H = Math.round((src.height * k) / 2) * 2;
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  const x = c.getContext('2d'), u = W / $('frame').clientWidth;
  if (isFace()) { x.save(); x.translate(W, 0); x.scale(-1, 1); x.drawImage($('video'), 0, 0, W, H); x.drawImage(src, 0, 0, W, H); x.restore(); } else {
    const g = x.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, Math.max(W, H) * 0.65); g.addColorStop(0, '#1a2432'); g.addColorStop(1, '#0a0d12');
    x.fillStyle = g; x.fillRect(0, 0, W, H); x.drawImage(src, 0, 0, W, H);
  }
  if (isFace() && st.hidden) return; // video only: nothing to label
  x.textBaseline = 'middle';
  for (const l of labels) if (l.shown) {
    x.fillStyle = 'rgba(12,17,24,.82)'; x.fillRect(l.x * u, (l.y - l.h / 2) * u, l.w * u, l.h * u);
    x.fillStyle = l.el.style.getPropertyValue('--c'); x.fillRect(l.x * u, (l.y - l.h / 2) * u, 3 * u, l.h * u);
    x.fillStyle = '#e9eef4'; x.font = `${12 * u}px system-ui`; x.fillText(l.el.textContent, (l.x + 10) * u, l.y * u);
  }
  x.font = `600 ${13 * u}px system-ui`; x.fillStyle = 'rgba(233,238,244,.8)';
  for (const [id, px, align] of [['oL', 14, 'left'], ['oR', W / u - 14, 'right']]) if ($(id).style.opacity === '1') { x.textAlign = align; x.fillText($(id).textContent, px * u, H / 2); }
  x.textAlign = 'left'; const t = heading(), y = H / u - 20;
  x.shadowColor = '#000'; x.shadowBlur = 6 * u;
  if (t) { x.font = `600 ${17 * u}px system-ui`; x.fillStyle = '#fff'; x.fillText(t, 16 * u, (y - 22) * u); }
  x.font = `${12 * u}px system-ui`; x.fillStyle = 'rgba(233,238,244,.85)'; x.fillText(NOTE(), 16 * u, y * u); x.shadowBlur = 0;
}
function save(blob, ext) {
  const d = new Date(), p = (n) => String(n).padStart(2, '0'), a = el('a', { href: URL.createObjectURL(blob), download: `BrainMirror ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}.${ext}` });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 600000);
}
export async function snapshot() {
  app.brain.drawUpTo(Infinity); renderer.render(scene, camera()); app.brain.drawUpTo(app.brain.limit); // every fiber; the picture must be read in the same step it is drawn
  const c = document.createElement('canvas'); compose(c);
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  $('flash').animate([{ opacity: 0.6 }, { opacity: 0 }], 350); save(blob, 'png'); return blob;
}

let rec = null;
export function toggleRecording() {
  if (rec) { rec.stop(); return; }
  const type = ['video/mp4;codecs=avc1.4d002a', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => globalThis.MediaRecorder?.isTypeSupported(t));
  if (!type) { status('Video recording is not available in this browser.'); return; }
  const canvas = document.createElement('canvas'), parts = [], t0 = performance.now(); compose(canvas, 1600);
  const r = new MediaRecorder(canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 12e6 });
  r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  r.onstop = () => { rec = null; show(); if (parts.length) save(new Blob(parts, { type: type.split(';')[0] }), type.includes('mp4') ? 'mp4' : 'webm'); };
  r.start(1000);
  // the video keeps the size it started with, so a resized window ends the recording
  const size = [renderer.domElement.width, renderer.domElement.height];
  rec = { stop: () => r.state !== 'inactive' && r.stop(), draw: () => (size[0] === renderer.domElement.width && size[1] === renderer.domElement.height ? compose(canvas, 1600) : rec.stop()), t0 }; show();
}
const show = () => { $('record').setAttribute('aria-pressed', !!rec); $('recTime').textContent = rec ? `${Math.floor((performance.now() - rec.t0) / 1000)} s` : ''; };
hooks.drawn.push((now) => {
  if (!rec) return; wake(5); rec.draw(); if (rec) { show(); if (now - rec.t0 > 120000) rec.stop(); }
});
hooks.mode.push(() => rec?.stop());
export const isRecording = () => !!rec;
