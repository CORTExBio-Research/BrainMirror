// The 3-axis marker: a point in the brain, with lines out through the scalp. It is part of the brain, so it follows the head.
// Finds what lies at the point, and the fibers that run through or end there.
import * as THREE from 'three';
import { CUT_RANGE } from './brain.js';
import { $, app, brainId, remember, s } from './state.js';
import { camera, hooks, isFace, st, wake } from './stage.js';
import { applyScene, labels, subTitle, title } from './look.js';

export const AXIS_COLORS = ['#ff6b6b', '#5fe08a', '#6b8cff']; // as in the fiber direction key: left-right, front-back, up-down
const FLUID = 45, group = new THREE.Group();
const key = () => `probe:${brainId.now || 'average'}`;
export const keepPlace = () => remember(key(), JSON.stringify({ at: s.probe.at, r: s.probe.r }));
let onFound = () => {}, onMove = () => {}, solids = [], boxes = null, surfaceEnd = 0, pending = 0, done = 0, dots = [], rods = [], ball, reach;

// ---- what is at a point
// Closed shapes as flat triangle lists, grouped by structure, so "is it inside?" is a count of crossings along one line.
function buildSolids() {
  const { d, meta } = app.brain, out = [];
  const add = (kind, pos, idx, from, count, id) => {
    const by = new Map();
    for (let t = from; t < from + count; t += 3) { const k = id[idx[t]]; if (!by.has(k)) by.set(k, []); by.get(k).push(idx[t], idx[t + 1], idx[t + 2]); }
    for (const [i, tri] of by) {
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const v of tri) for (let a = 0; a < 3; a++) { const x = pos[v * 3 + a]; if (x < lo[a]) lo[a] = x; if (x > hi[a]) hi[a] = x; }
      out.push({ kind, i, pos, tri: Uint32Array.from(tri), lo, hi });
    }
  };
  if (d.parts) add('sub', d.parts.pos, d.parts.idx, 0, d.parts.idx.length, d.parts.id); // finer parts first: they win over the structure around them
  add('region', d.pos, d.idx, ...meta.sections.subcortical, d.reg);
  surfaceEnd = 0; for (let k = 0; k < meta.sections.subcortical[0]; k++) if (d.idx[k] >= surfaceEnd) surfaceEnd = d.idx[k] + 1;
  const { tp } = d, N = meta.npts; boxes = new Int16Array(meta.ntracts * 6); // the box around each fiber, to skip far ones quickly
  for (let i = 0; i < meta.ntracts; i++) for (let a = 0; a < 3; a++) { let lo = 32767, hi = -32768; for (let k = 0, o = i * N * 4 + a; k < N; k++, o += 4) { const x = tp[o]; if (x < lo) lo = x; if (x > hi) hi = x; } boxes[i * 6 + a] = lo; boxes[i * 6 + 3 + a] = hi; }
  return out;
}
// Where a line along one axis through p crosses triangles: positions on that axis.
function crossings(pos, tri, n, p, ax) {
  const u = (ax + 1) % 3, v = (ax + 2) % 3, pu = p[u] + 1.3e-4, pv = p[v] + 1.7e-4, hits = []; // the tiny offset avoids hitting edges exactly
  for (let t = 0; t < n; t += 3) {
    const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3, au = pos[a + u] - pu, bu = pos[b + u] - pu, cu = pos[c + u] - pu;
    if ((au > 0 && bu > 0 && cu > 0) || (au < 0 && bu < 0 && cu < 0)) continue;
    const av = pos[a + v] - pv, bv = pos[b + v] - pv, cv = pos[c + v] - pv, wa = bu * cv - bv * cu, wb = cu * av - cv * au, wc = au * bv - av * bu;
    if (!((wa >= 0 && wb >= 0 && wc >= 0) || (wa <= 0 && wb <= 0 && wc <= 0))) continue;
    const sum = wa + wb + wc; if (sum) hits.push((wa * pos[a + ax] + wb * pos[b + ax] + wc * pos[c + ax]) / sum);
  }
  return hits;
}
const inside = (o, p) => p.every((x, a) => x >= o.lo[a] && x <= o.hi[a]) && crossings(o.pos, o.tri, o.tri.length, p, 0).filter((x) => x > p[0]).length % 2 === 1;

// { type: sub | region | white | plain (no name in the atlas) | fluid | outside, i, near, area, depth }. near = closest surface region.
export function locate(p) {
  const { d, meta } = app.brain, hit = solids.find((o) => inside(o, p));
  if (hit) return { type: hit.kind, i: hit.i };
  // Closest surface point, and closest one with a region name. The surface also lines the ventricles, which have no name.
  const end = surfaceEnd; let bestAny = 1e9, best = 1e9, v = 0, bare = false;
  for (let k = 0, o = 0; k < end; k++, o += 3) {
    const x = d.pos[o] - p[0], y = d.pos[o + 1] - p[1], z = d.pos[o + 2] - p[2], q = x * x + y * y + z * z; if (q >= best) continue;
    if (q < bestAny) { bestAny = q; bare = d.reg[k] >= meta.nr; }
    if (d.reg[k] < meta.nr) { best = q; v = k; }
  }
  const depth = Math.sqrt(best), near = d.reg[v], area = (d.parts?.mesh[v] ?? 0) - 1;
  const { shape, origin, step } = meta.t1, [x, y, z] = p.map((q, a) => Math.round((q - origin[a]) / step)), mri = d.t1[x + shape[0] * (y + shape[1] * z)] ?? 0;
  if (depth <= (mri < FLUID ? 2 : 4)) return { type: 'region', i: near, near, area, depth };
  if (mri < FLUID) { // the MRI is empty outside the brain and dark in fluid. Fluid if there is brain on every side, otherwise outside
    const around = [0, 1, 2].every((a) => { const c = crossings(d.pos, d.idx, meta.sections.subcortical[0], p, a); return c.some((q) => q > p[a]) && c.some((q) => q < p[a]); });
    return { type: around ? 'fluid' : 'outside', near, depth };
  }
  if (meta.regions[near].kind === 'cerebellum') return { type: 'region', i: near, near, depth };
  return { type: bare && bestAny < 9 ? 'plain' : 'white', near, depth };
}

// Every stored fiber that comes within r mm.
export function fibersAt(p, r, endsOnly) {
  const { tp, tm } = app.brain.d, { npts: N, ntracts } = app.brain.meta, [px, py, pz] = p.map((x) => x * 100), R = (r * 100) ** 2, all = [], ends = new Map(); let ending = 0;
  const reaches = (a) => { const b = a + 4, ax = tp[a] - px, ay = tp[a + 1] - py, az = tp[a + 2] - pz, dx = tp[b] - tp[a], dy = tp[b + 1] - tp[a + 1], dz = tp[b + 2] - tp[a + 2], L = dx * dx + dy * dy + dz * dz, t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy + az * dz) / L)) : 0; return (ax + t * dx) ** 2 + (ay + t * dy) ** 2 + (az + t * dz) ** 2 <= R; };
  const close = (a) => (tp[a] - px) ** 2 + (tp[a + 1] - py) ** 2 + (tp[a + 2] - pz) ** 2 <= R;
  const q = r * 100, far = (b) => px < boxes[b] - q || px > boxes[b + 3] + q || py < boxes[b + 1] - q || py > boxes[b + 4] + q || pz < boxes[b + 2] - q || pz > boxes[b + 5] + q;
  for (let i = 0; i < ntracts; i++) {
    if (far(i * 6)) continue;
    const o = i * N * 4, last = o + (N - 1) * 4, atA = close(o), atB = close(last); let ok = atA || atB;
    if (!ok && !endsOnly) for (let a = o; a < last && !ok; a += 4) ok = reaches(a);
    if (!ok) continue;
    all.push(i); if (atA || atB) ending++;
    for (const [q, here] of [[tm[i * 4 + 2], atA], [tm[i * 4 + 3], atB]]) if (!here && q < app.brain.meta.nr) ends.set(q, (ends.get(q) ?? 0) + 1);
  }
  return { total: all.length, ending, all, ends: [...ends].sort((a, b) => b[1] - a[1]) };
}

function describe(f) {
  const { regions, subs } = app.brain.meta;
  return f.type === 'sub' ? subTitle(subs[f.i]) : f.type === 'region' ? title(regions[f.i]) : f.type === 'white' ? `White matter near ${title(regions[f.near])}` : f.type === 'plain' ? `Unnamed tissue near ${title(regions[f.near])}` : f.type === 'fluid' ? 'Fluid-filled space' : 'Outside the brain';
}

// ---- moving it
const clamp = (v, a) => Math.round(Math.max(CUT_RANGE.lo[a], Math.min(CUT_RANGE.hi[a], v)) * 2) / 2;
export function moveTo(p) { s.probe.at = p.map(clamp); place(); later(); }
export function step(ax, by) { const p = [...s.probe.at]; p[ax] += by; moveTo(p); }
// The arrow keys move it the way it looks on screen, whichever side is showing (and the camera picture is mirrored).
export function stepSideways(by) { const x = new THREE.Vector3(1, 0, 0).transformDirection(app.brain.group.matrixWorld).transformDirection(camera().matrixWorldInverse).x * (isFace() ? -1 : 1); step(0, x < 0 ? -by : by); }

// Moves the marker into a region (or a finer part) picked from the list or on the brain.
export function goTo(kind, i) {
  const { brain } = app, r = (kind === 'sub' ? brain.meta.subs : brain.meta.regions)[i], o = solids.find((q) => q.kind === kind && q.i === i); let p = r.center;
  if (o && !inside(o, p)) { // curved structures can be hollow at their middle: use the closest point that is inside
    const c = new THREE.Vector3(...r.center), pts = []; for (let t = 0; t < o.tri.length; t += 3) pts.push(new THREE.Vector3(o.pos[o.tri[t] * 3], o.pos[o.tri[t] * 3 + 1], o.pos[o.tri[t] * 3 + 2]));
    pts.sort((a, b) => a.distanceToSquared(c) - b.distanceToSquared(c)); const near = pts[0];
    for (const q of pts) { const m = near.clone().lerp(q, 0.5); if (near.distanceTo(q) > 3 && inside(o, m.toArray())) { p = m.toArray(); break; } }
  }
  if (r.kind === 'cortex' && kind === 'region' && locate(p).i !== i) { // the middle of a folded region can fall in a neighbor: take the closest spot that is its own
    const { pos, reg } = brain.d, all = []; for (let k = 0; k < surfaceEnd; k++) if (reg[k] === i) all.push([(pos[k * 3] - p[0]) ** 2 + (pos[k * 3 + 1] - p[1]) ** 2 + (pos[k * 3 + 2] - p[2]) ** 2, k]);
    all.sort((a, b) => a[0] - b[0]); for (let k = 0; k < all.length; k += Math.max(1, all.length >> 6)) { const v = all[k][1] * 3, q = [pos[v], pos[v + 1], pos[v + 2]], f = locate(q); if (f.type === 'region' && f.i === i) { p = q; break; } }
  }
  for (const k of kind === 'sub' ? r.parents : [i]) brain.hidden.delete(k);
  s.probe.at = p.map((x, a) => Math.max(CUT_RANGE.lo[a], Math.min(CUT_RANGE.hi[a], x))); place(); look();
}

// ---- drawing: lines, scalp dots, the point and its reach
export function buildProbe(found, moved) {
  onFound = found; onMove = moved; solids = buildSolids(); app.brain.group.add(group);
  try { const p = JSON.parse(localStorage.getItem(key()) || '{}'); if (p.at?.length === 3 && p.at.every(Number.isFinite)) s.probe.at = p.at.map(clamp); if (p.r >= 2 && p.r <= 12) s.probe.r = p.r; } catch { /* ignore a bad saved position */ }
  const mesh = (g, color, o = 1) => { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false })); m.userData.o = o; m.renderOrder = 10; group.add(m); return m; };
  reach = mesh(new THREE.SphereGeometry(1, 32, 20), '#ffffff', 0.16);
  rods = AXIS_COLORS.map((c, a) => { const g = new THREE.CylinderGeometry(0.45, 0.45, 1, 8); if (a === 0) g.rotateZ(Math.PI / 2); if (a === 2) g.rotateX(Math.PI / 2); return mesh(g, c, 0.85); });
  dots = [[0, -1], [0, 1], [1, -1], [1, 1], [2, 1]].map(([a, e]) => Object.assign(mesh(new THREE.SphereGeometry(2.6, 20, 14), AXIS_COLORS[a]), { a, e }));
  ball = mesh(new THREE.SphereGeometry(1.5, 20, 14), '#ffffff'); group.visible = false;
}
function place() {
  const p = s.probe.at, { hp, hi } = app.brain.d;
  rods.forEach((m, a) => {
    const x = crossings(hp, hi, hi.length, p, a), lo = x.length ? Math.min(p[a], ...x) : CUT_RANGE.lo[a] - 10, up = x.length ? Math.max(p[a], ...x) : CUT_RANGE.hi[a] + 10, from = a === 2 ? Math.min(p[2], -75) : lo - 25, to = up + 25;
    m.position.set(...p); m.position.setComponent(a, (from + to) / 2); m.scale.set(1, 1, 1); m.scale.setComponent(a, to - from);
    for (const q of dots) if (q.a === a) { q.position.set(...p); q.position.setComponent(a, q.e < 0 ? lo : up); q.visible = x.length > 1; }
  });
  ball.position.set(...p); reach.position.set(...p); reach.scale.setScalar(s.probe.r);
  for (const l of labels) if (l.marker) l.p.set(...p); // the name moves at once; what it says follows a moment later
  onMove(); wake();
}
function look() {
  clearTimeout(pending); pending = 0; done = performance.now(); if (!s.probe.on) return;
  const { brain } = app, p = s.probe.at, f = locate(p); app.probe = { ...f, ...fibersAt(p, s.probe.r, s.probe.ends) }; app.probe.name = describe(app.probe);
  brain.selected.clear(); brain.subs.clear();
  if (f.type === 'sub') brain.subs.add(f.i); else if (f.type === 'region') brain.selected.add(f.i);
  remember(key(), JSON.stringify({ at: p, r: s.probe.r })); onFound(); wake();
}
const later = () => { if (s.probe.on && !pending) pending = setTimeout(look, Math.max(0, 120 - (performance.now() - done))); }; // at most a few lookups a second while dragging
export const refreshProbe = () => { place(); look(); };

export function setProbe(on) {
  if (s.probe.on === on) return; s.probe.on = on; group.visible = on; app.brain.recount = on ? 600 : 200; // shadows catch up less often while the fibers keep changing
  app.probe = null; clearTimeout(pending); pending = 0;
  if (on) { s.conn = s.lesion = false; s.focus = null; refreshProbe(); }
}
hooks.before.push(() => { if (group.visible) for (const m of group.children) m.material.opacity = m.userData.o * st.fade; });

// ---- dragging the point. It slides on the brain plane that faces you most, so from the front only width and height change, and from the side only depth and height.
export function probeMouse(gl) {
  const ray = new THREE.Raycaster(); let plane = null;
  const at = (e) => { const b = gl.getBoundingClientRect(), x = ((e.clientX - b.left) / b.width) * 2 - 1; return [new THREE.Vector2(isFace() ? -x : x, 1 - ((e.clientY - b.top) / b.height) * 2), b]; };
  const grab = (e) => { if (!s.probe.on || st.hidden || st.fade < 0.5) return false; const [m, b] = at(e), c = ball.getWorldPosition(new THREE.Vector3()).project(camera()); return Math.hypot(((c.x - m.x) * b.width) / 2, ((c.y - m.y) * b.height) / 2) < 16; };
  const toBrain = (e) => { ray.setFromCamera(at(e)[0], camera()); return ray.ray.clone().applyMatrix4(app.brain.group.matrixWorld.clone().invert()); };
  const stop = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
  gl.addEventListener('pointerdown', (e) => {
    if (e.button || !grab(e)) return; stop(e); gl.setPointerCapture(e.pointerId); gl.style.cursor = 'grabbing';
    const d = toBrain(e).direction, a = [0, 1, 2].reduce((m, k) => (Math.abs(d.getComponent(k)) > Math.abs(d.getComponent(m)) ? k : m), 0), n = new THREE.Vector3().setComponent(a, 1); plane = { a, p: new THREE.Plane(n, -s.probe.at[a]) };
  }, { capture: true });
  gl.addEventListener('pointermove', (e) => {
    if (!plane) { if (grab(e)) { stop(e); $('tip').hidden = true; gl.style.cursor = 'grab'; } else if (gl.style.cursor === 'grab') gl.style.cursor = ''; return; }
    stop(e); const q = toBrain(e).intersectPlane(plane.p, new THREE.Vector3()); if (q) { const p = q.toArray(); p[plane.a] = s.probe.at[plane.a]; moveTo(p); }
  }, { capture: true });
  for (const t of ['pointerup', 'pointercancel']) gl.addEventListener(t, (e) => { if (!plane) return; stop(e); plane = null; gl.style.cursor = ''; look(); }, { capture: true });
}
