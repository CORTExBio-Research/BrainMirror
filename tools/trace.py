"""Traces fibers through the open brain template. Plain deterministic streamline tracking, written for this project.

python3 tools/trace.py   writes tracts/{whole,thalamus,stem,cerebellum,lc}.npz (points in 1/100 mm, offsets). About two minutes.
From each random start the path follows, in 1 mm steps, the fiber direction closest to where it is heading, averaged over the eight voxels around it. It stops where
anisotropy falls below a limit or the path would bend too sharply; the limit and the bend differ from fiber to fiber, so that no single setting decides the result.
"""
import os, sys, time
from pathlib import Path
import numpy as np
from numba import njit, prange, set_num_threads
from template import directions, template

OUT = Path(os.environ.get("TRACTS", Path(__file__).resolve().parent.parent / "tracts")); MAXP = 200  # points each way
set_num_threads(int(os.environ.get("THREADS", 4)))


@njit(fastmath=True, inline="always")
def heading(qa, dirs, p, h, lim, out):
    """Direction at p closest to heading h, averaged over the voxels around it. Returns the share of that neighbourhood that has one."""
    x0, y0, z0 = int(np.floor(p[0])), int(np.floor(p[1])), int(np.floor(p[2])); _, nz, ny, nx = qa.shape
    if x0 < 0 or y0 < 0 or z0 < 0 or x0 + 1 >= nx or y0 + 1 >= ny or z0 + 1 >= nz:
        return 0.0
    fx, fy, fz = p[0] - x0, p[1] - y0, p[2] - z0; out[0] = out[1] = out[2] = 0; share = 0.0
    for c in range(8):
        i, j, k = c & 1, (c >> 1) & 1, c >> 2; w = (fx if i else 1 - fx) * (fy if j else 1 - fy) * (fz if k else 1 - fz); best, s, bk = 0.5, 1.0, -1
        for f in range(3):
            if qa[f, z0 + k, y0 + j, x0 + i] < lim:
                break
            d = dirs[f, z0 + k, y0 + j, x0 + i]; a = d[0] * h[0] + d[1] * h[1] + d[2] * h[2]
            if abs(a) > best:
                best, s, bk = abs(a), (1.0 if a > 0 else -1.0), f
        if bk >= 0:
            d = dirs[bk, z0 + k, y0 + j, x0 + i]; share += w
            for a in range(3):
                out[a] += w * s * d[a]
    n = np.sqrt(out[0] ** 2 + out[1] ** 2 + out[2] ** 2)
    if n > 0:
        for a in range(3):
            out[a] /= n
    return share


@njit(parallel=True, fastmath=True)
def run(qa, dirs, seeds, first, lim, bend, step, buf, count):
    for i in prange(len(seeds)):
        h, new, p = np.zeros(3), np.zeros(3), np.zeros(3); z, y, x = int(seeds[i, 2] + .5), int(seeds[i, 1] + .5), int(seeds[i, 0] + .5); count[i] = 0
        if qa[first[i], z, y, x] < lim[i]:
            continue
        for way in range(2):
            for a in range(3):
                p[a] = seeds[i, a]; h[a] = dirs[first[i], z, y, x][a] * (1 if way else -1)
            for n in range(MAXP):
                if heading(qa, dirs, p, h, lim[i], new) < 0.5 or new[0] * h[0] + new[1] * h[1] + new[2] * h[2] < bend[i]:
                    break
                for a in range(3):
                    h[a] = 0.8 * new[a] + 0.2 * h[a]; 
                m = np.sqrt(h[0] ** 2 + h[1] ** 2 + h[2] ** 2)
                for a in range(3):
                    h[a] /= m; p[a] += step * h[a]; buf[i, way, n, a] = p[a]
                count[i] += 1 if way == 0 else 1000


class Tracer:
    def __init__(self):
        self.dim, qa, ix, self.aff = template(); d = directions() * np.sign(np.diag(self.aff)[:3]); self.dirs = d[ix].astype("f4"); self.qa = qa; self.inv = np.linalg.inv(self.aff)
        v = qa[0][qa[0] > 0]; h, e = np.histogram(v, 256); c = (e[1:] + e[:-1]) / 2; w = np.cumsum(h); m = np.cumsum(h * c); b = (m[-1] * w / w[-1] - m) ** 2 / np.maximum(w * (w[-1] - w), 1); self.otsu = float(c[b.argmax()])

    def trace(self, start, n, seed=1, keep=None, shortest=30, longest=200, batch=60000, most=None):
        """start(rng, n) gives n points in MNI mm. keep(first ends, last ends) picks fibers. Returns points in 1/100 mm and offsets."""
        rng = np.random.default_rng(seed); P, L, got = [], [], 0; buf = np.zeros((batch, 2, MAXP, 3), "f4")
        for i in range(0, n, batch):
            s = start(rng, min(batch, n - i)) @ self.inv[:3, :3].T + self.inv[:3, 3]; s = s[((s >= 1) & (s < self.dim - 2)).all(1)]; k = len(s); count = np.zeros(k, "i4")
            first = np.where(rng.random(k) < 0.75, 0, 1); run(self.qa, self.dirs, s, first, self.otsu * rng.uniform(0.45, 0.75, k), np.cos(np.radians(rng.uniform(35, 65, k))), 1.0, buf, count)
            b, f = count % 1000, count // 1000; ln = b + f; ok = np.flatnonzero((ln >= shortest) & (ln <= longest)); b, f = b[ok], f[ok]
            if not len(ok):
                continue
            mm = lambda q: q @ self.aff[:3, :3].T + self.aff[:3, 3]; at = lambda way, c: np.where((c > 0)[:, None], buf[ok, way, np.maximum(c - 1, 0)], s[ok]); e0, e1 = mm(at(0, b)), mm(at(1, f))
            if keep is not None:
                g = keep(e0, e1); ok, b, f = ok[g], b[g], f[g]
            for j, o in enumerate(ok):
                P.append(np.round(mm(np.concatenate([buf[o, 0, :b[j]][::-1], s[o][None], buf[o, 1, :f[j]]])) * 100).astype("<i2")); L.append(b[j] + f[j] + 1)
            got += len(ok)
            if most and got >= most:
                break
        return (np.concatenate(P) if P else np.zeros((0, 3), "<i2")), np.r_[0, np.cumsum(L)].astype("i8")

    def everywhere(self):
        z, y, x = np.nonzero(self.qa[0] > self.otsu * 0.6); q = np.stack([x, y, z], 1).astype("f4")
        return lambda rng, n: (q[rng.integers(len(q), size=n)] + rng.uniform(-.5, .5, (n, 3))) @ self.aff[:3, :3].T + self.aff[:3, 3]


def inside(mask, aff):
    q = np.argwhere(mask); return lambda rng, n: (q[rng.integers(len(q), size=n)] + rng.uniform(-.5, .5, (n, 3))) @ aff[:3, :3].T + aff[:3, 3]


def test(mask, aff):
    inv = np.linalg.inv(aff)
    def f(p):
        i = np.rint(p @ inv[:3, :3].T + inv[:3, 3]).astype(int); ok = ((i >= 0) & (i < mask.shape)).all(1); out = np.zeros(len(p), bool); out[ok] = mask[tuple(i[ok].T)]; return out
    return f


if __name__ == "__main__":
    import hindbrain
    OUT.mkdir(exist_ok=True); T = Tracer(); want = sys.argv[1:] or ["whole", "thalamus", "stem", "cerebellum", "lc"]; M, aff = hindbrain.seeds(); print("limit", round(T.otsu, 4))
    deep = test(M["deep"], aff)
    for w in want:
        t0 = time.time(); m = M.get(w); a = test(m, aff) if m is not None else None
        n, go = dict(whole=(2_400_000, T.everywhere()), thalamus=(1_200_000, None), stem=(3_000_000, None), cerebellum=(40_000_000, None), lc=(4_000_000, None))[w]
        rule = {"stem": lambda p, q: a(p) & deep(q) | a(q) & deep(p), "cerebellum": lambda p, q: a(p) & deep(q) | a(q) & deep(p), "lc": lambda p, q: a(p) | a(q)}.get(w)
        p, off = T.trace(go or inside(m, aff), n, keep=rule, most=dict(whole=520_000, thalamus=400_000).get(w)); np.savez(OUT / f"{w}.npz", p=p, off=off)
        print(w, len(off) - 1, "fibers, mean length %.0f mm, %.0f s" % (np.diff(off).mean() if len(off) > 1 else 0, time.time() - t0), flush=True)
