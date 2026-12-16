"""FitFlow API (FastAPI). Run: uvicorn app.main:app --reload --port 8000"""
from __future__ import annotations

import datetime as dt
from contextlib import asynccontextmanager
import logging
import os
import re
from typing import Literal

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, EmailStr, Field

from . import ai, calendar_ics, colors, images, rag, stylist, weather as W
from .auth import check_password, current_user, hash_password, make_token
from .config import settings
from .db import db, ensure_indexes, files

log = logging.getLogger("fitflow")

DEFAULT_PREFS = {
    "accessories": True, "accessory_types": [], "use_weather": True, "use_fabric": True, "use_color": True,
    "use_color_heat": True, "color_mode": "gentle", "use_trends": False, "priority": "balance",
    "favorite_colors": [], "avoid_colors": [], "brands": ["Zara", "H&M", "Nike", "Adidas"], "excluded_brands": [],
    "budget": None, "default_dress_code": "casual",
    "temp_unit": "C", "speed_unit": "kmh", "time_format": "24h", "length_unit": "cm",
}


def startup() -> None:
    ensure_indexes()
    rag.seed_style_notes()
    if os.getenv("SEED_DEMO") == "1":
        from .demo_seed import seed

        seed()
    n = rag.reembed_items_if_needed()
    log.info("FitFlow started: ai=%s db=%s vector=%s re-embedded=%d", ai.mode(), "memory" if settings.mongodb_uri == "memory" else "mongodb", settings.vector_search, n)
    if settings.jwt_secret.startswith("dev-only"):
        log.warning("JWT_SECRET is the development default. Set a long random value in backend/.env before sharing this server.")


@asynccontextmanager
async def lifespan(_app):
    startup()
    yield


app = FastAPI(title="FitFlow API", version="0.1.0", lifespan=lifespan)


@app.middleware("http")
async def friendly_errors(request: Request, call_next):
    """Story 117: an understandable message instead of a stack trace.
    This runs inside the CORS middleware (added below), so browsers can read the error.
    A FastAPI exception_handler(Exception) would bypass CORS and look like "can't reach the server"."""
    try:
        return await call_next(request)
    except Exception:
        log.exception("Unhandled error on %s", request.url.path)
        return JSONResponse(status_code=500, content={"detail": "Something went wrong on our side. Your data is safe; please try again."})


app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_methods=["*"], allow_headers=["*"])


def oid(value: str) -> ObjectId:
    try:
        return ObjectId(value)
    except (InvalidId, TypeError):
        raise HTTPException(404, "Not found.")


def now() -> dt.datetime:
    return dt.datetime.now()


@app.get("/health")
def health():
    return {"ok": True, "ai": ai.mode(), "chat_model": settings.chat_model if ai.mode() == "gemini" else "offline stylist",
            "embedding": ai.embed_model_name(), "database": "memory" if settings.mongodb_uri == "memory" else "mongodb",
            "vector_search": settings.vector_search}


# ---------- accounts (stories 1, 2, 11, 113) ----------

class Register(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8)
    name: str = Field(min_length=1, max_length=60)


class Login(BaseModel):
    email: EmailStr
    password: str


def me_out(u: dict) -> dict:
    return {"id": str(u["_id"]), "email": u["email"], "name": u["name"], "profile": u.get("profile", {}),
            "prefs": {**DEFAULT_PREFS, **u.get("prefs", {})}, "onboarded": u.get("onboarded", False)}


@app.post("/auth/register")
def register(body: Register):
    if db().users.find_one({"email": body.email.lower()}):
        raise HTTPException(409, "An account with that email already exists. Try signing in.")
    uid = db().users.insert_one({"email": body.email.lower(), "name": body.name.strip(), "password": hash_password(body.password),
                                 "profile": {}, "prefs": dict(DEFAULT_PREFS), "onboarded": False, "created_at": now()}).inserted_id
    return {"token": make_token(str(uid)), "user": me_out(db().users.find_one({"_id": uid}))}


@app.post("/auth/login")
def login(body: Login):
    u = db().users.find_one({"email": body.email.lower()})
    if not u or not check_password(body.password, u["password"]):
        raise HTTPException(401, "Email or password is incorrect.")
    return {"token": make_token(str(u["_id"])), "user": me_out(u)}


@app.get("/me")
def me(user=Depends(current_user)):
    return me_out(user)


# ---------- profile and preferences (stories 3-10, 54, 60, 74-75, 90, 110-111) ----------

class Profile(BaseModel):
    height_cm: float | None = None
    sizes: dict[str, str] = {}
    measurements: dict[str, float] = {}
    city: str | None = None
    lat: float | None = Field(None, ge=-90, le=90)
    lon: float | None = Field(None, ge=-180, le=180)
    styles: list[str] = []
    modesty: str | None = None
    notes: str | None = None


class Prefs(BaseModel):
    accessories: bool | None = None
    accessory_types: list[str] | None = None
    use_weather: bool | None = None
    use_fabric: bool | None = None
    use_color: bool | None = None
    use_color_heat: bool | None = None
    color_mode: Literal["strict", "gentle"] | None = None
    use_trends: bool | None = None
    priority: Literal["comfort", "balance", "appearance"] | None = None
    favorite_colors: list[str] | None = None
    avoid_colors: list[str] | None = None
    brands: list[str] | None = None
    excluded_brands: list[str] | None = None
    budget: float | None = None
    default_dress_code: str | None = None
    temp_unit: Literal["C", "F"] | None = None
    speed_unit: Literal["kmh", "mph"] | None = None
    time_format: Literal["12h", "24h"] | None = None
    length_unit: Literal["cm", "in"] | None = None


class ProfileUpdate(BaseModel):
    name: str | None = None
    profile: Profile | None = None
    prefs: Prefs | None = None
    onboarded: bool | None = None


@app.put("/me")
def update_me(body: ProfileUpdate, user=Depends(current_user)):
    s: dict = {}
    if body.name:
        s["name"] = body.name.strip()
    if body.profile:
        # Only the fields sent are changed, so Settings can update the location alone.
        for k, v in body.profile.model_dump(exclude_unset=True).items():
            s[f"profile.{k}"] = v
    if body.prefs:
        for k, v in body.prefs.model_dump(exclude_none=True).items():
            s[f"prefs.{k}"] = v
    if body.onboarded is not None:
        s["onboarded"] = body.onboarded
    if s:
        db().users.update_one({"_id": user["_id"]}, {"$set": s})
    return me_out(db().users.find_one({"_id": user["_id"]}))


@app.delete("/me")
def delete_account(user=Depends(current_user)):
    """Story 11: delete the account and every record and photo."""
    uid = user["_id"]
    for it in db().items.find({"user_id": uid, "photo_id": {"$exists": True}}):
        files().delete(it["photo_id"])
    for c in ("items", "events", "outfits", "chats"):
        db()[c].delete_many({"user_id": uid})
    db().users.delete_one({"_id": uid})
    return {"deleted": True}


# ---------- closet (stories 30-41, 55, 58, 115) ----------

@app.post("/closet")
async def add_item(photo: UploadFile = File(...), hint: str | None = Form(None), user=Depends(current_user)):
    data = await photo.read()
    if len(data) > 25 * 1024 * 1024:
        raise HTTPException(413, "That photo is over 25 MB. Try a smaller one.")
    mime = photo.content_type or "image/jpeg"
    if not (mime.startswith("image/") or mime == "application/octet-stream"):
        raise HTTPException(415, "Please upload a photo (JPEG, PNG or HEIC).")
    try:
        data, mime = images.normalize(data)
    except Exception:
        raise HTTPException(422, "We couldn't read that image. Try a JPEG, PNG or HEIC photo.")
    tags = ai.describe_item(data, mime, hint)
    photo_id = files().put(data, filename=photo.filename or "item.jpg", metadata={"content_type": mime, "user_id": user["_id"]})
    item = {**tags, "user_id": user["_id"], "photo_id": photo_id, "status": "clean", "favorite": False,
            "brand": None, "size": None, "notes": None, "created_at": now()}
    item["embedding"], item["embedding_model"] = ai.embed(rag.item_text(item))
    item["_id"] = db().items.insert_one(item).inserted_id
    return rag.public_item(item)


@app.get("/closet")
def list_items(q: str | None = None, category: str | None = None, color: str | None = None, status: str | None = None,
               brand: str | None = None, material: str | None = None, season: str | None = None, favorite: bool | None = None,
               user=Depends(current_user)):
    f: dict = {"user_id": user["_id"], "status": status or {"$ne": "archived"}}
    for k, v in {"category": category, "color": color, "material": material}.items():
        if v:
            f[k] = v
    if brand:
        f["brand"] = {"$regex": f"^{re.escape(brand)}$", "$options": "i"}
    if season:
        f["seasons"] = season
    if favorite is not None:
        f["favorite"] = favorite
    if q:
        hits = rag.vector_search("items", ai.embed_text(q, is_query=True), k=30, filt=f)
        return [rag.public_item(h) | {"match": round(h["score"], 3)} for h in hits]
    return [rag.public_item(i) for i in db().items.find(f).sort("created_at", -1)]


class ItemUpdate(BaseModel):
    name: str | None = None
    category: Literal["top", "bottom", "dress", "outerwear", "shoes", "accessory"] | None = None
    type: str | None = None
    color: str | None = None
    secondary_color: str | None = None
    pattern: str | None = None
    material: str | None = None
    brand: str | None = None
    size: str | None = None
    notes: str | None = None
    favorite: bool | None = None
    status: Literal["clean", "dirty", "laundry", "unavailable", "archived"] | None = None
    formality: int | None = Field(None, ge=1, le=5)
    waterproof: bool | None = None
    seasons: list[str] | None = None


@app.patch("/closet/{item_id}")
def update_item(item_id: str, body: ItemUpdate, user=Depends(current_user)):
    s = body.model_dump(exclude_none=True)
    if "material" in s:
        s["material_confidence"] = "confirmed"
    it = db().items.find_one({"_id": oid(item_id), "user_id": user["_id"]})
    if not it:
        raise HTTPException(404, "Item not found.")
    it.update(s)
    s["embedding"], s["embedding_model"] = ai.embed(rag.item_text(it))
    db().items.update_one({"_id": it["_id"]}, {"$set": s})
    return rag.public_item(it)


@app.delete("/closet/{item_id}")
def delete_item(item_id: str, user=Depends(current_user)):
    it = db().items.find_one({"_id": oid(item_id), "user_id": user["_id"]})
    if not it:
        raise HTTPException(404, "Item not found.")
    if it.get("photo_id"):
        files().delete(it["photo_id"])
    db().items.delete_one({"_id": it["_id"]})
    return {"deleted": True}


@app.get("/closet/{item_id}")
def get_item(item_id: str, user=Depends(current_user)):
    it = db().items.find_one({"_id": oid(item_id), "user_id": user["_id"]})
    if not it:
        raise HTTPException(404, "Item not found.")
    return rag.public_item(it)


@app.get("/closet/{item_id}/pairs")
def color_pairs(item_id: str, user=Depends(current_user)):
    it = db().items.find_one({"_id": oid(item_id), "user_id": user["_id"]})
    if not it:
        raise HTTPException(404, "Item not found.")
    good = colors.pairs_with(it.get("color") or "white")
    owned = [rag.public_item(i) for i in db().items.find({"user_id": user["_id"], "color": {"$in": good}, "_id": {"$ne": it["_id"]}})]
    return {"color": it.get("color"), "pairs_with": good,
            "explanation": f"{it.get('color')} pairs well with {', '.join(good[:3])}.", "owned_matches": owned[:12]}


@app.get("/images/{photo_id}")
def image(photo_id: str):
    """Photo ids are unguessable 12-byte ObjectIds. For production, serve signed URLs from object storage."""
    try:
        f = files().get(oid(photo_id))
    except Exception:
        raise HTTPException(404, "Photo not found.")
    return Response(f.read(), media_type=(f.metadata or {}).get("content_type", "image/jpeg"),
                    headers={"Cache-Control": "private, max-age=86400"})


# ---------- chat (stories 15-19, 42-54) ----------

class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    conversation_id: str | None = None
    event_id: str | None = None


@app.post("/chat")
def chat(body: ChatIn, user=Depends(current_user)):
    return rag.answer(user, body.message.strip(), body.conversation_id, body.event_id)


@app.get("/chats")
def chats(user=Depends(current_user)):
    return [{"id": str(c["_id"]), "title": c["title"], "updated_at": c["updated_at"]}
            for c in db().chats.find({"user_id": user["_id"]}).sort("updated_at", -1).limit(50)]


@app.get("/chats/{cid}")
def chat_detail(cid: str, user=Depends(current_user)):
    c = db().chats.find_one({"_id": oid(cid), "user_id": user["_id"]})
    if not c:
        raise HTTPException(404, "Conversation not found.")
    return {"id": str(c["_id"]), "title": c["title"], "messages": c["messages"]}


# ---------- outfits and history (stories 53, 96-104) ----------

class OutfitIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    item_ids: list[str]
    accessory_ids: list[str] = []
    event_id: str | None = None
    why: list[str] = []


class OutfitUpdate(BaseModel):
    name: str | None = None
    rating: int | None = Field(None, ge=1, le=5)
    feedback: str | None = None
    worn: bool | None = None
    event_id: str | None = None


def outfit_out(o: dict) -> dict:
    ids = [oid(i) for i in o["item_ids"] + o.get("accessory_ids", [])]
    found = {str(i["_id"]): rag.public_item(i) for i in db().items.find({"_id": {"$in": ids}})}
    return {"id": str(o["_id"]), "name": o["name"], "rating": o.get("rating"), "feedback": o.get("feedback"),
            "worn_at": o.get("worn_at"), "event_id": o.get("event_id"), "created_at": o["created_at"], "why": o.get("why", []),
            "items": [found[i] for i in o["item_ids"] if i in found],
            "accessories": [found[i] for i in o.get("accessory_ids", []) if i in found]}


@app.post("/outfits")
def save_outfit(body: OutfitIn, user=Depends(current_user)):
    doc = {**body.model_dump(), "user_id": user["_id"], "created_at": now()}
    doc["_id"] = db().outfits.insert_one(doc).inserted_id
    if body.event_id:
        db().events.update_one({"_id": oid(body.event_id), "user_id": user["_id"]}, {"$set": {"outfit_id": str(doc["_id"])}})
    return outfit_out(doc)


@app.get("/outfits")
def list_outfits(user=Depends(current_user)):
    return [outfit_out(o) for o in db().outfits.find({"user_id": user["_id"]}).sort("created_at", -1)]


@app.patch("/outfits/{outfit_id}")
def update_outfit(outfit_id: str, body: OutfitUpdate, user=Depends(current_user)):
    s = body.model_dump(exclude_none=True)
    if s.pop("worn", None):
        s["worn_at"] = now()
    r = db().outfits.find_one_and_update({"_id": oid(outfit_id), "user_id": user["_id"]}, {"$set": s}, return_document=True)
    if not r:
        raise HTTPException(404, "Outfit not found.")
    return outfit_out(r)


@app.delete("/outfits/{outfit_id}")
def delete_outfit(outfit_id: str, user=Depends(current_user)):
    db().outfits.delete_one({"_id": oid(outfit_id), "user_id": user["_id"]})
    return {"deleted": True}


# ---------- calendar, events and weather (stories 20-29, 64) ----------

class EventIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    start: dt.datetime
    location: str | None = None
    dress_code: str | None = None
    notes: str | None = None


def event_out(e: dict, with_weather: bool = False, home: dict | None = None) -> dict:
    out = {"id": str(e["_id"]), "title": e["title"], "start": e["start"], "location": e.get("location"),
           "dress_code": e.get("dress_code"), "notes": e.get("notes"), "source": e.get("source", "manual"),
           "outfit_id": e.get("outfit_id")}
    if with_weather:
        if e.get("location"):
            out["weather"] = W.forecast(e["location"], e["start"])
        elif home and (home.get("lat") is not None or home.get("city")):
            out["weather"] = W.forecast(home.get("city"), e["start"], home.get("lat"), home.get("lon"))
            out["weather_at_home"] = True
    return out


@app.get("/events")
def list_events(start: dt.datetime | None = None, end: dt.datetime | None = None, weather: bool = False, user=Depends(current_user)):
    f: dict = {"user_id": user["_id"]}
    if start or end:
        f["start"] = {k: v for k, v in (("$gte", start), ("$lte", end)) if v}
    home = user.get("profile", {})
    return [event_out(e, weather, home) for e in db().events.find(f).sort("start", 1)]


@app.post("/events")
def add_event(body: EventIn, user=Depends(current_user)):
    doc = body.model_dump()
    doc["start"] = doc["start"].replace(tzinfo=None)
    doc["dress_code"] = doc["dress_code"] or stylist.guess_dress_code(body.title) or "casual"
    doc.update(user_id=user["_id"], source="manual", created_at=now())
    doc["_id"] = db().events.insert_one(doc).inserted_id
    return event_out(doc, True, user.get("profile", {}))


@app.patch("/events/{event_id}")
def update_event(event_id: str, body: EventIn, user=Depends(current_user)):
    s = body.model_dump()
    s["start"] = s["start"].replace(tzinfo=None)
    r = db().events.find_one_and_update({"_id": oid(event_id), "user_id": user["_id"]}, {"$set": s}, return_document=True)
    if not r:
        raise HTTPException(404, "Event not found.")
    return event_out(r, True, user.get("profile", {}))


@app.delete("/events/{event_id}")
def delete_event(event_id: str, user=Depends(current_user)):
    db().events.delete_one({"_id": oid(event_id), "user_id": user["_id"]})
    return {"deleted": True}


@app.post("/events/{event_id}/suggest")
def suggest_for_event(event_id: str, user=Depends(current_user)):
    """Story 24: an outfit suggestion for an event, through the same chat pipeline."""
    e = db().events.find_one({"_id": oid(event_id), "user_id": user["_id"]})
    if not e:
        raise HTTPException(404, "Event not found.")
    return rag.answer(user, f"What should I wear to {e['title']}?", event_id=event_id)


class CalendarLink(BaseModel):
    url: str | None = None
    ics_text: str | None = None


@app.post("/calendar/link")
def link_calendar(body: CalendarLink, user=Depends(current_user)):
    """Story 28: import events from an Outlook/Teams, Google or Apple calendar's ICS address."""
    try:
        text = body.ics_text or calendar_ics.fetch(body.url or "")
        events = calendar_ics.parse(text)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception:
        raise HTTPException(400, "We couldn't read that calendar. Check that you copied the full ICS link and that it's shared publicly.")
    added = updated = 0
    for ev in events:
        r = db().events.update_one({"user_id": user["_id"], "external_uid": ev["external_uid"]},
                                   {"$set": {**ev, "user_id": user["_id"]}, "$setOnInsert": {"created_at": now()}}, upsert=True)
        added += 1 if r.upserted_id else 0
        updated += 0 if r.upserted_id else 1
    if body.url:
        db().users.update_one({"_id": user["_id"]}, {"$set": {"calendar_url": body.url}})
    return {"added": added, "updated": updated, "total": len(events)}


@app.get("/weather")
def get_weather(location: str | None = None, date: dt.date | None = None, lat: float | None = None, lon: float | None = None):
    if not location and (lat is None or lon is None):
        raise HTTPException(400, "Give a place name or coordinates.")
    w = W.forecast(location, date, lat, lon)
    if not w:
        raise HTTPException(404, "No forecast for that place and date (forecasts reach 16 days ahead).")
    return w
