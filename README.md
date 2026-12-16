# FitFlow

AI personal stylist and digital wardrobe. One Expo app runs on **iOS, Android and the web**, backed by a Python FastAPI server with **MongoDB** (also the **vector database**), **RAG** over the user's closet and style notes, **Google Gemini** (free tier) and an **MCP server**.

| Phone | Desktop |
| --- | --- |
| <img src="docs/screenshots/phone-chat.png" width="260"> | <img src="docs/screenshots/desktop-chat.png" width="520"> |

## What's in the repo

| Folder | What it is |
| --- | --- |
| `mobile/` | Expo (SDK 58) app with Expo Router: sign in, create profile, Chat, Calendar, Closet, History, Settings. Bottom tabs on phones, sidebar at 900 px and wider. |
| `backend/` | FastAPI API, MongoDB data layer, vector search, RAG chat, Gemini, weather, calendar linking, tests. |
| `backend/mcp_server.py` | MCP server exposing closet, calendar, weather and stylist tools to Claude, VS Code or any MCP client. |
| `*.html` | The original UI mockups (fixed for phones; kept as design references). |
| `REPORT.md` | Every change made in this round, in detail. |

## Run the demo (no keys needed)

```bash
# 1. API: in-memory database, offline stylist, demo account seeded
cd backend
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# 2. App (new terminal)
cd mobile
npm install
npx expo start          # press w for web, or scan the QR code with Expo Go on iOS/Android
```

Sign in with **demo@fitflow.app / fitflow-demo**, or create an account. On a phone with Expo Go, the app finds the API on your computer automatically (same Wi-Fi). Otherwise set `EXPO_PUBLIC_API_URL` in `mobile/.env`.

## Use it on your phones

If phones can't open the app from your laptop ("There was a problem running the requested project"),
the laptop or network is blocking them. Run the backend on Render and the app through Expo's tunnel:

1. **Backend on Render (once):** render.com → sign in with GitHub → **New → Blueprint** → choose this repo → **Apply**.
   Leave `GEMINI_API_KEY` empty or paste your key. When it's live, open `https://<your-service>.onrender.com/health`.
2. **Point the app at it:** set `expo.extra.apiUrl` in `mobile/app.json` to your Render address
   (already set to the team server, `https://fitflow-yl17.onrender.com`).
3. **Start the app through the tunnel:** `cd mobile` then `npx expo start --tunnel` (say yes if it offers to install a package).
4. Scan the QR code with Expo Go (iPhone: Camera app; Android: inside Expo Go).

Render's free plan sleeps after 15 minutes without traffic and takes about a minute to wake, so open the app
a few minutes before a demo. With `MONGODB_URI=memory` the data resets when it sleeps; add your Atlas
connection string in Render → Environment to keep it.

## Turn on the real services

| Service | Setting in `backend/.env` | Cost |
| --- | --- | --- |
| Gemini (chat, photo tagging, embeddings) | `GEMINI_API_KEY` from [Google AI Studio](https://aistudio.google.com/apikey) | Free tier |
| MongoDB Atlas | `MONGODB_URI=mongodb+srv://…` | Free cluster (512 MB) |
| Atlas Vector Search | run `python scripts/create_atlas_indexes.py`, then `VECTOR_SEARCH=atlas` | Free (2 of 3 allowed indexes) |
| Weather | nothing: Open-Meteo needs no key | Free |

Model IDs are settings (`GEMINI_CHAT_MODEL`, `GEMINI_FALLBACK_MODEL`, `GEMINI_EMBED_MODEL`) because Google renames and retires models. **Never put the Gemini key in the mobile app.**

Free-tier note: Google may use free-tier Gemini inputs, including photos, to improve its products. Use test photos for demos; use the paid tier for real users (required in the EEA, Switzerland and the UK).

## MCP server

```bash
cd backend && python mcp_server.py      # stdio
```

Claude Desktop config (`claude_desktop_config.json`):

```json
{ "mcpServers": { "fitflow": {
    "command": "python", "args": ["/path/to/fitflow/backend/mcp_server.py"],
    "env": { "MONGODB_URI": "mongodb+srv://…", "FITFLOW_USER_EMAIL": "you@example.com", "GEMINI_API_KEY": "…" } } } }
```

Tools: `list_closet`, `search_closet`, `upcoming_events`, `get_weather`, `suggest_outfit`.

## Tests

```bash
cd backend && python -m pytest -q        # 21 tests: API, RAG chat, Gemini path (stubbed), MCP over stdio
cd mobile && npx tsc --noEmit            # type check
```

## Build for stores and the web

```bash
cd mobile
npx expo export --platform web           # static site in mobile/dist
npx eas-cli@latest build --platform ios   # or android; needs an Expo account
```
