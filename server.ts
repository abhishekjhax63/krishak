import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type, type GenerateContentParameters } from '@google/genai';
import { optimizeDistrictResources } from './src/utils/resourceOptimizer.ts';
import {
  calculatePolygonAreaHectares,
  calculatePolygonCentroid,
  type LatLngPoint,
} from './src/utils/geo.ts';
import {
  deriveInitialPlotPlacement,
  getOfficialBhulekhPortal,
  type OsmFarmlandPolygon,
} from './src/utils/bhulekhPortals.ts';
import {
  inferIrrigationFromText,
  inferSoilTypeFromText,
  parseBhulekhTextDeterministic,
} from './src/utils/bhulekhParser.ts';
import { convertAreaToHectares, type LandAreaUnit } from './src/utils/sowingAdvisor.ts';
import {
  ALL_VOICE_RESPONSE_ACTIONS,
  parseVoiceCommandDeterministic,
} from './src/utils/voiceCommands.ts';
import { createMonitoringService } from './src/services/monitoringJob.ts';
import { SIMULATED_DISASTER_VILLAGES } from './src/services/demoData.ts';
import type { FarmRecord } from './src/services/demoData.ts';
import type { LiveWeatherData } from './src/services/weatherService.ts';
import type { DailyForecastPoint } from './src/utils/riskEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getGeminiClient(apiVersion?: 'v1' | 'v1beta' | 'v1alpha'): GoogleGenAI | null {
  const rawKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  const apiKey = typeof rawKey === 'string' ? rawKey.trim() : '';
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.length < 10) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
      // The SDK retries 5xx up to 5 times by default and honours the provider's
      // RetryInfo delay, so one overloaded model (503) can block a call for
      // minutes while the chat UI waits. Disable those retries and cap the
      // socket timeout so a bad candidate fails fast and we move to the next.
      timeout: 15000,
      retryOptions: { attempts: 1 },
    },
  });
}

/* ==========================================================================
   AI MODEL RESOLUTION
   The Gemini model catalogue changes over time, so we never hardcode a single
   model id. Instead we discover the models actually available to the configured
   key and pick a conversational one, with env overrides for operators.
   ========================================================================== */

const ENV_TEXT_MODEL = (process.env.GEMINI_TEXT_MODEL || '').trim();
const ENV_TTS_MODEL = (process.env.GEMINI_TTS_MODEL || '').trim();

// Used only when live model discovery is unavailable. Ordered best-first and
// restricted to ids the API still serves — `gemini-2.5-flash` now answers 404
// ("no longer available to new users") for keys created after its retirement.
const FALLBACK_TEXT_MODELS = [
  'gemini-3.5-flash',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-2.5-flash',
];

// Ids that can never serve a conversational turn.
const NON_CHAT_MODEL =
  /embedding|aqa|\btts\b|-tts$|image|robotics|computer-use|lyria|deep-research|antigravity|gemma|nano-banana|omni|transcribe|tokenizer|veo|imagen/i;

type ModelMeta = { id: string; actions: string[] };

let modelMetaCache: ModelMeta[] | null = null;
let modelDiscoveryError: string | null = null;
let textModelCache: string | null = null;
let ttsModelCache: string | null | undefined;

async function listModelMeta(ai: GoogleGenAI): Promise<ModelMeta[]> {
  if (modelMetaCache) return modelMetaCache;
  try {
    const out: ModelMeta[] = [];
    for await (const m of await ai.models.list()) {
      const id = (m.name || '').replace(/^models\//, '');
      if (id) out.push({ id, actions: m.supportedActions || [] });
    }
    modelMetaCache = out;
  } catch (err) {
    modelDiscoveryError = err instanceof Error ? err.message : String(err);
    console.warn(
      `[KRISHAK AI] Could not list Gemini models (${modelDiscoveryError}). Falling back to ${FALLBACK_TEXT_MODELS[0]}. Set GEMINI_TEXT_MODEL to pin a specific model.`
    );
    modelMetaCache = [];
  }
  return modelMetaCache;
}

/** Rank a model id so the newest Gemini generation sorts first. */
function modelGeneration(id: string): number {
  const m = /^gemini-(\d+)(?:\.(\d+))?/i.exec(id);
  if (!m) return 0;
  return Number(m[1]) * 100 + Number(m[2] ?? 0);
}

/**
 * Ordered list of conversational models to try, best first.
 *
 * The catalogue is fetched live and sorted newest-generation-first. Older ids
 * are kept as later candidates rather than dropped, because retirement is
 * per-account: a model can be dead for a fresh key while still working for an
 * older one. The first model that answers is cached, so subsequent requests
 * skip straight to a working candidate.
 */
async function resolveTextModelCandidates(ai: GoogleGenAI): Promise<string[]> {
  if (ENV_TEXT_MODEL) return [ENV_TEXT_MODEL];
  if (textModelCache) {
    return [textModelCache, ...FALLBACK_TEXT_MODELS.filter((m) => m !== textModelCache)];
  }

  const models = await listModelMeta(ai);
  const chatCapable = models.filter(
    (m) =>
      !NON_CHAT_MODEL.test(m.id) &&
      (m.actions.length === 0 || m.actions.includes('generateContent'))
  );
  const byNewest = (a: ModelMeta, b: ModelMeta) => modelGeneration(b.id) - modelGeneration(a.id);
  const stableFlash = chatCapable
    .filter((m) => /flash/i.test(m.id) && !/lite|preview|exp|thinking/i.test(m.id))
    .sort(byNewest);
  const anyFlash = chatCapable.filter((m) => /flash/i.test(m.id)).sort(byNewest);
  const pro = chatCapable.filter((m) => /pro/i.test(m.id)).sort(byNewest);

  const ordered = [
    ...stableFlash.map((m) => m.id),
    ...anyFlash.map((m) => m.id),
    ...pro.map((m) => m.id),
    ...chatCapable.map((m) => m.id),
    ...FALLBACK_TEXT_MODELS,
  ];
  return Array.from(new Set(ordered));
}

/** The model the next request will try first (reported by /api/health). */
async function resolveTextModel(ai: GoogleGenAI): Promise<string> {
  const [first] = await resolveTextModelCandidates(ai);
  return first;
}

/** Resolve a text-to-speech capable model, or null to let the client use the browser voice. */
async function resolveTtsModel(ai: GoogleGenAI): Promise<string | null> {
  if (ENV_TTS_MODEL) return ENV_TTS_MODEL;
  if (ttsModelCache !== undefined) return ttsModelCache;
  const models = await listModelMeta(ai);
  const tts = models.find((m) => /\btts\b|-tts$/i.test(m.id));
  ttsModelCache = tts ? tts.id : null;
  return ttsModelCache;
}

/** Only Gemini 3+ models accept a thinkingConfig; older models reject it. */
function supportsThinking(model: string): boolean {
  return /^gemini-[3-9]/.test(model);
}

type AiErrorCode =
  | 'AI_KEY_MISSING'
  | 'AI_AUTH_FAILED'
  | 'AI_MODEL_UNAVAILABLE'
  | 'AI_RATE_LIMIT'
  | 'AI_QUOTA_EXHAUSTED'
  | 'AI_UNAVAILABLE'
  | 'AI_TTS_UNAVAILABLE';

/** Map a provider/network failure onto a specific, user-explainable error state. */
function classifyAiError(err: unknown): { code: AiErrorCode; status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  const upper = msg.toUpperCase();
  if (upper.includes('429') || upper.includes('RESOURCE_EXHAUSTED')) {
    return { code: 'AI_QUOTA_EXHAUSTED', status: 429, message: 'The AI provider quota is exhausted. Please try again later.' };
  }
  if (upper.includes('API KEY') || upper.includes('API_KEY') || upper.includes('PERMISSION_DENIED') || upper.includes('UNAUTHENTICATED') || upper.includes('403')) {
    return { code: 'AI_AUTH_FAILED', status: 401, message: 'The configured Gemini API key was rejected. Check GEMINI_API_KEY.' };
  }
  if (upper.includes('NOT_FOUND') || upper.includes('404') || upper.includes('NOT SUPPORTED')) {
    return { code: 'AI_MODEL_UNAVAILABLE', status: 502, message: 'No supported Gemini conversational model was found for this API key.' };
  }
  if (upper.includes('503') || upper.includes('UNAVAILABLE') || upper.includes('OVERLOADED')) {
    return { code: 'AI_UNAVAILABLE', status: 503, message: 'The AI provider is temporarily unavailable.' };
  }
  return { code: 'AI_UNAVAILABLE', status: 502, message: msg || 'The AI request failed.' };
}

/**
 * Server-side Open-Meteo normalizer used by the background monitoring job.
 * Returns null (never fabricated numbers) when the upstream call fails.
 */
async function fetchOpenMeteoForMonitoring(
  lat: number,
  lng: number
): Promise<LiveWeatherData | null> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}` +
    `&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,relative_humidity_2m_max,wind_speed_10m_max` +
    `&timezone=auto&forecast_days=7`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    const raw = (await response.json()) as Record<string, unknown>;
    const current = raw.current as Record<string, number> | undefined;
    const daily = raw.daily as Record<string, unknown[]> | undefined;
    if (!current || !daily || !Array.isArray(daily.time)) return null;

    const dailyPoints: DailyForecastPoint[] = daily.time.map((dateStr, i) => ({
      date: String(dateStr),
      tempMaxC: Number((daily.temperature_2m_max as number[])?.[i] ?? 0),
      tempMinC: Number((daily.temperature_2m_min as number[])?.[i] ?? 0),
      rainfallMm: Number((daily.precipitation_sum as number[])?.[i] ?? 0),
      humidityMaxPct: Number((daily.relative_humidity_2m_max as number[])?.[i] ?? 65),
      windMaxKmh: Number((daily.wind_speed_10m_max as number[])?.[i] ?? 10),
      weatherCode: Number((daily.weather_code as number[])?.[i] ?? 0),
    }));

    return {
      farmId: 'monitoring',
      lat,
      lng,
      provider: 'Open-Meteo Weather API',
      fetchedAt: new Date().toISOString(),
      isStaleCache: false,
      currentTempC: Number(current.temperature_2m ?? 0),
      humidityPct: Number(current.relative_humidity_2m ?? 0),
      rainfallMm: Number(current.precipitation ?? 0),
      windKmh: Number(current.wind_speed_10m ?? 0),
      weatherCode: Number(current.weather_code ?? 0),
      daily: dailyPoints,
    };
  } catch {
    return null;
  }
}

/**
 * Run generateContent against the first candidate model that answers, so a
 * retired (404), throttled (429) or overloaded (503/504) model degrades into
 * the next candidate instead of failing the whole feature. `build` receives the
 * candidate id so callers can still attach a per-model thinking config.
 *
 * The candidates are hedged — requested together and decided by whichever
 * answers first — because serial retries let one stalled model consume the
 * whole budget.
 *
 * The walk has a hard deadline: callers surface a real error rather than
 * leaving the HTTP request — and the chat UI — waiting indefinitely.
 */
const WALK_DEADLINE_MS = 25_000;
const HEDGE_WIDTH = 6;

async function generateContentResilient(
  ai: GoogleGenAI,
  build: (model: string) => Omit<GenerateContentParameters, 'model'>
): Promise<{ text: string; modelUsed: string }> {
  // Fast path: a model that already answered this process. Keeps steady-state
  // traffic to a single request instead of re-hedging on every message.
  if (textModelCache) {
    try {
      const response = await ai.models.generateContent({
        model: textModelCache,
        ...build(textModelCache),
      });
      return { text: (response.text ?? '').trim(), modelUsed: textModelCache };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[KRISHAK AI] cached model "${textModelCache}" failed: ${msg.slice(0, 160)}`);
      textModelCache = null;
    }
  }

  const candidates = await resolveTextModelCandidates(ai);
  const deadline = Date.now() + WALK_DEADLINE_MS;
  let lastErr: unknown;

  // The newest generation is not always the quickest to answer — on a busy
  // account `gemini-3.8-flash` can sit on the socket until it times out while an
  // older flash model replies in about a second. Waiting for each candidate in
  // turn stacked several 15 s timeouts into one request, which is exactly what
  // left the chat showing the user's message with no reply. Hedge instead: fire
  // the next few candidates together and take whichever answers first.
  for (let i = 0; i < candidates.length; i += HEDGE_WIDTH) {
    if (Date.now() >= deadline) break;
    const batch = candidates.slice(i, i + HEDGE_WIDTH);
    const hedged = batch.map(async (model) => {
      try {
        const response = await ai.models.generateContent({ model, ...build(model) });
        return { text: (response.text ?? '').trim(), modelUsed: model };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`[KRISHAK AI] model "${model}" failed: ${msg.slice(0, 160)}`);
        throw err;
      }
    });
    try {
      const result = await Promise.any(hedged);
      // Promote the winner so later requests skip the dead candidates.
      textModelCache = result.modelUsed;
      return result;
    } catch (err) {
      lastErr = err instanceof AggregateError ? err.errors[0] : err;
    }
  }

  throw lastErr ?? new Error('No Gemini conversational model was available.');
}

async function generateVoiceIntentWithFallback(
  ai: GoogleGenAI,
  contents: string,
  schema: Record<string, unknown>
): Promise<{ text: string; modelUsed: string }> {
  return generateContentResilient(ai, (model) => ({
    contents,
    config: {
      systemInstruction:
        'You are KRISHAK (कृषक), a friendly, practical voice advisor for Indian farmers. Speak simply and naturally like a helpful rural agriculture officer, using short sentences suited for voice playback.',
      responseMimeType: 'application/json',
      responseSchema: schema,
      ...(supportsThinking(model)
        ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
        : {}),
    },
  }));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  // Health & capability status (never exposes secrets)
  app.get('/api/health', async (_req, res) => {
    const ai = getGeminiClient();
    const textModel = ai ? await resolveTextModel(ai) : null;
    const ttsModel = ai ? await resolveTtsModel(ai) : null;
    res.json({
      ok: true,
      geminiConfigured: Boolean(ai),
      model: textModel,
      ttsModel,
      modelDiscoveryError,
      timestamp: new Date().toISOString(),
    });
  });

  // Live Weather Proxy (Open-Meteo, no fabricated fallback)
  app.get('/api/weather', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
    }

    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}` +
      `&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,relative_humidity_2m_max,wind_speed_10m_max` +
      `&timezone=auto&forecast_days=7`;

    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!response.ok) {
        return res.status(502).json({ error: `Open-Meteo returned HTTP ${response.status}` });
      }
      const data = await response.json();
      return res.json({
        provider: 'Open-Meteo Weather API',
        fetchedAt: new Date().toISOString(),
        data,
      });
    } catch (err) {
      return res.status(503).json({
        error: err instanceof Error ? err.message : 'Unable to reach Open-Meteo API.',
      });
    }
  });

  // Live Reverse Geocoding Proxy (OpenStreetMap Nominatim)
  app.get('/api/geocode/reverse', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const lang = req.query.lang === 'hi' ? 'hi,en' : 'en';
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
    }

    const url =
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}` +
      `&zoom=14&addressdetails=1&accept-language=${encodeURIComponent(lang)}`;

    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'KRISHAK-AgriTech-App/1.0',
        },
        signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) {
        return res.status(502).json({ error: `Nominatim returned HTTP ${response.status}` });
      }
      const data = (await response.json()) as {
        display_name?: string;
        address?: Record<string, string>;
      };
      const addr = data.address ?? {};
      const village =
        addr.village ||
        addr.hamlet ||
        addr.suburb ||
        addr.neighbourhood ||
        addr.town ||
        addr.city_district ||
        addr.city ||
        addr.county ||
        '';
      const district = addr.state_district || addr.county || addr.city || '';
      const state = addr.state || '';

      return res.json({
        provider: 'OpenStreetMap Nominatim',
        village,
        district,
        state,
        displayName: data.display_name || '',
      });
    } catch (err) {
      return res.status(503).json({
        error: err instanceof Error ? err.message : 'Unable to reach reverse geocoding service.',
      });
    }
  });

  // Live Indian Village / Place Forward Geocoding Search Proxy (OSM Nominatim)
  app.get('/api/geocode/search', async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 120);
    const lang = req.query.lang === 'hi' ? 'hi,en' : 'en';
    if (q.length < 2) {
      return res.json({ provider: 'OpenStreetMap Nominatim', results: [] });
    }

    const url =
      `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=in&limit=5&addressdetails=1` +
      `&accept-language=${encodeURIComponent(lang)}&q=${encodeURIComponent(q)}`;

    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'KRISHAK-AgriTech-App/1.0',
        },
        signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) {
        return res.status(502).json({ error: `Nominatim search returned HTTP ${response.status}` });
      }
      const raw = (await response.json()) as Array<{
        display_name?: string;
        lat?: string;
        lon?: string;
        address?: Record<string, string>;
      }>;
      const results = (Array.isArray(raw) ? raw : [])
        .map((item) => {
          const lat = Number(item.lat);
          const lng = Number(item.lon);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
          const addr = item.address ?? {};
          const village =
            addr.village ||
            addr.hamlet ||
            addr.suburb ||
            addr.neighbourhood ||
            addr.town ||
            addr.city_district ||
            addr.city ||
            addr.county ||
            q;
          const district = addr.state_district || addr.county || addr.city || '';
          const state = addr.state || '';
          return {
            label: item.display_name || `${village}, ${district}, ${state}`,
            village,
            district,
            state,
            lat: Number(lat.toFixed(6)),
            lng: Number(lng.toFixed(6)),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      return res.json({
        provider: 'OpenStreetMap Nominatim',
        results,
      });
    } catch (err) {
      return res.status(503).json({
        error: err instanceof Error ? err.message : 'Unable to search Indian places right now.',
      });
    }
  });

  // Real Geospatial Plot & Farmland Lookup by Khata/Khesra + Location
  app.get('/api/land/resolve-plot', async (req, res) => {
    const village = String(req.query.village || '').trim().slice(0, 100);
    const tehsil = String(req.query.tehsil || '').trim().slice(0, 80);
    const district = String(req.query.district || '').trim().slice(0, 80);
    const state = String(req.query.state || '').trim().slice(0, 80);
    const khata = String(req.query.khata || '').trim().slice(0, 40);
    const khesra = String(req.query.khesra || '').trim().slice(0, 40);
    const requestedAreaHa = Number(req.query.areaHa) || 2.0;
    const lang = req.query.lang === 'hi' ? 'hi,en' : 'en';

    const queries = [
      [village, tehsil, district, state].filter(Boolean).join(', '),
      [village, district, state].filter(Boolean).join(', '),
      [district, state].filter(Boolean).join(', '),
    ].filter((q) => q.length >= 2);

    if (queries.length === 0) {
      return res.status(400).json({ error: 'Please provide village, district, or state to locate the parcel.' });
    }

    try {
      // 1. Resolve real village / block coordinates via OSM Nominatim
      type NominatimPlaceHit = {
        display_name?: string;
        lat?: string;
        lon?: string;
        address?: Record<string, string>;
      };
      let matchedPlace: NominatimPlaceHit | undefined;

      for (const q of queries) {
        const nomUrl =
          `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=in&limit=2&addressdetails=1` +
          `&accept-language=${encodeURIComponent(lang)}&q=${encodeURIComponent(q)}`;
        const nomRes = await fetch(nomUrl, {
          headers: { 'User-Agent': 'KRISHAK-AgriTech-App/1.0' },
          signal: AbortSignal.timeout(5500),
        });
        if (nomRes.ok) {
          const arr = (await nomRes.json()) as NominatimPlaceHit[];
          if (Array.isArray(arr) && arr.length > 0 && arr[0]?.lat && arr[0]?.lon) {
            matchedPlace = arr[0];
            break;
          }
        }
      }

      if (!matchedPlace || !matchedPlace.lat || !matchedPlace.lon) {
        return res.status(404).json({
          error: 'Could not locate that Indian village or district. Try adding District & State.',
        });
      }

      const villageLat = Number(Number(matchedPlace.lat).toFixed(6));
      const villageLng = Number(Number(matchedPlace.lon).toFixed(6));
      const addr = matchedPlace.address ?? {};
      const resolvedVillage =
        village ||
        addr.village ||
        addr.hamlet ||
        addr.town ||
        addr.suburb ||
        addr.county ||
        '';
      const resolvedDistrict = district || addr.state_district || addr.county || addr.city || '';
      const resolvedState = state || addr.state || '';

      // 2. Query OSM Overpass API for real agricultural field polygons & Open-Meteo for elevation in parallel
      const overpassQuery =
        `[out:json][timeout:5];` +
        `(way["landuse"~"farmland|farm|orchard|meadow"](around:1800,${villageLat},${villageLng}););` +
        `out body geom 12;`;

      const [overpassSettled, meteoSettled] = await Promise.allSettled([
        fetch('https://overpass-api.de/api/interpreter', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
            'User-Agent': 'KRISHAK-AgriTech-App/1.0',
          },
          body: `data=${encodeURIComponent(overpassQuery)}`,
          signal: AbortSignal.timeout(5500),
        }).then((r) => (r.ok ? r.json() : null)),
        fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${villageLat}&longitude=${villageLng}` +
            `&current=temperature_2m,relative_humidity_2m&hourly=soil_temperature_0cm,soil_moisture_0_to_7cm&forecast_days=1`,
          { signal: AbortSignal.timeout(4500) }
        ).then((r) => (r.ok ? r.json() : null)),
      ]);

      const osmFarmlandPolygons: OsmFarmlandPolygon[] = [];
      if (overpassSettled.status === 'fulfilled' && overpassSettled.value?.elements) {
        const elements = overpassSettled.value.elements as Array<{
          id?: number;
          tags?: Record<string, string>;
          geometry?: Array<{ lat: number; lon: number }>;
        }>;
        for (const el of elements) {
          if (!Array.isArray(el.geometry) || el.geometry.length < 3) continue;
          const rawPts: LatLngPoint[] = el.geometry.slice(0, 40).map((g) => ({
            lat: Number(g.lat.toFixed(6)),
            lng: Number(g.lon.toFixed(6)),
          }));
          // Strip duplicate closing vertex if Overpass repeats start point
          const pts =
            rawPts.length > 3 &&
            rawPts[0].lat === rawPts[rawPts.length - 1].lat &&
            rawPts[0].lng === rawPts[rawPts.length - 1].lng
              ? rawPts.slice(0, -1)
              : rawPts;
          if (pts.length < 3) continue;
          const areaHa = calculatePolygonAreaHectares(pts);
          if (areaHa < 0.05 || areaHa > 250) continue;
          const centroid = calculatePolygonCentroid(pts);
          osmFarmlandPolygons.push({
            id: `osm-way-${el.id}`,
            name: el.tags?.name || `Mapped Field #${el.id}`,
            landuse: el.tags?.landuse || 'farmland',
            areaHectares: areaHa,
            centerLat: centroid.lat,
            centerLng: centroid.lng,
            points: pts,
          });
        }
      }

      const meteoData =
        meteoSettled.status === 'fulfilled' && meteoSettled.value
          ? (meteoSettled.value as {
              elevation?: number;
              current?: { temperature_2m?: number; relative_humidity_2m?: number };
              hourly?: {
                soil_temperature_0cm?: number[];
                soil_moisture_0_to_7cm?: number[];
              };
            })
          : null;

      const hourIdx = Math.min(new Date().getUTCHours(), 23);
      const rawSoilTemp = meteoData?.hourly?.soil_temperature_0cm?.[hourIdx];
      const rawSoilMoisture = meteoData?.hourly?.soil_moisture_0_to_7cm?.[hourIdx];

      const placement = deriveInitialPlotPlacement({
        villageLat,
        villageLng,
        khataNumber: khata,
        khesraNumber: khesra,
        requestedAreaHa,
        osmFarmlandPolygons,
      });

      const bhulekhPortal = getOfficialBhulekhPortal(resolvedState);

      return res.json({
        resolvedLocation: {
          displayName: matchedPlace.display_name || `${resolvedVillage}, ${resolvedDistrict}, ${resolvedState}`,
          village: resolvedVillage,
          tehsil: tehsil || addr.county || '',
          district: resolvedDistrict,
          state: resolvedState,
          villageLat,
          villageLng,
        },
        placement,
        osmFarmlandPolygons,
        terrain: {
          elevationMeters: typeof meteoData?.elevation === 'number' ? Math.round(meteoData.elevation) : null,
          currentTempC: meteoData?.current?.temperature_2m ?? null,
          humidityPct: meteoData?.current?.relative_humidity_2m ?? null,
          soilTemp0cmC: typeof rawSoilTemp === 'number' ? Number(rawSoilTemp.toFixed(1)) : null,
          soilMoistureM3: typeof rawSoilMoisture === 'number' ? Number(rawSoilMoisture.toFixed(3)) : null,
        },
        officialBhulekhPortal: bhulekhPortal,
        sourcesUsed: [
          'OpenStreetMap Nominatim (Village/Block Coordinates)',
          ...(osmFarmlandPolygons.length > 0
            ? [`OpenStreetMap Overpass (${osmFarmlandPolygons.length} real mapped farmland polygons)`]
            : []),
          'Esri World Imagery (Satellite Field View)',
          'Open-Meteo Elevation, Soil Moisture & Weather API',
        ],
        honestLimitationEn:
          osmFarmlandPolygons.length > 0
            ? `Found ${osmFarmlandPolygons.length} mapped agricultural field boundaries from OpenStreetMap near ${resolvedVillage}. Official state Bhulekh (Bhu-Naksha) RoR cadastral numbers do not have a public REST API — upload/paste your Bhulekh slip here or verify on ${bhulekhPortal.portalNameEn} and drag corners onto visible bunds.`
            : `Centered on real satellite imagery of ${resolvedVillage}, ${resolvedDistrict}. State Bhulekh (Bhu-Naksha) portals do not provide public unauthenticated REST APIs — import your Bhulekh Parcha/Khatauni right here or drag the corners directly onto your field bunds visible on the satellite image.`,
        honestLimitationHi:
          osmFarmlandPolygons.length > 0
            ? `${resolvedVillage} के पास OpenStreetMap से ${osmFarmlandPolygons.length} वास्तविक खेत सीमाएं मिली हैं। सरकारी भूलेख/भू-नक्शा का सार्वजनिक API न होने से आप अपनी भूलेख पर्ची/फोटो यहीं अपलोड कर सकते हैं या ${bhulekhPortal.portalNameHi} देखकर सैटेलाइट मेड़ पर कोने सेट कर सकते हैं।`
            : `${resolvedVillage}, ${resolvedDistrict} का वास्तविक सैटेलाइट दृश्य और मिट्टी-नमी डेटा लोड हुआ है। सरकारी भूलेख पोर्टल का लाइव API सार्वजनिक न होने से आप अपनी भूलेख पर्ची/टेक्स्ट यहीं डाल सकते हैं या सैटेलाइट पर अपनी मेड़ देखकर कोने खींचकर सेट कर सकते हैं।`,
      });
    } catch (err) {
      return res.status(503).json({
        error: err instanceof Error ? err.message : 'Unable to resolve parcel location right now.',
      });
    }
  });

  // Multimodal Bhulekh / Khatauni / Jamabandi / 7-12 Slip Extractor (Photo or Text)
  app.post('/api/land/parse-bhulekh', async (req, res) => {
    const { imageBase64, mimeType, text, stateHint, language } = req.body ?? {};
    const safeText = typeof text === 'string' ? text.trim().slice(0, 6000) : '';
    const hasImage = typeof imageBase64 === 'string' && imageBase64.length > 100 && imageBase64.length <= 7_500_000;
    const allowedMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);

    if (!hasImage && safeText.length < 4) {
      return res.status(400).json({
        error: 'Please upload a Bhulekh/Jamabandi photo or paste land record text.',
      });
    }
    if (hasImage && (typeof mimeType !== 'string' || !allowedMimes.has(mimeType))) {
      return res.status(400).json({ error: 'Supported Bhulekh image formats are JPEG, PNG, and WebP.' });
    }

    const ai = getGeminiClient();
    const deterministic = safeText ? parseBhulekhTextDeterministic(safeText) : null;

    if (!ai) {
      if (deterministic && deterministic.fieldsFoundCount > 0) {
        return res.json(deterministic);
      }
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured for Bhulekh image OCR. You can paste structured Bhulekh text instead.',
      });
    }

    const schema = {
      type: Type.OBJECT,
      properties: {
        ownerName: { type: Type.STRING },
        khataNumber: { type: Type.STRING },
        khesraNumber: { type: Type.STRING },
        village: { type: Type.STRING },
        tehsil: { type: Type.STRING },
        district: { type: Type.STRING },
        state: { type: Type.STRING },
        areaValue: { type: Type.NUMBER },
        areaUnit: {
          type: Type.STRING,
          enum: ['HECTARE', 'ACRE', 'BIGHA_STANDARD', 'KATHA_BIHAR', 'DECIMAL'],
        },
        soilType: { type: Type.STRING },
        irrigationMethod: { type: Type.STRING },
        summaryEn: { type: Type.STRING },
        summaryHi: { type: Type.STRING },
      },
    };

    const promptText =
      `Extract structured Indian Bhulekh / Khatauni / Jamabandi / Khatiyan / 7-12 land record fields ONLY from the provided ${hasImage ? 'document image' : 'text'}.` +
      (safeText ? `\nProvided text:\n${safeText}\n` : '\n') +
      (stateHint ? `State hint: ${String(stateHint).slice(0, 60)}. ` : '') +
      `Target language for summary: ${language === 'hi' ? 'Hindi' : 'English'}. ` +
      `Rules: Never invent or guess missing numbers or names—leave unknown text fields as empty string "" and unknown areaValue as 0. Map areaUnit strictly to one of HECTARE, ACRE, BIGHA_STANDARD, KATHA_BIHAR, DECIMAL.`;

    try {
      const contents = hasImage
        ? {
            parts: [
              { inlineData: { mimeType, data: imageBase64 } },
              { text: promptText },
            ],
          }
        : promptText;

      const { text } = await generateContentResilient(ai, () => ({
        contents,
        config: {
          systemInstruction:
            'You extract Indian agricultural land record (Bhulekh / RoR) fields faithfully from user-supplied images or text. Never hallucinate absent Khata/Khesra numbers or owner names.',
          responseMimeType: 'application/json',
          responseSchema: schema,
        },
      }));

      const parsed = JSON.parse(text || '{}') as Record<string, unknown>;
      const areaVal = typeof parsed.areaValue === 'number' && parsed.areaValue > 0 ? parsed.areaValue : deterministic?.areaValue ?? null;
      const validUnits: LandAreaUnit[] = ['HECTARE', 'ACRE', 'BIGHA_STANDARD', 'KATHA_BIHAR', 'DECIMAL'];
      const areaUnit: LandAreaUnit = validUnits.includes(parsed.areaUnit as LandAreaUnit)
        ? (parsed.areaUnit as LandAreaUnit)
        : deterministic?.areaUnit ?? 'HECTARE';

      const combinedText = `${safeText} ${String(parsed.soilType || '')} ${String(parsed.irrigationMethod || '')}`;
      const ownerName = String(parsed.ownerName || deterministic?.ownerName || '').trim().slice(0, 120);
      const khataNumber = String(parsed.khataNumber || deterministic?.khataNumber || '').trim().slice(0, 40);
      const khesraNumber = String(parsed.khesraNumber || deterministic?.khesraNumber || '').trim().slice(0, 40);
      const village = String(parsed.village || deterministic?.village || '').trim().slice(0, 100);
      const tehsil = String(parsed.tehsil || deterministic?.tehsil || '').trim().slice(0, 80);
      const district = String(parsed.district || deterministic?.district || '').trim().slice(0, 80);
      const state = String(parsed.state || deterministic?.state || '').trim().slice(0, 80);
      const soilType = inferSoilTypeFromText(combinedText) || String(parsed.soilType || '').trim().slice(0, 60);
      const irrigationMethod = inferIrrigationFromText(combinedText) || String(parsed.irrigationMethod || '').trim().slice(0, 60);
      const areaHectares = areaVal !== null ? convertAreaToHectares(areaVal, areaUnit) : null;

      const fieldsFoundCount =
        [ownerName, khataNumber, khesraNumber, village, tehsil, district, state].filter(Boolean).length +
        (areaHectares ? 1 : 0);

      return res.json({
        ownerName,
        khataNumber,
        khesraNumber,
        village,
        tehsil,
        district,
        state,
        areaValue: areaVal,
        areaUnit,
        areaHectares,
        soilType,
        irrigationMethod,
        summaryEn: String(parsed.summaryEn || deterministic?.summaryEn || ''),
        summaryHi: String(parsed.summaryHi || deterministic?.summaryHi || ''),
        source: 'gemini-multimodal',
        fieldsFoundCount,
      });
    } catch {
      if (deterministic) {
        return res.json(deterministic);
      }
      return res.status(502).json({
        error: 'Unable to parse Bhulekh document automatically. Please check image clarity or enter details directly.',
      });
    }
  });

  // Gemini Crop Care AI Image Interpretation
  app.post('/api/ai/crop-care', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        configured: false,
        error: 'GEMINI_API_KEY is not configured. Configure it in Settings > Secrets to enable AI image interpretation.',
      });
    }

    const { imageBase64, mimeType, cropType, language, notes } = req.body ?? {};
    const allowedMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
    if (typeof imageBase64 !== 'string' || imageBase64.length < 100 || imageBase64.length > 7_500_000) {
      return res.status(400).json({ error: 'Please provide a valid crop image under 5 MB.' });
    }
    if (typeof mimeType !== 'string' || !allowedMimes.has(mimeType)) {
      return res.status(400).json({ error: 'Supported image formats are JPEG, PNG, and WebP.' });
    }

    const safeCrop = typeof cropType === 'string' && cropType.trim() ? cropType.trim().slice(0, 60) : 'Crop';
    const safeLang = language === 'hi' ? 'Hindi (Devanagari script)' : 'English';
    const safeNotes = typeof notes === 'string' ? notes.trim().slice(0, 400) : '';

    try {
      const { text, modelUsed } = await generateContentResilient(ai, () => ({
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: imageBase64,
              },
            },
            {
              text:
                `Examine this ${safeCrop} field/leaf image. Farmer notes: "${safeNotes || 'None'}". ` +
                `Respond in ${safeLang}. Provide conservative, practical visual observations, possible stress or condition categories (not a definitive laboratory diagnosis), clear uncertainty disclosure (never invent calibrated percentage probabilities), safe non-chemical/agronomic next steps, and when to consult a local Krishi Vigyan Kendra (KVK) agronomist.`,
            },
          ],
        },
        config: {
          systemInstruction:
            'You are KRISHAK Crop Care visual assistant for Indian farmers. Be conservative, honest about image limitations, never invent calibrated confidence percentages, and never claim an image interpretation is a validated clinical disease diagnosis.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING, description: 'Concise visual summary in target language' },
              visualObservations: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Objective visual cues seen in the image',
              },
              possibleConditions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Possible causes or stresses to investigate (non-diagnostic)',
              },
              uncertaintyDisclosure: {
                type: Type.STRING,
                description: 'Clear disclaimer on visual AI limits without fake confidence percentages',
              },
              conservativeNextSteps: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Safe field inspection and low-risk care actions',
              },
              whenToConsultExpert: {
                type: Type.STRING,
                description: 'Guidance on consulting KVK or an agronomy officer',
              },
            },
          },
        },
      }));

      const parsed = JSON.parse(text || '{}');
      return res.json({
        configured: true,
        modelUsed,
        disclaimer: 'Visual AI interpretation only — not a validated agronomic disease diagnosis.',
        result: parsed,
      });
    } catch (err) {
      const classified = classifyAiError(err);
      return res.status(classified.status).json({
        configured: true,
        code: classified.code,
        error: classified.message,
      });
    }
  });

  // Gemini Risk Shield Plain-Language Explanation (does NOT compute or alter numeric score)
  app.post('/api/ai/risk-explain', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        configured: false,
        error: 'GEMINI_API_KEY is not configured for AI narrative explanation.',
      });
    }

    const { farmName, cropType, cropStage, riskIndex, riskCategory, factors, language } = req.body ?? {};
    if (typeof riskIndex !== 'number' || !Array.isArray(factors)) {
      return res.status(400).json({ error: 'Structured deterministic risk assessment payload is required.' });
    }

    const safeLang = language === 'hi' ? 'simple, respectful Hindi (Devanagari)' : 'clear, practical English';

    try {
      const { text, modelUsed } = await generateContentResilient(ai, () => ({
        contents:
          `Explain this already-calculated deterministic crop risk result in ${safeLang} in 3-4 short sentences and 2 practical action bullets. ` +
          `Do NOT invent or modify any numeric risk score. Quote only the provided numbers.\n` +
          `Farm: ${String(farmName || 'Plot').slice(0, 80)}, Crop: ${String(cropType || 'Crop').slice(0, 60)}, Stage: ${String(cropStage || '').slice(0, 60)}. ` +
          `Deterministic Risk Index: ${riskIndex}/100 (${String(riskCategory)}). Factors: ${JSON.stringify(factors.slice(0, 6))}`,
        config: {
          systemInstruction:
            'You explain pre-computed agricultural risk rules to farmers. Never alter scores or promise guaranteed outcomes.',
        },
      }));

      return res.json({
        configured: true,
        modelUsed,
        explanation: text,
      });
    } catch (err) {
      const classified = classifyAiError(err);
      return res.status(classified.status).json({
        configured: true,
        code: classified.code,
        error: classified.message,
      });
    }
  });

  // Gemini Detailed Crop Sowing Advisor for Khata/Khesra Land Parcels
  app.post('/api/ai/sowing-advice', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        configured: false,
        error: 'GEMINI_API_KEY is not configured for AI detailed sowing plan.',
      });
    }

    const {
      farmName,
      village,
      district,
      state,
      khataNumber,
      khesraNumber,
      soilType,
      drainageCondition,
      irrigationMethod,
      areaHectares,
      seasonLabel,
      avgTempC,
      totalRain7dMm,
      topRecommendations,
      language,
    } = req.body ?? {};

    const safeLang = language === 'hi' ? 'simple, practical Hindi (Devanagari script)' : 'clear, practical English';
    const prompt =
      `Prepare a concise, practical field sowing guide in ${safeLang} for an Indian farmer's land parcel.\n` +
      `Parcel: ${String(farmName || 'Plot').slice(0, 80)}, Khata: ${String(khataNumber || 'N/A').slice(0, 30)}, Khesra: ${String(khesraNumber || 'N/A').slice(0, 30)}, Location: ${String(village || '')}, ${String(district || '')}, ${String(state || '')}.\n` +
      `Area: ${Number(areaHectares) || 1} ha, Soil Type: ${String(soilType || 'Alluvial Loam').slice(0, 50)}, Drainage: ${String(drainageCondition || 'MODERATE')}, Irrigation: ${String(irrigationMethod || '')}.\n` +
      `Current Season: ${String(seasonLabel || 'Rabi')}, Open-Meteo 7-day Avg Temp: ${avgTempC ?? 'N/A'}°C, 7-day Rain: ${totalRain7dMm ?? 0} mm.\n` +
      `Top deterministic rule matches: ${JSON.stringify(Array.isArray(topRecommendations) ? topRecommendations.slice(0, 3) : [])}.\n` +
      `IMPORTANT: Do NOT invent laboratory soil NPK/pH ppm measurements or guaranteed mandi prices. Keep guidance practical and honest.`;

    const schema = {
      type: Type.OBJECT,
      properties: {
        headline: { type: Type.STRING },
        cropRationale: { type: Type.STRING },
        seedAndFertilizerPlan: { type: Type.STRING },
        moistureAndRiskTip: { type: Type.STRING },
        disclaimer: { type: Type.STRING },
      },
    };

    try {
      const { text, modelUsed } = await generateVoiceIntentWithFallback(ai, prompt, schema);
      const parsed = JSON.parse(text);
      return res.json({
        configured: true,
        modelUsed,
        advice: parsed,
      });
    } catch (err) {
      return res.status(502).json({
        configured: true,
        error: err instanceof Error ? err.message : 'Unable to generate AI sowing guide.',
      });
    }
  });

  // Gemini Conversational Voice Assistant + Allowlisted Action Router
  app.post('/api/ai/voice-intent', async (req, res) => {
    const { transcript, language, voiceLocale, history, farmContext } = req.body ?? {};
    if (typeof transcript !== 'string' || !transcript.trim()) {
      return res.status(400).json({ error: 'Transcript is required.' });
    }

    const cleanTranscript = transcript.trim().slice(0, 500);
    const hasDevanagari = /[\u0900-\u097F]/.test(cleanTranscript);
    const hasHinglish = /\b(kya|kaise|kaisa|mausam|fasal|khet|barish|pani|sinchai|khad|madad|batao|dikhao|kholo|namaste|bhaiya|behtar|nuksan)\b/i.test(cleanTranscript);
    const preferHindi = voiceLocale === 'hi' || hasDevanagari || hasHinglish || language === 'hi';

    const deterministic = parseVoiceCommandDeterministic(cleanTranscript);
    const ai = getGeminiClient();

    if (!ai) {
      console.warn(
        '[KRISHAK AI] GEMINI_API_KEY is not configured, so open-ended conversational AI is disabled. ' +
          'Set GEMINI_API_KEY (AI Studio → Settings → Secrets) or GOOGLE_API_KEY to enable it. ' +
          'Deterministic command handling keeps working meanwhile.'
      );
      if (deterministic) {
        return res.json({
          source: 'deterministic-fallback',
          configured: false,
          code: 'AI_KEY_MISSING',
          detectedLanguage: preferHindi ? 'hi' : 'en',
          ...deterministic,
        });
      }
      return res.json({
        source: 'offline-chat-fallback',
        configured: false,
        code: 'AI_KEY_MISSING',
        detectedLanguage: preferHindi ? 'hi' : 'en',
        action: 'CHAT_REPLY',
        replyEn:
          'Conversational AI is temporarily offline because the Gemini API key is not configured on the server. Commands like "Show weather" or "Check my crop risk" still work. An administrator can enable full conversation by setting GEMINI_API_KEY.',
        replyHi:
          'सामान्य AI बातचीत इस समय बंद है क्योंकि सर्वर पर Gemini API कुंजी सेट नहीं है। "मौसम दिखाओ" या "फसल जोखिम जांचें" जैसे कमांड अभी भी काम करेंगे। पूरी बातचीत चालू करने के लिए व्यवस्थापक को GEMINI_API_KEY सेट करना होगा।',
      });
    }

    const recentHistory = Array.isArray(history)
      ? history
          .slice(-6)
          .map((m: { role?: string; text?: string }) => `${m.role === 'user' ? 'Farmer' : 'KRISHAK'}: ${String(m.text || '').slice(0, 220)}`)
          .join('\n')
      : '';

    const contextSummary = farmContext
      ? `Active Farm: ${String(farmContext.farmName || '')}, Khata/Khesra: ${String(farmContext.khataNumber || 'N/A')}/${String(farmContext.khesraNumber || 'N/A')}, Soil: ${String(farmContext.soilType || 'Alluvial Loam')}, Crop: ${String(farmContext.cropType || '')} (${String(farmContext.cropStage || '')}), Top Recommended Crop to Sow: ${String(farmContext.topRecommendedCrop || 'N/A')}, Location: ${String(farmContext.village || '')}, ${String(farmContext.district || '')}, Drainage: ${String(farmContext.drainageCondition || '')}, Irrigation: ${String(farmContext.irrigationMethod || '')}, Live Weather: ${farmContext.tempC ?? 'N/A'}°C (${String(farmContext.weatherLabel || '')}), Humidity: ${farmContext.humidityPct ?? 'N/A'}%, Rain: ${farmContext.rainMm ?? 0} mm, Deterministic Risk Index: ${farmContext.riskIndex ?? 'N/A'}/100 (${String(farmContext.riskCategory || 'N/A')}).`
      : 'No farm telemetry attached.';

    const intentPrompt =
      `Preferred reply language: ${preferHindi ? 'Natural conversational spoken Hindi (Devanagari script, polite and easy for Indian farmers to hear)' : 'Clear, warm English'}.\n` +
      `Farm Context: ${contextSummary}\n` +
      (recentHistory ? `Recent Conversation:\n${recentHistory}\n` : '') +
      `Farmer just said: "${cleanTranscript}"\n\n` +
      `Instructions:\n` +
      `1. If the farmer is asking a farming question, greeting, asking about weather/irrigation/crop care, or chatting normally, set action to "CHAT_REPLY" and answer warmly and practically in 2-3 short spoken sentences (no markdown bullets/symbols so TTS reads smoothly).\n` +
      `2. Only choose a navigation action (${ALL_VOICE_RESPONSE_ACTIONS.filter((a) => a !== 'CHAT_REPLY').join(', ')}) if they explicitly ask to open/show a screen, search a village, read alerts, or switch language.\n` +
      `3. Never invent fake satellite NDVI values or lab diagnoses; rely only on provided context and safe general agronomy.\n` +
      `4. Always populate both replyHi (natural spoken Devanagari Hindi) and replyEn (natural English).`;

    const intentSchema = {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, enum: [...ALL_VOICE_RESPONSE_ACTIONS] },
        searchQuery: { type: Type.STRING },
        targetLanguage: { type: Type.STRING, enum: ['en', 'hi'] },
        detectedLanguage: { type: Type.STRING, enum: ['en', 'hi'] },
        replyEn: { type: Type.STRING },
        replyHi: { type: Type.STRING },
      },
    };

    try {
      const { text, modelUsed } = await generateVoiceIntentWithFallback(ai, intentPrompt, intentSchema);
      const parsed = JSON.parse(text);
      const validAction = ALL_VOICE_RESPONSE_ACTIONS.includes(parsed.action)
        ? parsed.action
        : deterministic?.action ?? 'CHAT_REPLY';

      return res.json({
        source: modelUsed,
        configured: true,
        action: validAction,
        searchQuery: parsed.searchQuery || deterministic?.searchQuery,
        targetLanguage: parsed.targetLanguage || deterministic?.targetLanguage,
        detectedLanguage: parsed.detectedLanguage || (preferHindi ? 'hi' : 'en'),
        replyEn: parsed.replyEn || deterministic?.replyEn || 'I am listening. How can I help with your farm today?',
        replyHi: parsed.replyHi || deterministic?.replyHi || 'जी बताइए, आज मैं आपकी खेती में क्या मदद कर सकता हूँ?',
      });
    } catch (err) {
      if (deterministic) {
        return res.json({
          source: 'deterministic-fallback',
          configured: true,
          detectedLanguage: preferHindi ? 'hi' : 'en',
          ...deterministic,
        });
      }
      // Graceful context-aware Hindi fallback if upstream AI is temporarily overloaded (503)
      if (farmContext) {
        const tempStr = farmContext.tempC !== undefined ? `${farmContext.tempC}°C` : 'उपलब्ध';
        const riskStr = farmContext.riskIndex !== undefined ? `${farmContext.riskIndex}/100 (${farmContext.riskCategory})` : 'सामान्य';
        return res.json({
          source: 'context-fallback',
          configured: true,
          code: 'AI_UNAVAILABLE',
          action: 'CHAT_REPLY',
          detectedLanguage: preferHindi ? 'hi' : 'en',
          replyEn: `For ${farmContext.farmName} (${farmContext.cropType}), live temperature is ${tempStr} and deterministic risk index is ${riskStr}. Check field moisture and drainage, and you can also upload a leaf photo in Crop Care AI for a visual check.`,
          replyHi: `${farmContext.village || 'आपके खेत'} में आपकी ${farmContext.cropType || 'फसल'} (${farmContext.farmName || ''}) के लिए अभी तापमान ${tempStr} और जोखिम स्तर ${riskStr} है। सिंचाई या खाद से पहले खेत की नमी और जल निकासी जांच लें, और पत्तियों की समस्या हो तो फसल देखभाल AI में फोटो अपलोड करें।`,
        });
      }
      const classified = classifyAiError(err);
      console.error(`[KRISHAK AI] voice-intent failed (${classified.code}): ${classified.message}`);
      return res.status(classified.status).json({
        configured: true,
        code: classified.code,
        error: classified.message,
      });
    }
  });

  // Audio Transcription — uses the resolved multimodal model (audio inline input)
  app.post('/api/ai/voice-transcribe', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        configured: false,
        code: 'AI_KEY_MISSING',
        error: 'GEMINI_API_KEY is not configured for audio transcription.',
      });
    }

    const { audioBase64, mimeType, language } = req.body ?? {};
    if (typeof audioBase64 !== 'string' || audioBase64.length < 50 || audioBase64.length > 7_500_000) {
      return res.status(400).json({ error: 'Valid audio recording is required.' });
    }
    const safeMime = typeof mimeType === 'string' && mimeType.startsWith('audio/') ? mimeType.split(';')[0] : 'audio/webm';
    const promptText =
      language === 'en'
        ? 'Transcribe the spoken user audio accurately. If spoken in Hindi, output Devanagari Hindi text. Output only the transcribed words.'
        : 'Transcribe the spoken Hindi or English farmer audio accurately into Devanagari Hindi (or English if spoken in English). Output only the spoken transcript. If silent or unintelligible, return empty string.';

    try {
      const { text, modelUsed } = await generateContentResilient(ai, (model) => ({
        contents: {
          parts: [
            { inlineData: { mimeType: safeMime, data: audioBase64 } },
            { text: promptText },
          ],
        },
        ...(supportsThinking(model)
          ? { config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } }
          : {}),
      }));
      return res.json({ transcript: text, modelUsed });
    } catch (err) {
      const classified = classifyAiError(err);
      return res.status(classified.status).json({
        configured: true,
        code: classified.code,
        error: classified.message,
      });
    }
  });

  // Natural Hindi & English Speech Synthesis (Gemini TTS when available, else browser voice)
  app.post('/api/ai/voice-speak', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        configured: false,
        code: 'AI_KEY_MISSING',
        error: 'GEMINI_API_KEY is not configured for TTS audio.',
      });
    }

    const { text } = req.body ?? {};
    if (typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ error: 'Text to speak is required.' });
    }

    const cleanText = text.trim().slice(0, 600);
    const ttsModel = await resolveTtsModel(ai);
    if (!ttsModel) {
      return res.status(503).json({
        configured: true,
        code: 'AI_TTS_UNAVAILABLE',
        error: 'No Gemini text-to-speech model is available for this API key. The browser voice will be used.',
      });
    }

    try {
      const response = await ai.models.generateContent({
        model: ttsModel,
        contents: [
          {
            role: 'user',
            parts: [{ text: cleanText }],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        return res.status(502).json({ error: 'TTS audio output was empty.' });
      }
      return res.json({
        audioBase64: base64Audio,
        mimeType: 'audio/wav',
      });
    } catch (err) {
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'TTS audio generation failed.',
      });
    }
  });

  // Deterministic Server-Side Resource Allocation Optimizer
  app.post('/api/optimize-resources', (req, res) => {
    const { villages, resources, budgetLimit } = req.body ?? {};
    if (!Array.isArray(villages) || !Array.isArray(resources) || typeof budgetLimit !== 'number') {
      return res.status(400).json({ error: 'villages[], resources[], and numeric budgetLimit are required.' });
    }
    const result = optimizeDistrictResources(villages, resources, budgetLimit);
    return res.json(result);
  });

  // ---- Phase 8: background farm monitoring job ------------------------
  const monitoring = createMonitoringService({
    fetchWeather: fetchOpenMeteoForMonitoring,
    simulatedFloodVillages: SIMULATED_DISASTER_VILLAGES,
    logger: (m) => console.log(m),
  });

  app.post('/api/monitoring/register', (req, res) => {
    const { userId, language, farms, activeFarmId, includeSimulatedFlood } = req.body ?? {};
    if (typeof userId !== 'string' || !Array.isArray(farms)) {
      return res.status(400).json({ error: 'userId and farms[] are required.' });
    }
    monitoring.registerTarget({
      userId,
      language: language === 'hi' ? 'hi' : 'en',
      farms: farms as FarmRecord[],
      activeFarmId: typeof activeFarmId === 'string' ? activeFarmId : undefined,
      includeSimulatedFlood: Boolean(includeSimulatedFlood),
    });
    // Kick off an immediate evaluation so the caller gets fresh numbers.
    monitoring
      .runNow(userId)
      .then((summary) => res.json({ ok: true, status: summary ?? monitoring.getStatus(userId) }))
      .catch((err) =>
        res.status(500).json({ error: err instanceof Error ? err.message : 'Monitoring run failed.' })
      );
  });

  app.post('/api/monitoring/run', async (req, res) => {
    const { userId } = req.body ?? {};
    if (typeof userId !== 'string') {
      return res.status(400).json({ error: 'userId is required.' });
    }
    const summary = await monitoring.runNow(userId);
    if (!summary) {
      return res.status(404).json({ error: 'No monitoring target registered for this user.' });
    }
    return res.json({ ok: true, status: summary });
  });

  app.get('/api/monitoring/status', (req, res) => {
    const userId = typeof req.query.userId === 'string' ? req.query.userId : '';
    if (!userId) {
      return res.status(400).json({ error: 'userId query parameter is required.' });
    }
    return res.json({
      ok: true,
      intervalMinutes: monitoring.intervalMinutes,
      targets: monitoring.listTargets(),
      status: monitoring.getStatus(userId),
    });
  });

  // Frontend serving (Vite dev middleware or built dist/)
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Start the independent background monitoring scheduler (Phase 8).
  monitoring.start();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KRISHAK server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start KRISHAK server:', err);
  process.exit(1);
});
