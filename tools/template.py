"""Reads the open brain template (ICBM152_adult.1mm.fz, HCP open access data) and the open tract atlas (hcp1065_avg_tracts_trk.zip, CC BY-SA 4.0).

The template lists up to three fiber directions per voxel as numbers 0..320 without saying which direction each number means.
`directions()` works that out from the tract atlas: it averages the course of atlas fibers through the voxels that carry a number.
"""
import gzip, os, struct, zipfile
from pathlib import Path
import numpy as np

SRC = Path(os.environ.get("SOURCES", Path(__file__).resolve().parent.parent / "sources"))
FZ, ZIP = SRC / "ICBM152_adult.1mm.fz", SRC / "hcp1065_avg_tracts_trk.zip"


def matrices(path):
    """MATLAB level 4 matrices of a gzipped file, by name."""
    raw = gzip.decompress(open(path, "rb").read()); kind = {0: "f8", 10: "f4", 20: "i4", 30: "i2", 40: "u2", 50: "u1"}; i, out = 0, {}
    while i + 20 <= len(raw):
        t, r, c, _, n = struct.unpack("<5i", raw[i:i + 20]); name = raw[i + 20:i + 20 + n].rstrip(b"\0").decode("latin1"); i += 20 + n
        d = np.dtype(kind[t - t % 10]); out[name] = np.frombuffer(raw, d, r * c, i); i += r * c * d.itemsize
    return out


def tracts():
    """Yields (name, points in MNI mm, offsets) for each bundle of the atlas."""
    z = zipfile.ZipFile(ZIP)
    for f in sorted(z.namelist()):
        if not f.endswith(".trk.gz"):
            continue
        b = gzip.decompress(z.read(f)); a = np.frombuffer(b, "<i4", offset=1000); x = a.view("<f4"); aff = np.frombuffer(b, "<f4", 16, 440).reshape(4, 4); vs = np.frombuffer(b, "<f4", 3, 12)
        starts, p = [], 0
        while p < len(a):
            starts.append(p); p += 1 + 3 * a[p]
        starts = np.array(starts); n = a[starts]; keep = np.ones(len(a), bool); keep[starts] = False
        pts = x[keep].reshape(-1, 3) / vs - 0.5
        yield f[:-7], pts @ aff[:3, :3].T + aff[:3, 3], np.r_[0, np.cumsum(n)]


def template():
    """dim, quantitative anisotropy (3, z, y, x) scaled to its real values, direction numbers, and the affine to MNI mm."""
    m = matrices(FZ); dim = m["dimension"].astype(int); mask = m["mask"] > 0; qa = np.zeros((3, mask.size), "f4"); ix = np.zeros((3, mask.size), "i2")
    for k in range(3):
        qa[k, mask] = m[f"fa{k}"] * m[f"fa{k}.slope"][0] + m[f"fa{k}.inter"][0]; ix[k, mask] = m[f"index{k}"]
        qa[k, mask] *= m[f"fa{k}"] > 0
    return dim, qa.reshape(3, *dim[::-1]), ix.reshape(3, *dim[::-1]), m["trans"].reshape(4, 4).astype(float)


def directions():
    """Unit vector in MNI space (x right, y front, z up) for each of the 321 direction numbers."""
    cache = SRC / "directions.npy"
    if cache.exists():
        return np.load(cache)
    dim, qa, ix, aff = template(); inv = np.linalg.inv(aff); clear = (qa[0] > np.percentile(qa[0][qa[0] > 0], 50)) & (qa[1] < 0.35 * qa[0]); M = np.zeros((321, 3, 3))
    for name, p, off in tracts():
        t = np.diff(p, axis=0); c = (p[1:] + p[:-1]) / 2; own = np.ones(len(t), bool); own[off[1:-1] - 1] = False; t, c = t[own], c[own]
        q = np.rint(c @ inv[:3, :3].T + inv[:3, 3]).astype(int); ok = ((q >= 0) & (q < dim)).all(1); q, t = q[ok], t[ok]; ok = clear[q[:, 2], q[:, 1], q[:, 0]]; q, t = q[ok], t[ok]
        t = t / np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-6); k = ix[0][q[:, 2], q[:, 1], q[:, 0]]
        for a in range(3):
            for b in range(3):
                M[:, a, b] += np.bincount(k, t[:, a] * t[:, b], 321) / np.sqrt(len(t) + 1)  # large bundles count for less
    d = np.linalg.eigh(M)[1][:, :, 2]; np.save(cache, d); return d


if __name__ == "__main__":
    d = directions(); c = np.abs(d @ d.T); np.fill_diagonal(c, 0); a = np.degrees(np.arccos(c.max(1)))
    print("directions", len(d), "| angle to the nearest other one: min %.1f median %.1f max %.1f" % (a.min(), np.median(a), a.max()))
