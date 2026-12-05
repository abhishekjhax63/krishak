/* ==========================================================================
   KRISHAK MANDI INTELLIGENCE — client service
   Thin, typed wrapper over the server's /api/mandi/* and /api/ai/market-advisor
   endpoints. Successful quotations are cached in IndexedDB so farmers can still
   read the last verified rates (with their original reporting date) offline.
   ========================================================================== */
import { loadCachedState, saveCachedState } from './offlineDb';
import type { MandiCategory, MandiRecord } from '../utils/mandiAdvisor';

export interface MandiSource {
  name: string;
  url: string;
}

export type MandiDataStatus = 'LIVE' | 'CACHE' | 'UNAVAILABLE';

export interface MandiPricesResponse {
  ok: boolean;
  status: MandiDataStatus;
  code: string | null;
  message: string | null;
  keyConfigured: boolean;
  records: MandiRecord[];
  total: number;
  offset: number;
  limit: number;
  fetchedAt: string | null;
  source: MandiSource;
}

export interface MandiStatusResponse {
  ok: boolean;
  keyConfigured: boolean;
  lastSuccessAt: string | null;
  lastError: string | null;
  historyPoints: number;
  categories: MandiCategory[];
  source: MandiSource;
}

export interface MandiHistoryPoint {
  date: string;
  modalPrice: number;
  market: string;
}

export interface MandiHistoryResponse {
  ok: boolean;
  commodity: string;
  market: string | null;
  days: number;
  series: MandiHistoryPoint[];
  source: MandiSource;
}

export interface MarketAdvisorResponse {
  ok: boolean;
  grounded: boolean;
  code?: string;
  answer: string;
  modelUsed?: string;
  records: MandiRecord[];
  status?: MandiDataStatus;
  fetchedAt?: string | null;
  source?: MandiSource;
}

export interface MandiFilter {
  state?: string;
  district?: string;
  commodity?: string;
  market?: string;
  offset?: number;
  limit?: number;
}

const PRICES_CACHE_KEY = 'mandi-prices-v1';

function qs(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') search.set(k, String(v));
  }
  const s = search.toString();
  return s ? `?${s}` : '';
}

async function getJson<T>(url: string, timeoutMs = 20000): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`Request failed (HTTP ${response.status})`);
  return (await response.json()) as T;
}

/** Fetch mandi prices, falling back to the last cached snapshot when offline. */
export async function fetchMandiPrices(
  filter: MandiFilter = {}
): Promise<MandiPricesResponse & { fromCache: boolean; cachedAt: string | null }> {
  const params = {
    state: filter.state,
    district: filter.district,
    commodity: filter.commodity,
    market: filter.market,
    offset: filter.offset ?? 0,
    limit: filter.limit ?? 200,
  };

  try {
    const data = await getJson<MandiPricesResponse>(`/api/mandi/prices${qs(params)}`);
    if (data.records?.length) {
      await saveCachedState(PRICES_CACHE_KEY, { data, filter: params });
    }
    return { ...data, fromCache: false, cachedAt: null };
  } catch (err) {
    const cached = await loadCachedState<{ data: MandiPricesResponse; filter: Record<string, unknown> }>(
      PRICES_CACHE_KEY
    );
    if (cached?.value?.data) {
      return {
        ...cached.value.data,
        status: 'CACHE',
        fromCache: true,
        cachedAt: cached.value.data.fetchedAt ?? cached.savedAt,
      };
    }
    throw err;
  }
}

export async function fetchMandiStatus(): Promise<MandiStatusResponse> {
  return getJson<MandiStatusResponse>('/api/mandi/status', 10000);
}

export async function fetchMandiHistory(
  commodity: string,
  market?: string,
  days = 90
): Promise<MandiHistoryResponse> {
  return getJson<MandiHistoryResponse>(`/api/mandi/history${qs({ commodity, market, days })}`, 10000);
}

export async function askMarketAdvisor(
  question: string,
  language: 'en' | 'hi',
  context: MandiFilter = {}
): Promise<MarketAdvisorResponse> {
  const response = await fetch('/api/ai/market-advisor', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, language, context }),
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`Market advisor failed (HTTP ${response.status})`);
  return (await response.json()) as MarketAdvisorResponse;
}
