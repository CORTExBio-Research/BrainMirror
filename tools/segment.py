"""Finds brain tissue in a T1 scan with the segmentation model that comes with DSI Studio (network/human.t1w.seg5), run here in PyTorch.

Input: a 1 mm volume with axes right, front, up, each a multiple of 16 long. Output: 5 maps, about 0 to 1:
white matter, gray matter, cerebellar cortex, basal ganglia, other. The layout of the model was worked out from its weights and
checked against the template's own segmentation (overlap 0.88 white matter, 0.80 gray matter, 0.82 cerebellum).
"""
import gzip, io
import numpy as np
import scipy.io
import torch
import torch.nn.functional as F
from brainlib import DSI


def segment(vol):
    dev = "mps" if torch.backends.mps.is_available() else "cpu"
    m = scipy.io.loadmat(io.BytesIO(gzip.open(DSI / "network/human.t1w.seg5.net.gz").read()))
    w = iter([torch.from_numpy(np.ascontiguousarray(m[f"tensor{i}"])).to(dev) for i in range(74)])
    v = np.clip(vol / np.percentile(vol[vol > 0], 99.9), 0, 1).astype(np.float32)[::-1, ::-1]  # the model expects left, back, up

    def conv(x):
        k, b, s, o = (next(w) for _ in range(4))
        x = F.conv3d(x, k.T.reshape(b.numel(), x.shape[1], 3, 3, 3), b.reshape(-1), padding=1)
        return F.instance_norm(F.leaky_relu(x, 0.01)) * s.reshape(1, -1, 1, 1, 1) + o.reshape(1, -1, 1, 1, 1)

    with torch.no_grad():
        x, skip = torch.from_numpy(v.transpose(2, 1, 0).copy())[None, None].to(dev), []
        for level in range(5):
            x = conv(conv(x))
            if level < 4:
                skip.append(x); n, c, d, h, w3 = x.shape; x = x.reshape(n, c, d // 2, 2, h // 2, 2, w3 // 2, 2).amax((3, 5, 7))  # 2 x 2 x 2 maximum; older torch lacks max_pool3d on Apple graphics
        for level in range(3, -1, -1):
            x = conv(torch.cat([skip[level], conv(F.interpolate(x, scale_factor=2, mode="nearest"))], 1))
        k, b = next(w), next(w)
        y = F.conv3d(x, k.T.reshape(5, 8, 1, 1, 1), b.reshape(-1))[0].cpu().numpy()
    return y.transpose(0, 3, 2, 1)[:, ::-1, ::-1]
