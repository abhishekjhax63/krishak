# KRISHAK — कृषक

**One Platform. Every Farmer. Every Field.**  
**एक मंच, हर किसान, हर खेत।**

KRISHAK is a bilingual (English / Hindi), offline-first AgriTech PWA combining interactive farm boundary mapping, live Open-Meteo weather intelligence, a deterministic Crop Risk Shield engine, server-side Gemini visual Crop Care interpretation, a Financial What-If Simulator, a Farm Digital Twin, a District Disaster Command Center with a constrained resource allocation solver, and a **Mandi Intelligence & Smart Selling Advisor** that surfaces real government AGMARKNET wholesale prices.

## Mandi Intelligence & Smart Selling Advisor

- **Data source (single source of truth)**: AGMARKNET (Directorate of Marketing & Inspection) via the `data.gov.in` Resource API, resource `9ef84268-d588-465a-a308-a864a43d0070`. The app **never fabricates, guesses or simulates a mandi price**.
- **Server-side only**: `server.ts` holds the API key (`DATA_GOV_API_KEY`, fallback `DATA_GOV_IN_API_KEY`). The key is never sent to the browser or the mobile bundle.
- **Module surface** (`MandiView`): header + location selector, search bar, commodity category tabs (all / vegetables / food grains / fruits / pulses / oilseeds / spices / other), **My Crop Prices** (auto-matched to the active saved field), latest reported mandi prices, market comparison, AI Market Advisor, price alerts, historical trend chart, and a data-source + reporting-timestamp footer.
- **Unit integrity**: prices are stored per quintal; the UI shows both ₹/quintal and ₹/kg using the exact `1 quintal = 100 kg` conversion. Wholesale mandi rates are explicitly distinguished from retail consumer prices.
- **Smart Selling Advisor**: `Gross = Quantity × Modal price`, `Net = Gross − (transport + loading + market fees + storage + other)`, `Profit = Net − cultivation cost` (profit is shown as `N/A` until a cultivation cost is supplied). Markets are ranked by **estimated net revenue**, not headline price. No selling price or profit is ever guaranteed.
- **AI Market Advisor**: the existing Gemini assistant is grounded on verified AGMARKNET records retrieved *before* answering. Every factual price answer includes market, reporting date, unit and source. Gemini is never allowed to invent a price.
- **Honest unavailable state**: without a configured key (or if the upstream API is down), the module shows an explicit `MISSING_API_KEY` / `UNAVAILABLE` state instead of any price. The last verified records are cached (IndexedDB) with their **original reporting date** and are never relabelled as today's data.

## Supabase (Postgres) backend integration

KRISHAK ships an additional **Supabase (Postgres)** data layer alongside Cloud Firestore.

- **Schema**: [`supabase/schema.sql`](supabase/schema.sql) — 23 tables mirroring the Firestore data model (farms, farm boundaries, crop observations/screenings, weather snapshots, risk reports/history, financial scenarios, district scenarios, resource inventories/allocations, notifications + preferences/deliveries, mandi alerts, …) plus indexes. It is idempotent (safe to re-run).
- **Security model**:
  - The browser **never talks to Supabase directly**. The Supabase **secret (service-role) key stays server-side** (`.env`, git-ignored) and is only ever read by `server.ts`.
  - **Row Level Security is enabled, deny-by-default**, on every table. Owner policies match only when a Firebase identity is bridged as a Supabase third-party auth provider (`auth.jwt() ->> 'sub'`). Today all access flows through the Express proxy using the service key.
  - **Current trust boundary**: the `/api/db/*` routes read the `ownerId` / `userId` from the caller and scope every query by it (same pattern as the existing `/api/monitoring/*` routes). Because the service key bypasses RLS, this is **not yet tamper-proof** — harden by verifying the caller's Firebase ID token server-side (or bridging Firebase into Supabase third-party auth) so RLS itself enforces ownership.
- **Server-side layer**: [`src/services/supabaseServer.ts`](src/services/supabaseServer.ts) — lazy client, camelCase ⇄ snake_case row mappers, and CRUD for farms (+ boundaries), risk history, notifications and mandi alerts.
- **HTTP API** (proxied — the key is never exposed):
  - `GET /api/supabase/status` — configuration + connectivity probe.
  - `GET|POST /api/db/farms`, `DELETE /api/db/farms/:id?ownerId=`
  - `GET|POST /api/db/risk-history`
  - `GET|POST /api/db/notifications`, `PATCH /api/db/notifications/:id/read`
  - `GET|POST /api/db/mandi-alerts`, `DELETE /api/db/mandi-alerts/:id?userId=`
- **Applying the schema**:
  ```bash
  PGPASSWORD='<db-password>' psql "$SUPABASE_DATABASE_URL" -f supabase/schema.sql
  ```
- **Environment**: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (safe to expose; reserved for future client bridging), `SUPABASE_SECRET_KEY` (**server-side only**), `SUPABASE_DATABASE_URL` (used only for migrations). When the secret key is absent, every `/api/db/*` route returns an honest `503` with `configured: false` instead of failing silently.
- **Current scope**: the data layer and API are live and verified end-to-end; the existing UI still reads/writes Firestore, so migrating the UI onto the Supabase API is a follow-up step (the endpoints are drop-in for the `src/services/*` adapters).

## Implemented Architecture & Limitations

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Framer Motion (`motion`), Recharts, Leaflet, `i18next`, `jsPDF`, `idb`, `vite-plugin-pwa`.
- **Backend (`server.ts`)**: Express + Vite middleware serving port `3000`.
  - `/api/health`: Reports whether `GEMINI_API_KEY` is configured.
  - `/api/weather`: Proxies Open-Meteo 7-day forecasts for real coordinates (never fabricates weather).
  - `/api/ai/crop-care`: Server-side `@google/genai` visual leaf/field interpretation with explicit non-diagnostic uncertainty disclosures.
  - `/api/ai/risk-explain`: Explains pre-computed deterministic risk scores in simple Hindi or English without altering numeric outputs.
  - `/api/ai/voice-intent`: Maps Hindi/English voice or text commands strictly onto an allowlisted set of application actions (including opening the Mandi Rates module).
  - `/api/optimize-resources`: Deterministic Marginal-Benefit Knapsack Solver enforcing inventory and budget constraints.
  - `/api/mandi/status`: Reports whether `DATA_GOV_API_KEY` is configured plus the last successful sync and history depth.
  - `/api/mandi/prices`: Server-side AGMARKNET proxy with state/district/commodity/market/date filters, pagination, 30-min cache, retries and normalisation (never returns a fabricated price).
  - `/api/mandi/history`: Historical modal-price series per commodity/market, built from verified snapshots.
  - `/api/ai/market-advisor`: Grounded Gemini market Q&A — retrieves real records first and answers only from them.
- **Database & Auth**: Firebase Auth + Cloud Firestore (`firebase-blueprint.json`, `firestore.rules`). A **Supabase (Postgres)** data layer is also integrated server-side (`supabase/schema.sql`, `/api/db/*`) — see above.
- **Known Limitations**:
  - `GEMINI_API_KEY` must be configured in **Settings > Secrets** for Gemini AI endpoints; otherwise, AI screens clearly report their unconfigured state and voice commands use the deterministic local parser.
  - `DATA_GOV_API_KEY` (free key from `https://data.gov.in/`) must be configured for the Mandi Intelligence module. Without it — or when the upstream API is unreachable — the module shows an explicit unavailable state and **no prices at all**, rather than fabricated data.
  - Copernicus Sentinel-2 API credentials are not configured, so the Digital Twin explicitly marks NDVI as `UNCONFIGURED` and never invents synthetic vegetation indices.
  - District Disaster Command Center uses clearly labeled simulated Bihar (Patna) village exposure scenarios for planning demonstrations.

## Running & Testing

```bash
npm install
npm run lint
npx --yes tsx --test src/utils/krishak.test.ts src/utils/mandiAdvisor.test.ts firestore.rules.test.ts
npm run build
npm run dev
```

## Verification status (last audited 2026-12-05)

- `npm run lint` (`tsc --noEmit`) → **clean**.
- `npx tsx --test …` → **23 / 23 passing** (geo area, risk, financial, resource optimiser, bilingual voice parsing, sowing advisor, mandi maths/honesty, Firestore rules).
- `npm run build` → **success** (Vite 8, PWA service worker precached).
- Live API checks against the running server:
  - `/api/health` → `geminiConfigured: true`.
  - `/api/weather` → real Open-Meteo payload (no fabricated fallback).
  - `/api/ai/voice-intent` → grounded Gemini reply in Hindi + English; weather and mandi questions **route** to the relevant screen instead of inventing a temperature or a price.
  - `/api/mandi/status` and `/api/mandi/prices` → honest `MISSING_API_KEY` state (no prices shown) because `DATA_GOV_API_KEY` is not configured in this environment.
- Farm-context propagation re-checked across every module: switching the active saved field now re-syncs the crop-stage field, the crop-scan crop, the financial scenario inputs and the mandi state filter (no stale values from the previous field).
- **Supabase integration verified end-to-end**: `supabase/schema.sql` applied to the project (23 tables, RLS enabled, grants applied). `GET /api/supabase/status` → `ok: true`; a farm (+ boundary), risk-history entry, notification and mandi alert were written, read back and deleted through `/api/db/*` — round-trips are faithful (no fabricated data). The test rows were removed afterwards.

## Hackathon Demo Flow

1. Launch **Hackathon Demo Mode** from onboarding or auth (`?autostart=1`).
2. Switch language instantaneously between **English** and **हिन्दी**.
3. Inspect the registered **Bihar Paddy Plot (Bihta, Patna)** and **7-day live Open-Meteo forecast**.
4. Open **Farms & Map** to draw polygon boundaries, test GPS/village search, or switch Street/Satellite base layers.
5. Open the floating **Voice Orb** and run `"Check my crop risk"` or `"मौसम दिखाओ"`.
6. Review **Risk Shield**, model scenarios in **Financial Sim**, run the **Disaster Command** allocator, and download bilingual **PDF Reports**.
7. Open **Mandi Rates** (sidebar / bottom navigation / say `"आज गेहूं का भाव"`) to view real AGMARKNET wholesale prices, compare markets, model a selling decision, and ask the grounded AI Market Advisor. If no `DATA_GOV_API_KEY` is configured, the module honestly reports the blocker instead of showing prices.
