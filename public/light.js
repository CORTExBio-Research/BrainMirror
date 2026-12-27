// One light rig for the fibers, the cortex and the deep structures.
// Lights point toward the light in camera space: x right, y up, z toward the viewer. Colors are display values, used as they are.
import * as THREE from 'three';
import { $, app, remember, s } from './state.js';
import { camera, head, hooks, isFace, renderer, wake } from './stage.js';
import { Shadows } from './shadow.js';

// lights: [x, y, z, color, intensity, specular]; the first is the key light, which the sliders move.
// ambient is the light that reaches the shadow side; its cool tint keeps that side colored instead of gray.
export const RIGS = {
  dramatic: { name: 'Dramatic', lights: [[-0.85, 0.30, 0.45, '#ffe0bd', 1.35, 0.8], [0.65, 0.55, -0.50, '#6fb6ff', 1.10, 1.0]], ambient: 0.10, tint: '#4f78d8', kd: 1.10, ks: 0.20, shine: 40, form: 1.00, shadow: 1 },
  rim: { name: 'Key + rim', lights: [[-0.55, 0.50, 0.67, '#ffffff', 0.95, 0.6], [0.80, 0.25, -0.55, '#9ec9ff', 1.00, 1.0]], ambient: 0.26, tint: '#7aa3ff', kd: 1.00, ks: 0.16, shine: 30, form: 0.85, shadow: 0.75 },
  soft: { name: 'Soft studio', lights: [[-0.50, 0.50, 0.70, '#fff4e8', 0.75, 0.4], [0.60, 0.10, 0.80, '#cfe0ff', 0.45, 0.0]], ambient: 0.42, tint: '#b4c8ff', kd: 0.95, ks: 0.10, shine: 22, form: 0.55, shadow: 0.5 },
  backlit: { name: 'Backlit', lights: [[0.15, 0.55, -0.82, '#fff0d8', 1.30, 1.0], [0, 0, 1, '#bcd4ff', 0.30, 0.0]], ambient: 0.28, tint: '#8fb0ff', kd: 1.00, ks: 0.18, shine: 34, form: 0.50, shadow: 0.3 },
  top: { name: 'Top', lights: [[0, 1, 0.25, '#fffaf0', 1.15, 0.6], [-0.30, -0.90, 0.30, '#8fb4ff', 0.20, 0.0]], ambient: 0.20, tint: '#6f9bff', kd: 1.05, ks: 0.14, shine: 26, form: 0.95, shadow: 0.9 },
  side: { name: 'Side', lights: [[1, 0.15, 0.25, '#fff0dc', 1.20, 0.6]], ambient: 0.16, tint: '#6f9bff', kd: 1.10, ks: 0.14, shine: 28, form: 1.00, shadow: 0.9 },
};
const CAMERA_AMBIENT = 0.24; // least ambient light over the camera picture, so the shadow side stays visible on a face
const WIDTH = 2; // fiber width in screen points
const DEG = Math.PI / 180, raw = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

// Slider positions for a rig: around = 0 in front, -90 from the left, 180 behind; height = 90 straight above.
export function rigDefaults(preset) {
  const r = RIGS[preset] ?? RIGS.dramatic, [x, y, z] = r.lights[0];
  return { preset, around: Math.round(Math.atan2(x, z) / DEG), height: Math.round(Math.asin(y / Math.hypot(x, y, z)) / DEG), shadow: r.shadow, width: WIDTH, fade: 0.4, shine: r.ks };
}
s.light = { ...rigDefaults('dramatic'), head: false };
try { const v = JSON.parse(localStorage.getItem('light') || '{}'); if (v.preset === 'off' || RIGS[v.preset]) Object.assign(s.light, rigDefaults(v.preset === 'off' ? 'dramatic' : v.preset), v); } catch { /* ignore a bad saved rig */ }

const dirs = [new THREE.Vector3(), new THREE.Vector3()], q = new THREE.Quaternion(), qh = new THREE.Quaternion();
export function applyLight() {
  const u = app.brain.shared, L = s.light, r = RIGS[L.preset]; u.uLit.value = r ? 1 : 0;
  if (r) {
    dirs[0].set(Math.sin(L.around * DEG) * Math.cos(L.height * DEG), Math.sin(L.height * DEG), Math.cos(L.around * DEG) * Math.cos(L.height * DEG));
    const l2 = r.lights[1]; l2 ? dirs[1].set(l2[0], l2[1], l2[2]).normalize() : dirs[1].set(0, 0, 0);
    r.lights.concat([[0, 0, 0, '#000000', 0, 0]]).slice(0, 2).forEach(([, , , c, k, spec], i) => { u.uLC.value[i].fromArray(raw(c).map((v) => v * k)); u.uLS.value.setComponent(i, spec); });
    u.uKd.value = r.kd; u.uKs.value = L.shine; u.uShine.value = r.shine; u.uForm.value = r.form; u.uDimK.value = L.fade;
  }
  freshStart(); // a change by hand gives full quality another try
  remember('light', JSON.stringify(L)); wake();
}

// Full quality gets another try after a change by hand.
export function freshStart() { level = 0; slow.length = spent = 0; app.brain.setLimit(Infinity); $('lightNote').textContent = ''; limitNote(); }
export function limitNote() { const { chosen, limit } = app.brain; $('countNote').textContent = $('countNote2').textContent = chosen > limit ? `Showing ${limit.toLocaleString()} ${isFace() ? 'at a time' : 'while the brain is moving, and all of them when it stops,'} to keep the picture smooth.` : ''; }

// ---- self-shadows
let shadows = null, lastFrame = 0; const slow = [], inv = new THREE.Matrix3(), mv = new THREE.Matrix4(), local = [new THREE.Vector3(), new THREE.Vector3()];
export const getShadows = () => shadows;
function castShadows(now) {
  const u = app.brain.shared, on = s.light.shadow > 0 && app.brain.shown > 0 && level < 2;
  if (on) {
    shadows ??= new Shadows(app.brain); const cam = camera(), g = app.brain.group; cam.updateMatrixWorld(); g.updateWorldMatrix(true, false);
    inv.setFromMatrix4(mv.multiplyMatrices(cam.matrixWorldInverse, g.matrixWorld)).invert();
    local.forEach((v, i) => { v.copy(u.uL.value[i]); if (v.lengthSq() > 0.5) v.applyMatrix3(inv).normalize(); });
    shadows.setQuality(level ? 0.5 : 1); if (shadows.update(renderer, local)) wake(20);
  }
  u.uShadow.value = on ? s.light.shadow : 0;
}
// Keeps about 30 frames a second over the camera and 20 in the 3D view: if most of the last 45 frames were slower, steps down to coarser shadows, no shadows, then thin lines. With very many fibers it draws fewer at a time instead.
let level = 0, spent = 0;
const NOTES = ['', 'Shadows are coarser to keep the picture smooth.', 'Shadows are off to keep the picture smooth.', 'Shadows are off and fibers are thin to keep the picture smooth.'];
function guard(now) {
  const dt = now - lastFrame; lastFrame = now; if (!(dt > 0)) return;
  if (dt > 1000 || document.hidden) { slow.length = spent = 0; return; } // paused or in the background, not slow
  slow.push(dt > (isFace() ? 36 : 50) ? 1 : 0); // the 3D view can turn a little less smoothly in return for more fibers
  spent += dt; if (slow.length < 45 && (spent < 1200 || slow.length < 8)) return;
  const bad = slow.reduce((a, b) => a + b, 0) > slow.length / 2, typical = spent / slow.length; slow.length = spent = 0; if (!bad) return;
  const n = Math.min(app.brain.chosen, app.brain.limit), dense = n > 30000, lit = app.brain.shared.uLit.value > 0;
  if (dense) { app.brain.setLimit(Math.max(12000, Math.round((n * Math.max(0.3, Math.min(0.8, (isFace() ? 28 : 40) / typical))) / 1000) * 1000)); limitNote(); return; } // with this many fibers, their number is what costs time
  if (level > 2 || !lit) return;
  level = s.light.shadow > 0 ? level + 1 : 3; if (level === 3 && !s.light.width) return;
  $('lightNote').textContent = `${NOTES[level]} Move any lighting slider to try again.`;
}
const view = new THREE.Vector2();
export const quality = () => level;

// The lights keep to the screen, or turn with the head. The camera picture is mirrored, so left and right swap there.
hooks.before.push((now) => {
  const u = app.brain.shared;
  app.brain.setWidth(u.uLit.value && level < 3 ? s.light.width : 0, renderer.getDrawingBufferSize(view), renderer.domElement.width / $('frame').clientWidth);
  if (!u.uLit.value) { u.uKey.value.set(-0.45, 0.65, 0.62); u.uFill.value.set(0.7, -0.15, 0.5); return; }
  dirs.forEach((d, i) => { const v = u.uL.value[i].copy(d); if (isFace()) v.x = -v.x; if (s.light.head) v.applyQuaternion(qh.setFromRotationMatrix(head.matrix)).applyQuaternion(camera().getWorldQuaternion(q).invert()); });
  u.uKey.value.copy(u.uL.value[0]); u.uFill.value.copy(u.uL.value[1]);
  const r = RIGS[s.light.preset]; u.uAmb.value.fromArray(raw(r.tint)).multiplyScalar(isFace() ? Math.max(r.ambient, CAMERA_AMBIENT) : r.ambient);
  u.uThin.value = isFace() ? 1 : 0; // over a real face, unlit fibers also turn more see-through, so they don't look like dark scribbles
  guard(now); castShadows(now);
});
hooks.mode.push(() => { if (app.brain) freshStart(); }); // the camera and the 3D view differ in speed
