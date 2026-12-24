#!/usr/bin/env python3
"""Pack Poly Haven (CC0) scans into the game's surface textures.

Usage: python3 scripts/build-surfaces.py <folder of 1k JPGs>

Each surface becomes two WebP files in public/textures/:
  <name>.webp    colour with ambient occlusion baked in, balanced to a common
                 mean brightness so the game's tints work on any of them
  <name>-n.webp  R,G = tangent-space normal (OpenGL), B = height

The input folder holds <asset>_diff.jpg, _nor_gl.jpg, _disp.jpg and _ao.jpg,
downloaded from https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

# name: (asset, output size, colour kept, mean linear brightness)
SURFACES = {
    "floor": ("cobblestone_05", 1024, 0.6, 0.24),
    "wall": ("castle_wall_slates", 1024, 0.6, 0.25),
    "rock": ("rock_face_03", 1024, 0.7, 0.23),
    "path": ("cobblestone_floor_08", 1024, 0.8, 0.27),
    "block": ("medieval_blocks_03", 1024, 0.5, 0.26),
    "grass": ("leafy_grass", 1024, 1.0, 0.22),
    "roof": ("roof_slates_02", 1024, 0.35, 0.22),
    "wood": ("brown_planks_03", 1024, 0.6, 0.24),
}
source = Path(sys.argv[1])
target = Path(__file__).resolve().parent.parent / "public" / "textures"
target.mkdir(parents=True, exist_ok=True)


def load(asset, kind, size, mode):
    image = Image.open(source / f"{asset}_{kind}.jpg")
    if mode == "L" and image.mode not in ("L", "RGB"):
        image = image.point(lambda v: v / 256).convert("L")
    return np.asarray(image.convert(mode).resize((size, size), Image.LANCZOS), np.float32) / 255


for name, (asset, size, chroma, mean) in SURFACES.items():
    colour = load(asset, "diff", size, "RGB") ** 2.2
    grey = colour @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    colour = grey[..., None] + (colour - grey[..., None]) * chroma
    colour *= load(asset, "ao", size, "L")[..., None] ** 0.9
    if name == "grass":  # the scan is a dry autumn lawn; move it to early summer
        colour *= np.array([0.66, 1.0, 0.62], np.float32)
    colour *= mean / (colour @ np.array([0.2126, 0.7152, 0.0722], np.float32)).mean()
    out = (np.clip(colour, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(out).save(target / f"{name}.webp", quality=80, method=6)
    normal = load(asset, "nor_gl", size, "RGB")
    height = load(asset, "disp", size, "L")
    low, high = np.percentile(height, (1, 99))
    normal[..., 2] = np.clip((height - low) / max(high - low, 1e-3), 0, 1)
    Image.fromarray((normal * 255 + 0.5).astype(np.uint8)).save(target / f"{name}-n.webp", quality=82, method=6)
    print(name, *(f"{(target / f'{name}{s}.webp').stat().st_size // 1024} KB" for s in ("", "-n")))
