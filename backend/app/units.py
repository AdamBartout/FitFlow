"""Show measurements in the units each user picked in Settings. Data is stored metric."""
from __future__ import annotations

import datetime as dt

DEFAULT_UNITS = {"temp_unit": "C", "speed_unit": "kmh", "time_format": "24h", "length_unit": "cm"}


def _u(prefs: dict | None, key: str) -> str:
    return (prefs or {}).get(key) or DEFAULT_UNITS[key]


def temp(c: float, prefs: dict | None = None) -> str:
    if _u(prefs, "temp_unit") == "F":
        return f"{c * 9 / 5 + 32:.0f}°F"
    return f"{c:.0f}°C"


def temp_range(lo: float, hi: float, prefs: dict | None = None) -> str:
    a, b = temp(lo, prefs), temp(hi, prefs)
    return f"{a[:-2]}–{b}"


def speed(kmh: float, prefs: dict | None = None) -> str:
    if _u(prefs, "speed_unit") == "mph":
        return f"{kmh / 1.609344:.0f} mph"
    return f"{kmh:.0f} km/h"


def clock(t: dt.datetime, prefs: dict | None = None) -> str:
    if _u(prefs, "time_format") == "12h":
        return t.strftime("%I:%M %p").lstrip("0")
    return t.strftime("%H:%M")
