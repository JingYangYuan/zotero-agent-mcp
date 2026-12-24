#!/usr/bin/env python3
"""Generate icon sets for the unified Zotero-Agent-Zotero plugin.

Outputs (plugin/icons/):
  icon-96.png, icon-48.png   — unified add-on list icon (left half Zotero-Agent, right half Agent-Zotero)
  addon-split.svg            — vector source of the split-half unified icon
  prefs-64.png, prefs-32.png — Zotero-Agent settings sidebar icon (pure red "Z")
  icon.svg                   — vector source for the Zotero-Agent icon
"""

import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "plugin", "icons")

RED = (204, 41, 54, 255)   # #cc2936 Zotero accent
WHITE = (255, 255, 255, 255)
SS = 8                     # supersample factor


def rounded_mask(size, radius_ratio, ss=SS):
    s = size * ss
    mask = Image.new("L", (s, s), 0)
    d = ImageDraw.Draw(mask)
    r = int(s * radius_ratio)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=r, fill=255)
    return mask


def draw_z_icon_hi(size):
    s = size * SS
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    r = int(s * 0.22)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=r, fill=RED)

    def P(x, y):
        return (x * s, y * s)

    top = [P(0.235, 0.325), P(0.765, 0.325), P(0.765, 0.425), P(0.235, 0.425)]
    diag = [P(0.655, 0.425), P(0.765, 0.425), P(0.345, 0.575), P(0.235, 0.575)]
    bottom = [P(0.235, 0.575), P(0.765, 0.575), P(0.765, 0.675), P(0.235, 0.675)]
    for poly in (top, diag, bottom):
        d.polygon(poly, fill=WHITE)

    if size >= 48:
        rr = 0.052 * s
        d.line([(0.705 * s, 0.795 * s), (0.800 * s, 0.725 * s)], fill=WHITE, width=max(1, int(0.020 * s)))
        for cx, cy in [(0.700, 0.800), (0.800, 0.720), (0.790, 0.875)]:
            x0, y0 = cx * s, cy * s
            d.ellipse([x0 - rr, y0 - rr, x0 + rr, y0 + rr], fill=WHITE)

    mask = rounded_mask(size, 0.22)
    out = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def draw_a_icon_hi(size):
    s = size * SS
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    r = int(s * 0.22)
    border = max(SS, int(s * 0.068))
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=r, fill=WHITE, outline=RED, width=border)

    def P(x, y):
        return (x * s, y * s)

    shift_x = -0.025 if size >= 48 else 0.0
    left_leg = [P(0.245 + shift_x, 0.720), P(0.455 + shift_x, 0.255), P(0.545 + shift_x, 0.255), P(0.355 + shift_x, 0.720)]
    right_leg = [P(0.455 + shift_x, 0.255), P(0.545 + shift_x, 0.255), P(0.755 + shift_x, 0.720), P(0.645 + shift_x, 0.720)]
    crossbar = [P(0.345 + shift_x, 0.515), P(0.655 + shift_x, 0.515), P(0.680 + shift_x, 0.600), P(0.320 + shift_x, 0.600)]
    for poly in (left_leg, right_leg, crossbar):
        d.polygon(poly, fill=RED)

    if size >= 48:
        rr_halo = 0.068 * s
        rr = 0.049 * s
        pts = [(0.705, 0.790), (0.800, 0.715), (0.792, 0.865)]
        for cx, cy in pts:
            x0, y0 = cx * s, cy * s
            d.ellipse([x0 - rr_halo, y0 - rr_halo, x0 + rr_halo, y0 + rr_halo], fill=WHITE)
        d.line([(0.705 * s, 0.790 * s), (0.800 * s, 0.715 * s)], fill=RED, width=max(1, int(0.020 * s)))
        d.line([(0.705 * s, 0.790 * s), (0.792 * s, 0.865 * s)], fill=RED, width=max(1, int(0.018 * s)))
        for cx, cy in pts:
            x0, y0 = cx * s, cy * s
            d.ellipse([x0 - rr, y0 - rr, x0 + rr, y0 + rr], fill=RED)

    mask = rounded_mask(size, 0.22)
    out = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def draw_z_icon(size):
    return draw_z_icon_hi(size).resize((size, size), Image.LANCZOS)


def draw_split_icon(size):
    s = size * SS
    half = s // 2
    z_hi = draw_z_icon_hi(size)
    a_hi = draw_a_icon_hi(size)

    merged = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    merged.paste(z_hi.crop((0, 0, half, s)), (0, 0))
    merged.paste(a_hi.crop((half, 0, s, s)), (half, 0))

    mask = rounded_mask(size, 0.22)
    out = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    out.paste(merged, (0, 0), mask)
    return out.resize((size, size), Image.LANCZOS)


def main():
    os.makedirs(OUT, exist_ok=True)
    for size, name in [(96, "icon-96.png"), (48, "icon-48.png")]:
        draw_split_icon(size).save(os.path.join(OUT, name))
        print("wrote split", name, size)

    for size, name in [(64, "prefs-64.png"), (32, "prefs-32.png")]:
        draw_z_icon(size).save(os.path.join(OUT, name))
        print("wrote z-prefs", name, size)

    z_svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96">
  <rect width="96" height="96" rx="21" fill="#cc2936"/>
  <g fill="#ffffff">
    <polygon points="22.6,31.2 73.4,31.2 73.4,40.8 22.6,40.8"/>
    <polygon points="62.9,40.8 73.4,40.8 33.1,55.2 22.6,55.2"/>
    <polygon points="22.6,55.2 73.4,55.2 73.4,64.8 22.6,64.8"/>
    <circle cx="67.8" cy="78.6" r="5.3"/>
    <circle cx="78.6" cy="71.1" r="5.3"/>
    <circle cx="76.5" cy="87.0" r="5.3"/>
  </g>
  <path d="M70 76.8 L76.5 72.6" stroke="#ffffff" stroke-width="2.1"/>
</svg>
"""
    with open(os.path.join(OUT, "icon.svg"), "w", encoding="utf-8") as fh:
        fh.write(z_svg)
    print("wrote icon.svg")

    split_svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96">
  <defs>
    <clipPath id="clip-left">
      <rect x="0" y="0" width="48" height="96"/>
    </clipPath>
    <clipPath id="clip-right">
      <rect x="48" y="0" width="48" height="96"/>
    </clipPath>
  </defs>
  <!-- Left half: Zotero-Agent (solid #cc2936 + white Z) -->
  <g clip-path="url(#clip-left)">
    <rect width="96" height="96" rx="21" fill="#cc2936"/>
    <g fill="#ffffff">
      <polygon points="22.6,31.2 73.4,31.2 73.4,40.8 22.6,40.8"/>
      <polygon points="62.9,40.8 73.4,40.8 33.1,55.2 22.6,55.2"/>
      <polygon points="22.6,55.2 73.4,55.2 73.4,64.8 22.6,64.8"/>
    </g>
  </g>
  <!-- Right half: Agent-Zotero (white + #cc2936 border + A + node cluster) -->
  <g clip-path="url(#clip-right)">
    <rect x="3.25" y="3.25" width="89.5" height="89.5" rx="19" fill="#ffffff" stroke="#cc2936" stroke-width="6.5"/>
    <g fill="#cc2936">
      <polygon points="21.1,69.1 41.3,24.5 49.9,24.5 31.7,69.1"/>
      <polygon points="41.3,24.5 49.9,24.5 70.1,69.1 59.5,69.1"/>
      <polygon points="30.7,49.4 60.5,49.4 62.9,57.6 28.3,57.6"/>
    </g>
    <g>
      <circle cx="67.7" cy="75.8" r="6.5" fill="#ffffff"/>
      <circle cx="76.8" cy="68.6" r="6.5" fill="#ffffff"/>
      <circle cx="76.0" cy="83.0" r="6.5" fill="#ffffff"/>
      <path d="M67.7 75.8 L76.8 68.6 M67.7 75.8 L76.0 83.0" stroke="#cc2936" stroke-width="2.0" stroke-linecap="round"/>
      <circle cx="67.7" cy="75.8" r="4.7" fill="#cc2936"/>
      <circle cx="76.8" cy="68.6" r="4.7" fill="#cc2936"/>
      <circle cx="76.0" cy="83.0" r="4.7" fill="#cc2936"/>
    </g>
  </g>
</svg>
"""
    with open(os.path.join(OUT, "addon-split.svg"), "w", encoding="utf-8") as fh:
        fh.write(split_svg)
    print("wrote addon-split.svg")


if __name__ == "__main__":
    main()
