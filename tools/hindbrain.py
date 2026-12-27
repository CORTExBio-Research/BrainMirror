"""Brainstem and cerebellum masks and the areas fibers are traced from, shared by trace.py and build_data.py."""
import numpy as np
from brainlib import largest, load, names, tissue, vox

LO, HI = np.array([-64, -100, -72]), np.array([64, 24, 32])  # mm box, 1 mm grid


# Locus coeruleus: mean position at six levels in 44 adults, Keren and others, NeuroImage 47 (2009), Table 1, MNI mm. Drawn 2.5 mm wide (German 1988).
LC = {"L": [(-2.5, -36.3, -18), (-3.1, -36.7, -21), (-3.7, -37.0, -24), (-4.7, -37.3, -27), (-5.5, -37.8, -30), (-6.9, -38.6, -33)],
      "R": [(4.1, -36.2, -18), (4.6, -36.6, -21), (5.2, -36.9, -24), (5.8, -37.2, -27), (6.4, -37.7, -30), (7.6, -38.5, -33)]}
# Vagus nerve: a drawing, not data. Rough path from the side of the medulla, through the jugular foramen and down toward the neck.
VAGUS = {s: [(k * x, y, z) for x, y, z in ((7, -45, -57), (11, -43, -56), (17, -41, -55), (22, -39, -57), (25, -37, -62), (26, -35, -68), (26, -34, -74))] for s, k in (("L", -1), ("R", 1))}


def line_distance(pts, line):
    """Distance (mm) from each point to a chain of straight pieces."""
    d = np.full(len(pts), 1e9); q = np.array(line, float)
    for a, b in zip(q[:-1], q[1:]):
        t = np.clip((pts - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1); d = np.minimum(d, np.linalg.norm(pts - a - t[:, None] * (b - a), axis=1))
    return d


def tube(line, radius, step=0.5):
    """A rounded tube around the chain as a fine volume, with its affine."""
    q = np.array(line, float); lo = q.min(0) - radius - 2; n = np.ceil((q.max(0) + radius + 2 - lo) / step).astype(int); aff = np.diag([step, step, step, 1.0]); aff[:3, 3] = lo
    return (line_distance(np.indices(n).reshape(3, -1).T * step + lo, line) <= radius).reshape(n), aff


def sample(vol, aff, pts):
    i = np.round(vox(aff, pts)).astype(int); ok = ((i >= 0) & (i < vol.shape)).all(1)
    out = np.zeros(len(pts), int); out[ok] = vol[tuple(i[ok].T)]; return out


def masks():
    """1 mm volumes: stem, cerebellum (True/False), and their affine."""
    shape = tuple(HI - LO + 1); pts = np.indices(shape).reshape(3, -1).T + LO; x, y, z = pts.T
    seg, sa = tissue(); s = sample(seg, sa, pts); c, ca = load("CerebrA"); c = c.astype(int); of = [k for k, n in names("CerebrA").items() if "Brainstem" in n]; f = np.isin(sample(c, ca, pts), of)
    # The atlas's brainstem is cut off above the bottom of the MRI; below that the MRI's own tissue continues down the medulla.
    stem = np.where(z > -46, (f | (s == 2)) & (s != 3), (s > 0) & (s != 3) & (np.abs(x) < 15) & (y < -24) & (y > -58))
    aff = np.eye(4); aff[:3, 3] = LO
    return largest(stem.reshape(shape)), (s == 3).reshape(shape), aff


def seeds():
    """Areas on the same grid where trace.py starts fibers, and the deep structures they may lead to."""
    stem, cer, aff = masks(); pts = np.indices(stem.shape).reshape(3, -1).T + LO; c, ca = load("CerebrA"); lab = sample(c.astype(int), ca, pts); cn = names("CerebrA")
    pick = lambda *w: np.isin(lab, [k for k, n in cn.items() if n.split("_", 1)[1] in w])
    tho, ta = load("THOMAS"); nuclei = np.isin(sample(tho.astype(int), ta, pts), [k for k, n in names("THOMAS").items() if not n.startswith("MTT")])
    lc = np.minimum(line_distance(pts, LC["L"]), line_distance(pts, LC["R"])) <= 2; out = dict(stem=stem, cerebellum=cer)
    for n, m in (("lc", lc), ("thalamus", pick("Thalamus") | nuclei), ("deep", pick("Thalamus", "Caudate", "Putamen", "Pallidum", "Hippocampus", "Amygdala", "Accumbens_Area"))):
        out[n] = m.reshape(stem.shape)
    return out, aff


if __name__ == "__main__":
    for n, m in seeds()[0].items():
        q = np.argwhere(m) + LO; print(n, int(m.sum()), "mm3", q.min(0), q.max(0))
