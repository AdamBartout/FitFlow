"""FitFlow MCP server: lets Claude Desktop, VS Code or any MCP client read a user's
closet and calendar, check the weather, and ask the FitFlow stylist for outfits.

Run (stdio):            python mcp_server.py
Choose the account:     FITFLOW_USER_EMAIL=you@example.com (default: the demo account)
It reads the same MongoDB as the API (set MONGODB_URI). With MONGODB_URI=memory it
starts its own demo data, separate from a running API.
"""
from __future__ import annotations

import datetime as dt
import os

from mcp.server.mcpserver import MCPServer

from app import ai, rag, weather as W
from app.db import db, ensure_indexes
from app.demo_seed import DEMO_EMAIL, seed

ensure_indexes()
rag.seed_style_notes()
if os.getenv("MONGODB_URI", "memory") == "memory" or os.getenv("SEED_DEMO") == "1":
    seed()

server = MCPServer(
    name="fitflow",
    instructions="FitFlow is a personal stylist. Use list_closet or search_closet to see what the user owns, "
                 "upcoming_events for their plans, get_weather for conditions, and suggest_outfit to get outfits "
                 "built from their own closet. Never suggest buying something before checking the closet.",
)


def _user() -> dict:
    email = os.getenv("FITFLOW_USER_EMAIL", DEMO_EMAIL).lower()
    u = db().users.find_one({"email": email})
    if not u:
        raise ValueError(f"No FitFlow account for {email}. Set FITFLOW_USER_EMAIL.")
    return u


def _brief(i: dict) -> dict:
    p = rag.public_item(i)
    return {k: p[k] for k in ("id", "name", "category", "type", "color", "material", "status", "favorite")}


@server.tool(description="List the items in the user's closet. Optional category: top, bottom, dress, outerwear, shoes, accessory.")
def list_closet(category: str | None = None) -> list[dict]:
    f = {"user_id": _user()["_id"], "status": {"$ne": "archived"}}
    if category:
        f["category"] = category
    return [_brief(i) for i in db().items.find(f)]


@server.tool(description="Semantic search of the closet with the vector index, e.g. 'something warm and waterproof'.")
def search_closet(query: str, limit: int = 8) -> list[dict]:
    hits = rag.vector_search("items", ai.embed_text(query, is_query=True), k=limit, filt={"user_id": _user()["_id"]})
    return [_brief(h) | {"match": round(h["score"], 3)} for h in hits]


@server.tool(description="The user's events in the next N days, with title, time, location and dress code.")
def upcoming_events(days: int = 14) -> list[dict]:
    now = dt.datetime.now()
    evs = db().events.find({"user_id": _user()["_id"], "start": {"$gte": now, "$lte": now + dt.timedelta(days=days)}}).sort("start", 1)
    return [{"id": str(e["_id"]), "title": e["title"], "start": e["start"].isoformat(), "location": e.get("location"),
             "dress_code": e.get("dress_code")} for e in evs]


@server.tool(description="Forecast for a place and date (YYYY-MM-DD, up to 16 days ahead) from Open-Meteo.")
def get_weather(location: str, date: str | None = None) -> dict:
    w = W.forecast(location, dt.date.fromisoformat(date) if date else None)
    return w or {"error": "No forecast for that place and date."}


@server.tool(description="Ask the FitFlow stylist for outfits from the user's own closet. Pass event_id to dress for a calendar event.")
def suggest_outfit(request: str, event_id: str | None = None) -> dict:
    r = rag.answer(_user(), request, event_id=event_id)
    return {"reply": r["reply"], "dress_code": r["dress_code"], "weather": r["weather"],
            "outfits": [{"name": o["name"], "items": [f"{i['name']} ({i['category']})" for i in o["items"]],
                         "accessories": [i["name"] for i in o["accessories"]], "why": o["why"], "warnings": o["warnings"]}
                        for o in r["outfits"]],
            "missing": [m["suggestion"] for m in r["missing"]]}


if __name__ == "__main__":
    server.run("stdio")
