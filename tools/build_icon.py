"""Draw the app's icon, the logo's clock at 06:00 on the UI's blue, into the shell's ``.ico``.

Needs Pillow. The icon is committed, so run this only to change it.
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

ICON = Path(__file__).resolve().parents[1] / "desktop" / "src-tauri" / "icons" / "icon.ico"
SIZES = (16, 24, 32, 48, 64, 128, 256)
SIZE = 1024
BLUE = "#2563eb"  # --color-stamp
WHITE = "#ffffff"
# The clock of the logo (ui/src/components/Logo.tsx) in its 20-unit box, scaled to the icon.
SCALE = 30
CENTRE = SIZE // 2


def unit(value: float) -> int:
    """Return a length of the logo's box in the icon's pixels."""
    return round(value * SCALE)


def hand(draw: ImageDraw.ImageDraw, to_y: float, width: float) -> None:
    """Draw a hand from the centre straight up or down to `to_y` of the logo's box."""
    end = CENTRE + unit(to_y - 10)
    half = unit(width) // 2
    top, bottom = sorted((CENTRE, end))
    draw.rounded_rectangle((CENTRE - half, top - half, CENTRE + half, bottom + half), half, WHITE)


def draw_icon() -> Image.Image:
    """Return the icon: a white clock at 06:00, both hands in one line, on a blue square."""
    image = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((0, 0, SIZE - 1, SIZE - 1), radius=200, fill=BLUE)
    radius, ring = unit(8.1), unit(3.8)
    outer = radius + ring // 2
    draw.ellipse(
        (CENTRE - outer, CENTRE - outer, CENTRE + outer, CENTRE + outer),
        outline=WHITE,
        width=ring,
    )
    hand(draw, 5.6, 2)
    hand(draw, 13, 2.8)
    dot = unit(1.7)
    draw.ellipse((CENTRE - dot, CENTRE - dot, CENTRE + dot, CENTRE + dot), fill=WHITE)
    return image


def main() -> int:
    ICON.parent.mkdir(parents=True, exist_ok=True)
    draw_icon().save(ICON, sizes=[(size, size) for size in SIZES])
    print(f"Wrote {ICON}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
