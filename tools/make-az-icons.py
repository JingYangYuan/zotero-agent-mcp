#!/usr/bin/env python3
"""Generate the Agent-Zotero icon set as the mirror twin of Zotero-Agent.

Style mirrors Zotero-Agent (make-icons.py):
  - Same rounded square geometry (radius_ratio=0.22), flat geometric shapes
  - Same Zotero accent red (#cc2936), 8x supersampled with LANCZOS
  - Inverted sibling look so both plugins sit cleanly side-by-side:
      Zotero-Agent: solid #cc2936 rounded square, white "Z" + bottom-right node cluster
      Agent-Zotero: white rounded square with #cc2936 border, #cc2936 "A" + node cluster

Outputs (plugin/icons/):
  icon-96.png, icon-48.png   — add-on list (manifest icons)
  prefs-64.png, prefs-32.png — settings sidebar (PreferencePanes image)
  icon.svg, icon-16.svg, icon-20.svg — crisp vector icons
"""

import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "plugin", "agent-zotero", "icons")

RED = (204, 41, 54, 255)   # #cc2936 (exact match to Zotero-Agent)
WHITE = (255, 255, 255, 255)
SS = 8


def rounded_mask(size, radius_ratio, ss=SS):
    s = size * ss
    mask = Image.new("L", (s, s), 0)
    d = ImageDraw.Draw(mask)
    r = int(s * radius_ratio)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=r, fill=255)
    return mask


def draw_icon(size):
    s = size * SS
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    r = int(s * 0.22)
    border = max(SS, int(s * 0.068))
    # Crisp white body + Zotero-red border matching Zotero-Agent's exact rounded square
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=r, fill=WHITE, outline=RED, width=border)

    def P(x, y):
        return (x * s, y * s)

    # Geometric flat "A" matching Zotero-Agent's bold "Z" weight and visual center
    shift_x = -0.025 if size >= 48 else 0.0
    left_leg = [P(0.245 + shift_x, 0.720), P(0.455 + shift_x, 0.255), P(0.545 + shift_x, 0.255), P(0.355 + shift_x, 0.720)]
    right_leg = [P(0.455 + shift_x, 0.255), P(0.545 + shift_x, 0.255), P(0.755 + shift_x, 0.720), P(0.645 + shift_x, 0.720)]
    crossbar = [P(0.345 + shift_x, 0.515), P(0.655 + shift_x, 0.515), P(0.680 + shift_x, 0.600), P(0.320 + shift_x, 0.600)]
    for poly in (left_leg, right_leg, crossbar):
        d.polygon(poly, fill=RED)

    # Matching agent-node cluster (three dots + connector) bottom-right
    if size >= 48:
        # Clear tiny white halo behind nodes so they read crisply next to the right leg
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
    return out.resize((size, size), Image.LANCZOS)


def write_svgs():
    icon_96_svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96">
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
</svg>
"""
    small_svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="{w}" height="{w}">
  <rect x="4" y="4" width="88" height="88" rx="19" fill="#ffffff" stroke="#cc2936" stroke-width="8"/>
  <g fill="#cc2936">
    <polygon points="22.5,70 43.2,23 52.8,23 33.8,70"/>
    <polygon points="43.2,23 52.8,23 73.5,70 62.2,70"/>
    <polygon points="32,49.5 64,49.5 66.5,58.5 29.5,58.5"/>
  </g>
</svg>
"""
    with open(os.path.join(OUT, "icon.svg"), "w", encoding="utf-8") as fh:
        fh.write(icon_96_svg)
    with open(os.path.join(OUT, "icon-16.svg"), "w", encoding="utf-8") as fh:
        fh.write(small_svg.format(w=16))
    with open(os.path.join(OUT, "icon-20.svg"), "w", encoding="utf-8") as fh:
        fh.write(small_svg.format(w=20))


def main():
    os.makedirs(OUT, exist_ok=True)
    for size, name in [
        (96, "icon-96.png"),
        (48, "icon-48.png"),
        (64, "prefs-64.png"),
        (32, "prefs-32.png"),
    ]:
        draw_icon(size).save(os.path.join(OUT, name))
        print("wrote", name, size)
    write_svgs()
    print("wrote icon.svg, icon-16.svg, icon-20.svg")


if __name__ == "__main__":
    main()
