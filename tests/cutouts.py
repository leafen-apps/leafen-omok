"""Cuts the stones out of the first screen's paintings, so that the wood under
them can be changed: python3 tests/cutouts.py (needs Pillow and numpy).
Run it again when a painting, or its twin without stones, changes. BARE is the
one of ui/light.js: where the twin lies in the painting."""
import json, pathlib, re
import numpy as np
from PIL import Image, ImageFilter

art = pathlib.Path(__file__).parent.parent / "ui/art"
bare = re.search(r"const BARE = \{.*?\n(.*?)\n\};", (art.parent / "light.js").read_text(), re.S).group(1)
for name, box in re.findall(r'"(home[\w-]*)": (\[[^\]]*\])', bare):
    x, y, w, h = json.loads(box)
    scene = Image.open(art / f"{name}.webp").convert("RGB"); W, H = scene.size
    at = (round(x * W), round(y * H)); twin = Image.open(art / f"{name.replace('home', 'bare')}.webp").convert("RGB").resize((round(w * W), round(h * H)), Image.LANCZOS)
    part = scene.crop((*at, at[0] + twin.width, at[1] + twin.height))
    a, b = np.asarray(part, float), np.asarray(twin, float)
    apart = np.abs(a - b).sum(2); solid = Image.fromarray(np.uint8(np.clip((apart - 60) / 60, 0, 1) * 255)).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    # Only what stands apart as a whole counts: grain and seams of the twin don't.
    alpha = np.minimum(np.asarray(solid, float), np.asarray(solid.filter(ImageFilter.MedianFilter(5)), float))
    # A shadow is told by the wood still seen in it: only its dark goes along.
    share = (a / np.maximum(b, 1)).mean(2); shadow = (share > .34) & (share < 1) & (np.ptp(a, axis=2) > .42 * a.max(2))
    a[shadow] = (34, 16, 6); alpha = np.where(shadow, np.clip(1 - share, 0, 1) * 255 * (apart > 24), alpha)
    out = np.dstack([a, alpha]).astype(np.uint8)
    Image.fromarray(out, "RGBA").save(art / f"{name.replace('home', 'stones')}.webp", quality=88, method=6)
    print(name, twin.size, (art / f"{name.replace('home', 'stones')}.webp").stat().st_size)
