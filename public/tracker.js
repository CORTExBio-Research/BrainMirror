import { FaceLandmarker, FilesetResolver } from './vendor/vision/vision_bundle.mjs';
import * as THREE from 'three';

const T0 = Math.tan(THREE.MathUtils.degToRad(63 / 2)); // the tracker always assumes a 63 degree lens
const ANCHOR = new THREE.Vector3(0, 1, 4); // middle of the face, cm; its place and size in the picture are trusted
// A crop is centred at cx, cy (-1..1, y up) and covers fractions w, h of the frame. Crops other than FULL are square in pixels.
const FULL = { cx: 0, cy: 0, w: 1, h: 1 };
const lim = (v, m) => Math.max(-m, Math.min(m, v));
const square = (cx, cy, h, aspect) => { const w = h / aspect; return { cx: lim(cx, 1 - w), cy: lim(cy, 1 - h), w, h }; };
// Where to look when no face is found: the whole picture, the zoomed area, then tiles from the middle outwards.
const TILES = [0.2, 0.75, -0.6].flatMap((y) => [0, -0.35, 0.35, -0.75, 0.75].map((x) => [x, y]));

// Head pose in cm, corrected for the camera's real lens angle. Small (distant) faces are tracked in an enlarged crop.
export async function createTracker() {
  const files = await FilesetResolver.forVisionTasks('./vendor/vision/wasm');
  // Local copies carry or fetch the model themselves; a website copy gets it from Google.
  let model = './models/face_landmarker.task'; const local = await fetch(model, { method: 'HEAD' }).catch(() => null);
  if (local?.status === 502) throw new Error('The face tracker could not be downloaded. Check your internet connection and try again. It is only needed once.');
  if (!local?.ok) model = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
  const make = (delegate) => FaceLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: model, delegate },
    runningMode: 'VIDEO', numFaces: 1, outputFacialTransformationMatrixes: true,
  });
  let lm;
  try { lm = await make('GPU'); } catch (e) { console.warn('GPU tracking unavailable, using CPU', e); lm = await make('CPU'); }

  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3();
  const sp = new THREE.Vector3(), sq = new THREE.Quaternion();
  let has = false, last = 0, lastTs = 0, speed = 0, spin = 0, crop = FULL, misses = 0, scan = 0;
  const alpha = (cutoff, dt) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));

  // Undo the assumed lens: keep the face where it is in the picture, but at its true distance and direction.
  function correct(aspect, lens) {
    const T = Math.tan(THREE.MathUtils.degToRad(lens / 2));
    const p = ANCHOR.clone().applyQuaternion(quat).add(pos), z = -p.z;
    const nx = crop.cx + (p.x / (z * T0 * ((crop.w / crop.h) * aspect))) * crop.w, ny = crop.cy + (p.y / (z * T0)) * crop.h;
    const z2 = (z * T0) / (crop.h * T), q = new THREE.Vector3(nx * T * aspect * z2, ny * T * z2, -z2);
    quat.premultiply(new THREE.Quaternion().setFromUnitVectors(p.clone().normalize(), q.clone().normalize()));
    pos.copy(q).sub(ANCHOR.clone().applyQuaternion(quat));
  }

  const blank = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }); blank.getContext('2d').fillRect(0, 0, 64, 64);

  return {
    // Forget the current face: an empty picture makes the tracker drop it, so the next frame is searched afresh.
    reset() { lastTs += 1; lm.detectForVideo(blank, lastTs); has = false; crop = FULL; misses = scan = 0; },
    landmarks: null, pupils: null, // pupils: [x, y] of each in the whole picture, -1..1 with y up get crop() { return crop; },
    // `view` is the zoomed area on screen ({cx, cy, h}; -1..1 with y up, h = fraction of the frame height).
    detect(source, W, H, now, { steadiness, lens, view }, out) {
      const ts = Math.max(now, lastTs + 1); lastTs = ts;
      let input = source;
      if (crop.h < 1) {
        const w = W * crop.w, h = H * crop.h;
        canvas.height = Math.round(Math.min(720, Math.max(360, h))); canvas.width = canvas.height;
        ctx.drawImage(source, ((crop.cx + 1) / 2) * W - w / 2, ((1 - crop.cy) / 2) * H - h / 2, w, h, 0, 0, canvas.width, canvas.height);
        input = canvas;
      }
      this.pupils = null;
      const r = lm.detectForVideo(input, ts), m = r.facialTransformationMatrixes?.[0];
      this.landmarks = r.faceLandmarks?.[0] ?? null;
      if (!m) {
        if (now - last > 400) has = false;
        if (++misses > 3) {
          const k = scan++ % (TILES.length + 2), A = W / H;
          crop = k === 0 ? FULL : k === 1 ? square(view.cx, view.cy, view.h, A) : square(...TILES[k - 2], 0.42, A);
        }
        return false;
      }
      misses = scan = 0;
      this.pupils = [468, 473].map((i) => this.landmarks[i]).map((p) => [crop.cx + (2 * p.x - 1) * crop.w, crop.cy + (1 - 2 * p.y) * crop.h]);
      new THREE.Matrix4().fromArray(m.data).decompose(pos, quat, scl);
      correct(W / H, lens);
      const dt = Math.min(0.2, Math.max(0.001, (now - last) / 1000)); last = now;
      if (!has) { sp.copy(pos); sq.copy(quat); speed = spin = 0; has = true; }
      // One Euro filter: steady when still, quick when moving.
      const k = alpha(1, dt), min = 6 * (1 - steadiness) + 0.4;
      speed += k * (pos.distanceTo(sp) / dt - speed);
      spin += k * (quat.angleTo(sq) / dt - spin);
      sp.lerp(pos, alpha(min + 0.25 * speed, dt));
      sq.slerp(quat, alpha(min + 5 * spin, dt));
      out.compose(sp, sq, scl);

      // Choose the next crop, changing it only when the face has clearly outgrown or left the current one.
      const a = this.landmarks[10], b = this.landmarks[152], size = Math.hypot((a.x - b.x) * (W / H) * (crop.w / crop.h), a.y - b.y);
      const u = (a.x + b.x) - 1, v = 1 - (a.y + b.y);
      if (size < 0.2 || (crop.h < 1 && (size > 0.6 || Math.abs(u) > 0.45 || Math.abs(v) > 0.45))) {
        const h = Math.min(1, Math.max(0.06, size * crop.h * 2.8));
        crop = h > 0.85 ? FULL : square(crop.cx + u * crop.w, crop.cy + v * crop.h, h, W / H);
      }
      return true;
    },
  };
}
