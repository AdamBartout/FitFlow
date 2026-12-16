"""The stylist chat: retrieve (vector search over the closet and style notes),
augment (profile, event, weather), generate (Gemini), then check with FitFlow's rules."""
from __future__ import annotations

import datetime as dt
import re

from bson import ObjectId

from . import ai, stylist, weather as W
from .db import db, vector_search
from .knowledge import STYLE_NOTES

WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]


def item_text(it: dict) -> str:
    parts = [it.get("name"), it.get("color"), it.get("secondary_color"), it.get("pattern"), it.get("material"),
             it.get("type"), f"({it.get('category')})", it.get("brand"), " ".join(it.get("seasons") or []), it.get("notes")]
    if it.get("waterproof"):
        parts.append("waterproof")
    return " ".join(str(p) for p in parts if p)


def public_item(it: dict) -> dict:
    keys = ["name", "category", "type", "color", "secondary_color", "pattern", "material", "material_confidence",
            "formality", "brand", "size", "notes", "favorite", "status", "waterproof", "seasons", "ai"]
    out = {k: it.get(k) for k in keys}
    out["id"] = str(it["_id"])
    out["image_url"] = f"/images/{it['photo_id']}" if it.get("photo_id") else None
    return out


def seed_style_notes() -> None:
    model = ai.embed_model_name()
    coll = db().style_notes
    if coll.count_documents({"embedding_model": model}) == len(STYLE_NOTES):
        return
    coll.delete_many({})
    vectors, used = ai.embed_many([f"{title}. {text}" for title, text in STYLE_NOTES])  # one request, not 27
    for (title, text), vec in zip(STYLE_NOTES, vectors):
        coll.insert_one({"title": title, "text": text, "embedding": vec, "embedding_model": used})


def reembed_items_if_needed() -> int:
    """If the embedding model changed (e.g. a Gemini key was added), re-embed so vectors are comparable."""
    model = ai.embed_model_name()
    n = 0
    stale = list(db().items.find({"embedding_model": {"$ne": model}}))
    for i in range(0, len(stale), 50):
        chunk = stale[i:i + 50]
        vectors, used = ai.embed_many([item_text(it) for it in chunk])
        for it, vec in zip(chunk, vectors):
            db().items.update_one({"_id": it["_id"]}, {"$set": {"embedding": vec, "embedding_model": used}})
            n += 1
    return n


def parse_when(text: str, now: dt.datetime) -> dt.datetime | None:
    t = text.lower()
    if "tomorrow" in t:
        d = now.date() + dt.timedelta(days=1)
    elif "today" in t or "tonight" in t:
        d = now.date()
    else:
        d = None
        for i, name in enumerate(WEEKDAYS):
            if re.search(rf"\b{name}\b", t):
                ahead = (i - now.weekday()) % 7 or 7
                d = now.date() + dt.timedelta(days=ahead)
                break
        if d is None:
            m = re.search(r"\b(\d{4}-\d{2}-\d{2})\b", t)
            d = dt.date.fromisoformat(m.group(1)) if m else None
    if d is None:
        return None
    hour = 18 if re.search(r"tonight|evening|dinner", t) else 12
    m = re.search(r"\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b", t)
    if m:
        hour = int(m.group(1)) % 12 + (12 if m.group(3) == "pm" else 0)
    return dt.datetime.combine(d, dt.time(hour, 0))


def parse_place(text: str) -> str | None:
    m = re.search(r"\b(?:in|at|to)\s+([A-Z][a-zA-Z]+(?:[ -][A-Z][a-zA-Z]+)*)", text)
    return m.group(1) if m else None


def find_event(user_id, text: str, now: dt.datetime) -> dict | None:
    words = {w for w in re.findall(r"[a-z]{4,}", text.lower())} - {"what", "should", "wear", "outfit", "with", "this", "that", "next", "have", "going"}
    best, best_hits = None, 0
    for ev in db().events.find({"user_id": user_id, "start": {"$gte": now - dt.timedelta(hours=12), "$lte": now + dt.timedelta(days=30)}}):
        hits = len(words & set(re.findall(r"[a-z]{4,}", ev["title"].lower())))
        if hits > best_hits:
            best, best_hits = ev, hits
    return best


def _expand(ids: list[str], by_id: dict) -> list[dict]:
    return [public_item(by_id[i]) for i in ids if i in by_id]


def swap_pieces(last: dict, cats: set[str], items: list[dict], code: str, weather: dict | None, prefs: dict) -> dict | None:
    """Story 50: replace one piece, keep the rest."""
    by_id = {str(i["_id"]): i for i in items}
    current = [by_id[i] for i in last.get("item_ids", []) if i in by_id]
    if not current:
        return None
    keep = [i for i in current if i["category"] not in cats]
    new = list(keep)
    for cat in cats:
        old_ids = {str(i["_id"]) for i in current if i["category"] == cat}
        options = [i for i in stylist.wearable(items) if i["category"] == cat and str(i["_id"]) not in old_ids]
        if not options:
            continue
        best = max(options, key=lambda o: stylist.check_outfit(keep + [o], code, weather, prefs)["score"])
        new.append(best)
    if {str(i["_id"]) for i in new} == {str(i["_id"]) for i in current}:
        return None
    chk = stylist.check_outfit(new, code, weather, prefs)
    return {"name": last.get("name", "Updated look"), "item_ids": [str(i["_id"]) for i in new],
            "accessory_ids": last.get("accessory_ids", []), "why": chk["why"] or ["Same look with the piece you wanted changed."],
            "warnings": chk["warnings"], "score": chk["score"]}


def answer(user: dict, message: str, conversation_id: str | None = None, event_id: str | None = None,
           now: dt.datetime | None = None) -> dict:
    now = now or dt.datetime.now()
    uid = user["_id"]
    prefs = user.get("prefs", {})
    chats = db().chats
    convo = chats.find_one({"_id": ObjectId(conversation_id), "user_id": uid}) if conversation_id else None
    ctx = (convo or {}).get("context", {})

    event = db().events.find_one({"_id": ObjectId(event_id), "user_id": uid}) if event_id else find_event(uid, message, now)
    code = stylist.guess_dress_code(message) or (event or {}).get("dress_code") or ctx.get("dress_code") or prefs.get("default_dress_code", "casual")
    when = (event or {}).get("start") or parse_when(message, now) or (dt.datetime.fromisoformat(ctx["when"]) if ctx.get("when") else now)
    home = user.get("profile", {})
    place = (event or {}).get("location") or parse_place(message) or ctx.get("place")
    wx = None
    if prefs.get("use_weather", True):
        if place:
            wx = W.forecast(place, when)
        elif home.get("lat") is not None or home.get("city"):
            place = home.get("city")
            wx = W.forecast(place, when, home.get("lat"), home.get("lon"))

    items = list(db().items.find({"user_id": uid, "status": {"$ne": "archived"}}))
    by_id = {str(i["_id"]): i for i in items}
    recent = {iid for o in db().outfits.find({"user_id": uid, "worn_at": {"$gte": now - dt.timedelta(days=14)}}) for iid in o.get("item_ids", [])}

    qvec = ai.embed_text(f"{message} {code}", is_query=True)
    hits = vector_search("items", qvec, k=20, filt={"user_id": uid, "status": "clean"})
    notes = vector_search("style_notes", qvec, k=4)

    adj = stylist.parse_adjustments(message)
    if adj["accessories"] is not None:
        prefs = {**prefs, "accessories": adj["accessories"]}
    last = (convo or {}).get("last_outfits") or []

    outfits, reply, used_ai = [], None, "offline"
    if last and adj["swap"]:
        swapped = swap_pieces(last[0], adj["swap"], items, code, wx, prefs)
        if swapped:
            outfits = [swapped]
            reply = "Here's the same look with the " + " and ".join(sorted(adj["swap"])) + " swapped."
    if not outfits:
        context = {
            "today": now.date().isoformat(), "dress_code": code,
            "event": {k: (event or {}).get(k) for k in ("title", "start", "location", "dress_code", "notes")} if event else None,
            "weather": wx,
            "profile": {k: user.get("profile", {}).get(k) for k in ("styles", "modesty", "notes", "sizes")},
            "settings": {k: prefs.get(k) for k in ("accessories", "accessory_types", "favorite_colors", "avoid_colors",
                                                   "priority", "use_weather", "use_color", "color_mode", "use_trends",
                                                   "temp_unit", "speed_unit", "time_format", "length_unit")},
            "closet": [public_item(h) | {"match": round(h["score"], 3)} for h in hits]
                      + [public_item(i) for i in stylist.wearable(items) if str(i["_id"]) not in {str(h["_id"]) for h in hits}][:20],
            "style_notes": [n["text"] for n in notes],
            "previous_outfits": last[:1],
            "adjustment": {"dressier_by": adj["shift"]} if adj["shift"] else None,
        }
        history = [{"role": m["role"], "text": m["text"]} for m in (convo or {}).get("messages", [])]
        g = ai.chat(context, history, message) if items else None
        if g:
            for o in g.get("outfits", [])[:3]:
                ids = [i for i in o.get("item_ids", []) if i in by_id and by_id[i]["category"] != "accessory"]
                accs = [i for i in (o.get("accessory_ids") or []) if i in by_id] if prefs.get("accessories", True) else []
                if not ids:
                    continue
                chk = stylist.check_outfit([by_id[i] for i in ids], code, wx, prefs)
                outfits.append({"name": o.get("name") or "Outfit", "item_ids": ids, "accessory_ids": accs,
                                "why": (o.get("why") or []) + [w for w in chk["why"] if w not in (o.get("why") or [])][:2],
                                "warnings": chk["warnings"], "score": chk["score"]})
            if outfits:
                reply, used_ai, code = g.get("reply"), g.get("ai", "gemini"), g.get("dress_code") or code
        if not outfits:
            built = stylist.build_outfits(items, code, wx, prefs, n=3, recent_ids=recent, shift=adj["shift"])
            outfits = built["outfits"]
    missing = stylist.missing_suggestions(
        {c: [i for i in stylist.wearable(items) if i["category"] == c] for c in stylist.CATEGORIES}, code, wx, prefs)

    if not reply:
        what = f"“{event['title']}”" if event else "that"
        if outfits:
            reply = f"For {what} ({code}), here {'is' if len(outfits) == 1 else 'are'} {len(outfits)} outfit{'s' if len(outfits) > 1 else ''} from your closet."
        elif not items:
            reply = "Your closet is empty so far. Add a few photos of tops, bottoms and shoes, and I'll build outfits from them."
        else:
            reply = f"I couldn't complete an outfit for {what} ({code}) from what's clean right now."
        if wx:
            reply += " " + W.describe(wx, prefs)
        if missing:
            reply += " You're missing: " + ", ".join(m["suggestion"] for m in missing) + "; I added a few places to look."
    if adj["shift"] and not (last and adj["swap"]):
        reply = ("Dressed it up. " if adj["shift"] > 0 else "Dressed it down. ") + reply

    for o in outfits:
        o["items"] = _expand(o["item_ids"], by_id)
        o["accessories"] = _expand(o.get("accessory_ids", []), by_id)

    msg_user = {"role": "user", "text": message, "ts": now}
    msg_bot = {"role": "assistant", "text": reply, "ts": now, "outfits": outfits, "missing": missing, "weather": wx}
    new_ctx = {"dress_code": code, "when": when.isoformat() if isinstance(when, dt.datetime) else None, "place": place}
    if convo:
        chats.update_one({"_id": convo["_id"]}, {"$push": {"messages": {"$each": [msg_user, msg_bot]}},
                                                 "$set": {"updated_at": now, "last_outfits": outfits, "context": new_ctx}})
        cid = convo["_id"]
    else:
        cid = chats.insert_one({"user_id": uid, "title": message[:60], "messages": [msg_user, msg_bot], "created_at": now,
                                "updated_at": now, "last_outfits": outfits, "context": new_ctx}).inserted_id
    return {"conversation_id": str(cid), "reply": reply, "outfits": outfits, "missing": missing, "weather": wx,
            "dress_code": code, "event": {"id": str(event["_id"]), "title": event["title"]} if event else None,
            "style_notes_used": [n["title"] for n in notes], "ai": used_ai}
