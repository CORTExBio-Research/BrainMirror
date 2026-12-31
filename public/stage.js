// The picture: renderer, cameras, camera/3D modes, zoom and the frame loop.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { $, app, FIT0, s, status, ZOOM_MAX, reducedMotion } from './state.js';

let gl;
try { gl = new THREE.WebGLRenderer({ canvas: $('gl'), alpha: true, antialias: true, premultipliedAlpha: false }); } catch (e) {
  status('This browser cannot draw 3D graphics. In Chrome, open chrome://settings/system, turn on "Use graphics acceleration when available", then relaunch Chrome.');
  throw e;
}
export const renderer = gl, scene = new THREE.Scene(), ctx = $('video').getContext('2d');
export const faceCam = new THREE.PerspectiveCamera(FIT0.lens, 16 / 9, 5, 1500); // units in cm; the field of view is the webcam's lens angle
export const freeCam = new THREE.PerspectiveCamera(35, 16 / 9, 1, 400); freeCam.position.set(24, 9, 30);
export const orbit = new OrbitControls(freeCam, $('gl'));
orbit.enableDamping = true; orbit.enableZoom = false; orbit.autoRotateSpeed = 1.4; // scrolling uses the same zoom in both modes
export const head = new THREE.Group(), adjust = new THREE.Group(), fit = new THREE.Group();
head.matrixAutoUpdate = false; head.add(adjust); adjust.add(fit); scene.add(head);

// MNI mm -> the tracker's standard face (cm; x to the subject's left, y up, z out of the face).
// Anchored at the bridge of the nose, which sits at MNI (0, 84.5, -42) on the template's own skin.
const NASION = [0, 84.5, -42], PITCH = -11, SCALE = 0.1015;
export const BRIDGE = new THREE.Vector3(0, 2.9, 5.3), brainMid = new THREE.Vector3(0, -18, 8);
adjust.position.copy(BRIDGE);
fit.matrixAutoUpdate = false;
const headMid = new THREE.Vector3(); // follows the head, so moving the brain never moves the picture
// person: an imported brain's own nose bridge, and its scale. The tracker works with a standard-size face, so a real head is scaled by its eye distance.
export function placeBrain(person) {
  const n = person?.nasion ?? NASION, k = person?.scale ?? SCALE;
  fit.matrix.makeRotationX(THREE.MathUtils.degToRad(PITCH))
    .multiply(new THREE.Matrix4().set(-1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1))
    .multiply(new THREE.Matrix4().makeScale(k, k, k))
    .multiply(new THREE.Matrix4().makeTranslation(-n[0], -n[1], -n[2]));
  headMid.set(0, 0, -15).applyMatrix4(fit.matrix).add(BRIDGE);
}
placeBrain();

export const pose = new THREE.Matrix4();
export const st = { mode: 'free', source: null, tracker: null, stream: null, fade: 1, faceSeen: false, hidden: false, newFrame: false };
export const isFace = () => st.mode === 'face';
export const camera = () => (isFace() ? faceCam : freeCam);
export const hooks = { mode: [], tracked: [], before: [], drawn: [] }; // other modules add callbacks here

// The 3D view only redraws when something changed, to spare the battery.
let busy = 60;
export const wake = (frames = 30) => { busy = Math.max(busy, frames); };
for (const t of ['input', 'click', 'keydown', 'wheel', 'pointerdown']) addEventListener(t, () => wake(), { capture: true, passive: true });
orbit.addEventListener('change', () => wake(2));

let shift = 0; // moves the 3D picture right, in points, to clear a wide card
export function shiftView(px) { shift = px; layout(); }
function layout() {
  const b = $('stage').getBoundingClientRect(); if (!b.width || !b.height) return;
  const aspect = isFace() ? (st.source.videoWidth || st.source.naturalWidth) / (st.source.videoHeight || st.source.naturalHeight) : b.width / b.height;
  const w = Math.min(b.width, b.height * aspect), h = w / aspect;
  $('frame').style.width = `${w}px`; $('frame').style.height = `${h}px`;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false);
  for (const c of [faceCam, freeCam]) { c.aspect = aspect; c.updateProjectionMatrix(); }
  if (shift && w > 760 && !isFace()) freeCam.setViewOffset(w, h, -shift, 0, w, h); else freeCam.clearViewOffset();
  if (isFace()) { $('video').width = st.source.videoWidth || st.source.naturalWidth; $('video').height = st.source.videoHeight || st.source.naturalHeight; }
  wake();
}
new ResizeObserver(layout).observe($('stage'));

export function setMode(m) {
  st.mode = m; $('frame').classList.toggle('mirror', m === 'face'); document.body.dataset.mode = m; orbit.enabled = m === 'free';
  $('video').hidden = m === 'free'; $('free').setAttribute('aria-pressed', m === 'free'); $('cam').setAttribute('aria-pressed', m === 'face');
  if (m === 'free') { head.matrix.identity(); st.fade = 1; status(); orbit.target.copy(center()); } else { st.fade = 0; st.faceSeen = false; snap = true; setSpin(false); }
  for (const f of hooks.mode) f(m);
  layout();
}
const center = () => { head.updateMatrixWorld(true); return brainMid.clone().applyMatrix4(fit.matrixWorld); };
export const recenterOrbit = () => orbit.target.copy(center());

export function stopCamera() { st.stream?.getTracks().forEach((t) => t.stop()); st.stream = null; st.source = null; }
export async function startCamera() {
  if (st.stream) return;
  $('cam').disabled = $('videoOnly').disabled = true;
  try {
    status('Waiting for camera permission…');
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('this browser does not offer camera access here. Open the page at http://localhost');
    st.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, facingMode: 'user' } });
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = st.stream; await v.play();
    const mine = st.stream;
    mine.getVideoTracks()[0].addEventListener('ended', () => { if (st.stream === mine) { stopCamera(); setMode('free'); status('The camera stopped. Select Camera to reconnect.'); } });
    const tick = () => { if (st.stream !== mine) return; st.newFrame = true; v.requestVideoFrameCallback(tick); };
    await useSource(v); tick();
  } catch (e) {
    console.error(e); stopCamera(); setMode('free');
    status(e.name === 'NotAllowedError' ? (navigator.userAgent.includes('BrainMirrorApp') ? 'Camera access is off. Turn on BrainMirror in System Settings > Privacy & Security > Camera, then reopen the app.' : 'Camera access is blocked. Allow it in the address bar and in System Settings > Privacy & Security > Camera.')
      : e.name === 'NotFoundError' ? 'No camera found.' : e.name === 'NotReadableError' ? 'Another app may be using the camera. Close it and try again.' : `Could not start the camera: ${e.message}`);
  } finally { $('cam').disabled = $('videoOnly').disabled = false; }
}
export async function useSource(source) {
  if (!st.tracker) { status('Loading face tracking…'); st.tracker = await (await import('./tracker.js')).createTracker(); }
  st.source = source; setMode('face'); st.newFrame = true;
}

// ---- 3D view: standard directions, spin
let turn = null;
const DIRS = { front: [0, 0, 1], back: [0, 0, -1], left: [1, 0, 0], right: [-1, 0, 0], top: [0, 1, -0.002], bottom: [0, -1, 0.002] }; // the subject's own sides; front is up from above and below
export function lookFrom(dir) { // a side's name, or a direction from the brain's middle
  if (isFace()) return;
  const to = new THREE.Spherical().setFromVector3(Array.isArray(dir) || dir.isVector3 ? new THREE.Vector3(...dir) : new THREE.Vector3(...DIRS[dir])).makeSafe();
  setSpin(false); turn = to; wake(90); if (reducedMotion) stepTurn(10);
}
function stepTurn(dt) {
  const now = new THREE.Spherical().setFromVector3(freeCam.position.clone().sub(orbit.target)), k = 1 - Math.exp(-dt * 7);
  const dTheta = THREE.MathUtils.euclideanModulo(turn.theta - now.theta + Math.PI, 2 * Math.PI) - Math.PI, dPhi = turn.phi - now.phi, done = Math.hypot(dTheta, dPhi) < 0.004;
  now.theta += done ? dTheta : dTheta * k; now.phi += done ? dPhi : dPhi * k; now.makeSafe();
  freeCam.position.copy(orbit.target).add(new THREE.Vector3().setFromSpherical(now)); if (done) turn = null;
}
export const faceRegion = (r) => { // turn so a cortical region faces the viewer
  if (isFace() || r.kind !== 'cortex') return;
  const d = new THREE.Vector3(...r.center).applyMatrix4(fit.matrixWorld).sub(orbit.target);
  d.x = Math.sign(d.x) * Math.max(Math.abs(d.x), 4); d.y = Math.max(-2, Math.min(4, d.y)); lookFrom(d.normalize());
};
export function setSpin(on) { orbit.autoRotate = on; $('spin').setAttribute('aria-pressed', on); if (on) turn = null; wake(); }
orbit.addEventListener('start', () => { turn = null; setSpin(false); });

// ---- zoom: `view` is the part of the camera picture on screen (-1..1, y up; h = fraction of its height)
export const view = { cx: 0, cy: 0, h: 1 }; let seenAt = 0, snap = true;
export const snapView = () => { snap = true; };
function updateView(dt) {
  const h = 1 / s.zoom, ease = snap ? 1 : 1 - Math.exp(-dt * 10); view.h += (h - view.h) * ease;
  if (Math.abs(view.h - h) < 0.002) view.h = h;
  if (s.follow && st.faceSeen) {
    head.updateMatrixWorld(true);
    const p = headMid.clone().applyMatrix4(head.matrixWorld), T = Math.tan(THREE.MathUtils.degToRad(faceCam.fov / 2)), e = snap ? 1 : 1 - Math.exp(-dt * 6);
    view.cx += (p.x / (-p.z * T * faceCam.aspect) - view.cx) * e; view.cy += (p.y / (-p.z * T) - view.cy) * e; snap = false;
  }
  const m = 1 - view.h; view.cx = Math.max(-m, Math.min(m, view.cx)); view.cy = Math.max(-m, Math.min(m, view.cy));
  const F = 1000, W = F * faceCam.aspect;
  faceCam.setViewOffset(W, F, ((view.cx + 1) / 2 - view.h / 2) * W, ((1 - view.cy) / 2 - view.h / 2) * F, W * view.h, F * view.h);
}
export function setZoom(z) {
  s.zoom = Math.max(1, Math.min(ZOOM_MAX, z)); $('zoom').value = Math.log2(s.zoom); $('zoomVal').textContent = `${s.zoom.toFixed(1)}×`;
  freeCam.zoom = s.zoom; freeCam.updateProjectionMatrix(); wake();
}
export function setFollow(on) { s.follow = on; $('follow').checked = on; }

// ---- anatomical direction letters at the edges of the picture
const AXES = [['L', 1, 0, 0], ['R', -1, 0, 0], ['S', 0, 1, 0], ['I', 0, -1, 0], ['A', 0, 0, 1], ['P', 0, 0, -1]];
const NAMES = { L: 'Left', R: 'Right', S: 'Superior', I: 'Inferior', A: 'Anterior', P: 'Posterior' };
function placeLetters() {
  const q = camera().getWorldQuaternion(new THREE.Quaternion()).invert().multiply(new THREE.Quaternion().setFromRotationMatrix(head.matrix)), flip = isFace() ? -1 : 1;
  const v = AXES.map(([n, x, y, z]) => [n, new THREE.Vector3(x, y, z).applyQuaternion(q)]);
  for (const [id, x, y] of [['oR', flip, 0], ['oL', -flip, 0], ['oT', 0, 1], ['oB', 0, -1]]) {
    const [n, d] = v.reduce((a, b) => (b[1].x * x + b[1].y * y > a[1].x * x + a[1].y * y ? b : a)), e = $(id);
    if (e.textContent !== n) { e.textContent = n; e.title = NAMES[n]; }
    e.style.opacity = st.fade > 0.5 && !st.hidden && d.x * x + d.y * y > 0.75 ? 1 : 0;
  }
}

// ---- frame loop: the brain is drawn over the same video frame its pose came from, so the two never drift apart
let last = performance.now(), acc = 0, still = false;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const { brain, sim } = app;
  if (isFace() && st.source) {
    if (st.newFrame) {
      st.newFrame = st.source instanceof HTMLImageElement;
      const W = $('video').width, H = $('video').height;
      if (st.tracker.detect(st.source, W, H, now, { steadiness: s.fit.steadiness, lens: s.fit.lens, view }, pose)) { head.matrix.copy(pose); st.faceSeen = true; seenAt = now; }
      else if (now - seenAt > 300) st.faceSeen = false; // ride out single missed frames
      for (const f of hooks.tracked) f(now);
      updateView(dt);
      const w = W * view.h, h = H * view.h;
      ctx.drawImage(st.source, ((view.cx + 1) / 2) * W - w / 2, ((1 - view.cy) / 2) * H - h / 2, w, h, 0, 0, W, H);
      if (s.dim > 0 && !st.hidden) { ctx.fillStyle = `rgba(8,11,16,${s.dim})`; ctx.fillRect(0, 0, W, H); }
      status(st.faceSeen || st.hidden ? '' : 'Looking for your face. Face the camera in good light.');
    }
    const goal = st.faceSeen ? 1 : 0; st.fade += Math.sign(goal - st.fade) * Math.min(Math.abs(goal - st.fade), dt * 4);
  } else {
    if (turn) { stepTurn(dt); wake(2); }
    orbit.update(dt);
    if (!s.activity && !orbit.autoRotate && busy-- <= 0) { // nothing moves: one last picture with every fiber, then rest
      busy = 0; if (still || !(brain.chosen > brain.limit)) return; still = true; brain.drawUpTo(Infinity);
    } else if (still) { still = false; brain.drawUpTo(brain.limit); }
  }
  if (s.activity) {
    acc = Math.min(acc + dt * s.speed, 0.2); while (acc >= 1 / 60) { sim.step(1 / 60); acc -= 1 / 60; }
    brain.updateActivity(sim); brain.shared.uTime.value += dt * s.speed;
  }
  brain.shared.uFade.value = st.fade; brain.group.visible = st.fade > 0.01 && !st.hidden; brain.links.visible = st.fade > 0.5 && !st.hidden;
  for (const f of hooks.before) f(now);
  renderer.render(scene, camera()); placeLetters();
  for (const f of hooks.drawn) f(now);
}
export const start = () => requestAnimationFrame(frame);
