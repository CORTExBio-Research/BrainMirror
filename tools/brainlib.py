"""Shapes shared by the template build (build_data.py) and the scan importer (import_t1.py)."""
import os
from pathlib import Path
import nibabel as nib
import numpy as np
from scipy import ndimage as ndi, sparse
from skimage.measure import marching_cubes

DSI = Path(  # only for the scan importer, which runs a copy the user installed
    os.environ.get("DSI_STUDIO", "/Applications/dsi_studio.app/Contents/MacOS"))
ATLAS = Path(os.environ.get("ATLAS", Path(__file__).resolve().parent.parent / "sources/atlas"))  # openly licensed atlases, see THIRD_PARTY.md


def load(name):
    im = nib.load(ATLAS / f"{name}.nii.gz")
    return np.asarray(im.dataobj).squeeze(), im.affine


def names(name):
    out = {}
    for line in (ATLAS / f"{name}.txt").read_text().splitlines():
        p = line.split()
        if len(p) >= 2 and p[0].isdigit():
            out[int(p[0])] = p[1]
    return out


_tissue = []


def cerebra(kind):
    """CerebrA's labels as {number: (name, side)}: kind 'cortex' (31 per side) or 'deep' (7 per side)."""
    deep = {"Thalamus": "thalamus", "Caudate": "caudate", "Putamen": "putamen", "Pallidum": "pallidum", "Hippocampus": "hippocampus", "Amygdala": "amygdala", "Accumbens_Area": "accumbens"}
    other = ("Brainstem", "Ventric", "Chiasm", "Cerebell", "Forebrain", "Vermal", "Dienceph"); out = {}
    for k, n in names("CerebrA").items():
        side, base = n.split("_", 1)
        if kind == "deep" and base in deep:
            out[k] = (deep[base], side[0])
        elif kind == "cortex" and base not in deep and not any(o in base for o in other):
            out[k] = (base.lower().replace("_", " "), side[0])
    key = lambda k: (list(deep.values()).index(out[k][0]) if kind == "deep" else 0, out[k][0]); return {k: out[k] for s in "LR" for k in sorted(out, key=key) if out[k][1] == s}


def tissue():
    """The brain on the MRI's 0.5 mm grid: 0 outside, 1 cerebrum, 2 brainstem, 3 cerebellum. The outline comes from the MRI, the division from CerebrA."""
    if _tissue:
        return _tissue[0]
    t1, aff = load("human.T1W"); full = t1.shape; c, ca = load("CerebrA"); c = c.astype(int); cn = names("CerebrA"); m = np.linalg.inv(ca) @ aff
    lab = ndi.affine_transform(c, m[:3, :3], m[:3, 3], output_shape=t1.shape, order=0); box = tuple(slice(max(a.min() - 24, 0), a.max() + 25) for a in np.nonzero(lab)); lab, t1 = lab[box], t1[box].astype("f4")
    kind = np.zeros(max(cn) + 1, int); kind[list(cn)] = 1
    for k, n in cn.items():
        kind[k] = 2 if "Brainstem" in n else 3 if "Cerebell" in n or "Vermal" in n else 0 if "Fourth" in n or "Chiasm" in n else 1
    d, i = ndi.distance_transform_edt(kind[lab] == 0, sampling=0.5, return_indices=True); near = kind[lab][tuple(i)].astype("u1"); del i
    wrap = ndi.binary_fill_holes(ndi.distance_transform_edt(d <= 5, sampling=0.5) > 4.2)  # keeps skull and membranes out
    b = wrap & (ndi.gaussian_filter(t1, 0.4) > 112)  # 112 lies between fluid (36) and cortex (143) on this MRI
    l, _ = ndi.label(ndi.binary_erosion(b, iterations=2)); q = np.bincount(l.ravel()); q[0] = 0; b &= ndi.binary_dilation(l == q.argmax(), iterations=4)
    out = np.zeros(full, "u1"); out[box] = np.where(ndi.binary_fill_holes(b), near, 0); _tissue.append((out, aff)); return out, aff


def vox(aff, pts):
    return nib.affines.apply_affine(np.linalg.inv(aff), pts)


def nearest(vol, aff, max_mm, keep=None):
    """Returns f(points) -> label-1 of the nearest labelled voxel within max_mm, else -1."""
    v = vol if keep is None else np.where(keep(vol), vol, 0)
    size = np.abs(np.diag(aff)[:3])
    dist, idx = ndi.distance_transform_edt(v == 0, sampling=size, return_indices=True)
    filled = v[tuple(idx)]

    def f(pts):
        ijk = np.round(vox(aff, pts)).astype(int)
        c = np.clip(ijk, 0, np.array(v.shape) - 1)
        off = np.linalg.norm((ijk - c) * size, axis=1)
        good = dist[tuple(c.T)] + off <= max_mm
        return np.where(good, filled[tuple(c.T)] - 1, -1)
    return f


def smooth(v, t, rounds=12):
    """Taubin smoothing: removes the voxel terraces without shrinking the surface."""
    e = np.vstack([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    a = sparse.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(v), len(v))).tocsr()
    a = ((a + a.T) > 0).astype(float)
    a = sparse.diags(1 / np.maximum(np.asarray(a.sum(1)).ravel(), 1)) @ a
    for _ in range(rounds):
        for k in (0.5, -0.53):
            v = v + k * (a @ v - v)
    return v


def largest(mask, min_frac=1.0):
    """Keeps the largest piece, and any others at least min_frac of its size."""
    lab, n = ndi.label(mask)
    if n < 2:
        return mask
    c = np.bincount(lab.ravel()); c[0] = 0
    return np.isin(lab, np.where(c >= c.max() * min_frac)[0])


def contour(field, aff, sigma, step, level=0.5):
    """Smoothed surface of a volume, in mm."""
    f = ndi.gaussian_filter(np.pad(field, 4).astype(np.float32), sigma)
    v, t, _, _ = marching_cubes(f, level, step_size=step)
    v, raw = smooth(v, t), v
    print("smoothing moved the surface by (mm, median and 99th percentile)", np.percentile(np.linalg.norm((v - raw) * np.abs(np.diag(aff)[:3]), axis=1), [50, 99]).round(2))
    return nib.affines.apply_affine(aff, v - 4), t[:, ::-1]


def normals(v, t):
    n = np.zeros_like(v)
    f = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    for k in range(3):
        np.add.at(n, t[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def outward(V, T, N, sections):
    """Turns triangles and normals to face outwards, section by section (in place)."""
    for a, c in sections.values():
        tri = T[a // 3:(a + c) // 3]
        if np.einsum("ij,ij->i", V[tri[:, 0]], np.cross(V[tri[:, 1]], V[tri[:, 2]])).sum() < 0:
            T[a // 3:(a + c) // 3] = tri[:, ::-1]
            N[np.unique(tri)] *= -1


def fold_depth(mask, aff, pts, radius=14, step=3, top=16):
    """How deep each point sits below a smooth wrapping of the surface, 0..255 (255 = `top` mm). Used to shade the folds."""
    mm = np.abs(np.diag(aff)[:3]) * step
    pad = int(np.ceil(radius / mm.min())) + 3
    m = np.pad(mask[::step, ::step, ::step], pad)
    grown = ndi.distance_transform_edt(~m, sampling=mm) <= radius
    wrap = ndi.distance_transform_edt(grown, sampling=mm) - radius  # positive inside the wrapping
    d = ndi.map_coordinates(ndi.gaussian_filter(wrap, 0.7), (vox(aff, pts) / step + pad).T, order=1)
    return np.clip(d / top, 0, 1) * 255


def place_regions(regions, V, N, R):
    """Fills in each region's label position and the way it faces."""
    for i, r in enumerate(regions):
        p = V[R == i]
        if not len(p):
            continue
        c = p.mean(0)
        if r["kind"] in ("cortex",):
            c = p[np.argmin(np.linalg.norm(p - c, axis=1))]
        r["center"] = [round(float(x), 1) for x in c]
        near = N[(R == i)][np.linalg.norm(p - c, axis=1) < 10] if r["kind"] == "cortex" else np.zeros((1, 3))
        nm = near.mean(0)
        r["normal"] = [round(float(x), 3) for x in nm / max(np.linalg.norm(nm), 1e-9)]


def write_mesh(out, V, N, R, T, F):
    V.astype("<f4").tofile(out / "mesh_pos.bin"); N.astype("<f4").tofile(out / "mesh_nrm.bin")
    R.astype("u1").tofile(out / "mesh_region.bin"); T.astype("<u4").tofile(out / "mesh_idx.bin"); F.astype("u1").tofile(out / "mesh_fold.bin")


def head_surface(mask, aff, lowest):
    """Scalp surface from a head mask on a 2 mm grid, open below `lowest` (mm). Returns points, normals, triangles."""
    m = largest(mask)
    m = ndi.binary_closing(np.pad(m, 6), iterations=4)
    m = np.stack([ndi.binary_fill_holes(m[:, :, k]) for k in range(m.shape[2])], 2)
    p, t, _, _ = marching_cubes(ndi.gaussian_filter(m.astype(np.float32), 1.0), 0.5)
    p = nib.affines.apply_affine(aff, p - 6)
    t = t[np.all(p[t][:, :, 2] > lowest, axis=1)][:, ::-1]
    return p, normals(p, t), t


def write_head(out, p, n, t):
    p.astype("<f4").tofile(out / "head_pos.bin"); n.astype("<f4").tofile(out / "head_nrm.bin"); t.astype("<u4").tofile(out / "head_idx.bin")


def pack_fibers(P, L):
    """Compact form of fibers (n, points, 3) in mm: where each starts (1/100 mm) and its steps as int8, in units of length / (points - 1) / 127."""
    n, k, _ = P.shape; unit = (np.maximum(L, 1e-3) / (k - 1) / 127)[:, None]
    start = np.round(P[:, 0] * 100).astype("<i2"); steps = np.zeros((n, k - 1, 3), "i1"); at = start / 100.0
    for j in range(k - 1):  # each step aims at the true next point, so rounding never adds up
        steps[:, j] = np.clip(np.round((P[:, j + 1] - at) / unit), -127, 127); at = at + steps[:, j] * unit
    return start, steps


def unpack_fibers(start, steps, L):
    unit = (np.maximum(L, 1e-3) / steps.shape[1] / 127)[:, None, None]
    return start[:, None] / 100.0 + np.concatenate([np.zeros((len(L), 1, 3)), np.cumsum(steps * unit, 1)], 1)
