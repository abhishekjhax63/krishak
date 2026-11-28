/**
 * KRISHAK — Risk alert rules (Phase 17)
 *
 * Configurable, documented thresholds. A heuristic risk index is NEVER equated
 * with an official emergency severity level — wording is deliberately
 * precautionary ("may increase", "review official warnings").
 */

import type { DisasterType, ForecastHorizon, RiskSeverity } from './disasterIntelligence';

export interface ThresholdBand {
  moderate: number;
  high: number;
  severe: number;
}

export interface AlertThresholds {
  HEAVY_RAINFALL: ThresholdBand;
  HEATWAVE: ThresholdBand;
  STRONG_WIND: ThresholdBand;
  DROUGHT: ThresholdBand;
  FLOOD: ThresholdBand;
}

/** Documented default thresholds (metric units per hazard, see metricLabel). */
export const DEFAULT_THRESHOLDS: AlertThresholds = {
  // metric = peak 1-day rainfall in the window (mm) OR 7-day total, whichever is higher
  HEAVY_RAINFALL: { moderate: 20, high: 35, severe: 60 },
  // metric = projected maximum daytime temperature (°C)
  HEATWAVE: { moderate: 35, high: 38, severe: 42 },
  // metric = projected maximum 10 m wind speed (km/h)
  STRONG_WIND: { moderate: 28, high: 40, severe: 55 },
  // metric = 7-day rainfall deficit against a 15 mm/week reference (mm)
  DROUGHT: { moderate: 10, high: 16, severe: 24 },
  // metric = simulated flood scenario score (0-100)
  FLOOD: { moderate: 45, high: 70, severe: 85 },
};

export const THRESHOLD_METRIC_LABEL: Record<DisasterType, { en: string; hi: string }> = {
  HEAVY_RAINFALL: { en: 'peak 1-day rainfall (mm)', hi: 'शिखर 1-दिन वर्षा (मिमी)' },
  HEATWAVE: { en: 'max daytime temperature (°C)', hi: 'अधिकतम दिन का तापमान (°C)' },
  STRONG_WIND: { en: 'max wind speed (km/h)', hi: 'अधिकतम हवा गति (किमी/घंटा)' },
  DROUGHT: { en: '7-day rainfall deficit (mm)', hi: '7-दिवसीय वर्षा की कमी (मिमी)' },
  FLOOD: { en: 'simulated flood scenario score', hi: 'सिम्युलेटेड बाढ़ स्कोर' },
};

/** Classifies a raw metric into a severity using configurable thresholds. */
export function classifyMetric(
  type: DisasterType,
  metric: number,
  thresholds: AlertThresholds = DEFAULT_THRESHOLDS
): RiskSeverity {
  const band = thresholds[type];
  if (!Number.isFinite(metric)) return 'UNKNOWN';
  if (metric >= band.severe) return 'SEVERE';
  if (metric >= band.high) return 'HIGH';
  if (metric >= band.moderate) return 'MODERATE';
  return 'LOW';
}

/** Stable dedup key: identical farm + hazard + severity + horizon + window is one alert. */
export function buildAlertDedupKey(params: {
  farmId: string;
  disasterType: DisasterType;
  severity: RiskSeverity;
  horizon: ForecastHorizon;
  windowKey: string;
}): string {
  return [
    params.farmId,
    params.disasterType,
    params.severity,
    params.horizon,
    params.windowKey,
  ].join('::');
}

export interface FarmAlertContent {
  titleEn: string;
  titleHi: string;
  messageEn: string;
  messageHi: string;
  reasonEn: string;
  reasonHi: string;
}

const HAZARD_HUMAN: Record<DisasterType, { en: string; hi: string }> = {
  FLOOD: { en: 'flood / waterlogging', hi: 'बाढ़ / जलभराव' },
  HEAVY_RAINFALL: { en: 'heavy rainfall', hi: 'भारी बारिश' },
  DROUGHT: { en: 'dry-spell stress', hi: 'शुष्क दौर' },
  HEATWAVE: { en: 'heat stress', hi: 'तापघात / लू' },
  STRONG_WIND: { en: 'strong wind', hi: 'तेज़ हवा' },
};

const HORIZON_HUMAN: Record<ForecastHorizon, { en: string; hi: string }> = {
  NOW: { en: 'today', hi: 'आज' },
  '24H': { en: 'the next 24 hours', hi: 'अगले 24 घंटों' },
  '48H': { en: 'the next 48 hours', hi: 'अगले 48 घंटों' },
  '72H': { en: 'the next 72 hours', hi: 'अगले 72 घंटों' },
  '7D': { en: 'the next 7 days', hi: 'अगले 7 दिनों' },
};

const NEXT_STEP: Record<DisasterType, { en: string; hi: string }> = {
  FLOOD: {
    en: 'Check field drainage and review official flood warnings.',
    hi: 'खेत की जल निकासी जाँचें और आधिकारिक बाढ़ चेतावनी देखें।',
  },
  HEAVY_RAINFALL: {
    en: 'Check field drainage and review official weather warnings.',
    hi: 'जल निकासी की जाँच करें और आधिकारिक मौसम चेतावनी देखें।',
  },
  DROUGHT: {
    en: 'Plan supplementary irrigation and mulch to conserve soil moisture.',
    hi: 'पूरक सिंचाई और मल्चिंग की योजना बनाएँ ताकि मिट्टी की नमी बनी रहे।',
  },
  HEATWAVE: {
    en: 'Schedule light evening irrigation and avoid midday field work.',
    hi: 'शाम को हल्की सिंचाई करें और दोपहर में खेत का काम टालें।',
  },
  STRONG_WIND: {
    en: 'Avoid spraying, secure nursery covers and harvested produce.',
    hi: 'छिड़काव टालें, नर्सरी कवर और कटी फसल सुरक्षित रखें।',
  },
};

/**
 * Builds farm-specific bilingual alert content (Phase 10).
 * The severity/forecast values come only from validated inputs — never invented.
 */
export function buildFarmAlertContent(params: {
  farmName: string;
  disasterType: DisasterType;
  severity: RiskSeverity;
  horizon: ForecastHorizon;
  reasonEn: string;
  reasonHi: string;
}): FarmAlertContent {
  const hazard = HAZARD_HUMAN[params.disasterType];
  const when = HORIZON_HUMAN[params.horizon];
  const step = NEXT_STEP[params.disasterType];

  return {
    titleEn: `KRISHAK Alert — ${hazard.en} risk at ${params.farmName}`,
    titleHi: `कृषक चेतावनी — ${params.farmName} पर ${hazard.hi} जोखिम`,
    messageEn: `KRISHAK Alert: ${capitalize(hazard.en)} exposure may increase near your registered farm (${params.farmName}) over ${when.en}. ${step.en}`,
    messageHi: `कृषक चेतावनी: आपके खेत (${params.farmName}) के आसपास ${when.hi} में ${hazard.hi} का जोखिम बढ़ सकता है। ${step.hi}`,
    reasonEn: params.reasonEn,
    reasonHi: params.reasonHi,
  };
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
