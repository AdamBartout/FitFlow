"""Optional demo data (SEED_DEMO=1): a demo account with a small drawn closet,
so a demo has something to style before anyone uploads real photos."""
from __future__ import annotations

import datetime as dt
import io

from PIL import Image, ImageDraw

from . import ai, rag
from .auth import hash_password
from .colors import PALETTE
from .db import db, files

DEMO_EMAIL, DEMO_PASSWORD = "demo@fitflow.app", "fitflow-demo"

SHAPES = {
    "top": [(70, 60), (130, 40), (170, 40), (230, 60), (270, 120), (230, 140), (215, 120), (215, 260), (85, 260), (85, 120), (70, 140), (30, 120)],
    "outerwear": [(60, 60), (125, 35), (175, 35), (240, 60), (280, 260), (235, 262), (215, 140), (215, 270), (85, 270), (85, 140), (65, 262), (20, 260)],
    "bottom": [(90, 30), (210, 30), (225, 270), (165, 270), (150, 110), (135, 270), (75, 270)],
    "dress": [(115, 30), (185, 30), (195, 100), (250, 270), (50, 270), (105, 100)],
    "shoes": [(40, 170), (150, 150), (200, 180), (265, 195), (270, 235), (40, 235)],
    "accessory": [(150, 60), (215, 150), (150, 240), (85, 150)],
}

DEMO_ITEMS = [
    ("White oxford shirt", "top", "button-down", "white", "cotton", 3, False),
    ("Navy crew-neck tee", "top", "t-shirt", "navy", "cotton", 1, False),
    ("Light blue linen shirt", "top", "shirt", "light blue", "linen", 3, False),
    ("Burgundy knit sweater", "top", "sweater", "burgundy", "wool", 2, False),
    ("Dark wash jeans", "bottom", "jeans", "denim", "denim", 2, False),
    ("Beige chinos", "bottom", "chinos", "beige", "cotton", 3, False),
    ("Charcoal trousers", "bottom", "trousers", "charcoal", "wool", 4, False),
    ("Navy blazer", "outerwear", "blazer", "navy", "wool", 4, False),
    ("Olive rain jacket", "outerwear", "raincoat", "olive", "nylon", 2, True),
    ("White leather sneakers", "shoes", "sneakers", "white", "leather", 2, False),
    ("Brown loafers", "shoes", "loafers", "brown", "leather", 4, False),
    ("Brown leather belt", "accessory", "belt", "brown", "leather", 3, False),
    ("Silver watch", "accessory", "watch", "gray", "metal", 3, False),
]


def garment_png(category: str, color: str) -> bytes:
    img = Image.new("RGB", (300, 300), (246, 247, 249))
    d = ImageDraw.Draw(img)
    rgb = PALETTE.get(color, (128, 128, 128))
    edge = tuple(max(0, c - 40) for c in rgb) if sum(rgb) > 200 else tuple(min(255, c + 50) for c in rgb)
    d.polygon(SHAPES[category], fill=rgb, outline=edge, width=4)
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()


def seed() -> None:
    users = db().users
    if users.find_one({"email": DEMO_EMAIL}):
        return
    from .main import DEFAULT_PREFS

    uid = users.insert_one({"email": DEMO_EMAIL, "name": "Alex", "password": hash_password(DEMO_PASSWORD),
                            "profile": {"city": "Chicago", "styles": ["casual", "smart casual"], "sizes": {"top": "M", "bottom": "32", "shoes": "10"}},
                            "prefs": {**DEFAULT_PREFS, "favorite_colors": ["navy"]}, "onboarded": True,
                            "created_at": dt.datetime.now()}).inserted_id
    for name, cat, typ, color, material, formality, waterproof in DEMO_ITEMS:
        png = garment_png(cat, color)
        photo_id = files().put(png, filename=f"{name}.png", metadata={"content_type": "image/png", "user_id": uid})
        item = {"user_id": uid, "name": name, "category": cat, "type": typ, "color": color, "secondary_color": None,
                "pattern": "solid", "material": material, "material_confidence": "confirmed", "formality": formality,
                "waterproof": waterproof, "seasons": [], "status": "clean", "favorite": name == "Navy blazer",
                "brand": None, "size": None, "notes": None, "photo_id": photo_id, "ai": "demo", "created_at": dt.datetime.now()}
        item["embedding"] = ai.embed_text(rag.item_text(item))
        item["embedding_model"] = ai.embed_model_name()
        db().items.insert_one(item)
    today = dt.datetime.now().replace(minute=0, second=0, microsecond=0)
    for title, days, hour, loc, code in [("Job interview at Acme", 2, 10, "Chicago", "business casual"),
                                         ("Dinner with friends", 4, 19, "Chicago", "smart casual"),
                                         ("Cousin's wedding", 9, 15, "Milwaukee", "semi-formal")]:
        db().events.insert_one({"user_id": uid, "title": title, "start": (today + dt.timedelta(days=days)).replace(hour=hour),
                                "location": loc, "dress_code": code, "source": "manual", "created_at": dt.datetime.now()})
