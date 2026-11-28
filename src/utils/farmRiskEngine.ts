/**
 * KRISHAK — Farm-specific geospatial risk intersection engine (Phase 7)
 *
 * Firestore-friendly equivalent of PostGIS ST_Intersects / ST_Intersection /
 * ST_Area / ST_DWithin, implemented with the pure planar helpers in geometry.ts.
 *
 * Honesty rules:
 *  - Weather-derived (FORECAST) hazards are point/grid values, so we do NOT
 *    fabricate a precise overlap %. We report a regional coverage flag and
 *    mark the assessment `approximate`.
 *  - Simulated flood zones carry a defined geometry, so a real polygon overlap
 *    is computed *within the simulation* and labelled SIMULATED.
 */

import type { FarmRecord } from '../services/demoData';
import {
  severityToBand,
  severityToScore,
  type DataStatus,
  type DisasterType,
  type ForecastHorizon,
  type RiskBand,
  type RiskSeverity,
  type SourceType,
} from './disasterIntelligence';
import { buildFarmAlertContent, buildAlertDedupKey, type FarmAlertContent } from './alertRules';
import { haversineDistanceM } from './geometry';
import type { LatLngPoint } from './geo';
import { polygonOverlap } from './geometry';
import type { HazardZone } from './hazardEngine';

export interface FarmRiskResult {
  farmId: string;
  farmName: string;
  hazardType: DisasterType;
  severity: RiskSeverity;
  band: RiskBand;
  sourceType: SourceType;
  riskScore: number;
  /** Precise overlap % only for defined-geometry (simulated) layers, else null. */
  overlapPercent: number | null;
  /** True when the farm falls inside a regional weather-indicator zone. */
  withinRegion: boolean;
  forecastHours: number | null;
  dataStatus: DataStatus;
  approximate: boolean;
  horizon: ForecastHorizon;
  explanation: string;
  explanationHi: string;
  generatedAt: string;
}

const HORIZON_HOURS: Record<ForecastHorizon, number> = {
  NOW: 6,
  '24H': 24,
  '48H': 48,
  '72H': 72,
  '7D': 168,
};

function zoneRadiusM(zone: HazardZone): number {
  const center: LatLngPoint = { lat: zone.centerLat, lng: zone.centerLng };
  return zone.geometry.reduce((m, p) => Math.max(m, haversineDistanceM(center, p)), 0);
}

/** Evaluates a single saved farm against one hazard zone. */
export function evaluateFarmRisk(
  farm: FarmRecord,
  zone: HazardZone,
  horizon: ForecastHorizon
): FarmRiskResult {
  const generatedAt = new Date().toISOString();
  const centroid: LatLngPoint = { lat: farm.centerLat, lng: farm.centerLng };

  if (zone.sourceType === 'NONE' || zone.severity === 'UNKNOWN') {
    return {
      farmId: farm.id,
      farmName: farm.farmName,
      hazardType: zone.disasterType,
      severity: 'UNKNOWN',
      band: 'GREY',
      sourceType: 'NONE',
      riskScore: 0,
      overlapPercent: null,
      withinRegion: false,
      forecastHours: null,
      dataStatus: 'UNAVAILABLE',
      approximate: true,
      horizon,
      explanation: `No validated ${zone.disasterType} data is available for ${farm.farmName}.`,
      explanationHi: `${farm.farmName} के लिए कोई प्रमाणित ${zone.disasterType} डेटा उपलब्ध नहीं है।`,
      generatedAt,
    };
  }

  if (zone.sourceType === 'SIMULATION') {
    const overlap = polygonOverlap(farm.boundaryPoints, zone.geometry);
    if (!overlap.intersects) {
      return {
        farmId: farm.id,
        farmName: farm.farmName,
        hazardType: zone.disasterType,
        severity: 'LOW',
        band: severityToBand('LOW'),
        sourceType: 'SIMULATION',
        riskScore: 5,
        overlapPercent: 0,
        withinRegion: false,
        forecastHours: HORIZON_HOURS[horizon],
        dataStatus: 'SIMULATED',
        approximate: false,
        horizon,
        explanation: `The simulated flood zone does not overlap ${farm.farmName}.`,
        explanationHi: `सिम्युलेटेड बाढ़ क्षेत्र ${farm.farmName} को नहीं छूता।`,
        generatedAt,
      };
    }
    const scaled = Math.round(zone.severityScore * (0.55 + 0.45 * (overlap.overlapPercent / 100)));
    const severity = severityFromScore(scaled);
    return {
      farmId: farm.id,
      farmName: farm.farmName,
      hazardType: zone.disasterType,
      severity,
      band: severityToBand(severity),
      sourceType: 'SIMULATION',
      riskScore: scaled,
      overlapPercent: overlap.overlapPercent,
      withinRegion: true,
      forecastHours: HORIZON_HOURS[horizon],
      dataStatus: 'SIMULATED',
      approximate: false,
      horizon,
      explanation: `Simulated flood zone overlaps ${overlap.overlapPercent}% of ${farm.farmName} (${overlap.overlapAreaHa} ha). Demo scenario only.`,
      explanationHi: `सिम्युलेटेड बाढ़ क्षेत्र ${farm.farmName} के ${overlap.overlapPercent}% हिस्से को छूता है (${overlap.overlapAreaHa} हेक्टेयर)। केवल डेमो परिदृश्य।`,
      generatedAt,
    };
  }

  // FORECAST (weather-derived regional indicator)
  const distanceM = haversineDistanceM(centroid, { lat: zone.centerLat, lng: zone.centerLng });
  const withinRegion = distanceM <= zoneRadiusM(zone);
  const severity = zone.severity;
  const riskScore = withinRegion ? zone.severityScore : Math.round(zone.severityScore * 0.35);
  return {
    farmId: farm.id,
    farmName: farm.farmName,
    hazardType: zone.disasterType,
    severity: withinRegion ? severity : 'LOW',
    band: severityToBand(withinRegion ? severity : 'LOW'),
    sourceType: 'FORECAST',
    riskScore,
    overlapPercent: null,
    withinRegion,
    forecastHours: HORIZON_HOURS[horizon],
    dataStatus: zone.dataStatus,
    approximate: true,
    horizon,
    explanation: withinRegion
      ? `${zone.explanationEn} This is a regional indicator at ~11 km model resolution covering your farm area, not a precise parcel measurement.`
      : `${zone.explanationEn} Your farm sits toward the edge of this regional indicator; treat as approximate.`,
    explanationHi: withinRegion
      ? `${zone.explanationHi} यह ~11 किमी मॉडल रिज़ॉल्यूशन पर आपके खेत क्षेत्र को कवर करने वाला क्षेत्रीय संकेतक है, सटीक भूखंड माप नहीं।`
      : `${zone.explanationHi} आपका खेत इस क्षेत्रीय संकेतक के किनारे की ओर है; इसे अनुमानित मानें।`,
    generatedAt,
  };
}

function severityFromScore(score: number): RiskSeverity {
  if (score >= 85) return 'SEVERE';
  if (score >= 70) return 'HIGH';
  if (score >= 45) return 'MODERATE';
  return 'LOW';
}

/** Evaluates every saved farm against every zone; keeps the worst per farm+hazard. */
export function evaluateFarmsAgainstZones(
  farms: FarmRecord[],
  zones: HazardZone[],
  horizon: ForecastHorizon
): FarmRiskResult[] {
  const results: FarmRiskResult[] = [];
  farms.forEach((farm) => {
    zones.forEach((zone) => {
      results.push(evaluateFarmRisk(farm, zone, horizon));
    });
  });
  // Keep the single worst assessment per farm + hazard type
  const worst = new Map<string, FarmRiskResult>();
  results.forEach((r) => {
    const key = `${r.farmId}::${r.hazardType}`;
    const prev = worst.get(key);
    if (!prev || r.riskScore > prev.riskScore) worst.set(key, r);
  });
  return [...worst.values()].sort((a, b) => b.riskScore - a.riskScore);
}

export interface RiskSummary {
  totalFarms: number;
  severe: number;
  high: number;
  moderate: number;
  low: number;
  unknown: number;
  highestScore: number;
}

export function summarizeRisk(results: FarmRiskResult[]): RiskSummary {
  const summary: RiskSummary = {
    totalFarms: new Set(results.map((r) => r.farmId)).size,
    severe: 0,
    high: 0,
    moderate: 0,
    low: 0,
    unknown: 0,
    highestScore: 0,
  };
  results.forEach((r) => {
    if (r.severity === 'SEVERE') summary.severe += 1;
    else if (r.severity === 'HIGH') summary.high += 1;
    else if (r.severity === 'MODERATE') summary.moderate += 1;
    else if (r.severity === 'LOW') summary.low += 1;
    else summary.unknown += 1;
    summary.highestScore = Math.max(summary.highestScore, r.riskScore);
  });
  return summary;
}

/** Builds a deduplicated alert candidate from a stored/incoming assessment. */
export interface AlertCandidate {
  dedupKey: string;
  farmId: string;
  farmName: string;
  disasterType: DisasterType;
  severity: RiskSeverity;
  horizon: ForecastHorizon;
  riskScore: number;
  band: RiskBand;
  content: FarmAlertContent;
  sourceType: SourceType;
  dataStatus: DataStatus;
  generatedAt: string;
}

/** Only MODERATE+ assessments produce a notification candidate (Phase 17). */
export function toAlertCandidate(result: FarmRiskResult): AlertCandidate | null {
  if (result.severity === 'LOW' || result.severity === 'UNKNOWN') return null;
  const windowKey = `${result.horizon}-${result.generatedAt.slice(0, 13)}`;
  return {
    dedupKey: buildAlertDedupKey({
      farmId: result.farmId,
      disasterType: result.hazardType,
      severity: result.severity,
      horizon: result.horizon,
      windowKey,
    }),
    farmId: result.farmId,
    farmName: result.farmName,
    disasterType: result.hazardType,
    severity: result.severity,
    horizon: result.horizon,
    riskScore: result.riskScore,
    band: result.band,
    sourceType: result.sourceType,
    dataStatus: result.dataStatus,
    generatedAt: result.generatedAt,
    content: buildFarmAlertContent({
      farmName: result.farmName,
      disasterType: result.hazardType,
      severity: result.severity,
      horizon: result.horizon,
      reasonEn: result.explanation,
      reasonHi: result.explanationHi,
    }),
  };
}

export { severityToScore };
