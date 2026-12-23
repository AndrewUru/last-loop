"""Cuts art/incoming/hud/hud-sheet.png into the pieces of the flight-ring HUD.

Usage: python tools/prepare_hud.py   (needs pillow and numpy)
Each entry is the area of the sheet around one piece and the size the game
wants it at: close to twice its size on screen, so it stays sharp without
shimmering when it is scaled down.
"""
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SHEET = ROOT / "art/incoming/hud/hud-sheet.png"
OUT = ROOT / "public/assets/ui"

# name: (left, top, right, bottom, height in the game)
PIECES = {
    "hud-plate": (425, 83, 666, 217, 68),
    "hud-gauge": (1191, 18, 1295, 277, 240),
    "hud-btn-idle": (55, 296, 308, 555, 160),
    "hud-btn-pressed": (416, 298, 668, 556, 160),
    "hud-btn-ready": (774, 293, 1031, 557, 160),
    "hud-btn-disabled": (1139, 296, 1392, 556, 160),
    "hud-lever": (141, 566, 219, 811, 225),
    "hud-knob-idle": (422, 571, 660, 816, 144),
    "hud-knob-active": (783, 571, 1022, 816, 144),
    "hud-heading": (1183, 618, 1345, 762, 48),
    "hud-beacon": (62, 833, 298, 1072, 180),
    "hud-beacon-missed": (423, 833, 661, 1072, 180),
    "hud-satellite": (731, 839, 1074, 1043, 130),
    "hud-burst": (1135, 813, 1403, 1083, 200),
}
# Speaker holes, cut from inside the radio panel.
GRILLE = (757, 127, 806, 175)


def main():
    sheet = np.array(Image.open(SHEET).convert("RGBA")).astype(float)
    # The generator leaves a faint haze over the "empty" background.
    alpha = sheet[..., 3]
    sheet[..., 3] = np.clip((alpha - 14) / (244 - 14), 0, 1) * 255
    for name, (left, top, right, bottom, height) in PIECES.items():
        piece = sheet[top:bottom, left:right].copy()
        solid = piece[..., 3] > 24
        rows, cols = np.where(solid.any(1))[0], np.where(solid.any(0))[0]
        piece = piece[rows[0]:rows[-1] + 1, cols[0]:cols[-1] + 1]
        if name == "hud-heading":
            # White inside its dark edge, so the game can tint it.
            light = np.clip((piece[..., 1:2] - 60) / 170, 0, 1)
            piece[..., :3] = piece[..., :3] * (1 - light) + 255 * light
        save(name, piece, height)
    left, top, right, bottom = GRILLE
    grille = sheet[top:bottom, left:right].copy()
    grille[..., 3] = np.clip((grille[..., 0] - 60) / 150, 0, 1) * 255
    save("hud-grille", grille, 48)


def save(name, pixels, height):
    # Resize with premultiplied alpha: no dark or light fringes at the edges.
    share = pixels[..., 3:4] / 255
    layers = np.concatenate([pixels[..., :3] * share, pixels[..., 3:4]], axis=2)
    width = round(pixels.shape[1] * height / pixels.shape[0])
    resized = np.stack(
        [np.array(Image.fromarray(layers[..., i].astype(np.float32)).resize((width, height), Image.LANCZOS)) for i in range(4)],
        axis=2,
    )
    a = np.clip(resized[..., 3:4], 0, 255)
    colour = np.where(a > 0, resized[..., :3] * 255 / np.maximum(a, 1), 0)
    image = Image.fromarray(np.concatenate([np.clip(colour, 0, 255), a], axis=2).round().astype(np.uint8), "RGBA")
    image.save(OUT / f"{name}.webp", quality=92, method=6)
    print(name, image.size)


main()
