/**
 * KRISHAK — Server-side Supabase (Postgres) data layer.
 *
 * The Supabase secret (service-role) key NEVER reaches the browser. This module
 * is imported only by `server.ts`; every function runs with full database access
 * and is therefore only ever called after an Express route has resolved the
 * caller's owner / user id. See `supabase/schema.sql` for the security model.
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { FarmRecord } from './demoData.ts';
import type { RiskHistoryEntry } from './riskHistory.ts';
import type { KrishakNotification } from './notifications.ts';
import type { LatLngPoint } from '../utils/geo.ts';

let cachedClient: SupabaseClient | null = null;

/** True when both the Supabase URL and the server-side secret key are present. */
export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY);
}

/** Lazy singleton Supabase client. Returns null when not configured. */
export function getSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!cachedClient) {
    cachedClient = createClient(
      process.env.SUPABASE_URL as string,
      process.env.SUPABASE_SECRET_KEY as string,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );
  }
  return cachedClient;
}

function requireClient(): SupabaseClient {
  const sb = getSupabase();
  if (!sb) {
    throw new Error('Supabase is not configured (SUPABASE_URL / SUPABASE_SECRET_KEY missing).');
  }
  return sb;
}

function asNumber(value: unknown): number | undefined {
  if (value === null || value === undefined) return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function asString(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  const s = String(value);
  return s.length ? s : undefined;
}

/** Lightweight connectivity probe used by the status endpoint. */
export async function checkSupabaseHealth(): Promise<{ ok: boolean; error?: string }> {
  try {
    const sb = requireClient();
    const { error } = await sb.from('farms').select('id', { count: 'exact', head: true });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unknown Supabase error.' };
  }
}

/* ==========================================================================
   Farms (+ boundaries)
   ========================================================================== */

interface FarmMetadata {
  boundarySource?: string;
  verificationStatus?: string;
  gpsAccuracyM?: number;
  perimeterM?: number;
  landNotes?: string;
  monitoringEnabled?: boolean;
}

function farmToRow(farm: FarmRecord): Record<string, unknown> {
  const metadata: FarmMetadata = {
    boundarySource: farm.boundarySource,
    verificationStatus: farm.verificationStatus,
    gpsAccuracyM: farm.gpsAccuracyM,
    perimeterM: farm.perimeterM,
    landNotes: farm.landNotes,
    monitoringEnabled: farm.monitoringEnabled,
  };
  return {
    id: farm.id,
    owner_id: farm.ownerId,
    farmer_name: farm.farmerName,
    state: farm.state,
    district: farm.district,
    village: farm.village,
    tehsil: farm.tehsil ?? null,
    khata_number: farm.khataNumber ?? null,
    khesra_number: farm.khesraNumber ?? null,
    soil_type: farm.soilType ?? null,
    farm_name: farm.farmName,
    crop_type: farm.cropType,
    planting_date: farm.plantingDate ?? null,
    crop_stage: farm.cropStage,
    area_hectares: farm.areaHectares ?? null,
    irrigation_method: farm.irrigationMethod,
    drainage_condition: farm.drainageCondition,
    expected_yield_quintals_per_ha: farm.expectedYieldQuintalsPerHa ?? null,
    expected_price_per_quintal: farm.expectedPricePerQuintal ?? null,
    center_lat: farm.centerLat ?? null,
    center_lng: farm.centerLng ?? null,
    alert_preferences: farm.alertPreferences ?? null,
    is_demo: Boolean(farm.isDemo),
    metadata,
    created_at: farm.createdAt ?? new Date().toISOString(),
    updated_at: farm.updatedAt ?? new Date().toISOString(),
  };
}

function rowToFarm(row: Record<string, unknown>, boundaryPoints: LatLngPoint[]): FarmRecord {
  const meta = (row.metadata ?? {}) as FarmMetadata;
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    farmerName: String(row.farmer_name ?? ''),
    state: String(row.state ?? ''),
    district: String(row.district ?? ''),
    village: String(row.village ?? ''),
    tehsil: asString(row.tehsil),
    khataNumber: asString(row.khata_number),
    khesraNumber: asString(row.khesra_number),
    soilType: asString(row.soil_type),
    farmName: String(row.farm_name ?? ''),
    cropType: String(row.crop_type ?? ''),
    plantingDate: String(row.planting_date ?? ''),
    cropStage: String(row.crop_stage ?? ''),
    areaHectares: asNumber(row.area_hectares) ?? 0,
    irrigationMethod: String(row.irrigation_method ?? ''),
    drainageCondition: (row.drainage_condition as FarmRecord['drainageCondition']) ?? 'MODERATE',
    expectedYieldQuintalsPerHa: asNumber(row.expected_yield_quintals_per_ha) ?? 0,
    expectedPricePerQuintal: asNumber(row.expected_price_per_quintal) ?? 0,
    centerLat: asNumber(row.center_lat) ?? 0,
    centerLng: asNumber(row.center_lng) ?? 0,
    boundaryPoints,
    alertPreferences: (row.alert_preferences as FarmRecord['alertPreferences']) ?? undefined,
    boundarySource: meta.boundarySource as FarmRecord['boundarySource'],
    verificationStatus: meta.verificationStatus as FarmRecord['verificationStatus'],
    gpsAccuracyM: meta.gpsAccuracyM,
    perimeterM: meta.perimeterM,
    landNotes: meta.landNotes,
    monitoringEnabled: meta.monitoringEnabled,
    isDemo: Boolean(row.is_demo),
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

export async function listFarms(ownerId: string): Promise<FarmRecord[]> {
  const sb = requireClient();
  const { data, error } = await sb
    .from('farms')
    .select('*')
    .eq('owner_id', ownerId)
    .order('updated_at', { ascending: false });
  if (error) throw new Error(error.message);

  const farms = data ?? [];
  const ids = farms.map((f) => String(f.id));
  const pointsByFarm = new Map<string, LatLngPoint[]>();
  if (ids.length) {
    const { data: bounds, error: bError } = await sb
      .from('farm_boundaries')
      .select('farm_id, points')
      .in('farm_id', ids);
    if (bError) throw new Error(bError.message);
    for (const b of bounds ?? []) {
      pointsByFarm.set(String(b.farm_id), (b.points ?? []) as LatLngPoint[]);
    }
  }
  return farms.map((f) => rowToFarm(f as Record<string, unknown>, pointsByFarm.get(String(f.id)) ?? []));
}

/** Upserts a farm and its boundary in one logical operation. */
export async function upsertFarm(farm: FarmRecord): Promise<void> {
  const sb = requireClient();
  const { error } = await sb.from('farms').upsert(farmToRow(farm), { onConflict: 'id' });
  if (error) throw new Error(error.message);

  const boundaryRow = {
    id: `bnd-${farm.id}`,
    farm_id: farm.id,
    owner_id: farm.ownerId,
    points: farm.boundaryPoints ?? [],
    calculated_area_hectares: farm.areaHectares ?? null,
    updated_at: new Date().toISOString(),
  };
  const { error: bError } = await sb.from('farm_boundaries').upsert(boundaryRow, { onConflict: 'id' });
  if (bError) throw new Error(bError.message);
}

/** Deletes a farm and its boundary, scoped to the owning user. */
export async function deleteFarm(id: string, ownerId: string): Promise<void> {
  const sb = requireClient();
  const { error: bError } = await sb
    .from('farm_boundaries')
    .delete()
    .eq('farm_id', id)
    .eq('owner_id', ownerId);
  if (bError) throw new Error(bError.message);
  const { error } = await sb.from('farms').delete().eq('id', id).eq('owner_id', ownerId);
  if (error) throw new Error(error.message);
}

/* ==========================================================================
   Risk history
   ========================================================================== */

function riskEntryToRow(entry: RiskHistoryEntry): Record<string, unknown> {
  return {
    id: entry.id,
    user_id: entry.userId,
    assessed_at: entry.assessedAt,
    horizon: entry.horizon,
    data_freshness: entry.dataFreshness,
    is_demo: entry.isDemo,
    summary: entry.summary,
    items: entry.items,
  };
}

function rowToRiskEntry(row: Record<string, unknown>): RiskHistoryEntry {
  return {
    id: String(row.id),
    userId: String(row.user_id ?? ''),
    assessedAt: String(row.assessed_at ?? ''),
    horizon: (row.horizon as RiskHistoryEntry['horizon']) ?? '24H',
    dataFreshness: (row.data_freshness as RiskHistoryEntry['dataFreshness']) ?? 'LIVE',
    isDemo: Boolean(row.is_demo),
    summary: row.summary as RiskHistoryEntry['summary'],
    items: Array.isArray(row.items) ? (row.items as RiskHistoryEntry['items']) : [],
  };
}

export async function listRiskHistory(userId: string, max = 40): Promise<RiskHistoryEntry[]> {
  const sb = requireClient();
  const { data, error } = await sb
    .from('risk_history')
    .select('*')
    .eq('user_id', userId)
    .order('assessed_at', { ascending: false })
    .limit(max);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => rowToRiskEntry(row as Record<string, unknown>));
}

export async function appendRiskHistory(entry: RiskHistoryEntry): Promise<void> {
  const sb = requireClient();
  const { error } = await sb.from('risk_history').upsert(riskEntryToRow(entry), { onConflict: 'id' });
  if (error) throw new Error(error.message);
}

/* ==========================================================================
   Notifications
   ========================================================================== */

function notificationToRow(item: KrishakNotification): Record<string, unknown> {
  return {
    id: item.id,
    user_id: item.userId,
    farm_id: item.farmId ?? null,
    farm_name: item.farmName ?? null,
    hazard_type: item.hazardType ?? null,
    category: item.category ?? null,
    severity: item.severity ?? null,
    risk_score: item.riskScore ?? null,
    horizon: item.horizon ?? null,
    source_type: item.sourceType ?? null,
    data_status: item.dataStatus ?? null,
    title_en: item.titleEn,
    title_hi: item.titleHi,
    message_en: item.messageEn,
    message_hi: item.messageHi,
    reason_en: item.reasonEn ?? null,
    reason_hi: item.reasonHi ?? null,
    language: item.language ?? 'en',
    source: item.source ?? null,
    dedup_key: item.dedupKey ?? null,
    is_read: Boolean(item.isRead),
    read_at: item.readAt ?? null,
    delivery_status: item.deliveryStatus ?? 'PENDING',
    delivery_channels: item.deliveryChannels ?? [],
    is_demo: Boolean(item.isDemo),
    created_at: item.createdAt ?? new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

function rowToNotification(row: Record<string, unknown>): KrishakNotification {
  return {
    id: String(row.id),
    userId: String(row.user_id ?? ''),
    farmId: String(row.farm_id ?? ''),
    farmName: String(row.farm_name ?? ''),
    hazardType: row.hazard_type as KrishakNotification['hazardType'],
    category: row.category as KrishakNotification['category'],
    severity: (row.severity as KrishakNotification['severity']) ?? 'UNKNOWN',
    riskScore: asNumber(row.risk_score) ?? 0,
    horizon: (row.horizon as KrishakNotification['horizon']) ?? '24H',
    sourceType: (row.source_type as KrishakNotification['sourceType']) ?? 'NONE',
    dataStatus: (row.data_status as KrishakNotification['dataStatus']) ?? 'UNAVAILABLE',
    titleEn: String(row.title_en ?? ''),
    titleHi: String(row.title_hi ?? ''),
    messageEn: String(row.message_en ?? ''),
    messageHi: String(row.message_hi ?? ''),
    reasonEn: String(row.reason_en ?? ''),
    reasonHi: String(row.reason_hi ?? ''),
    language: (row.language as KrishakNotification['language']) ?? 'en',
    source: String(row.source ?? ''),
    dedupKey: String(row.dedup_key ?? ''),
    isRead: Boolean(row.is_read),
    deliveryStatus: (row.delivery_status as KrishakNotification['deliveryStatus']) ?? 'PENDING',
    deliveryChannels: Array.isArray(row.delivery_channels)
      ? (row.delivery_channels as KrishakNotification['deliveryChannels'])
      : [],
    isDemo: Boolean(row.is_demo),
    createdAt: String(row.created_at ?? ''),
    readAt: (row.read_at as string | null) ?? null,
  };
}

export async function listNotifications(userId: string, max = 100): Promise<KrishakNotification[]> {
  const sb = requireClient();
  const { data, error } = await sb
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(max);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => rowToNotification(row as Record<string, unknown>));
}

export async function upsertNotifications(items: KrishakNotification[]): Promise<void> {
  if (!items.length) return;
  const sb = requireClient();
  const { error } = await sb.from('notifications').upsert(items.map(notificationToRow), { onConflict: 'id' });
  if (error) throw new Error(error.message);
}

export async function markNotificationRead(userId: string, id: string, isRead: boolean): Promise<void> {
  const sb = requireClient();
  const { error } = await sb
    .from('notifications')
    .update({ is_read: isRead, read_at: isRead ? new Date().toISOString() : null, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', userId);
  if (error) throw new Error(error.message);
}

/* ==========================================================================
   Mandi price alerts
   ========================================================================== */

export interface MandiAlertRecord {
  id: string;
  userId: string;
  commodity: string;
  market?: string;
  alertType: 'ABOVE' | 'BELOW';
  threshold: number;
  active: boolean;
  createdAt?: string;
}

function mandiAlertToRow(alert: MandiAlertRecord): Record<string, unknown> {
  return {
    id: alert.id,
    user_id: alert.userId,
    commodity: alert.commodity,
    market: alert.market ?? null,
    alert_type: alert.alertType,
    threshold: alert.threshold,
    active: alert.active,
    created_at: alert.createdAt ?? new Date().toISOString(),
  };
}

function rowToMandiAlert(row: Record<string, unknown>): MandiAlertRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id ?? ''),
    commodity: String(row.commodity ?? ''),
    market: asString(row.market),
    alertType: (row.alert_type as MandiAlertRecord['alertType']) ?? 'ABOVE',
    threshold: asNumber(row.threshold) ?? 0,
    active: Boolean(row.active),
    createdAt: String(row.created_at ?? ''),
  };
}

export async function listMandiAlerts(userId: string): Promise<MandiAlertRecord[]> {
  const sb = requireClient();
  const { data, error } = await sb
    .from('mandi_alerts')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => rowToMandiAlert(row as Record<string, unknown>));
}

export async function upsertMandiAlert(alert: MandiAlertRecord): Promise<void> {
  const sb = requireClient();
  const { error } = await sb.from('mandi_alerts').upsert(mandiAlertToRow(alert), { onConflict: 'id' });
  if (error) throw new Error(error.message);
}

export async function deleteMandiAlert(id: string, userId: string): Promise<void> {
  const sb = requireClient();
  const { error } = await sb.from('mandi_alerts').delete().eq('id', id).eq('user_id', userId);
  if (error) throw new Error(error.message);
}
