import os
import sys
from pathlib import Path

os.environ.update(MONGODB_URI="memory", GEMINI_API_KEY="", VECTOR_SEARCH="local", SEED_DEMO="1", JWT_SECRET="test-secret-that-is-at-least-32-bytes-long")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
