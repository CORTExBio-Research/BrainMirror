// The showcase: plays the scenes of REEL (content.js) by itself and repeats, for a talk, a booth or a recording. Works over the camera picture too.
import { $, app, el, reducedMotion, remember, s } from './state.js';
import { isFace, lookFrom, setSpin, setZoom, wake } from './stage.js';
import { applyLight, rigDefaults } from './light.js';
import { applyCuts, applyScene } from './look.js';
import { keepPlace, moveTo, setProbe } from './probe.js';
import { startQuiz } from './quiz.js';
import { CUT_RANGE } from './brain.js';
import { REEL } from './content.js';
import { act, openRegion, openTab, panel, resetCuts, selectCircuit, selectCondition, selectDamage, selectPathway, selectView, sync } from './ui.js';

let reel = null; // k: scene, t0: its start, next: its next step, spinAt: when to start turning, before: what to put back afterwards
export const reelOn = () => !!reel;

// Shows what a scene, or a step inside one, names.
function open(t) {
  const { regions, subs } = app.brain.meta;
  if (t.view) selectView(t.view); else if (t.circuit) selectCircuit(t.circuit); else if (t.pathway) selectPathway(t.pathway); else if (t.condition) selectCondition(t.condition); else if (t.damage) selectDamage(t.damage);
  else if (t.region) openRegion({ i: regions.findIndex((r) => r.name === t.region && r.side === (t.on ?? 'L')) });
  else if (t.part) openRegion({ k: subs.findIndex((r) => r.short === t.part && r.side === (t.on ?? 'L')) });
  if (t.look) { Object.assign(s, t.look); sync(); applyScene(); }
  if (t.rig) { Object.assign(s.light, rigDefaults(t.rig)); applyLight(); }
  if (t.stimulate) app.sim.stimulate(regions.flatMap((r, i) => (r.name === t.stimulate ? [i] : [])));
  if (t.text && reel) { const e = $('reelText'); if (e) e.textContent = t.text; }
  if (t.side) lookFrom(t.side); else if (!t.view && !t.circuit && !t.pathway && !t.condition && !t.damage && !t.region && !t.part) return; // the angle did not change
  reel.spinAt = REEL[reel.k].still || reducedMotion ? Infinity : performance.now() + 1100;
}

export function playReel(k = 0) {
  const t = REEL[k], { brain } = app;
  if (!reel) reel = { before: { panel: !document.body.classList.contains('closed'), light: structuredClone(s.light), place: [...s.probe.at], head: brain.head.visible, zoom: s.zoom, mri: s.mri }, timer: setInterval(tick, 33) };
  tidy(); Object.assign(reel, { k, t0: performance.now(), next: 0, spinAt: Infinity, level: -1 });
  resetCuts(); panel(false); document.body.classList.add('reel'); drawReel();
  if (t.mark) { selectView('Major bundles'); moveTo(t.mark[0]); setProbe(true); applyScene(); if (t.side) lookFrom(t.side); } else open(t);
  if (t.head) { brain.head.visible = true; }
  if (t.sweep) { s.mri = true; sweep(t.sweep, 0); }
  if (t.zoom && !isFace()) setZoom(t.zoom);
  if (t.grow && !reducedMotion) brain.shared.uGrow.value = 0;
  tick();
}
// Undoes what only the last scene changed.
function tidy() {
  const { brain } = app, { before } = reel; brain.shared.uGrow.value = 1; brain.shared.uBeat.value = 0; brain.head.visible = before.head; s.quiz = false; setProbe(false);
  if (!isFace()) setZoom(before.zoom);
  if (JSON.stringify(s.light) !== JSON.stringify(before.light)) { Object.assign(s.light, structuredClone(before.light)); applyLight(); }
}
const smooth = (f) => { f = Math.max(0, Math.min(1, f)); return f * f * (3 - 2 * f); };
function sweep([ax, from, to], f) { s.hi = [...CUT_RANGE.hi]; s.hi[ax] = Math.round(from + (to - from) * f); applyCuts(); }

function tick() {
  if (!reel) return; const t = REEL[reel.k], now = performance.now(), e = (now - reel.t0) / 1000, f = e / t.seconds, { brain } = app;
  if (e >= t.seconds) { playReel((reel.k + 1) % REEL.length); return; }
  while (t.steps && reel.next < t.steps.length && e >= t.steps[reel.next].at) { const step = t.steps[reel.next++]; open(step); }
  if (now >= reel.spinAt) { reel.spinAt = Infinity; if (!isFace()) setSpin(true); }
  if (t.grow && !reducedMotion) { const g = Math.min(1, e / 2.2); brain.shared.uGrow.value = 1 - (1 - g) ** 2; wake(3); }
  if (t.beat && !reducedMotion) { brain.shared.uBeat.value = 0.5 - 0.5 * Math.cos((e / 1.1) * 2 * Math.PI); wake(3); }
  if (t.sweep) { sweep(t.sweep, reducedMotion ? 0.6 : smooth((e - 0.5) / (t.seconds - 1.6))); }
  if (t.mark) { const g = Math.max(0, Math.min(t.mark.length - 1, (f * 1.25) * (t.mark.length - 1))), i = Math.min(t.mark.length - 2, Math.floor(g)), u = smooth((g - i) * 1.5); moveTo(t.mark[i].map((v, a) => v + (t.mark[i + 1][a] - v) * u)); }
  if (t.density) {
    const level = Math.min(t.density.length - 1, Math.floor((e / (t.seconds - 2.2)) * t.density.length));
    if (level !== reel.level) { reel.level = level; s.density = t.density[level]; applyScene(); wake(2); $('reelLive').textContent = `${brain.chosen.toLocaleString()} fibers`; }
  }
}

// The scene's card. It is filled once per scene, so its clock runs smoothly while the picture changes.
export function drawReel() {
  const t = REEL[reel.k], card = $('card'), clock = el('div', { className: 'clock' }, el('i')), go = (d) => () => playReel((reel.k + d + REEL.length) % REEL.length);
  card.hidden = false; card.classList.remove('quiz', 'shake'); card.style.setProperty('--c', 'var(--teal)'); $('cardClose').hidden = false; $('cardActions').classList.remove('stack'); $('cardActions').hidden = false;
  $('cardKicker').textContent = `Showcase · ${reel.k + 1} of ${REEL.length}`; $('cardTitle').textContent = t.title;
  $('cardBody').replaceChildren(el('p', { id: 'reelText', textContent: t.text }), ...(t.density ? [el('p', { id: 'reelLive' })] : []), el('p', { className: 'fine', textContent: `Find it under ${t.where}.` }), clock);
  $('cardActions').replaceChildren(act('Back', go(-1)), act('Next', go(1)), Object.assign(act('Try it', tryIt), { className: 'primary' }), act('Stop', () => stopReel(true)));
  clock.firstChild.animate([{ width: '0%' }, { width: '100%' }], { duration: t.seconds * 1000, fill: 'forwards' });
}
// Stops here and opens the panel where this scene's controls are.
function tryIt() {
  const t = REEL[reel.k], { at } = s.probe; if (t.tab === 'quiz') { stopReel(true); startQuiz(); return; }
  stopReel(false); if (t.mark) { moveTo(at); setProbe(true); }
  panel(true); sync(); openTab(t.tab); applyScene();
}
export function stopReel(redraw) {
  if (!reel) return; clearInterval(reel.timer); const { before } = reel; tidy(); reel = null;
  document.body.classList.remove('reel'); panel(before.panel); setSpin(false); s.probe.at = before.place; keepPlace(); s.mri = before.mri;
  if (redraw) { resetCuts(); selectView('Major bundles'); } else { sync(); applyScene(); }
}
export function reelKey(key) { // arrows step through the scenes
  if (!reel || (key !== 'ArrowLeft' && key !== 'ArrowRight')) return false; playReel((reel.k + (key === 'ArrowRight' ? 1 : -1) + REEL.length) % REEL.length); return true;
}
