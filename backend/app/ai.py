"""Gemini (free tier) for photo tagging, embeddings and the stylist chat, with an
offline fallback for each so the demo works with no key and no network."""
from __future__ import annotations

import hashlib
import json
import logging
import math
import re

from .config import settings
from . import colors as C

log = logging.getLogger("fitflow.ai")
OFFLINE_EMBED = "offline-hash-v1"

_client = None


def gemini():
    global _client
    if not settings.gemini_api_key:
        return None
    if _client is None:
        from google import genai
        from google.genai import types

        # Free-tier rate limits make the SDK's default retries wait far longer than a phone will.
        # Fail fast instead; every caller falls back to the offline stylist or embedding.
        _client = genai.Client(api_key=settings.gemini_api_key, http_options=types.HttpOptions(
            timeout=20_000, retry_options=types.HttpRetryOptions(attempts=2, initial_delay=1, max_delay=3)))
    return _client


def _generate(g, model: str, contents, level: str, **config):
    """generate_content with a thinking level; retries once without it if a model doesn't accept that level."""
    from google.genai import types

    try:
        cfg = types.GenerateContentConfig(thinking_config=types.ThinkingConfig(thinking_level=level.upper()), **config)
        return g.models.generate_content(model=model, contents=contents, config=cfg)
    except Exception as e:
        if "thinking" not in str(e).lower():
            raise
        log.info("Model %s rejected thinking level %s; retrying with its default", model, level)
        return g.models.generate_content(model=model, contents=contents, config=types.GenerateContentConfig(**config))


def mode() -> str:
    return "gemini" if settings.gemini_api_key else "offline"


def embed_model_name() -> str:
    return settings.embed_model if gemini() else OFFLINE_EMBED


# ---------- embeddings ----------

SYNONYMS = {
    "tee": "t-shirt", "tshirt": "t-shirt", "pants": "trousers", "slacks": "trousers", "sneaker": "sneakers",
    "trainers": "sneakers", "jumper": "sweater", "pullover": "sweater", "denim": "jeans", "rain": "waterproof",
    "rainy": "waterproof", "cold": "warm", "chilly": "warm", "hot": "breathable", "interview": "formal",
    "office": "formal", "wedding": "formal", "gym": "sporty", "workout": "sporty", "athletic": "sporty",
}


def _offline_embed(text: str) -> list[float]:
    dim = settings.embed_dim
    vec = [0.0] * dim
    words = re.findall(r"[a-z0-9\-]+", text.lower())
    words += [SYNONYMS[w] for w in words if w in SYNONYMS]
    grams = words + [a + " " + b for a, b in zip(words, words[1:])]
    for g in grams:
        h = int(hashlib.md5(g.encode()).hexdigest(), 16)
        vec[h % dim] += 1.0 if (h >> 8) & 1 else -1.0
    n = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [v / n for v in vec]


def embed_many(texts: list[str], is_query: bool = False) -> tuple[list[list[float]], str]:
    """Embed several texts in one request. Returns the vectors and the model that made them,
    so vectors from different models are never mixed in one search."""
    g = gemini()
    if g and texts:
        try:
            from google.genai import types

            contents = [f"task: search result | query: {t}" if is_query else f"title: none | text: {t}" for t in texts]
            r = g.models.embed_content(model=settings.embed_model, contents=contents,
                                       config=types.EmbedContentConfig(output_dimensionality=settings.embed_dim))
            vectors = [list(e.values) for e in r.embeddings]
            if len(vectors) == len(texts):
                return vectors, settings.embed_model
        except Exception as e:  # rate limit, network, model renamed
            log.warning("Gemini embedding failed, using offline embedding: %s", e)
    return [_offline_embed(t) for t in texts], OFFLINE_EMBED


def embed(text: str, is_query: bool = False) -> tuple[list[float], str]:
    vectors, model = embed_many([text], is_query)
    return vectors[0], model


def embed_text(text: str, is_query: bool = False) -> list[float]:
    return embed(text, is_query)[0]


# ---------- photo tagging (stories 32-34) ----------

ITEM_SCHEMA = {
    "type": "object",
    "properties": {
        "category": {"type": "string", "enum": ["top", "bottom", "dress", "outerwear", "shoes", "accessory"]},
        "type": {"type": "string", "description": "e.g. t-shirt, button-down, jeans, chinos, sneakers, loafers, blazer, watch, belt"},
        "name": {"type": "string", "description": "short friendly name, e.g. 'Navy oxford shirt'"},
        "color": {"type": "string", "description": "main color, one of: " + ", ".join(C.PALETTE)},
        "secondary_color": {"type": "string"},
        "pattern": {"type": "string", "description": "solid, striped, checked, floral, graphic, other"},
        "material": {"type": "string", "description": "best guess: cotton, linen, wool, denim, leather, suede, polyester, knit, silk, synthetic"},
        "material_confidence": {"type": "string", "enum": ["low", "medium", "high"]},
        "formality": {"type": "integer", "description": "1 very casual to 5 formal"},
        "seasons": {"type": "array", "items": {"type": "string"}},
        "waterproof": {"type": "boolean"},
    },
    "required": ["category", "type", "name", "color", "pattern", "material", "material_confidence", "formality"],
}


def describe_item(image: bytes, mime: str, hint: str | None = None) -> dict:
    main, second = C.detect_colors(image)
    g = gemini()
    if g:
        try:
            from google.genai import types

            prompt = ("Identify the single clothing item or accessory in this photo for a digital closet. "
                      "Estimate the material from what you can see; never claim certainty you do not have. "
                      + (f"The user says it is: {hint}." if hint else ""))
            for model in (settings.chat_model, settings.fallback_model):
                try:
                    r = _generate(g, model, [types.Part.from_bytes(data=image, mime_type=mime), prompt], settings.thinking_tagging,
                                  response_mime_type="application/json", response_json_schema=ITEM_SCHEMA)
                    data = json.loads(r.text)
                    data["ai"] = model
                    if data.get("color") not in C.PALETTE:
                        data["color"] = main  # keep colors in FitFlow's palette so the color rules apply
                    data.setdefault("secondary_color", second)
                    return data
                except Exception as e:
                    log.warning("Gemini tagging with %s failed: %s", model, e)
        except Exception as e:
            log.warning("Gemini unavailable: %s", e)
    # Offline: real color detection from the pixels; category from the user's hint.
    from .stylist import FORMALITY_BY_TYPE

    hint_l = (hint or "").lower()
    cat, typ = "top", "item"
    for t in sorted(FORMALITY_BY_TYPE, key=len, reverse=True):
        if t in hint_l:
            typ = t
            break
    for c, words in {"shoes": "shoe|sneaker|boot|loafer|heel|sandal|oxford", "bottom": "jean|pant|trouser|chino|short|skirt|jogger|legging",
                     "outerwear": "jacket|coat|blazer|puffer|raincoat|parka", "dress": "dress|gown",
                     "accessory": "watch|belt|bag|scarf|hat|cap|necklace|ring|earring|bracelet|sunglass|tie"}.items():
        if re.search(words, hint_l):
            cat = c
            break
    return {"category": cat, "type": typ, "name": (hint or f"{main} {typ}").strip().capitalize(), "color": main,
            "secondary_color": second, "pattern": "solid", "material": None, "material_confidence": "low",
            "formality": None, "seasons": [], "waterproof": False, "ai": "offline"}


# ---------- stylist chat (stories 15-18, 42-54) ----------

CHAT_SCHEMA = {
    "type": "object",
    "properties": {
        "reply": {"type": "string", "description": "friendly answer in plain language, 1-4 sentences"},
        "dress_code": {"type": "string"},
        "outfits": {"type": "array", "items": {"type": "object", "properties": {
            "name": {"type": "string"},
            "item_ids": {"type": "array", "items": {"type": "string"}},
            "accessory_ids": {"type": "array", "items": {"type": "string"}},
            "why": {"type": "array", "items": {"type": "string"}},
        }, "required": ["name", "item_ids", "why"]}},
    },
    "required": ["reply", "outfits"],
}

SYSTEM = """You are FitFlow, a friendly personal stylist.
Rules:
- Build outfits ONLY from the closet items listed in CONTEXT, using their ids. Never invent ids.
- Start with what the user owns. Do not push shopping; FitFlow adds shopping links itself when something is missing.
- Respect the user's settings: accessories on/off and allowed types, favorite and avoided colors, comfort vs appearance,
  weather and fabric advice on/off, modesty and culture notes in the profile.
- Explain why each outfit works (dress code, color relationship, weather, comfort) in short plain sentences.
- Treat style notes as advice, not rules. The user always has the final say.
- If the user asks to change one piece, keep the rest of the outfit.
- Weather in CONTEXT is metric. When you mention temperature, wind or times, use the units in settings
  (temp_unit C or F, speed_unit kmh or mph, time_format 12h or 24h).
- Give up to 3 outfits. If the closet is empty, say so kindly and suggest uploading photos."""


def chat(context: dict, history: list[dict], message: str) -> dict | None:
    g = gemini()
    if not g:
        return None
    from google.genai import types

    contents = []
    for turn in history[-8:]:
        contents.append(types.Content(role="user" if turn["role"] == "user" else "model",
                                      parts=[types.Part.from_text(text=turn["text"])]))
    contents.append(types.Content(role="user", parts=[types.Part.from_text(
        text=f"CONTEXT (JSON):\n{json.dumps(context, default=str)}\n\nUSER: {message}")]))
    for model in (settings.chat_model, settings.fallback_model):
        try:
            r = _generate(g, model, contents, settings.thinking_chat, system_instruction=SYSTEM,
                          response_mime_type="application/json", response_json_schema=CHAT_SCHEMA)
            data = json.loads(r.text)
            data["ai"] = model
            return data
        except Exception as e:
            log.warning("Gemini chat with %s failed: %s", model, e)
    return None
