"""Weather from Open-Meteo (free, no key). Stories 25, 44, 64-65."""
from __future__ import annotations

import datetime as dt
from functools import lru_cache

import httpx

GEO = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST = "https://api.open-meteo.com/v1/forecast"

CODES = {0: "clear", 1: "mostly clear", 2: "partly cloudy", 3: "overcast", 45: "fog", 48: "fog",
         51: "light drizzle", 53: "drizzle", 55: "heavy drizzle", 61: "light rain", 63: "rain", 65: "heavy rain",
         66: "freezing rain", 67: "freezing rain", 71: "light snow", 73: "snow", 75: "heavy snow", 77: "snow grains",
         80: "showers", 81: "showers", 82: "heavy showers", 85: "snow showers", 86: "snow showers",
         95: "thunderstorm", 96: "thunderstorm with hail", 99: "thunderstorm with hail"}


@lru_cache(maxsize=256)
def geocode(place: str) -> dict | None:
    r = httpx.get(GEO, params={"name": place.split(",")[0].strip(), "count": 1, "language": "en"}, timeout=8)
    r.raise_for_status()
    res = (r.json().get("results") or [None])[0]
    if not res:
        return None
    return {"name": f"{res['name']}, {res.get('admin1') or res.get('country', '')}".strip(", "),
            "lat": res["latitude"], "lon": res["longitude"]}


_CACHE: dict[tuple, tuple[float, dict | None]] = {}
_TTL = 30 * 60  # forecasts change slowly; reuse them for 30 minutes


def forecast(place: str | None, when: dt.datetime | dt.date | None = None,
             lat: float | None = None, lon: float | None = None) -> dict | None:
    import time

    hour = when.hour if isinstance(when, dt.datetime) else None
    day = (when.date() if isinstance(when, dt.datetime) else when) or dt.date.today()
    key = ((place or "").lower(), round(lat, 2) if lat is not None else None, round(lon, 2) if lon is not None else None, day, hour)
    hit = _CACHE.get(key)
    if hit and time.time() - hit[0] < _TTL:
        return dict(hit[1]) if hit[1] else None
    out = _forecast(place, when, lat, lon)
    if out is not None:
        if len(_CACHE) > 500:
            _CACHE.clear()
        _CACHE[key] = (time.time(), out)
    return out


_cached_forecast = forecast  # kept for tests, which replace `forecast` with stubs


def _forecast(place: str | None, when: dt.datetime | dt.date | None = None,
              lat: float | None = None, lon: float | None = None) -> dict | None:
    """Daily summary (and the hour of the event when a time is given). None if unknown or beyond 16 days.
    Coordinates (from the phone's location) are used directly; otherwise the place name is looked up."""
    try:
        if lat is not None and lon is not None:
            loc = {"name": place or "Your location", "lat": lat, "lon": lon}
        else:
            loc = geocode(place) if place else None
        if not loc:
            return None
        day = (when.date() if isinstance(when, dt.datetime) else when) or dt.date.today()
        if (day - dt.date.today()).days > 15 or (dt.date.today() - day).days > 2:
            return None
        r = httpx.get(FORECAST, params={
            "latitude": loc["lat"], "longitude": loc["lon"], "timezone": "auto",
            "start_date": day.isoformat(), "end_date": day.isoformat(),
            "daily": "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code,wind_speed_10m_max,uv_index_max",
            "hourly": "temperature_2m,precipitation_probability,relative_humidity_2m",
        }, timeout=8)
        r.raise_for_status()
        j = r.json()
        d = j["daily"]
        code = d["weather_code"][0]
        out = {
            "place": loc["name"], "date": day.isoformat(),
            "temp_max_c": d["temperature_2m_max"][0], "temp_min_c": d["temperature_2m_min"][0],
            "precip_prob": d["precipitation_probability_max"][0] or 0, "wind_kmh": d["wind_speed_10m_max"][0],
            "uv": d["uv_index_max"][0], "summary": CODES.get(code, "mixed"),
        }
        out["sunny"] = code <= 1 and (out["uv"] or 0) >= 6
        if isinstance(when, dt.datetime):
            h = when.hour
            out["temp_at_event_c"] = j["hourly"]["temperature_2m"][h]
            out["humidity"] = j["hourly"]["relative_humidity_2m"][h]
            out["temp_max_c"] = max(out["temp_at_event_c"], out["temp_min_c"])
        return out
    except Exception:
        return None


def describe(w: dict | None, prefs: dict | None = None) -> str:
    from . import units as U

    if not w:
        return "Weather unavailable for that place or date."
    return (f"{w['place']} on {w['date']}: {w['summary']}, {U.temp_range(w['temp_min_c'], w['temp_max_c'], prefs)}, "
            f"{w['precip_prob']}% chance of rain, wind up to {U.speed(w['wind_kmh'], prefs)}.")
