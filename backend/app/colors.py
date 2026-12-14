"""Color names, detection from photos, and color-harmony rules (stories 55-63)."""
from __future__ import annotations

import colorsys
import io

# name -> (r, g, b)
PALETTE: dict[str, tuple[int, int, int]] = {
    "black": (20, 20, 22), "white": (245, 245, 242), "gray": (128, 128, 128),
    "charcoal": (60, 63, 68), "navy": (28, 38, 74), "beige": (222, 203, 170),
    "cream": (246, 238, 214), "brown": (110, 74, 48), "tan": (196, 156, 112),
    "olive": (106, 110, 52), "khaki": (189, 176, 130), "denim": (70, 98, 140),
    "red": (196, 40, 46), "burgundy": (110, 26, 44), "orange": (232, 120, 40),
    "yellow": (238, 206, 64), "mustard": (196, 152, 40), "green": (52, 140, 72),
    "teal": (32, 128, 128), "light blue": (150, 190, 228), "blue": (40, 90, 190),
    "purple": (110, 66, 160), "lavender": (190, 170, 220), "pink": (236, 150, 176),
}
NEUTRALS = {"black", "white", "gray", "charcoal", "navy", "beige", "cream", "brown", "tan", "khaki", "denim"}
DARK = {"black", "charcoal", "navy", "burgundy", "brown"}

# Colors that pair well with each color (story 58), beyond neutrals.
PAIRS_WELL = {
    "red": ["navy", "denim", "white", "beige", "black"],
    "burgundy": ["navy", "gray", "cream", "olive", "tan"],
    "orange": ["navy", "denim", "white", "olive"],
    "yellow": ["navy", "gray", "denim", "white"],
    "mustard": ["navy", "denim", "olive", "cream", "brown"],
    "green": ["beige", "white", "navy", "tan", "brown"],
    "olive": ["cream", "white", "navy", "tan", "burgundy", "mustard"],
    "teal": ["beige", "white", "gray", "navy", "mustard"],
    "light blue": ["navy", "beige", "white", "gray", "tan", "khaki"],
    "blue": ["white", "beige", "gray", "tan", "khaki"],
    "purple": ["gray", "white", "black", "denim"],
    "lavender": ["white", "gray", "denim", "navy", "cream"],
    "pink": ["navy", "gray", "white", "denim", "olive"],
}


def nearest_name(rgb: tuple[int, int, int]) -> str:
    r, g, b = rgb
    return min(PALETTE, key=lambda n: (PALETTE[n][0] - r) ** 2 * 0.3 + (PALETTE[n][1] - g) ** 2 * 0.59 + (PALETTE[n][2] - b) ** 2 * 0.11)


def detect_colors(image_bytes: bytes) -> tuple[str, str | None]:
    """Main and secondary color of a photo, ignoring the border (usually background)."""
    from PIL import Image

    img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    w, h = img.size
    img = img.crop((int(w * 0.2), int(h * 0.2), int(w * 0.8), int(h * 0.8))).resize((48, 48))
    counts: dict[str, int] = {}
    raw = img.tobytes()
    for px in zip(raw[0::3], raw[1::3], raw[2::3]):
        name = nearest_name(px)
        counts[name] = counts.get(name, 0) + 1
    ranked = sorted(counts, key=counts.get, reverse=True)
    main = ranked[0]
    second = ranked[1] if len(ranked) > 1 and counts[ranked[1]] > 48 * 48 * 0.12 else None
    return main, second


def hue(name: str) -> float | None:
    if name in NEUTRALS or name not in PALETTE:
        return None
    r, g, b = (c / 255 for c in PALETTE[name])
    return colorsys.rgb_to_hsv(r, g, b)[0] * 360


def relation(a: str, b: str) -> str:
    """neutral | same | analogous | complementary | clash"""
    if a in NEUTRALS or b in NEUTRALS:
        return "neutral"
    if a == b:
        return "same"
    ha, hb = hue(a), hue(b)
    if ha is None or hb is None:
        return "neutral"
    d = abs(ha - hb) % 360
    d = min(d, 360 - d)
    if d <= 45:
        return "analogous"
    if d >= 150:
        return "complementary"
    if b in PAIRS_WELL.get(a, []) or a in PAIRS_WELL.get(b, []):
        return "complementary"
    return "clash"


def harmony(colors: list[str]) -> tuple[float, list[str], list[str]]:
    """Score 0..1, reasons, and clash warnings for a list of garment colors."""
    colors = [c for c in colors if c]
    accents = [c for c in colors if c not in NEUTRALS]
    reasons, clashes = [], []
    score = 1.0
    if not accents:
        reasons.append("All neutrals: calm and easy to wear.")
    elif len(set(accents)) == 1:
        reasons.append(f"One accent color ({accents[0]}) against neutrals keeps the look balanced.")
    for i, a in enumerate(accents):
        for b in accents[i + 1:]:
            rel = relation(a, b)
            if rel == "clash":
                score -= 0.35
                good = ", ".join(PAIRS_WELL.get(a, ["navy", "white", "beige"])[:3])
                clashes.append(f"{a} and {b} may clash; {a} pairs better with {good}.")
            elif rel == "complementary":
                reasons.append(f"{a} and {b} are complementary, so each makes the other stand out.")
            elif rel == "analogous":
                reasons.append(f"{a} and {b} sit next to each other on the color wheel, so they blend smoothly.")
    if len(set(accents)) >= 3:
        score -= 0.25
        clashes.append("Three or more bright colors can feel loud; try swapping one for a neutral.")
    if colors and all(c in DARK for c in colors):
        reasons.append("All dark tones: add one lighter piece if you want more contrast.")
        score -= 0.05
    return max(score, 0.0), reasons, clashes


def pairs_with(color: str) -> list[str]:
    if color in NEUTRALS:
        return ["white", "navy", "beige", "olive", "burgundy", "light blue"]
    return PAIRS_WELL.get(color, ["white", "navy", "beige"])
