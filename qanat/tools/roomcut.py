"""Cut a painted room to game size: uv run --with pillow --with numpy tools/roomcut.py <raw> <out.png> [--colors 96]
Box-downsample to 512x384, lift saturation a little, snap to a per-room palette (no dither)."""
import sys, numpy as np
from PIL import Image
src, out = sys.argv[1], sys.argv[2]; colors = int(sys.argv[sys.argv.index('--colors') + 1]) if '--colors' in sys.argv else 96
im = Image.open(src).convert('RGB').resize((512, 384), Image.BOX)
a = np.asarray(im).astype(np.float32) / 255
l = a.mean(-1, keepdims=True); a = l + (a - l) * 1.18; a = 0.5 + (a - 0.5) * 1.06
im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
im.quantize(colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert('RGB').save(out)
