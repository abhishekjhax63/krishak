/**
 * KRISHAK — Hazard layer builder (Phase 3 / 4 / 16)
 *
 * Turns real Open-Meteo forecast variables into farm-centred regional hazard
 * indicators, plus an explicitly SIMULATED flood scenario, plus a grey
 * unknown-data state. Nothing here invents authoritative flood polygons.
 */

import type { FarmRecord } from '../services/demoData';
import type { DailyForecastPoint } from './riskEngine';
import type { LiveWeatherData } from '../services/weatherService';
import {
  DISASTER_TYPE_MAP,
  RISK_BAND_STYLE,
  severityToBand,
  severityToScore,
  type DataProvenance,
  type DataStatus,
  type DisasterType,
  type ForecastHorizon,
  type RiskBand,
  type RiskSeverity,
  type SourceType,
} from './disasterIntelligence';
import { classifyMetric, DEFAULT_THRESHOLDS, THRESHOLD_METRIC_LABEL, type AlertThresholds } from './alertRules';
import { calculatePolygonCentroid, type LatLngPoint } from './geo';
import { circlePolygon, polygonOverlap } from './geometry';

export interface HazardZone {
  id: string;
  disasterType: DisasterType;
  severity: RiskSeverity;
  band: RiskBand;
  bandHex: string;
  horizon: ForecastHorizon;
  geometry: LatLngPoint[];
  centerLat: number;
  centerLng: number;
  areaNameEn: string;
  areaNameHi: string;
  severityScore: number;
  metricValue: number | null;
  metricLabelEn: string;
  metricLabelHi: string;
  sourceType: SourceType;
  dataStatus: DataStatus;
  provenance: DataProvenance;
  explanationEn: string;
  explanationHi: string;
  affectedFarmIds: string[];
  approximate: boolean;
}

export interface SimulatedFloodVillage {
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
}

export interface HazardBuildInput {
  weather: LiveWeatherData | null;
  farms: FarmRecord[];
  horizon: ForecastHorizon;
  includeSimulatedFlood: boolean;
  simulatedFloodVillages?: SimulatedFloodVillage[];
  thresholds?: AlertThresholds;
}

interface WindowMetrics {
  peakRainMm: number;
  totalRainMm: number;
  maxTempC: number;
  maxWindKmh: number;
  days: number;
}

const REGION_BASE_RADIUS_M = 5500;

function horizonWindow(daily: DailyForecastPoint[], horizon: ForecastHorizon): DailyForecastPoint[] {
  switch (horizon) {
    case 'NOW':
      return daily.slice(0, 1);
    case '24H':
      return daily.slice(0, 2);
    case '48H':
      return daily.slice(0, 3);
    case '72H':
      return daily.slice(0, 4);
    case '7D':
    default:
      return daily.slice(0, 7);
  }
}

function computeMetrics(weather: LiveWeatherData | null, horizon: ForecastHorizon): WindowMetrics {
  if (!weather || weather.daily.length === 0) {
    return { peakRainMm: 0, totalRainMm: 0, maxTempC: 0, maxWindKmh: 0, days: 0 };
  }
  const window = horizonWindow(weather.daily, horizon);
  const peakRainMm = window.reduce((m, d) => Math.max(m, d.rainfallMm), weather.rainfallMm);
  const totalRainMm = window.reduce((s, d) => s + d.rainfallMm, 0);
  const maxTempC = Math.max(
    horizon === 'NOW' ? weather.currentTempC : 0,
    ...window.map((d) => d.tempMaxC),
    weather.currentTempC
  );
  const maxWindKmh = Math.max(
    horizon === 'NOW' ? weather.windKmh : 0,
    ...window.map((d) => d.windMaxKmh),
    weather.windKmh
  );
  return { peakRainMm, totalRainMm, maxTempC, maxWindKmh, days: window.length };
}

function weatherProvenance(weather: LiveWeatherData, horizon: ForecastHorizon): DataProvenance {
  return {
    sourceName: weather.isStaleCache ? 'Open-Meteo (cached)' : 'Open-Meteo Weather API',
    sourceUrl: 'https://open-meteo.com/',
    retrievedAt: weather.fetchedAt,
    observationTime: weather.fetchedAt,
    forecastValidity: horizon,
    resolution: '~11 km regional forecast grid',
    qualityNote: weather.isStaleCache
      ? 'Showing the last successfully cached snapshot because the live request failed.'
      : 'Live model forecast at the nearest grid cell to your farm.',
    license: 'CC-BY-4.0 (Open-Meteo)',
  };
}

const UNAVAILABLE_PROVENANCE: DataProvenance = {
  sourceName: 'No authoritative dataset connected',
  sourceUrl: '',
  retrievedAt: new Date().toISOString(),
  observationTime: null,
  forecastValidity: null,
  resolution: 'n/a',
  qualityNote:
    'No live weather or authoritative hazard layer is available for this location right now.',
  license: 'n/a',
};

const SIMULATED_PROVENANCE: DataProvenance = {
  sourceName: 'KRISHAK simulated flood scenario',
  sourceUrl: '',
  retrievedAt: new Date().toISOString(),
  observationTime: null,
  forecastValidity: 'NOW',
  resolution: 'village-level synthetic scenario',
  qualityNote:
    'Fictional demonstration layer. Not derived from any real inundation model and not for safety decisions.',
  license: 'Internal hackathon demo data',
};

function regionCenter(farms: FarmRecord[], fallback: LatLngPoint): LatLngPoint {
  if (farms.length === 0) return fallback;
  const pts = farms.map((f) => ({ lat: f.centerLat, lng: f.centerLng }));
  return calculatePolygonCentroid(pts);
}

function affectedFarms(farms: FarmRecord[], zoneGeometry: LatLngPoint[]): string[] {
  return farms
    .filter((farm) => polygonOverlap(farm.boundaryPoints, zoneGeometry).intersects)
    .map((farm) => farm.id);
}

/**
 * Builds all hazard zones for the current horizon.
 * Weather-driven zones are convex regional indicators centred on the farm
 * cluster; flood is a labelled simulation; unknown data is grey.
 */
export function buildHazardZones(input: HazardBuildInput): HazardZone[] {
  const { weather, farms, horizon, includeSimulatedFlood, simulatedFloodVillages = [] } = input;
  const thresholds = input.thresholds ?? DEFAULT_THRESHOLDS;
  const zones: HazardZone[] = [];
  const center = regionCenter(farms, { lat: 25.5542, lng: 84.8726 });

  if (!weather) {
    // Grey unknown-data state for every weather hazard
    (['HEAVY_RAINFALL', 'HEATWAVE', 'STRONG_WIND'] as DisasterType[]).forEach((type) => {
      const meta = DISASTER_TYPE_MAP[type];
      zones.push(
        buildZone({
          id: `zone-unknown-${type}-${horizon}`,
          disasterType: type,
          severity: 'UNKNOWN',
          horizon,
          geometry: circlePolygon(center, REGION_BASE_RADIUS_M, 12),
          areaNameEn: `${meta.labelEn} — data unavailable`,
          areaNameHi: `${meta.labelHi} — डेटा अनुपलब्ध`,
          metricValue: null,
          sourceType: 'NONE',
          dataStatus: 'UNAVAILABLE',
          provenance: UNAVAILABLE_PROVENANCE,
          explanationEn: 'No live forecast available, so this hazard is shown as unknown rather than guessed.',
          explanationHi: 'लाइव पूर्वानुमान उपलब्ध नहीं, इसलिए यह जोखिम अनुमान के बजाय अज्ञात दिखाया गया है।',
          farms,
        })
      );
    });
  } else {
    const metrics = computeMetrics(weather, horizon);
    const prov = weatherProvenance(weather, horizon);

    // HEAVY RAINFALL
    const rainMetric =
      horizon === '7D'
        ? Math.max(metrics.peakRainMm, metrics.totalRainMm / 3)
        : metrics.peakRainMm;
    zones.push(
      weatherZone({
        type: 'HEAVY_RAINFALL',
        metric: rainMetric,
        horizon,
        center,
        metrics,
        prov,
        farms,
        explanationEn: `Peak ${metrics.peakRainMm.toFixed(1)} mm/day and ${metrics.totalRainMm.toFixed(1)} mm total in the selected window.`,
        explanationHi: `चयनित अवधि में शिखर ${metrics.peakRainMm.toFixed(1)} मिमी/दिन और कुल ${metrics.totalRainMm.toFixed(1)} मिमी वर्षा।`,
      })
    );

    // HEATWAVE
    zones.push(
      weatherZone({
        type: 'HEATWAVE',
        metric: metrics.maxTempC,
        horizon,
        center,
        metrics,
        prov,
        farms,
        explanationEn: `Projected maximum daytime temperature ${metrics.maxTempC.toFixed(1)} °C.`,
        explanationHi: `अनुमानित अधिकतम दिन का तापमान ${metrics.maxTempC.toFixed(1)} °C।`,
      })
    );

    // STRONG WIND
    zones.push(
      weatherZone({
        type: 'STRONG_WIND',
        metric: metrics.maxWindKmh,
        horizon,
        center,
        metrics,
        prov,
        farms,
        explanationEn: `Projected maximum 10 m wind speed ${metrics.maxWindKmh.toFixed(0)} km/h.`,
        explanationHi: `अनुमानित अधिकतम 10 मीटर पवन-गति ${metrics.maxWindKmh.toFixed(0)} किमी/घंटा।`,
      })
    );

    // DROUGHT (7-day rainfall deficit vs 15 mm/week reference)
    if (horizon === '7D') {
      const deficit = Math.max(0, 15 - metrics.totalRainMm);
      zones.push(
        weatherZone({
          type: 'DROUGHT',
          metric: deficit,
          horizon,
          center,
          metrics,
          prov,
          farms,
          explanationEn: `7-day rainfall ${metrics.totalRainMm.toFixed(1)} mm against a 15 mm/week reference (deficit ${deficit.toFixed(1)} mm).`,
          explanationHi: `7-दिवसीय वर्षा ${metrics.totalRainMm.toFixed(1)} मिमी, संदर्भ 15 मिमी/सप्ताह (कमी ${deficit.toFixed(1)} मिमी)।`,
        })
      );
    }
  }

  // FLOOD — simulated scenario or grey unknown
  if (includeSimulatedFlood && simulatedFloodVillages.length > 0) {
    simulatedFloodVillages.forEach((v) => {
      const severity = classifyMetric('FLOOD', v.riskScore, thresholds);
      const radiusM = Math.max(2200, Math.min(6000, (v.cropAreaHa / 30) * 260 + 1800));
      const geometry = circlePolygon({ lat: v.lat, lng: v.lng }, radiusM, 12);
      zones.push(
        buildZone({
          id: `zone-flood-sim-${v.id}-${horizon}`,
          disasterType: 'FLOOD',
          severity,
          horizon,
          geometry,
          areaNameEn: `${v.villageName}`,
          areaNameHi: `${v.villageName}`,
          metricValue: v.riskScore,
          sourceType: 'SIMULATION',
          dataStatus: 'SIMULATED',
          provenance: SIMULATED_PROVENANCE,
          explanationEn: `${v.primaryHazard}. ${v.floodDepthLabel}. Simulated scenario score ${v.riskScore}/100.`,
          explanationHi: `${v.primaryHazard}। ${v.floodDepthLabel}। सिम्युलेटेड परिदृश्य स्कोर ${v.riskScore}/100।`,
          farms,
        })
      );
    });
  } else {
    zones.push(
      buildZone({
        id: `zone-flood-unknown-${horizon}`,
        disasterType: 'FLOOD',
        severity: 'UNKNOWN',
        horizon,
        geometry: circlePolygon(center, REGION_BASE_RADIUS_M, 12),
        areaNameEn: 'Flood — no authoritative layer',
        areaNameHi: 'बाढ़ — प्रामाणिक परत नहीं',
        metricValue: null,
        sourceType: 'NONE',
        dataStatus: 'UNAVAILABLE',
        provenance: UNAVAILABLE_PROVENANCE,
        explanationEn:
          'No authoritative flood inundation dataset is connected. Enable the labelled flood simulation in demo mode to preview the workflow.',
        explanationHi:
          'कोई प्रामाणिक बाढ़ जलमग्नता डेटासेट जुड़ा नहीं है। कार्यप्रवाह देखने के लिए डेमो मोड में सिम्युलेटेड बाढ़ चालू करें।',
        farms,
      })
    );
  }

  return zones;
}

function weatherZone(params: {
  type: DisasterType;
  metric: number;
  horizon: ForecastHorizon;
  center: LatLngPoint;
  metrics: WindowMetrics;
  prov: DataProvenance;
  farms: FarmRecord[];
  explanationEn: string;
  explanationHi: string;
}): HazardZone {
  const meta = DISASTER_TYPE_MAP[params.type];
  const severity = classifyMetric(params.type, params.metric);
  const rank = ['UNKNOWN', 'LOW', 'MODERATE', 'HIGH', 'SEVERE'].indexOf(severity);
  const radiusM = REGION_BASE_RADIUS_M + Math.max(0, rank) * 1300;
  return buildZone({
    id: `zone-${params.type}-${params.horizon}`,
    disasterType: params.type,
    severity,
    horizon: params.horizon,
    geometry: circlePolygon(params.center, radiusM, 14),
    areaNameEn: `${meta.labelEn} — regional indicator`,
    areaNameHi: `${meta.labelHi} — क्षेत्रीय संकेतक`,
    metricValue: Number(params.metric.toFixed(1)),
    sourceType: 'FORECAST',
    dataStatus: 'LIVE',
    provenance: params.prov,
    explanationEn: params.explanationEn,
    explanationHi: params.explanationHi,
    farms: params.farms,
  });
}

function buildZone(params: {
  id: string;
  disasterType: DisasterType;
  severity: RiskSeverity;
  horizon: ForecastHorizon;
  geometry: LatLngPoint[];
  areaNameEn: string;
  areaNameHi: string;
  metricValue: number | null;
  sourceType: SourceType;
  dataStatus: DataStatus;
  provenance: DataProvenance;
  explanationEn: string;
  explanationHi: string;
  farms: FarmRecord[];
}): HazardZone {
  const band = severityToBand(params.severity);
  const metricLabel = THRESHOLD_METRIC_LABEL[params.disasterType];
  return {
    id: params.id,
    disasterType: params.disasterType,
    severity: params.severity,
    band,
    bandHex: RISK_BAND_STYLE[band].hex,
    horizon: params.horizon,
    geometry: params.geometry,
    centerLat: calculatePolygonCentroid(params.geometry).lat,
    centerLng: calculatePolygonCentroid(params.geometry).lng,
    areaNameEn: params.areaNameEn,
    areaNameHi: params.areaNameHi,
    severityScore: severityToScore(params.severity),
    metricValue: params.metricValue,
    metricLabelEn: metricLabel.en,
    metricLabelHi: metricLabel.hi,
    sourceType: params.sourceType,
    dataStatus: params.dataStatus,
    provenance: params.provenance,
    explanationEn: params.explanationEn,
    explanationHi: params.explanationHi,
    affectedFarmIds: affectedFarms(params.farms, params.geometry),
    approximate: params.sourceType !== 'SIMULATION',
  };
}
