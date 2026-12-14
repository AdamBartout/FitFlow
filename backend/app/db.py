"""MongoDB access. One database holds users, closet items, events, outfits,
chats, style notes and photos (GridFS). It is also the vector database:
embeddings live on the documents and are searched with Atlas Vector Search,
or with an in-process cosine search when running locally."""
from __future__ import annotations

import math
from functools import lru_cache

import gridfs
from pymongo import MongoClient

from .config import settings


@lru_cache
def client():
    if settings.mongodb_uri == "memory":
        import mongomock
        import mongomock.gridfs

        mongomock.gridfs.enable_gridfs_integration()
        return mongomock.MongoClient()
    return MongoClient(settings.mongodb_uri, serverSelectionTimeoutMS=8000)


def db():
    return client()[settings.mongodb_db]


def files() -> gridfs.GridFS:
    return gridfs.GridFS(db(), collection="photos")


def ensure_indexes() -> None:
    d = db()
    d.users.create_index("email", unique=True)
    d.items.create_index([("user_id", 1), ("category", 1)])
    d.events.create_index([("user_id", 1), ("start", 1)])
    d.outfits.create_index([("user_id", 1), ("created_at", -1)])
    d.chats.create_index([("user_id", 1), ("updated_at", -1)])


# Atlas Vector Search index definitions. Create them once with
# scripts/create_atlas_indexes.py (Atlas free clusters allow 3 search indexes).
ATLAS_INDEXES = {
    "items": {
        "name": "items_vector",
        "definition": {
            "fields": [
                {"type": "vector", "path": "embedding", "numDimensions": settings.embed_dim, "similarity": "cosine"},
                {"type": "filter", "path": "user_id"},
                {"type": "filter", "path": "status"},
            ]
        },
    },
    "style_notes": {
        "name": "notes_vector",
        "definition": {
            "fields": [
                {"type": "vector", "path": "embedding", "numDimensions": settings.embed_dim, "similarity": "cosine"},
            ]
        },
    },
}


def _cosine(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a)) or 1.0
    nb = math.sqrt(sum(y * y for y in b)) or 1.0
    return dot / (na * nb)


def vector_search(collection: str, vector: list[float], k: int = 8, filt: dict | None = None) -> list[dict]:
    """Return the k documents closest to `vector`, each with a `score`."""
    coll = db()[collection]
    filt = filt or {}
    if settings.vector_search == "atlas":
        stage = {
            "index": ATLAS_INDEXES[collection]["name"],
            "path": "embedding",
            "queryVector": vector,
            "numCandidates": max(50, k * 10),
            "limit": k,
        }
        if filt:
            stage["filter"] = filt
        pipeline = [
            {"$vectorSearch": stage},
            {"$addFields": {"score": {"$meta": "vectorSearchScore"}}},
            {"$project": {"embedding": 0}},
        ]
        return list(coll.aggregate(pipeline))
    scored = []
    for doc in coll.find({**filt, "embedding": {"$exists": True}}):
        doc["score"] = _cosine(vector, doc.pop("embedding"))
        scored.append(doc)
    scored.sort(key=lambda d: d["score"], reverse=True)
    return scored[:k]
