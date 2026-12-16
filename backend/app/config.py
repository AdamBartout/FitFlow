"""Settings, read from environment variables or backend/.env."""
import os
from pathlib import Path


def _load_dotenv() -> None:
    env = Path(__file__).resolve().parent.parent / ".env"
    if not env.exists():
        return
    for line in env.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip())


_load_dotenv()


class Settings:
    mongodb_uri = os.getenv("MONGODB_URI", "memory")
    mongodb_db = os.getenv("MONGODB_DB", "fitflow")
    vector_search = os.getenv("VECTOR_SEARCH", "local").lower()
    gemini_api_key = os.getenv("GEMINI_API_KEY", "").strip()
    chat_model = os.getenv("GEMINI_CHAT_MODEL", "gemini-3.8-flash")
    fallback_model = os.getenv("GEMINI_FALLBACK_MODEL", "gemini-3.1-flash-lite")
    embed_model = os.getenv("GEMINI_EMBED_MODEL", "gemini-embedding-2")
    embed_dim = int(os.getenv("EMBED_DIM", "768"))
    # How much Gemini 3 "thinks" before answering. Less thinking = much faster replies.
    thinking_chat = os.getenv("GEMINI_THINKING_CHAT", "low")
    thinking_tagging = os.getenv("GEMINI_THINKING_TAGGING", "minimal")
    jwt_secret = os.getenv("JWT_SECRET", "dev-only-secret-change-me-before-sharing-this-server")
    jwt_hours = int(os.getenv("JWT_HOURS", "168"))
    cors_origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()]


settings = Settings()
