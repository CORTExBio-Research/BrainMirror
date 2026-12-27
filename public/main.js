// Starts BrainMirror: loads the brain, builds the controls, begins drawing.
import { Brain } from './brain.js';
import { Activity } from './sim.js';
import { $, app, brainId, loadFit, s, status } from './state.js';
import * as stage from './stage.js';
import { applyFit, attachEyes } from './fit.js';
import { applyCuts } from './look.js';
import { applyLight } from './light.js';
import { buildControls, selectView, welcome } from './ui.js';
import { snapshot } from './share.js';
import { buildBrainMenu } from './brains.js';

const progress = (f) => status(`Loading the brain… ${Math.round(100 * f)}%`);
try {
  let lost = '';
  try { app.brain = await Brain.load(brainId.now ? `brains/${brainId.now}` : 'data', progress); } catch (e) {
    if (!brainId.now) throw e;
    lost = `The imported brain could not be loaded (${e.message}). Showing the average brain instead.`; brainId.now = ''; app.brain = await Brain.load('data', progress);
  }
  loadFit(); stage.placeBrain(app.brain.meta.person); app.sim = new Activity(app.brain.d.sc, app.brain.meta.nr);
  stage.fit.add(app.brain.group); attachEyes();
  buildControls(); await buildBrainMenu(lost); applyFit(); applyCuts(); applyLight(); stage.setMode('free'); selectView('Major bundles'); stage.start();
  if ($('status').textContent.startsWith('Loading')) status(); document.body.classList.add('ready');
  window.brainMirror = { app, s, ...stage, snapshot }; // for debugging and tests
  const still = new URLSearchParams(location.search).get('still'); // ?still=/test/astronaut.png uses a photo instead of the camera
  if (still?.startsWith('/')) { const im = new Image(); im.src = still; await im.decode(); await stage.useSource(im); } else welcome();
} catch (e) { console.error(e); status(`Could not start: ${e.message}`); $('gl').style.cursor = 'default'; }
