/**
 * KRISHAK — Monitoring engine (Phase 8 / 17)
 *
 * A single, dependency-free evaluation cycle shared by:
 *  - the backend scheduled monitoring job (server.ts), which runs on a timer
 *    independent of any open browser tab; and
 *  - the frontend, so demo mode uses exactly the same calculation functions.
 *
 * It builds hazard zones from real weather, intersects them with saved farm
 * geometry (Phase 7), detects newly elevated / escalated risks and produces
 * deduplicated alert candidates (Phase 17).
 */

import type { FarmRecord } from '../services/demoData';
import type { LiveWeatherData } from '../services/weatherService';
import {
  buildHazardZones,
  type HazardZone,
  type SimulatedFloodVillage,
} from './hazardEngine';
import {
  evaluateFarmsAgainstZones,
  summarizeRisk,
  toAlertCandidate,
  type AlertCandidate,
  type FarmRiskResult,
  type RiskSummary,
} from './farmRiskEngine';
import {
  severityRank,
  type DisasterType,
  type ForecastHorizon,
  type RiskSeverity,
} from './disasterIntelligence';
import { DEFAULT_THRESHOLDS, type AlertThresholds } from './alertRules';

export type MonitoringStatus = 'OK' | 'PARTIAL' | 'ERROR' | 'IDLE';

export interface RiskEscalation {
  farmId: string;
  farmName: string;
  hazardType: DisasterType;
  from: RiskSeverity;
  to: RiskSeverity;
  riskScore: number;
  horizon: ForecastHorizon;
}

export interface MonitoringCycleResult {
  assessments: FarmRiskResult[];
  candidates: AlertCandidate[];
  escalations: RiskEscalation[];
  summary: RiskSummary;
  evaluatedAt: string;
  nextEvalAt: string;
  status: MonitoringStatus;
  errors: string[];
  /** Freshness of the underlying weather data used. */
  dataFreshness: 'LIVE' | 'CACHED' | 'UNAVAILABLE';
  horizon: ForecastHorizon;
  zones: HazardZone[];
}

export interface MonitoringCycleInput {
  farms: FarmRecord[];
  /** Forecast used for the regional hazard indicators (usually the active farm). */
  weather: LiveWeatherData | null;
  horizon?: ForecastHorizon;
  includeSimulatedFlood?: boolean;
  simulatedFloodVillages?: SimulatedFloodVillage[];
  /** Previous severity snapshot keyed by `${farmId}::${hazardType}`. */
  previous?: Record<string, RiskSeverity>;
  thresholds?: AlertThresholds;
  /** Post-horizon for the next scheduled run. */
  intervalMinutes?: number;
  now?: Date;
  /** Errors harvested during data retrieval (surfaced honestly to the UI). */
  errors?: string[];
}

const DEFAULT_INTERVAL_MINUTES = 30;

function freshnessOf(weather: LiveWeatherData | null): 'LIVE' | 'CACHED' | 'UNAVAILABLE' {
  if (!weather) return 'UNAVAILABLE';
  return weather.isStaleCache ? 'CACHED' : 'LIVE';
}

/**
 * Runs one full evaluation cycle. Deterministic and side-effect free so the
 * backend scheduler and the frontend can both call it and get identical output.
 */
export function runMonitoringCycle(input: MonitoringCycleInput): MonitoringCycleResult {
  const now = input.now ?? new Date();
  const horizon: ForecastHorizon = input.horizon ?? '24H';
  const intervalMinutes = input.intervalMinutes ?? DEFAULT_INTERVAL_MINUTES;
  const thresholds = input.thresholds ?? DEFAULT_THRESHOLDS;
  const errors = [...(input.errors ?? [])];

  if (!input.weather) {
    errors.push('Live weather unavailable — hazard layers shown as unknown (grey).');
  }

  let zones: HazardZone[] = [];
  try {
    zones = buildHazardZones({
      weather: input.weather,
      farms: input.farms,
      horizon,
      includeSimulatedFlood: Boolean(input.includeSimulatedFlood),
      simulatedFloodVillages: input.simulatedFloodVillages,
      thresholds,
    });
  } catch (err) {
    errors.push(err instanceof Error ? err.message : 'Hazard zone build failed.');
  }

  let assessments: FarmRiskResult[] = [];
  try {
    assessments = evaluateFarmsAgainstZones(input.farms, zones, horizon);
  } catch (err) {
    errors.push(err instanceof Error ? err.message : 'Farm risk evaluation failed.');
  }

  const candidates = assessments
    .map((a) => toAlertCandidate(a))
    .filter((c): c is AlertCandidate => c !== null);

  // Detect escalations vs the previous snapshot.
  const escalations: RiskEscalation[] = [];
  const nextSnapshot: Record<string, RiskSeverity> = {};
  assessments.forEach((a) => {
    const key = `${a.farmId}::${a.hazardType}`;
    nextSnapshot[key] = a.severity;
    const prev = input.previous?.[key];
    if (prev && severityRank(a.severity) > severityRank(prev)) {
      escalations.push({
        farmId: a.farmId,
        farmName: a.farmName,
        hazardType: a.hazardType,
        from: prev,
        to: a.severity,
        riskScore: a.riskScore,
        horizon,
      });
    }
  });

  const status: MonitoringStatus = errors.length === 0 ? 'OK' : zones.length > 0 ? 'PARTIAL' : 'ERROR';

  return {
    assessments,
    candidates,
    escalations,
    summary: summarizeRisk(assessments),
    evaluatedAt: now.toISOString(),
    nextEvalAt: new Date(now.getTime() + intervalMinutes * 60_000).toISOString(),
    status,
    errors,
    dataFreshness: freshnessOf(input.weather),
    horizon,
    zones,
  };
}

/** Flattens assessments into a severity snapshot for escalation comparison. */
export function snapshotSeverities(results: FarmRiskResult[]): Record<string, RiskSeverity> {
  const snapshot: Record<string, RiskSeverity> = {};
  results.forEach((r) => {
    snapshot[`${r.farmId}::${r.hazardType}`] = r.severity;
  });
  return snapshot;
}
