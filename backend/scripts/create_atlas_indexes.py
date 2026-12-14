"""Create FitFlow's Atlas Vector Search indexes (run once per cluster).

    cd backend && python scripts/create_atlas_indexes.py

Then set VECTOR_SEARCH=atlas in backend/.env. Atlas free clusters allow 3 search indexes; FitFlow uses 2.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from pymongo.operations import SearchIndexModel  # noqa: E402

from app.config import settings  # noqa: E402
from app.db import ATLAS_INDEXES, db  # noqa: E402

if settings.mongodb_uri == "memory":
    sys.exit("Set MONGODB_URI to your Atlas connection string first.")
for coll, spec in ATLAS_INDEXES.items():
    existing = {i["name"] for i in db()[coll].list_search_indexes()}
    if spec["name"] in existing:
        print(f"{coll}: {spec['name']} already exists")
        continue
    if coll not in db().list_collection_names():
        db().create_collection(coll)
    db()[coll].create_search_index(SearchIndexModel(definition=spec["definition"], name=spec["name"], type="vectorSearch"))
    print(f"{coll}: created {spec['name']} ({settings.embed_dim} dimensions, cosine)")
print("Done. Indexes take a minute to build. Then set VECTOR_SEARCH=atlas.")
