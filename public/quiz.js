// The quiz: rounds of ten questions that use the 3D brain. Answers explain themselves, grow the region's fibers and link to further reading.
import { CUT_RANGE } from './brain.js';
import { $, app, cap, el, reducedMotion, remember, s } from './state.js';
import { faceRegion, hooks, isFace, lookFrom, setMode, setSpin, stopCamera, wake, shiftView } from './stage.js';
import { applyCuts, applyScene, subTitle, title } from './look.js';
import { REGIONS, SUBS } from './content.js';
import { AREAS, KNOWN, members, SHOWN } from './brodmann.js';
import { ALIKE, CASES, LEARN, LINKS, PATHS, REFS } from './learn.js';
import { act, drawCard, endTour, faceArea, openRegion, selectArea, refreshRegions, selectView, sync } from './ui.js';

const ROUND = 10, SECONDS = 20;
const TOPICS = [['mixed', 'Mix of everything', ['where', 'find', 'role', 'link', 'path', 'case']], ['places', 'Where is it?', ['where', 'find', 'where']], ['roles', 'What does it do?', ['role']], ['wiring', 'What connects to what?', ['link', 'path']], ['cases', 'Clinical cases', ['case']], ['numbers', 'Brodmann areas', ['number', 'known']]];
const OUTER = ['precentral', 'postcentral', 'superior frontal', 'rostral middle frontal', 'caudal middle frontal', 'pars triangularis', 'pars opercularis', 'supramarginal', 'inferior parietal', 'superior parietal', 'superior temporal', 'middle temporal', 'inferior temporal', 'lateral occipital', 'cerebellum'];
let g = null, timer = 0; // the game: { stage: menu | ask | answer | end, topic, n, right, points, streak, marks, missed, used, q }
export const quizOn = () => !!g;
const pick = (a) => a[Math.floor(Math.random() * a.length)], best = (t) => { try { return +localStorage.getItem(`quiz:${t}`) || 0; } catch { return 0; } };
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
let timed = false;

export function startQuiz() { if (isFace()) { stopCamera(); setMode('free'); } endTour(); selectView('Cortex'); app.brain.hidden.clear(); g = { stage: 'menu' }; shiftView(170); setSpin(!reducedMotion); drawCard(); }
export function stopQuiz() { // called whenever something else is shown
  clearTimeout(timer); if (!g) return false; g = null; shiftView(0); app.only = null; s.quiz = false; s.mri = true; app.brain.shared.uGrow.value = 1; app.brain.shared.uBeat.value = 0;
  $('card').classList.remove('quiz', 'shake'); $('cardActions').classList.remove('stack'); return true;
}
function begin(topic) { g = { stage: 'ask', topic, shift: Math.floor(Math.random() * 6), n: 0, right: 0, points: 0, streak: 0, marks: [], missed: [], used: new Set(), asked: new Set() }; next(); }

// ---- questions: { type, text, options, answer, i or k or path, why, refs }
const nameOf = (i) => app.brain.meta.regions[i].name;
const alike = (a, b) => a === b || ALIKE.some((x) => x.includes(a) && x.includes(b));
const fresh = (list, id) => { const left = list.filter((x) => !g.used.has(id(x))); const x = pick(left.length ? left : list); g.used.add(id(x)); return x; };
const MAKE = {
  where() { const i = region((r) => r.name !== 'cerebellum'), r = R(i); return { i, text: 'What is the highlighted region called?', note: r.side ? `It is on the ${r.side === 'L' ? 'left' : 'right'} side.` : '', answer: r.name, options: others(r.name, (n) => kind(n) === r.kind) }; },
  find() { const name = fresh(OUTER, (n) => `find:${n}`); return { i: at(name), find: true, side: pick(['left', 'right']), text: `Click the ${label(name)} on the brain.`, note: 'You can turn the brain first. Either side counts.', answer: name }; },
  role() { const i = region(), name = nameOf(i); return { i, quiet: true, text: 'Which region fits this description?', note: LEARN[name].role + '.', answer: name, options: others(name, (n) => !alike(n, name)) }; },
  link() { const c = fresh(LINKS, (x) => `link:${x.q}`); return { i: at(c.answer, c.answer === 'pericalcarine' || !c.path ? '' : 'L'), quiet: true, text: c.q, answer: c.answer, options: shuffle([c.answer, ...c.others]), refs: c.refs, show: PATHS.find((x) => x.name === c.path) }; },
  path() { const p = fresh(PATHS, (x) => `path:${x.name}`); return { path: p, text: 'Which pathway is this?', answer: p.name, options: shuffle([p.name, ...shuffle(PATHS.filter((x) => x !== p).map((x) => x.name)).slice(0, 3)]), refs: p.refs }; },
  number() { const k = fresh(SHOWN, (x) => `ba:${x}`); return { ba: k, text: 'Which Brodmann area is highlighted?', answer: `BA ${k}`, options: numbers(k), refs: ['zilles', 'strotzer'] }; },
  known() { const [what, k] = fresh(KNOWN, (x) => `ba:${x[1]}`); return { ba: k, quiet: true, text: `Which Brodmann area is ${what}?`, answer: `BA ${k}`, options: numbers(k), refs: ['zilles', 'strotzer'] }; },
  case() {
    const c = fresh(CASES.filter((x) => !x.sub || app.brain.meta.subs.some((r) => r.short === x.sub)), (x) => `case:${x.q}`), k = c.sub ? app.brain.meta.subs.findIndex((r) => r.short === c.sub) : -1, name = c.sub ? app.brain.meta.subs[k].name : c.answer;
    return { ...(c.sub ? { k } : { i: at(c.answer) }), quiet: true, text: c.q, answer: name, options: shuffle([name, ...c.others]), why: c.why, refs: c.refs };
  },
};
const numbers = (k) => shuffle([k, ...shuffle(SHOWN.filter((x) => x !== k)).slice(0, 3)]).map((x) => `BA ${x}`);
const R = (i) => app.brain.meta.regions[i], kind = (n) => R(at(n)).kind;
const at = (name, side = '') => app.brain.meta.regions.findIndex((r) => r.name === name && (!side || r.side === side));
const label = (n) => (/cerebellum|brainstem/.test(n) ? n : /pars|insula|thalamus|caudate|putamen|pallidum|hippocampus|amygdala|accumbens|cuneus/.test(n) ? n : `${n} region`);
function region(ok = () => true) { const { meta } = app.brain; return fresh(meta.regions.flatMap((r, i) => (i < meta.nr && LEARN[r.name] && ok(r) ? [i] : [])), (i) => `r:${nameOf(i)}`); }
function others(name, ok) { const all = [...new Set(app.brain.meta.regions.slice(0, app.brain.meta.nr).map((r) => r.name))].filter((n) => n !== name && ok(n)); return shuffle([name, ...shuffle(all).slice(0, 3)]); }

function next() {
  const kinds = TOPICS.find((t) => t[0] === g.topic)[2]; app.only = null; s.conn = false; s.focus = null;
  for (let t = 0; t < 20; t++) { g.q = MAKE[g.topic === 'mixed' ? kinds[(g.n + g.shift) % kinds.length] : pick(kinds)](); if (!g.asked.has(g.q.answer)) break; } // no answer twice in a round
  g.asked.add(g.q.answer); g.stage = 'ask'; g.hint = null; g.wrong = null;
  const { brain } = app, q = g.q; brain.selected.clear(); brain.subs.clear(); s.quiz = true; s.set = -1; s.color = 'plain'; uncut(); setSpin(false); brain.shared.uGrow.value = 1; brain.shared.uBeat.value = 0;
  if (q.path) { showPath(q.path); lookFrom(q.path.view); grow(1.4); }
  else if (q.find || q.quiet) { s.surface = 1; s.deep = 0.6; if (q.find) lookFrom(q.side); else setSpin(!reducedMotion); }
  else if (q.ba) { for (const i of members(brain.meta.subs, q.ba)) brain.subs.add(i); aimArea(q.ba); beat(); }
  else { brain.selected.add(q.i); aim(q.i); beat(); }
  clearTimeout(timer); g.due = performance.now() + SECONDS * 1000; if (timed) timer = setTimeout(() => answer(null), SECONDS * 1000);
  applyCuts(); sync(); refreshRegions();
}
const uncut = () => { s.lo = [...CUT_RANGE.lo]; s.hi = [...CUT_RANGE.hi]; s.mri = false; };
function showPath(p) { const { meta, d } = app.brain, ok = new Set(meta.bundles.flatMap((b, k) => (b.startsWith(p.key) ? [k] : []))); app.only = new Set(); for (let i = 0; i < meta.ntracts; i++) if (d.tm[i * 4] === 0 && ok.has(d.tm[i * 4 + 1])) app.only.add(i); s.surface = 0.16; s.deep = 0; s.topacity = 0.8; }
function aim(i) { // turn, and open the brain along the midline to show inner surfaces
  const r = R(i), deep = r.kind === 'subcortical', medial = r.kind === 'cortex' && Math.abs(r.normal[0]) > 0.4 && r.normal[0] * r.center[0] < 0;
  uncut(); if (medial) (r.side === 'L' ? s.hi : s.lo)[0] = 0;
  s.surface = deep ? 0.18 : /insula|transverse/.test(r.name) ? 0.35 : 1; // these two lie buried in a groove
  s.deep = deep ? 0.5 : 0.6;
  if (medial) lookFrom(r.side === 'L' ? 'right' : 'left'); else if (deep) lookFrom([r.side === 'L' ? 0.8 : -0.8, 0.2, 0.55]); else if (r.kind === 'cerebellum') lookFrom([0.6, -0.1, -0.8]); else faceRegion(r);
}

function aimArea(k) { // as aim(), for a Brodmann area
  const at = app.brain.areaSpots().find((r) => r.key === k && r.side === 'L'), medial = at?.face === 'inner';
  uncut(); if (medial) s.hi[0] = 0; s.surface = /^(41|42|52)$/.test(k) ? 0.35 : 1; s.deep = 0.6; faceArea(k, 'L');
}

export function quizPick(i) { if (g?.stage !== 'ask' || !g.q.find || i < 0) return; g.clicked = i; answer(nameOf(i)); }
export function quizKey(key) {
  if (!g) return false;
  if (g.stage === 'ask' && g.q.options && /^[1-4]$/.test(key)) { const b = $('cardActions').querySelectorAll('.choice')[+key - 1]; if (b && !b.disabled) b.click(); return true; }
  if (g.stage === 'ask' && key.toLowerCase() === 'h') { hint(); return true; }
  return /^[0-9cxle]$/i.test(key); // these would give the answer away
}
function hint() {
  const q = g.q; if (g.hint) return;
  if (q.options) g.hint = { gone: new Set(shuffle(q.options.filter((o) => o !== q.answer)).slice(0, 2)) };
  else g.hint = { text: `It is in the ${({ Insula: 'insula', Hindbrain: 'back, below the cortex' })[R(q.i).lobe] ?? `${R(q.i).lobe.toLowerCase()} lobe`}.` };
  drawCard();
}
function answer(a) {
  if (g?.stage !== 'ask') return; clearTimeout(timer);
  const q = g.q, ok = a === q.answer; g.stage = 'answer'; g.given = a; g.n++; g.marks.push(ok); g.streak = ok ? g.streak + 1 : 0;
  g.gain = ok ? (g.hint ? 5 : 10) + (g.streak >= 3 ? 5 : 0) + (timed ? Math.round(5 * Math.max(0, g.due - performance.now()) / (SECONDS * 1000)) : 0) : 0; g.points += g.gain;
  if (ok) g.right++; else g.missed.push(q);
  reveal(q); drawCard(); $('card').classList.remove('shake'); void $('card').offsetWidth; if (!ok) $('card').classList.add('shake'); else burst();
  $('cardActions').querySelector('.primary')?.focus({ preventScroll: true });
}
// Show the answer: its shape, its name and its own fibers growing out of it.
function reveal(q) {
  const { brain } = app; s.quiz = false; if (q.path) { applyScene(); return; }
  brain.selected.clear(); brain.subs.clear(); setSpin(false); uncut();
  if (q.ba) { for (const i of members(brain.meta.subs, q.ba)) brain.subs.add(i); aimArea(q.ba); uncut(); s.surface = 0.18; }
  else if (q.k >= 0) { brain.subs.add(q.k); s.surface = 0.15; s.deep = 0.4; lookFrom([brain.meta.subs[q.k].side === 'L' ? 0.8 : -0.8, 0.2, 0.55]); }
  else { const i = q.find && nameOf(g.clicked ?? q.i) === q.answer ? g.clicked ?? q.i : q.i; brain.selected.add(i); aim(i); if (i < brain.meta.nr) s.surface = 0.18; uncut(); }
  if (q.show) { const { surface } = s; showPath(q.show); s.surface = surface; lookFrom(q.show.view); }
  s.conn = !q.show && (!!q.ba || q.k >= 0 || q.i < brain.meta.nr); s.lesion = false; s.connColor = 'group'; s.topacity = 0.6; g.clicked = null; applyCuts(); sync(); refreshRegions(); grow(1.6); beat();
}

// ---- animation
let grown = 0, beating = 0;
const grow = (seconds) => { if (reducedMotion) return; grown = performance.now() + seconds * 1000; app.brain.shared.uGrow.value = 0; growFor = seconds * 1000; wake(5); };
let growFor = 1;
const beat = () => { if (!reducedMotion) { beating = performance.now() + 2400; wake(5); } };
hooks.before.push((now) => {
  if (!g) return; const u = app.brain.shared;
  if (grown) { const f = 1 - Math.max(0, grown - now) / growFor; u.uGrow.value = f >= 1 ? 1 : 1 - (1 - f) ** 2; if (f >= 1) grown = 0; wake(3); }
  if (beating) { const left = beating - now; u.uBeat.value = left > 0 ? 0.5 - 0.5 * Math.cos((2400 - left) / 1200 * 2 * Math.PI) : 0; if (left <= 0) beating = 0; wake(3); }
});
function burst() {
  if (reducedMotion) return; const card = $('card').getBoundingClientRect(), stage = $('stage').getBoundingClientRect();
  for (let k = 0; k < 26; k++) {
    const e = el('i', { className: 'spark' }), a = Math.random() * 2 * Math.PI, d = 60 + Math.random() * 130; e.style.background = pick(['#7fd8d0', '#8fb4dc', '#f2b84b', '#e9eef4']);
    e.style.left = `${card.right - stage.left - 40}px`; e.style.top = `${card.top - stage.top + 40}px`; $('stage').append(e);
    e.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d + 50}px) scale(.3)`, opacity: 0 }], { duration: 700 + Math.random() * 500, easing: 'cubic-bezier(.15,.7,.4,1)' }).onfinish = () => e.remove();
  }
}

// ---- the card
export const refList = (keys) => el('p', { className: 'refs' }, el('strong', { textContent: 'Read more ' }), ...keys.flatMap((k, i) => [...(i ? [' · '] : []), el('a', { href: REFS[k].url, target: '_blank', rel: 'noreferrer', textContent: REFS[k].text })]));
export function drawQuiz(fill, p) {
  const card = $('card'); card.classList.add('quiz'); const primary = (b) => Object.assign(b, { className: 'primary' }), stack = (on) => $('cardActions').classList.toggle('stack', on);
  if (g.stage === 'menu') {
    const clock = el('input', { type: 'checkbox', checked: timed }); clock.oninput = () => { timed = clock.checked; };
    fill('var(--accent)', 'Quiz', 'How well do you know the brain?', [p('Ten questions on the 3D brain. Pick a topic.'), el('label', { className: 'check' }, clock, `Race the clock (${SECONDS} seconds each)`)],
      TOPICS.map(([id, name]) => { const b = act(name, () => begin(id)); if (best(id)) b.append(el('span', { className: 'fine', textContent: ` Best ${best(id)}` })); return b; })); stack(true); return;
  }
  if (g.stage === 'end') {
    const top = g.points > g.was, word = g.right === ROUND ? 'Perfect round' : g.right >= 8 ? 'Excellent' : g.right >= 5 ? 'Good going' : 'A good start';
    fill('var(--accent)', TOPICS.find((t) => t[0] === g.topic)[1], `${word}: ${g.right} of ${ROUND}`, [dots(), p(`${g.points} points${top && g.was ? ', a new best' : g.was && !top ? `. Your best is ${g.was}` : ''}.`), g.missed.length > 0 && p('Look again at the ones you missed:')],
      [...g.missed.filter((q, k, a) => a.findIndex((x) => x.answer === q.answer) === k).map((q) => act(cap(q.answer), () => { q.path ? selectPath(q) : q.ba ? (selectView('Major bundles'), selectArea(q.ba)) : openRegion(q); })), primary(act('Play again', () => begin(g.topic))), act('Choose a topic', startQuiz)]); stack(true); return;
  }
  const q = g.q, done = g.stage === 'answer', ok = done && g.given === q.answer, kick = `Question ${Math.min(ROUND, g.marks.length + !done)} of ${ROUND} · ${g.points} points${g.streak >= 3 ? ` · ${g.streak} in a row` : ''}`;
  if (!done) {
    const clock = timed && el('div', { className: 'clock' }, el('i')), wait = !q.options && el('p', { className: 'fine', textContent: 'Waiting for your click on the brain…' });
    fill('var(--accent)', kick, q.text, [dots(), clock, q.note && p(q.note), g.hint?.text && p(g.hint.text, 'Hint:'), wait],
      [...(q.options ?? []).map((o, k) => { const b = Object.assign(act(cap(o), () => answer(o)), { className: 'choice', disabled: !!g.hint?.gone?.has(o) }); b.prepend(el('kbd', { textContent: k + 1 })); return b; }), Object.assign(act('Hint (half points)', hint), { className: 'plain', disabled: !!g.hint })]); stack(true);
    if (clock) clock.firstChild.animate([{ width: `${Math.max(0, g.due - performance.now()) / SECONDS / 10}%` }, { width: '0%' }], { duration: Math.max(1, g.due - performance.now()), fill: 'forwards' });
    return;
  }
  const name = q.ba ? `${q.answer}, ${AREAS[q.ba].name.replace(/^(?!Broca)./, (t) => t.toLowerCase())}` : q.path ? q.path.name : q.k >= 0 ? subTitle(app.brain.meta.subs[q.k]).replace(/ \([LR]\)$/, '') : cap(q.answer), info = q.ba ? AREAS[q.ba] : q.path ? null : q.k >= 0 ? SUBS[app.brain.meta.subs[q.k].short] : REGIONS[q.answer], learn = q.ba || q.path || q.k >= 0 ? null : LEARN[q.answer];
  const found = !q.path && s.conn ? app.brain.partners() : null;
  fill(ok ? 'var(--teal)' : '#e9a06b', kick, ok ? `Yes, ${name}` : g.given === null ? `Time’s up: ${name}` : `Not quite: ${name}`, [dots(), ok ? el('p', { className: 'gain', textContent: `+${g.gain} points` }) : g.given && p(`You chose ${g.given}.`),
    q.why && p(q.why), q.show && p(`The fibers shown are the ${q.show.name.toLowerCase()}.`),
    p(q.path ? q.path.text : info.does), learn && p(learn.wires, 'Connects with:'), found?.total > 0 && el('p', { className: 'fine', textContent: `Traced in this brain, mostly to: ${found.rows.slice(0, 3).map((r) => title(R(r.i))).join(', ')}. Tracing can miss links or invent them.${q.ba ? ' Brodmann borders here are approximate.' : ''}` }), refList(q.refs ?? learn.refs)],
    [primary(act(g.n >= ROUND ? 'See your score' : 'Next question', () => (g.n >= ROUND ? end() : next()))), act('Stop', () => selectView('Major bundles'))]); stack(false);
}
const dots = () => el('div', { className: 'pips', ariaLabel: `${g.right} right so far` }, ...Array.from({ length: ROUND }, (_, k) => el('i', { className: g.marks[k] === undefined ? (k === g.marks.length ? 'now' : '') : g.marks[k] ? 'yes' : 'no' })));
function end() { g.was = best(g.topic); if (g.points > g.was) remember(`quiz:${g.topic}`, g.points); g.stage = 'end'; s.conn = false; app.only = null; app.brain.selected.clear(); app.brain.subs.clear(); uncut(); s.surface = 0.25; s.set = 0; applyCuts(); sync(); refreshRegions(); setSpin(!reducedMotion); if (g.right >= 5) { burst(); setTimeout(burst, 350); } }
function selectPath(q) { showPath(q.path); lookFrom(q.path.view); applyScene(); grow(1.4); }
