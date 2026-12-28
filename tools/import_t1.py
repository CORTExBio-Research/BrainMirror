"""Turns a person's T1 MRI into a brain BrainMirror can show. Usage: import_t1.py SCAN --name "My brain"

SCAN is a NIfTI file (.nii, .nii.gz) or a folder of DICOM files. Everything runs on this computer, and
the whole import, with every program it starts, runs in a macOS sandbox that blocks networking. The result goes to ~/Library/Application Support/BrainMirror/brains, never into this project folder.
The original scan is not copied, and names, dates and IDs in it are not kept. For viewing only, not for diagnosis.

From the scan: brain surface, folds, scalp, eyes, MRI slices, real size. From the template, bent to fit: region borders, deep
structures and all fibers. Fiber counts, links and activity stay the template's own.

Positions: millimeters in the person's own size, turned and centered (never stretched) to line up with the MNI axes.
"""
import argparse, json, os, re, shutil, socket, subprocess, sys, tempfile, time, unicodedata
from pathlib import Path
import nibabel as nib
import numpy as np
from scipy import ndimage as ndi
from brainlib import (DSI, cerebra, contour, fold_depth, head_surface, largest, load, names, nearest, normals, outward, place_regions, tissue, vox, pack_fibers, unpack_fibers,
                      write_head, write_mesh)

TEMPLATE = Path(__file__).resolve().parent.parent / "public/data"
STORE = Path(os.environ.get("BRAINS", Path.home() / "Library/Application Support/BrainMirror/brains"))
EYES = np.array([[34.4, 59, -43.2], [-34.5, 59, -43]])  # template eye centers, right then left (also in public/fit.js)
NASION = np.array([[0, 84.5, -42.0]])  # bridge of the nose on the template's skin (also in public/stage.js)
SCALE = 0.1015  # template mm -> face-tracker cm (also in public/stage.js)
BOX_LO, BOX = np.array([-104.0, -144.0, -82.0]), (208, 256, 208)  # 1 mm working grid
CUT_LO, CUT_HI = np.array([-80, -112, -75]), np.array([80, 80, 86])  # what the viewer can draw (CUT_RANGE in public/brain.js)


def stop(why):
    sys.exit(f"\nStopped: {why}")


def step(t):
    print(f"\n{t}", flush=True)


# ---- reading the scan
def t1_score(name, images):
    d = name.lower()
    return (any(k in d for k in ("t1", "mprage", "bravo", "spgr", "tfe", "tfl")) - 2 * any(k in d for k in ("post", "gad", "+c", "mpr_", "reformat", "loc")), images)


def choose(rows, series):
    """rows: (series number, description, images). Names no person: only series descriptions are shown."""
    print("Series in this folder:"); [print(f"  {a}: {c} ({b} images)") for a, c, b in rows]
    best = max(rows, key=lambda x: t1_score(x[1], x[2])) if series is None else next((x for x in rows if x[0] == series), None)
    if best is None or (series is None and (t1_score(best[1], best[2])[0] < 1 or best[2] < 80)):
        stop("no 3D T1 series was recognized. If one of these is right, run tools/import_t1.py again with --series NUMBER (see docs/your-own-scan.md).")
    print(f"Using series {best[0]}: {best[1]}"); return best


def dcm2niix():
    beside = Path(sys.executable).parent / "dcm2niix"  # where pip puts it
    return str(beside) if beside.exists() else shutil.which("dcm2niix")


def with_dcm2niix(folder, tmp, series):
    out = tmp / "nii"; out.mkdir()
    # -ba n keeps the person's ID in the side files, only to notice two people in one folder. They sit in the private temporary folder and are deleted.
    r = subprocess.run([dcm2niix(), "-z", "y", "-b", "y", "-ba", "n", "-f", "s%s", "-o", str(out), str(folder)], capture_output=True, text=True, errors="replace")
    rows, files, people, visits = [], {}, set(), set()
    for j in sorted(out.glob("*.json")):
        m = json.loads(j.read_text(errors="replace")); f = j.with_suffix(".nii.gz")
        people.add((m.get("PatientID"), m.get("PatientName"))); visits.add(m.get("StudyInstanceUID"))
        if not f.exists() or len(nib.load(f).shape) != 3:
            continue
        k = int(m.get("SeriesNumber", 0))
        while k in files:
            k += 10000  # one series saved as several pictures
        files[k] = f
        rows.append((k, str(m.get("SeriesDescription") or m.get("ProtocolName") or "no description"), nib.load(f).shape[2]))
    if len(people) > 1 or len(visits) > 1:
        stop("this folder holds more than one person or visit. Choose the folder of a single visit.")
    if not rows:
        stop("no MRI pictures could be read from this folder. Choose the folder that holds the DICOM files, and see docs/your-own-scan.md.")
    return files[choose(rows, series)[0]]


def from_dicom(folder, tmp, series):
    if dcm2niix():
        return with_dcm2niix(folder, tmp, series)
    if not shutil.which("mrconvert"):
        stop("DICOM folders need dcm2niix. Install it with: python3 -m pip install dcm2niix")
    # Quiet on purpose: DICOM headers hold the person's name. Only series descriptions are read from the listing.
    r = subprocess.run(["mrinfo", str(folder), "-size"], input="q\n", capture_output=True, text=True, errors="replace")
    text = r.stdout + r.stderr
    if "Select patient" in text or "Select study" in text:
        stop("this folder holds more than one person or visit. Choose the folder of a single visit.")
    rows = [(int(a), int(b), c.strip()) for a, b, c in re.findall(r"^\s*(\d+) -\s+(\d+) \w+ images? \S+ (.*?) \(", text, re.M)]
    pick = ""
    if rows:
        pick = f"{choose([(a, c, b) for a, b, c in rows], series)[0]}\n"
    out = tmp / "scan.nii.gz"
    r = subprocess.run(["mrconvert", str(folder), str(out), "-force", "-quiet"], input=pick, capture_output=True, text=True, errors="replace")
    if r.returncode or not out.exists():
        packed = re.search("compress|transfer syntax|unsupported|encod", r.stderr, re.I)
        stop("this DICOM folder could not be read." + (" Its images are compressed." if packed else "") + " Convert it to NIfTI first (for example with dcm2niix), then import that file.")
    return out


def read_scan(path, tmp, series):
    if path.is_dir():
        path = from_dicom(path, tmp, series)
    elif not path.name.lower().endswith((".nii", ".nii.gz")):
        stop("choose a NIfTI file (.nii or .nii.gz) or a folder of DICOM files.")
    try:
        raw = nib.load(path); placed = raw.header["qform_code"] > 0 or raw.header["sform_code"] > 0  # canonical() below fills these in
        im = nib.as_closest_canonical(raw); v = np.squeeze(np.asarray(im.dataobj, dtype=np.float32))
    except Exception:
        stop("this file could not be read as an MRI.")
    if v.ndim != 3:
        stop("this is a series of volumes, not a single T1 image.")
    if not placed:
        stop("this file does not say how the head is oriented, so left and right could be swapped. Convert it again from the DICOM files.")
    size = np.sqrt((im.affine[:3, :3] ** 2).sum(0)); span = size * v.shape
    print("Voxels %.2f x %.2f x %.2f mm, covering %d x %d x %d mm (left-right, front-back, up-down)" % (*size, *span))
    if size.max() > 2.1:
        stop("the slices are %.1f mm thick. This needs a 3D T1 of about 1 mm in every direction." % size.max())
    if size.max() > 1.3:
        print("Warning: slices over 1.3 mm blur the folds.")
    if span[0] < 130 or span[1] < 160 or span[2] < 130:
        stop("the scan covers only part of the head.")
    v = np.nan_to_num(v); v = np.clip(v, 0, np.percentile(v[v > 0], 99.95))
    return v / v.max(), im.affine


def resample(v, aff, to_scan, order=1):
    """The scan on the 1 mm working grid. to_scan maps working mm to scanner mm."""
    ijk = np.indices(BOX, dtype=np.float32).reshape(3, -1).T; out = np.empty(len(ijk), np.float32)
    for a in range(0, len(ijk), 3_000_000):
        out[a:a + 3_000_000] = ndi.map_coordinates(v, vox(aff, to_scan(ijk[a:a + 3_000_000] + BOX_LO)).T, order=order)
    return out.reshape(BOX)


# ---- matching the template to the scan
def match(v, aff, tmp):
    """Returns f(template mm) -> scanner mm, from DSI Studio's registration.

    Three pictures holding the scanner x, y and z of every voxel are bent along with the scan, so the result can be read off directly.
    All inputs are stored left, back, up: DSI Studio turns the scan to those axes itself, but not the pictures that go with it.
    """
    lps = lambda a, m: nib.Nifti1Image(a[::-1, ::-1], m @ np.array([[-1, 0, 0, a.shape[0] - 1], [0, -1, 0, a.shape[1] - 1], [0, 0, 1, 0], [0, 0, 0, 1.0]]))
    shape = np.array(v.shape); size = np.sqrt((aff[:3, :3] ** 2).sum(0))
    n = np.ceil(shape * size).astype(int)  # 1 mm copy, axes unchanged
    A = aff @ np.diag([*(1 / size), 1])
    ijk = np.indices(n, dtype=np.float32)
    scan = ndi.map_coordinates(v, ijk / size[:, None, None, None].astype(np.float32), order=1)
    nib.save(lps((scan * 1000).astype(np.int16), A), tmp / "s.nii.gz")
    for k, c in enumerate("xyz"):
        nib.save(lps(ijk[k] + 100, A), tmp / f"{c}.nii.gz")  # +100: zero marks "outside the scan"
    t, ta = load("human.T1W")
    t = t[::2, ::2, ::2]; ta = ta @ np.diag([2, 2, 2, 1])
    nib.save(lps(t, ta), tmp / "t.nii.gz")
    out = tmp / "warped"; out.mkdir()
    dsi = str(DSI / "dsi_studio"); go = lambda *o: subprocess.run([dsi, "--action=reg", *o], capture_output=True, text=True, errors="replace")
    every = ",".join(f"{tmp}/{c}.nii.gz" for c in "sxyz"); pair = (f"--source={tmp}/s.nii.gz", f"--to={tmp}/t.nii.gz")
    if b"\0s2t\0" in Path(dsi).read_bytes():  # 2026 versions bend the other pictures in the same run
        r = go(*pair, f"--output={out}", f"--s2t={every}")
    else:  # 2024 and 2025 versions: save the match, then apply it
        r = go(*pair, f"--output={tmp}/first.nii.gz", f"--output_mapping={tmp}/match.mz")
        if (tmp / "match.mz").exists():
            r = go(f"--mapping={tmp}/match.mz", f"--source={every}", f"--output={out}")
    files = {c: next(iter(out.glob(f"{c}.nii.gz*")), None) for c in "sxyz"}
    if None in files.values():
        print(r.stdout[-1500:]); stop("DSI Studio could not match the scan to the template.")
    im = nib.as_closest_canonical(nib.load(files["x"]))
    q = np.stack([np.asarray(nib.as_closest_canonical(nib.load(files[c])).dataobj, dtype=np.float32) for c in "xyz"])
    # Self-check: the scan, read at the matched positions, must look like the template inside the brain.
    brain = tissue()[0][::2, ::2, ::2] > 0; g = np.argwhere(brain[::4, ::4, ::4]) * 4
    at = np.stack([ndi.map_coordinates(k, vox(im.affine, nib.affines.apply_affine(ta, g)).T, order=1) for k in q]) - 100
    like = np.corrcoef(ndi.map_coordinates(scan, at, order=1), t[tuple(g.T)])[0, 1]
    print("Likeness to the template after matching: %.2f" % like)
    if not like > 0.6:
        stop("the scan could not be matched to the template.")
    return q, im.affine, A


class Bend:
    """template mm -> working mm, and back."""

    def __init__(self, q, qa, A, rigid):
        ok = np.all(q > 50, axis=0) & (ndi.minimum_filter(q.min(0), 5) > 50)
        g = np.indices(ok.shape).reshape(3, -1).T
        p = nib.affines.apply_affine(qa, g).astype(np.float32); y = rigid(nib.affines.apply_affine(A, q.reshape(3, -1).T - 100))
        w = ok.ravel(); some = np.flatnonzero(w)[::50]
        X = np.c_[p[some], np.ones(len(some))]; self.M = np.linalg.lstsq(X, y[some], rcond=None)[0]  # best straight fit
        d = (y - np.c_[p, np.ones(len(p))] @ self.M).astype(np.float32).T.reshape(q.shape)
        idx = ndi.distance_transform_edt(~ok, return_distances=False, return_indices=True)
        self.d = np.stack([ndi.gaussian_filter(k[tuple(idx)], 1.0) for k in d]); self.inv = np.linalg.inv(qa)

    def shift(self, p):
        i = nib.affines.apply_affine(self.inv, p).T
        return np.stack([ndi.map_coordinates(k, i, order=1, mode="nearest") for k in self.d], 1)

    def __call__(self, p):
        p = np.asarray(p, float); return np.c_[p, np.ones(len(p))] @ self.M + self.shift(p)

    def back(self, y):
        y = np.asarray(y, float); L = np.linalg.inv(self.M[:3]); p = (y - self.M[3]) @ L
        for _ in range(12):
            p = (y - self.M[3] - self.shift(p)) @ L
        return p


def rigid_fit(a, b):
    """Turn and shift (no stretch) that best brings points a onto b."""
    ca, cb = a.mean(0), b.mean(0); u, _, vt = np.linalg.svd((a - ca).T @ (b - cb))
    R = (u @ np.diag([1, 1, np.sign(np.linalg.det(u @ vt))]) @ vt)
    return (lambda p: (p - ca) @ R + cb), (lambda p: (p - cb) @ R.T + ca)


def eye_centers(vol, lo, bend):
    """Finds each eye by sliding a patch of the template's eye over the scan, starting where the match puts it. Returns centers and likeness."""
    t, ta = load("human.T1W"); o = np.stack(np.meshgrid(*[np.arange(-18, 19, 2.0)] * 3, indexing="ij"), -1).reshape(-1, 3); found, like = [], []
    for eye in EYES:
        a = ndi.map_coordinates(t.astype(np.float32), vox(ta, eye + o).T, order=1); a = (a - a.mean()) / a.std()
        q = bend(eye + o) - lo; best, at = -2, np.zeros(3)
        for size in (2.0, 1.0, 0.5):  # coarse to fine, up to 8 mm away
            k = np.arange(-3, 4) * size; c0 = at.copy()
            for d in np.stack(np.meshgrid(k, k, k, indexing="ij"), -1).reshape(-1, 3):
                if np.linalg.norm(c0 + d) > 8:
                    continue
                b = ndi.map_coordinates(vol, (q + c0 + d).T, order=1); r = float((a * (b - b.mean())).mean() / (b.std() + 1e-6))
                if r > best:
                    best, at = r, c0 + d
        found.append(bend(eye[None])[0] + at); like.append(best)
    return np.array(found), min(like)


def main():
    ap = argparse.ArgumentParser(description="Import a T1 MRI into BrainMirror.")
    ap.add_argument("scan", type=Path); ap.add_argument("--name", default="My brain", help="shown in the app"); ap.add_argument("--series", type=int, help="DICOM series number, if the wrong one is chosen")
    ap.add_argument("--replace", action="store_true", help="replace an earlier import with the same name"); a = ap.parse_args()
    t0 = time.time(); a.scan = a.scan.expanduser()
    if not a.scan.exists():
        stop("that file or folder does not exist.")
    if not (DSI / "dsi_studio").exists():
        stop("this needs DSI Studio in the Applications folder. See docs/your-own-scan.md for the version to install.")
    if not (DSI / "network/human.t1w.seg5.net.gz").exists():
        stop("this version of DSI Studio lacks a file the import needs (human.t1w.seg5). Versions from 2026.7 leave it out. See docs/your-own-scan.md for the version to install.")
    np.seterr(divide="ignore", over="ignore", invalid="ignore")  # some numpy versions give false alarms on Apple silicon; the results are checked below
    slug = re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFKD", a.name).encode("ascii", "ignore").decode().lower()).strip("-")[:40] or "brain"
    dest = STORE / slug
    if dest.exists() and not a.replace:
        stop(f'there is already a brain called "{a.name}". Choose another name, or add --replace.')
    os.umask(0o077)  # files readable by this user only
    STORE.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="brainmirror-") as tmp:  # removed at the end, even after an error
        tmp = Path(tmp); out = tmp / "out"; out.mkdir()
        run(a, tmp, out)
        new = STORE / f".{slug}.new"; shutil.rmtree(new, ignore_errors=True); shutil.copytree(out, new)
        if dest.exists():
            shutil.rmtree(dest)
        new.rename(dest)
    print(f'\nDone in {time.time() - t0:.0f} seconds. Quit and reopen BrainMirror, then choose "{a.name}" under Explore > Brain.')


def run(a, tmp, out):
    step("1/5 Reading the scan"); v, aff = read_scan(a.scan, tmp, a.series)
    step("2/5 Matching it to the template (about a minute)"); q, qa, A = match(v, aff, tmp)
    seg, seg_aff = tissue(); inside = np.argwhere(seg[::8, ::8, ::8] > 0) * 8
    p = nib.affines.apply_affine(seg_aff, inside)
    i = vox(qa, p); y = np.stack([ndi.map_coordinates(k, i.T, order=1) for k in q], 1) - 100
    good = np.all(y > -50, axis=1)
    if good.mean() < 0.97:
        stop("part of the brain is outside this scan.")
    rigid, unrigid = rigid_fit(nib.affines.apply_affine(A, y[good]), p[good])
    bend = Bend(q, qa, A, rigid)
    stretch = np.linalg.svd(bend.M[:3])[1]
    if stretch.max() > 1.35 or stretch.min() < 0.7:
        stop("the match to the template failed (the head came out %.2f to %.2f times the template's size)." % (stretch.min(), stretch.max()))

    step("3/5 Finding the brain")
    from segment import segment
    vol = resample(v, aff, unrigid); prob = segment(vol).clip(0, 1)
    grid = nib.affines.from_matvec(np.eye(3), BOX_LO)
    centers = np.indices(BOX, dtype=np.float32).reshape(3, -1).T + BOX_LO
    near_brain = np.zeros(BOX, bool); src = np.empty((len(centers), 3), np.float32)
    for k in range(0, len(centers), 3_000_000):
        src[k:k + 3_000_000] = bend.back(centers[k:k + 3_000_000])
    ti = np.round(vox(seg_aff, src)).astype(int); okv = np.all((ti >= 0) & (ti < seg.shape), axis=1)
    lab = np.zeros(len(src), np.uint8); lab[okv] = seg[tuple(ti[okv].T)]; lab = lab.reshape(BOX); del src, ti
    expected = lab > 0; near_brain = ndi.distance_transform_edt(~expected) < 8
    soft = np.maximum(prob[:4].max(0), 0) * near_brain
    brain = ndi.binary_fill_holes(largest(ndi.binary_opening(soft > 0.5)))
    brain = ndi.binary_dilation(brain) & (soft > 0.5) | brain
    agree = 2 * (brain & expected).sum() / (brain.sum() + expected.sum())
    print("Brain volume %d ml; agreement with the bent template %.2f" % (brain.sum() / 1000, agree))
    if agree < 0.85 or not 700 < brain.sum() / 1000 < 2100:
        stop("the brain could not be outlined reliably in this scan.")
    # Even out the scanner's brightness, using white matter as the reference.
    wm = (prob[0] > 0.7) & brain; blur = lambda m: ndi.gaussian_filter(m.astype(np.float32), 20)
    field = blur(vol * wm) / np.maximum(blur(wm), 1e-4); wgt = np.clip(blur(wm) / 0.02, 0, 1); flat = vol / (wgt * field + (1 - wgt) * np.median(vol[wm]))
    kind = ndi.distance_transform_edt(lab == 0, return_distances=False, return_indices=True); cer = lab[tuple(kind)] == 3
    cereb = brain & ~cer; cbl = largest(brain & cer)

    step("4/5 Building the surfaces and bending the regions and fibers to fit")
    fill = np.where(ndi.binary_erosion(brain), 1.0, np.where(brain, np.maximum(soft, 0.51), np.minimum(soft, 0.49)))
    cut = ndi.binary_dilation(cereb); f_ctx = np.where(cereb, fill, np.where(brain, 0.0, fill * cut))
    parts = {"cortex": contour(f_ctx, grid, 0.55, 1), "cerebellum": contour(np.where(cbl, fill, 0), grid, 0.6, 1)}
    meta = json.load(open(TEMPLATE / "meta.json")); regions = meta["regions"]; NR = meta["nr"]; CER, BARE = next(i for i, x in enumerate(regions) if x["name"] == "cerebellum"), NR; STEM = CER + 2
    ctx, ctx_aff = load("CerebrA"); index = {(r["name"], r["side"]): k + 1 for k, r in enumerate(regions)}
    label = np.zeros(ctx.shape, np.int32)
    for k, n in cerebra("cortex").items():
        label[ctx.astype(int) == k] = index[n]
    ctx_near = nearest(label, ctx_aff, 9)
    V, T, R, sections, voff, toff = [], [], [], {}, 0, 0

    def part(name, pv, pt, pr):
        nonlocal voff, toff
        V.append(pv); T.append(pt + voff); R.append(pr); sections[name] = [toff, len(pt) * 3]; voff += len(pv); toff += len(pt) * 3
    cv, ct = parts["cortex"]; tv = bend.back(cv); r = ctx_near(tv); r = np.where(r < 0, BARE, r)
    r[(np.abs(tv[:, 0]) < 22) & (tv[:, 2] < -12) & (tv[:, 1] < -8) & (tv[:, 1] > -48)] = STEM  # as in build_data.py
    part("cortex", cv, ct, r); part("cerebellum", *parts["cerebellum"], np.where(bend.back(parts["cerebellum"][0])[:, 0] < 0, CER, CER + 1))
    P0 = np.fromfile(TEMPLATE / "mesh_pos.bin", "<f4").reshape(-1, 3); I0 = np.fromfile(TEMPLATE / "mesh_idx.bin", "<u4"); R0 = np.fromfile(TEMPLATE / "mesh_region.bin", "u1")
    o, c = meta["sections"]["subcortical"]; tri = I0[o:o + c].astype(np.int64); first = tri.min()
    part("subcortical", bend(P0[first:tri.max() + 1]), (tri - first).reshape(-1, 3), R0[first:tri.max() + 1])
    V, T, R = np.vstack(V), np.vstack(T), np.concatenate(R); N = normals(V, T); outward(V, T, N, sections)
    F = np.zeros(len(V))
    for name, mask in (("cortex", cereb), ("cerebellum", cbl)):
        ids = np.unique(T[sections[name][0] // 3:sum(sections[name]) // 3]); F[ids] = fold_depth(mask, grid, V[ids], step=2)
    write_mesh(out, V, N, R, T, F)
    for k in regions:
        k["mni"] = k["center"]  # where the region sits in the template
    place_regions(regions, V, N, R)
    lost = [f'{k["side"]} {k["name"]}' for i, k in enumerate(regions[:NR]) if not (R == i).any()]
    if lost:
        print("Regions not found on this surface:", ", ".join(lost))

    # subdivisions: cortical areas are read off the atlas again, deep nuclei are the template's shapes bent to fit
    subs = meta["subs"]; hcp, hcp_aff = load("HCP-MMP"); at = {(x["short"], x["side"]): i + 1 for i, x in enumerate(subs) if x["atlas"] == "HCP"}
    to_sub = np.zeros(int(hcp.max()) + 1, int)
    for k, n in names("HCP-MMP").items():
        to_sub[k] = at.get((n[2:], n[0]), 0)  # 0: the hippocampus, a region already
    va = nearest(hcp.astype(int), hcp_aff, 9)(tv) + 1; va[r >= 62] = 0; mesh_sub = np.zeros(len(V), "<u2"); mesh_sub[:len(cv)] = to_sub[va]; mesh_sub.tofile(out / "mesh_sub.bin")
    gone = [f'{x["side"]} {x["short"]}' for i, x in enumerate(subs) if x["atlas"] == "HCP" and not (mesh_sub == i + 1).any()]
    if gone:
        print("Small cortical areas not found on this surface:", ", ".join(gone))
    sp = bend(np.fromfile(TEMPLATE / "sub_pos.bin", "<f4").reshape(-1, 3)); st = np.fromfile(TEMPLATE / "sub_idx.bin", "<u4").reshape(-1, 3).astype(np.int64); sid = np.fromfile(TEMPLATE / "sub_id.bin", "<u2")
    sp.astype("<f4").tofile(out / "sub_pos.bin"); normals(sp, st).astype("<f4").tofile(out / "sub_nrm.bin")
    for i, x in enumerate(subs):
        x["mni"] = x["center"]
        if x["atlas"] != "HCP":
            x["center"] = sp[sid == i].mean(0).round(1).tolist(); continue
        q = np.flatnonzero(mesh_sub == i + 1)
        if not len(q):  # too small to show on this surface
            x["center"] = bend(np.array([x["mni"]], float))[0].round(1).tolist(); continue
        c = q[np.argmin(np.linalg.norm(V[q] - V[q].mean(0), axis=1))]; m = N[q][np.linalg.norm(V[q] - V[c], axis=1) < 10].mean(0)
        x["center"] = V[c].round(1).tolist(); x["normal"] = (m / max(np.linalg.norm(m), 1e-9)).round(3).tolist()

    npts, n0 = meta["npts"], meta["natlas"]; length = np.fromfile(TEMPLATE / "tract_len.bin", "<f4"); start = np.fromfile(TEMPLATE / "pool_start.bin", "<i2").reshape(-1, 3); steps = np.fromfile(TEMPLATE / "pool_step.bin", "i1").reshape(-1, npts - 1, 3)
    span_of = lambda p: np.linalg.norm(np.diff(p, axis=1), axis=2).sum(1)
    w = bend(np.fromfile(TEMPLATE / "tract_pos.bin", "<i2").reshape(-1, 3) / 100.0); np.round(w * 100).astype("<i2").tofile(out / "tract_pos.bin"); length[:n0] = span_of(w.reshape(-1, npts, 3))
    for k in range(0, len(start), 50_000):  # the compact ones, unpacked and packed again a part at a time
        s = slice(k, k + 50_000); at = slice(n0 + k, n0 + k + len(start[s])); p = bend(unpack_fibers(start[s], steps[s], length[at]).reshape(-1, 3)).reshape(-1, npts, 3)
        length[at] = span_of(p); start[s], steps[s] = pack_fibers(p, length[at])
    start.astype("<i2").tofile(out / "pool_start.bin"); steps.tofile(out / "pool_step.bin"); length.astype("<f4").tofile(out / "tract_len.bin")
    for f in ("tract_meta", "sc", "fc", "counts", "tract_sub", "sub_counts", "sub_id", "sub_idx"):
        shutil.copyfile(TEMPLATE / f"{f}.bin", out / f"{f}.bin")
    wi = np.clip(np.round(w - BOX_LO).astype(int), 0, np.array(BOX) - 1); gap = ndi.distance_transform_edt(~brain)[tuple(wi.T)]
    print("Fiber points more than 2 mm outside the brain: %.1f%%" % (100 * (gap > 2).mean()))

    step("5/5 Head, eyes and MRI slices")
    half = vol[::2, ::2, ::2]; from skimage.filters import threshold_otsu
    skin = threshold_otsu(ndi.gaussian_filter(half, 1)); low = max(-68, float(np.floor(BOX_LO[2] + np.argmax((vol > skin * 0.45).mean((0, 1)) > 0.02))) + 4)
    hp, hn, ht = head_surface(half > skin * 0.45, grid @ np.diag([2, 2, 2, 1]), low); write_head(out, hp, hn, ht)
    eyes, clear = eye_centers(vol, BOX_LO, bend); apart = float(np.linalg.norm(eyes[0] - eyes[1])); nasion = bend(NASION)[0]
    print("Eyes %.0f mm apart (likeness %.2f)" % (apart, clear))
    sure = clear > 0.75 and 52 < apart < 80
    if not sure:
        print("Warning: the eyes were not clear (is the face removed or cut off?). The size over the camera is a rough guess; use the Size slider.")
        eyes = bend(EYES); apart = float(np.linalg.norm(eyes[0] - eyes[1]))
    scale = SCALE * float(np.linalg.norm(EYES[0] - EYES[1])) / apart  # the tracker works with a standard-size face
    g = np.where(ndi.binary_fill_holes(ndi.binary_closing(brain, iterations=2)), np.clip(flat * 175, 1, 255), 0).astype("u1")
    where = np.argwhere(g); lo, hi = where.min(0), where.max(0) + 1; g = g[tuple(slice(x, y) for x, y in zip(lo, hi))]
    g.transpose(2, 1, 0).tofile(out / "t1.bin")
    b = V[:len(cv) + len(parts["cerebellum"][0])]; span = np.ptp(cv, axis=0)
    if (b < CUT_LO).any() or (b > CUT_HI).any():
        print("Note: %.2f%% of the brain surface lies outside the area the app can draw." % (100 * np.mean(np.any((b < CUT_LO) | (b > CUT_HI), axis=1))))
    print("Brain %.0f mm wide, %.0f mm long" % (span[0], span[1]))
    meta.update(regions=regions, sections=sections, t1=dict(shape=g.shape, origin=(BOX_LO + lo).tolist(), step=1.0),
                person=dict(name=a.name, eyes=eyes.round(1).tolist(), nasion=nasion.round(1).tolist(), scale=round(scale, 5), eyesFound=bool(sure),
                            width=round(float(span[0])), length=round(float(span[1])), volume=int(brain.sum() / 1000)))
    json.dump(meta, open(out / "meta.json", "w"))


def go_offline():
    """Restarts this script inside a sandbox without networking, then makes sure that worked."""
    if os.environ.get("BM_OFFLINE") != "1":
        os.execve("/usr/bin/sandbox-exec", ["sandbox-exec", "-p", "(version 1)(allow default)(deny network*)", sys.executable, *sys.argv], {**os.environ, "BM_OFFLINE": "1"})
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("192.0.2.1", 9))  # a reserved test address; nothing is sent
    except PermissionError:
        return
    except OSError:
        pass
    finally:
        s.close()
    stop("networking could not be blocked, so the scan was not opened.")


if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent)); go_offline(); main()
