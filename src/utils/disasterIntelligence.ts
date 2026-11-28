/**
 * KRISHAK — Disaster Intelligence domain model
 *
 * Single source of truth for hazard types, severity bands, the red/yellow/
 * green/grey colour contract, forecast horizons and data provenance.
 *
 * HONESTY RULES (Phase 3 / 4 / 16):
 *  - Weather hazards (rainfall / heat / wind / drought) come from real
 *    Open-Meteo forecast variables and are labelled FORECAST.
 *  - Flood exposure is NOT invented. It is either a clearly labelled
 *    SIMULATED scenario layer, or an "unknown" grey state.
 *  - Every layer carries provenance (source, retrieval time, resolution,
 *    quality, licence) so the UI can disclose it.
 */

export type DisasterType = 'FLOOD' | 'HEAVY_RAINFALL' | 'DROUGHT' | 'HEATWAVE' | 'STRONG_WIND';

export type RiskSeverity = 'LOW' | 'MODERATE' | 'HIGH' | 'SEVERE' | 'UNKNOWN';

/** The colour contract shown in the legend (Phase 3). */
export type RiskBand = 'RED' | 'YELLOW' | 'GREEN' | 'GREY';

export type ForecastHorizon = 'NOW' | '24H' | '48H' | '72H' | '7D';

export type DataStatus = 'LIVE' | 'CACHED' | 'SIMULATED' | 'UNAVAILABLE';

export type SourceType = 'FORECAST' | 'OBSERVATION' | 'SIMULATION' | 'NONE';

export interface DataProvenance {
  sourceName: string;
  sourceUrl: string;
  retrievedAt: string;
  observationTime: string | null;
  forecastValidity: string | null;
  resolution: string;
  qualityNote: string;
  license: string;
}

export interface DisasterTypeMeta {
  id: DisasterType;
  labelEn: string;
  labelHi: string;
  shortEn: string;
  shortHi: string;
  /** lucide-react icon name resolved by the UI (avoids importing icons here). */
  iconName: string;
  /** Whether Open-Meteo forecast variables can drive this hazard today. */
  weatherDriven: boolean;
  /** Whether an authoritative polygon layer is available in this build. */
  polygonAuthoritative: boolean;
  supportedHorizons: ForecastHorizon[];
  descriptionEn: string;
  descriptionHi: string;
  uncertaintyEn: string;
  uncertaintyHi: string;
}

export const DISASTER_TYPES: DisasterTypeMeta[] = [
  {
    id: 'HEAVY_RAINFALL',
    labelEn: 'Heavy Rainfall',
    labelHi: 'भारी वर्षा',
    shortEn: 'Rainfall',
    shortHi: 'वर्षा',
    iconName: 'CloudRain',
    weatherDriven: true,
    polygonAuthoritative: false,
    supportedHorizons: ['NOW', '24H', '48H', '72H', '7D'],
    descriptionEn:
      'Rainfall accumulation forecast from Open-Meteo. Indicates waterlogging and runoff exposure at the farm location, not a flood inundation map.',
    descriptionHi:
      'Open-Meteo से वर्षा संचय पूर्वानुमान। यह खेत स्थान पर जलभराव/बहाव जोखिम दर्शाता है, बाढ़ जलमग्नता मानचित्र नहीं।',
    uncertaintyEn:
      'Regional model grid (~11 km). Represents the farm neighbourhood, not an exact parcel reading.',
    uncertaintyHi:
      'क्षेत्रीय मॉडल ग्रिड (~11 किमी)। यह खेत के आसपास के क्षेत्र का प्रतिनिधित्व करता है, सटीक भूखंड माप नहीं।',
  },
  {
    id: 'FLOOD',
    labelEn: 'Flood / Waterlogging',
    labelHi: 'बाढ़ / जलभराव',
    shortEn: 'Flood',
    shortHi: 'बाढ़',
    iconName: 'Waves',
    weatherDriven: false,
    polygonAuthoritative: false,
    supportedHorizons: ['NOW', '24H', '48H'],
    descriptionEn:
      'A clearly labelled SIMULATED flood scenario layer for demonstration, plus a grey unknown state where no authoritative inundation polygon exists.',
    descriptionHi:
      'प्रदर्शन हेतु स्पष्ट रूप से अंकित सिम्युलेटेड बाढ़ परत, तथा जहाँ प्रामाणिक जलमग्नता बहुभुज उपलब्ध नहीं वहाँ ग्रे अज्ञात स्थिति।',
    uncertaintyEn:
      'Official flood hazard polygons are not wired in this build. Flood values are simulated and must not be used for life-safety decisions.',
    uncertaintyHi:
      'इस बिल्ड में आधिकारिक बाढ़ बहुभुज जुड़े नहीं हैं। बाढ़ मान सिम्युलेटेड हैं और जीवन-सुरक्षा निर्णयों के लिए उपयोग न करें।',
  },
  {
    id: 'HEATWAVE',
    labelEn: 'Heat Wave',
    labelHi: 'लू / ताप लहर',
    shortEn: 'Heat',
    shortHi: 'ताप',
    iconName: 'ThermometerSun',
    weatherDriven: true,
    polygonAuthoritative: false,
    supportedHorizons: ['NOW', '24H', '48H', '72H', '7D'],
    descriptionEn:
      'Projected daytime maximum temperature from Open-Meteo. Drives heat-stress exposure for the standing crop.',
    descriptionHi:
      'Open-Meteo से अनुमानित दिन का अधिकतम तापमान। खड़ी फसल के लिए ताप-तनाव जोखिम दर्शाता है।',
    uncertaintyEn: 'Grid forecast, ±2–3 °C typical error. Field micro-climate may differ.',
    uncertaintyHi: 'ग्रिड पूर्वानुमान, सामान्य त्रुटि ±2–3 °C। खेत का सूक्ष्म-मौसम भिन्न हो सकता है।',
  },
  {
    id: 'STRONG_WIND',
    labelEn: 'Strong Wind',
    labelHi: 'तेज़ हवा',
    shortEn: 'Wind',
    shortHi: 'हवा',
    iconName: 'Wind',
    weatherDriven: true,
    polygonAuthoritative: false,
    supportedHorizons: ['NOW', '24H', '48H', '72H', '7D'],
    descriptionEn:
      'Maximum 10 m wind-speed forecast from Open-Meteo. Indicates lodging and spray-drift exposure.',
    descriptionHi:
      'Open-Meteo से अधिकतम 10 मीटर पवन-गति पूर्वानुमान। फसल गिरने और छिड़काव बहाव जोखिम दर्शाता है।',
    uncertaintyEn: 'Gusts can exceed the hourly average; treat as indicative.',
    uncertaintyHi: 'झोंके औसत से अधिक हो सकते हैं; इसे सांकेतिक मानें।',
  },
  {
    id: 'DROUGHT',
    labelEn: 'Drought / Dry Spell',
    labelHi: 'सूखा / शुष्क दौर',
    shortEn: 'Drought',
    shortHi: 'सूखा',
    iconName: 'Droplets',
    weatherDriven: true,
    polygonAuthoritative: false,
    supportedHorizons: ['7D'],
    descriptionEn:
      'Accumulated rainfall deficit over the 7-day window from Open-Meteo. A single dry day is never treated as drought.',
    descriptionHi:
      'Open-Meteo से 7-दिवसीय संचयी वर्षा की कमी। एक दिन की सूखी स्थिति को सूखा नहीं माना जाता।',
    uncertaintyEn: 'Short-window deficit only — not a seasonal drought declaration.',
    uncertaintyHi: 'केवल अल्पकालिक कमी — यह मौसमी सूखा घोषणा नहीं है।',
  },
];

export const DISASTER_TYPE_MAP: Record<DisasterType, DisasterTypeMeta> = DISASTER_TYPES.reduce(
  (acc, meta) => {
    acc[meta.id] = meta;
    return acc;
  },
  {} as Record<DisasterType, DisasterTypeMeta>
);

export const RISK_SEVERITY_ORDER: RiskSeverity[] = ['UNKNOWN', 'LOW', 'MODERATE', 'HIGH', 'SEVERE'];

/** Maps a severity to the red/yellow/green/grey legend band. */
export function severityToBand(severity: RiskSeverity): RiskBand {
  switch (severity) {
    case 'SEVERE':
    case 'HIGH':
      return 'RED';
    case 'MODERATE':
      return 'YELLOW';
    case 'LOW':
      return 'GREEN';
    default:
      return 'GREY';
  }
}

export interface BandStyle {
  hex: string;
  softHex: string;
  labelEn: string;
  labelHi: string;
}

export const RISK_BAND_STYLE: Record<RiskBand, BandStyle> = {
  RED: { hex: '#DC2626', softHex: '#FEE2E2', labelEn: 'High / Severe', labelHi: 'उच्च / अत्यधिक' },
  YELLOW: { hex: '#c08b57', softHex: '#f0efe6', labelEn: 'Moderate', labelHi: 'मध्यम' },
  GREEN: { hex: '#16834a', softHex: '#e8efe8', labelEn: 'Lower', labelHi: 'कम' },
  GREY: { hex: '#8A949B', softHex: '#EEF1F2', labelEn: 'Unknown / No data', labelHi: 'अज्ञात / डेटा नहीं' },
};

export function severityLabel(severity: RiskSeverity): { en: string; hi: string } {
  switch (severity) {
    case 'SEVERE':
      return { en: 'Severe', hi: 'अत्यधिक' };
    case 'HIGH':
      return { en: 'High', hi: 'उच्च' };
    case 'MODERATE':
      return { en: 'Moderate', hi: 'मध्यम' };
    case 'LOW':
      return { en: 'Low', hi: 'कम' };
    default:
      return { en: 'Unknown', hi: 'अज्ञात' };
  }
}

export function severityRank(severity: RiskSeverity): number {
  return RISK_SEVERITY_ORDER.indexOf(severity);
}

export interface ForecastHorizonMeta {
  id: ForecastHorizon;
  labelEn: string;
  labelHi: string;
  /** Index into the Open-Meteo daily array to sample, or null for "now". */
  dayIndex: number | null;
}

export const FORECAST_HORIZONS: ForecastHorizonMeta[] = [
  { id: 'NOW', labelEn: 'Today', labelHi: 'आज', dayIndex: 0 },
  { id: '24H', labelEn: '24 Hours', labelHi: '24 घंटे', dayIndex: 1 },
  { id: '48H', labelEn: '48 Hours', labelHi: '48 घंटे', dayIndex: 2 },
  { id: '72H', labelEn: '72 Hours', labelHi: '72 घंटे', dayIndex: 3 },
  { id: '7D', labelEn: '7 Days', labelHi: '7 दिन', dayIndex: null },
];

export const DATA_STATUS_LABEL: Record<DataStatus, { en: string; hi: string }> = {
  LIVE: { en: 'Live', hi: 'लाइव' },
  CACHED: { en: 'Cached', hi: 'कैश' },
  SIMULATED: { en: 'Simulated', hi: 'सिम्युलेटेड' },
  UNAVAILABLE: { en: 'Unavailable', hi: 'अनुपलब्ध' },
};

export const SOURCE_TYPE_LABEL: Record<SourceType, { en: string; hi: string }> = {
  FORECAST: { en: 'Forecast', hi: 'पूर्वानुमान' },
  OBSERVATION: { en: 'Observation', hi: 'अवलोकन' },
  SIMULATION: { en: 'Simulation', hi: 'सिम्युलेशन' },
  NONE: { en: 'No source', hi: 'स्रोत नहीं' },
};

/** Relative severity → risk score (0-100) used for ranking + stored assessments. */
export function severityToScore(severity: RiskSeverity): number {
  switch (severity) {
    case 'SEVERE':
      return 90;
    case 'HIGH':
      return 75;
    case 'MODERATE':
      return 50;
    case 'LOW':
      return 25;
    default:
      return 0;
  }
}

export function clampSeverity(value: RiskSeverity): RiskSeverity {
  return RISK_SEVERITY_ORDER.includes(value) ? value : 'UNKNOWN';
}
