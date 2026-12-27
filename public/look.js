// Turns the settings into what is drawn: surfaces, fibers, links, labels, connections and simulated lesions.
import * as THREE from 'three';
import { amount, LOBE_COLORS, MAX_SHOWN } from './brain.js';
import { $, app, cap, el, s } from './state.js';
import { camera, hooks, isFace, st, wake } from './stage.js';
import { limitNote } from './light.js';
import { REGIONS } from './content.js';
import { areasOf, groupOf, structure } from './brodmann.js';

export const LOBES = ['Frontal', 'Parietal', 'Temporal', 'Occipital', 'Cingulate', 'Insula', 'Subcortical', 'Hindbrain'];
export const title = (r) => { const n = REGIONS[r.name]?.title ?? cap(r.name); return r.side ? `${n} (${r.side})` : n; };
export const subTitle = (r) => `${r.name}${r.kind === 'cortex' && !r.name.includes(r.short) ? `, ${r.short}` : ''}${r.side ? ` (${r.side})` : ''}`;
export const isLit = () => app.brain.selected.size + app.brain.subs.size > 0;
const inLobe = (l) => new Set(app.brain.meta.regions.flatMap((r, i) => (r.lobe === l && i < app.brain.meta.nr ? [i] : [])));
const endSet = () => (s.ends === 'all' ? null : s.ends === 'selection' ? app.brain.selected : inLobe(s.ends));

export function applyLook() {
  const { brain } = app;
  brain.cortexMat.uniforms.uOpacity.value = s.surface; brain.deepMat.uniforms.uOpacity.value = s.deep * ([...brain.subs].some((i) => brain.meta.subs[i].atlas === 'Drawing') ? 1 : s.conn && s.lesion ? 0.6 : s.conn || app.probe ? 0.2 : [...brain.subs].some((i) => brain.meta.subs[i].kind !== 'cortex') ? 0.4 : 1); // keep the fibers, or a highlighted part inside, in view
  brain.shared.uHl.value = s.conn || app.probe ? 0.5 : 0.8;
  brain.cortex.visible = brain.pre.visible = s.surface > 0.005 || isLit(); brain.deep.visible = s.deep > 0.005 || isLit();
  brain.tractMat.uniforms.uOpacity.value = s.conn || app.probe ? Math.min(1, s.topacity * 1.6) : s.topacity; brain.tractMat.depthWrite = brain.ribbonMat.depthWrite = s.topacity > 0.3;
  brain.shared.uActOn.value = s.activity ? 1 : 0; brain.tractMat.uniforms.uPulse.value = s.activity ? 1 : 0; wake();
}
export function applyScene() {
  const { brain } = app; if (brain.selected.size) brain.subs.clear(); if (brain.subs.size) s.lesion = false; // one kind of highlight at a time
  $('lesion').disabled = brain.subs.size > 0; $('lesion').checked = s.lesion;
  brain.reach = s.lesion ? 'all' : s.reach; const found = s.conn ? listConnections() : null;
  const near = new Set(app.probe ? app.probe.ends.slice(0, 5).map(([i]) => i) : !found || s.quiz ? [] : s.focus !== null ? [s.focus] : (s.lesion ? brain.losses().slice(0, 6) : found.rows.slice(0, 8)).map((r) => r.i)); near.delete(-1);
  const whole = groupOf(brain.meta.subs, brain.subs); brain.byArea = !!whole?.id && !whole.key && structure(whole.id).keys.length > 1 && !s.quiz; // a structure shows each of its Brodmann areas in its own color
  brain.updateRegions(s.color, near, s.conn && s.lesion ? new Map(brain.losses().map((r) => [r.i, r.share])) : null, s.quiz);
  if (s.conn) {
    const k = brain.filterTracts({ show: 'region', focus: s.focus, density: s.density, color: s.lesion ? 'lesion' : s.connColor });
    $('count').textContent = 'Showing region connections. Turn that off under Regions to use these choices.';
    connectionNote(found, k);
  } else if (app.probe) {
    const { all } = app.probe, n = Math.min(MAX_SHOWN, amount(s.density, 1200, all.length)), only = new Set(); for (let k = 0; k < n; k++) only.add(all[Math.floor((k * all.length) / n)]); // spread over all sources
    brain.filterTracts({ show: 'only', only, color: 'direction' });
    $('probeNote').textContent = !all.length ? '' : `Drawing ${only.size.toLocaleString()} of ${all.length.toLocaleString()} fibers. Counts come from the app’s stored fibers, which hold extra ones from the thalamus and brainstem.`;
    $('count').textContent = 'Showing fibers at the marker. Turn it off under Locate to use these choices.';
  } else if (app.only) {
    brain.filterTracts({ show: 'only', only: app.only, color: 'direction' });
  } else {
    const n = brain.filterTracts({ show: ['bundles', 'whole', 'thalamus'][s.set] ?? 'none', families: new Set(s.families), tract: s.tract, nucleus: s.nucleus, ends: endSet(), both: s.both, density: s.density, color: s.tcolor });
    $('count').textContent = s.set < 0 ? '' : s.ends === 'selection' && !brain.selected.size ? 'Highlight a region to see its fibers.' : `${n.shown.toLocaleString()} of ${n.total.toLocaleString()} fibers shown.${n.shown === MAX_SHOWN ? ' That is the most the app draws at once.' : ''}${s.set === 0 && n.total < 40 ? ' The atlas holds only a few fibers for this one.' : ''}`;
  }
  const k = brain.updateLinks(s.links, brain.selected, s.nlinks, s.ends === 'all' || s.ends === 'selection' ? null : endSet());
  $('linkNote').textContent = { off: '', fc: `${k} links predicted by a model run on the template’s wiring. Not measured with fMRI.`, sc: `${k} links, by number of fibers joining each pair of regions.` }[s.links]
    + (s.links !== 'off' && brain.selected.size ? ' Showing links from the highlighted regions.' : '');
  $('directionKey').hidden = !(app.probe || (s.conn && s.connColor === 'direction' && !s.lesion) || (!s.conn && s.set >= 0 && s.tcolor === 'direction'));
  $('lobeKey').hidden = !(s.color === 'lobe' || (s.conn && s.connColor === 'group' && !s.lesion));
  limitNote(); applyLook(); buildLabels(near);
}
export const applyCuts = () => { app.brain.setCuts(s.lo, s.hi, s.mri); wake(); };

// ---- connections of the highlighted regions, or what a lesion there would cut
export const pct = (x) => (x > 0 && x < 0.01 ? '<1%' : `${Math.round(100 * x)}%`);
function listConnections() {
  const { brain } = app, found = brain.partners();
  if (s.focus !== null && !found.rows.some((r) => r.i === s.focus)) s.focus = null;
  const rows = s.lesion ? brain.losses().map((r) => ({ i: r.i, v: r.share })) : found.rows.map((r) => ({ i: r.i, v: r.n / found.total })), max = rows[0]?.v ?? 1;
  $('partners').replaceChildren(...rows.map(({ i, v }) => {
    const r = brain.meta.regions[i], b = el('button', { type: 'button' }, el('span', { textContent: r ? title(r) : 'Between highlighted regions' }), el('span', { textContent: pct(v) }));
    b.setAttribute('aria-pressed', s.focus === i); b.style.setProperty('--c', s.lesion ? '#ff5a5f' : r ? LOBE_COLORS[r.lobe] : '#e9eef4'); b.style.setProperty('--w', `${(100 * v) / max}%`);
    b.addEventListener('click', () => { const at = $('partners').scrollTop; s.focus = s.focus === i ? null : i; applyScene(); $('partners').scrollTop = at; $('partners').children[rows.findIndex((x) => x.i === i)]?.focus({ preventScroll: true }); });
    return b;
  }));
  return found;
}
function connectionNote({ total: found, rows }, { shown, total, extra }) {
  const one = s.focus !== null && rows.find((r) => r.i === s.focus), n = app.brain.selected.size + app.brain.subs.size, thal = [...app.brain.subs].some((i) => app.brain.meta.subs[i].atlas === 'THOMAS'), regions = rows.filter((r) => r.i >= 0).length;
  const drawn = [...app.brain.subs].every((i) => app.brain.meta.subs[i].atlas === 'Drawing') && app.brain.subs.size > 0, lc = [...app.brain.subs].some((i) => app.brain.meta.subs[i].short === 'LC'), plus = extra ? ` This includes ${extra.toLocaleString()} from a separate trace aimed at the deep structures; the percentages leave those out.` : '';
  $('connNote').textContent = !n ? 'Pick a region below, or click one on the brain.'
    : drawn ? 'This nerve is a drawing. The scan ends before it leaves the skull, so there are no traced fibers to show.'
    : !total && s.reach !== 'all' ? 'No traced fibers of that kind here. Set “Links to” back to everything.'
    : !total && app.brain.subs.size ? 'No fibers were found for this part. That can happen for very small areas.'
    : !total ? 'No region-to-region fibers in this data for that choice.'
    : one ? `${shown.toLocaleString()} of ${total.toLocaleString()} fibers drawn for this pathway.${plus} Click it again to see all.`
    : s.lesion ? `A lesion here would cut ${found.toLocaleString()} fibers to ${regions} regions. Below: the share of its own connections each region would lose.`
    : `${shown.toLocaleString()} of ${total.toLocaleString()} fibers drawn, to ${regions} regions. Click one to see only that pathway.${thal ? ' Thalamic nuclei show fibers to the cortex only.' : ''}${plus}${lc ? ' The locus coeruleus’s own fibers are too fine for this kind of scan, so many of these may belong to its neighbors.' : ''}${app.brain.subs.size && total < 30 ? ' With so few fibers, treat this as a rough hint.' : ''}`;
  $('connFoot').textContent = s.lesion ? 'A teaching simulation. It counts fibers that start or end in the region, not ones that only pass through, and does not predict symptoms.'
    : 'Percentages are shares of the fibers found, not signal strength. Fibers don’t show which way signals travel.';
}

// ---- labels
export let labels = [];
export function buildLabels(near = new Set()) {
  const { brain } = app; $('labels').replaceChildren(); labels = []; if (s.quiz) return;
  const add = (r, name, color, own, marker = false) => {
    const e = el('span', { textContent: name }); e.style.setProperty('--c', color);
    $('labels').append(e); labels.push({ el: e, r, own, marker, p: new THREE.Vector3(...r.center), n: new THREE.Vector3(...r.normal), w: e.offsetWidth, h: e.offsetHeight, shown: false });
  };
  const area = !app.probe && groupOf(brain.meta.subs, brain.subs); // a whole Brodmann area gets its number, not the names of its parts
  if (s.color === 'brodmann' && s.showLabels && !isLit() && !app.probe) { for (const r of brain.areaSpots()) add(r, r.key, `#${brain.areaColor(r.key).getHexString()}`, 0); return; }
  const ids = new Set([...brain.selected, ...near]);
  if (!ids.size && !brain.subs.size) brain.meta.regions.forEach((r, i) => { if (s.showLabels ? i < brain.meta.nr : s.showDeep && r.kind === 'subcortical') ids.add(i); });
  const mark = app.probe && { kind: 'marker', center: s.probe.at, normal: [0, 0, 0] };
  if (mark) for (const i of brain.selected) ids.delete(i); // the marker's label names it
  for (const [r, name, color, own] of [...(mark ? [[mark, app.probe.name, '#ffffff', 2]] : []), ...(mark || area ? [] : [...brain.subs]).map((i) => [brain.meta.subs[i], subTitle(brain.meta.subs[i]), `#${brain.subColor(i).getHexString()}`, 1]), ...[...ids].filter((i) => !brain.hidden.has(i)).map((i) => [brain.meta.regions[i], title(brain.meta.regions[i]), s.conn && s.lesion ? (brain.selected.has(i) ? '#ff5a5f' : '#ff8a1f') : LOBE_COLORS[brain.meta.regions[i].lobe], +brain.selected.has(i)])]) {
    add(r, name, color, own, r === mark);
  }
  if (area) for (const side of area.sides) {
    const S = brain.meta.subs, on = [...brain.subs].filter((k) => S[k].side === side), keys = area.key ? [area.key] : [...new Set(on.map((k) => areasOf(S[k].short)[0]))];
    for (const k of keys) {
      const own = on.filter((q) => areasOf(S[q].short)[0] === k), mean = [0, 1, 2].map((a) => own.reduce((t, q) => t + S[q].center[a], 0) / own.length), off = (q) => S[q].center.reduce((t, v, a) => t + (v - mean[a]) ** 2, 0);
      const r = (!area.id && brain.areaSpots().find((q) => q.key === k && q.side === side)) || S[own.sort((a, b) => off(a) - off(b))[0]]; add(r, `BA ${k} (${side})`, `#${brain.subColor(own[0]).getHexString()}`, 1);
    }
  }
}
// With an opaque surface, only label what the viewer can actually see.
const facing = (l, cam) => s.surface < 0.6 || (l.r.kind === 'cortex' ? (!(Math.abs(l.n.x) > 0.4 && l.n.x * l.p.x < 0) || (l.r.face === 'inner' && (l.p.x < 0 ? s.hi[0] : -s.lo[0]) <= 0)) && l.n.clone().transformDirection(app.brain.group.matrixWorld).dot(cam.getWorldPosition(new THREE.Vector3()).sub(l.p.clone().applyMatrix4(app.brain.group.matrixWorld)).normalize()) > 0.15 : l.r.kind === 'cerebellum');
const mid0 = new THREE.Vector3(0, -18, 8);
hooks.drawn.push(() => {
  if (!labels.length) return;
  const { brain } = app, w = $('frame').clientWidth, h = $('frame').clientHeight, cam = camera(), boxes = [], mid = mid0.clone().applyMatrix4(brain.group.matrixWorld).applyMatrix4(cam.matrixWorldInverse).z;
  const list = labels.map((l) => { const v = l.p.clone().applyMatrix4(brain.group.matrixWorld).applyMatrix4(cam.matrixWorldInverse); return { l, z: v.z, v: v.clone().applyMatrix4(cam.projectionMatrix) }; }).sort((a, b) => b.l.own - a.l.own || b.z - a.z); // what was picked comes first, then the nearest
  for (const { l, z, v } of list) {
    let x = (v.x * 0.5 + 0.5) * w; const y = (0.5 - v.y * 0.5) * h; if (isFace()) x = w - x; if (l.marker) x += 13; // keep the point itself in view
    const box = [x, y - l.h / 2, x + l.w, y + l.h / 2], deep = l.r.kind === 'subcortical' && s.showDeep;
    l.shown = st.fade > 0.5 && !st.hidden && brain.inCuts(l.p) && (l.marker || isLit() || deep || (z > mid - 1 && facing(l, cam))) && !boxes.some((b) => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1]);
    l.el.style.visibility = l.shown ? 'visible' : 'hidden';
    if (l.shown) { boxes.push(box); l.x = x; l.y = y; l.el.style.transform = `translate(${box[0]}px,${box[1]}px)`; }
  }
});
