"""Generates the IronLog app icon (a simple brass barbell mark on a dark
graphite background) at the sizes iOS/PWA need. Run with:
    python3 scripts/generate_icons.py
Only needed if you want to redesign the icon later — the PNGs are already
committed under icons/.
"""
from PIL import Image, ImageDraw

BG = (20, 22, 26, 255)        # --bg dark
BRASS = (201, 148, 47, 255)   # --brass
BRASS_HI = (232, 186, 105, 255)

OUT_DIR = "icons"
SIZES = {"icon-180.png": 180, "icon-192.png": 192, "icon-512.png": 512}


def draw_barbell(size):
    img = Image.new("RGBA", (size, size), BG)
    d = ImageDraw.Draw(img)

    cx, cy = size / 2, size / 2
    bar_h = size * 0.075
    bar_half_len = size * 0.30
    plate_w = size * 0.10
    plate_h = size * 0.46
    plate_r = size * 0.03

    # center bar
    d.rounded_rectangle(
        [cx - bar_half_len, cy - bar_h / 2, cx + bar_half_len, cy + bar_h / 2],
        radius=bar_h / 2, fill=BRASS_HI,
    )

    # plates (two per side, like a loaded barbell)
    for side in (-1, 1):
        outer_x = cx + side * bar_half_len
        for i, (w, h) in enumerate([(plate_w * 1.15, plate_h), (plate_w, plate_h * 0.72)]):
            offset = side * (i * plate_w * 1.05)
            x = outer_x + offset
            d.rounded_rectangle(
                [x - w / 2, cy - h / 2, x + w / 2, cy + h / 2],
                radius=plate_r, fill=BRASS,
            )

    return img


import os
os.makedirs(OUT_DIR, exist_ok=True)
for filename, size in SIZES.items():
    img = draw_barbell(size)
    img.save(os.path.join(OUT_DIR, filename))
    print(f"wrote {OUT_DIR}/{filename} ({size}x{size})")
