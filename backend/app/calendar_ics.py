"""Link a calendar by its iCalendar (ICS) address. Outlook / Microsoft 365 (which
holds Teams meetings), Google Calendar and Apple iCloud can all publish one."""
from __future__ import annotations

import datetime as dt

import httpx
from icalendar import Calendar

from .stylist import guess_dress_code


def fetch(url: str) -> str:
    url = url.strip()
    if url.startswith("webcal://"):
        url = "https://" + url[len("webcal://"):]
    if not url.startswith("https://"):
        raise ValueError("Use the https:// or webcal:// address your calendar app gives you.")
    r = httpx.get(url, timeout=15, follow_redirects=True)
    r.raise_for_status()
    return r.text


def _as_datetime(v) -> tuple[dt.datetime, bool]:
    if isinstance(v, dt.datetime):
        if v.tzinfo:  # store local wall-clock time, like events typed into the app
            v = v.astimezone().replace(tzinfo=None)
        return v, False
    return dt.datetime.combine(v, dt.time(9, 0)), True


def parse(text: str, days_back: int = 30, days_ahead: int = 90) -> list[dict]:
    cal = Calendar.from_ical(text)
    now = dt.datetime.now()
    out = []
    for ev in cal.walk("VEVENT"):
        if not ev.get("dtstart"):
            continue
        start, all_day = _as_datetime(ev.decoded("dtstart"))
        if not (now - dt.timedelta(days=days_back) <= start <= now + dt.timedelta(days=days_ahead)):
            continue
        title = str(ev.get("summary", "Untitled event"))
        desc = str(ev.get("description", ""))
        out.append({
            "external_uid": str(ev.get("uid", f"{title}-{start.isoformat()}")),
            "title": title, "start": start, "all_day": all_day,
            "location": str(ev.get("location", "")) or None,
            "dress_code": guess_dress_code(f"{title} {desc}") or "casual",
            "notes": desc[:500] or None, "source": "ics",
        })
    return out
