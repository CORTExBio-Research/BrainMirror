// Shared settings and small helpers.
import { CUT_RANGE } from './brain.js';

export const $ = (id) => document.getElementById(id);
export const cap = (t) => t[0].toUpperCase() + t.slice(1);
export const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
export const status = (t = '') => { if ($('status').textContent !== t) $('status').textContent = t; };

// The saved copy in this browser (or app) wins over these. The lens angle is an estimate, not a measured value.
export const FIT0 = { side: 0, height: 0, depth: 0, tilt: 0, size: 100, width: 100, length: 100, lens: 42, steadiness: 0.6, eyeSide: 0 };
export const DEFAULTS = { surface: 0.28, deep: 0.6, color: 'plain', dim: 0.25, set: 0, families: ['Association', 'ProjectionBasalGanglia', 'ProjectionBrainstem', 'Commissure', 'Cerebellum'], tract: '',
  nucleus: -1, ends: 'all', both: false, tcolor: 'direction', topacity: 0.5, density: 0.5, links: 'off', nlinks: 80,
  activity: false, speed: 1, showLabels: false, showDeep: false, conn: false, focus: null, connColor: 'group', reach: 'all', lesion: false };
export const ZOOM_MAX = 8;
export const s = { ...DEFAULTS, fit: { ...FIT0 }, lo: [...CUT_RANGE.lo], hi: [...CUT_RANGE.hi], mri: true, zoom: 1, follow: true, probe: { on: false, at: [0, 20, 10], r: 5, ends: false }, oneAtATime: true, quiz: false };
export const remember = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

// Which brain to show: '' is the average template, otherwise an imported brain's id. Each keeps its own fit.
let chosen = ''; try { chosen = localStorage.getItem('brain') || ''; } catch { /* private mode */ }
export const brainId = { now: /^[a-z0-9-]+$/.test(chosen) ? chosen : '' };
export const fitKey = () => (brainId.now ? `fit2:${brainId.now}` : 'fit2');
export function loadFit() { Object.assign(s.fit, FIT0); try { Object.assign(s.fit, JSON.parse(localStorage.getItem(fitKey()) || '{}')); } catch { /* ignore bad saved fit */ } }

export const app = { brain: null, sim: null, probe: null, only: null }; // filled in by main.js; probe = what the marker found, see probe.js; only = fiber numbers to show instead of a set
export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
