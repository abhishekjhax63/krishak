import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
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
  formatPowerDate,
  listProviders,
  nasaPowerUrl,
  openMeteoElevationUrl,
  openMeteoFloodUrl,
  openMeteoSoilUrl,
} from './src/utils/disasterProviders.ts';
import {
  ALL_VOICE_RESPONSE_ACTIONS,
  parseVoiceCommandDeterministic,
} from './src/utils/voiceCommands.ts';
import { createMonitoringService } from './src/services/monitoringJob.ts';
import {
  dedupeRecords,
  detectCommodity,
  normalizeMandiRecord,
  MANDI_CATEGORIES,
  MANDI_SOURCE_NAME,
  MANDI_SOURCE_URL,
  type MandiRecord,
} from './src/utils/mandiAdvisor.ts';
import { SIMULATED_DISASTER_VILLAGES } from './src/services/demoData.ts';
import type { FarmRecord } from './src/services/demoData.ts';
import type { LiveWeatherData } from './src/services/weatherService.ts';
import type { DailyForecastPoint } from './src/utils/riskEngine.ts';
import type { RiskHistoryEntry } from './src/services/riskHistory.ts';
import type { KrishakNotification } from './src/services/notifications.ts';
import {
  appendRiskHistory,
  checkSupabaseHealth,
  deleteFarm as deleteSupabaseFarm,
  deleteMandiAlert,
  isSupabaseConfigured,
  listFarms as listSupabaseFarms,
  listMandiAlerts,
  listNotifications as listSupabaseNotifications,
  listRiskHistory as listSupabaseRiskHistory,
  markNotificationRead,
  upsertFarm as upsertSupabaseFarm,
  upsertMandiAlert,
  upsertNotifications as upsertSupabaseNotifications,
  type MandiAlertRecord,
} from './src/services/supabaseServer.ts';

// `import.meta.url` is unavailable when this file is bundled as CommonJS (e.g.
// by Vercel's Node builder), so resolve it defensively and fall back to cwd.
const __dirname = (() => {
  try {
    return path.dirname(fileURLToPath(import.meta.url));
  } catch {
    return process.cwd();
  }
})();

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

/**
 * Minimal in-memory fixed-window rate limiter for the AI endpoints. It protects
 * the shared Gemini quota from accidental request storms (for example a client
 * retry loop). Single-process only, which matches this deployment model.
 */
const AI_RATE_WINDOW_MS = 60_000;
const AI_RATE_MAX_REQUESTS = 30;
const aiRateBuckets = new Map<string, { count: number; resetAt: number }>();

function aiRateLimiter(req: express.Request, res: express.Response, next: express.NextFunction) {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const bucket = aiRateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    aiRateBuckets.set(key, { count: 1, resetAt: now + AI_RATE_WINDOW_MS });
    return next();
  }
  bucket.count += 1;
  if (bucket.count > AI_RATE_MAX_REQUESTS) {
    const retryAfterSec = Math.ceil((bucket.resetAt - now) / 1000);
    res.setHeader('Retry-After', String(retryAfterSec));
    return res.status(429).json({
      configured: true,
      code: 'AI_RATE_LIMIT',
      error: `Too many AI requests. Please retry in ${retryAfterSec} seconds.`,
    });
  }
  return next();
}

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
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,relative_humidity_2m_max,wind_speed_10m_max,precipitation_probability_max,et0_fao_evapotranspiration` +
    `&timezone=auto&forecast_days=7`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    const raw = (await response.json()) as Record<string, unknown>;
    const current = raw.current as Record<string, number> | undefined;
    const daily = raw.daily as Record<string, unknown[]> | undefined;
    if (!current || !daily || !Array.isArray(daily.time)) return null;

    const dailyPoints: DailyForecastPoint[] = daily.time.map((dateStr, i) => {
      const precipProb = (daily.precipitation_probability_max as number[])?.[i];
      const et0 = (daily.et0_fao_evapotranspiration as number[])?.[i];
      return {
        date: String(dateStr),
        tempMaxC: Number((daily.temperature_2m_max as number[])?.[i] ?? 0),
        tempMinC: Number((daily.temperature_2m_min as number[])?.[i] ?? 0),
        rainfallMm: Number((daily.precipitation_sum as number[])?.[i] ?? 0),
        humidityMaxPct: Number((daily.relative_humidity_2m_max as number[])?.[i] ?? 65),
        windMaxKmh: Number((daily.wind_speed_10m_max as number[])?.[i] ?? 10),
        weatherCode: Number((daily.weather_code as number[])?.[i] ?? 0),
        ...(Number.isFinite(precipProb) ? { precipProbabilityPct: Number(precipProb) } : {}),
        ...(Number.isFinite(et0) ? { et0Mm: Number(Number(et0).toFixed(2)) } : {}),
      };
    });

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
      ...(dailyPoints[0]?.precipProbabilityPct !== undefined
        ? { precipProbabilityPct: dailyPoints[0].precipProbabilityPct }
        : {}),
      ...(dailyPoints[0]?.et0Mm !== undefined ? { et0Mm: dailyPoints[0].et0Mm } : {}),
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

/* ==========================================================================
   KRISHAK MANDI INTELLIGENCE — server-side data layer
   Proxy + cache for the official AGMARKNET daily mandi quotations published
   on data.gov.in. The API key never leaves the server. When the key is missing
   or the upstream feed is unreachable we return an explicit unavailable/cached
   state — we never fabricate a price.
   ========================================================================== */

const DATA_GOV_RESOURCE_ID = '9ef84268-d588-465a-a308-a864a43d0070';
const DATA_GOV_BASE = `https://api.data.gov.in/resource/${DATA_GOV_RESOURCE_ID}`;
const MANDI_CACHE_TTL_MS = 30 * 60 * 1000;
const MANDI_MAX_LIMIT = 500;
// Vercel's serverless filesystem is read-only except `/tmp`.
const WRITABLE_DIR = process.env.VERCEL ? '/tmp' : process.cwd();
const MANDI_HISTORY_FILE = path.resolve(WRITABLE_DIR, '.krishak-mandi-history.json');

function getDataGovKey(): string | null {
  const raw = process.env.DATA_GOV_API_KEY || process.env.DATA_GOV_IN_API_KEY;
  const key = typeof raw === 'string' ? raw.trim() : '';
  if (!key || key.length < 8 || key === 'MY_DATA_GOV_API_KEY') return null;
  return key;
}

interface MandiQuery {
  state?: string;
  district?: string;
  commodity?: string;
  market?: string;
}

interface MandiCacheEntry {
  records: MandiRecord[];
  total: number;
  fetchedAt: number;
}

const mandiCache = new Map<string, MandiCacheEntry>();
let mandiLastSuccessAt: string | null = null;
let mandiLastError: string | null = null;

function mandiCacheKey(q: MandiQuery, offset: number, limit: number): string {
  return [q.state ?? '', q.district ?? '', q.commodity ?? '', q.market ?? '', offset, limit]
    .join('|')
    .toLowerCase();
}

async function fetchMandiUpstream(
  query: MandiQuery,
  offset: number,
  limit: number
): Promise<{ records: MandiRecord[]; total: number }> {
  const key = getDataGovKey();
  if (!key) {
    const err = new Error('DATA_GOV_API_KEY is not configured on the server.');
    (err as Error & { code?: string }).code = 'MISSING_API_KEY';
    throw err;
  }

  const qs = new URLSearchParams();
  qs.set('api-key', key);
  qs.set('format', 'json');
  qs.set('limit', String(limit));
  qs.set('offset', String(offset));
  if (query.state) qs.set('filters[state.keyword]', query.state);
  if (query.district) qs.set('filters[district.keyword]', query.district);
  if (query.commodity) qs.set('filters[commodity.keyword]', query.commodity);
  if (query.market) qs.set('filters[market.keyword]', query.market);

  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(`${DATA_GOV_BASE}?${qs.toString()}`, {
        signal: AbortSignal.timeout(12000),
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) throw new Error(`data.gov.in returned HTTP ${response.status}`);
      const payload = (await response.json()) as {
        records?: Record<string, unknown>[];
        total?: number | string;
        error?: string;
      };
      if (payload.error) throw new Error(payload.error);
      const raw = Array.isArray(payload.records) ? payload.records : [];
      const records = dedupeRecords(
        raw.map((r) => normalizeMandiRecord(r)).filter((r): r is MandiRecord => r !== null)
      );
      return { records, total: Number(payload.total) || records.length };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('data.gov.in request failed.');
}

/** Fetch with cache, retry and an honest LIVE / CACHE / UNAVAILABLE verdict. */
async function mandiGetPrices(
  q: MandiQuery,
  offset: number,
  limit: number
): Promise<{
  status: 'LIVE' | 'CACHE' | 'UNAVAILABLE';
  records: MandiRecord[];
  total: number;
  fetchedAt: string | null;
  message?: string;
  code?: 'MISSING_API_KEY' | 'UPSTREAM_UNAVAILABLE';
}> {
  const cacheKey = mandiCacheKey(q, offset, limit);
  const cached = mandiCache.get(cacheKey);

  if (cached && Date.now() - cached.fetchedAt < MANDI_CACHE_TTL_MS) {
    return {
      status: 'LIVE',
      records: cached.records,
      total: cached.total,
      fetchedAt: new Date(cached.fetchedAt).toISOString(),
    };
  }

  try {
    const { records, total } = await fetchMandiUpstream(q, offset, limit);
    const fetchedAt = Date.now();
    mandiCache.set(cacheKey, { records, total, fetchedAt });
    mandiLastSuccessAt = new Date(fetchedAt).toISOString();
    mandiLastError = null;
    recordMandiHistory(records);
    return { status: 'LIVE', records, total, fetchedAt: new Date(fetchedAt).toISOString() };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    mandiLastError = message;
    if (cached) {
      return {
        status: 'CACHE',
        records: cached.records,
        total: cached.total,
        fetchedAt: new Date(cached.fetchedAt).toISOString(),
        message,
      };
    }
    const code =
      (err as { code?: string }).code === 'MISSING_API_KEY' ? 'MISSING_API_KEY' : 'UPSTREAM_UNAVAILABLE';
    return { status: 'UNAVAILABLE', records: [], total: 0, fetchedAt: null, message, code };
  }
}

/* ------------------------------------------------ rolling history snapshots */
interface MandiHistoryEntry {
  commodity: string;
  variety: string;
  market: string;
  state: string;
  district: string;
  points: Record<string, number>; // arrivalDate -> modal price (₹/quintal)
}

type MandiHistoryStore = Record<string, MandiHistoryEntry>;

let mandiHistory: MandiHistoryStore | null = null;
let mandiHistorySaveTimer: NodeJS.Timeout | null = null;

function loadMandiHistory(): MandiHistoryStore {
  if (mandiHistory) return mandiHistory;
  try {
    const parsed = JSON.parse(fs.readFileSync(MANDI_HISTORY_FILE, 'utf8')) as MandiHistoryStore;
    mandiHistory = parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    mandiHistory = {};
  }
  return mandiHistory;
}

function scheduleMandiHistorySave(): void {
  if (mandiHistorySaveTimer) return;
  mandiHistorySaveTimer = setTimeout(() => {
    mandiHistorySaveTimer = null;
    try {
      fs.writeFileSync(MANDI_HISTORY_FILE, JSON.stringify(mandiHistory ?? {}));
    } catch {
      // Non-fatal: history simply won't persist this cycle.
    }
  }, 2000);
}

/** Accumulate verified daily quotations so trends build up over time. */
function recordMandiHistory(records: MandiRecord[]): void {
  const store = loadMandiHistory();
  let changed = false;
  for (const r of records) {
    if (!r.arrivalDate) continue;
    const key = `${r.commodity}|${r.variety}|${r.market}`.toLowerCase();
    const entry =
      store[key] ??
      ({
        commodity: r.commodity,
        variety: r.variety,
        market: r.market,
        state: r.state,
        district: r.district,
        points: {},
      } satisfies MandiHistoryEntry);
    if (entry.points[r.arrivalDate] !== r.modalPrice) {
      entry.points[r.arrivalDate] = r.modalPrice;
      store[key] = entry;
      changed = true;
    }
  }
  if (changed) scheduleMandiHistorySave();
}

function mandiHistorySeries(
  commodity: string,
  market: string | undefined,
  days: number
): Array<{ date: string; modalPrice: number; market: string }> {
  const store = loadMandiHistory();
  const cutoff = Date.now() - days * 86_400_000;
  const out: Array<{ date: string; modalPrice: number; market: string }> = [];
  for (const entry of Object.values(store)) {
    if (commodity && entry.commodity.toLowerCase() !== commodity.toLowerCase()) continue;
    if (market && entry.market.toLowerCase() !== market.toLowerCase()) continue;
    for (const [date, price] of Object.entries(entry.points)) {
      const t = Date.parse(date);
      if (!Number.isNaN(t) && t < cutoff) continue;
      out.push({ date, modalPrice: price, market: entry.market });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

function mandiHistoryPointCount(): number {
  return Object.values(loadMandiHistory()).reduce((n, e) => n + Object.keys(e.points).length, 0);
}

function mandiStr(value: unknown): string | undefined {
  const s = typeof value === 'string' ? value.trim() : '';
  return s || undefined;
}

// The monitoring service from the most recent `createApp()` call, so the
// long-lived server entry point can start its background scheduler.
let monitoringService: ReturnType<typeof createMonitoringService> | null = null;

/**
 * Builds the KRISHAK Express application containing every `/api/*` route.
 * Exported so the identical handlers are reused in two runtimes:
 *   1. the long-lived Node server (`startServer`, local dev + `npm start`), and
 *   2. the Vercel serverless function (`api/index.ts`) in production.
 * It never calls `listen()` or serves the frontend, so it stays platform-agnostic.
 */
export async function createApp(): Promise<express.Express> {
  const app = express();
  app.use(express.json({ limit: '8mb' }));
  // Protect the shared AI quota from request storms.
  app.use('/api/ai', aiRateLimiter);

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
      `&hourly=temperature_2m,relative_humidity_2m,precipitation_probability,precipitation,wind_speed_10m,weather_code` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,relative_humidity_2m_max,wind_speed_10m_max,precipitation_probability_max,et0_fao_evapotranspiration` +
      `&timezone=auto&forecast_days=7&forecast_hours=24`;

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

  // ---- Phase 14: real disaster data provider adapters -----------------
  // Provider registry (documents what is actually reachable; never fabricates).
  app.get('/api/disaster/providers', (_req, res) => {
    res.json({ providers: listProviders(false) });
  });

  // GloFAS river discharge forecast (Open-Meteo Flood API).
  app.get('/api/flood/river-discharge', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
    }
    const forecastDays = Number(req.query.forecastDays) || 30;
    const pastDays = Number(req.query.pastDays) || 7;
    try {
      const response = await fetch(openMeteoFloodUrl(lat, lng, { forecastDays, pastDays }), {
        signal: AbortSignal.timeout(9000),
      });
      if (!response.ok) {
        return res.status(502).json({ error: `Open-Meteo Flood API returned HTTP ${response.status}` });
      }
      const data = (await response.json()) as {
        daily?: {
          time?: string[];
          river_discharge?: (number | null)[];
          river_discharge_mean?: (number | null)[];
          river_discharge_median?: (number | null)[];
          river_discharge_max?: (number | null)[];
          river_discharge_min?: (number | null)[];
        };
      };
      const time = data.daily?.time ?? [];
      const discharge = data.daily?.river_discharge ?? [];
      const points = time.map((t, i) => ({ date: t, dischargeM3s: discharge[i] ?? null })).filter((p) => p.dischargeM3s !== null);
      if (points.length === 0) {
        return res.status(404).json({
          error: 'No river discharge cell is available for this coordinate (no modelled river nearby).',
          providerId: 'OPEN_METEO_FLOOD',
        });
      }
      return res.json({
        provider: 'Open-Meteo Flood API',
        dataset: 'GloFAS v4',
        fetchedAt: new Date().toISOString(),
        resolution: '~5 km hydrological grid',
        license: 'CC-BY-4.0',
        units: 'm³/s',
        points,
        meanDailyM3s: data.daily?.river_discharge_mean ?? [],
      });
    } catch (err) {
      return res.status(503).json({
        error: err instanceof Error ? err.message : 'Unable to reach the Open-Meteo Flood API.',
        providerId: 'OPEN_METEO_FLOOD',
      });
    }
  });

  // Copernicus DEM elevation (Open-Meteo Elevation API).
  app.get('/api/elevation', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
    }
    try {
      const response = await fetch(openMeteoElevationUrl(lat, lng), { signal: AbortSignal.timeout(7000) });
      if (!response.ok) {
        return res.status(502).json({ error: `Open-Meteo Elevation API returned HTTP ${response.status}` });
      }
      const data = (await response.json()) as { elevation?: number[] };
      const elevationM = Array.isArray(data.elevation) ? data.elevation[0] : null;
      if (typeof elevationM !== 'number') {
        return res.status(404).json({ error: 'No elevation sample returned for this coordinate.', providerId: 'OPEN_METEO_ELEVATION' });
      }
      return res.json({
        provider: 'Open-Meteo Elevation API',
        dataset: 'Copernicus DEM GLO-90',
        fetchedAt: new Date().toISOString(),
        resolution: '90 m DEM',
        license: 'CC-BY-4.0',
        units: 'm',
        elevationM,
      });
    } catch (err) {
      return res.status(503).json({
        error: err instanceof Error ? err.message : 'Unable to reach the Open-Meteo Elevation API.',
        providerId: 'OPEN_METEO_ELEVATION',
      });
    }
  });

  // Soil moisture / ET0 (Open-Meteo land-surface variables).
  app.get('/api/soil/moisture', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
    }
    const forecastDays = Number(req.query.forecastDays) || 3;
    try {
      const response = await fetch(openMeteoSoilUrl(lat, lng, forecastDays), { signal: AbortSignal.timeout(8000) });
      if (!response.ok) {
        return res.status(502).json({ error: `Open-Meteo soil request returned HTTP ${response.status}` });
      }
      const data = (await response.json()) as {
        hourly?: {
          time?: string[];
          soil_moisture_0_to_7cm?: (number | null)[];
          soil_moisture_7_to_28cm?: (number | null)[];
          soil_temperature_0cm?: (number | null)[];
          et0_fao_evapotranspiration?: (number | null)[];
        };
      };
      const h = data.hourly ?? {};
      const time = h.time ?? [];
      const series = time.map((t, i) => ({
        time: t,
        soilMoisture0to7: h.soil_moisture_0_to_7cm?.[i] ?? null,
        soilMoisture7to28: h.soil_moisture_7_to_28cm?.[i] ?? null,
        soilTempC: h.soil_temperature_0cm?.[i] ?? null,
        et0Mm: h.et0_fao_evapotranspiration?.[i] ?? null,
      }));
      if (series.length === 0) {
        return res.status(404).json({ error: 'No soil moisture series returned for this coordinate.', providerId: 'OPEN_METEO_SOIL' });
      }
      return res.json({
        provider: 'Open-Meteo Soil Variables',
        fetchedAt: new Date().toISOString(),
        resolution: '~11 km modelled grid cell',
        license: 'CC-BY-4.0',
        units: { soilMoisture: 'm³/m³', soilTempC: '°C', et0Mm: 'mm' },
        series,
      });
    } catch (err) {
      return res.status(503).json({
        error: err instanceof Error ? err.message : 'Unable to reach Open-Meteo soil variables.',
        providerId: 'OPEN_METEO_SOIL',
      });
    }
  });

  // NASA POWER daily precipitation + soil wetness (independent cross-check).
  app.get('/api/nasa-power', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
    }
    const days = Math.min(Math.max(Number(req.query.days) || 10, 1), 30);
    const end = new Date();
    const start = new Date(end.getTime() - (days - 1) * 86400000);
    // NASA POWER lags ~2 days; end at yesterday.
    end.setUTCDate(end.getUTCDate() - 2);
    start.setUTCDate(start.getUTCDate() - 2);
    try {
      const response = await fetch(nasaPowerUrl(lat, lng, formatPowerDate(start), formatPowerDate(end)), {
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) {
        return res.status(502).json({ error: `NASA POWER returned HTTP ${response.status}` });
      }
      const data = (await response.json()) as {
        properties?: { parameter?: Record<string, Record<string, number>> };
      };
      const params = data.properties?.parameter ?? {};
      const precip = params.PRECTOTCORR ?? {};
      const dates = Object.keys(precip).sort();
      const series = dates.map((d) => ({
        date: d,
        precipitationMm: precip[d] ?? null,
        soilWetnessTopPct: params.GWETTOP?.[d] ?? null,
        tempC: params.T2M?.[d] ?? null,
      }));
      if (series.length === 0) {
        return res.status(404).json({ error: 'No NASA POWER daily samples returned.', providerId: 'NASA_POWER' });
      }
      return res.json({
        provider: 'NASA POWER',
        dataset: 'MERRA-2 / satellite-derived daily meteorology',
        fetchedAt: new Date().toISOString(),
        resolution: '0.5° × 0.625° reanalysis',
        license: 'Public domain (NASA)',
        units: { precipitationMm: 'mm/day', soilWetnessTopPct: '%', tempC: '°C' },
        series,
      });
    } catch (err) {
      return res.status(503).json({
        error: err instanceof Error ? err.message : 'Unable to reach NASA POWER.',
        providerId: 'NASA_POWER',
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

  // Gemini AI Daily Farm Action Plan (spec §9 — highest priority surface).
  // Grounded strictly in the supplied field context; the client validates the
  // response and keeps its deterministic plan when this call fails.
  app.post('/api/ai/daily-plan', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        configured: false,
        code: 'AI_KEY_MISSING',
        error: 'GEMINI_API_KEY is not configured. The deterministic rule-based plan is shown instead.',
      });
    }

    const {
      farmName,
      village,
      district,
      cropType,
      cropStage,
      sowingDate,
      areaHectares,
      soilType,
      drainageCondition,
      irrigationMethod,
      weather,
      risk,
      irrigation,
      language,
    } = req.body ?? {};

    if (!cropType || typeof cropType !== 'string') {
      return res.status(400).json({ error: 'A crop type is required to build a daily action plan.' });
    }

    const safeLang = language === 'hi' ? 'simple, practical Hindi (Devanagari script)' : 'clear, practical English';
    const context = {
      parcel: {
        farmName: String(farmName || 'Plot').slice(0, 80),
        village: String(village || '').slice(0, 60),
        district: String(district || '').slice(0, 60),
        cropType: String(cropType).slice(0, 60),
        cropStage: String(cropStage || '').slice(0, 60),
        sowingDate: String(sowingDate || '').slice(0, 30),
        areaHectares: Number(areaHectares) || null,
        soilType: String(soilType || '').slice(0, 50),
        drainageCondition: String(drainageCondition || '').slice(0, 20),
        irrigationMethod: String(irrigationMethod || '').slice(0, 50),
      },
      weather: weather && typeof weather === 'object' ? weather : null,
      deterministicRisk: risk && typeof risk === 'object' ? risk : null,
      irrigationWaterBalance: irrigation && typeof irrigation === 'object' ? irrigation : null,
    };

    const prompt =
      `Produce today's farm action plan in ${safeLang} for this Indian farmer's parcel.\n` +
      `Use ONLY the supplied context. Never invent weather values, soil test numbers, mandi prices, pesticide dosages, or calibrated probability percentages. ` +
      `If an input is missing, say so in missingInfo instead of guessing.\n` +
      `Give at most 3 actions, ordered most urgent first. Each action must reference at least one number that appears in the context.\n` +
      `Context JSON:\n${JSON.stringify(context).slice(0, 6000)}`;

    const actionSchema = {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: 'short stable slug for this action' },
        titleEn: { type: Type.STRING },
        titleHi: { type: Type.STRING },
        priority: { type: Type.STRING, description: 'HIGH, MEDIUM or LOW' },
        windowEn: { type: Type.STRING, description: 'when to do it, e.g. "Today, early morning"' },
        windowHi: { type: Type.STRING },
        explanationEn: { type: Type.STRING },
        explanationHi: { type: Type.STRING },
        relevantData: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'the exact figures from context that justify this action',
        },
        nextStepEn: { type: Type.STRING },
        nextStepHi: { type: Type.STRING },
        sourceRefs: { type: Type.ARRAY, items: { type: Type.STRING } },
        missingInfo: { type: Type.ARRAY, items: { type: Type.STRING } },
        confidenceEn: { type: Type.STRING, description: 'honest description of confidence, no fake percentages' },
        confidenceHi: { type: Type.STRING },
      },
      required: [
        'titleEn',
        'titleHi',
        'priority',
        'explanationEn',
        'explanationHi',
        'nextStepEn',
        'nextStepHi',
      ],
    };

    const schema = {
      type: Type.OBJECT,
      properties: {
        actions: { type: Type.ARRAY, items: actionSchema },
        dataSources: { type: Type.ARRAY, items: { type: Type.STRING } },
        missingInfo: { type: Type.ARRAY, items: { type: Type.STRING } },
        disclaimerEn: { type: Type.STRING },
        disclaimerHi: { type: Type.STRING },
      },
      required: ['actions'],
    };

    try {
      const { text, modelUsed } = await generateContentResilient(ai, (model) => ({
        contents: prompt,
        config: {
          systemInstruction:
            'You are KRISHAK (कृषक), a practical agronomy advisor for Indian farmers. Recommend only low-risk, verifiable field actions grounded in the provided context. Never promise guaranteed yields or profits and never present a visual or modeled estimate as a measured fact.',
          responseMimeType: 'application/json',
          responseSchema: schema,
          ...(supportsThinking(model)
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      }));

      const parsed = JSON.parse(text || '{}');
      return res.json({
        configured: true,
        source: 'gemini',
        modelUsed,
        plan: parsed,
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
      ? `Active Farm: ${String(farmContext.farmName || '')}, Khata/Khesra: ${String(farmContext.khataNumber || 'N/A')}/${String(farmContext.khesraNumber || 'N/A')}, Soil: ${String(farmContext.soilType || 'Alluvial Loam')}, Crop: ${String(farmContext.cropType || '')} (${String(farmContext.cropStage || '')}), Top Recommended Crop to Sow: ${String(farmContext.topRecommendedCrop || 'N/A')}, Location: ${String(farmContext.village || '')}, ${String(farmContext.district || '')}, Drainage: ${String(farmContext.drainageCondition || '')}, Irrigation: ${String(farmContext.irrigationMethod || '')}, Land Area: ${farmContext.areaHectares ?? 'N/A'} ha (${farmContext.boundaryCorners ?? 0} boundary corners), Live Weather: ${farmContext.tempC ?? 'N/A'}°C (${String(farmContext.weatherLabel || '')}), Humidity: ${farmContext.humidityPct ?? 'N/A'}%, Rain: ${farmContext.rainMm ?? 0} mm, Deterministic Risk Index: ${farmContext.riskIndex ?? 'N/A'}/100 (${String(farmContext.riskCategory || 'N/A')}), Unread monitoring alerts: ${farmContext.activeAlerts ?? 0}.`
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
  monitoringService = monitoring;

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

  /* ======================================================================
     KRISHAK MANDI INTELLIGENCE (AGMARKNET via data.gov.in)
     ====================================================================== */

  app.get('/api/mandi/status', (_req, res) => {
    res.json({
      ok: true,
      keyConfigured: Boolean(getDataGovKey()),
      lastSuccessAt: mandiLastSuccessAt,
      lastError: mandiLastError,
      historyPoints: mandiHistoryPointCount(),
      categories: MANDI_CATEGORIES,
      source: { name: MANDI_SOURCE_NAME, url: MANDI_SOURCE_URL },
    });
  });

  app.get('/api/mandi/prices', async (req, res) => {
    const query: MandiQuery = {
      state: mandiStr(req.query.state),
      district: mandiStr(req.query.district),
      commodity: mandiStr(req.query.commodity),
      market: mandiStr(req.query.market),
    };
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const limit = Math.min(MANDI_MAX_LIMIT, Math.max(1, Number(req.query.limit) || 100));
    const result = await mandiGetPrices(query, offset, limit);
    res.json({
      ok: result.status !== 'UNAVAILABLE',
      status: result.status,
      code: result.code ?? null,
      message: result.message ?? null,
      keyConfigured: Boolean(getDataGovKey()),
      records: result.records,
      total: result.total,
      offset,
      limit,
      fetchedAt: result.fetchedAt,
      source: { name: MANDI_SOURCE_NAME, url: MANDI_SOURCE_URL },
    });
  });

  app.get('/api/mandi/history', (req, res) => {
    const commodity = mandiStr(req.query.commodity);
    if (!commodity) return res.status(400).json({ error: 'commodity query parameter is required.' });
    const market = mandiStr(req.query.market);
    const days = Math.min(365, Math.max(7, Number(req.query.days) || 90));
    const series = mandiHistorySeries(commodity, market, days);
    return res.json({
      ok: true,
      commodity,
      market: market ?? null,
      days,
      series,
      source: { name: MANDI_SOURCE_NAME, url: MANDI_SOURCE_URL },
    });
  });

  // Grounded AI market advisor — retrieves real records before answering.
  app.post('/api/ai/market-advisor', async (req, res) => {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const language = req.body?.language === 'hi' ? 'hi' : 'en';
    const context = (req.body?.context ?? {}) as MandiQuery;
    if (!question) return res.status(400).json({ error: 'question is required.' });

    const commodity = context.commodity || detectCommodity(question) || undefined;
    const result = await mandiGetPrices(
      { state: context.state, district: context.district, commodity, market: context.market },
      0,
      30
    );
    const records = result.records;
    const ai = getGeminiClient();

    if (!ai) {
      return res.json({
        ok: false,
        grounded: false,
        code: 'AI_UNAVAILABLE',
        answer:
          language === 'hi'
            ? 'KRISHAK AI इस समय उपलब्ध नहीं है। कृपया मंडी सूची में नवीनतम दर देखें।'
            : 'KRISHAK AI is unavailable right now. Please check the latest rates in the Mandi list.',
        records: records.slice(0, 10),
        status: result.status,
        source: { name: MANDI_SOURCE_NAME, url: MANDI_SOURCE_URL },
      });
    }

    if (result.status === 'UNAVAILABLE') {
      const missingKey = result.code === 'MISSING_API_KEY';
      return res.json({
        ok: false,
        grounded: false,
        code: result.code ?? 'UNAVAILABLE',
        answer:
          language === 'hi'
            ? missingKey
              ? 'सरकारी मंडी डेटा स्रोत की कुंजी कॉन्फ़िगर नहीं है, इसलिए मैं भाव की पुष्टि नहीं कर सकता। कोई कृत्रिम भाव नहीं दिखाया जाएगा।'
              : 'मंडी डेटा स्रोत अभी उपलब्ध नहीं है। कृपया बाद में पुनः प्रयास करें।'
            : missingKey
              ? 'The official mandi data source key is not configured, so I cannot confirm any price. No artificial price will be shown.'
              : 'The mandi data source is currently unreachable. Please try again later.',
        records: [],
        status: result.status,
        source: { name: MANDI_SOURCE_NAME, url: MANDI_SOURCE_URL },
      });
    }

    const table = records
      .slice(0, 20)
      .map(
        (r) =>
          `- ${r.commodity} (${r.variety || '—'}, grade ${r.grade || '—'}) at ${r.market}, ${r.district}, ${r.state}: modal ₹${r.modalPrice}/quintal (min ₹${r.minPrice}, max ₹${r.maxPrice}), reported ${r.arrivalDate}`
      )
      .join('\n');

    const systemInstruction = [
      'You are KRISHAK (कृषक), a practical mandi price advisor for Indian farmers.',
      'Answer ONLY from the verified AGMARKNET records supplied below.',
      'Never invent, estimate or extrapolate a price that is not present in the records.',
      'Every factual price you state must include the market, the reporting date and the unit (₹ per quintal).',
      'Mention that these are wholesale mandi prices, not retail consumer prices.',
      'If the records do not cover the question, say clearly that no verified record is available.',
      `Data source: ${MANDI_SOURCE_NAME}.`,
      language === 'hi' ? 'उत्तर हिंदी में दें।' : 'Answer in English.',
    ].join(' ');

    try {
      const { text, modelUsed } = await generateContentResilient(ai, (model) => ({
        contents: `Farmer question: ${question}\n\nVerified mandi records (source: ${MANDI_SOURCE_NAME}):\n${table}`,
        config: {
          systemInstruction,
          ...(supportsThinking(model) ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
        },
      }));
      return res.json({
        ok: true,
        grounded: true,
        answer: text,
        modelUsed,
        records: records.slice(0, 20),
        status: result.status,
        fetchedAt: result.fetchedAt,
        source: { name: MANDI_SOURCE_NAME, url: MANDI_SOURCE_URL },
      });
    } catch (err) {
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'Market advisor generation failed.',
        records: records.slice(0, 20),
      });
    }
  });

  /* ======================================================================
     SUPABASE (Postgres) DATA LAYER
     The browser never holds the Supabase secret key; every call is proxied
     here. owner/user ids are supplied by the caller and used as query filters,
     but the caller's Firebase identity is not verified on these routes. The
     service-role key bypasses RLS, so those filters are not an authorization
     boundary. See supabase/schema.sql for the current trust limitation.
     ====================================================================== */

  const sendDbError = (res: express.Response, err: unknown, status = 500) => {
    const message = err instanceof Error ? err.message : 'Unexpected database error.';
    return res.status(message.includes('not configured') ? 503 : status).json({
      ok: false,
      configured: isSupabaseConfigured(),
      error: message,
    });
  };

  app.get('/api/supabase/status', async (_req, res) => {
    if (!isSupabaseConfigured()) {
      return res.json({
        ok: false,
        configured: false,
        message: 'SUPABASE_URL / SUPABASE_SECRET_KEY are not set on the server.',
      });
    }
    const health = await checkSupabaseHealth();
    return res.json({
      ok: health.ok,
      configured: true,
      error: health.error ?? null,
      timestamp: new Date().toISOString(),
    });
  });

  // ---- Farms + boundaries ----
  app.get('/api/db/farms', async (req, res) => {
    const ownerId = typeof req.query.ownerId === 'string' ? req.query.ownerId : '';
    if (!ownerId) return res.status(400).json({ ok: false, error: 'ownerId query parameter is required.' });
    try {
      return res.json({ ok: true, farms: await listSupabaseFarms(ownerId) });
    } catch (err) {
      return sendDbError(res, err);
    }
  });

  app.post('/api/db/farms', async (req, res) => {
    const farm = req.body as FarmRecord | undefined;
    if (!farm || typeof farm.id !== 'string' || typeof farm.ownerId !== 'string') {
      return res.status(400).json({ ok: false, error: 'A farm object with id and ownerId is required.' });
    }
    try {
      await upsertSupabaseFarm(farm);
      return res.json({ ok: true, id: farm.id });
    } catch (err) {
      return sendDbError(res, err);
    }
  });

  app.delete('/api/db/farms/:id', async (req, res) => {
    const ownerId = typeof req.query.ownerId === 'string' ? req.query.ownerId : '';
    if (!ownerId) return res.status(400).json({ ok: false, error: 'ownerId query parameter is required.' });
    try {
      await deleteSupabaseFarm(req.params.id, ownerId);
      return res.json({ ok: true });
    } catch (err) {
      return sendDbError(res, err);
    }
  });

  // ---- Risk history ----
  app.get('/api/db/risk-history', async (req, res) => {
    const userId = typeof req.query.userId === 'string' ? req.query.userId : '';
    if (!userId) return res.status(400).json({ ok: false, error: 'userId query parameter is required.' });
    try {
      return res.json({ ok: true, entries: await listSupabaseRiskHistory(userId) });
    } catch (err) {
      return sendDbError(res, err);
    }
  });

  app.post('/api/db/risk-history', async (req, res) => {
    const entry = req.body as RiskHistoryEntry | undefined;
    if (!entry || typeof entry.id !== 'string' || typeof entry.userId !== 'string') {
      return res.status(400).json({ ok: false, error: 'A risk-history entry with id and userId is required.' });
    }
    try {
      await appendRiskHistory(entry);
      return res.json({ ok: true, id: entry.id });
    } catch (err) {
      return sendDbError(res, err);
    }
  });

  // ---- Smart notifications ----
  app.get('/api/db/notifications', async (req, res) => {
    const userId = typeof req.query.userId === 'string' ? req.query.userId : '';
    if (!userId) return res.status(400).json({ ok: false, error: 'userId query parameter is required.' });
    try {
      return res.json({ ok: true, notifications: await listSupabaseNotifications(userId) });
    } catch (err) {
      return sendDbError(res, err);
    }
  });

  app.post('/api/db/notifications', async (req, res) => {
    const items = req.body?.notifications as KrishakNotification[] | undefined;
    if (!Array.isArray(items)) {
      return res.status(400).json({ ok: false, error: 'notifications[] is required.' });
    }
    try {
      await upsertSupabaseNotifications(items);
      return res.json({ ok: true, count: items.length });
    } catch (err) {
      return sendDbError(res, err);
    }
  });

  app.patch('/api/db/notifications/:id/read', async (req, res) => {
    const userId = typeof req.body?.userId === 'string' ? req.body.userId : '';
    if (!userId) return res.status(400).json({ ok: false, error: 'userId is required.' });
    try {
      await markNotificationRead(userId, req.params.id, req.body?.isRead !== false);
      return res.json({ ok: true });
    } catch (err) {
      return sendDbError(res, err);
    }
  });

  // ---- Mandi price alerts ----
  app.get('/api/db/mandi-alerts', async (req, res) => {
    const userId = typeof req.query.userId === 'string' ? req.query.userId : '';
    if (!userId) return res.status(400).json({ ok: false, error: 'userId query parameter is required.' });
    try {
      return res.json({ ok: true, alerts: await listMandiAlerts(userId) });
    } catch (err) {
      return sendDbError(res, err);
    }
  });

  app.post('/api/db/mandi-alerts', async (req, res) => {
    const alert = req.body as MandiAlertRecord | undefined;
    if (!alert || typeof alert.id !== 'string' || typeof alert.userId !== 'string' || typeof alert.commodity !== 'string') {
      return res.status(400).json({ ok: false, error: 'A mandi alert with id, userId and commodity is required.' });
    }
    try {
      await upsertMandiAlert(alert);
      return res.json({ ok: true, id: alert.id });
    } catch (err) {
      return sendDbError(res, err);
    }
  });

  app.delete('/api/db/mandi-alerts/:id', async (req, res) => {
    const userId = typeof req.query.userId === 'string' ? req.query.userId : '';
    if (!userId) return res.status(400).json({ ok: false, error: 'userId query parameter is required.' });
    try {
      await deleteMandiAlert(req.params.id, userId);
      return res.json({ ok: true });
    } catch (err) {
      return sendDbError(res, err);
    }
  });

  return app;
}

/**
 * Long-lived Node entry point (local dev + `npm start`).
 * On Vercel the app is served through `api/index.ts`, so this is skipped there.
 */
async function startServer() {
  const app = await createApp();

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
  monitoringService?.start();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KRISHAK server listening on http://0.0.0.0:${PORT}`);
  });
}

// Only auto-start the long-lived server outside Vercel's serverless runtime,
// where `api/index.ts` consumes `createApp` directly instead.
if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start KRISHAK server:', err);
    process.exit(1);
  });
}
