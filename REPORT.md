# FitFlow fixes and cross-platform demo build report

Dec 14, 2026 · @Amincsis

## Summary

FitFlow now has a working demo that runs on iOS, Android and the web, and all six original mockups are fixed for phones. Everything is on branch `fix-mockups-and-expo-demo` in [pull request #1](https://github.com/AdamBartout/FitFlow/pull/1), in 8 commits, ready for the team to review.

- **Mockups:** a broken merge in login.html is resolved. The three dashboards no longer run off a phone screen and get a labeled bottom tab bar. All tap targets are 44 px or more, no text is under 12 px, and the dark dashboard's dates are readable again.
- **App:** an Expo app with sign-in, create profile, closet uploads with AI tagging, a stylist chat, a calendar with weather and Outlook, Teams, Google or Apple calendar linking, outfit history and settings.
- **Backend:** FastAPI with MongoDB as both database and vector database, RAG over the closet and style notes, Gemini on the free tier, and FitFlow's own rules checking every outfit.
- **MCP server:** lets Claude or any MCP client use FitFlow's closet, calendar, weather and stylist.
- **Tests:** 21 backend tests pass, the app type-checks, and the full demo was clicked through in a phone-sized browser.
- **To do before the demo:** one run with a real Gemini key and Atlas cluster, which the build environment could not reach.

## One codebase for iOS, Android and web

FitFlow does not need to be a native iOS-only app. React Native with Expo builds an iOS app, an Android app and a website from the same code, and that is how the new app in `mobile/` is built.

- **iOS and Android:** run with Expo Go during development, then build store apps with EAS Build.
- **Web:** `npx expo export --platform web` produces a static site that can be hosted anywhere.
- **Layout:** phones get a bottom tab bar; screens 900 px and wider get a left sidebar with Account and Settings at the bottom. This covers user stories 12, 13, 14 and 119.
- **Platform differences:** photo upload uses the camera roll on phones and a file picker on the web. The same code handles both.

## Technology decisions

The AI is Google Gemini on its free tier, and one MongoDB Atlas free cluster serves as both the database and the vector database. That meets every requirement in the FitFlow document at zero cost for the demo.

| Area | Choice | Why |
| --- | --- | --- |
| Chat, outfit generation, photo tagging | Gemini `gemini-3.8-flash` (fallback `gemini-3.1-flash-lite`) | Free with no billing account; reads images; already named in the FitFlow document ([free-tier models](https://apidog.com/blog/gemini-api-free-tier/)) |
| Embeddings | Gemini `gemini-embedding-2`, 768 dimensions | Free; embeds both text and clothing photos into one space, so a text request can find a photo ([embeddings docs](https://ai.google.dev/gemini-api/docs/embeddings)) |
| Database | MongoDB Atlas free cluster (M0) | Free forever, 512 MB storage ([pricing](https://www.mongodb.com/en-us/pricing)) |
| Vector database | MongoDB Atlas Vector Search on the same cluster | No second service to run; the free cluster allows 3 search or vector indexes ([limits](https://www.mongodb.com/docs/atlas/atlas-search/limitations/)), FitFlow uses 2 |
| Photo storage | MongoDB GridFS | Keeps the demo to one service; swap for cloud object storage later |
| Weather | Open-Meteo | Free, no API key, forecast up to 16 days |
| Calendar link | iCalendar (ICS) subscription URL | Outlook, Teams (via Outlook), Google and Apple all publish one; no OAuth app review needed for the demo |
| Backend | Python + FastAPI | As in the FitFlow document |
| MCP server | Python `mcp` SDK (FastMCP) | Lets Claude, VS Code or any MCP client use FitFlow's closet, calendar, weather and outfit tools |

**How RAG works in FitFlow.** Each clothing item's description is embedded and stored with the item. A chat message is embedded, Atlas Vector Search pulls the closest closet items and the closest style-guide notes, and those plus the weather go into Gemini's prompt. FitFlow's own rules then check the result: owned items only, colors, dress code, weather and laundry status.

![The app and Claude reach one closet through one RAG pipeline](docs/architecture.png)

The app and Claude reach the same MongoDB closet, and every outfit passes FitFlow's rule check before anyone sees it.

**Model names change often.** Google retired the Gemini 2.5 models in October 2026, so every model ID is a setting in `backend/.env`, not hard-coded.

**Privacy warning for the free tier.** Google may use free-tier inputs, including uploaded photos, to improve its products, and human reviewers may read them ([source](https://apidog.com/blog/gemini-api-free-tier/)). That is fine for a demo with test photos. Real users' photos need the paid tier, and users in the EEA, Switzerland and the UK require it.

**Offline demo mode.** With no Gemini key and no MongoDB address, the backend still runs: an in-memory database, a built-in rule-based stylist and a simple local embedding. The demo never fails because of a missing key or a rate limit.

## Fixes to the existing HTML mockups

All six mockups now fit an iPhone screen (390 px wide) with no sideways scrolling, every button and link is at least 44 px tall, and no text is smaller than 12 px. Every fix is a commented CSS block added before `</style>`, marked `FitFlow fixes 2026-12-14`, so a designer can find and undo any of them. Desktop layouts are unchanged.

**Measured at 390 × 844 px, before and after**

| Page | Page width before → after (px) | Tap targets under 44 px | Text under 12 px |
| --- | --- | --- | --- |
| homePage.html | 451 → 390 | 16 → 0 | 21 → 0 |
| homePage2.html | 473 → 390 | 17 → 0 | 16 → 0 |
| homePage3.html | 415 → 390 | 19 → 0 | 18 → 0 |
| login.html | 390 → 390 | 3 → 0 | 3 → 0 |
| login2.html | 390 → 390 | 3 → 0 | 8 → 0 |
| login3.html | 390 → 390 | 3 → 0 | 3 → 0 |

**Every change, by file**

| File | Fix | What changed and why |
| --- | --- | --- |
| login.html | Merge conflict | Deleted the conflict markers (`<<<<<<< Updated upstream`, `=======`, `>>>>>>> Stashed changes`) and the placeholder side, which was a blank page showing the word "Something". Kept the finished green sign-in design. |
| login.html | F8 | Added `position:relative` to `.visual h2` and `.visual p`. Their `z-index:1` did nothing without it, so the decorative shape covered the headline ("Find yo… Feel like"). |
| login.html | F4, F5 | Phone only (≤ 760 px): `.eyebrow`, `.divider`, `.note` raised to 12 px; "Forgot password?" and "Create an account" links made 44 px tall. |
| login2.html | F4, F5 | Phone only: `.tag`, `.bottom`, `.legal`, field labels, "Keep me signed in" and "Forgot password?" raised to 12 px; "Forgot password?" and "Join FitFlow" made 44 px tall. |
| login3.html | F4, F5 | Phone only: `.pill`, `.meta a`, `.foot` raised to 12 px; "Forgot password?" and "Create your free account" made 44 px tall. |
| login3.html | F9 | Phone only: the round sticker shrunk from 120 to 96 px and the paragraph capped at 180 px wide, so the sticker no longer covers "We'll help with the outfit". |
| homePage, 2, 3 | F1 | Grid children get `min-width:0`, and under 900 px the grid becomes `minmax(0,1fr)`. A plain `1fr` column could not shrink below its widest child, which pushed both columns 10–83 px past the screen edge. |
| homePage, 2, 3 | F2 | Phone only (≤ 650 px): the icon-only top row became a fixed bottom tab bar with 5 labeled tabs (Home, Chat, Calendar, Closet, Outfit History), 52 px tall, padded for the iPhone home indicator. Page bottom padding 96 px so content isn't hidden behind it. |
| homePage, 2, 3 | F3 | Phone only: Account and Settings, which were hidden on phones, now show in the top bar (44 px tall). |
| homePage, 2, 3 | F4 | Phone only: links, chips, soft and primary buttons, icon buttons and the Send button are at least 44 px tall; chat input text is 16 px, which also stops iOS Safari zooming in on focus. |
| homePage, 2, 3 | F5 | Phone only: captions, eyebrows, outfit and event details, date boxes, stat labels and tab labels raised to 12 px. |
| homePage, 2, 3 | F6 | Phone only: the toast message sits above the tab bar and spans the width. |
| homePage2.html | F7 | Added class `look-banner` to the jacket + jeans + shoes banner; on phones its emoji shrink from 62 to 44 px and the gap from 25 to 12 px, because the row was 77 px wider than the screen. |
| homePage3.html | Date contrast | Removed `style="background:#edf0ff"` from the 2 date boxes. The near-white box held near-white text, so "18 NOV" and "20 NOV" were invisible; the dark theme's own date-box color now applies. |

The mockups stay in the repo as design references. The working app is the new Expo app, which follows the light teal look of homePage.html.

## New Expo app (`mobile/`)

The app has 9 screens built with Expo SDK 58 and Expo Router, and it type-checks with no errors. It uses the light teal look of homePage.html, every tap target is at least 44 px, and inputs use 16 px text so iOS doesn't zoom.

**Screens**

| Screen | File | What it does | User stories |
| --- | --- | --- | --- |
| Sign in / Create account | `src/app/sign-in.tsx` | Email and password, 8-character minimum, demo account shown | 1, 2 |
| Create profile | `src/app/onboarding.tsx` | First-run setup: city, height, sizes, styles, favorite and avoided colors, stores, budget, accessories, modesty and comfort notes | 3–9, 61, 111 |
| Chat (Stylist) | `src/app/(tabs)/index.tsx` | Text in and out, starter prompts, photo upload in chat, outfit cards with item photos, "why it works", warnings, Save outfit, quick replies (Swap the shoes, Make it dressier, More casual, No accessories), previous chats, missing items with store links | 15–19, 42–54, 76–78 |
| Calendar | `src/app/(tabs)/calendar.tsx` | Today, Week, Month and Past views; add, edit and delete events; forecast per event; "Suggest an outfit"; link Outlook, Teams, Google or Apple calendar by ICS link, with steps for each | 20–25, 27–29, 64 |
| Closet | `src/app/(tabs)/closet.tsx` | Take or upload a photo with an optional type hint; meaning-based search ("something for the rain"); filter by category and laundry | 30–35, 39, 41 |
| Item details | `src/app/item/[id].tsx` | Correct name, category, type, color, material, brand, size, notes; favorite, waterproof; clean, dirty, laundry or away; "Goes well with" colors and owned matches; archive or delete | 36–40, 58, 115 |
| History | `src/app/(tabs)/history.tsx` | Saved outfits, 1–5 star rating, "Wore it today", delete | 96–104 |
| Settings | `src/app/(tabs)/settings.tsx` | Edit profile, sign out, weather, fabric, color, heat and trend switches, strict or gentle color rules, comfort or appearance, accessories on or off and which types, privacy note, delete account | 8–11, 54, 60, 74–75, 90, 94, 110, 116 |
| Edit profile | `src/app/profile.tsx` | Same form as Create profile | 8 |

**Supporting files**

| File | Purpose |
| --- | --- |
| `src/app/_layout.tsx` | Sends signed-out people to Sign in, new accounts to Create profile, everyone else to the tabs (`Stack.Protected`) |
| `src/app/(tabs)/_layout.tsx` | Bottom tab bar under 900 px; left sidebar at 900 px and wider |
| `src/lib/api.ts` | API client: finds the server automatically (web, or the computer running Expo Go), keeps the sign-in token, turns errors into plain sentences (story 117), uploads photos on web and phone |
| `src/lib/auth.tsx` | Sign-in state for the whole app |
| `src/lib/theme.ts` | Colors, spacing, type sizes, 44 px minimum tap size, color swatches |
| `src/lib/confirm.ts` | Confirm dialogs that also work on the web, where React Native's `Alert` buttons do nothing |
| `src/components/ui.tsx` | Screen, Card, Button, Chip, Field, ToggleRow, Segmented, Banner, ColorDot, ItemThumb, Empty |
| `src/components/OutfitCard.tsx` | Outfit card with show or hide accessories; missing-items card |
| `src/components/ProfileForm.tsx` | Profile form used by Create profile and Edit profile |
| `app.json` | Name FitFlow, bundle IDs `app.fitflow.mobile`, camera and photo permission text, web build as a single-page app |
| `package.json` | Entry point `expo-router/entry`; added expo-router, expo-image-picker, AsyncStorage, react-native-web and their peers; scripts `typecheck` and `export:web` |
| `.env.example` | Optional `EXPO_PUBLIC_API_URL` |

Removed from the Expo template: `App.tsx`, `index.ts` (replaced by Expo Router) and `LICENSE` (Expo's own MIT license, which would have named Expo as your copyright holder). Kept: the template's `AGENTS.md` and `.claude/settings.json`, which point coding assistants at the current Expo docs.

## New backend (`backend/`)

The backend has 27 API endpoints, 6 MongoDB collections plus photo storage, an MCP server with 5 tools, and 21 passing tests. Passwords are bcrypt hashes and sign-in uses expiring tokens. Every query is limited to the signed-in user, and the Gemini key never leaves the server.

**Endpoints**

| Area | Endpoints | User stories |
| --- | --- | --- |
| Health | `GET /health` (AI mode, models, database, vector search) | — |
| Accounts | `POST /auth/register`, `POST /auth/login`, `GET /me`, `PUT /me`, `DELETE /me` (deletes the account, closet, photos, events, outfits and chats) | 1–11, 112–113 |
| Closet | `POST /closet` (photo upload, AI tagging, embedding), `GET /closet` (filters plus `q` for vector search), `GET`, `PATCH`, `DELETE /closet/{id}`, `GET /closet/{id}/pairs`, `GET /images/{id}` | 30–41, 55, 58, 115 |
| Chat | `POST /chat`, `GET /chats`, `GET /chats/{id}` | 15–19, 42–54, 76–77 |
| Outfits | `POST /outfits`, `GET /outfits`, `PATCH /outfits/{id}` (name, rating, feedback, worn), `DELETE /outfits/{id}` | 53, 96–104 |
| Calendar | `GET /events` (range, optional weather), `POST /events`, `PATCH`, `DELETE /events/{id}`, `POST /events/{id}/suggest`, `POST /calendar/link` (ICS link or file text) | 20–29 |
| Weather | `GET /weather?location=&date=` | 25, 64–65 |

**Modules**

| File | What it does |
| --- | --- |
| `app/config.py` | Reads settings from `.env`: database, vector search mode, Gemini key and model IDs, embedding size, sign-in secret, allowed web origins |
| `app/db.py` | MongoDB connection (`memory` = in-process demo database), indexes, GridFS photo storage, Atlas Vector Search index definitions, `vector_search()` that uses `$vectorSearch` on Atlas or cosine similarity locally |
| `app/ai.py` | Gemini: photo tagging to a fixed JSON schema (category, type, colors, pattern, material + confidence, formality, waterproof), `gemini-embedding-2` embeddings with search prefixes, stylist chat with JSON output; falls back to a second model, then offline |
| `app/rag.py` | The chat pipeline: find the event, dress code, date and place in the message; weather; vector search of closet and style notes; Gemini; rule check; swap one piece; save the conversation |
| `app/stylist.py` | FitFlow's own rules: formality per garment type and dress code, color harmony, weather and fabric warnings (wool in heat, leather and suede in rain, open shoes in rain, layers in cold, dark colors in sun), waterproof layer preferred in rain, laundry status, favorites, avoided colors, recently worn, comfort vs appearance, accessories, missing pieces with store search links |
| `app/colors.py` | 24 named colors, color detection from the photo's pixels, complementary, analogous and clash rules, "pairs well with" lists |
| `app/knowledge.py` | 27 style notes (dress codes, color theory, weather, fabrics, modesty, occasions) that RAG retrieves |
| `app/weather.py` | Open-Meteo place lookup and daily + hourly forecast, up to 16 days ahead |
| `app/calendar_ics.py` | Fetches and reads ICS calendars; guesses each event's dress code from its title |
| `app/auth.py` | bcrypt hashing, signed tokens, current-user check with friendly messages |
| `app/demo_seed.py` | With `SEED_DEMO=1`: account demo@fitflow.app with 13 drawn clothing items and 3 events |
| `app/main.py` | The endpoints above; friendly error for any unexpected failure (story 117) |
| `mcp_server.py` | MCP tools `list_closet`, `search_closet`, `upcoming_events`, `get_weather`, `suggest_outfit` over stdio |
| `scripts/create_atlas_indexes.py` | Creates the two Atlas vector indexes (`items_vector`, `notes_vector`, 768 dimensions, cosine) |

**MongoDB collections:** `users`, `items` (with `embedding`), `events`, `outfits`, `chats`, `style_notes` (with `embedding`), plus GridFS `photos`.

**Tests (21, all passing):** sign-up and hashed passwords, profile and settings, upload with color detection, rejecting non-images, semantic closet search, chat outfits built only from owned items, swapping only the shoes, rain warnings, rain jacket preferred in rain, laundry items skipped, empty closet with missing items and store links, events with weather, ICS import and re-import, save, rate and wear outfits, color pairs, account deletion, Gemini output checked by rules (invented item IDs dropped, wool flagged at 30°C), Gemini photo tagging, MCP tools directly and over a real MCP connection.

## Demo script

Every item on your demo list works in the app today, in this order, in about 6 minutes. Sign in as demo@fitflow.app / fitflow-demo for steps 3–7 so the closet and calendar already have content.

| # | Your demo item | What to show | Where |
| --- | --- | --- | --- |
| 1 | Create profile | Create account, then city, sizes, styles, favorite colors, accessories on or off | Sign in → Create profile |
| 2 | User uploads | Pick a type hint ("sweater"), upload a photo; it appears with detected color, and Gemini fills in type and material when the key is set | Closet → Upload photo |
| 3 | Embed Gemini | Open the new item: "Tagged by gemini-3.8-flash", material shown as an estimate to confirm. Search "something for the rain" finds the rain jacket by meaning, not keywords | Closet, Item details |
| 4 | Text in and out | Ask "What should I wear to my interview on Friday?", then tap "Swap the shoes" and "Make it dressier" | Chat |
| 5 | Link a calendar | Paste an Outlook (which holds Teams meetings) or Google ICS link; events appear with a guessed dress code | Calendar → Link calendar |
| 6 | Weather | Each event shows the forecast; "Suggest an outfit" adds a layer and the rain jacket when rain and cold are forecast, and warns about leather in rain | Calendar → Suggest an outfit |
| 7 | Close | Save an outfit, rate it, mark it worn | Chat → History |

**Two extras worth showing**

- **MCP:** in Claude Desktop with the FitFlow MCP server connected, ask "What's on my calendar this week, and what should I wear?" Claude calls `upcoming_events` and `suggest_outfit` against the same closet.
- **One app, three platforms:** the same build on an iPhone (Expo Go), an Android phone and a laptop browser, where the tabs become a sidebar.

**Suggestions for the demo**

- Use ICS links for the calendar demo, not a Microsoft sign-in. Full Outlook and Teams sign-in (Microsoft Graph) needs an Azure app registration and admin consent at many schools and companies, which can take days. The ICS route works with the same calendars today.
- Use your own test photos on a plain background. Gemini's free tier may keep inputs to improve Google's products.
- Create the Gemini key and the Atlas cluster at least a day early and run the demo once with them. The free Gemini tier allows only about 5–15 requests a minute ([source](https://www.activepieces.com/blog/gemini-api-rate-limits-for-every-tier-in-2026)), so a live room can hit the limit. The app then falls back to its built-in stylist instead of failing.
- Keep `SEED_DEMO=1` so the demo account always has 13 items and 3 upcoming events.

## Running it and how it was tested

The whole demo runs on one laptop with two commands and no keys. Adding a Gemini key and an Atlas address in `backend/.env` switches on the real AI and database without code changes.

```bash
# Terminal 1: API
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# Terminal 2: app
cd mobile
npm install
npx expo start    # w = web; scan the QR code with Expo Go on iPhone or Android
```

**Keys and accounts the team needs**

| What | Where | Setting |
| --- | --- | --- |
| Gemini API key (free) | [Google AI Studio](https://aistudio.google.com/apikey) | `GEMINI_API_KEY` |
| MongoDB Atlas free cluster | [mongodb.com](https://www.mongodb.com/en-us/pricing) | `MONGODB_URI`, then run `scripts/create_atlas_indexes.py` and set `VECTOR_SEARCH=atlas` |
| Sign-in secret | Any long random string | `JWT_SECRET` |
| Expo account (only for store builds) | expo.dev | `npx eas-cli@latest build` |

**Testing done**

- Backend: 21 automated tests pass (`python -m pytest -q`), with no warnings.
- App: TypeScript check passes with no errors; the web build compiles.
- End to end: the web build was driven in a 390 × 844 phone-sized browser against the running API, through create account, create profile, upload, settings, sign out, demo sign-in, chat, save, swap the shoes, calendar, link calendar, event suggestion, closet search and history; then at 1366 px for the sidebar layout. The browser logged no errors.
- Mockups: measured with a script at 390 px for page width, tap target size and text size, and checked by screenshot at phone and desktop size.

**Not tested live:** the build environment could not reach Google, MongoDB Atlas or Open-Meteo. The Gemini path was tested with a stand-in model response, the weather with a stand-in forecast, and the database with an in-memory MongoDB. One run with real keys before the demo is needed.

## Units setting

Settings now has a Units section, so people can choose between US and metric units. Data is still stored metric and converted only for display. The choice saves as soon as it's tapped.

| Setting | Options | Where it shows |
| --- | --- | --- |
| Temperature | Fahrenheit (°F) or Celsius (°C) | Calendar forecasts, stylist replies, weather warnings and reasons |
| Wind speed | mph or km/h | Calendar forecasts, stylist replies |
| Time | 12-hour (6:30 PM) or 24-hour (18:30) | Event times; the event form accepts "6:30 PM", "6pm" or "18:30" |
| Height | Inches or centimeters | Create profile and Edit profile |

- **Server:** new `backend/app/units.py`; the stylist rules, weather summary and Gemini instructions use the user's units. The four settings are part of the account settings (`temp_unit`, `speed_unit`, `time_format`, `length_unit`), and anything other than the listed options is rejected.
- **App:** new `mobile/src/lib/units.ts`; changes to Settings, Calendar and the profile form.
- **Default:** metric for existing and new accounts. Each person picks their units once in Settings.
- **Tests:** 2 new tests check that a chat reply shows °F and mph with no °C or km/h, and that the conversions are right; 21 tests pass. Checked in the browser on Settings, Calendar, the event form, Chat and Edit profile.

## Known limits and next steps

The demo covers the MVP list in the FitFlow document. These gaps are known and none blocks the demo.

**Known limits**

- **Calendar:** one-way import by ICS link. Repeating events show only their first date, and imported times use the server's time zone. Full two-way Outlook, Teams and Google sync needs Microsoft Graph and Google OAuth.
- **Shopping:** links open each store's search page for the missing item. There are no real product listings, prices or filters yet (stories 78–88).
- **Photos:** stored in MongoDB GridFS, which caps out at Atlas's 512 MB free storage. Photo addresses are hard to guess but not signed; move to cloud storage with signed links before real users.
- **Offline mode:** without a Gemini key, the type and material of an uploaded item come from the hint chip the user taps, not the photo. Only the colors are read from the pixels.
- **Event dates** are typed as text (2026-12-18, 18:30) with Today, Tomorrow and In a week shortcuts. A native date picker would be nicer.
- **Not built yet:** reminders before events (26), weekly planner and trip packing list (100–101), dark mode, and the future and admin stories (120–132).

**Recommended next steps**

1. Run once with a real Gemini key and Atlas cluster, and tune the stylist prompt on 20–30 real clothing photos.
2. Add push reminders the night before events with `expo-notifications`.
3. Replace the ICS link with Microsoft Graph and Google Calendar sign-in.
4. Move photos to cloud object storage with signed links.
5. Use ratings and worn history to re-rank outfits (story 106).
6. Add a shopping product source with price, size and availability.
