# KRISHAK — कृषक

**One Platform. Every Farmer. Every Field.**  
**एक मंच, हर किसान, हर खेत।**

KRISHAK is a bilingual (English / Hindi), offline-first AgriTech PWA combining interactive farm boundary mapping, live Open-Meteo weather intelligence, a deterministic Crop Risk Shield engine, server-side Gemini visual Crop Care interpretation, a Financial What-If Simulator, a Farm Digital Twin, and a District Disaster Command Center with a constrained resource allocation solver.

## Implemented Architecture & Limitations

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Framer Motion (`motion`), Recharts, Leaflet, `i18next`, `jsPDF`, `idb`, `vite-plugin-pwa`.
- **Backend (`server.ts`)**: Express + Vite middleware serving port `3000`.
  - `/api/health`: Reports whether `GEMINI_API_KEY` is configured.
  - `/api/weather`: Proxies Open-Meteo 7-day forecasts for real coordinates (never fabricates weather).
  - `/api/ai/crop-care`: Server-side `@google/genai` visual leaf/field interpretation with explicit non-diagnostic uncertainty disclosures.
  - `/api/ai/risk-explain`: Explains pre-computed deterministic risk scores in simple Hindi or English without altering numeric outputs.
  - `/api/ai/voice-intent`: Maps Hindi/English voice or text commands strictly onto 12 allowlisted application actions.
  - `/api/optimize-resources`: Deterministic Marginal-Benefit Knapsack Solver enforcing inventory and budget constraints.
- **Database & Auth**: Firebase Auth + Cloud Firestore (`firebase-blueprint.json`, `firestore.rules`).
- **Known Limitations**:
  - `GEMINI_API_KEY` must be configured in **Settings > Secrets** for Gemini AI endpoints; otherwise, AI screens clearly report their unconfigured state and voice commands use the deterministic local parser.
  - Copernicus Sentinel-2 API credentials are not configured, so the Digital Twin explicitly marks NDVI as `UNCONFIGURED` and never invents synthetic vegetation indices.
  - District Disaster Command Center uses clearly labeled simulated Bihar (Patna) village exposure scenarios for planning demonstrations.

## Running & Testing

```bash
npm install
npm run lint
npx --yes tsx --test src/utils/krishak.test.ts firestore.rules.test.ts
npm run build
npm run dev
```

## Hackathon Demo Flow

1. Launch **Hackathon Demo Mode** from onboarding or auth (`?autostart=1`).
2. Switch language instantaneously between **English** and **हिन्दी**.
3. Inspect the registered **Bihar Paddy Plot (Bihta, Patna)** and **7-day live Open-Meteo forecast**.
4. Open **Farms & Map** to draw polygon boundaries, test GPS/village search, or switch Street/Satellite base layers.
5. Open the floating **Voice Orb** and run `"Check my crop risk"` or `"मौसम दिखाओ"`.
6. Review **Risk Shield**, model scenarios in **Financial Sim**, run the **Disaster Command** allocator, and download bilingual **PDF Reports**.
