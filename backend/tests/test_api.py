"""End-to-end API tests in offline mode (in-memory MongoDB, no Gemini key, weather stubbed)."""
import datetime as dt

import pytest
from fastapi.testclient import TestClient

from app import weather
from app.demo_seed import DEMO_EMAIL, DEMO_PASSWORD, garment_png
from app.main import app

RAINY_COLD = {"place": "Chicago, Illinois", "date": "2026-12-16", "temp_max_c": 6.0, "temp_min_c": 1.0,
              "precip_prob": 80, "wind_kmh": 30, "uv": 1, "summary": "rain", "sunny": False}


@pytest.fixture(scope="module")
def client():
    weather.forecast = lambda place, when=None, lat=None, lon=None: dict(RAINY_COLD)  # no network in tests
    with TestClient(app) as c:
        yield c


def auth(client, email="sam@example.com", password="correct-horse-9"):
    r = client.post("/auth/register", json={"email": email, "password": password, "name": "Sam"})
    if r.status_code == 409:
        r = client.post("/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_health(client):
    j = client.get("/health").json()
    assert j["ai"] == "offline" and j["database"] == "memory"


def test_register_login_and_password_hashed(client):
    h = auth(client)
    from app.db import db
    u = db().users.find_one({"email": "sam@example.com"})
    assert u["password"].startswith("$2") and "correct-horse-9" not in u["password"]
    assert client.post("/auth/login", json={"email": "sam@example.com", "password": "wrong-pass"}).status_code == 401
    assert client.get("/me", headers=h).json()["name"] == "Sam"
    assert client.get("/me").status_code == 401


def test_profile_and_prefs(client):
    h = auth(client)
    r = client.put("/me", headers=h, json={"profile": {"city": "Chicago", "sizes": {"top": "M"}, "styles": ["casual"]},
                                           "prefs": {"accessories": False, "favorite_colors": ["navy"]}, "onboarded": True})
    j = r.json()
    assert j["profile"]["city"] == "Chicago" and j["prefs"]["accessories"] is False and j["onboarded"]


def test_upload_detects_color_and_edit(client):
    h = auth(client)
    r = client.post("/closet", headers=h, files={"photo": ("tee.png", garment_png("top", "navy"), "image/png")}, data={"hint": "t-shirt"})
    assert r.status_code == 200, r.text
    it = r.json()
    assert it["color"] == "navy" and it["category"] == "top" and it["type"] == "t-shirt"
    assert client.get(it["image_url"]).status_code == 200
    r = client.patch(f"/closet/{it['id']}", headers=h, json={"material": "cotton", "status": "laundry", "favorite": True})
    assert r.json()["material_confidence"] == "confirmed" and r.json()["status"] == "laundry"


def test_rejects_non_image(client):
    h = auth(client)
    r = client.post("/closet", headers=h, files={"photo": ("a.txt", b"hello", "text/plain")})
    assert r.status_code == 415 and "photo" in r.json()["detail"]


def demo(client):
    r = client.post("/auth/login", json={"email": DEMO_EMAIL, "password": DEMO_PASSWORD})
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_closet_search_is_semantic(client):
    h = demo(client)
    hits = client.get("/closet", headers=h, params={"q": "something for the rain"}).json()
    assert hits[0]["name"] == "Olive rain jacket"
    assert len(client.get("/closet", headers=h, params={"category": "shoes"}).json()) == 2


def test_chat_builds_outfits_from_owned_items(client):
    h = demo(client)
    owned = {i["id"] for i in client.get("/closet", headers=h).json()}
    r = client.post("/chat", headers=h, json={"message": "What should I wear to my interview on Friday?"}).json()
    assert r["dress_code"] == "business casual"
    assert 1 <= len(r["outfits"]) <= 3
    for o in r["outfits"]:
        assert set(o["item_ids"]) <= owned and o["why"]
        cats = {i["category"] for i in o["items"]}
        assert "shoes" in cats and ("dress" in cats or {"top", "bottom"} <= cats)
        assert "outerwear" in cats, "6°C and rain should add a layer"
    assert r["weather"]["precip_prob"] == 80 and "rain" in r["reply"]
    assert any("Business casual" == n or "Interview" == n for n in r["style_notes_used"])
    # Story 18 and 50: swap only the shoes
    first = r["outfits"][0]
    r2 = client.post("/chat", headers=h, json={"message": "swap the shoes", "conversation_id": r["conversation_id"]}).json()
    o2 = r2["outfits"][0]
    old_shoes = {i["id"] for i in first["items"] if i["category"] == "shoes"}
    new_shoes = {i["id"] for i in o2["items"] if i["category"] == "shoes"}
    assert new_shoes and new_shoes != old_shoes
    assert {i["id"] for i in o2["items"] if i["category"] != "shoes"} == {i["id"] for i in first["items"] if i["category"] != "shoes"}
    assert len(client.get(f"/chats/{r['conversation_id']}", headers=h).json()["messages"]) == 4


def test_rain_warns_about_leather(client):
    h = demo(client)
    r = client.post("/chat", headers=h, json={"message": "dinner tonight, smart casual"}).json()
    warnings = " ".join(w for o in r["outfits"] for w in o["warnings"])
    if any(i["material"] == "leather" for o in r["outfits"] for i in o["items"]):
        assert "leather" in warnings


def test_laundry_items_are_skipped(client):
    h = demo(client)
    items = client.get("/closet", headers=h).json()
    blazer = next(i for i in items if i["name"] == "Navy blazer")
    client.patch(f"/closet/{blazer['id']}", headers=h, json={"status": "laundry"})
    r = client.post("/chat", headers=h, json={"message": "outfit for a semi-formal party"}).json()
    assert all(blazer["id"] not in o["item_ids"] for o in r["outfits"])
    client.patch(f"/closet/{blazer['id']}", headers=h, json={"status": "clean"})


def test_empty_closet_suggests_missing_and_shops(client):
    h = auth(client, "new@example.com")
    r = client.post("/chat", headers=h, json={"message": "what do I wear to the gym?"}).json()
    assert r["outfits"] == [] and "empty" in r["reply"]
    slots = {m["slot"] for m in r["missing"]}
    assert {"top", "bottom", "shoes"} <= slots
    assert r["missing"][0]["shop_links"][0]["url"].startswith("https://")


def test_events_and_ics_link(client):
    h = demo(client)
    start = (dt.datetime.now() + dt.timedelta(days=3)).replace(microsecond=0)
    e = client.post("/events", headers=h, json={"title": "Team presentation", "start": start.isoformat(), "location": "Chicago"}).json()
    assert e["dress_code"] == "business casual" and e["weather"]["temp_max_c"] == 6.0
    s = client.post(f"/events/{e['id']}/suggest", headers=h).json()
    assert s["event"]["id"] == e["id"] and s["outfits"]
    when = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(days=5)).strftime("%Y%m%dT%H%M%SZ")
    ics = ("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Microsoft Corporation//Outlook//EN\r\nBEGIN:VEVENT\r\n"
           f"UID:abc-123\r\nDTSTART:{when}\r\nSUMMARY:Client meeting (Teams)\r\nLOCATION:Chicago\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n")
    r = client.post("/calendar/link", headers=h, json={"ics_text": ics}).json()
    assert r == {"added": 1, "updated": 0, "total": 1}
    assert client.post("/calendar/link", headers=h, json={"ics_text": ics}).json()["updated"] == 1
    titles = [x["title"] for x in client.get("/events", headers=h).json()]
    assert "Client meeting (Teams)" in titles
    assert client.post("/calendar/link", headers=h, json={"url": "ftp://nope"}).status_code == 400


def test_save_rate_wear_outfit(client):
    h = demo(client)
    items = client.get("/closet", headers=h).json()
    ids = [items[0]["id"], items[1]["id"]]
    o = client.post("/outfits", headers=h, json={"name": "Monday look", "item_ids": ids}).json()
    o = client.patch(f"/outfits/{o['id']}", headers=h, json={"rating": 5, "worn": True}).json()
    assert o["rating"] == 5 and o["worn_at"]
    assert client.get("/outfits", headers=h).json()[0]["name"] == "Monday look"


def test_color_pairs(client):
    h = demo(client)
    sweater = next(i for i in client.get("/closet", headers=h).json() if i["name"] == "Burgundy knit sweater")
    j = client.get(f"/closet/{sweater['id']}/pairs", headers=h).json()
    assert "navy" in j["pairs_with"] and j["owned_matches"]


def test_delete_account_removes_everything(client):
    h = auth(client, "gone@example.com")
    client.post("/closet", headers=h, files={"photo": ("s.png", garment_png("shoes", "white"), "image/png")}, data={"hint": "sneakers"})
    assert client.delete("/me", headers=h).json()["deleted"]
    from app.db import db
    assert db().users.find_one({"email": "gone@example.com"}) is None
    assert client.get("/me", headers=h).status_code == 401


def test_rain_prefers_the_waterproof_layer(client):
    h = demo(client)
    r = client.post("/chat", headers=h, json={"message": "business casual meeting tomorrow"}).json()
    top = r["outfits"][0]
    assert any(i["name"] == "Olive rain jacket" for i in top["items"]), "80% rain: the first outfit should use the rain jacket"


def test_units_follow_settings(client):
    h = auth(client, "units@example.com")
    client.put("/me", headers=h, json={"prefs": {"temp_unit": "F", "speed_unit": "mph", "time_format": "12h", "length_unit": "in"}})
    j = client.get("/me", headers=h).json()["prefs"]
    assert (j["temp_unit"], j["speed_unit"], j["time_format"], j["length_unit"]) == ("F", "mph", "12h", "in")
    for hint, cat in (("t-shirt", "top"), ("jeans", "bottom"), ("sneakers", "shoes")):
        client.post("/closet", headers=h, files={"photo": ("x.png", garment_png(cat, "navy"), "image/png")}, data={"hint": hint})
    r = client.post("/chat", headers=h, json={"message": "casual lunch in Chicago tomorrow"}).json()
    text = r["reply"] + " ".join(w for o in r["outfits"] for w in o["warnings"] + o["why"])
    assert "43°F" in text and "19 mph" in text, text   # 6°C max, 30 km/h wind
    assert "°C" not in text and "km/h" not in text
    assert client.put("/me", headers=h, json={"prefs": {"temp_unit": "K"}}).status_code == 422


def test_units_helpers():
    import datetime as dt
    from app import units as U
    assert U.temp(0, {"temp_unit": "F"}) == "32°F" and U.temp(21.4) == "21°C"
    assert U.temp_range(1, 6, {"temp_unit": "F"}) == "34–43°F"
    assert U.speed(100, {"speed_unit": "mph"}) == "62 mph"
    t = dt.datetime(2026, 12, 18, 18, 30)
    assert U.clock(t, {"time_format": "12h"}) == "6:30 PM" and U.clock(t) == "18:30"


def test_server_errors_keep_cors_headers(client, monkeypatch):
    """A failure during upload must reach the browser as a readable error, not 'can't reach FitFlow'."""
    from app import main
    h = auth(client, "cors@example.com")

    class Broken:
        def put(self, *a, **k):
            raise RuntimeError("simulated storage failure")
    monkeypatch.setattr(main, "files", lambda: Broken())
    r = client.post("/closet", headers={**h, "Origin": "https://c-abc.on.expo.app"},
                    files={"photo": ("a.png", garment_png("top", "navy"), "image/png")})
    assert r.status_code == 500 and "try again" in r.json()["detail"]
    assert r.headers.get("access-control-allow-origin") in ("*", "https://c-abc.on.expo.app")


def test_big_and_heic_photos_are_shrunk_and_accepted(client):
    import io
    from PIL import Image
    from pillow_heif import register_heif_opener
    register_heif_opener()
    h = auth(client, "photos@example.com")
    big = Image.new("RGB", (4032, 3024), (28, 38, 74))
    jpg = io.BytesIO(); big.save(jpg, "JPEG", quality=95)
    heic = io.BytesIO(); big.save(heic, "HEIF")
    for name, data, mime in (("IMG_1.jpg", jpg.getvalue(), "image/jpeg"), ("IMG_2.HEIC", heic.getvalue(), "image/heic")):
        r = client.post("/closet", headers=h, files={"photo": (name, data, mime)}, data={"hint": "t-shirt"})
        assert r.status_code == 200, r.text
        assert r.json()["color"] == "navy"
        img = Image.open(io.BytesIO(client.get(r.json()["image_url"]).content))
        assert max(img.size) == 1280 and img.format == "JPEG"


def test_home_location_used_for_weather(client, monkeypatch):
    calls = []
    def fake(place, when=None, lat=None, lon=None):
        calls.append((place, lat, lon))
        return dict(RAINY_COLD, place=place or "Your location")
    monkeypatch.setattr(weather, "forecast", fake)
    h = auth(client, "home@example.com")
    r = client.put("/me", headers=h, json={"profile": {"city": "Maryville, Missouri", "lat": 40.346, "lon": -94.872}})
    assert r.json()["profile"]["lat"] == 40.346
    client.put("/me", headers=h, json={"profile": {"height_cm": 178}})  # partial update keeps the location
    assert client.get("/me", headers=h).json()["profile"]["city"] == "Maryville, Missouri"
    start = (dt.datetime.now() + dt.timedelta(days=1)).replace(microsecond=0)
    e = client.post("/events", headers=h, json={"title": "Class", "start": start.isoformat()}).json()
    assert e["weather_at_home"] and calls[-1] == ("Maryville, Missouri", 40.346, -94.872)
    client.post("/chat", headers=h, json={"message": "what should I wear tomorrow?"})
    assert calls[-1] == ("Maryville, Missouri", 40.346, -94.872)
    assert client.put("/me", headers=h, json={"profile": {"lat": 200}}).status_code == 422
