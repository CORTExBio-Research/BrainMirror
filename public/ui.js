// Panel, info card, tour, quiz, keyboard and mouse.
import * as THREE from 'three';
import { CUT_RANGE, LOBE_COLORS, tractKey } from './brain.js';
import { $, app, cap, DEFAULTS, el, FIT0, reducedMotion, remember, s, ZOOM_MAX } from './state.js';
import { camera, faceRegion, hooks, isFace, lookFrom, orbit, setFollow, setMode, setSpin, setZoom, st, startCamera, stopCamera, view, wake } from './stage.js';
import { applyLight, RIGS, rigDefaults } from './light.js';
import { applyCuts, applyLook, applyScene, isLit, LOBES, pct, subTitle, title } from './look.js';
import { AXIS_COLORS, buildProbe, goTo, moveTo, probeMouse, refreshProbe, setProbe, step, stepSideways } from './probe.js';
import { applyFit, hideBrain, nudge, recenter, resetFit, showEyes, startAlign } from './fit.js';
import { CIRCUITS, DAMAGE, PATHWAYS, REGIONS, SUBS, TOUR, VIEWS } from './content.js';
import { areasOf, AREAS, asked, groupOf, KEYS, numberOf, pieces, structure, STRUCTURES } from './brodmann.js';
import { CONDITIONS, LEARN, partRefs } from './learn.js';
import { buildMri, drawMri } from './mri.js';
import { drawQuiz, quizKey, quizOn, quizPick, refList, startQuiz, stopQuiz } from './quiz.js';
import { playReel, reelKey, reelOn, stopReel } from './showcase.js';
import { setHeading, snapshot, toggleRecording } from './share.js';

const FAMILIES = { Association: 'Within a hemisphere', Commissure: 'Between hemispheres', ProjectionBasalGanglia: 'Thalamus, striatum and fornix', ProjectionBrainstem: 'To and from the brainstem', Cerebellum: 'Cerebellar', CranialNerve: 'Cranial nerves' };
const LOBE_NAMES = { Cingulate: 'Cingulate cortex', Insula: 'Insula', Subcortical: 'Deep structure', Hindbrain: 'Hindbrain' };
const NUCLEI = { AV: 'Anteroventral', CM: 'Centromedian', Hb: 'Habenula', LGN: 'Lateral geniculate', MD: 'Mediodorsal', MGN: 'Medial geniculate', Pul: 'Pulvinar', VA: 'Ventral anterior', VLa: 'Ventral lateral anterior', VLp: 'Ventral lateral posterior', VPL: 'Ventral posterolateral' };
let current = null, tour = null; // current: the view or circuit on show

// ---- tabs
export function openTab(name) {
  for (const t of document.querySelectorAll('[role=tab]')) { const on = t.dataset.tab === name; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; $(`tab-${t.dataset.tab}`).hidden = !on; }
  $('tabs').scrollTop = 0; if (name === 'locate') drawMri();
}

// ---- settings <-> controls
const syncers = [];
function bind(id, key, fn, read = (e) => +e.value) {
  const e = $(id), check = e.type === 'checkbox';
  e.addEventListener('input', () => { s[key] = check ? e.checked : read(e); custom(); syncRows(); fn(); });
  syncers.push(() => { if (check) e.checked = s[key]; else e.value = s[key]; });
}
const text = (e) => e.value;
function syncRows() {
  $('tractRow').hidden = s.set !== 0; $('families').hidden = s.set !== 0 || !!s.tract; $('reachRow').hidden = s.lesion; $('nucleusRow').hidden = s.set !== 2; $('connBox').hidden = !s.conn; $('bothRow').hidden = s.ends === 'all' || s.set === 2; $('connColorRow').hidden = s.lesion;
  const opts = s.set === 2 ? ['direction', 'group', 'cortical target'] : ['direction', 'group'];
  if (!opts.includes(s.tcolor)) s.tcolor = 'direction';
  $('tcolor').replaceChildren(...opts.map((o) => new Option(o === 'group' ? { 0: 'Bundle type', 1: 'Lobe', 2: 'Thalamic nucleus' }[s.set] ?? 'Group' : cap(o), o)));
  $('tcolor').value = s.tcolor;
}
const paint = (i) => i.style.setProperty('--v', `${(100 * (i.value - i.min)) / (i.max - i.min)}%`); // filled part of a slider
export function sync() { syncRows(); for (const f of syncers) f(); document.querySelectorAll('input[type=range]').forEach(paint); }
function slider(parent, label, min, max, step, get, set, fn, show) {
  const i = el('input', { type: 'range', min, max, step }), out = el('output'), up = () => { if (show) out.textContent = show(get()); };
  parent.append(el('label', { className: show ? 'with-value' : '' }, label, i, ...(show ? [out] : [])));
  i.addEventListener('input', () => { set(+i.value); up(); fn(); }); syncers.push(() => { i.value = get(); up(); });
}

// ---- views and circuits
function markCurrent() { for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', b.dataset.view === (current?.id ?? current?.name)); }
function custom() { if (current && !current.id) { current = null; markCurrent(); drawCard(); } }
let zoomed = 0; // the zoom a small nerve was given, undone by the next view
function show(look, ref) {
  whole(); if (zoomed && s.zoom === zoomed) setZoom(1); zoomed = 0; if (stopQuiz()) resetCuts(); app.only = null; setProbe(false); Object.assign(s, structuredClone(DEFAULTS), structuredClone(look)); app.brain.selected.clear(); app.brain.subs.clear(); current = ref; cardClosed = false;
}
export function selectView(name) { const v = VIEWS.find((x) => x.name === name); show(v.look, v); finish(); if (v.from) lookFrom(v.from); }
export function selectCircuit(id) {
  const c = CIRCUITS.find((x) => x.id === id); show({ set: 1, ends: 'selection', both: true, tcolor: 'group', surface: 0.2, deep: 0.25, topacity: 0.8 }, c);
  app.brain.meta.regions.forEach((r, i) => { if (c.regions.includes(r.name) && c.sides.includes(r.side)) { app.brain.selected.add(i); app.brain.hidden.delete(i); } });
  finish(); if (c.sides.length === 1) lookFrom('left');
}
export function selectPathway(id) {
  const c = PATHWAYS.find((x) => x.id === id), { subs } = app.brain.meta;
  show(c.part ? { set: -1, conn: true, surface: 0.16, deep: 0.25, topacity: 0.5 } : { set: 0, tract: c.tract, surface: 0.16, deep: c.zoom ? 0.18 : 0.35, topacity: 0.9 }, c);
  if (c.part) subs.forEach((r, i) => { if (r.short === c.part) app.brain.subs.add(i); }); finish(); lookFrom(c.from); if (c.zoom && !isFace()) { setZoom(c.zoom); zoomed = s.zoom; }
}
export function selectCondition(id) {
  const c = CONDITIONS.find((x) => x.id === id), { brain } = app, { subs } = brain.meta, parts = c.parts?.flatMap((n) => subs.flatMap((r, i) => (r.short === n ? [i] : []))) ?? [];
  if (c.parts) { show({ set: -1, conn: true, surface: 0.2, deep: 0.25, density: 0.3, topacity: 0.45 }, c); for (const i of parts) brain.subs.add(i); }
  else { show({ set: 1, ends: 'selection', both: true, tcolor: 'group', surface: 0.2, deep: 0.25, topacity: 0.8 }, c); brain.meta.regions.forEach((r, i) => { if (c.regions.includes(r.name) && c.sides.includes(r.side)) { brain.selected.add(i); brain.hidden.delete(i); } }); }
  finish(); lookFrom(c.sides?.length === 1 ? (c.sides[0] === 'L' ? 'left' : 'right') : [0.8, 0.2, 0.55]);
}
// Simulated damage to one region, from the list of examples.
export function selectDamage(id) {
  const c = DAMAGE.find((x) => x.id === id), { brain } = app; show({ set: -1, conn: true, lesion: true, surface: 0.42, deep: 0.8, topacity: 0.4 }, c);
  const i = brain.meta.regions.findIndex((r) => r.name === c.region && r.side === c.side); brain.selected.add(i); brain.hidden.delete(i); finish(); lookFrom(c.view);
}
// Opens what a condition's treatment aims at. On brains imported before finer parts existed there may be none.
function targetOf({ target: t }) { const { regions, subs } = app.brain.meta; if (!t) return null; const i = t.region ? regions.findIndex((r) => r.name === t.region && r.side === t.side) : -1, k = t.part ? subs.findIndex((r) => r.short === t.part && r.side === t.side) : -1; return i < 0 && k < 0 ? null : { i, k }; }
const syncProbe = () => { $('probeGo').textContent = s.probe.on ? 'Hide the marker' : 'Show the marker'; $('probeGo').setAttribute('aria-pressed', s.probe.on); $('probeGo').classList.toggle('primary', !s.probe.on); $('probeBox').hidden = !s.probe.on; };
export function finish() { sync(); markCurrent(); refreshRegions(); }

// ---- regions
const HIND = { cerebellumL: [0.6, 0.05, -0.8], cerebellumR: [-0.6, 0.05, -0.8], brainstem: [0.75, 0.05, 0.65] }; // good sides to see these from
export function toggleRegion(i, { fromList, add } = {}) {
  const { brain } = app; if (quizOn()) { if (!fromList) quizPick(i); return; } app.only = null; if (s.probe.on) { cardClosed = false; goTo('region', i); return; }
  if (current?.id) { brain.selected.clear(); Object.assign(s, { set: 0, ends: 'all', both: false, tcolor: 'direction', surface: DEFAULTS.surface, deep: DEFAULTS.deep, topacity: DEFAULTS.topacity }); current = null; }
  endTour();
  const had = brain.selected.has(i);
  if (s.oneAtATime !== !!add) { const only = had && brain.selected.size === 1; brain.selected.clear(); if (!only) brain.selected.add(i); }
  else if (had) brain.selected.delete(i); else brain.selected.add(i);
  if (brain.selected.has(i)) { brain.hidden.delete(i); if (fromList) faceRegion(brain.meta.regions[i]); if (fromList && brain.meta.regions[i].lobe === 'Hindbrain') lookFrom(HIND[brain.meta.regions[i].name + brain.meta.regions[i].side] ?? 'left'); }
  s.focus = null; cardClosed = false; sync(); markCurrent(); refreshRegions();
}
// Leaves the quiz or a condition and opens one region (i) or finer part (k), with its fibers.
export function openRegion({ i = -1, k = -1 }) {
  selectView('Major bundles'); const { brain } = app; if (k >= 0) brain.subs.add(k); else brain.selected.add(i);
  s.conn = k >= 0 || i < brain.meta.nr; current = null; sync(); markCurrent(); refreshRegions(); const r = k >= 0 ? brain.meta.subs[k] : brain.meta.regions[i]; r.kind === 'cortex' ? faceRegion(r) : lookFrom([r.side === 'R' ? -0.8 : 0.8, 0.2, 0.55]);
}
// ---- the 3-axis marker
export function toggleProbe(on = !s.probe.on) {
  if (quizOn() || current?.id) selectView('Major bundles'); endTour(); cardClosed = false;
  setProbe(on); if (!on) { app.brain.selected.clear(); app.brain.subs.clear(); } sync(); refreshRegions();
}
function drawProbe(fill, p) {
  const { brain } = app, f = app.probe, M = brain.meta, r = f.type === 'sub' ? M.subs[f.i] : f.type === 'region' ? M.regions[f.i] : null, info = f.type === 'sub' ? SUBS[r.short] : r && REGIONS[r.name], n = (x) => x.toLocaleString();
  const at = s.probe.at.map((v) => Math.round(v)).join(', '), area = f.area >= 0 && r?.kind === 'cortex' && M.subs[f.area], within = f.type === 'sub' && r.parents.map((k) => title(M.regions[k])).join(', ');
  const text = { white: 'Wiring that joins regions, not a region itself.', plain: 'The atlas gives this spot no name.', fluid: 'A ventricle or another space filled with cerebrospinal fluid.', outside: 'Nothing of the brain here. Move the marker inward.' }[f.type];
  fill(f.type === 'sub' ? `#${brain.subColor(f.i).getHexString()}` : r ? LOBE_COLORS[r.lobe] : 'var(--teal)', 'At the marker', f.name, [
    within && p(within, 'Part of:'), p(info ? info.does : text ?? 'A cortical area.'), area && p(subTitle(area), 'Finer area:'),
    p(f.total ? `${n(f.total)} within ${s.probe.r} mm${s.probe.ends ? ', all ending here' : `, ${n(f.ending)} of them ending here`}.` : 'None of the app’s sample come this close.', 'Fibers:'),
    f.ends.length > 0 && p(f.ends.slice(0, 4).map(([i]) => title(M.regions[i])).join(', '), 'They lead to:'),
    el('p', { className: 'fine', textContent: `${M.person ? 'Position' : 'MNI'} ${at} mm` })],
  r && (f.type === 'sub' || f.i < M.nr) ? [act('All its connections', () => { setProbe(false); s.conn = true; sync(); refreshRegions(); })] : []);
}
// Highlights a finer part of a region: a nucleus or a cortical area.
export function toggleSub(i, add) {
  const { brain } = app, r = brain.meta.subs[i], had = brain.subs.has(i); if (quizOn()) return; app.only = null; if (s.probe.on) { cardClosed = false; goTo('sub', i); return; }
  if (current?.id) selectView('Major bundles'); endTour();
  brain.selected.clear(); if (s.oneAtATime !== !!add) { const only = had && brain.subs.size === 1; brain.subs.clear(); if (!only) brain.subs.add(i); } else if (had) brain.subs.delete(i); else brain.subs.add(i);
  if (brain.subs.has(i)) { for (const p of r.parents) brain.hidden.delete(p); faceRegion(r); }
  s.focus = null; s.lesion = false; cardClosed = false; sync(); markCurrent(); refreshRegions();
}
// Highlights a whole Brodmann area (key), a structure (id) or the piece of one inside the other, on both sides or on one.
let inside = null; // the structure being explored, so its Brodmann areas can lead back to it
export const selectArea = (key, o) => selectGroup({ key }, o);
export function selectGroup(want, { side = '', from = true } = {}) {
  const { brain } = app, { subs } = brain.meta, ids = pieces(subs, want).filter((i) => !side || subs[i].side === side); if (quizOn() || !ids.length) return;
  inside = want.id ?? null; const map = s.color === 'brodmann', again = ids.length === brain.subs.size && ids.every((i) => brain.subs.has(i)); whole();
  if (s.probe.on) toggleProbe(false); if (current?.id) selectView('Major bundles'); endTour(); app.only = null; current = null; s.lesion = false; s.focus = null; cardClosed = false; brain.selected.clear(); brain.subs.clear();
  if (again) { if (map) { s.conn = false; s.surface = 1; } }
  else { for (const i of ids) { brain.subs.add(i); for (const p of subs[i].parents) brain.hidden.delete(p); } s.conn = true; s.surface = Math.min(s.surface, 0.3); if (from) want.id ? faceParts(ids.filter((i) => subs[i].side === (side || 'L'))) : faceArea(want.key, side || 'L'); }
  sync(); markCurrent(); refreshRegions();
}
function faceParts(ids) { // turn to where these parts can be seen: from outside, or across the midline for the inner surface
  const S = app.brain.meta.subs, mean = (f) => ids.reduce((t, i) => t + f(S[i]), 0) / ids.length, center = [0, 1, 2].map((a) => mean((r) => r.center[a]));
  if (mean((r) => r.normal[0] * Math.sign(r.center[0])) < -0.3) lookFrom(center[0] < 0 ? 'right' : 'left'); else faceRegion({ kind: 'cortex', center });
}
let half = false; // one half was taken away by these buttons
const whole = () => { if (half) { half = false; s.mri = true; resetCuts(); } };
function innerSide(side) {
  const on = side === 'L' ? s.hi[0] === 0 : s.lo[0] === 0; s.lo = [...CUT_RANGE.lo]; s.hi = [...CUT_RANGE.hi]; s.mri = on; if (!on) (side === 'L' ? s.hi : s.lo)[0] = 0; half = !on;
  sync(); applyCuts(); applyScene(); drawCard(); lookFrom((side === 'L') === on ? 'left' : 'right');
}
export function faceArea(key, side) { const at = app.brain.areaSpots().find((r) => r.key === key && r.side === side); if (at) at.face === 'inner' ? lookFrom(side === 'L' ? 'right' : 'left') : faceRegion(at); }
export function refreshRegions() {
  const { brain } = app; if (brain.selected.size) brain.subs.clear();
  const g = groupOf(brain.meta.subs, brain.subs); for (const b of $('areas').querySelectorAll('.n')) b.setAttribute('aria-pressed', !!g && (b.dataset.key ?? '') === (g.key ?? '') && (!b.dataset.key ? b.dataset.id === g.id : g.id ? b.dataset.id === g.id : pieces(brain.meta.subs, b.dataset).length === pieces(brain.meta.subs, { key: g.key }).length));
  for (const b of $('tab-regionsTab').querySelectorAll('.sub')) b.setAttribute('aria-pressed', brain.subs.has(+b.dataset.sub));
  for (const row of $('regions').querySelectorAll('.r[data-i]')) {
    const i = +row.dataset.i, off = brain.hidden.has(i); row.classList.toggle('off', off);
    row.querySelector('.n').setAttribute('aria-pressed', brain.selected.has(i)); row.querySelector('.h').textContent = off ? 'Show' : 'Hide';
  }
  $('stim').disabled = $('hideSel').disabled = !brain.selected.size; $('clearSel').disabled = !isLit(); $('showAll').disabled = !brain.hidden.size;
  applyScene(); drawCard();
}
const flip = (set, ids) => { const on = ids.every((i) => set.has(i)); for (const i of ids) on ? set.delete(i) : set.add(i); };
function buildRegions() {
  const { brain } = app, btn = (className, textContent, fn, label) => { const b = el('button', { type: 'button', className, textContent }); if (label) b.setAttribute('aria-label', label); b.addEventListener('click', fn); return b; };
  // A region's finer parts sit in a list under it, closed until asked for.
  const S = brain.meta.subs, nest = (name, ids) => {
    const list = el('div', { className: 'subs', hidden: true }), open = btn('more', `${ids.length}`, () => expand(open.getAttribute('aria-expanded') !== 'true'), `Parts of ${name}`);
    open.title = `${ids.length} ${ids.length === 1 ? 'part' : 'parts'}`; open.setAttribute('aria-expanded', false);
    const expand = (on) => {
      if (on && !list.children.length) for (const i of ids) { const b = btn('sub', `${subTitle(S[i])}${numberOf(S[i]) ? ` · BA ${numberOf(S[i]).text}` : ''}`, (e) => toggleSub(i, e.shiftKey || e.metaKey)); b.dataset.sub = i; b.setAttribute('aria-pressed', brain.subs.has(i)); list.append(b); }
      list.hidden = !on; open.setAttribute('aria-expanded', on);
    };
    return Object.assign(list, { open, expand, ids });
  };
  // Larger structures, each opening into its Brodmann areas, and those into the finer areas.
  $('areaBox').hidden = !S.some((r) => r.atlas === 'HCP');
  for (const t of STRUCTURES) {
    const list = el('div', { className: 'subs', hidden: true }), line = (label, want, below, count, what) => {
      const open = btn('more', `${count}`, () => below.expand(open.getAttribute('aria-expanded') !== 'true'), `${what} of ${label}`), n = btn('n', label, () => selectGroup(want)); open.title = `${count} ${what.toLowerCase()}`; open.setAttribute('aria-expanded', false); n.setAttribute('aria-pressed', false); if (want.id) n.dataset.id = want.id; if (want.key) n.dataset.key = want.key;
      below.expand = (on) => { below.hidden = !on; open.setAttribute('aria-expanded', on); below.fill?.(on); }; return el('div', { className: 'r' }, n, open);
    };
    const row = line(t.short ? `${t.name} (${t.short})` : t.name, { id: t.id }, list, t.keys.length, t.keys.length === 1 ? 'Brodmann area' : 'Brodmann areas');
    for (const key of t.keys) {
      const ids = pieces(S, { key, id: t.id }), fine = el('div', { className: 'subs', hidden: true }), part = ids.length < pieces(S, { key }).length;
      fine.fill = (on) => { if (on && !fine.children.length) for (const i of ids) { const b = btn('sub', subTitle(S[i]), (e) => toggleSub(i, e.shiftKey || e.metaKey)); b.dataset.sub = i; b.setAttribute('aria-pressed', app.brain.subs.has(i)); fine.append(b); } };
      const r = line(`BA ${key}${part ? ', part' : ''} · ${AREAS[key].name}`, { key, id: t.id }, fine, ids.length, 'Finer areas'); r.dataset.key = key; list.append(r, fine);
    }
    const box = el('div', { className: 'group' }, row, list); box.dataset.id = t.id; box.list = list; $('areas').append(box);
  }
  for (const lobe of LOBES) {
    const ids = brain.meta.regions.flatMap((r, i) => (r.lobe === lobe ? [i] : [])), h = el('h3', {}, el('span', { textContent: lobe })); h.style.setProperty('--c', LOBE_COLORS[lobe]);
    h.append(btn('h', 'Highlight', () => { if (current?.id) { brain.selected.clear(); current = null; s.ends = 'all'; s.both = false; s.set = 0; sync(); markCurrent(); } flip(brain.selected, ids); refreshRegions(); }, `Highlight all ${lobe}`), btn('h', 'Hide', () => { flip(brain.hidden, ids); refreshRegions(); }, `Hide or show all ${lobe}`));
    const box = el('div', {}, h);
    for (const i of ids) {
      const t = title(brain.meta.regions[i]), row = el('div', { className: 'r' }, btn('n', t, (e) => toggleRegion(i, { fromList: true, add: e.shiftKey || e.metaKey })), btn('h', 'Hide', () => { flip(brain.hidden, [i]); refreshRegions(); }, `Hide or show ${t}`));
      const parts = S.flatMap((r, k) => (r.parents.includes(i) ? [k] : [])); row.dataset.i = i; box.append(row);
      if (parts.length) { const list = nest(t, parts); row.insertBefore(list.open, row.lastChild); row.list = list; box.append(list); }
    }
    if (lobe === 'Subcortical') for (const side of ['L', 'R']) { // the one nucleus outside the regions of the atlas
      const parts = S.flatMap((r, k) => (!r.parents.length && r.side === side ? [k] : [])); if (!parts.length) continue;
      const t = `Subthalamus (${side})`, list = nest(t, parts), row = el('div', { className: 'r group' }, btn('n', t, () => list.open.click()), list.open); row.list = list; box.append(row, list);
    }
    $('regions').append(box);
  }
  const subText = (i) => { const r = S[i], n = SUBS[r.short]; return `${subTitle(r)} ${r.short} ${n ? n.does : ''}`.toLowerCase(); };
  $('search').addEventListener('input', () => {
    const q = $('search').value.trim().toLowerCase(), ba = asked(q); let total = 0, groups = 0;
    for (const box of $('areas').children) {
      const t = structure(box.dataset.id), self = !ba && `${t.name} ${t.short} ${t.does}`.toLowerCase().includes(q), hits = !q ? [] : t.keys.filter((k) => (ba ? ba.includes(k) : q.length > 2 && AREAS[k].name.toLowerCase().includes(q)));
      box.hidden = !!q && !self && !hits.length; groups += !box.hidden; box.list.expand(hits.length > 0 || (self && q.length > 1)); for (const r of box.list.querySelectorAll('.r')) { r.hidden = hits.length > 0 && !hits.includes(r.dataset.key); if (r.hidden || !q) r.nextSibling.expand(false); }
    }
    $('areaBox').hidden = !groups || !S.some((r) => r.atlas === 'HCP'); total += groups;
    for (const box of $('regions').children) { if (box.id) continue; let any = 0; for (const r of box.querySelectorAll('.r')) {
      const reg = brain.meta.regions[r.dataset.i], self = `${reg ? `${title(reg)} ${REGIONS[reg.name].does}` : r.textContent}`.toLowerCase().includes(q) && !ba, hits = q.length > 1 && r.list ? r.list.ids.filter((i) => (ba ? areasOf(S[i].short).some((k) => ba.includes(k)) : subText(i).includes(q))) : [];
      if (r.list) { r.list.expand(hits.length > 0 || (!q && r.list.ids.some((i) => brain.subs.has(i)))); for (const b of r.list.children) b.hidden = hits.length > 0 && !hits.includes(+b.dataset.sub); }
      const ok = self || hits.length > 0; r.hidden = !ok; any += ok;
    } box.hidden = !any; total += any; }
    $('noRegions').hidden = total > 0;
  });
}

// Brodmann areas whose finer parts lie mostly in this region.
const numbersIn = (i) => { const has = new Set(app.brain.meta.subs.filter((r) => r.atlas === 'HCP' && r.parents[0] === i).map((r) => areasOf(r.short)[0])); return KEYS.filter((k) => has.has(k)); };

// ---- the card on the picture: explains whatever is on show
let cardClosed = false;
export const act = (label, fn, on) => { const b = el('button', { type: 'button', textContent: label }); if (on !== undefined) b.setAttribute('aria-pressed', on); b.addEventListener('click', fn); return b; };
// The way back up from a finer area: to its Brodmann area, or to the structure if that Brodmann area is this one area alone.
function wider(r, side) {
  const { subs } = app.brain.meta, key = r.atlas === 'HCP' && areasOf(r.short)[0], t = inside && structure(inside); if (!key) return []; const id = t?.has.has(r.short) ? inside : undefined;
  if (pieces(subs, { key, id }).length > 2) return [act(`All of BA ${key}`, () => selectGroup({ key, id }, { side }))];
  return id ? [act(`Back to ${t.short || t.name}`, () => selectGroup({ id }, { side }))] : [];
}
export function drawCard() {
  if (isFace() && st.hidden) { $('card').hidden = true; return; }
  const { brain } = app, card = $('card'), only = brain.selected.size === 1 ? [...brain.selected][0] : -1;
  const fill = (color, kicker, heading, parts, actions = []) => {
    card.hidden = false; card.style.setProperty('--c', color); $('cardKicker').textContent = kicker; $('cardTitle').textContent = heading;
    $('cardBody').replaceChildren(...parts.filter(Boolean)); $('cardActions').replaceChildren(...actions); $('cardActions').hidden = !actions.length;
  };
  const p = (t, lead) => el('p', {}, ...(lead ? [el('strong', { textContent: `${lead} ` })] : []), t);
  $('cardClose').hidden = false;
  $('cardActions').classList.remove('stack'); if (quizOn()) return drawQuiz(fill, p); card.classList.remove('quiz', 'shake');
  if (tour !== null) {
    const t = TOUR[tour], last = tour === TOUR.length - 1;
    return fill('var(--accent)', `Tour · ${tour + 1} of ${TOUR.length}`, t.title, [p(t.text)], [...(tour ? [act('Back', () => goTour(tour - 1))] : []), Object.assign(act(last ? 'Finish' : 'Next', () => (last ? endTour(true) : goTour(tour + 1))), { className: 'primary' })]);
  }
  if (reelOn()) return; // the showcase fills the card itself
  if (cardClosed) { card.hidden = true; return; }
  if (app.probe) return drawProbe(fill, p);
  const area = groupOf(brain.meta.subs, brain.subs);
  if (area && (brain.subs.size > 1 || s.color === 'brodmann')) {
    const { subs } = brain.meta, found = brain.partners('all'), t = area.id && structure(area.id), a = AREAS[area.key], own = [...new Set([...brain.subs].map((i) => subs[i].short))], one = area.sides.length === 1 && area.sides[0], where = one ? { L: 'left side', R: 'right side' }[one] : 'both sides';
    const near = area.id ? [] : [...new Set(subs.filter((r) => areasOf(r.short)[1] === area.key).map((r) => r.short))], up = area.key && structure(area.id ?? inside), again = (o) => selectGroup({ key: area.key, id: area.id ?? (up?.keys.includes(area.key) ? inside : undefined) }, o);
    // The dropdown one level down: a structure's Brodmann areas, or a Brodmann area's finer areas.
    const pick = el('select'), within = up?.keys.length > 1 && up.keys.includes(area.key) ? up : null, side = one || ''; pick.setAttribute('aria-label', 'Look closer'); pick.append(new Option(area.key ? 'Finer areas…' : 'Brodmann areas…', ''));
    if (area.key) for (const i of [...brain.subs].sort((x, y) => subs[x].side.localeCompare(subs[y].side))) pick.append(new Option(subTitle(subs[i]), i)); else for (const k of t.keys) pick.append(new Option(`BA ${k}: ${AREAS[k].name}`, k));
    pick.onchange = () => { if (pick.value === '') return; area.key ? toggleSub(+pick.value) : selectGroup({ key: pick.value, id: t.id }, { side }); };
    return fill(`#${brain.subColor([...brain.subs][0]).getHexString()}`, `${area.key ? 'Brodmann area' : 'Structure'} · ${where}`, area.key ? `BA ${area.key}: ${a.name}` : t.short ? `${t.name} (${t.short})` : t.name, [area.key && t && p(`The part of BA ${area.key} that belongs to the ${t.short || t.name}.`), p(area.key ? a.does : t.does),
      !area.key && p(t.keys.map((k) => `${k}${pieces(subs, { key: k, id: t.id }).length < pieces(subs, { key: k }).length ? ' (part)' : ''}`).join(', '), t.keys.length > 1 ? 'Brodmann areas:' : 'Brodmann area:'),
      found.total > 0 && p(found.rows.slice(0, 3).map((q) => `${title(brain.meta.regions[q.i])} ${pct(q.n / found.total)}`).join(', '), 'Most fibers to:'),
      area.key && p(own.join(', '), own.length > 1 ? 'Built from these finer areas:' : 'Built from this finer area:'), near.length > 0 && p(near.join(', '), 'Partly in it:'), el('p', { className: 'fine', textContent: `Approximate. ${area.key ? 'Brodmann drew his borders under a microscope; an MRI cannot show them.' : 'Authors draw this structure’s borders differently.'}${found.total ? ` ${found.total.toLocaleString()} fibers.` : ''}` }), refList(['zilles', 'strotzer']), (brain.subs.size > area.sides.length || !area.key) && el('label', { className: 'closer' }, 'Look closer', pick)],
    [...(within ? [act(`Back to ${within.short || within.name}`, () => selectGroup({ id: within.id }, { side }))] : []), act('Connections', () => { s.conn = !s.conn; s.focus = null; sync(); refreshRegions(); }, s.conn), ...(one ? [act('Both sides', () => again())] : [act('Left only', () => again({ side: 'L' })), act('Right only', () => again({ side: 'R' }))])]);
  }
  const pair = brain.subs.size === 2 && new Set([...brain.subs].map((i) => brain.meta.subs[i].short + brain.meta.subs[i].atlas)).size === 1;
  if (brain.subs.size === 1 || pair) {
    const i = [...brain.subs][0], r = brain.meta.subs[i], info = SUBS[r.short], within = [...new Set(r.parents.map((k) => title(brain.meta.regions[k]).replace(/ \([LR]\)$/, '')))].join(', '), found = brain.partners('all'), other = pair ? -1 : brain.meta.subs.findIndex((q) => q.short === r.short && q.atlas === r.atlas && q.side !== r.side);
    return fill(`#${brain.subColor(i).getHexString()}`, [within ? `Part of ${within}` : 'Subthalamus', pair ? 'both sides' : { L: 'left side', R: 'right side' }[r.side]].filter(Boolean).join(' · '), subTitle(r).replace(/ \([LR]\)$/, ''), [
      p(info ? info.does : 'One of 180 areas per side that the Human Connectome Project mapped from the cortex’s structure, activity and connections.'), info?.clinic && p(info.clinic, 'In the clinic:'), numberOf(r) && p(`${numberOf(r).text}, ${numberOf(r).exact ? 'as its name suggests' : 'by its position'} (${AREAS[areasOf(r.short)[0]].name.toLowerCase().replace(/broca|wernicke/g, (t) => cap(t))}).`, 'Closest Brodmann area:'), info?.note && el('p', { className: 'fine', textContent: info.note }),
      found.total > 0 && p(found.rows.slice(0, 3).map((q) => `${title(brain.meta.regions[q.i])} ${pct(q.n / found.total)}`).join(', '), 'Most fibers to:'),
      el('p', { className: 'fine', textContent: `${r.atlas === 'Drawing' ? 'No traced fibers' : `${found.total.toLocaleString()} fibers`}${r.atlas === 'THOMAS' ? ' to the cortex' : ''}${pair ? '' : ` · MNI ${(r.mni ?? r.center).map((v) => Math.round(v)).join(', ')} mm${r.mni ? ' (in the average brain)' : ''}`}` }), refList(partRefs(r.short))],
    [...wider(r, pair ? '' : r.side), act('Connections', () => { s.conn = !s.conn; s.focus = null; sync(); refreshRegions(); }, s.conn), ...(other >= 0 ? [act('Other side', () => { brain.subs.clear(); brain.subs.add(other); s.focus = null; faceRegion(brain.meta.subs[other]); refreshRegions(); })] : [])]);
  }
  if (only >= 0) {
    const r = brain.meta.regions[only], info = REGIONS[r.name], other = r.side && brain.meta.regions.findIndex((q) => q.name === r.name && q.side !== r.side), found = brain.partners('all'), top = found.rows.slice(0, 3), low = r.lobe === 'Hindbrain' ? brain.partners('deep').rows.slice(0, 4) : [];
    const hurt = s.conn && s.lesion, worst = hurt ? brain.losses().slice(0, 4) : [];
    const toggle = (key) => () => { const on = key === 'lesion' ? !(s.conn && s.lesion) : !(s.conn && !s.lesion); s.conn = on; s.lesion = on && key === 'lesion'; s.focus = null; sync(); refreshRegions(); };
    if (hurt) return fill('#ff5a5f', ['Simulated damage', { L: 'left side', R: 'right side' }[r.side]].filter(Boolean).join(' · '), title(r).replace(/ \([LR]\)$/, ''), [p(info.does, 'Normally:'), p(current?.id && current.region === r.name && current.side === r.side ? current.text : info.clinic, current?.region ? 'What damage can cause:' : 'In the clinic:'),
      worst.length && p(worst.map((q) => `${title(brain.meta.regions[q.i])} ${pct(q.share)}`).join(', '), 'Loses the most connections:'), el('p', { className: 'fine', textContent: 'Red is the damage. Orange regions lose part of their traced fibers, brighter for a larger share. General teaching information: real symptoms depend on the person and the injury.' }), LEARN[r.name] && refList(LEARN[r.name].refs)],
      [act('Undo the damage', toggle('lesion'), true), ...(other >= 0 && r.side ? [act('Other side', () => { brain.selected.clear(); brain.selected.add(other); current = null; markCurrent(); s.focus = null; faceRegion(brain.meta.regions[other]); refreshRegions(); })] : [])]);
    return fill(LOBE_COLORS[r.lobe], [LOBE_NAMES[r.lobe] ?? `${r.lobe} lobe`, { L: 'left side', R: 'right side' }[r.side]].filter(Boolean).join(' · '), title(r).replace(/ \([LR]\)$/, ''), [p(info.does), p(info.clinic, 'In the clinic:'), LEARN[r.name] && p(LEARN[r.name].wires, 'Connects with:'), r.kind === 'cortex' && numbersIn(only).length > 0 && p(numbersIn(only).join(', '), 'Brodmann areas, roughly:'),
      top.length && p(top.map((q) => `${title(brain.meta.regions[q.i])} ${pct(q.n / found.total)}`).join(', '), 'Most fibers here:'), low.length > 0 && p(low.map((q) => title(brain.meta.regions[q.i])).join(', '), 'Deep structures reached:'),
      only < brain.meta.nr && el('p', { className: 'fine', textContent: `MNI ${(r.mni ?? r.center).map((v) => Math.round(v)).join(', ')} mm${r.mni ? ' (in the average brain)' : ''}` }), LEARN[r.name] && refList(LEARN[r.name].refs)],
    [...(only < brain.meta.nr ? [act('Connections', toggle('conn'), s.conn && !s.lesion), act('Simulate damage', toggle('lesion'), false)] : []), ...(other >= 0 && r.side ? [act('Other side', () => { brain.selected.clear(); brain.selected.add(other); s.focus = null; faceRegion(brain.meta.regions[other]); refreshRegions(); })] : [])]);
  }
  if (current?.treat) { const c = current, t = targetOf(c); return fill('var(--accent)', 'Condition', c.name, [p(c.text), p(c.treat, 'Treatment:'), refList(c.refs), el('p', { className: 'fine', textContent: 'Areas often studied, not a sign that someone has this. General information, not medical advice. If you are worried about your health, talk to a doctor.' })], t ? [act(c.target.label, () => openRegion(t))] : []); }
  if (current?.refs && !current.treat) return fill('var(--accent)', 'Pathway', current.name, [p(current.text), refList(current.refs)]);
  if (current?.text) return fill(current.id ? 'var(--accent)' : 'var(--teal)', current.id ? 'Circuit' : 'View', current.name, [p(current.text), current.id && el('p', { className: 'fine', textContent: 'Approximate: built from whole atlas regions.' })],
    current.look?.color === 'brodmann' ? [act('Inner side, left', () => innerSide('L'), s.hi[0] === 0), act('Inner side, right', () => innerSide('R'), s.lo[0] === 0)] : []);
  card.hidden = true;
}

// ---- guided tour
export function goTour(k) {
  const t = TOUR[k]; tour = null; if (isFace()) { stopCamera(); setMode('free'); }
  resetCuts(); t.view ? selectView(t.view) : selectCircuit(t.circuit); tour = k; drawCard(); lookFrom({ left: [1, 0.12, 0.12], right: [-0.8, 0.2, 0.55] }[t.side] ?? t.side);
}
export function endTour(done) { stopReel(); if (tour === null) return; tour = null; if (done) selectView('Major bundles'); }

// ---- slices
export function resetCuts() { s.lo = [...CUT_RANGE.lo]; s.hi = [...CUT_RANGE.hi]; sync(); applyCuts(); }
const SLICES = { Sagittal: [0, 'hi', 0, 'left'], Coronal: [1, 'hi', -18, 'front'], Axial: [2, 'hi', 8, 'top'] };
function slice(name) { const [ax, end, at, from] = SLICES[name]; s.lo = [...CUT_RANGE.lo]; s.hi = [...CUT_RANGE.hi]; if (name === 'Sagittal') s.lo[0] = 0; else s[end][ax] = at; s.mri = true; sync(); applyCuts(); lookFrom(from); }

export function buildControls() {
  // tabs
  const tabs = [...document.querySelectorAll('[role=tab]')];
  tabs.forEach((t, k) => { t.onclick = () => openTab(t.dataset.tab); t.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); const n = tabs[(k + d + tabs.length) % tabs.length]; openTab(n.dataset.tab); n.focus(); } }; });
  const tile = (v, fn) => { const b = el('button', { type: 'button', className: 'tile' }, el('b', { textContent: v.name }), el('span', { textContent: v.sub })); b.dataset.view = v.id ?? v.name; b.onclick = () => { endTour(); fn(); }; return b; };
  $('views').append(...VIEWS.map((v) => tile(v, () => selectView(v.name)))); $('circuits').append(...CIRCUITS.map((c) => tile(c, () => selectCircuit(c.id)))); $('pathways').append(...PATHWAYS.map((c) => tile(c, () => selectPathway(c.id)))); $('damage').append(...DAMAGE.map((c) => tile({ ...c, sub: `${title({ name: c.region, side: c.side })}` }, () => selectDamage(c.id)))); $('conditions').append(...CONDITIONS.map((c) => tile(c, () => selectCondition(c.id))));
  $('tourGo').onclick = () => goTour(0); $('quizGo').onclick = startQuiz; $('reelGo').onclick = () => { endTour(); playReel(); };
  $('cardClose').onclick = () => { if (reelOn()) stopReel(true); else if (quizOn()) selectView('Major bundles'); else if (tour !== null) endTour(true); else { cardClosed = true; drawCard(); } };
  $('lobeKey').replaceChildren(...LOBES.map((l) => { const k = el('span', { textContent: l }); k.style.setProperty('--c', LOBE_COLORS[l]); return k; }));
  // layers
  for (const f of Object.keys(FAMILIES)) {
    const c = el('input', { type: 'checkbox' }); $('families').append(el('label', { className: 'check' }, c, FAMILIES[f]));
    c.addEventListener('input', () => { s.families = c.checked ? [...s.families, f] : s.families.filter((x) => x !== f); custom(); applyScene(); }); syncers.push(() => { c.checked = s.families.includes(f); });
  }
  const nice = (k) => { const n = k.split('_')[1], c = PATHWAYS.find((x) => x.tract === k); return k.startsWith('Cranial') ? c.name : n === 'Cerebellum' ? 'Within the cerebellum' : cap(n.replace(/(?<=[a-z])(?=[A-Z])/g, ' ').toLowerCase()); }, tracts = [...new Set(app.brain.meta.bundles.map(tractKey))];
  $('tract').append(new Option('All of the kinds below', ''), ...Object.keys(FAMILIES).map((f) => el('optgroup', { label: FAMILIES[f] }, ...tracts.filter((k) => k.startsWith(`${f}_`)).map((k) => new Option(nice(k), k)))));
  $('nucleus').append(new Option('All', -1), ...app.brain.meta.nuclei.map((n, i) => new Option(NUCLEI[n] ?? n, i)));
  $('ends').append(new Option('Anywhere', 'all'), new Option('Highlighted regions', 'selection'), ...LOBES.map((l) => new Option(l, l)));
  for (const k of ['surface', 'deep', 'topacity', 'activity']) bind(k, k, applyLook);
  for (const k of ['dim', 'speed']) bind(k, k, () => {});
  for (const k of ['color', 'tract', 'ends', 'tcolor', 'links', 'connColor']) bind(k, k, applyScene, text);
  for (const k of ['set', 'nucleus', 'both', 'density', 'nlinks', 'showLabels']) bind(k, k, applyScene);
  for (const k of ['density2', 'density3']) bind(k, 'density', applyScene); // the same setting, also under Regions and Locate
  for (const k of ['density', 'density2', 'density3']) $(k).addEventListener('change', sync);
  $('reach').oninput = (e) => { s.reach = e.target.value; s.focus = null; applyScene(); drawCard(); }; syncers.push(() => { $('reach').value = s.reach; });
  bind('mri', 'mri', applyCuts);
  for (const k of ['conn', 'lesion']) bind(k, k, () => { setProbe(false); syncProbe(); s.focus = null; applyScene(); drawCard(); });
  $('oneAtATime').oninput = (e) => { s.oneAtATime = e.target.checked; }; syncers.push(() => { $('oneAtATime').checked = s.oneAtATime; });
  // slices run from "nothing cut" to "all cut"
  [['Left', 0, 'lo'], ['Right', 0, 'hi'], ['Back', 1, 'lo'], ['Front', 1, 'hi'], ['Bottom', 2, 'lo'], ['Top', 2, 'hi']].forEach(([n, ax, e]) => {
    const min = CUT_RANGE.lo[ax], max = CUT_RANGE.hi[ax];
    slider($('cuts'), `From ${n.toLowerCase()}`, 0, max - min, 1, () => (e === 'lo' ? s.lo[ax] - min : max - s.hi[ax]), (v) => { s[e][ax] = e === 'lo' ? min + v : max - v; }, applyCuts, (v) => (v ? `${'xyz'[ax]} = ${e === 'lo' ? min + v : max - v}` : 'Off'));
  });
  for (const n of Object.keys(SLICES)) $('slices').append(act(n, () => slice(n)));
  $('resetCuts').onclick = resetCuts;
  // fit
  const mm = (v) => `${v > 0 ? '+' : ''}${v} mm`;
  [['Sideways', 'side', -30, 30, 0.5, mm], ['Forward and back', 'depth', -40, 40, 0.5, mm], ['Tilt', 'tilt', -25, 25, 0.5, (v) => `${v}°`], ['Width only', 'width', 75, 125, 0.5, (v) => `${v}%`], ['Length only', 'length', 75, 125, 0.5, (v) => `${v}%`], ['Steadiness', 'steadiness', 0, 1, 0.05, (v) => pct(v)]]
    .forEach(([n, k, a, b, step, f]) => slider($('fit'), n, a, b, step, () => s.fit[k], (v) => { s.fit[k] = v; }, applyFit, f));
  for (const key of ['size', 'height']) {
    const e = $(key); e.addEventListener('input', () => { s.fit[key] = +e.value; applyFit(); }); syncers.push(() => { e.value = s.fit[key]; });
    e.addEventListener('dblclick', () => { s.fit[key] = FIT0[key]; sync(); applyFit(); });
    $(`${key}Down`).onclick = () => nudge(key, -1); $(`${key}Up`).onclick = () => nudge(key, 1);
  }
  $('resetFit').onclick = resetFit; $('recenter').onclick = $('recenter3d').onclick = recenter; $('hide').onclick = () => videoOnly(!st.hidden); $('align').onclick = startAlign;
  $('eyes').oninput = (e) => showEyes(e.target.checked); $('outline').oninput = (e) => { app.brain.head.visible = e.target.checked; wake(); };
  $('fitMore').onclick = () => { panel(true); openTab('fitTab'); };
  // lighting: kept when the view changes, like the fit
  $('rig').append(new Option('Off', 'off'), ...Object.entries(RIGS).map(([k, r]) => new Option(r.name, k)));
  $('rig').oninput = (e) => { Object.assign(s.light, rigDefaults(e.target.value)); sync(); applyLight(); }; syncers.push(() => { $('rig').value = s.light.preset; $('rigBox').hidden = s.light.preset === 'off'; });
  $('lightHead').oninput = (e) => { s.light.head = e.target.value === 'head'; applyLight(); }; syncers.push(() => { $('lightHead').value = s.light.head ? 'head' : 'screen'; });
  const side = (v) => (v === 0 ? 'Front' : Math.abs(v) === 180 ? 'Behind' : `${Math.abs(v)}° ${v < 0 ? 'left' : 'right'}`);
  [['Light around', 'around', -180, 180, 5, side], ['Light height', 'height', -90, 90, 5, (v) => (v === 0 ? 'Level' : `${Math.abs(v)}° ${v > 0 ? 'up' : 'down'}`)], ['Fiber width', 'width', 0, 5, 0.1, (v) => (v ? `${v} px` : 'Thin')], ['Shadow depth', 'shadow', 0, 1, 0.05, pct], ['Depth fade', 'fade', 0, 0.8, 0.05, pct], ['Shine', 'shine', 0, 0.3, 0.01, (v) => pct(v / 0.3)]]
    .forEach(([n, k, a, b, step, f]) => slider($('lightSliders'), n, a, b, step, () => s.light[k], (v) => { s.light[k] = v; }, applyLight, f));
  $('resetLight').onclick = () => { Object.assign(s.light, rigDefaults(s.light.preset)); sync(); applyLight(); };
  // marker
  const where = (minus, plus) => (v) => (v === 0 ? '0' : `${Math.abs(v)} ${v < 0 ? minus : plus}`);
  [['Width', 'left', 'right'], ['Depth', 'back', 'front'], ['Height', 'down', 'up']].forEach(([name, minus, plus], a) => slider($('probeSliders'), name, CUT_RANGE.lo[a], CUT_RANGE.hi[a], 0.5, () => s.probe.at[a], (v) => { const q = [...s.probe.at]; q[a] = v; moveTo(q); }, () => {}, where(minus, plus)));
  slider($('probeSliders'), 'Reach', 2, 12, 0.5, () => s.probe.r, (v) => { s.probe.r = v; }, refreshProbe, (v) => `${v} mm`);
  const probeSync = syncers.slice(-4); [...$('probeSliders').children].slice(0, 3).forEach((e, a) => e.style.setProperty('--c', AXIS_COLORS[a]));
  syncers.push(syncProbe); $('probeGo').onclick = () => toggleProbe(); $('probeHome').onclick = () => moveTo([0, 20, 10]);
  $('probeEnds').oninput = (e) => { s.probe.ends = e.target.value === 'ends'; refreshProbe(); };
  buildProbe(() => { refreshRegions(); },
    () => { drawMri(); for (const f of probeSync) f(); $('probeSliders').querySelectorAll('input').forEach(paint); });
  buildMri((q) => { if (!s.probe.on) toggleProbe(true); moveTo(q); });
  // regions
  $('clearSel').onclick = () => { if (s.probe.on) { toggleProbe(false); return; } if (current?.id) { selectView('Major bundles'); return; } app.brain.selected.clear(); app.brain.subs.clear(); refreshRegions(); };
  $('hideSel').onclick = () => { setProbe(false); sync(); for (const i of app.brain.selected) app.brain.hidden.add(i); app.brain.selected.clear(); refreshRegions(); };
  $('showAll').onclick = () => { app.brain.hidden.clear(); refreshRegions(); };
  $('stim').onclick = () => { if (!s.activity) { s.activity = true; sync(); applyLook(); } app.sim.stimulate(app.brain.selected); };
  // top bar and dock
  $('cam').onclick = () => videoOnly(false, true); $('videoOnly').onclick = () => videoOnly(true, true); $('free').onclick = () => { stopCamera(); setMode('free'); };
  $('photo').onclick = () => snapshot(); $('record').onclick = toggleRecording; $('panelToggle').onclick = () => panel();
  $('full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.());
  $('help').onclick = () => $('helpBox').showModal();
  for (const b of document.querySelectorAll('[data-look]')) b.onclick = () => lookFrom(b.dataset.look);
  $('spin').onclick = () => setSpin(!orbit.autoRotate);
  $('zoom').max = Math.log2(ZOOM_MAX); $('zoom').oninput = (e) => setZoom(2 ** +e.target.value); $('zoomIn').onclick = () => setZoom(s.zoom * 1.25); $('zoomOut').onclick = () => setZoom(s.zoom / 1.25);
  $('follow').oninput = (e) => setFollow(e.target.checked);
  document.addEventListener('input', (e) => { if (e.target.type === 'range') paint(e.target); });
  const start = (fn) => () => { $('welcome').close(); fn(); };
  // in video only, using any brain control brings the brain back; the listeners run before the control's own
  const back = (e) => { if (st.hidden && isFace()) { const t = e.target; if (e.type === 'click' ? t.closest('#panel button:not([role=tab]),#panel canvas,#align,.step:not(#zoomIn,#zoomOut)') : t.closest('#panel,#size,#height') && !t.matches('#search,#brain,#follow')) videoOnly(false); } };
  for (const k of ['click', 'input']) document.addEventListener(k, back, true);
  $('wCam').onclick = start(() => videoOnly(false, true)); $('w3d').onclick = start(() => {}); $('wTour').onclick = start(() => goTour(0)); $('welcome').addEventListener('close', () => remember('seen', '1'));
  hooks.mode.push(() => { hideBrain(isFace() && plain); drawCard(); });
  hooks.mode.push(() => { if (isFace()) { endTour(); if (quizOn()) selectView('Major bundles'); } $('tip').hidden = true; });
  setHeading(() => (quizOn() ? '' : app.probe ? `At the marker: ${app.probe.name}` : tour !== null ? TOUR[tour].title : app.brain.subs.size === 1 ? `${subTitle(app.brain.meta.subs[[...app.brain.subs][0]])}${s.conn ? ': connections' : ''}` : app.brain.selected.size === 1 ? `${title(app.brain.meta.regions[[...app.brain.selected][0]])}${s.conn ? (s.lesion ? ': simulated lesion' : ': connections') : ''}` : current?.name ?? ''));
  keyboard(); probeMouse($('gl')); mouse(); setZoom(1); setFollow(true); buildRegions();
}
// Video only: the camera without the brain. `start` also turns the camera on.
let plain = false;
function videoOnly(on, start) {
  plain = on; if (!isFace()) { if (start) startCamera(); return; }
  if (on) { if (reelOn()) stopReel(true); if (quizOn()) selectView('Major bundles'); }
  hideBrain(on); drawCard(); if (start && !st.source) startCamera();
}
export function panel(open = document.body.classList.contains('closed')) { document.body.classList.toggle('closed', !open); $('panelToggle').setAttribute('aria-expanded', open); $('panelToggle').title = open ? 'Hide panel (P)' : 'Show panel (P)'; }
export const welcome = () => { try { if (localStorage.getItem('seen')) return; } catch { return; } $('welcome').showModal(); };

function keyboard() {
  const K = { '+': () => setZoom(s.zoom * 1.25), '=': () => setZoom(s.zoom * 1.25), '-': () => setZoom(s.zoom / 1.25), 0: () => setZoom(1), '[': () => nudge('size', -1), ']': () => nudge('size', 1), r: recenter, b: () => videoOnly(!st.hidden), e: startAlign,
    c: () => $('conn').click(), l: () => { if (!s.conn) $('conn').click(); $('lesion').click(); }, x: () => { toggleProbe(); if (s.probe.on) openTab('locate'); }, p: () => panel(), s: () => snapshot(), f: () => $('full').click(), '?': () => $('help').click(), escape: () => { if (!$('card').hidden) $('cardClose').click(); } };
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.matches?.('select,input[type=search]') || document.querySelector('dialog[open]')) return;
    if (e.key !== 'Escape' && !e.target.matches?.('input') && quizKey(e.key)) return;
    if (!e.target.matches?.('input') && reelKey(e.key)) { e.preventDefault(); return; }
    if (st.hidden && 'xe[]'.includes(e.key.toLowerCase())) videoOnly(false);
    const k = K[e.key.toLowerCase()]; if (k) { k(); return; }
    if (s.probe.on && !e.target.matches?.('input') && e.target.getAttribute?.('role') !== 'tab') {
      const n = e.shiftKey ? 5 : 1, go = { ArrowLeft: () => stepSideways(-n), ArrowRight: () => stepSideways(n), ArrowUp: () => step(2, n), ArrowDown: () => step(2, -n), ',': () => step(1, -n), '<': () => step(1, -n), '.': () => step(1, n), '>': () => step(1, n) }[e.key];
      if (go) { e.preventDefault(); go(); return; }
    }
    if (isFace() && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.target.matches?.('input') && !e.target.closest?.('#panel')) { e.preventDefault(); if (st.hidden) videoOnly(false); nudge('height', e.key === 'ArrowUp' ? 1 : -1); }
  });
}
function mouse() {
  const gl = $('gl'), ray = new THREE.Raycaster(); let drag = null, down = null, tipAt = 0;
  const under = (e, part) => { const b = gl.getBoundingClientRect(); let x = ((e.clientX - b.left) / b.width) * 2 - 1; if (isFace()) x = -x; ray.setFromCamera(new THREE.Vector2(x, 1 - ((e.clientY - b.top) / b.height) * 2), camera()); return app.brain.pick(ray, part); };
  gl.addEventListener('wheel', (e) => { e.preventDefault(); setZoom(s.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002))); }, { passive: false });
  gl.addEventListener('pointerdown', (e) => { drag = down = [e.clientX, e.clientY]; $('tip').hidden = true; gl.setPointerCapture(e.pointerId); });
  gl.addEventListener('pointermove', (e) => {
    if (!drag) { // name the region under the pointer
      if (isFace() || quizOn() || e.pointerType === 'touch' || performance.now() - tipAt < 90) return;
      tipAt = performance.now(); const i = under(e), t = $('tip'), b = $('stage').getBoundingClientRect(); t.hidden = i < 0; gl.style.cursor = i < 0 ? '' : 'pointer';
      const r = s.color === 'brodmann' && i >= 0 && app.brain.meta.subs[under(e, true)], k = r && areasOf(r.short)[0];
      if (i >= 0) { t.textContent = k ? `BA ${k}: ${AREAS[k].name}` : title(app.brain.meta.regions[i]); t.style.transform = `translate(${e.clientX - b.left + 14}px,${e.clientY - b.top + 14}px)`; } return;
    }
    if (!isFace() || s.zoom === 1) return;
    const b = gl.getBoundingClientRect(), dx = e.clientX - drag[0], dy = e.clientY - drag[1]; if (s.follow && Math.hypot(dx, dy) < 5) return;
    setFollow(false); drag = [e.clientX, e.clientY]; view.cx += (dx / b.width) * 2 * view.h; view.cy += (dy / b.height) * 2 * view.h; // the picture is mirrored, so sideways drags flip
  });
  gl.addEventListener('pointerleave', () => { $('tip').hidden = true; });
  for (const t of ['pointerup', 'pointercancel']) gl.addEventListener(t, () => { drag = null; });
  gl.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4 || st.fade < 0.5 || st.hidden) return;
    if (s.color === 'brodmann' && !quizOn() && !s.probe.on) { const r = app.brain.meta.subs[under(e, true)], k = r && areasOf(r.short)[0]; if (k) { selectArea(k, { side: r.side, from: false }); return; } }
    const i = under(e); if (i >= 0) toggleRegion(i, { add: e.shiftKey || e.metaKey });
  });
}
