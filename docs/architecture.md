# Vegan Tools — Architecture & Engineering Guide

This document provides a comprehensive technical overview of the **Vegan Tools** platform architecture, data flows, restaurant discovery lifecycle, and deployment infrastructure.

---

## 🏗️ 1. High-Level System Architecture

Vegan Tools is built as a TypeScript monorepo with high separation of concerns:

```text
vegan-tools/
├── apps/
│   ├── api/          # Node.js + Fastify backend server
│   │                 # - Geoapify & OpenStreetMap place search
│   │                 # - Gemini 3.0 / 3.1 Flash-Lite extraction & OCR
│   │                 # - Google Search Grounding for official website resolution
│   │                 # - Deterministic HTML/PDF web crawler with SSRF protection
│   │                 # - Supabase PostgreSQL + Storage persistence
│   └── web/          # React 19 + Vite + plain CSS frontend (design tokens in src/tokens.css)
│                     # - Leaflet interactive map with custom clustering & anchor pins
│                     # - Basemap chain: CARTO Voyager, Geoapify, OpenFreeMap (light/dark)
│                     # - PWA service worker with offline precaching
│                     # - Bilingual i18n (Catalan & English)
│                     # - Adaptive 420ms search debouncing & bottom sheet UX
├── packages/
│   └── domain/       # Pure domain logic & shared Zod schemas
│                     # - Ingredient dictionary & deterministic rule engine
│                     # - Restaurant candidate & menu data structures
│                     # - Review scoring & aggregate stats schemas
└── supabase/         # PostgreSQL schema migrations & storage bucket definitions
```

---

## 🧭 2. Restaurant Search & Menu Discovery Lifecycle

The core value proposition of Vegan Tools is providing **verified, auditable menu sources** directly from the restaurant's primary website or physical menu, rather than relying on stale third-party reviews.

### End-to-End Discovery Pipeline

```mermaid
flowchart TD
    A["1. Map/Search Query (Geoapify Places API)"] --> B["2. User selects restaurant / clicks 'Menu'"]
    B --> C{"Cached menu already exists?"}
    
    C -- YES --> D["Instant Menu Display (0ms latency, 0 Gemini tokens)"]
    
    C -- NO --> E{"Valid official website provided by Geoapify/OSM?"}
    
    E -- YES --> G["Crawl Menu (WebsiteMenuDiscoverer)"]
    E -- NO --> F["GoogleSearchRestaurantWebsiteFinder (Gemini + Google Search Grounding)"]
    
    F --> H{"Official domain found?"}
    H -- YES --> G
    H -- NO --> I["Prompt user for Camera Photo / PDF Upload"]
    
    G --> J{"Readable HTML text or PDF found?"}
    J -- YES --> K["Semantic Dish Analysis (Gemini Flash-Lite)"]
    J -- NO (Broken URL / No menu) --> L["Retry with alternative URL grounding"]
    
    L --> G
    
    K --> M["Store in Collaborative Cache + Present to User"]
    I --> N["Mobile Photo / Gemini Multimodal OCR"] --> M
```

### Detailed Pipeline Stages

#### Stage 1: Location & Place Search (`GET /v1/restaurants/search`)
1. **Debounced Querying**: The frontend debounces user input by **420 ms** before dispatching a search request.
2. **Primary Provider (Geoapify Places API v2)**:
   - Queries `https://api.geoapify.com/v2/places` with categories `catering.restaurant`, `catering.cafe`, `catering.fast_food`, `catering.bakery`, `catering.ice_cream`.
   - A search by name asks the geocoder's autocomplete (branches of a chain, towns) and, with a location, `/v2/places` with that name within 10 km, both at once; the second gets less time when the bundled list has that very name and only a few like it. The kind of place is dropped from the second ("Restaurant Bella's" → "Bella's", `search-text.ts`).
   - Filters by circular coordinates (`circle:lon,lat,radius`) with proximity bias.
   - Extracts structured diet tags (`diet.vegan`, `diet.vegetarian`) and official contact URLs.
3. **Bundled list (Overture Maps)**: every search by name also looks in `apps/api/data/places.tsv.gz` (places to eat in Catalonia and Andorra, `places-index.ts`), whatever the other providers answer. It matches without accents or apostrophes and never says that a place is vegan. Refresh it with `scripts/build-places-index.py`.
4. **Transparent Fallback (OpenStreetMap + Curated List)**:
   - If `GEOAPIFY_API_KEY` is not present or rate-limited, queries the curated in-memory catalog, Komoot Photon, and Overpass spatial APIs.

#### Stage 2: Official Website Resolution (`POST /v1/restaurants/resolve`)
1. **Cache Verification (`RestaurantMenuCache`)**: Checks if the restaurant menu was already analyzed by any user, before any website search. If found, returns immediately. Menus analysed before 23 November 2026 (no second review of vegan dishes) are read again. A place without a menu of its own gets the one read for another place of its brand, with a notice that it may vary: same name and same website page (`brand-menu.ts`).
2. **Website Validation**: If a valid official website URL is already attached, it proceeds to crawling. A menu with a page for each section is read whole (up to 12 pages); if one of them cannot be opened, the menu is shown but not shared. From a page of links such as Linktree, only the links to the menu are followed (`menu-discovery.ts`).
3. **AI Grounding (`GoogleSearchRestaurantWebsiteFinder`)**:
   - If the website is missing or comes from an aggregator (e.g. TripAdvisor, TheFork, Glovo, Instagram), the backend invokes **Gemini Flash-Lite with real-time Google Search Grounding** (`tools: [{ googleSearch: {} }]`). It keeps the address the model answers, never a directory it consulted, and drops it if the page opens and does not mention the place.
   - Filters out third-party directories and extracts only the restaurant's own official domain or direct menu page.

#### Stage 3: Deterministic Crawling (`WebsiteMenuDiscoverer`)
1. Fetches the homepage and extracts navigation links matching menu keywords (`/carta`, `/menu`, `/plats`, `/food`, `/dishes`, `.pdf`).
2. Follows links up to depth 2, downloads HTML/PDF, strips headers/footers/cookies, and scores visible text. Pages are judged in order, with the next three already downloading.
3. Enforces strict **SSRF protection** against private subnets (`127.0.0.1`, `10.0.0.0/8`, `192.168.0.0/16`, AWS metadata `169.254.169.254`).

#### Stage 4: Semantic Analysis & Collaborative Caching (`MenuAnalyzer`)
1. The clean text, PDF or image is read in three steps (`step-menu-analyzer.ts`): **DeepSeek**, through OpenRouter, copies the dishes as printed; **Gemini Decision 2** judges each one with the original in front of it; **GPT-6 Luna**, also through OpenRouter, translates them. Gemini Flash-Lite copies PDFs, small photos and what DeepSeek cannot. The pages of a PDF that repeat the menu in another language are taken out first, without AI (`pdf-pages.ts`). A dish that the judge calls vegan becomes unknown when the PDF draws the menu's vegan mark next to others and not next to it, also without AI (`pdf-marks.ts`). In a photo, or a PDF where that cannot be looked for, a dish that often has something animal (croquettes, som tam) is unknown unless the menu says "vegan" in words. Without `OPENROUTER_API_KEY`, or if a step fails, Gemini Flash-Lite does everything in one call (`menu-analyzer.ts`).
2. Each dish gets a verdict (`vegan`, `probably_vegan`, `vegetarian`, `probably_vegetarian`, `non_vegetarian` or `unknown`). A change that would make a dish vegan or vegetarian is kept apart, in `modifications`: said by the menu, or suggested by the app and marked as such, to ask the restaurant.
3. Results are saved to **Supabase** / shared cache so subsequent users receive instant results. A saved menu goes through the current dish rules again each time it is served (`shared-menu.ts`), which can only lower a dish.

#### Fallback: Physical Menu / Blackboard OCR
- When a restaurant has zero digital presence, users can snap a photo with their phone. Gemini multimodal OCR processes the photo in ~1.5 seconds and saves it for the community.

---

## 🔒 3. Security & Privacy Architecture

- **Zero-Tracking & GDPR Compliance**: User GPS coordinates and search queries are processed ephemerally in-memory and never stored in user profiles or sold to advertisers.
- **SSRF (Server-Side Request Forgery) Defense**: The web crawler strictly blocks private IP ranges, local loopbacks, and non-HTTP protocols.
- **Storage Lifecycle**: User-uploaded raw menu originals in Supabase Storage are automatically marked with an expiration retention policy.

### Gemini Calls (`apps/api/src/gemini.ts`)

Photos, links, product and brand searches, labels and menus share one fallback policy: out of quota moves to the next model at once, a model that is slow to answer gets the next one started alongside it, and the first answer wins.

### Basemap (Map Tiles)

- **Preference (Nils)**: CARTO Voyager first, then Geoapify OSM Bright Smooth, then OpenFreeMap. The app tries them in that order and moves to the next one if a source fails. Implemented in `apps/web/src/utils/basemap.ts`.
- **Chain** (the first working source wins):
  1. **CARTO Voyager** (raster, `basemaps.cartocdn.com`; `dark_all` in dark mode). Needs `VITE_CARTO_API_KEY`: CARTO now requires a free key for raster tiles.
  2. **Geoapify OSM Bright Smooth** (raster, `maps.geoapify.com`). Needs `VITE_GEOAPIFY_API_KEY` (free plan: 3,000 credits/day).
  3. **OpenFreeMap** vector tiles (`tiles.openfreemap.org`, `positron` / `dark`): no key, no usage limits. Drawn by MapLibre GL inside Leaflet's tile pane via `@maplibre/maplibre-gl-leaflet`, `import()`ed on map mount into the `vendor-maplibre` chunk. Needs WebGL.
  4. **OSM raster** `tile.openstreetmap.org` (CSS-inverted in dark mode). Last resort only, never the default, to keep within the OSM tile usage policy.
- **Automatic fallback**: a raster source is abandoned after 6 tile errors before any tile loads (missing key, invalid key, quota, blocked network). A vector source is abandoned if MapLibre fails to load or its style fails before the first load (server down, blocked host). Keyed sources without a key are skipped.
- **Keys in the browser**: `VITE_*` values are compiled into the public bundle. Restrict each key to our domain (HTTP referrer) in the provider's dashboard. Without keys the map uses OpenFreeMap, so the app still works.
- **Planned, not implemented**: Protomaps (self-hosted PMTiles via `@protomaps/leaflet`) as a further option. The public planet file is about 120 GB and the hosted API needs a key, so it needs a decision on where the file lives first.
- **Attribution**: "© OpenFreeMap © OpenMapTiles © OpenStreetMap" (or the equivalent credit of the active source), without the "Leaflet" prefix.
- **Offline**: Workbox caches styles/TileJSON (`StaleWhileRevalidate`) and versioned tiles, fonts and sprites (`CacheFirst`) in `apps/web/vite.config.ts`.

---

## ⚙️ 4. Environment Variables Reference

The Gemini models are not configured here: they are chosen in `apps/api/src/gemini-models.ts`. Compare a candidate with `npm run eval:models -- <model>`. The models that review dishes are compared with `npm run eval:reviewers`. The `triar-model` skill says what a new model must pass.

| Variable | Purpose | Example |
| :--- | :--- | :--- |
| `GEOAPIFY_API_KEY` | Primary restaurant search and place details | `a1b2c3d4e5f6...` |
| `GEMINI_API_KEY` | Google GenAI API key for OCR, search grounding, and dish classification | `AIzaSy...` |
| `OPENROUTER_API_KEY` | DeepSeek, which copies menus, and GPT-6 Luna, which translates them. Empty = Gemini reads them alone, for about ten times the price | `sk-or-...` |
| `GEMINI_DAILY_BUDGET_USD` | Most that Gemini and OpenRouter may cost per UTC day; then recognition stops until the next day (`gemini-budget.ts`). Empty = no limit. Set it wherever the key belongs to a project with billing | `0.05` |
| `DEFAULT_RESTAURANT_NEAR` | Default city bias when searching without location | `Barcelona` |
| `WEB_ORIGIN` | Allowed CORS origins for API requests | `https://vegantools.org,http://localhost:5173` |
| `VITE_API_URL` | API base URL for the frontend bundle | `https://api.vegantools.org` |
| `SUPABASE_URL` | Supabase PostgreSQL project URL | `https://xyzcompany.supabase.co` |
| `SUPABASE_SECRET_KEY` | Supabase server secret key (`service_role`) | `sb_secret_...` |
| `MENU_SOURCE_DIR` | Local disk fallback for menu uploads when Supabase is disabled | `./data/menu-sources` |

---

## 📡 5. API Endpoints Reference

### Restaurants & Discovery
- `GET /health` — Health check endpoint (`200 OK`).
- `GET /health/writes` — Whether what people write is being saved. It writes a counter, and answers `503` if it cannot, if there is no database, or if Supabase has rejected any write since yesterday (UTC), with the tables. One rejection keeps it red until a whole UTC day has passed without any, also after a fix or a passing outage; the answer gives them per day.
- `GET /v1/location/approximate` — Approximate location from the hosting proxy's headers, or Barcelona. The visitor's IP is never sent to a third party.
- `GET /v1/restaurants/curated` — Featured curated restaurants sorted by user distance.
- `GET /v1/restaurants/search` — Search restaurants by name, keywords, radius, and coordinates.
- `GET /v1/restaurants/curated/changes` — Curated restaurants that people have corrected or closed, to update the copy bundled in the web app.
- `POST /v1/restaurants/:id/edit` — Correct or close a restaurant for everyone (account needed).
- `POST /v1/restaurants/custom` — Add a restaurant for everyone (account and a street address needed).
- `POST /v1/restaurants/resolve` — Resolve place identity and verified official website via AI search grounding.

### Menus & OCR
- `POST /v1/menus/discover` — Crawl restaurant website to extract HTML menus or PDF links.
- `POST /v1/restaurants/:id/menu/refresh` — Read a saved menu again from its own website. The same files: only `sourceCheckedAt` changes, with no AI. Anything else is read, and replaces the saved menu only as `menu-refresh.ts` allows.
- `POST /v1/menus/analyses` — Start AI extraction of uploaded PDF or image menu files.
- `GET /v1/menus/analyses/:id` — Poll a menu while it is read: `stage` and the dishes so far; with `seen=N` it answers as soon as there are more than N. Dishes that may be vegan are `unknown` + `checking` until the second review ends.
- `PATCH /v1/menus/analyses/:id` — Edit dish details, names, prices, or dietary verdicts.
- `POST /v1/menus/:id/dishes/:dishId/feedback` — Correct a dish, with bilingual polishing: for everyone with `restaurantId` and an account, otherwise only in that copy of the menu.
- `POST /v1/menus/:id/dishes/:dishId/report` — Say that a dish is wrongly classified, without an account. It goes to `dish_reports` to be reviewed ([dish-reports.md](./dish-reports.md)) and does not change the menu.
- `POST /v1/menus/:id/notes` — Save restaurant community notes (`communityNotes`, `communityNotesCa`).
- `POST /v1/menus/:id/publish` — Publish menu with a public slug.
- `GET /v1/public/menus/:slug` — Read published menu without requiring edit tokens.
- `GET /v1/menu-sources/:menuId/:storedName` — Stream original uploaded source PDF/image.

### Reviews & Community
- `GET /v1/restaurants/:restaurantId/reviews` — Fetch paginated reviews and leaf score statistics.
- `POST /v1/restaurants/:restaurantId/reviews` — Submit or update an authenticated review (0.5–5 leaves).
- `DELETE /v1/restaurants/:restaurantId/reviews` — Delete a user's own review.
- `GET /v1/users/me/export` — Everything stored about the signed-in user (reviews, visits, Top 4).
- `DELETE /v1/users/me` — Delete the signed-in user's reviews, visits, Top 4 and Supabase Auth account.
- `GET /v1/users/:userId/visits` — The user's own diary (owner's token required).

### Products & Ingredients
- `GET /v1/products/:gtin` — Product and verdict by barcode: Open Food, Beauty and Products Facts asked at once, answering with the first that has it (each barcode is in only one); without ingredients, a web search for the published list (accepted only if the cited page contains it), judged by Gemini Decision 2 (`product-resolver.ts`).
- `POST /v1/products/:gtin/correction` — Correct the verdict and the reason of a barcode for everyone (account needed).
- `POST /v1/ingredients/classify` — Judge a typed ingredient list with Gemini Decision 2 (`ingredient-judge.ts`); 503 when it cannot be asked.
- `POST /v1/ingredients/extract` — OCR ingredient text from a photographed product label.
- `POST /v1/recipes/veganize` — Substitute non-vegan ingredients with plant-based alternatives.
- `POST /v1/scan/photo` — Universal camera: what a photo shows (label, food, cosmetic, clothing, activity, place, menu) and whether it involves animals.
- `POST /v1/scan/url` — What an unknown scanned link is (page downloaded with SSRF protection and classified).
- `GET /v1/brands/cruelty-free?name=` — Whether a cosmetics brand tests on animals, with web sources.

---

## 🎯 6. Reliability, Evidence Hierarchy & Classification Standard

In safety-critical dietary classification, **a false positive is dangerous**. Declaring a non-vegan item as "vegan" violates user trust and ethical boundaries.

### The Strict Precautionary Standard (Conservative Evidence-Based Classification)
- Classification follows a **strict precautionary principle**: when evidence is incomplete or doubtful, verdicts remain conservative.
- Ambiguous ingredients without verifiable provenance are explicitly marked as `PROBABLY_VEGAN` or `UNKNOWN`.
- Absence of a recognized animal ingredient is **never** sufficient on its own to declare an item `VEGAN`.
- Definitive verdicts (`VEGAN` or `NOT_VEGAN`) require verified provenance according to the Evidence Hierarchy below.

### How vegan a restaurant is
- **Curated catalog** (`packages/domain/src/data/featured/`): 100 % vegan by contract (`npm run audit:pins`).
- **Places that say it themselves** (`apps/api/src/confirmed-vegan.ts`): outside the catalog, checked one by one, matched by name and position.
- **OpenStreetMap**: never makes a place 100 % vegan on its own. `diet:vegan` (`only`, `yes` or `limited`) and a `vegan` cuisine mean vegan options (`vegan_options` tag). `diet:vegetarian=only` is a vegetarian place.
- **Name of the place**: never makes it 100 % vegan. "Vegan" in a name is at most a hint of vegan options.
- **Inheriting curated data**: a search result is the curated venue only with the same name (ignoring accents and punctuation) within 300 m (`findCuratedVenue`, `apps/api/src/curated-restaurants.ts`).
- **Menu analysis**: the "100 % vegan restaurant" context (every dish vegan, no dish review, cached for everyone) applies only to curated and confirmed venues (`trustedRestaurantDiet`), never to what a client sends. A pasted link or QR code that comes without a restaurant gets it when the address is a curated venue's own domain (`curatedWebsiteDiet`). When the restaurant is known, its website never counts: the search may have found the wrong one.
- **Listed as vegan but not curated** (OpenStreetMap, or people's corrections): its menu is read dish by dish like any other, and a dish that sounds like meat or cheese is shown as unknown instead of not vegan (`doubtAnimalDishes`). No dish becomes vegan because of the listing. The shared cache keeps the dishes as they were read, with what the server knew about the place (`listedAsVegan`).
- **Web**: list label, map panel badge, pin colour and the "Vegan" filter share one reading (`getRestaurantDiet`, `packages/domain/src/restaurant-diet.ts`).

### Strict Evidence Hierarchy
When evaluating product packages, barcode registries, and restaurant menus, sources are prioritized in strict descending order:
```text
1. Recognised Third-Party Certification (e.g. V-Label, Vegan Society sunflower)
2. Current Official Manufacturer / Restaurant Statement
3. Packaging Label verified by a Human Reviewer
4. Provenanced Open Database Records (e.g. Open Food Facts)
5. Automated LLM Extraction & Web Search Grounding
```

> [!IMPORTANT]
> Lower layers may suggest candidates and highlight potential contradictions, but they can **never** silently promote themselves above higher assurance tiers.

### When the information is missing
The best possible answer is `PROBABLY_VEGAN`, never `VEGAN`, and only in these cases (`product-resolver.ts`):
- **A brand that is all vegan**: a page of its own website says, without exceptions, that all its products are. The API downloads the page and checks it; a "100% vegan" on its own is not enough.
- **An object with nothing plausibly animal** (a video game, a light bulb): the AI has no concern about it. With any concern (glue, animal skin, beeswax) the answer is `UNKNOWN`, also in photos and links. Clothes, food and cosmetics are never judged by their name.

A dish that only says "Paella" or "Brou" is `UNKNOWN`, and one that usually has dairy, egg or stock ("croquetes de bolets") is at most `PROBABLY_VEGAN`, unless the menu says that it is vegan. Not in places that are 100 % vegan or listed as such (`doubtVagueDishes`).

### Ingredient Classification Rules (`@vegan-tools/domain`)
- **Slaughter & Meat Derivatives**: Any ingredient derived from slaughtered animals (e.g. gelatin, carmine/E120, shellac/E904, rennet, animal lard) immediately yields `NOT_VEGAN` and `NON_VEGETARIAN`.
- **Dairy, Eggs & Bee Products**: Ingredients such as whey, casein, albumen, lysozyme, beeswax and honey yield `VEGETARIAN` and `NOT_VEGAN`.
- **Dual-Origin Additives**: Additives that can be synthesized from either animal fats or plant oils (such as Mono- and diglycerides of fatty acids / **E471**, stearic acid, glycerin, vitamin D3, L-cysteine / E920) yield `PROBABLY_VEGETARIAN` (possibly animal) unless the label declares a plant origin ("lecitina de gira-sol", "E471 (palma)").
- **Precautionary Allergen Statements**: Statements such as *"May contain traces of milk or eggs"* describe shared equipment cross-contact rather than intentional recipe ingredients. Under standard vegan guidelines, they do not invalidate an ethical `VEGAN` verdict, but are flagged separately as precautionary trace information (strictly informational; not a clinical guarantee for severe food allergies or coeliac disease).

### Data Lifecycle & Auditability
- **Immutable Product Revisions**: Product modifications create a new historical revision rather than destructively overwriting previous entries.
- **Raw Uploads**: Photographed images and PDFs are kept in private storage. They are deleted only when `MENU_SOURCE_RETENTION_DAYS` is set on the API (deletion cannot be undone).
- **Auditable Citations**: Every structured output links back to its verified `sourceUrl`, extraction timestamp, and rule engine version.

---

### Security rules
- **Changing what others see needs an account**: corrections and notes on a published menu, uploaded menus that enter the shared cache, corrections to restaurants, dishes and scanned products, closures and added restaurants. Anonymous visitors work on their own draft.
- **Anonymous menu reading is shared only from the server's own data**: the website crawled must be the one the API already knows for that restaurant (`known-restaurants.ts`), never just what the request says.
- **Corrections are rows, never overwrites** (`community-edits.ts`): any account can make them alone, up to 20 a day, and one change or all of an account's can be undone ([`backup.md`](./backup.md)). They are laid over the provider's data when the API answers. A website given by a person is never "known", and a place that people call vegan does not make the menu analyser treat every dish as vegan.
- **A product keeps what its sources said**: a correction goes on top of the answer (`correctProduct`), so it survives a new classifier version and can be undone. One account can also raise a product to vegan, as with dishes.
- **The database only answers the API.** Supabase's public key is in the web app, so anyone has it: it signs people in and reads the four tables of the keep-alive workflow, nothing else. `real-schema.test.ts` fails if a migration opens more.
- **A review is signed with the account's handle** (`accountUsername`), never with a name from the request. Reserved names are checked there again, because people can edit their own account data. Two accounts can still have the same handle.
- **Text from outside is never HTML**: restaurant names come from OpenStreetMap. The production web build also carries a Content Security Policy (`vite.config.ts`).
- **Downloaded HTML** is parsed with linear-time helpers (`html-scan.ts`) and capped while it downloads.
- **Rate limits** count the address set by the edge (`client-ip.ts`), never `X-Forwarded-For`. If the API leaves Render, change it there.

---

## 🧪 7. Ingredient Classification (`packages/domain`)

Typed ingredient lists and the lists of barcode products are judged by Gemini Decision 2 (`ingredient-judge.ts`, `decision.ts`): one call asks what the whole list is, which gives the verdict, and where each ingredient comes from, which gives what is underlined. It is never more than `probably_vegan`, and a list that cannot be judged is `unknown`. The rules below judge photographed labels (together with the model that reads them), menu dishes and recipes:

1. **Hand-written dictionary** (`ingredient-dictionary.ts`): ~30 ingredients with explanations, E-numbers and substitutions.
2. **Open Food Facts animal lexicon** (`animal-lexicon.ts`, generated by `npm run build:lexicon`): ~4,570 animal-derived terms in Catalan, Spanish, English, French, German, Italian and Portuguese (and some Galician), with everyday words the taxonomy lacks ("Eier", "uovo") added by hand in the script. Plant products named after animal ones ("llet de coco", "rice milk") are not flagged.
3. **Hand-written menu words** (`menu-terms.ts`): Catalan and Spanish cuts, cured meats, fish, cheeses, desserts and dishes that the lexicon does not know ("llom", "llagostins", "maionesa"). A dish that is only usually animal ("croquetes", "flam") reads as "needs confirmation", never as not vegan; a vegan word, and for some dishes a plant named right after ("hamburguesa de llenties"), settles it. Words that mean something else in another label language are listed with their context or left out.
4. **No match is not proof**: a list with no recognised animal ingredient is `probably_vegan` and never definitive. Only a verified vegan claim yields `vegan`. When the whole list is in a language the words do not cover (Dutch, Polish, Japanese…), the answer is `unknown` (`label-language.ts`). It spots everyday label words and other alphabets, so a short list in an uncovered Latin-alphabet language can still slip through as `probably_vegan`.

`golden-benchmark.test.ts` runs this classifier on 182 hand-written labels and fails CI if an animal product reads as vegan. Measurements: [`docs/benchmark-results.md`](./benchmark-results.md).

---

## ✅ 8. Quality & Speed Standard

What "good enough to ship" means, and which check enforces each part. CI runs all of it on every pull request; `npm run check` runs the same gates locally.

### Test layers

| Layer | Tool | Catches | Runs in |
| :--- | :--- | :--- | :--- |
| Unit and component | Vitest (+ jsdom) | Logic, rendering, error states of one component | `npm test`, CI `Tests` (files in parallel only in CI) |
| Database contract | Vitest + embedded Postgres (`real-schema.test.ts`) | A store writing a column, type or relation that the migrations do not have | `npm test` |
| Golden classification set | Vitest (`golden-benchmark.test.ts`) | Any animal product read as vegan; classifier speed | `npm test` |
| End to end | Playwright (`e2e/`) | Real browser flows on a **desktop** and a **mobile** (Pixel 7, touch) profile, the scanner through a fake camera, speed budgets, new accessibility failures (axe) | `npm run test:e2e`, CI `E2E` |
| Production | `npm run smoke:api` | The deployed API does not answer, or Supabase rejects what people write (`/health/writes`) | GitHub, twice a day (`production-smoke.yml`), and by hand after a deploy |
| Real-world scans | `npm run eval:scan`, `npm run eval:labels`, `npm run eval:menus` | Real barcodes, links and cosmetics brands (`eval/scan-cases.json`); photos of real ingredient labels (`eval/label-cases.json`); real menus vs look-alikes (`eval/menu-links.json`). Spend Gemini quota | By hand, against an API without Supabase |
| Restaurant search | `node scripts/eval-restaurant-search.mjs <API URL>` | 100 real Barcelona restaurants (`eval/restaurant-search.json`), each searched by its name in up to three spellings. Spends Geoapify quota | By hand |
| Camera frames | `scripts/bench-barcode-formats.ts`, `scripts/read-frame.ts` | Reader speed per format; why a saved real frame is or is not read | By hand |

Rules:

- **A feature that uses a device API** (camera, geolocation, file pickers) needs an E2E test in both profiles. Mocking the component in a page test is not coverage of that component: the scanner camera broke in October 2026 on every device without a native `BarcodeDetector`, and the only test mocked `BarcodeCamera` away.
- **Nothing is shown as saved until it is.** A write that fails is told to the person, or stays pending and is sent later (`utils/diary.ts`). An empty `catch` is only for failures that lose nothing.
- **Every write to a Supabase table goes through `databaseFetch`** (`getSupabaseClient()` already uses it), so that a rejected one is counted even if the code ignores the error. An expected rejection must be left out there, or the production check fails for nothing.
- **E2E tests start with the API unreachable** and mock only what they need. Pages must render, and throw no uncaught error, when the API is down or cold.
- **Known gap**: the fake camera exists only in Chromium, so iPhone Safari is covered through the same code path (ZXing-C++ in WebAssembly through the `barcode-detector` ponyfill, which Chromium on Linux and Windows also uses) but not by a real WebKit run.

### Speed targets

Measured on a mid-range phone profile (Pixel 7 with 4x CPU throttling). *Target* is what users should get; *CI ceiling* is the loose limit that fails the build, so a slow CI machine does not make tests flaky.

| Measure | Target | CI ceiling | Nov 2026 |
| :--- | :--- | :--- | :--- |
| Home largest contentful paint | ≤ 2.5 s | 6 s | 3.7 s |
| Map visible (`/map`) | ≤ 3 s | 12 s | 5.2 s |
| Barcode scan to product shown | ≤ 3 s | 15 s | ~2 s |
| API, warm, search and product lookup | ≤ 1 s | — | 0.3–1.0 s |
| Ingredient classification, one label | ≤ 5 ms | 182 labels < 1 s | ~0.9 ms |

JavaScript downloaded per route (gzip) is the hard gate, because it is deterministic and is what makes a phone slow:

| Route | Budget | Nov 2026 |
| :--- | :--- | :--- |
| `/` | 320 kB | 304 kB |
| `/scanner` | 300 kB | 273 kB (291 kB in Dec 2026) |
| `/recipes` | 305 kB | 289 kB |
| `/resources` | 290 kB | 200 kB |
| `/map` | 700 kB | 665 kB (MapLibre is ~290 kB of it) |

Raising a budget is allowed, in the same change that needs it, with the reason in the commit message. Measures below target have a GitHub issue.

Not covered yet: Render cold starts (about a minute after 15 idle minutes on the free plan) and menu analysis with Gemini, which depends on the restaurant's website and is not run in CI to avoid spending quota.

---

## 🚀 9. Production Deployment

### Frontend (Render Static Site / Cloudflare Pages)
- **Root Directory**: `/`
- **Build Command**: `npm run build -w @vegan-tools/domain && npm run build -w @vegan-tools/web`
- **Publish Directory**: `apps/web/dist`
- **Environment Variables**:
  - `VITE_API_URL=https://vegan-tools-api.onrender.com`
  - `VITE_SUPABASE_URL=https://ictqmbgzaxmixhkazdce.supabase.co`
  - `VITE_SUPABASE_ANON_KEY=<clau anon/publicable de Supabase>`
- **SPA Rewrite**: `/*` → `/index.html`

### Backend (Render Web Service)
- **Runtime**: Node.js (v22+)
- **Build Command**: `npm ci && npm run build -w @vegan-tools/domain && npm run build -w @vegan-tools/api`
- **Start Command**: `npm run start -w @vegan-tools/api`
- **Keep-Alive**: Set up an external uptime ping (e.g. `cron-job.org` or `Better Stack`) to `/health` every 10–14 minutes during active hours to avoid free-tier cold starts.

