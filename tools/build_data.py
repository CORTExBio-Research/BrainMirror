"""Converts openly licensed brain data into compact files for the browser.

Writes to public/data. Needs sources/ (see README) and the fibers traced by trace.py in tracts/. All coordinates are MNI mm (x right, y front, z up).
"""
import json, os, re
from pathlib import Path
import nibabel as nib
import numpy as np
from scipy import ndimage as ndi
from skimage.measure import marching_cubes
import hindbrain
from template import tracts
from brainlib import ATLAS, cerebra, contour, fold_depth, largest, load, names, nearest, normals, outward, pack_fibers, place_regions, smooth, tissue, unpack_fibers, vox, write_mesh

TRACTS = Path(os.environ.get("TRACTS", Path(__file__).resolve().parent.parent / "tracts"))
OUT = Path(os.environ.get("OUT", Path(__file__).resolve().parent.parent / "public/data"))
OUT.mkdir(parents=True, exist_ok=True)
NPTS, MATCH = 32, 5.0  # points per fiber; how close (mm) a traced fiber must follow an atlas fiber to count as part of its bundle
rng = np.random.default_rng(1)


# ---- regions: 62 cortical + 14 subcortical + cerebellum left and right + brainstem, then the unnamed surface
PARIETAL = {"inferior parietal", "superior parietal", "supramarginal", "postcentral", "precuneus"}
OCCIPITAL = {"cuneus", "lateral occipital", "lingual", "pericalcarine"}
TEMPORAL = {"entorhinal", "fusiform", "inferior temporal", "middle temporal", "superior temporal",
            "parahippocampal", "transverse temporal"}
CINGULATE = {"caudal anterior cingulate", "rostral anterior cingulate", "posterior cingulate", "isthmus cingulate"}


def lobe(n):
    for k, s in (("Parietal", PARIETAL), ("Occipital", OCCIPITAL), ("Temporal", TEMPORAL), ("Cingulate", CINGULATE)):
        if n in s:
            return k
    return "Insula" if n == "insula" else "Frontal"


regions = []
atl, ctx_aff = load("CerebrA"); atl = atl.astype(int); sub_aff = ctx_aff
label = np.zeros(atl.shape, np.int32)  # region index + 1
for kind in ("cortex", "deep"):
    for k, (n, side) in cerebra(kind).items():
        regions.append(dict(name=n, side=side, lobe=lobe(n) if kind == "cortex" else "Subcortical", kind="cortex" if kind == "cortex" else "subcortical"))
        label[atl == k] = len(regions)
assert len(regions) == 76
DEEP_END = len(regions)  # 62..DEEP_END are the deep structures
CER, STEM, NR = DEEP_END, DEEP_END + 2, DEEP_END + 3  # cerebellum: CER left, CER + 1 right
BARE = NR  # surface without a name; not a real region, so it has no connections
regions += [dict(name="cerebellum", side="L", lobe="Hindbrain", kind="cerebellum"), dict(name="cerebellum", side="R", lobe="Hindbrain", kind="cerebellum"),
            dict(name="brainstem", side="", lobe="Hindbrain", kind="subcortical"), dict(name="unlabelled", side="", lobe="Hindbrain", kind="other")]
is_ctx = np.array([r["kind"] == "cortex" for r in regions[:NR]])
hind_stem, hind_cer, hind_aff = hindbrain.masks()
print("regions", NR)


ctx_near = nearest(label, ctx_aff, 9, lambda v: (v > 0) & (v <= 62))
cerebrum_near = nearest(label, ctx_aff, 4)
hind = np.where(hind_stem, 2, hind_cer.astype(int)); hind_in, hind_near = nearest(hind, hind_aff, 0.9), nearest(hind, hind_aff, 4)


def end_near(p):
    """Region a fiber end belongs to, or -1. Ends inside the hindbrain belong to it even if a cortical label is close by."""
    a, inside, near = cerebrum_near(p), hind_in(p), hind_near(p)
    h = np.where(inside >= 0, inside, np.where(a < 0, near, -1))
    return np.where(h == 1, STEM, np.where(h == 0, CER + (p[:, 0] > 0), a))


# ---- surfaces
seg, seg_aff = tissue()


def surface(mask, sigma, step):
    return contour(largest(mask, 0.02), seg_aff, sigma, step)


cereb = ndi.binary_fill_holes((seg > 0) & (seg != 3))
parts = {"cortex": surface(cereb, 1.1, 2)}
parts["cerebellum"] = surface(ndi.binary_closing(seg == 3, iterations=2), 1.4, 2)
V, T, R = [], [], []
sections, offset, toff = {}, 0, 0
for name, (v, t) in parts.items():
    if name == "cortex":
        r = ctx_near(v)
        r = np.where(r < 0, BARE, r)
        # pons/medulla sit far below the cortex even where a label is nearby
        r[(np.abs(v[:, 0]) < 22) & (v[:, 2] < -12) & (v[:, 1] < -8) & (v[:, 1] > -48)] = STEM
    else:
        r = CER + (v[:, 0] > 0)
    V.append(v); T.append(t + offset); R.append(r)
    sections[name] = [toff, len(t) * 3]
    offset += len(v); toff += len(t) * 3
s0 = toff
order = range(62, DEEP_END)
lab_mm = np.abs(np.diag(sub_aff)[:3])
for i in order:
    m = label == i + 1
    f = ndi.gaussian_filter(np.pad(m, 4).astype(np.float32), 0.8)
    v, t, _, _ = marching_cubes(f, 0.45)
    v = nib.affines.apply_affine(sub_aff, v - 4)
    if np.linalg.det(sub_aff[:3, :3]) > 0:
        t = t[:, ::-1]
    V.append(v); T.append(t + offset); R.append(np.full(len(v), i))
    offset += len(v); toff += len(t) * 3
v, t = contour(hind_stem.astype(np.float32), hind_aff, 1.0, 1); V.append(v); T.append(t + offset); R.append(np.full(len(v), STEM)); offset += len(v); toff += len(t) * 3
sections["subcortical"] = [s0, toff - s0]
V, T, R = np.vstack(V), np.vstack(T), np.concatenate(R)
N = normals(V, T)
outward(V, T, N, sections)
F = np.zeros(len(V))
for name, mask in (("cortex", cereb), ("cerebellum", seg == 3)):
    ids = np.unique(T[sections[name][0] // 3:sum(sections[name]) // 3])
    F[ids] = fold_depth(mask, seg_aff, V[ids])
write_mesh(OUT, V, N, R, T, F)
print("fold depth percentiles", np.percentile(F[:len(parts["cortex"][0])], [5, 25, 50, 75, 95]).round())
print("mesh", len(V), "vertices", len(T), "triangles", sections)
print("unlabelled cortex-surface vertices: %.1f%%" % (100 * np.mean(R[:len(parts['cortex'][0])] == BARE)))
place_regions(regions, V, N, R)

# ---- streamlines
def resample(s):
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(s, axis=0), axis=1))]
    u = np.linspace(0, d[-1], NPTS)
    return np.stack([np.interp(u, d, s[:, k]) for k in range(3)], 1), d[-1]


def read(name, most=None):
    """Fibers traced by trace.py, as a list of point arrays in mm; at most `most` of them, picked at random."""
    z = np.load(TRACTS / f"{name}.npz"); p, off = z["p"], z["off"]; n = len(off) - 1; q = np.arange(n) if not most or n <= most else np.sort(rng.choice(n, most, replace=False))
    return [p[off[i]:off[i + 1]].astype("f4") / 100 for i in q]


def ends(sl):
    a = np.array([s[0] for s in sl]); b = np.array([s[-1] for s in sl])
    return end_near(a), end_near(b), a, b


ASSOCIATION = dict(AF="ArcuateFasciculus{}", C_FPH="Cingulum{}_FrontalParahippocampal", C_FP="Cingulum{}_FrontalParietal", C_PHP="Cingulum{}_ParahippocampalParietal", C_PH="Cingulum{}_Parahippocampal",
                   C_PO="Cingulum{}_Parolfactory", EMC="ExtremeCapsule{}", FAT="FrontalAslantTract{}", IFOF="InferiorFrontoOccipitalFasciculus{}", ILF="InferiorLongitudinalFasciculus{}",
                   MdLF="MiddleLongitudinalFasciculus{}", PAT="ParietalAslantTract{}", SLF1="SuperiorLongitudinalFasciculus{}_1", SLF2="SuperiorLongitudinalFasciculus{}_2",
                   SLF3="SuperiorLongitudinalFasciculus{}_3", UF="UncinateFasciculus{}", VOF="VerticalOccipitalFasciculus{}")
DEEP = dict(AR="AcousticRadiation{}", CS_A="CorticostriatalTract{}_Anterior", CS_P="CorticostriatalTract{}_Posterior", CS_S="CorticostriatalTract{}_Superior", TR_A="ThalamicRadiation{}_Anterior",
            TR_P="ThalamicRadiation{}_Posterior", TR_S="ThalamicRadiation{}_Superior", OR="OpticRadiation{}", F="Fornix{}")
DOWN = dict(CST="CorticospinalTract{}", CBT="CorticobulbarTract{}", CPT_F="CorticopontineTract{}_Frontal", CPT_P="CorticopontineTract{}_Parietal", CPT_O="CorticopontineTract{}_Occipital",
            ML="MedialLemniscus{}", DRTT="DentatorubrothalamicTract{}", RST="ReticularTract{}")
HIND = dict(CB="Cerebellum{}", ICP="InferiorCerebellarPeduncle{}", MCP="MiddleCerebellarPeduncle", SCP="SuperiorCerebellarPeduncle", V="Vermis")
SHORT = {k: f + v for f, t in (("Association_", ASSOCIATION), ("ProjectionBasalGanglia_", DEEP), ("ProjectionBrainstem_", DOWN), ("Cerebellum_", HIND)) for k, v in t.items()}


def bundle_name(f):
    group, n = f.split("/"); side = n[-1] if n[-2:] in ("_L", "_R") else ""; n = n[:-2] if side else n
    return f"CranialNerve_{n}{side}" if group.startswith("cranial") else {"CC": "Commissure_CorpusCallosum", "AC": "Commissure_AnteriorCommissure"}.get(n) or SHORT[n].format(side)


def callosum_part(s):
    """The atlas has the corpus callosum in one piece. Split here by where a fiber crosses the midline and whether it ends in the temporal lobe."""
    y = s[np.abs(s[:, 0]).argmin(), 1]
    return "ForcepsMinor" if y > 12 else "Body" if y > -28 else "Tapetum" if min(s[0, 2], s[-1, 2]) < 0 and max(s[0, 1], s[-1, 1]) > -70 else "ForcepsMajor"


atlas, cluster, bundles = [], [], []
for f, pt, off in tracts():
    n = len(off) - 1; pick = rng.choice(n, min(n, int(round(26 * n ** 0.21))), replace=False); b = bundle_name(f)
    for i in pick:
        s = pt[off[i]:off[i + 1]]; k = f"{b}_{callosum_part(s)}" if b.endswith("Callosum") else b
        if k not in bundles:
            bundles.append(k)
        atlas.append(s); cluster.append(bundles.index(k))
cluster = np.array(cluster); print("atlas fibers", len(atlas), "bundles", len(bundles), {bundles[k]: int(c) for k, c in enumerate(np.bincount(cluster)) if "Callosum" in bundles[k]})


def points(sl):
    q = [resample(np.asarray(x, float)) for x in sl]
    return np.array([x[0] for x in q]), np.array([x[1] for x in q])


NONE = 255
# Set 0: a sample of the published tract atlas (Yeh 2022, CC BY-SA 4.0), with its bundles.
atlas_p, atlas_l = points(atlas); ea, eb, _, _ = ends(atlas)
sets = [dict(p=atlas_p, l=atlas_l, g=cluster, a=ea, b=eb, sub=np.zeros((len(atlas), 2), int))]

# Set 1: the whole-brain trace. Kept: every fiber that joins two different regions, and every fiber that follows an atlas bundle.
wb = read("whole"); wa, we, E0, E1 = ends(wb); wb_p, wb_l = points(wb); wb_n = len(wb); del wb
joins = (wa >= 0) & (we >= 0) & (wa != we); ok = np.flatnonzero(joins)
SC = np.zeros((NR, NR)); np.add.at(SC, (wa[ok], we[ok]), 1); SC += SC.T
print("whole brain: %d of %d streamlines join two different regions" % (len(ok), wb_n))


def match_bundles(p):
    """Atlas bundle of each fiber: that of the closest atlas fiber (root mean square distance over 12 points, either direction), or NONE beyond MATCH mm."""
    import torch
    f = lambda q: torch.tensor(q[:, np.linspace(0, NPTS - 1, 12).round().astype(int)].reshape(len(q), -1), dtype=torch.float32)
    ref = torch.cat([f(atlas_p), f(atlas_p[:, ::-1])]); out = np.full(len(p), NONE)
    for i in range(0, len(p), 4000):
        d, k = torch.cdist(f(p[i:i + 4000]), ref).min(1); hit = (d.numpy() / np.sqrt(12)) <= MATCH
        out[i:i + 4000][hit] = cluster[k.numpy()[hit] % len(cluster)]
    return out


wb_g = match_bundles(wb_p)
print("follow an atlas bundle: %d; of these %d do not join two regions" % ((wb_g != NONE).sum(), ((wb_g != NONE) & ~joins).sum()))

thal = [i for i, r in enumerate(regions[:NR]) if r["name"] == "thalamus"]
tho, tho_aff = load("THOMAS")
tho_names = names("THOMAS")
tho = np.where(np.isin(tho, [k for k, n in tho_names.items() if n.startswith("MTT")]), 0, tho).astype(int)
nuclei = sorted({n.rsplit("_", 1)[0] for n in tho_names.values()} - {"MTT"})
REACH = 4.0  # mm


def at_nucleus(pts):
    """THOMAS label at each point (0 = none)."""
    ijk = np.round(vox(tho_aff, pts)).astype(int)
    ok = np.all((ijk >= 0) & (ijk < tho.shape), axis=1)
    out = np.zeros(len(pts), int)
    out[ok] = tho[tuple(ijk[ok].T)]
    return out


def nucleus_of(s):
    """The first nucleus a fiber is really inside, walking in from its thalamic end; (0, 0) if none within REACH mm.

    Taking the nearest nucleus instead would credit tiny border nuclei, above all the habenula, with fibers that never enter them.
    """
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(s[:12], axis=0), axis=1))]
    u = np.arange(0, min(REACH, d[-1]) + 1e-6, 0.5)
    lab = at_nucleus(np.stack([np.interp(u, d, s[:12, k]) for k in range(3)], 1))
    hit = np.flatnonzero(lab)
    return (lab[hit[0]], u[hit[0]]) if len(hit) else (0, 0)


cand = []
for sl in (read("thalamus", 260000),):
    ea, eb, pa, pb = ends(sl)
    for flip, (x, y, q) in enumerate(((ea, eb, pa), (eb, ea, pb))):
        inside = at_nucleus(q) > 0  # the region atlas leaves the geniculate nuclei outside its thalamus
        for i in np.where((np.isin(x, thal) | inside) & (y >= 0) & (y < 62))[0]:
            s = np.asarray(sl[i], float)
            s = s[::-1] if flip else s  # always thalamus -> cortex
            k, _ = nucleus_of(s)
            if k:
                side, g = tho_names[k].rsplit("_", 1)[1], nuclei.index(tho_names[k].rsplit("_", 1)[0])
                cand.append((s, g, next(t for t in thal if regions[t]["side"] == side), y[i]))
print("thalamus-to-cortex streamlines:", len(cand)); all_thal = cand
print({nuclei[k]: int(c) for k, c in enumerate(np.bincount([c[1] for c in cand], minlength=len(nuclei)))})

# Set 3: extra fibers from the brainstem and cerebellum to the deep structures (tools/trace.py). Shown on request, never counted.
hb = read("stem", 25000) + read("cerebellum", 25000)
ha, hb_b, _, _ = ends(hb); is_h, is_d = (lambda x: (x >= CER) & (x < NR)), (lambda x: (x >= 62) & (x < DEEP_END))
keep = np.flatnonzero((is_h(ha) & is_d(hb_b)) | (is_h(hb_b) & is_d(ha))); hb_p, hb_l = points([hb[i] for i in keep]); ha, hb_b = ha[keep], hb_b[keep]
h = np.where(is_h(ha), ha, hb_b); d = np.where(is_h(ha), hb_b, ha)
print("extra hindbrain fibers:", {regions[i]["name"] + " " + regions[i]["side"]: {regions[j]["name"] + " " + regions[j]["side"]: int(((h == i) & (d == j)).sum()) for j in range(62, DEEP_END) if ((h == i) & (d == j)).any()} for i in (CER, CER + 1, STEM)})
SC.astype("<u4").tofile(OUT / "counts.bin")

# ---- subdivisions: thalamic nuclei (THOMAS), pallidum and midbrain nuclei (ATAG), cortical areas (HCP-MMP 1.0)
subs, sub_v, sub_t, sub_r = [], [], [], []  # subs: one entry per side; the meshes cover the deep ones only
by_name = {(r["name"], r["side"]): i for i, r in enumerate(regions)}
THAL_NAMES = dict(AV="Anteroventral nucleus", CM="Centromedian nucleus", Hb="Habenula", LGN="Lateral geniculate nucleus", MD="Mediodorsal nucleus", MGN="Medial geniculate nucleus",
                  Pul="Pulvinar", VA="Ventral anterior nucleus", VLa="Ventral lateral anterior nucleus", VLp="Ventral lateral posterior nucleus", VPL="Ventral posterolateral nucleus")
ATAG_NAMES = dict(Globus_Pallidus_Ext=("GPe", "Outer pallidum (GPe)", "pallidum"), Globus_Pallidus_Int=("GPi", "Inner pallidum (GPi)", "pallidum"),
                  Substantia_Nigra=("SN", "Substantia nigra", "brainstem"), Subthalamic_Nucleus=("STN", "Subthalamic nucleus", None), Red_Nucleus=("RN", "Red nucleus", "brainstem"))


def deep_sub(m, aff, rounds=6, **info):
    step = float(abs(aff[0, 0])); f = np.pad(m, 4).astype(np.float32)
    f = ndi.gaussian_filter(ndi.zoom(f, 2, order=1, grid_mode=True, mode="grid-constant") if step > 0.9 else f, 0.8)
    z = 2 if step > 0.9 else 1
    v, t, _, _ = marching_cubes(f, min(0.45, 0.55 * f.max())); v = (v + 0.5) / z - 0.5
    v = smooth(nib.affines.apply_affine(aff, v - 4), t, rounds)
    if np.linalg.det(aff[:3, :3]) > 0:
        t = t[:, ::-1]
    sub_t.append(t + sum(map(len, sub_v))); sub_v.append(v); sub_r.append(np.full(len(v), len(subs)))
    subs.append(dict(info, kind="subcortical", lobe="Subcortical", center=v.mean(0).round(1).tolist(), normal=[0, 0, 0], mm3=round(float(m.sum()) * abs(np.linalg.det(aff[:3, :3])))))


for k, n in tho_names.items():
    base, side = n.rsplit("_", 1)
    if base in THAL_NAMES:
        deep_sub(tho == k, tho_aff, short=base, name=THAL_NAMES[base], side=side, parents=[by_name["thalamus", side]], atlas="THOMAS")
atag, atag_aff = load("ATAG_basal_ganglia"); atag_ids = {}
for k, n in names("ATAG_basal_ganglia").items():
    base, side = n.rsplit("_", 1)
    if base in ATAG_NAMES:
        short, full, parent = ATAG_NAMES[base]; atag_ids[k] = len(subs)
        deep_sub(atag == k, atag_aff, short=short, name=full, side=side, parents=[by_name.get((parent, side), STEM)] if parent else [], atlas="ATAG")
for side in ("L", "R"):
    v, a = hindbrain.tube(hindbrain.LC[side], 1.25); deep_sub(v, a, short="LC", name="Locus coeruleus", side=side, parents=[STEM], atlas="Keren")
z_mm = np.arange(hind_stem.shape[2]) + hindbrain.LO[2]; CORD = -64  # the template ends in the lower medulla; its last few millimeters stand for the way to the spinal cord
deep_sub(np.where(z_mm <= CORD, hind_stem, False), hind_aff, short="Cord", name="Spinal cord entry", side="", parents=[STEM], atlas="Cut end")
for side in ("L", "R"):
    v, a = hindbrain.tube(hindbrain.VAGUS[side], 0.9); deep_sub(v, a, short="CN X", name="Vagus nerve", side=side, parents=[STEM], atlas="Drawing")
n_deep = len(subs)

hcp, hcp_aff = load("HCP-MMP"); hcp = hcp.astype(int); hcp_names = names("HCP-MMP")
full = dict(l.split("\t") for l in (ATLAS.parent / "area_names.txt").read_text().splitlines())  # spelled-out area names
share, hcp_sub = {}, np.zeros(max(hcp_names) + 1, int)  # share: how much of an area each region holds, both sides pooled
for k, n in hcp_names.items():
    q = ctx_near(nib.affines.apply_affine(hcp_aff, np.argwhere(hcp == k))); c = np.bincount(q[q >= 0], minlength=NR) / len(q)
    for i in np.flatnonzero(c):
        d = share.setdefault(n[2:], {}); d[regions[i]["name"]] = d.get(regions[i]["name"], 0) + c[i] / 2
listed = {a: [x for x in sorted(d, key=d.get, reverse=True) if d[x] > 0.25 or d[x] == max(d.values())] for a, d in share.items()}
for x in {r["name"] for r in regions[:62]} - {x for v in listed.values() for x in v}:  # every region gets at least one
    listed[max(share, key=lambda a: share[a].get(x, 0))].append(x)
hcp_near = nearest(hcp, hcp_aff, 9)
on_cortex = np.arange(len(parts["cortex"][0])); va = hcp_near(V[on_cortex]) + 1; va[R[on_cortex] >= 62] = 0  # nothing on unnamed surface
for k, n in hcp_names.items():
    side, a = n[0], n[2:]
    if a == "H":
        continue  # the hippocampus is a region already
    q = on_cortex[va == k]; assert len(q), n
    at = q[np.argmin(np.linalg.norm(V[q] - V[q].mean(0), axis=1))]; nm = N[q][np.linalg.norm(V[q] - V[at], axis=1) < 10].mean(0)
    subs.append(dict(short=a, name=full[a], side=side, parents=[by_name[x, side] for x in listed[a]], atlas="HCP", kind="cortex", lobe=regions[by_name[listed[a][0], side]]["lobe"],
                     center=V[at].round(1).tolist(), normal=(nm / max(np.linalg.norm(nm), 1e-9)).round(3).tolist()))
    hcp_sub[k] = len(subs)
NS = len(subs); mesh_sub = np.zeros(len(V), "<u2"); mesh_sub[on_cortex] = hcp_sub[va]; mesh_sub.tofile(OUT / "mesh_sub.bin")
sv, st_, sr = np.vstack(sub_v), np.vstack(sub_t), np.concatenate(sub_r); sn = normals(sv, st_)
for i in range(n_deep):
    q = np.flatnonzero(sr[st_[:, 0]] == i); outward(sv, st_, sn, {"x": [q[0] * 3, len(q) * 3]})
for name, a, ty in (("sub_pos", sv, "<f4"), ("sub_nrm", sn, "<f4"), ("sub_id", sr, "<u2"), ("sub_idx", st_, "<u4")):
    a.astype(ty).tofile(OUT / f"{name}.bin")

# Which subdivision each fiber end is in, plus one (0 = none), and how many fibers each subdivision has. Cortical areas and ATAG nuclei
# take theirs from the whole-brain trace, thalamic nuclei from the thalamus trace, which only holds fibers to the cortex.
end_hcp, end_atag = nearest(hcp, hcp_aff, 4), nearest(atag.astype(int) * np.isin(atag, list(atag_ids)), atag_aff, 1.5)
sub_counts = np.zeros((NS, NR), np.uint32); ends_s = []; cord_id = next(i for i, x in enumerate(subs) if x["short"] == "Cord")
for e, reg in ((E0, wa), (E1, we)):
    h = np.where((reg >= 0) & (reg < 62), hcp_sub[end_hcp(e) + 1], 0); g = end_atag(e) + 1
    cord = (e[:, 2] <= CORD + 1) & (hind_in(e) == 1) | (e[:, 2] < -70) & (np.abs(e[:, 0]) < 12) & (np.abs(e[:, 1] + 45) < 14)
    ends_s.append(np.where(cord, cord_id + 1, np.where(g > 0, np.array([atag_ids.get(k, -1) for k in range(13)])[g] + 1, h)))
# A part's fiber needs a region at its far end. Its near end may lie just outside every region, as with the subthalamic nucleus.
far = [(x > 0) & (o >= 0) & (o != own) for x, o, own in ((ends_s[0], we, wa), (ends_s[1], wa, we))]
for x, o, k in ((ends_s[0], we, far[0]), (ends_s[1], wa, far[1])):
    np.add.at(sub_counts, (x[k] - 1, o[k]), 1)
pair = np.stack([ends_s[0] * far[0], ends_s[1] * far[1]], 1); keep = np.flatnonzero(joins | (wb_g != NONE) | pair.any(1)); same = wa == we
sets.append(dict(p=wb_p[keep], l=wb_l[keep], g=wb_g[keep], a=np.where(same, NONE, wa)[keep], b=np.where(same, NONE, we)[keep], sub=pair[keep]))
of = {(x["short"], x["side"]): i for i, x in enumerate(subs) if x["atlas"] == "THOMAS"}
who = np.array([of[nuclei[c[1]], regions[c[2]]["side"]] for c in all_thal]); target = np.array([c[3] for c in all_thal]); np.add.at(sub_counts, (who, target), 1)
th_p, th_l = points([c[0] for c in all_thal])
sets.append(dict(p=th_p, l=th_l, g=np.array([c[1] for c in all_thal]), a=np.array([c[2] for c in all_thal]), b=target, sub=np.stack([who + 1, 0 * who], 1)))
sets.append(dict(p=hb_p, l=hb_l, g=np.zeros(len(hb_l), int), a=ha, b=hb_b, sub=np.zeros((len(hb_l), 2), int)))
# Set 4: a trace of its own for the locus coeruleus, which is too small for the others.
lc = read("lc", 12000); la, lb, p0, p1 = ends(lc); lcs = [i for i, x in enumerate(subs) if x["short"] == "LC"]
near = np.array([[hindbrain.line_distance(p, hindbrain.LC[subs[i]["side"]]) for i in lcs] for p in (p0, p1)]); hit = near.min(1) <= 3; w = near.argmin(1); own = np.array(lcs)
s0, s1 = (np.where(hit[0] & (lb >= 0) & (lb != la), own[w[0]] + 1, 0), np.where(hit[1] & (la >= 0) & (lb != la), own[w[1]] + 1, 0)); keep = np.flatnonzero((s0 > 0) | (s1 > 0))
for x, o in ((s0, lb), (s1, la)):
    np.add.at(sub_counts, (x[x > 0] - 1, o[x > 0]), 1)
lp, ll = points([lc[i] for i in keep]); print("locus coeruleus:", len(lc), "traced,", len(keep), "reach another region")
sets.append(dict(p=lp, l=ll, g=np.zeros(len(ll), int), a=la[keep], b=lb[keep], sub=np.stack([s0, s1], 1)[keep]))
for i in (*lcs, cord_id):
    q = np.argsort(-sub_counts[i].astype(int))[:12]; print(subs[i]["name"], subs[i]["side"], int(sub_counts[i].sum()), [(regions[k]["name"] + " " + regions[k]["side"], int(sub_counts[i][k])) for k in q])
sub_counts.astype("<u4").tofile(OUT / "sub_counts.bin")
print({f'{x["short"]} {x["side"]}': (x["mm3"], int(sub_counts[i].sum())) for i, x in enumerate(subs[:n_deep])})
t = sub_counts[n_deep:].sum(1); print("cortical areas: fibers min %d median %d; under 30: %s" % (t.min(), np.median(t), [f'{subs[n_deep + i]["short"]} {subs[n_deep + i]["side"]}' for i in np.flatnonzero(t < 30)]))

# The atlas is stored exactly; the rest in compact form and in random order, so the first few of a set are always a fair sample of it.
for x in sets[1:]:
    q = rng.permutation(len(x["l"])); x.update({k: v[q] for k, v in x.items()})
join = lambda k: np.concatenate([x[k] for x in sets])
np.round(sets[0]["p"] * 100).astype("<i2").tofile(OUT / "tract_pos.bin")
rest = np.concatenate([x["p"] for x in sets[1:]]); rest_l = join("l")[len(atlas):].astype("<f4"); start, steps = pack_fibers(rest, rest_l)
err = np.linalg.norm(unpack_fibers(start, steps, rest_l) - rest, axis=2); print("compact form is off by (mm): median %.3f, max %.3f" % (np.median(err), err.max()))
start.tofile(OUT / "pool_start.bin"); steps.tofile(OUT / "pool_step.bin")
join("l").astype("<f4").tofile(OUT / "tract_len.bin")
np.stack([np.repeat(np.arange(len(sets)), [len(x["l"]) for x in sets]), join("g"), np.where(join("a") < 0, NONE, join("a")), np.where(join("b") < 0, NONE, join("b"))], 1).astype("u1").tofile(OUT / "tract_meta.bin")
join("sub").astype("<u2").tofile(OUT / "tract_sub.bin")
n_set = [len(x["l"]) for x in sets]; print("fibers per set", n_set)

# ---- model: linear noise-driven network on the structural connectome (Galan 2008 style)
W = np.log1p(SC)
W /= np.abs(np.linalg.eigvalsh(W)).max()
C = np.linalg.inv(np.eye(NR) - 0.9 * W)
FC = C / np.sqrt(np.outer(np.diag(C), np.diag(C)))
W.astype("<f4").tofile(OUT / "sc.bin")
FC.astype("<f4").tofile(OUT / "fc.bin")
off = FC[np.triu_indices(NR, 1)]
print("model FC range %.2f..%.2f; regions with no links: %d" % (off.min(), off.max(), (SC.sum(0) == 0).sum()))

# ---- MRI for cut faces, brain only, 1 mm
t1, t1_aff = load("human.T1W")
n = [min(a, b) for a, b in zip(t1.shape, seg.shape)]
sl_ = tuple(slice(0, k) for k in n)
bm = ndi.binary_fill_holes(ndi.binary_closing(seg[sl_] > 0, iterations=4))
vol = np.where(bm, np.maximum(t1[sl_], 1), 0)[::2, ::2, ::2].astype("u1")
vol.transpose(2, 1, 0).tofile(OUT / "t1.bin")  # x varies fastest

json.dump(dict(regions=regions, subs=subs, nr=NR, sections=sections, bundles=bundles, nuclei=nuclei, npts=NPTS,
               format=2, natlas=len(atlas), nsets=n_set, ntracts=sum(n_set), t1=dict(shape=vol.shape, origin=t1_aff[:3, 3].tolist(), step=1.0)),
          open(OUT / "meta.json", "w"))

# ---- head surface measurements used for face alignment
for z in (-48, -42, -20, 8):
    k = int((z + 72) * 2)
    row = [(y, round(float(np.ptp(np.where(t1[:, int((y + 134) * 2), k] > 25)[0]) / 4), 1)) for y in (-20, 0, 12, 30)]
    print("skin half-width at z", z, "(y, mm):", row)
