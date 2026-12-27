// Three linked MRI slices through the marker's point. Click or drag in one to move the point.
import { $, app, el, remember, s } from './state.js';

const PLANES = [['Axial', 0, 1, 2, 'R', 'L', 'A', 'P'], ['Coronal', 0, 2, 1, 'R', 'L', 'S', 'I'], ['Sagittal', 1, 2, 0, 'P', 'A', 'S', 'I']]; // name, across, up, through, letters: low x side, high x side, top, bottom
const COLORS = ['#ff6b6b', '#5fe08a', '#6b8cff'];
let views = [], radio = true; // radio: the person's right is on the left, as doctors view scans
try { radio = localStorage.getItem('mriFlip') !== '0'; } catch { /* private mode */ }

export function buildMri(move) {
  const { shape, origin, step } = app.brain.meta.t1;
  views = PLANES.map(([name, u, v, w]) => {
    const c = el('canvas', { width: shape[u], height: shape[v], tabIndex: -1 }), at = el('span', { className: 'fine' }), a = el('b'), b = el('b'), top = el('b'), low = el('b');
    c.setAttribute('role', 'img'); c.setAttribute('aria-label', `${name} MRI slice. Click to move the marker.`);
    const flip = () => radio && u === 0, go = (e) => { const r = c.getBoundingClientRect(); let x = (e.clientX - r.left) / r.width; if (flip()) x = 1 - x; const p = [...s.probe.at]; p[u] = origin[u] + Math.max(0, Math.min(1, x)) * (shape[u] - 1) * step; p[v] = origin[v] + (1 - Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))) * (shape[v] - 1) * step; move(p); };
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); go(e); }); c.addEventListener('pointermove', (e) => { if (e.buttons) go(e); });
    $('mri3').append(el('figure', {}, el('div', { className: 'mri' }, c, a, b, top, low), el('figcaption', {}, name, at)));
    return { name, u, v, w, c, at, letters: [a, b, top, low], flip, img: new ImageData(shape[u], shape[v]) };
  });
  $('mriFlip').checked = radio; $('mriFlip').oninput = (e) => { radio = e.target.checked; remember('mriFlip', radio ? '1' : '0'); drawMri(); };
}
export function drawMri() {
  if (!views.length || $('tab-locate').hidden) return;
  const { meta, d } = app.brain, { shape: n, origin: o, step } = meta.t1, stride = [1, n[0], n[0] * n[1]], vox = s.probe.at.map((p, a) => Math.max(0, Math.min(n[a] - 1, Math.round((p - o[a]) / step))));
  for (const q of views) {
    const { u, v, w, c, img } = q, x = c.getContext('2d'), base = vox[w] * stride[w], D = img.data, W = n[u], H = n[v], f = q.flip();
    for (let j = 0, k = 0; j < H; j++) for (let i = 0; i < W; i++, k += 4) { const t = d.t1[base + (f ? W - 1 - i : i) * stride[u] + (H - 1 - j) * stride[v]]; D[k] = D[k + 1] = D[k + 2] = 255 * Math.min(1, (t / 255) ** 1.3 * 1.15); D[k + 3] = 255; }
    x.putImageData(img, 0, 0); const px = (f ? W - 1 - vox[u] : vox[u]) + 0.5, py = H - 1 - vox[v] + 0.5;
    x.lineWidth = 1; for (const [col, a] of [[COLORS[v], [0, py, W, py, px]], [COLORS[u], [px, 0, px, H, py]]]) { const across = a[1] === a[3]; x.strokeStyle = col; x.beginPath(); if (across) { x.moveTo(0, py); x.lineTo(px - 6, py); x.moveTo(px + 6, py); x.lineTo(W, py); } else { x.moveTo(px, 0); x.lineTo(px, py - 6); x.moveTo(px, py + 6); x.lineTo(px, H); } x.stroke(); }
    const L = PLANES.find((p) => p[0] === q.name), side = u === 0 ? (f ? ['R', 'L'] : ['L', 'R']) : ['P', 'A']; [...side, L[6], L[7]].forEach((t, i) => { q.letters[i].textContent = t; });
    q.at.textContent = ` ${'xyz'[w]} = ${Math.round(s.probe.at[w])}`;
  }
}
