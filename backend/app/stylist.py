"""FitFlow's own matching rules: formality, color, weather, materials, laundry,
accessories and comfort. They build outfits when no AI key is set, and they
check every outfit Gemini suggests so results stay consistent."""
from __future__ import annotations

import itertools
import re
from urllib.parse import quote_plus

from . import colors as C
from . import units as U

CATEGORIES = ["top", "bottom", "dress", "outerwear", "shoes", "accessory"]

FORMALITY_BY_TYPE = {
    "t-shirt": 1, "tank top": 1, "hoodie": 1, "sweatshirt": 1, "polo": 2, "sweater": 2, "cardigan": 2,
    "shirt": 3, "button-down": 3, "blouse": 3, "turtleneck": 3, "blazer": 4, "suit jacket": 5,
    "shorts": 1, "joggers": 1, "leggings": 1, "jeans": 2, "chinos": 3, "skirt": 3, "trousers": 4, "dress pants": 4,
    "sandals": 1, "running shoes": 1, "sneakers": 2, "boots": 3, "loafers": 4, "heels": 4, "oxfords": 5,
    "dress": 3, "gown": 5, "jacket": 2, "coat": 3, "raincoat": 2, "puffer": 1,
}
DRESS_CODES = {
    "athletic": (0, 1.8), "casual": (1, 2.6), "smart casual": (2, 3.4),
    "business casual": (2.6, 3.8), "semi-formal": (3.4, 4.6), "formal": (4.2, 5),
}
OCCASION_CODES = {
    "interview": "business casual", "wedding": "semi-formal", "gala": "formal", "funeral": "semi-formal",
    "date": "smart casual", "dinner": "smart casual", "party": "smart casual", "presentation": "business casual",
    "meeting": "business casual", "office": "business casual", "work": "business casual", "class": "casual",
    "school": "casual", "brunch": "casual", "gym": "athletic", "workout": "athletic", "run": "athletic",
    "hike": "athletic", "game": "casual", "concert": "casual", "conference": "business casual",
}
BREATHABLE = {"cotton", "linen", "silk", "rayon", "bamboo"}
WARM = {"wool", "cashmere", "fleece", "down", "flannel", "corduroy"}
RAIN_BAD = {"suede", "leather", "silk", "canvas"}
OPEN_SHOES = {"sandals", "heels"}


def formality(item: dict) -> float:
    if item.get("formality"):
        return float(item["formality"])
    t = (item.get("type") or "").lower()
    return float(FORMALITY_BY_TYPE.get(t, 2))


def guess_dress_code(text: str) -> str | None:
    t = text.lower()
    for code in sorted(DRESS_CODES, key=len, reverse=True):
        if code in t:
            return code
    for word, code in OCCASION_CODES.items():
        if re.search(rf"\b{word}", t):
            return code
    if re.search(r"\b(dressy|elegant|fancy)\b", t):
        return "semi-formal"
    return None


def wearable(items: list[dict]) -> list[dict]:
    """Story 39: dirty, in-laundry, unavailable and archived items are skipped."""
    return [i for i in items if i.get("status", "clean") == "clean"]


def _weather_notes(outfit: list[dict], weather: dict | None, prefs: dict) -> tuple[float, list[str], list[str]]:
    if not weather or not prefs.get("use_weather", True):
        return 0.0, [], []
    score, why, warn = 0.0, [], []
    t = weather.get("temp_max_c")
    rain = (weather.get("precip_prob") or 0) >= 50
    hot, cold = t is not None and t >= 26, t is not None and t <= 12
    use_fabric = prefs.get("use_fabric", True)
    for it in outfit:
        m = (it.get("material") or "").lower()
        name = it.get("name") or it.get("type") or it.get("category")
        if use_fabric and hot and m in WARM:
            score -= 0.4
            warn.append(f"{name} is {m}, which may feel too warm at {U.temp(t, prefs)}; a cotton or linen piece breathes better.")
        if use_fabric and hot and m in BREATHABLE:
            score += 0.15
            why.append(f"{name} is {m}, a breathable choice for {U.temp(t, prefs)}.")
        if use_fabric and rain and m in RAIN_BAD:
            score -= 0.4
            warn.append(f"Rain is likely; {m} on the {name} can stain or get damaged. Pick a water-friendly option if you can.")
        if rain and (it.get("type") or "").lower() in OPEN_SHOES:
            score -= 0.3
            warn.append(f"Rain is likely; {name} will leave your feet wet.")
        if hot and prefs.get("use_color_heat", True) and it.get("color") in C.DARK and weather.get("sunny"):
            warn.append(f"Dark {it.get('color')} absorbs more heat in direct sun; a lighter color stays cooler.")
    has_outer = any(i["category"] == "outerwear" for i in outfit)
    if cold and not has_outer:
        score -= 0.5
        warn.append(f"It will be about {U.temp(t, prefs)}; add a jacket or warm layer.")
    if cold and has_outer:
        why.append(f"The outer layer keeps you warm at {U.temp(t, prefs)} and can come off indoors.")
    if rain and any(i.get("waterproof") for i in outfit):
        score += 0.4
        why.append("The waterproof layer keeps you dry with rain likely.")
    if rain and not any(i.get("waterproof") for i in outfit):
        score -= 0.3
        warn.append(f"{weather.get('precip_prob')}% chance of rain and nothing waterproof in this outfit; bring an umbrella or rain jacket.")
    return score, why, warn


def score_outfit(outfit: list[dict], target: tuple[float, float], weather: dict | None, prefs: dict, recent_ids: set[str]) -> dict:
    lo, hi = target
    main = [i for i in outfit if i["category"] != "accessory"]
    avg = sum(formality(i) for i in main) / max(len(main), 1)
    fit = 1.0 if lo <= avg <= hi else max(0.0, 1 - min(abs(avg - lo), abs(avg - hi)) / 2)
    why, warn = [], []
    if fit >= 1:
        why.append(f"The pieces match the dress code (formality {avg:.1f} of 5).")
    else:
        warn.append("This is " + ("dressier" if avg > hi else "more casual") + " than the dress code; it may stand out.")
    color_score, cwhy, cwarn = (1.0, [], [])
    if prefs.get("use_color", True):
        color_score, cwhy, cwarn = C.harmony([i.get("color") for i in main])
        if prefs.get("color_mode", "gentle") == "gentle":
            color_score = 0.5 + color_score / 2
        why += cwhy
        warn += cwarn
    w_score, wwhy, wwarn = _weather_notes(outfit, weather, prefs)
    why += wwhy
    warn += wwarn
    loved, avoided = set(prefs.get("favorite_colors", [])), set(prefs.get("avoid_colors", []))
    bonus = 0.1 * sum(1 for i in outfit if i.get("favorite"))
    bonus += 0.1 * sum(1 for i in outfit if i.get("color") in loved)
    bonus -= 0.3 * sum(1 for i in outfit if i.get("color") in avoided)
    bonus -= 0.15 * sum(1 for i in outfit if str(i["_id"]) in recent_ids)
    comfort = prefs.get("priority", "balance")
    if comfort == "comfort":
        bonus -= 0.08 * sum(1 for i in main if formality(i) >= 4)
    elif comfort == "appearance":
        bonus += 0.05 * color_score
    total = fit * 1.5 + color_score + w_score + bonus
    return {"score": round(total, 3), "why": why, "warnings": warn}


def missing_suggestions(by_cat: dict[str, list], code: str, weather: dict | None, prefs: dict) -> list[dict]:
    """Stories 76-77: say what is missing, and only then suggest shopping."""
    out = []
    lo, hi = DRESS_CODES.get(code, (1, 3))
    want_shoes = "loafers" if lo >= 3 else ("running shoes" if hi < 2 else "white sneakers")
    want_top = "button-down shirt" if lo >= 2.6 else ("performance t-shirt" if hi < 2 else "plain t-shirt")
    want_bottom = "tailored trousers" if lo >= 3 else ("joggers" if hi < 2 else "dark jeans")
    if not by_cat.get("top") and not by_cat.get("dress"):
        out.append({"slot": "top", "suggestion": want_top})
    if not by_cat.get("bottom") and not by_cat.get("dress"):
        out.append({"slot": "bottom", "suggestion": want_bottom})
    if not by_cat.get("shoes"):
        out.append({"slot": "shoes", "suggestion": want_shoes})
    if weather and weather.get("temp_max_c") is not None and weather["temp_max_c"] <= 12 and not by_cat.get("outerwear"):
        out.append({"slot": "outerwear", "suggestion": "warm jacket"})
    brands = [b for b in prefs.get("brands", ["Zara", "H&M", "Nike", "Adidas"]) if b not in prefs.get("excluded_brands", [])]
    for m in out:
        m["shop_links"] = [{"store": b, "url": shop_url(b, m["suggestion"])} for b in brands[:4]]
    return out


SHOP_SEARCH = {
    "zara": "https://www.zara.com/us/en/search?searchTerm={q}",
    "h&m": "https://www2.hm.com/en_us/search-results.html?q={q}",
    "nike": "https://www.nike.com/w?q={q}",
    "adidas": "https://www.adidas.com/us/search?q={q}",
}


def shop_url(store: str, query: str) -> str:
    tpl = SHOP_SEARCH.get(store.lower(), "https://www.google.com/search?tbm=shop&q=" + quote_plus(store) + "+{q}")
    return tpl.format(q=quote_plus(query))


def build_outfits(items: list[dict], code: str, weather: dict | None, prefs: dict,
                  n: int = 3, recent_ids: set[str] | None = None, exclude_ids: set[str] | None = None,
                  shift: float = 0.0) -> dict:
    recent_ids, exclude_ids = recent_ids or set(), exclude_ids or set()
    pool = [i for i in wearable(items) if str(i["_id"]) not in exclude_ids]
    by_cat = {c: [i for i in pool if i.get("category") == c] for c in CATEGORIES}
    lo, hi = DRESS_CODES.get(code, DRESS_CODES["casual"])
    target = (min(lo + shift, 5), min(hi + shift, 5)) if shift >= 0 else (max(lo + shift, 0), max(hi + shift, 0))
    bases = [(t, b) for t in by_cat["top"] for b in by_cat["bottom"]] + [(d,) for d in by_cat["dress"]]
    shoes = by_cat["shoes"] or [None]
    temp = (weather or {}).get("temp_max_c")
    needs_outer = temp is not None and temp <= 16
    outers = by_cat["outerwear"] if needs_outer and by_cat["outerwear"] else [None]
    candidates = []
    for base, sh, ou in itertools.islice(itertools.product(bases, shoes, outers), 4000):
        outfit = [x for x in (*base, sh, ou) if x]
        s = score_outfit(outfit, target, weather, prefs, recent_ids)
        candidates.append((s["score"], outfit, s))
    candidates.sort(key=lambda c: c[0], reverse=True)
    chosen, used = [], set()
    for score, outfit, s in candidates:
        key = tuple(str(i["_id"]) for i in outfit if i["category"] in ("top", "bottom", "dress"))
        if key in used:
            continue
        if chosen and len(set(key) & set(k for c in chosen for k in c["key"])) == len(key):
            continue
        used.add(key)
        acc = []
        if prefs.get("accessories", True):
            allowed = set(prefs.get("accessory_types") or [])
            options = [a for a in by_cat["accessory"] if not allowed or (a.get("type") or "").lower() in allowed]
            if options:
                best = max(options, key=lambda a: C.harmony([*(i.get("color") for i in outfit), a.get("color")])[0])
                acc = [best]
        chosen.append({"key": key, "items": outfit, "accessories": acc, "score": score, "why": s["why"], "warnings": s["warnings"]})
        if len(chosen) >= n:
            break
    names = ["Closet pick", "Fresh combo", "Alternative"]
    outfits = []
    for idx, c in enumerate(chosen):
        outfits.append({
            "name": names[idx] if idx < len(names) else f"Option {idx + 1}",
            "item_ids": [str(i["_id"]) for i in c["items"]],
            "accessory_ids": [str(a["_id"]) for a in c["accessories"]],
            "why": c["why"] or ["Built from pieces you own."],
            "warnings": c["warnings"],
            "score": c["score"],
        })
    return {"outfits": outfits, "missing": missing_suggestions(by_cat, code, weather, prefs), "dress_code": code}


def check_outfit(outfit_items: list[dict], code: str, weather: dict | None, prefs: dict) -> dict:
    """Run the rules over an outfit someone else (Gemini) chose."""
    target = DRESS_CODES.get(code, DRESS_CODES["casual"])
    return score_outfit([i for i in outfit_items if i["category"] != "accessory"] + [i for i in outfit_items if i["category"] == "accessory"], target, weather, prefs, set())


def parse_adjustments(text: str) -> dict:
    """Stories 18 and 51: 'make it dressier', 'swap the shoes', 'no accessories'."""
    t = text.lower()
    adj = {"shift": 0.0, "swap": set(), "accessories": None}
    if re.search(r"dressier|more formal|more professional|fancier|smarter", t):
        adj["shift"] = 1.0
    if re.search(r"more casual|less formal|relaxed|chill|dress (it )?down", t):
        adj["shift"] = -1.0
    for cat, words in {"shoes": "shoe|sneaker|loafer|boot", "top": "top|shirt|tee|blouse|sweater",
                       "bottom": "bottom|pants|jeans|trousers|skirt|chinos", "outerwear": "jacket|coat|layer"}.items():
        if re.search(rf"(swap|change|replace|different|don'?t like|hate)\b.*\b({words})", t):
            adj["swap"].add(cat)
    if re.search(r"no accessor|without accessor|skip accessor", t):
        adj["accessories"] = False
    if re.search(r"(add|with|include) accessor", t):
        adj["accessories"] = True
    return adj
