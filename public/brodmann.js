// Approximate Brodmann areas, made by grouping the 180 Human Connectome Project (HCP) areas per side. No Brodmann atlas is used.
// Many HCP areas carry Brodmann's numbers in their names (4, 44, 9-46d). The others were matched for this project from their names and
// position by standard anatomy: Brodmann drew his borders under a microscope, so no MRI atlas can show them exactly.

// name: how the area is usually described.
export const AREAS = {
  1: { name: 'Primary touch cortex, crown of the gyrus', does: 'One of three strips (3, 1 and 2) that make up the primary somatosensory cortex. Processes texture and touch on the opposite side of the body.' },
  2: { name: 'Primary touch cortex, back strip', does: 'One of three strips (3, 1 and 2) that make up the primary somatosensory cortex. Combines touch with joint position to sense size and shape.' },
  3: { name: 'Primary touch cortex, front strip', does: 'One of three strips (3, 1 and 2) that make up the primary somatosensory cortex. The first cortical stop for touch and body position.' },
  4: { name: 'Primary motor cortex', does: 'Sends movement commands to the opposite side of the body.' },
  5: { name: 'Somatosensory association cortex', does: 'Combines touch and body position to guide movement, just behind the primary touch cortex.' },
  6: { name: 'Premotor and supplementary motor cortex', does: 'Plans and sequences movements before the primary motor cortex carries them out.' },
  7: { name: 'Superior parietal cortex and precuneus', does: 'Combines vision with body position, for reaching, attention and sense of space.' },
  8: { name: 'Prefrontal cortex near the frontal eye fields', does: 'Helps direct attention and voluntary eye movements. In imaging studies, the human frontal eye field usually falls near its border with area 6.' },
  9: { name: 'Upper prefrontal cortex', does: 'Supports planning and working memory. With area 46 it makes up much of the dorsolateral prefrontal cortex.' },
  10: { name: 'Frontal pole', does: 'The very front of the brain. Involved in keeping goals in mind while doing something else, and in thinking about one’s own thoughts.' },
  11: { name: 'Orbitofrontal cortex', does: 'Sits above the eyes. Weighs rewards and consequences when making choices.' },
  17: { name: 'Primary visual cortex', does: 'The first cortical stop for sight, also called V1 or striate cortex.' },
  18: { name: 'Second visual area', does: 'Surrounds area 17 and processes contours and patterns. Roughly V2.' },
  19: { name: 'Visual association cortex', does: 'Holds many higher visual areas that process form, color, motion and depth.' },
  20: { name: 'Inferior temporal cortex', does: 'A late stage of the visual pathway for recognizing objects.' },
  21: { name: 'Middle temporal gyrus', does: 'Involved in word meaning and in linking what is seen and heard.' },
  22: { name: 'Superior temporal cortex', does: 'Processes complex sound and speech. On the left, its back part is the classic core of Wernicke’s area.' },
  23: { name: 'Posterior cingulate, front part', does: 'Part of the default mode network, active in memory and inward thought.' },
  24: { name: 'Anterior cingulate, lower part', does: 'Involved in motivation, emotion, pain and choosing actions.' },
  25: { name: 'Subgenual cingulate', does: 'Lies below the front bend of the corpus callosum. Linked with mood and with control of the body’s internal state. Studied as a deep brain stimulation target in depression.' },
  27: { name: 'Presubiculum', does: 'Part of the hippocampal formation, involved in the sense of direction.' },
  28: { name: 'Entorhinal cortex', does: 'The main gateway between the cortex and the hippocampus. One of the first areas affected in Alzheimer’s disease.' },
  '29/30': { name: 'Retrosplenial cortex', does: 'Lies behind the corpus callosum. Helps with memory for places and finding the way.' },
  31: { name: 'Posterior cingulate, back part', does: 'Part of the default mode network, between the cingulate cortex and the precuneus.' },
  32: { name: 'Anterior cingulate, outer part', does: 'Involved in weighing conflict, emotion and decisions.' },
  33: { name: 'Anterior cingulate, inner strip', does: 'A thin strip against the corpus callosum. Its own role is not well known.' },
  '35/36': { name: 'Perirhinal and nearby parahippocampal cortex', does: 'Supports recognizing familiar things, and feeds the memory system.' },
  37: { name: 'Fusiform and nearby temporal cortex', does: 'Recognizes faces, objects and, on the left, written words.' },
  38: { name: 'Temporal pole', does: 'The front tip of the temporal lobe. Links knowledge about people and concepts with emotion.' },
  39: { name: 'Angular gyrus', does: 'Involved in reading, number, word meaning and memory. Damage on the left can disturb reading, writing and arithmetic.' },
  40: { name: 'Supramarginal gyrus', does: 'Involved in speech sounds, tool use and sense of the body.' },
  41: { name: 'Primary auditory cortex', does: 'The first cortical stop for sound, hidden in the lateral sulcus.' },
  42: { name: 'Auditory cortex around area 41', does: 'Surrounds the primary auditory cortex and processes sound further.' },
  43: { name: 'Cortex below the central sulcus', does: 'A small area at the foot of the motor and touch strips. Linked with taste and with feeling in the mouth.' },
  44: { name: 'Broca’s area, back part', does: 'On the left, essential for producing fluent speech.' },
  45: { name: 'Broca’s area, front part', does: 'On the left, helps choose words and work out meaning.' },
  46: { name: 'Middle dorsolateral prefrontal cortex', does: 'Holds and manipulates information in working memory.' },
  47: { name: 'Lower inferior frontal cortex', does: 'Involved in word meaning on the left, and in emotion and self-control.' },
  52: { name: 'Parainsular area', does: 'A small strip between the auditory cortex and the insula. Little is known about it in people.' },
};

// Brodmann area: HCP areas whose best match it is. An area listed under `also` lies partly in a second one.
const MAIN = {
  1: '1', 2: '2', 3: '3a 3b', 4: '4', 5: '5m 5mv 5L', 6: '6d 6mp 6ma 6v 6r 6a 55b PEF FEF SCEF SFL IFJp i6-8', 7: '7Pm 7m 7AL 7Am 7PL 7PC LIPv LIPd VIP MIP AIP PCV POS2',
  8: '8BM 8Av 8Ad 8BL 8C s6-8', 9: '9m 9p 9a 9-46d', 10: '10r 10d 10v a10p 10pp p10p', 11: '11l 13l OFC pOFC', 17: 'V1', 18: 'V2',
  19: 'V3 V4 V6 V6A V7 V8 V3A V3B V3CD V4t LO1 LO2 LO3 PIT MT MST IPS1 VMV1 VMV2 VMV3 DVT', 20: 'TE2a TE2p TF', 21: 'TE1a TE1m TE1p STSva STSvp', 22: 'STGa STSda STSdp A4 A5 TA2 STV TPOJ1',
  23: '23d v23ab d23ab 23c', 24: '24dd 24dv p24pr a24pr a24 p24', 25: '25', 27: 'PreS', 28: 'EC', '29/30': 'RSC POS1 ProS', 31: '31pv 31pd 31a', 32: 'p32pr a32pr d32 p32 s32', 33: '33pr',
  '35/36': 'PeEc PHA1 PHA2 PHA3', 37: 'FFC VVC PH PHT FST TPOJ2', 38: 'TGd TGv', 39: 'PGp PGi PGs IP0 IP1 TPOJ3', 40: 'PF PFm PFt PFop PFcm PSL RI IP2 OP1', 41: 'A1', 42: 'MBelt LBelt PBelt',
  43: '43 OP4 OP2-3 FOP1 FOP2', 44: '44 IFJa FOP4', 45: '45 IFSp IFSa FOP5', 46: '46 p9-46v a9-46v', 47: '47m 47l 47s a47r p47r', 52: '52 PI',
};
const ALSO = { '9-46d': 46, 'p9-46v': 9, 'a9-46v': 9, 'i6-8': 8, 's6-8': 6, FEF: 8, SFL: 8, IFJp: 44, IFJa: 6, IFSp: 44, IFSa: 46, '8C': 9, AIP: 40, OP1: 43, OP4: 40, IPS1: 7, V7: 7, V6A: 7, DVT: 7, IP0: 19, IP2: 39, MT: 37, MST: 37, FST: 19, PIT: 37,
  VVC: 19, PHT: 21, PSL: 22, STV: 39, TPOJ1: 39, TPOJ2: 39, TPOJ3: 19, PBelt: 22, TF: '35/36', PHA3: 37, s32: 25, '13l': 47, pOFC: 47, a47r: 10 };
// Brodmann gave the human insula no number of its own; numbers 13 to 16 come from his work on monkeys. The piriform cortex has no safe match either.
export const UNNUMBERED = new Set(['PoI1', 'PoI2', 'MI', 'AVI', 'AAIC', 'Ig', 'FOP3', 'Pir']);
export const KEYS = Object.keys(AREAS).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
const byArea = new Map(); for (const [k, list] of Object.entries(MAIN)) for (const a of list.split(' ')) { if (byArea.has(a)) throw new Error(`${a} is matched twice`); byArea.set(a, [k, ...(a in ALSO ? [String(ALSO[a])] : [])]); }
export const matched = [...byArea.keys(), ...UNNUMBERED], areasOf = (short) => byArea.get(short) ?? []; // best match first

// An HCP area's own number, or null: { text: '9/46', exact: whether the HCP name itself carries the number }.
export function numberOf(r) {
  if (r.atlas !== 'HCP') return null; const k = areasOf(r.short); if (!k.length) return null; const nums = (r.short.match(/\d+/g) ?? []), exact = /^[apdvsi]?\d/.test(r.short) && !/^(55|13)/.test(r.short) && nums.length > 0;
  return { text: k.length > 1 && !k.join('').includes('/') ? [...k].sort((a, b) => a - b).join('/') : k.join(', '), exact };
}
// The finer parts that make up one Brodmann area, on both sides.
export const members = (subs, key) => pieces(subs, { key });
// Larger structures, named as clinicians and papers name them. parts: the HCP areas in them, or Brodmann areas taken whole (ba).
// Definitions differ between authors; these follow common use. Some overlap, as Broca’s area does with the ventrolateral prefrontal cortex.
export const STRUCTURES = [
  { id: 'dlpfc', name: 'Dorsolateral prefrontal cortex', short: 'dlPFC', parts: '8Av 8Ad 8C 8BL s6-8 9p 9a 9-46d 46 p9-46v a9-46v', does: 'Supports working memory, planning and flexible thinking. Here it is the outer side of areas 8 and 9, plus area 46; some authors leave out area 8.' },
  { id: 'vlpfc', name: 'Ventrolateral prefrontal cortex', short: 'vlPFC', parts: '44 IFJa FOP4 45 IFSp IFSa FOP5 47l a47r p47r', does: 'Helps with stopping an action, choosing between memories or words, and, on the left, language.' },
  { id: 'mpfc', name: 'Medial prefrontal cortex', short: 'mPFC', parts: '8BM 9m 10r 10v 10d a24 25 d32 p32 s32', does: 'The inner side of the front of the brain. Involved in thinking about oneself and others, emotion and decisions.' },
  { id: 'ofc', name: 'Orbitofrontal cortex', short: 'OFC', parts: '11l 13l OFC pOFC 47m 47s', does: 'Sits above the eyes. Weighs rewards and consequences when making choices.' },
  { id: 'pole', name: 'Frontal pole', short: '', ba: '10', does: 'The very front of the brain. Involved in keeping goals in mind while doing something else.' },
  { id: 'broca', name: 'Broca’s area', short: '', ba: '44 45', does: 'On the left, essential for producing speech and helpful for grammar and word choice. The same place on the right is not usually called Broca’s area.' },
  { id: 'motor', name: 'Motor and premotor cortex', short: '', ba: '4 6', does: 'Area 6 plans and sequences movements; area 4 sends the commands.' },
  { id: 'touch', name: 'Somatosensory cortex', short: '', ba: '1 2 3 5 43', does: 'Handles touch and body position. Areas 3, 1 and 2 are the primary somatosensory cortex (S1); 5 and 43 process it further.' },
  { id: 'spl', name: 'Superior parietal cortex and precuneus', short: '', ba: '7', does: 'Combines vision with body position, for reaching, attention and sense of space.' },
  { id: 'ipl', name: 'Inferior parietal lobule', short: 'IPL', ba: '39 40', does: 'Where touch, sound and vision meet. Involved in language, number, tool use and attention.' },
  { id: 'auditory', name: 'Auditory cortex', short: '', ba: '41 42 52', does: 'Processes sound. Hidden mostly inside the lateral sulcus.' },
  { id: 'lateral', name: 'Lateral temporal cortex', short: '', ba: '20 21 22', does: 'Involved in speech, word meaning and recognizing objects.' },
  { id: 'ventral', name: 'Ventral temporal cortex', short: '', ba: '20 37', does: 'The underside of the temporal lobe. Recognizes faces, objects, places and written words.' },
  { id: 'temporal', name: 'Temporal pole', short: '', ba: '38', does: 'The front tip of the temporal lobe. Links knowledge about people and concepts with emotion.' },
  { id: 'mtl', name: 'Medial temporal cortex', short: 'MTL', ba: '27 28 35/36', does: 'Surrounds the hippocampus and carries signals in and out of it. Central to forming memories. The hippocampus itself is listed under Subcortical.' },
  { id: 'visual', name: 'Visual cortex', short: '', ba: '17 18 19', does: 'Area 17 receives sight first; 18 and 19 pick out form, color, motion and depth.' },
  { id: 'acc', name: 'Anterior cingulate cortex', short: 'ACC', ba: '24 25 32 33', does: 'Involved in motivation, emotion, pain, and noticing conflict or mistakes. Its back part is often called the midcingulate cortex.' },
  { id: 'pcc', name: 'Posterior cingulate and retrosplenial cortex', short: 'PCC', ba: '23 29/30 31', does: 'A hub of the default mode network. Involved in memory, inward thought and finding the way.' },
].map((t) => { const has = new Set(t.ba ? t.ba.split(' ').flatMap((k) => MAIN[k].split(' ')) : t.parts.split(' ')); return { ...t, has, keys: KEYS.filter((k) => MAIN[k].split(' ').some((a) => has.has(a))) }; });
export const structure = (id) => STRUCTURES.find((t) => t.id === id);
// The finer parts, on both sides, of a Brodmann area (key), a structure (id), or the piece of the one inside the other.
export const pieces = (subs, { key, id }) => { const t = id && structure(id); return subs.flatMap((r, i) => (r.atlas === 'HCP' && (!key || areasOf(r.short)[0] === key) && (!t || t.has.has(r.short)) ? [i] : [])); };
const CHOICES = [...KEYS.map((key) => ({ key })), ...STRUCTURES.flatMap((t) => [{ id: t.id }, ...t.keys.map((key) => ({ key, id: t.id }))])];
// What a set of highlighted parts is, or null: { key?, id?, sides }. It must be complete on both sides, or on one. A whole Brodmann area comes first.
export function groupOf(subs, on) {
  if (!on.size || [...on].some((i) => subs[i].atlas !== 'HCP')) return null; const sides = [...new Set([...on].map((i) => subs[i].side))];
  for (const c of CHOICES) { const want = pieces(subs, c).filter((i) => sides.includes(subs[i].side)); if (want.length === on.size && want.every((i) => on.has(i))) return { ...c, sides }; }
  return null;
}
// 'BA 44', 'brodmann area 44' or 'ba 9/46' -> ['44'] or ['9', '46']; anything else -> null.
export function asked(q) { const m = q.trim().toLowerCase().match(/^(?:ba|brodmann(?:['’]?s)?(?: areas?)?)\s*(\d+)(?:\s*[/, -]\s*(\d+))?$/); return m ? KEYS.filter((k) => k.split('/').some((n) => n === m[1] || n === m[2])) : null; }

// For the quiz: well-known areas, asked by what they are. [question ending, key]
export const KNOWN = [['the primary motor cortex', '4'], ['the primary visual cortex', '17'], ['the primary auditory cortex', '41'], ['the back part of Broca’s area', '44'], ['the front part of Broca’s area', '45'], ['the premotor and supplementary motor cortex', '6'],
  ['the angular gyrus', '39'], ['the supramarginal gyrus', '40'], ['the temporal pole', '38'], ['the frontal pole', '10'], ['the subgenual cingulate, studied in depression', '25'], ['the entorhinal cortex, the gateway to the hippocampus', '28'], ['the superior parietal cortex', '7'], ['the back of the superior temporal gyrus, the classic core of Wernicke’s area', '22']];
export const SHOWN = ['4', '6', '7', '8', '9', '10', '11', '17', '18', '19', '20', '21', '22', '24', '37', '38', '39', '40', '44', '45', '46', '47']; // big or famous enough to name on sight
