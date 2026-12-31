// Placing the brain in the viewer's head: size, height, eye alignment, recenter.
import * as THREE from 'three';
import { $, app, FIT0, fitKey, remember, s } from './state.js';
import { adjust, BRIDGE, brainMid, faceCam, fit, head, hooks, isFace, recenterOrbit, setFollow, setSpin, lookFrom, snapView, st, wake } from './stage.js';
import { sync } from './ui.js';

export function applyFit() {
  const f = s.fit; adjust.position.set(BRIDGE.x + f.side / 10, BRIDGE.y + f.height / 10, BRIDGE.z + f.depth / 10);
  adjust.rotation.x = THREE.MathUtils.degToRad(f.tilt); adjust.scale.set(f.width / 100, 1, f.length / 100).multiplyScalar(f.size / 100);
  // Resize about the brain's middle, so changing the size does not also move it.
  const c = brainMid.clone().applyMatrix4(fit.matrix); adjust.position.add(c.clone().sub(c.clone().multiply(adjust.scale)).applyEuler(adjust.rotation));
  $('sizeVal').textContent = `${Math.round(f.size)}%`; $('heightVal').textContent = `${f.height > 0 ? '+' : ''}${Math.round(f.height)} mm`;
  faceCam.fov = f.lens; faceCam.updateProjectionMatrix();
  remember(fitKey(), JSON.stringify(f)); wake();
}
export function nudge(key, by) { const e = $(key); s.fit[key] = Math.max(+e.min, Math.min(+e.max, s.fit[key] + by)); sync(); applyFit(); }
export function resetFit() { Object.assign(s.fit, FIT0); sync(); applyFit(); }

// Find the face again from scratch and center the brain on it (or where eye alignment put it). Size, height and fine adjustments are kept.
export function recenter() {
  if (!isFace()) { setSpin(false); recenterOrbit(); lookFrom([0.62, 0.23, 0.75]); return; }
  s.fit.side = s.fit.eyeSide; sync(); applyFit(); setFollow(true); snapView(); st.tracker?.reset(); st.newFrame = true; note('Recentered.');
}
let noteTimer;
export function note(t, stay) { $('fitNote').textContent = t; clearTimeout(noteTimer); if (t && !stay) noteTimer = setTimeout(() => { $('fitNote').textContent = ''; }, 5000); }
export function hideBrain(on) { // video only: the camera picture with nothing drawn on it
  st.hidden = on; $('hide').setAttribute('aria-pressed', on); $('videoOnly').setAttribute('aria-pressed', on); $('cam').setAttribute('aria-pressed', isFace() && !on); $('hide').textContent = on ? 'Show brain' : 'Hide brain'; wake();
}

// ---- eyes: centers measured on the template MRI (MNI mm), replaced by a person's own if imported; drawn as plain 25 mm spheres
let EYES = [new THREE.Vector3(34.4, 59, -43.2), new THREE.Vector3(-34.5, 59, -43)]; // subject's right, left: same order as tracker.pupils
export const eyes = new THREE.Group(); eyes.visible = false; const eyeMats = [];
for (const i of [0, 1]) for (const [r, color, opacity] of [[12.5, '#ffffff', 0.18], [1.5, '#4ff', 0.8]]) {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false }); eyeMats.push([mat, opacity]);
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 20), mat); m.userData.eye = i; m.renderOrder = 9; eyes.add(m);
}
hooks.drawn.push(() => { for (const [m, o] of eyeMats) m.opacity = o * st.fade; });
export function showEyes(on) { eyes.visible = on; $('eyes').checked = on; wake(); }

// Someone looking into the lens has pupil, eye center and camera in one line, so the eye centers should project onto the pupils.
let aligning = null;
const endAlign = () => { aligning = null; $('align').disabled = false; };
export function startAlign() {
  if (!isFace()) return;
  aligning = { shifts: [], until: performance.now() + 4000 }; showEyes(true); $('align').disabled = true; note('Look straight into the camera…', true);
}
function eyeOffset() { // how far, in mm along the head's own axes, the brain must move
  const T = Math.tan(THREE.MathUtils.degToRad(faceCam.fov / 2)), P = st.tracker.pupils;
  const tx = (P[0][0] + P[1][0]) / 2, ty = (P[0][1] + P[1][1]) / 2, headQ = new THREE.Quaternion().setFromRotationMatrix(head.matrix);
  head.updateMatrixWorld(true);
  const err = (dx, dy) => {
    const [a, b] = EYES.map((e) => { const v = e.clone().applyMatrix4(fit.matrixWorld).add(new THREE.Vector3(dx / 10, dy / 10, 0).applyQuaternion(headQ)); return [v.x / (-v.z * T * faceCam.aspect), v.y / (-v.z * T)]; });
    return [(a[0] + b[0]) / 2 - tx, (a[1] + b[1]) / 2 - ty];
  };
  let x = 0, y = 0;
  for (let k = 0; k < 4; k++) { // Newton steps; nearly linear, so this converges at once
    const e = err(x, y), ex = err(x + 1, y), ey = err(x, y + 1), a = ex[0] - e[0], b = ey[0] - e[0], c = ex[1] - e[1], d = ey[1] - e[1], D = a * d - b * c;
    x -= (d * e[0] - b * e[1]) / D; y -= (a * e[1] - c * e[0]) / D;
  }
  return [x, y];
}
hooks.tracked.push((now) => {
  if (!aligning) return;
  const fwd = new THREE.Vector3(0, 0, 1).transformDirection(head.matrix), toCam = new THREE.Vector3().setFromMatrixPosition(head.matrix).negate().normalize();
  if (st.tracker.pupils && fwd.angleTo(toCam) < 0.45) aligning.shifts.push(eyeOffset());
  const q = aligning.shifts; if (q.length < 20 && now < aligning.until) return;
  endAlign();
  if (q.length < 5) return note('Could not see both eyes. Face the camera in good light and try again.');
  const mid = (k) => q.map((v) => v[k]).sort((a, b) => a - b)[q.length >> 1], side = s.fit.side + mid(0), height = s.fit.height + mid(1);
  if (Math.abs(side) > 30 || Math.abs(height) > 80) return note('That would move the brain too far. Select Recenter, then try again.');
  const was = s.fit.height; s.fit.side = s.fit.eyeSide = Math.round(side * 10) / 10; s.fit.height = Math.round(height * 10) / 10; sync(); applyFit();
  const up = s.fit.height - was; note(`Aligned. ${Math.abs(up) < 0.5 ? 'Height was already right.' : `Moved ${Math.abs(up).toFixed(0)} mm ${up > 0 ? 'up' : 'down'}.`}`);
});
hooks.mode.push(() => { endAlign(); note(''); if (!isFace()) showEyes(false); });
export function attachEyes() {
  const p = app.brain.meta.person; if (p) EYES = p.eyes.map((e) => new THREE.Vector3(...e));
  for (const m of eyes.children) m.position.copy(EYES[m.userData.eye]);
  app.brain.group.add(eyes);
}
