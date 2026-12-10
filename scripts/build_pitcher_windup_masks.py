"""Build recolour masks for the mound pitcher windup frames.

Run with a Python that has numpy + Pillow (on oracle-main: /opt/agy-memory-venv/bin/python).
Input:  assets/img/sprites/pitcher_windup_{0..4}.webp (white pinstripe uniform, navy trim)
Output: assets/img/sprites/pitcher_windup_{0..4}_mask.webp
  R = jersey/cap shade (multiplied by the team primary colour at runtime)
  G = trim shade (socks, undershirt, belt, visor; multiplied by the secondary colour)
  A = 255 where either applies
Small isolated light/navy blobs (< 60 px: eyes, shoe logos, the ball) are left out;
the ball held in the release frame (3) touches the sleeve, so its box is cleared explicitly.
"""
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image

SPRITES = Path(__file__).resolve().parent.parent / "assets/img/sprites"
BALL_BOXES = {3: (28, 48, 60, 82)}  # y0, y1, x0, x1


def components(mask):
    h, w = mask.shape
    lab = np.zeros((h, w), int)
    sizes, n = {}, 0
    for y in range(h):
        for x in range(w):
            if mask[y, x] and not lab[y, x]:
                n += 1
                q, lab[y, x], c = deque([(y, x)]), n, 0
                while q:
                    a, b = q.popleft()
                    c += 1
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        yy, xx = a + dy, b + dx
                        if 0 <= yy < h and 0 <= xx < w and mask[yy, xx] and not lab[yy, xx]:
                            lab[yy, xx] = n
                            q.append((yy, xx))
                sizes[n] = c
    return lab, sizes


for k in range(5):
    im = np.array(Image.open(SPRITES / f"pitcher_windup_{k}.webp").convert("RGBA")).astype(int)
    r, g, b, a = im[..., 0], im[..., 1], im[..., 2], im[..., 3]
    hi, lo = np.maximum(np.maximum(r, g), b), np.minimum(np.minimum(r, g), b)
    lum = (r + g + b) / 3
    opaque = a > 0
    light = opaque & (hi - lo < 38) & (lum > 118)
    navy = opaque & (b > r + 12) & (lum < 110)
    lab, sizes = components(light | navy)
    keep = np.zeros_like(opaque)
    for i, c in sizes.items():
        if c >= 60:
            keep |= lab == i
    body, trim = light & keep, navy & keep
    out = np.zeros((*body.shape, 4), np.uint8)
    out[..., 0] = np.where(body, np.clip(lum, 0, 255), 0)
    out[..., 1] = np.where(trim, np.clip(lum * 2.2, 0, 255), 0)
    out[..., 3] = np.where(body | trim, 255, 0)
    if k in BALL_BOXES:
        y0, y1, x0, x1 = BALL_BOXES[k]
        out[y0:y1, x0:x1] = 0
    Image.fromarray(out, "RGBA").save(SPRITES / f"pitcher_windup_{k}_mask.webp", lossless=True)
    print(k, "body", int(body.sum()), "trim", int(trim.sum()))
