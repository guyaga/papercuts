#!/usr/bin/env python3
"""Burned-in captions in the paper style: each caption chunk becomes a torn-paper label PNG.

    python captions.py --project project.json

Reads build/timing.json (caption chunks with start/end), writes build/captions/cap_XX.png plus
build/captions/captions.json for assemble.mjs. Hebrew and Arabic are laid out right to left
(python-bidi), so the words read in the right order even without a complex-text layout engine.

project.json "captions": { "on": true, "font": "path/to/font.ttf", "size": 46,
                           "paper": "#F3EEE3", "ink": "#151515", "position": "bottom" }
Needs: pip install pillow python-bidi
"""
import argparse
import json
import math
import random
import sys
from pathlib import Path

try:
    from PIL import Image, ImageDraw, ImageFilter, ImageFont
except ImportError:
    sys.exit("Pillow is missing. Run: pip install pillow python-bidi")

SKILL = Path(__file__).resolve().parent.parent
RTL = ("he", "ar", "fa", "ur", "yi")


def visual(text, lang):
    if not lang.lower().startswith(RTL):
        return text
    try:
        from bidi.algorithm import get_display
    except ImportError:
        try:
            from bidi import get_display  # python-bidi >= 0.5
        except ImportError:
            sys.exit("python-bidi is missing (needed for right-to-left captions). Run: pip install python-bidi")
    return get_display(text)


def hexrgb(h, a=255):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)) + (a,)


def torn_strip(w, h, rnd):
    """Polygon of a paper strip with ragged torn top and bottom edges and slightly uneven ends."""
    pts = []
    step = 7
    x = 0
    while x <= w:
        pts.append((x, rnd.uniform(0, 5)))
        x += step
    pts.append((w + rnd.uniform(-2, 3), h * 0.5))
    x = w
    while x >= 0:
        pts.append((x, h - rnd.uniform(0, 6)))
        x -= step
    pts.append((rnd.uniform(-3, 2), h * 0.5))
    return pts


def label(text, lang, W, H, cfg, seed):
    rnd = random.Random(seed)
    font_path = cfg.get("font") or str(SKILL / "assets" / "fonts" / "SecularOne-Regular.ttf")
    size = int(cfg.get("size") or round(H * 0.064))
    font = ImageFont.truetype(font_path, size)
    text = text.strip().rstrip(",.;:׃").strip()  # captions drop trailing commas and full stops
    vis = visual(text, lang)
    l, t, r, b = font.getbbox(vis)
    tw, th = r - l, b - t
    padx, pady = int(size * 0.55), int(size * 0.38)
    sw, shh = tw + 2 * padx, th + 2 * pady
    # the strip, with a soft drop shadow, on its own layer so it can be rotated a touch
    layer = Image.new("RGBA", (sw + 40, shh + 40), (0, 0, 0, 0))
    poly = [(x + 20, y + 20) for x, y in torn_strip(sw, shh, rnd)]
    shadow = Image.new("RGBA", layer.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).polygon([(x + 3, y + 5) for x, y in poly], fill=(0, 0, 0, 90))
    shadow = shadow.filter(ImageFilter.GaussianBlur(4))
    layer = Image.alpha_composite(layer, shadow)
    paper = Image.new("RGBA", layer.size, (0, 0, 0, 0))
    ImageDraw.Draw(paper).polygon(poly, fill=hexrgb(cfg.get("paper", "#F3EEE3")))
    # paper grain
    grain = Image.effect_noise(layer.size, 18).convert("L").point(lambda v: 255 - (255 - v) // 6)
    mask = paper.split()[3]
    tex = Image.merge("RGBA", (*Image.merge("RGB", [grain] * 3).split(), mask))
    paper = Image.composite(Image.blend(paper, tex, 0.12), paper, mask)
    layer = Image.alpha_composite(layer, paper)
    # a scrap of masking tape on one corner
    if rnd.random() < 0.7:
        tape = Image.new("RGBA", (int(size * 1.3), int(size * 0.45)), (226, 208, 160, 170))
        tape = tape.rotate(rnd.choice([-28, 25]), expand=True)
        tx = 6 if rnd.random() < 0.5 else layer.size[0] - tape.size[0] - 6
        layer.alpha_composite(tape, (tx, 4))
    d = ImageDraw.Draw(layer)
    d.text((20 + padx - l, 20 + pady - t), vis, font=font, fill=hexrgb(cfg.get("ink", "#151515")))
    layer = layer.rotate(rnd.uniform(-1.6, 1.6), resample=Image.BICUBIC, expand=True)
    canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    x = (W - layer.size[0]) // 2 + rnd.randint(-6, 6)
    y = int(H * (0.08 if cfg.get("position") == "top" else 0.86)) - layer.size[1] // 2 + rnd.randint(-3, 3)
    if layer.size[0] > W * 0.94:
        sys.exit(f"caption too wide for the frame: '{text}'. Lower captions.maxChars or captions.size.")
    canvas.alpha_composite(layer, (max(0, x), max(0, y)))
    return canvas


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--project", required=True)
    a = ap.parse_args()
    proj_path = Path(a.project).resolve()
    proj = json.loads(proj_path.read_text(encoding="utf-8"))
    out = proj_path.parent / proj.get("outDir", "build")
    timing = json.loads((out / "timing.json").read_text(encoding="utf-8"))
    cfg = proj.get("captions") or {}
    lang = proj.get("lang", "en")
    W, H = (720, 1280) if proj.get("aspect") == "9:16" else (1280, 720)
    cap_dir = out / "captions"
    cap_dir.mkdir(parents=True, exist_ok=True)
    items = []
    for i, c in enumerate(timing["captions"]):
        png = cap_dir / f"cap_{i:02d}.png"
        label(c["text"], lang, W, H, cfg, seed=1000 + i).save(png)
        items.append({"file": str(png), "start": c["start"], "end": c["end"], "text": c["text"]})
    (cap_dir / "captions.json").write_text(json.dumps(items, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"captions: {len(items)} labels -> {cap_dir}")


if __name__ == "__main__":
    main()
