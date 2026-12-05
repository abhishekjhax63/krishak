/**
 * KRISHAK — Frontend disaster data provider clients (Phase 14 / 15)
 *
 * Thin typed wrappers around the backend provider adapters. Every call
 * returns an explicit ok/unavailable state — a failed request NEVER becomes
 * fabricated hazard data. Responses are cached with a short TTL to respect
 * upstream rate limits.
 */

import { DISASTER_PROVIDERS, type ProviderMeta } from '../utils/disasterProviders';

export interface ProviderEnvelope<T> {
  ok: boolean;
  data: T | null;
  /** Human-readable reason when ok=false. */
  error: string | null;
  /** True when the provider is genuinely not available (vs a transient error). */
  unavailable: boolean;
  providerId: string | null;
  fetchedAt: string;
}

export interface RiverDischargePoint {
  date: string;
  dischargeM3s: number | null;
}

export interface RiverDischargeData {
  provider: string;
  dataset: string;
  resolution: string;
  license: string;
  units: string;
  points: RiverDischargePoint[];
  meanDailyM3s: (number | null)[];
  fetchedAt: string;
}

export interface ElevationData {
  provider: string;
  dataset: string;
  resolution: string;
  license: string;
  units: string;
  elevationM: number;
  fetchedAt: string;
}

export interface SoilHourlyPoint {
  time: string;
  soilMoisture0to7: number | null;
  soilMoisture7to28: number | null;
  soilTempC: number | null;
  et0Mm: number | null;
}

export interface SoilMoistureData {
  provider: string;
  resolution: string;
  license: string;
  units: { soilMoisture: string; soilTempC: string; et0Mm: string };
  series: SoilHourlyPoint[];
  fetchedAt: string;
}

export interface NasaPowerDailyPoint {
  date: string;
  precipitationMm: number | null;
  soilWetnessTopPct: number | null;
  tempC: number | null;
}

export interface NasaPowerData {
  provider: string;
  dataset: string;
  resolution: string;
  license: string;
  units: { precipitationMm: string; soilWetnessTopPct: string; tempC: string };
  series: NasaPowerDailyPoint[];
  fetchedAt: string;
}

interface CacheEntry<T> {
  at: number;
  value: ProviderEnvelope<T>;
}
const TTL_MS = 10 * 60 * 1000; // 10 minutes
const cache = new Map<string, CacheEntry<unknown>>();

function cacheGet<T>(key: string): ProviderEnvelope<T> | null {
  const hit = cache.get(key) as CacheEntry<T> | undefined;
  if (!hit) return null;
  if (Date.now() - hit.at > TTL_MS) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}
function cacheSet<T>(key: string, value: ProviderEnvelope<T>): void {
  cache.set(key, { at: Date.now(), value });
}

async function getJson<T>(
  url: string,
  cacheKey: string,
  providerId: string
): Promise<ProviderEnvelope<T>> {
  const cached = cacheGet<T>(cacheKey);
  if (cached) return cached;

  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    const body = (await res.json().catch(() => null)) as (T & { error?: string; providerId?: string }) | null;
    if (!res.ok || !body) {
      const unavailable = res.status === 404 || res.status === 400;
      const env: ProviderEnvelope<T> = {
        ok: false,
        data: null,
        error: body?.error || `Provider returned HTTP ${res.status}`,
        unavailable,
        providerId: body?.providerId || providerId,
        fetchedAt: new Date().toISOString(),
      };
      // Cache transient failures briefly only for hard-unavailable states.
      if (unavailable) cacheSet(cacheKey, env);
      return env;
    }
    const env: ProviderEnvelope<T> = {
      ok: true,
      data: body,
      error: null,
      unavailable: false,
      providerId,
      fetchedAt: new Date().toISOString(),
    };
    cacheSet(cacheKey, env);
    return env;
  } catch (err) {
    return {
      ok: false,
      data: null,
      error: err instanceof Error ? err.message : 'Network request failed.',
      unavailable: false,
      providerId,
      fetchedAt: new Date().toISOString(),
    };
  }
}

export function clearProviderCache(): void {
  cache.clear();
}

export function fetchRiverDischarge(
  lat: number,
  lng: number,
  opts: { forecastDays?: number; pastDays?: number } = {}
): Promise<ProviderEnvelope<RiverDischargeData>> {
  const forecastDays = opts.forecastDays ?? 30;
  const pastDays = opts.pastDays ?? 7;
  const url = `/api/flood/river-discharge?lat=${lat.toFixed(4)}&lng=${lng.toFixed(4)}&forecastDays=${forecastDays}&pastDays=${pastDays}`;
  return getJson<RiverDischargeData>(url, `flood:${lat.toFixed(3)},${lng.toFixed(3)},${forecastDays},${pastDays}`, 'OPEN_METEO_FLOOD');
}

export function fetchElevation(lat: number, lng: number): Promise<ProviderEnvelope<ElevationData>> {
  const url = `/api/elevation?lat=${lat.toFixed(4)}&lng=${lng.toFixed(4)}`;
  return getJson<ElevationData>(url, `elev:${lat.toFixed(3)},${lng.toFixed(3)}`, 'OPEN_METEO_ELEVATION');
}

export function fetchSoilMoisture(
  lat: number,
  lng: number,
  forecastDays = 3
): Promise<ProviderEnvelope<SoilMoistureData>> {
  const url = `/api/soil/moisture?lat=${lat.toFixed(4)}&lng=${lng.toFixed(4)}&forecastDays=${forecastDays}`;
  return getJson<SoilMoistureData>(url, `soil:${lat.toFixed(3)},${lng.toFixed(3)},${forecastDays}`, 'OPEN_METEO_SOIL');
}

export function fetchNasaPower(lat: number, lng: number, days = 10): Promise<ProviderEnvelope<NasaPowerData>> {
  const url = `/api/nasa-power?lat=${lat.toFixed(4)}&lng=${lng.toFixed(4)}&days=${days}`;
  return getJson<NasaPowerData>(url, `power:${lat.toFixed(3)},${lng.toFixed(3)},${days}`, 'NASA_POWER');
}

export function getProviderRegistry(): ProviderMeta[] {
  return DISASTER_PROVIDERS.slice();
}
