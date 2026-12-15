"""Builds the sharing covers from the hangar artwork.

    python tools/make_cover.py

Writes public/assets/og-cover.jpg (1200x630, link previews) and
public/assets/showcase-cover.webp (1600x900, gallery listings). Needs Pillow
and the Segoe UI fonts that ship with Windows; pass --fonts DIR elsewhere.
"""
import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "public/assets/cover-hangar.webp"
TEXT = (243, 247, 251)
MUTED = (207, 224, 240)
ACCENT = (115, 247, 192)


def cover(size, fonts, title_size, tagline, tagline_size, badge=None):
    width, height = size
    art = Image.open(SOURCE).convert("RGB")
    scale = width / art.width
    art = art.resize((width, round(art.height * scale)), Image.LANCZOS)
    top = (art.height - height) // 2
    image = art.crop((0, top, width, top + height))

    # Darken the left side so the words read over the hangar wall.
    shade = Image.new("L", size, 0)
    ImageDraw.Draw(shade).rectangle((0, 0, int(width * 0.55), height), fill=150)
    shade = shade.filter(ImageFilter.GaussianBlur(width * 0.08))
    image = Image.composite(Image.new("RGB", size, (5, 11, 20)), image, shade)

    draw = ImageDraw.Draw(image)
    left = round(width * 0.06)
    bold = ImageFont.truetype(str(fonts / "segoeuib.ttf"), title_size)
    regular = ImageFont.truetype(str(fonts / "segoeui.ttf"), tagline_size)
    small = ImageFont.truetype(str(fonts / "segoeuib.ttf"), round(tagline_size * 0.62))

    y = round(height * 0.24)
    draw.text((left, y), "LAST LOOP", font=bold, fill=TEXT)
    y += round(title_size * 1.12)
    for line in tagline:
        draw.text((left, y), line, font=regular, fill=MUTED)
        y += round(tagline_size * 1.3)
    if badge:
        y += round(tagline_size * 0.7)
        pad_x, pad_y = round(tagline_size * 0.6), round(tagline_size * 0.35)
        box = draw.textbbox((0, 0), badge, font=small)
        w, h = box[2] - box[0], box[3] - box[1]
        draw.rounded_rectangle((left, y, left + w + pad_x * 2, y + h + pad_y * 2 + 4), radius=8, outline=ACCENT, width=3)
        draw.text((left + pad_x, y + pad_y - box[1]), badge, font=small, fill=ACCENT)
    return image


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--fonts", default="C:/Windows/Fonts", type=Path)
    fonts = parser.parse_args().fonts

    og = cover((1200, 630), fonts, 132, ["Fly legendary rockets", "all the way to orbit."], 46, "PLAY FREE · EN / ES")
    og.save(ROOT / "public/assets/og-cover.jpg", quality=86, optimize=True, progressive=True)

    showcase = cover(
        (1600, 900), fonts, 150, ["Ten legendary rockets. One orbit.", "AI Mission Control on the radio."], 48,
        "KEYBOARD · TOUCH · GAMEPAD",
    )
    showcase.save(ROOT / "public/assets/showcase-cover.webp", quality=84, method=6)


if __name__ == "__main__":
    main()
