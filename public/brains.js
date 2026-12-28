// Choosing between the average template and imported brains, and saying plainly which parts are whose.
import { $, app, brainId, el, remember, status } from './state.js';

export async function buildBrainMenu(lost) {
  let list = null; try { const r = await fetch('brains.json'); if (r.ok) list = await r.json(); } catch { /* a website copy has no imported brains */ }
  const m = $('brain'), p = app.brain.meta.person;
  m.append(el('option', { value: '', textContent: 'Average brain' }), ...(list ?? []).map((b) => el('option', { value: b.id, textContent: b.name })), ...(list && navigator.platform.startsWith('Mac') ? [el('option', { value: '+', textContent: 'Add a scan…' })] : []));
  m.value = brainId.now;
  m.onchange = () => {
    if (m.value === '+') { m.value = brainId.now; $('addScan').showModal(); return; }
    remember('brain', m.value); location.reload();
  };
  if (lost) { remember('brain', ''); $('brainNote').textContent = lost; }
  if (!p) return;
  document.body.dataset.person = '1';
  $('welcomeText').textContent = 'BrainMirror places the brain from this scan over your camera picture, and moves it with you. The fibers are the average brain’s, bent to fit.';
  $('brainNote').textContent = `Brain shape, scalp and MRI are from this scan: ${p.width} mm wide, ${p.length} mm long, about ${p.volume} ml. Region borders, deep structures and fibers are the average template’s, bent to fit. They are not this person’s own wiring.`
    + (p.eyesFound ? '' : ' The eyes could not be found in the scan, so its size over the camera is a rough guess.');
  $('source').textContent = 'Brain shape from an imported T1 MRI. Fibers and region borders from an average brain (Human Connectome Project). Not for medical use. Video and scans stay on this computer.';
  $('sliceNote').textContent = 'Positions are in millimeters, in this brain’s own size, lined up with the MNI axes: x runs left to right, y back to front, z bottom to top.';
}
