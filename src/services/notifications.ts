/**
 * KRISHAK — Smart notification system (Phase 9 / 10 / 15 / 17)
 *
 * Persisted notifications with categories, bilingual content, read state,
 * delivery status and deduplication. Works in two modes:
 *  - Authenticated + online  → Firestore `notifications` collection.
 *  - Demo / offline           → local persisted store (localStorage).
 *
 * Notifications are ALWAYS derived from validated risk assessments
 * (`toAlertCandidate`) — nothing here invents hazard data.
 */

import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import type { AlertCandidate } from '../utils/farmRiskEngine';
import type { DisasterType, ForecastHorizon, RiskSeverity, SourceType, DataStatus } from '../utils/disasterIntelligence';

export type NotificationCategory =
  | 'FLOOD_EXPOSURE'
  | 'HEAVY_RAINFALL'
  | 'HEAT_RISK'
  | 'DROUGHT'
  | 'STRONG_WIND'
  | 'CROP_WEATHER_RISK'
  | 'RISK_ESCALATION'
  | 'RISK_REPORT_UPDATE';

export type DeliveryChannel = 'IN_APP' | 'BROWSER_PUSH';
export type DeliveryStatus = 'PENDING' | 'DELIVERED' | 'FAILED' | 'SKIPPED';

export interface KrishakNotification {
  id: string;
  userId: string;
  farmId: string;
  farmName: string;
  hazardType: DisasterType;
  category: NotificationCategory;
  severity: RiskSeverity;
  riskScore: number;
  horizon: ForecastHorizon;
  sourceType: SourceType;
  dataStatus: DataStatus;
  titleEn: string;
  titleHi: string;
  messageEn: string;
  messageHi: string;
  reasonEn: string;
  reasonHi: string;
  /** Preferred language the alert was rendered in. */
  language: 'en' | 'hi';
  source: string;
  dedupKey: string;
  isRead: boolean;
  deliveryStatus: DeliveryStatus;
  deliveryChannels: DeliveryChannel[];
  /** True when this came from a labelled demo/simulated layer. */
  isDemo: boolean;
  createdAt: string;
  readAt?: string | null;
}

export interface NotificationPreferences {
  userId: string;
  /** Hazards the farmer wants to be alerted about. */
  enabledHazards: DisasterType[];
  /** Minimum severity that may produce a notification. */
  minSeverity: 'MODERATE' | 'HIGH' | 'SEVERE';
  inAppEnabled: boolean;
  browserPushEnabled: boolean;
  quietHoursEnabled: boolean;
  /** "HH:MM" 24h local time. */
  quietHoursStart: string;
  quietHoursEnd: string;
  updatedAt?: string;
}

export const ALL_HAZARDS: DisasterType[] = [
  'FLOOD',
  'HEAVY_RAINFALL',
  'DROUGHT',
  'HEATWAVE',
  'STRONG_WIND',
];

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  userId: '',
  enabledHazards: [...ALL_HAZARDS],
  minSeverity: 'MODERATE',
  inAppEnabled: true,
  browserPushEnabled: false,
  quietHoursEnabled: true,
  quietHoursStart: '22:00',
  quietHoursEnd: '06:00',
  updatedAt: undefined,
};

export const CATEGORY_LABEL: Record<NotificationCategory, { en: string; hi: string }> = {
  FLOOD_EXPOSURE: { en: 'Flood exposure', hi: 'बाढ़ जोखिम' },
  HEAVY_RAINFALL: { en: 'Heavy rainfall', hi: 'भारी वर्षा' },
  HEAT_RISK: { en: 'Heat risk', hi: 'ताप जोखिम' },
  DROUGHT: { en: 'Drought conditions', hi: 'सूखा स्थिति' },
  STRONG_WIND: { en: 'Strong wind', hi: 'तेज़ हवा' },
  CROP_WEATHER_RISK: { en: 'Crop weather risk', hi: 'फसल मौसम जोखिम' },
  RISK_ESCALATION: { en: 'Risk escalation', hi: 'जोखिम वृद्धि' },
  RISK_REPORT_UPDATE: { en: 'Updated risk report', hi: 'अद्यतन जोखिम रिपोर्ट' },
};

const HAZARD_TO_CATEGORY: Record<DisasterType, NotificationCategory> = {
  FLOOD: 'FLOOD_EXPOSURE',
  HEAVY_RAINFALL: 'HEAVY_RAINFALL',
  HEATWAVE: 'HEAT_RISK',
  DROUGHT: 'DROUGHT',
  STRONG_WIND: 'STRONG_WIND',
};

const SEVERITY_WEIGHT: Record<RiskSeverity, number> = {
  UNKNOWN: 0,
  LOW: 1,
  MODERATE: 2,
  HIGH: 3,
  SEVERE: 4,
};

const MIN_SEVERITY_WEIGHT: Record<NotificationPreferences['minSeverity'], number> = {
  MODERATE: 2,
  HIGH: 3,
  SEVERE: 4,
};

export function severityWeight(severity: RiskSeverity): number {
  return SEVERITY_WEIGHT[severity] ?? 0;
}

/** Quiet hours only silence non-critical (below SEVERE) messages. */
export function isQuietHours(prefs: NotificationPreferences, now: Date = new Date()): boolean {
  if (!prefs.quietHoursEnabled) return false;
  const toMinutes = (value: string): number => {
    const [h, m] = value.split(':').map((n) => Number.parseInt(n, 10));
    if (!Number.isFinite(h)) return 0;
    return (h % 24) * 60 + (Number.isFinite(m) ? m % 60 : 0);
  };
  const start = toMinutes(prefs.quietHoursStart);
  const end = toMinutes(prefs.quietHoursEnd);
  const cur = now.getHours() * 60 + now.getMinutes();
  if (start === end) return false;
  if (start < end) return cur >= start && cur < end;
  // wraps midnight (e.g. 22:00 → 06:00)
  return cur >= start || cur < end;
}

export interface BuildNotificationsInput {
  userId: string;
  candidates: AlertCandidate[];
  /** dedupKeys already stored (avoids duplicates). */
  existingDedupKeys: Set<string>;
  prefs: NotificationPreferences;
  language: 'en' | 'hi';
  isDemo: boolean;
  now?: Date;
}

/**
 * Converts validated alert candidates into notifications, applying hazard
 * preferences, minimum severity and quiet hours, and deduplicating against
 * everything already stored.
 */
export function buildNotifications(input: BuildNotificationsInput): KrishakNotification[] {
  const now = input.now ?? new Date();
  const quiet = isQuietHours(input.prefs, now);
  const out: KrishakNotification[] = [];
  const seen = new Set(input.existingDedupKeys);

  input.candidates.forEach((c) => {
    if (!input.prefs.enabledHazards.includes(c.disasterType)) return;
    if (SEVERITY_WEIGHT[c.severity] < MIN_SEVERITY_WEIGHT[input.prefs.minSeverity]) return;
    if (seen.has(c.dedupKey)) return;
    seen.add(c.dedupKey);

    // Quiet hours silence non-critical in-app noise but never drop it entirely;
    // it is stored as SKIPPED so history keeps the record (Phase 9).
    const suppressed = quiet && c.severity !== 'SEVERE';

    const channels: DeliveryChannel[] = [];
    if (input.prefs.inAppEnabled) channels.push('IN_APP');
    if (input.prefs.browserPushEnabled && c.severity !== 'LOW') channels.push('BROWSER_PUSH');

    out.push({
      id: `ntf-${c.dedupKey}`.replace(/[^A-Za-z0-9:_-]/g, '_').slice(0, 220),
      userId: input.userId,
      farmId: c.farmId,
      farmName: c.farmName,
      hazardType: c.disasterType,
      category: HAZARD_TO_CATEGORY[c.disasterType],
      severity: c.severity,
      riskScore: c.riskScore,
      horizon: c.horizon,
      sourceType: c.sourceType,
      dataStatus: c.dataStatus,
      titleEn: c.content.titleEn,
      titleHi: c.content.titleHi,
      messageEn: c.content.messageEn,
      messageHi: c.content.messageHi,
      reasonEn: c.content.reasonEn,
      reasonHi: c.content.reasonHi,
      language: input.language,
      source: c.sourceType === 'SIMULATION' ? 'KRISHAK simulated flood scenario' : 'Open-Meteo forecast',
      dedupKey: c.dedupKey,
      isRead: false,
      deliveryStatus: suppressed ? 'SKIPPED' : 'DELIVERED',
      deliveryChannels: channels,
      isDemo: input.isDemo || c.sourceType === 'SIMULATION',
      createdAt: now.toISOString(),
      readAt: null,
    });
  });

  return out;
}

/** Escalation notification content builder (Phase 8 severity escalation). */
export function buildEscalationNotification(params: {
  userId: string;
  farmId: string;
  farmName: string;
  hazardType: DisasterType;
  from: RiskSeverity;
  to: RiskSeverity;
  riskScore: number;
  horizon: ForecastHorizon;
  sourceLabel: string;
  isDemo: boolean;
  language: 'en' | 'hi';
}): KrishakNotification {
  const dedupKey = `${params.farmId}::ESCALATION::${params.hazardType}::${params.to}::${new Date()
    .toISOString()
    .slice(0, 13)}`;
  return {
    id: `ntf-esc-${dedupKey}`.replace(/[^A-Za-z0-9:_-]/g, '_').slice(0, 220),
    userId: params.userId,
    farmId: params.farmId,
    farmName: params.farmName,
    hazardType: params.hazardType,
    category: 'RISK_ESCALATION',
    severity: params.to,
    riskScore: params.riskScore,
    horizon: params.horizon,
    sourceType: params.isDemo ? 'SIMULATION' : 'FORECAST',
    dataStatus: params.isDemo ? 'SIMULATED' : 'LIVE',
    titleEn: `KRISHAK Alert — risk increased at ${params.farmName}`,
    titleHi: `कृषक चेतावनी — ${params.farmName} पर जोखिम बढ़ा`,
    messageEn: `Risk level for ${params.hazardType} changed from ${params.from} to ${params.to} over the next ${params.horizon}. Review the disaster map and official warnings.`,
    messageHi: `${params.hazardType} जोखिम ${params.from} से ${params.to} हो गया (${params.horizon})। आपदा नक्शा और आधिकारिक चेतावनी देखें।`,
    reasonEn: `Escalated from ${params.from} to ${params.to}.`,
    reasonHi: `${params.from} से ${params.to} तक बढ़ा।`,
    language: params.language,
    source: params.sourceLabel,
    dedupKey,
    isRead: false,
    deliveryStatus: 'DELIVERED',
    deliveryChannels: ['IN_APP'],
    isDemo: params.isDemo,
    createdAt: new Date().toISOString(),
    readAt: null,
  };
}

/* ------------------------------------------------------------------ */
/* Local persistence (demo / offline)                                  */
/* ------------------------------------------------------------------ */

const LOCAL_NOTIFICATIONS_KEY = 'krishak_notifications_v1';
const LOCAL_PREFS_KEY = 'krishak_notification_prefs_v1';

export function loadLocalNotifications(): KrishakNotification[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_NOTIFICATIONS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as KrishakNotification[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalNotifications(items: KrishakNotification[]): void {
  if (typeof window === 'undefined') return;
  try {
    // Keep the newest 200 to bound storage.
    window.localStorage.setItem(LOCAL_NOTIFICATIONS_KEY, JSON.stringify(items.slice(0, 200)));
  } catch {
    // storage full / unavailable — non-fatal
  }
}

export function loadLocalPrefs(userId: string): NotificationPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_NOTIFICATION_PREFS, userId };
  try {
    const raw = window.localStorage.getItem(LOCAL_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<NotificationPreferences>;
      return { ...DEFAULT_NOTIFICATION_PREFS, ...parsed, userId };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_NOTIFICATION_PREFS, userId };
}

export function saveLocalPrefs(prefs: NotificationPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

/* ------------------------------------------------------------------ */
/* Firestore persistence (authenticated)                               */
/* ------------------------------------------------------------------ */

interface FirestoreTsLike {
  toDate?: () => Date;
}

function toIso(value: unknown): string {
  const candidate = value as FirestoreTsLike | string | undefined;
  if (candidate && typeof candidate === 'object' && typeof candidate.toDate === 'function') {
    return candidate.toDate().toISOString();
  }
  if (typeof candidate === 'string') return candidate;
  return new Date().toISOString();
}

function mapDoc(id: string, data: Record<string, unknown>): KrishakNotification {
  return {
    id,
    userId: String(data.userId ?? ''),
    farmId: String(data.farmId ?? ''),
    farmName: String(data.farmName ?? ''),
    hazardType: data.hazardType as DisasterType,
    category: (data.category as NotificationCategory) ?? 'CROP_WEATHER_RISK',
    severity: (data.severity as RiskSeverity) ?? 'UNKNOWN',
    riskScore: Number(data.riskScore ?? 0),
    horizon: (data.horizon as ForecastHorizon) ?? 'NOW',
    sourceType: (data.sourceType as SourceType) ?? 'FORECAST',
    dataStatus: (data.dataStatus as DataStatus) ?? 'LIVE',
    titleEn: String(data.titleEn ?? ''),
    titleHi: String(data.titleHi ?? ''),
    messageEn: String(data.messageEn ?? ''),
    messageHi: String(data.messageHi ?? ''),
    reasonEn: String(data.reasonEn ?? ''),
    reasonHi: String(data.reasonHi ?? ''),
    language: (data.language as 'en' | 'hi') ?? 'en',
    source: String(data.source ?? ''),
    dedupKey: String(data.dedupKey ?? id),
    isRead: Boolean(data.isRead),
    deliveryStatus: (data.deliveryStatus as DeliveryStatus) ?? 'DELIVERED',
    deliveryChannels: Array.isArray(data.deliveryChannels)
      ? (data.deliveryChannels as DeliveryChannel[])
      : ['IN_APP'],
    isDemo: Boolean(data.isDemo),
    createdAt: toIso(data.createdAt),
    readAt: data.readAt ? toIso(data.readAt) : null,
  };
}

/** Live subscription to the signed-in user's notifications (newest first). */
export function subscribeNotifications(
  userId: string,
  onChange: (items: KrishakNotification[]) => void
): () => void {
  if (!userId) return () => {};
  const q = query(collection(db, 'notifications'), where('userId', '==', userId), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapDoc(d.id, d.data()))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onChange(items);
    },
    () => {
      // Permission/offline errors are non-fatal; caller keeps local cache.
    }
  );
}

export async function fetchNotificationsOnce(userId: string): Promise<KrishakNotification[]> {
  if (!userId) return [];
  const q = query(collection(db, 'notifications'), where('userId', '==', userId), limit(200));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => mapDoc(d.id, d.data()))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function persistNotifications(items: KrishakNotification[]): Promise<void> {
  if (items.length === 0) return;
  const batch = writeBatch(db);
  items.forEach((n) => {
    const ref = doc(db, 'notifications', n.id);
    const { readAt: _readAt, ...rest } = n;
    void _readAt;
    void rest;
    batch.set(ref, {
      userId: n.userId,
      farmId: n.farmId,
      farmName: n.farmName,
      hazardType: n.hazardType,
      category: n.category,
      severity: n.severity,
      riskScore: n.riskScore,
      horizon: n.horizon,
      sourceType: n.sourceType,
      dataStatus: n.dataStatus,
      titleEn: n.titleEn,
      titleHi: n.titleHi,
      messageEn: n.messageEn,
      messageHi: n.messageHi,
      reasonEn: n.reasonEn,
      reasonHi: n.reasonHi,
      language: n.language,
      source: n.source,
      dedupKey: n.dedupKey,
      isRead: n.isRead,
      deliveryStatus: n.deliveryStatus,
      deliveryChannels: n.deliveryChannels,
      isDemo: n.isDemo,
      createdAt: n.createdAt,
      updatedAt: serverTimestamp(),
    });
  });
  await batch.commit();
}

export async function markNotificationRead(userId: string, id: string, isRead: boolean): Promise<void> {
  await updateDoc(doc(db, 'notifications', id), {
    userId,
    isRead,
    readAt: isRead ? new Date().toISOString() : null,
    updatedAt: serverTimestamp(),
  });
}

export async function markAllNotificationsRead(userId: string, items: KrishakNotification[]): Promise<void> {
  if (!userId) return;
  const unread = items.filter((n) => !n.isRead && n.userId === userId);
  if (unread.length === 0) return;
  const batch = writeBatch(db);
  unread.forEach((n) => {
    batch.update(doc(db, 'notifications', n.id), {
      isRead: true,
      readAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
  });
  await batch.commit();
}

export async function persistPreferences(prefs: NotificationPreferences): Promise<void> {
  await setDoc(doc(db, 'notification_preferences', prefs.userId), {
    ...prefs,
    updatedAt: serverTimestamp(),
  });
}

/** Records a delivery attempt for audit (Phase 9 / 15). */
export async function recordDelivery(
  notificationId: string,
  userId: string,
  channel: DeliveryChannel,
  status: DeliveryStatus
): Promise<void> {
  try {
    await setDoc(doc(db, 'notification_deliveries', `${notificationId}__${channel}`), {
      notificationId,
      userId,
      channel,
      status,
      attemptedAt: serverTimestamp(),
    });
  } catch {
    // delivery audit is best-effort
  }
}
