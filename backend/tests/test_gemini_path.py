"""The Gemini branch, with the model replaced by a stub (no network in CI)."""
import json
import types as pytypes

from fastapi.testclient import TestClient

from app import ai, rag, weather
from app.demo_seed import DEMO_EMAIL, DEMO_PASSWORD, garment_png
from app.main import app


def test_gemini_outfits_are_validated_by_rules(monkeypatch):
    weather.forecast = lambda place, when=None, lat=None, lon=None: {"place": "Chicago", "date": "x", "temp_max_c": 30.0, "temp_min_c": 22.0,
                                                 "precip_prob": 0, "wind_kmh": 5, "uv": 8, "summary": "clear", "sunny": True}
    with TestClient(app) as c:
        h = {"Authorization": "Bearer " + c.post("/auth/login", json={"email": DEMO_EMAIL, "password": DEMO_PASSWORD}).json()["token"]}
        items = {i["name"]: i["id"] for i in c.get("/closet", headers=h).json()}
        seen = {}

        def fake_chat(context, history, message):
            seen["context"] = context
            return {"reply": "Here you go!", "dress_code": "smart casual", "ai": "gemini-3.8-flash", "outfits": [
                {"name": "Warm-day smart", "item_ids": [items["Burgundy knit sweater"], items["Beige chinos"], items["Brown loafers"], "000000000000000000000000"],
                 "why": ["Burgundy and beige are a classic pairing."]},
                {"name": "Invented", "item_ids": ["not-a-real-id"], "why": ["x"]},
            ]}
        monkeypatch.setattr(ai, "chat", fake_chat)
        r = c.post("/chat", headers=h, json={"message": "dinner downtown tonight"}).json()
    assert r["ai"] == "gemini-3.8-flash" and r["reply"] == "Here you go!"
    assert len(r["outfits"]) == 1, "an outfit made only of invented ids is dropped"
    o = r["outfits"][0]
    assert "000000000000000000000000" not in o["item_ids"] and len(o["item_ids"]) == 3
    assert any("wool" in w for w in o["warnings"]), "rules flag a wool sweater at 30°C"
    ctx = seen["context"]
    assert ctx["closet"] and ctx["style_notes"] and ctx["weather"]["temp_max_c"] == 30.0
    assert all("embedding" not in it for it in ctx["closet"])


def test_gemini_photo_tagging_parses_json(monkeypatch):
    class FakeModels:
        def generate_content(self, model, contents, config):
            return pytypes.SimpleNamespace(text=json.dumps({"category": "shoes", "type": "sneakers", "name": "White sneakers",
                                                            "color": "off-white", "pattern": "solid", "material": "leather",
                                                            "material_confidence": "medium", "formality": 2}))
    monkeypatch.setattr(ai, "gemini", lambda: pytypes.SimpleNamespace(models=FakeModels()))
    monkeypatch.setattr(ai, "embed_text", lambda text, is_query=False: ai._offline_embed(text))
    out = ai.describe_item(garment_png("shoes", "white"), "image/png")
    assert out["category"] == "shoes" and out["color"] == "white", "unknown color names fall back to the detected color"
    assert out["material_confidence"] == "medium" and out["ai"]


def test_thinking_level_is_sent_and_falls_back(monkeypatch):
    from app import ai
    calls = []

    class Models:
        def generate_content(self, model, contents, config):
            calls.append(config.thinking_config)
            if config.thinking_config is not None:
                raise ValueError("thinking_level MINIMAL is not supported for this model")
            return pytypes.SimpleNamespace(text=json.dumps({"category": "top", "type": "t-shirt", "name": "Tee", "color": "navy",
                                                            "pattern": "solid", "material": "cotton", "material_confidence": "high", "formality": 1}))
    monkeypatch.setattr(ai, "gemini", lambda: pytypes.SimpleNamespace(models=Models()))
    out = ai.describe_item(garment_png("top", "navy"), "image/png")
    assert out["type"] == "t-shirt"
    assert str(calls[0].thinking_level).upper().endswith("MINIMAL") and calls[1] is None


def test_weather_is_cached(monkeypatch):
    import datetime as dt
    from app import weather as W
    n = []
    monkeypatch.setattr(W, "_forecast", lambda *a, **k: n.append(1) or {"place": "X", "temp_max_c": 1})
    W._CACHE.clear()
    d = dt.datetime(2026, 12, 20, 10)
    W._cached_forecast("Chicago", d); W._cached_forecast("chicago", d); W._cached_forecast("Chicago", d)
    assert len(n) == 1
