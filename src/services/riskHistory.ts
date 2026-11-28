/**
 * KRISHAK — Risk history persistence (Phase 15: risk_history / farm_risk_assessments)
 *
 * Stores time-stamped farm risk assessments so the UI can show a risk timeline
 * and so the monitoring job can detect escalations across runs.
 *  - Authenticated → Firestore `risk_history` (one doc per cycle).
 *  - Demo / offline → bounded local store.
 */

import { collection, doc, getDocs, limit, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { db } from './firebase';
import type { FarmRiskResult, RiskSummary } from '../utils/farmRiskEngine';
import type { ForecastHorizon, RiskSeverity, DisasterType } from '../utils/disasterIntelligence';

export interface RiskHistoryEntry {
  id: string;
  userId: string;
  /** Summary header for the cycle. */
  assessedAt: string;
  horizon: ForecastHorizon;
  dataFreshness: 'LIVE' | 'CACHED' | 'UNAVAILABLE';
  isDemo: boolean;
  summary: RiskSummary;
  /** Compact per-farm worst assessments for timeline rendering. */
  items: Array<{
    farmId: string;
    farmName: string;
    hazardType: DisasterType;
    severity: RiskSeverity;
    riskScore: number;
  }>;
}

const LOCAL_KEY = 'krishak_risk_history_v1';
const MAX_LOCAL = 40;

export function loadLocalRiskHistory(): RiskHistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as RiskHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalRiskHistory(entries: RiskHistoryEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(entries.slice(0, MAX_LOCAL)));
  } catch {
    // ignore
  }
}

export function buildHistoryEntry(params: {
  userId: string;
  assessedAt: string;
  horizon: ForecastHorizon;
  dataFreshness: 'LIVE' | 'CACHED' | 'UNAVAILABLE';
  isDemo: boolean;
  summary: RiskSummary;
  results: FarmRiskResult[];
}): RiskHistoryEntry {
  const id = `risk-${params.userId || 'demo'}-${params.assessedAt}`.replace(/[^A-Za-z0-9:_-]/g, '_');
  return {
    id,
    userId: params.userId,
    assessedAt: params.assessedAt,
    horizon: params.horizon,
    dataFreshness: params.dataFreshness,
    isDemo: params.isDemo,
    summary: params.summary,
    items: params.results.slice(0, 40).map((r) => ({
      farmId: r.farmId,
      farmName: r.farmName,
      hazardType: r.hazardType,
      severity: r.severity,
      riskScore: r.riskScore,
    })),
  };
}

/** Persists a risk-history entry. Firestore when online + signed in, else local. */
export async function persistRiskHistory(
  entry: RiskHistoryEntry,
  mode: { userId: string | null; online: boolean }
): Promise<void> {
  if (mode.userId && mode.online) {
    try {
      await setDoc(doc(db, 'risk_history', entry.id), {
        userId: entry.userId,
        assessedAt: entry.assessedAt,
        horizon: entry.horizon,
        dataFreshness: entry.dataFreshness,
        isDemo: entry.isDemo,
        summary: entry.summary,
        items: entry.items,
        createdAt: serverTimestamp(),
      });
      return;
    } catch {
      // fall through to local store
    }
  }
  const local = loadLocalRiskHistory();
  if (!local.some((e) => e.id === entry.id)) {
    saveLocalRiskHistory([entry, ...local]);
  }
}

export async function fetchRiskHistory(userId: string): Promise<RiskHistoryEntry[]> {
  if (!userId) return loadLocalRiskHistory();
  try {
    const q = query(collection(db, 'risk_history'), where('userId', '==', userId), limit(40));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId ?? ''),
          assessedAt: String(data.assessedAt ?? ''),
          horizon: (data.horizon as ForecastHorizon) ?? '24H',
          dataFreshness: (data.dataFreshness as RiskHistoryEntry['dataFreshness']) ?? 'LIVE',
          isDemo: Boolean(data.isDemo),
          summary: (data.summary as RiskSummary) ?? {
            totalFarms: 0,
            severe: 0,
            high: 0,
            moderate: 0,
            low: 0,
            unknown: 0,
            highestScore: 0,
          },
          items: Array.isArray(data.items) ? data.items : [],
        } as RiskHistoryEntry;
      })
      .sort((a, b) => b.assessedAt.localeCompare(a.assessedAt));
  } catch {
    return loadLocalRiskHistory();
  }
}
