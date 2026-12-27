"""Scalp surface of the ICBM 152 MRI template, used to check that the brain fits the viewer's head."""
import os
from pathlib import Path
import numpy as np
from brainlib import head_surface, load, write_head

OUT = Path(os.environ.get("OUT", Path(__file__).resolve().parent.parent / "public/data"))
v, aff = load("human.T1W")
p, n, t = head_surface(v[::4, ::4, ::4].astype(np.float32) > 45, aff @ np.diag([4, 4, 4, 1]), -68)
write_head(OUT, p, n, t)
up = p[p[:, 2] > -20]
b = np.fromfile(OUT / "mesh_pos.bin", "<f4").reshape(-1, 3)
print(len(p), "vertices")
for name, q in (("head ", up), ("brain", b)):
    print(name, "width %.0f  length %.0f  top z %.0f  front %.0f back %.0f" % (np.ptp(q[:, 0]), np.ptp(q[:, 1]), q[:, 2].max(), q[:, 1].max(), q[:, 1].min()))
