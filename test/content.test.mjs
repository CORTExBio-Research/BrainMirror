// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CIRCUITS, DAMAGE, PATHWAYS, REEL, REGIONS, SUBS, TOUR, VIEWS } from '../public/content.js';
import { amount, tractKey } from '../public/brain.js';
import { ALIKE, CASES, CONDITIONS, LEARN, LINKS, PART_REFS, PATHS, REFS } from '../public/learn.js';

import { AREAS, areasOf, asked, groupOf, KEYS, KNOWN, matched, members, numberOf, pieces, SHOWN, STRUCTURES, UNNUMBERED } from '../public/brodmann.js';

const file = (n) => readFileSync(new URL(`../public/data/${n}`, import.meta.url));
const meta = JSON.parse(file('meta.json'));
const names = new Set(meta.regions.map((r) => r.name));

test('every region has a note, and every note a region', () => {
  assert.deepEqual([...names].sort(), Object.keys(REGIONS).sort());
  for (const [n, r] of Object.entries(REGIONS)) assert.ok(r.does && r.clinic, n);
});
test('circuits and tour steps point at things that exist', () => {
  for (const c of CIRCUITS) for (const n of c.regions) for (const side of c.sides) assert.ok(meta.regions.some((r) => r.name === n && r.side === side), `${c.id}: ${n} ${side}`);
  for (const t of TOUR) assert.ok(t.view ? VIEWS.some((v) => v.name === t.view) : CIRCUITS.some((c) => c.id === t.circuit), t.title);
});
test('data files have matching sizes', () => {
  const v = file('mesh_pos.bin').length / 12, n = meta.nr;
  assert.equal(file('mesh_nrm.bin').length / 12, v); assert.equal(file('mesh_region.bin').length, v); assert.equal(file('mesh_fold.bin').length, v);
  const pool = meta.ntracts - meta.natlas; assert.equal(meta.format, 2); assert.equal(meta.nsets.reduce((a, b) => a + b), meta.ntracts);
  assert.equal(file('tract_pos.bin').length, meta.natlas * meta.npts * 6); assert.equal(file('pool_start.bin').length, pool * 6); assert.equal(file('pool_step.bin').length, pool * (meta.npts - 1) * 3); assert.equal(file('tract_len.bin').length, meta.ntracts * 4); assert.equal(file('tract_meta.bin').length, meta.ntracts * 4);
  for (const f of ['counts.bin', 'sc.bin', 'fc.bin']) assert.equal(file(f).length, n * n * 4, f);
});
test('connection counts are symmetric', () => {
  const b = file('counts.bin'), C = new Uint32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), n = meta.nr;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) assert.equal(C[i * n + j], C[j * n + i]);
});
test('subdivisions are complete and belong to real regions', () => {
  const S = meta.subs, shorts = new Set(S.map((r) => r.short));
  for (const n of Object.keys(SUBS)) assert.ok(shorts.has(n), n);
  for (const r of S) { assert.ok(r.kind === 'cortex' || SUBS[r.short], r.name); for (const p of r.parents) assert.ok(['', r.side].includes(meta.regions[p].side), r.name); }
  for (const side of ['L', 'R']) assert.ok(S.some((r) => r.short === 'MD' && r.side === side && meta.regions[r.parents[0]].name === 'thalamus'));
  assert.equal(file('mesh_sub.bin').length, file('mesh_region.bin').length * 2); assert.equal(file('tract_sub.bin').length, meta.ntracts * 4);
  assert.equal(file('sub_counts.bin').length, S.length * meta.nr * 4); assert.equal(file('sub_id.bin').length / 2, file('sub_pos.bin').length / 12);
});
test('teaching material points at things that exist', () => {
  const shorts = new Set(meta.subs.map((r) => r.short)), refs = (o, l) => { assert.ok(o.refs.length, l); for (const k of o.refs) assert.ok(REFS[k], `${l}: ${k}`); }, used = new Set();
  assert.deepEqual(Object.keys(LEARN).sort(), Object.keys(REGIONS).filter((n) => n !== 'unlabelled').sort());
  for (const [n, o] of Object.entries(LEARN)) { refs(o, n); assert.ok(o.role && o.wires, n); }
  for (const n of ALIKE.flat()) assert.ok(names.has(n), n);
  for (const p of PATHS) { refs(p, p.name); assert.ok(meta.bundles.some((b) => b.startsWith(p.key)), p.key); }
  for (const l of [...LINKS, ...CASES]) { refs(l, l.q); if (l.answer) for (const n of [l.answer, ...l.others]) assert.ok(names.has(n), n); else assert.ok(shorts.has(l.sub), l.sub); assert.equal(new Set(l.others).size, 3); assert.ok(!l.others.includes(l.answer)); if (l.path) assert.ok(PATHS.some((p) => p.name === l.path), l.path); }
  for (const c of CONDITIONS) { refs(c, c.id); for (const n of c.regions ?? []) assert.ok(names.has(n), n); for (const n of c.parts ?? []) assert.ok(shorts.has(n), n); if (c.target) assert.ok(c.target.region ? names.has(c.target.region) : shorts.has(c.target.part), c.id); }
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8'), has = { view: (v) => VIEWS.some((x) => x.name === v), circuit: (v) => CIRCUITS.some((x) => x.id === v), pathway: (v) => PATHWAYS.some((x) => x.id === v), condition: (v) => CONDITIONS.some((x) => x.id === v), damage: (v) => DAMAGE.some((x) => x.id === v), region: (v) => names.has(v), part: (v) => shorts.has(v), stimulate: (v) => names.has(v) };
  assert.ok(REEL.length >= 15); assert.equal(new Set(REEL.map((t) => t.title)).size, REEL.length);
  for (const t of REEL) {
    assert.ok(t.mark || Object.keys(has).some((k) => k in t), t.title); assert.ok(t.where && t.text && t.seconds >= 5 && t.seconds <= 9, t.title); assert.ok(t.tab === 'quiz' || html.includes(`data-tab="${t.tab}"`), `${t.title}: ${t.tab}`);
    for (const x of [t, ...(t.steps ?? [])]) { for (const k of Object.keys(has)) if (k in x) assert.ok(has[k](x[k]), `${t.title}: ${x[k]}`); assert.ok(x === t || x.at < t.seconds - 1, t.title); }
  }
  for (const d of DAMAGE) assert.ok(d.text && meta.regions.some((r) => r.name === d.region && r.side === d.side), d.id);
  for (const o of [...Object.values(LEARN), ...PATHS, ...LINKS, ...CASES, ...CONDITIONS]) for (const k of o.refs) used.add(k);
  for (const [n, l] of Object.entries(PART_REFS)) { assert.ok(shorts.has(n), n); refs({ refs: l }, n); for (const k of l) used.add(k); }
  for (const p of PATHWAYS) for (const k of p.refs ?? []) { assert.ok(REFS[k], k); used.add(k); }
  used.add('maier'); used.add('zilles'); used.add('strotzer'); // the help box, and the Brodmann cards
  for (const [k, r] of Object.entries(REFS)) { assert.ok(used.has(k), `unused reference ${k}`); assert.match(r.url, /^https:\/\/(doi\.org|www\.ncbi\.nlm\.nih\.gov)\//); }
});
test('quiz clues do not give the answer away', () => {
  for (const [n, o] of Object.entries(LEARN)) if (n !== 'unlabelled') assert.ok(!o.role.toLowerCase().includes(n), n);
});
test('nerves and pathways point at things that exist', () => {
  for (const p of PATHWAYS) { assert.ok(p.tract ? p.refs.length && meta.bundles.some((b) => tractKey(b) === p.tract) : SUBS[p.part]?.does && meta.subs.some((r) => r.short === p.part), p.id); }
  assert.equal(new Set(PATHWAYS.map((p) => p.id)).size, PATHWAYS.length);
});
test('density runs from thin, through the usual look, to every fiber', () => {
  assert.equal(amount(0.5, 14000, 254459), 14000); assert.equal(amount(1, 14000, 254459), 254459); assert.equal(amount(0.25, 14000, 254459), 7000); assert.equal(amount(1, 500, 30), 30); assert.equal(amount(0.5, 500, 0), 0);
  let last = 0; for (let x = 0.02; x <= 1; x += 0.02) { const n = amount(x, 14000, 254459); assert.ok(n >= last); last = n; }
});
test('every cortical area has a Brodmann number or is known to have none', () => {
  const S = meta.subs, H = S.filter((r) => r.atlas === 'HCP'), shorts = new Set(H.map((r) => r.short)), hidden = new Set(['H']); // H, the hippocampus, is shown as a deep structure
  for (const n of shorts) assert.ok(matched.includes(n), n); for (const n of matched) assert.ok(shorts.has(n) || hidden.has(n), n); assert.equal(new Set(matched).size, matched.length);
  for (const n of matched) { const a = areasOf(n); assert.equal(a.length > 0, !UNNUMBERED.has(n), n); for (const k of a) assert.ok(AREAS[k], `${n}: ${k}`); assert.equal(new Set(a).size, a.length, n); }
  for (const r of H) { const own = r.short.match(/^[apdvsi]?(\d+)/), x = numberOf(r); if (x?.exact) assert.ok(x.text.split(/[/, ]+/).includes(own[1]), `${r.short}: ${x.text}`); } // a name such as 46 or 9-46d must agree with its number
  for (const k of KEYS) { const ids = members(S, k); assert.ok(ids.length >= 2, k); for (const side of ['L', 'R']) assert.ok(ids.some((i) => S[i].side === side), k + side); assert.equal(groupOf(S, new Set(ids)).key, k); assert.ok(AREAS[k].name && AREAS[k].does); }
  for (const k of [...SHOWN, ...KNOWN.map((x) => x[1])]) assert.ok(AREAS[k], k);
  assert.deepEqual(asked('BA 44'), ['44']); assert.deepEqual(asked('brodmann area 4'), ['4']); assert.deepEqual(asked('ba 9/46'), ['9', '46']); assert.deepEqual(asked('ba 30'), ['29/30']); assert.equal(asked('basal'), null);
});
test('larger structures open into Brodmann areas and finer areas that exist', () => {
  const S = meta.subs, shorts = new Set(S.filter((r) => r.atlas === 'HCP').map((r) => r.short)); assert.equal(new Set(STRUCTURES.map((t) => t.id)).size, STRUCTURES.length);
  for (const t of STRUCTURES) {
    for (const a of t.has) assert.ok(shorts.has(a) && areasOf(a).length, `${t.id}: ${a}`); assert.ok(t.name && t.does && t.keys.length, t.id);
    const all = pieces(S, { id: t.id }); assert.equal(t.keys.reduce((n, key) => n + pieces(S, { key, id: t.id }).length, 0), all.length, t.id);
    const got = groupOf(S, new Set(all)); assert.deepEqual(new Set(pieces(S, got)), new Set(all), t.id);
  }
  for (const k of KEYS) assert.ok(STRUCTURES.some((t) => t.keys.includes(k)), `BA ${k} is in no structure`);
});
