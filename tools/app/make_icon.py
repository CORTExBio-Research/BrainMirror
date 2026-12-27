"""Draws the app icon: a head facing the viewer with the template's own fibers glowing inside. Usage: make_icon.py out.png"""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

D = Path(__file__).resolve().parents[2] / "public/data"
S = 2048  # drawn at 2x, saved at 1024
meta = json.loads((D / "meta.json").read_text())
P = np.fromfile(D / "tract_pos.bin", "<i2").reshape(-1, meta["npts"], 3) / 100
M = np.fromfile(D / "tract_meta.bin", "u1").reshape(-1, 4)[:len(P)]


def bezier(pts, n=60):
    """Closed smooth curve through points (Catmull-Rom)."""
    p = np.array(pts, float); out = []
    for i in range(len(p)):
        a, b, c, d = p[i - 1], p[i], p[(i + 1) % len(p)], p[(i + 2) % len(p)]
        t = np.linspace(0, 1, n, endpoint=False)[:, None]
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3))
    return [tuple(q) for q in np.vstack(out)]


sym = lambda half: half + [(S - x, y) for x, y in reversed(half) if x != S / 2]
# rounded-square plate, plum to near-black
m = 200
plate = Image.new("L", (S, S), 0)
ImageDraw.Draw(plate).rounded_rectangle([m, m, S - m, S - m], 370, fill=255)
yy, xx = np.mgrid[0:S, 0:S] / S
glow = np.exp(-(((xx - .5) / .33) ** 2 + ((yy - .42) / .33) ** 2))[..., None]
bg = np.array([44, 14, 62]) * (1 - yy[..., None]) + np.array([16, 6, 30]) * yy[..., None] + glow * np.array([104, 30, 104])
img = Image.fromarray(np.clip(bg, 0, 255).astype("u1"))

# head and shoulders
head = bezier(sym([(1024, 330), (760, 372), (580, 545), (525, 800), (548, 1050), (612, 1290), (770, 1520), (1024, 1610)]))
ears = [bezier([(s(560), 890), (s(475), 880), (s(455), 1000), (s(500), 1160), (s(580), 1190), (s(590), 1000)]) for s in (lambda x: x, lambda x: S - x)]
body = bezier(sym([(1024, 1450), (800, 1470), (795, 1640), (690, 1745), (440, 1830), (300, 1980), (300, 2300), (1024, 2300)]))
shape = Image.new("L", (S, S), 0); d = ImageDraw.Draw(shape)
for poly in (head, *ears, body): d.polygon(poly, fill=255)
shape = shape.filter(ImageFilter.GaussianBlur(5)).point(lambda v: 255 if v > 127 else 0)
inner = shape.filter(ImageFilter.GaussianBlur(26))
rim = ImageChops.multiply(ImageChops.invert(inner).point(lambda v: min(255, int(v * 1.7))), shape)
img = Image.composite(Image.blend(img, Image.new("RGB", (S, S), (20, 8, 40)), .62), img, shape)
img = Image.composite(Image.new("RGB", (S, S), (255, 176, 214)), img, rim)

# fibers seen from the front, colored by direction, brightest first pass blurred for glow
keep = np.where((M[:, 0] == 1) & (np.arange(len(M)) % 14 == 0))[0]
keep = np.r_[keep, np.where((M[:, 0] == 0) & (np.arange(len(M)) % 9 == 0) & (np.abs(P[:, :, 2]).max(1) < 90))[0]]
keep = keep[P[keep][:, :, 2].min(1) > -52]
layer = Image.new("RGB", (S, S)); d = ImageDraw.Draw(layer)
k = 6.5; cx, cy = 1024, 850
for i in keep[np.argsort(P[keep][:, :, 1].mean(1))]:
    q = P[i]; v = np.abs(q[-1] - q[0]); v = np.abs(np.diff(q, axis=0)).sum(0); v = v / v.max()
    c = v[0] * np.array([255, 92, 120]) + v[1] * np.array([80, 240, 190]) + v[2] * np.array([90, 150, 255])
    c = np.clip(c / c.max() * 255 * (.35 + .65 * np.clip((q[:, 1].mean() + 90) / 130, 0, 1)), 0, 255).astype(int)
    d.line([(cx + a * k, cy - (b - 12) * k) for a, _, b in q], fill=tuple(c), width=6)
mask = shape.filter(ImageFilter.MinFilter(9))
glowl = layer.filter(ImageFilter.GaussianBlur(40)).point(lambda v: int(v * .55))
img = Image.composite(ImageChops.screen(img, glowl), img, mask)
img = Image.composite(ImageChops.lighter(img, layer), img, mask)

# viewfinder corners
d = ImageDraw.Draw(img)
a, b, L, w = 345, 345, 200, 38
for sx in (0, 1):
    for sy in (0, 1):
        x, y = (S - a if sx else a), (S - b if sy else b); ex, ey = (-L if sx else L), (-L if sy else L)
        d.line([(x + ex, y), (x, y), (x, y + ey)], fill=(255, 214, 236), width=w, joint="curve")
        for c in ((x + ex, y), (x, y + ey)): d.ellipse([c[0] - w / 2, c[1] - w / 2, c[0] + w / 2, c[1] + w / 2], fill=(255, 214, 236))
out = Image.new("RGBA", (S, S)); out.paste(img, (0, 0), plate)
edge = ImageChops.subtract(plate, plate.filter(ImageFilter.MinFilter(9))); out.paste(Image.new("RGB", (S, S), (190, 120, 190)), (0, 0), edge.point(lambda v: v // 2))
out.putalpha(plate)
out.resize((1024, 1024), Image.LANCZOS).save(sys.argv[1])
