/**
 * KRISHAK — Backend farm monitoring job (Phase 8)
 *
 * A REAL scheduled job that runs inside the KRISHAK server process, completely
 * independent of any open browser tab. It evaluates every registered farm's
 * geometry against live hazard layers on a fixed interval, records the run
 * status / freshness / errors / next-evaluation time, detects severity
 * escalations across runs and produces deduplicated alert candidates.
 *
 * Design notes (honesty contract):
 *  - It uses the exact same calculation functions as the frontend
 *    (`runMonitoringCycle`) so numbers can never diverge.
 *  - It never invents hazard data: when the weather provider fails it records
 *    an explicit error and reports `UNAVAILABLE` freshness instead of guessing.
 *  - Job state is persisted to a JSON file so last-evaluation metadata survives
 *    a server restart. This is server-side persistence, NOT React state and NOT
 *    a frontend `setInterval`.
 *
 * The job deliberately does NOT write to per-user Firestore documents — the
 * server has no Firebase Admin credentials in this deployment. Instead it
 * exposes validated `AlertCandidate[]` over HTTP and the authenticated client
 * persists them to Firestore under its own security rules. This separation is
 * documented in the data-provenance panel of the disaster page.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  runMonitoringCycle,
  type MonitoringCycleResult,
  type RiskEscalation,
} from '../utils/monitoringEngine';
import type { FarmRecord } from './demoData';
import type { LiveWeatherData } from './weatherService';
import type { ForecastHorizon, RiskSeverity } from '../utils/disasterIntelligence';
import type { AlertCandidate, RiskSummary } from '../utils/farmRiskEngine';
import type { HazardZone } from '../utils/hazardEngine';

export const DEFAULT_MONITORING_INTERVAL_MINUTES = 30;

export interface MonitoringTarget {
  userId: string;
  language: 'en' | 'hi';
  farms: FarmRecord[];
  activeFarmId?: string;
  /** Demo mode opts into the labelled simulated flood scenario. */
  includeSimulatedFlood?: boolean;
}

export interface MonitoringRunSummary {
  userId: string;
  status: MonitoringCycleResult['status'];
  dataFreshness: MonitoringCycleResult['dataFreshness'];
  horizon: ForecastHorizon;
  errors: string[];
  summary: RiskSummary;
  escalations: RiskEscalation[];
  candidates: AlertCandidate[];
  zones: HazardZone[];
  assessmentCount: number;
  cycles: number;
  lastEvalAt: string | null;
  nextEvalAt: string | null;
  isDemo: boolean;
}

interface PersistedState {
  targets: Array<Omit<MonitoringTarget, 'farms'> & { farms: FarmRecord[] }>;
  runs: Array<{
    userId: string;
    status: MonitoringRunSummary['status'];
    dataFreshness: MonitoringRunSummary['dataFreshness'];
    horizon: ForecastHorizon;
    errors: string[];
    cycles: number;
    lastEvalAt: string | null;
    nextEvalAt: string | null;
    previous: Record<string, RiskSeverity>;
  }>;
  savedAt: string;
}

export interface MonitoringServiceOptions {
  fetchWeather: (lat: number, lng: number) => Promise<LiveWeatherData | null>;
  stateFile?: string;
  intervalMinutes?: number;
  /** Injected labelled simulated-flood dataset (Phase 18). */
  simulatedFloodVillages?: Array<{
    id: string;
    state: string;
    district: string;
    villageName: string;
    lat: number;
    lng: number;
    cropAreaHa: number;
    riskScore: number;
    primaryHazard: string;
    floodDepthLabel: string;
  }>;
  logger?: (message: string) => void;
}

export interface MonitoringService {
  registerTarget: (target: MonitoringTarget) => MonitoringRunSummary;
  unregisterTarget: (userId: string) => void;
  runNow: (userId: string) => Promise<MonitoringRunSummary | null>;
  getStatus: (userId: string) => MonitoringRunSummary;
  listTargets: () => Array<{ userId: string; farmCount: number; language: 'en' | 'hi' }>;
  start: () => void;
  stop: () => void;
  runAll: () => Promise<void>;
  intervalMinutes: number;
}

function emptySummary(userId: string): MonitoringRunSummary {
  return {
    userId,
    status: 'IDLE',
    dataFreshness: 'UNAVAILABLE',
    horizon: '24H',
    errors: [],
    summary: {
      totalFarms: 0,
      severe: 0,
      high: 0,
      moderate: 0,
      low: 0,
      unknown: 0,
      highestScore: 0,
    },
    escalations: [],
    candidates: [],
    zones: [],
    assessmentCount: 0,
    cycles: 0,
    lastEvalAt: null,
    nextEvalAt: null,
    isDemo: false,
  };
}

export function createMonitoringService(options: MonitoringServiceOptions): MonitoringService {
  const intervalMinutes = options.intervalMinutes ?? DEFAULT_MONITORING_INTERVAL_MINUTES;
  // Vercel's serverless filesystem is read-only except `/tmp`.
  const writableDir = process.env.VERCEL ? '/tmp' : process.cwd();
  const stateFile = options.stateFile ?? path.resolve(writableDir, '.krishak-monitoring-state.json');
  const log = options.logger ?? ((m: string) => console.log(m));

  const targets = new Map<string, MonitoringTarget>();
  const summaries = new Map<string, MonitoringRunSummary>();
  const previousByUser = new Map<string, Record<string, RiskSeverity>>();
  const cyclesByUser = new Map<string, number>();
  const weatherCache = new Map<string, LiveWeatherData | null>();

  let timer: NodeJS.Timeout | null = null;
  let running = false;

  /* --------------------------- persistence --------------------------- */

  function persist(): void {
    try {
      const payload: PersistedState = {
        targets: [...targets.values()],
        runs: [...summaries.entries()].map(([userId, s]) => ({
          userId,
          status: s.status,
          dataFreshness: s.dataFreshness,
          horizon: s.horizon,
          errors: s.errors,
          cycles: s.cycles,
          lastEvalAt: s.lastEvalAt,
          nextEvalAt: s.nextEvalAt,
          previous: previousByUser.get(userId) ?? {},
        })),
        savedAt: new Date().toISOString(),
      };
      fs.writeFileSync(stateFile, JSON.stringify(payload, null, 2), 'utf8');
    } catch (err) {
      log(`[monitoring] state persist failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  function hydrate(): void {
    try {
      if (!fs.existsSync(stateFile)) return;
      const raw = fs.readFileSync(stateFile, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      (parsed.targets ?? []).forEach((t) => {
        if (t?.userId && Array.isArray(t.farms)) targets.set(t.userId, t as MonitoringTarget);
      });
      (parsed.runs ?? []).forEach((r) => {
        const base = emptySummary(r.userId);
        summaries.set(r.userId, {
          ...base,
          status: r.status ?? 'IDLE',
          dataFreshness: r.dataFreshness ?? 'UNAVAILABLE',
          horizon: r.horizon ?? '24H',
          errors: Array.isArray(r.errors) ? r.errors : [],
          cycles: Number(r.cycles) || 0,
          lastEvalAt: r.lastEvalAt ?? null,
          nextEvalAt: r.nextEvalAt ?? null,
        });
        previousByUser.set(r.userId, r.previous ?? {});
        cyclesByUser.set(r.userId, Number(r.cycles) || 0);
      });
      if (targets.size > 0) {
        log(`[monitoring] hydrated ${targets.size} persisted monitoring target(s) from ${stateFile}`);
      }
    } catch (err) {
      log(`[monitoring] state hydrate skipped: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /* ----------------------------- weather ----------------------------- */

  async function weatherForTarget(target: MonitoringTarget): Promise<LiveWeatherData | null> {
    const anchor = target.farms.find((f) => f.id === target.activeFarmId) ?? target.farms[0];
    if (!anchor) return null;
    const key = `${anchor.centerLat.toFixed(3)},${anchor.centerLng.toFixed(3)}`;
    if (weatherCache.has(key)) return weatherCache.get(key) ?? null;
    try {
      const data = await options.fetchWeather(anchor.centerLat, anchor.centerLng);
      weatherCache.set(key, data);
      return data;
    } catch (err) {
      log(`[monitoring] weather fetch failed for ${key}: ${err instanceof Error ? err.message : String(err)}`);
      weatherCache.set(key, null);
      return null;
    }
  }

  /* ------------------------------ cycle ------------------------------ */

  async function evaluateTarget(target: MonitoringTarget): Promise<MonitoringRunSummary> {
    const weather = await weatherForTarget(target);
    const errors: string[] = [];
    if (!weather) {
      errors.push('Live weather unavailable for this region — hazard layers reported as UNKNOWN (grey).');
    }

    const result: MonitoringCycleResult = runMonitoringCycle({
      farms: target.farms,
      weather,
      horizon: '24H',
      includeSimulatedFlood: Boolean(target.includeSimulatedFlood),
      simulatedFloodVillages: options.simulatedFloodVillages,
      previous: previousByUser.get(target.userId) ?? {},
      intervalMinutes,
      errors,
    });

    previousByUser.set(target.userId, snapshotOf(result));
    const cycles = (cyclesByUser.get(target.userId) ?? 0) + 1;
    cyclesByUser.set(target.userId, cycles);

    const summary: MonitoringRunSummary = {
      userId: target.userId,
      status: result.status,
      dataFreshness: result.dataFreshness,
      horizon: result.horizon,
      errors: result.errors,
      summary: result.summary,
      escalations: result.escalations,
      candidates: result.candidates,
      zones: result.zones,
      assessmentCount: result.assessments.length,
      cycles,
      lastEvalAt: result.evaluatedAt,
      nextEvalAt: result.nextEvalAt,
      isDemo: Boolean(target.includeSimulatedFlood),
    };
    summaries.set(target.userId, summary);
    return summary;
  }

  function snapshotOf(result: MonitoringCycleResult): Record<string, RiskSeverity> {
    const snapshot: Record<string, RiskSeverity> = {};
    result.assessments.forEach((a) => {
      snapshot[`${a.farmId}::${a.hazardType}`] = a.severity;
    });
    return snapshot;
  }

  /* ------------------------------- api ------------------------------- */

  async function runNow(userId: string): Promise<MonitoringRunSummary | null> {
    const target = targets.get(userId);
    if (!target) return null;
    weatherCache.clear();
    const summary = await evaluateTarget(target);
    persist();
    return summary;
  }

  async function runAll(): Promise<void> {
    if (running) return;
    running = true;
    try {
      weatherCache.clear();
      for (const target of targets.values()) {
        try {
          await evaluateTarget(target);
        } catch (err) {
          log(`[monitoring] cycle failed for ${target.userId}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      if (targets.size > 0) {
        log(`[monitoring] evaluated ${targets.size} target(s) at ${new Date().toISOString()}`);
      }
      persist();
    } finally {
      running = false;
    }
  }

  function start(): void {
    hydrate();
    if (timer) clearInterval(timer);
    timer = setInterval(() => {
      void runAll();
    }, intervalMinutes * 60_000);
    // Run once shortly after boot so the status endpoint is populated.
    setTimeout(() => {
      void runAll();
    }, 4_000);
    log(`[monitoring] scheduler started — interval ${intervalMinutes} min, state file ${stateFile}`);
  }

  function stop(): void {
    if (timer) clearInterval(timer);
    timer = null;
  }

  return {
    registerTarget(target) {
      const clean: MonitoringTarget = {
        userId: target.userId,
        language: target.language === 'hi' ? 'hi' : 'en',
        farms: Array.isArray(target.farms) ? target.farms : [],
        activeFarmId: target.activeFarmId,
        includeSimulatedFlood: Boolean(target.includeSimulatedFlood),
      };
      targets.set(clean.userId, clean);
      persist();
      const existing = summaries.get(clean.userId) ?? emptySummary(clean.userId);
      return { ...existing, isDemo: Boolean(clean.includeSimulatedFlood) };
    },
    unregisterTarget(userId) {
      targets.delete(userId);
      summaries.delete(userId);
      previousByUser.delete(userId);
      cyclesByUser.delete(userId);
      persist();
    },
    runNow,
    getStatus(userId) {
      const base = summaries.get(userId) ?? emptySummary(userId);
      const target = targets.get(userId);
      return {
        ...base,
        summary: { ...base.summary, totalFarms: target?.farms.length ?? base.summary.totalFarms },
        lastEvalAt: base.lastEvalAt,
        nextEvalAt: base.nextEvalAt,
      };
    },
    listTargets() {
      return [...targets.values()].map((t) => ({
        userId: t.userId,
        farmCount: t.farms.length,
        language: t.language,
      }));
    },
    start,
    stop,
    runAll,
    intervalMinutes,
  };
}
