"""Shared helpers for normal-map atlases (used by frames.py, slice.py, bg.py).
Normals are stored 0..1 encoded (n*0.5+0.5), OpenGL convention (green = up)."""
import numpy as np
from PIL import Image

FLAT = np.array([0.5, 0.5, 1.0], np.float32)

def load(path, size=None):
    try: im = Image.open(path).convert('RGB')
    except FileNotFoundError: return None
    if size and im.size != size: im = im.resize(size, Image.BILINEAR)
    return np.asarray(im).astype(np.float32) / 255

def _rs(ch, nw, nh): return np.asarray(Image.fromarray(ch.astype(np.float32), 'F').resize((nw, nh), Image.BOX))

def down(n01, al, nw, nh):
    """alpha-weighted box downscale of a normal crop, renormalised; returns 0..1 encoded (nh,nw,3)"""
    if n01 is None: return np.tile(FLAT, (nh, nw, 1))
    v = n01 * 2 - 1; out = np.dstack([_rs(v[..., i] * al, nw, nh) for i in range(3)])
    out /= np.linalg.norm(out, axis=-1, keepdims=True) + 1e-6
    out[out[..., 2] < 0.1] = np.array([0, 0, 1.0])  # nothing sampled: face the viewer
    return out * 0.5 + 0.5

def outline(nimg, keep_in, ring):
    """give the 1px outline ring an outward-facing normal (half towards the viewer)"""
    k = keep_in.astype(np.float32); p = np.pad(k, 1)
    gx = p[1:-1, 2:] - p[1:-1, :-2]; gy = p[2:, 1:-1] - p[:-2, 1:-1]
    v = np.dstack([-gx, gy, np.full_like(gx, 0.9)]); v /= np.linalg.norm(v, axis=-1, keepdims=True)
    nimg[ring] = v[ring] * 0.5 + 0.5
    return nimg

def to_rgba(n01, keep):
    return np.dstack([(np.clip(n01, 0, 1) * 255).astype(np.uint8), (keep * 255).astype(np.uint8)])
