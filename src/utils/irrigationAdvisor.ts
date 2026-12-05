import type { DailyForecastPoint, DrainageCondition } from './riskEngine';

/**
 * Smart Irrigation Intelligence (spec §11).
 *
 * Estimated crop water requirement follows the documented FAO-56 dual-step
 * simplification ETc = Kc × ET0, where ET0 is the daily reference
 * evapotranspiration reported by Open-Meteo (FAO-56 Penman-Monteith) and Kc is
 * the published crop coefficient for the crop and growth stage.
 *
 * Honesty constraints enforced here:
 * - ET0 is only used when the provider actually returned a finite value. When it
 *   is missing we return INSUFFICIENT_DATA instead of inventing a number.
 * - Modeled soil moisture is never described as a physical sensor reading. The
 *   farmer-reported field moisture is a separate, explicitly labelled input.
 * - Water volume uses the documented identity 1 mm over 1 ha = 10 m³.
 */

export type IrrigationStatus =
  | 'IRRIGATE_SOON'
  | 'CHECK_MOISTURE_FIRST'
  | 'POSTPONE'
  | 'INSPECT_DRAINAGE'
  | 'INSUFFICIENT_DATA';

export type FarmerMoistureReading = 'DRY' | 'MOIST' | 'WET' | 'UNKNOWN';

export interface CropCoefficientEntry {
  /** Matches a substring of `FarmRecord.cropType` (lower-cased). */
  match: string;
  labelEn: string;
  labelHi: string;
  kc: { initial: number; development: number; mid: number; late: number };
}

/**
 * Kc values are published FAO-56 style approximations for the mid-season peak,
 * grouped into the four standard growth stages. They are indicative planning
 * coefficients, not field-calibrated values.
 */
export const CROP_COEFFICIENTS: CropCoefficientEntry[] = [
  {
    match: 'paddy',
    labelEn: 'Paddy / Rice',
    labelHi: 'धान',
    kc: { initial: 1.05, development: 1.1, mid: 1.2, late: 0.9 },
  },
  {
    match: 'rice',
    labelEn: 'Paddy / Rice',
    labelHi: 'धान',
    kc: { initial: 1.05, development: 1.1, mid: 1.2, late: 0.9 },
  },
  {
    match: 'wheat',
    labelEn: 'Wheat',
    labelHi: 'गेहूं',
    kc: { initial: 0.4, development: 0.75, mid: 1.15, late: 0.4 },
  },
  {
    match: 'maize',
    labelEn: 'Maize',
    labelHi: 'मक्का',
    kc: { initial: 0.3, development: 0.7, mid: 1.2, late: 0.5 },
  },
  {
    match: 'mustard',
    labelEn: 'Mustard',
    labelHi: 'सरसों',
    kc: { initial: 0.35, development: 0.7, mid: 1.1, late: 0.35 },
  },
  {
    match: 'gram',
    labelEn: 'Chickpea / Pulse',
    labelHi: 'चना / दलहन',
    kc: { initial: 0.4, development: 0.7, mid: 1.1, late: 0.3 },
  },
  {
    match: 'lentil',
    labelEn: 'Lentil / Pulse',
    labelHi: 'मसूर / दलहन',
    kc: { initial: 0.4, development: 0.7, mid: 1.1, late: 0.3 },
  },
  {
    match: 'potato',
    labelEn: 'Potato',
    labelHi: 'आलू',
    kc: { initial: 0.5, development: 0.8, mid: 1.15, late: 0.75 },
  },
  {
    match: 'vegetable',
    labelEn: 'Vegetables',
    labelHi: 'सब्ज़ियाँ',
    kc: { initial: 0.6, development: 0.8, mid: 1.05, late: 0.9 },
  },
  {
    match: 'sugarcane',
    labelEn: 'Sugarcane',
    labelHi: 'गन्ना',
    kc: { initial: 0.4, development: 0.85, mid: 1.25, late: 0.75 },
  },
];

export const DEFAULT_CROP_COEFFICIENT: CropCoefficientEntry = {
  match: 'default',
  labelEn: 'Generic field crop',
  labelHi: 'सामान्य फसल',
  kc: { initial: 0.5, development: 0.8, mid: 1.1, late: 0.6 },
};

export type GrowthStageGroup = 'initial' | 'development' | 'mid' | 'late';

/**
 * Infer the standard growth-stage group from the farmer-recorded stage label.
 * The label is free text, so this is a best-effort keyword mapping and the
 * chosen group is always disclosed in the UI.
 */
export function inferGrowthStageGroup(cropStage: string): GrowthStageGroup {
  const s = (cropStage || '').toLowerCase();
  if (/harvest|maturity|ripening|drying|दाने|कटाई|पक/.test(s)) return 'late';
  if (/flower|panicle|grain fill|boll|tuber|flowering|फूल|गभोट/.test(s)) return 'mid';
  if (/tiller|branch|jointing|stem|vegetative|वृद्धि|कल्ले/.test(s)) return 'development';
  if (/sow|germinat|nursery|establish|बुवाई|अंकुर/.test(s)) return 'initial';
  return 'mid';
}

export function resolveCropCoefficient(cropType: string): CropCoefficientEntry {
  const c = (cropType || '').toLowerCase();
  return CROP_COEFFICIENTS.find((entry) => c.includes(entry.match)) || DEFAULT_CROP_COEFFICIENT;
}

export interface IrrigationAdviceInput {
  cropType: string;
  cropStage: string;
  areaHectares: number;
  drainageCondition: DrainageCondition;
  irrigationMethod: string;
  /** Daily ET0 (mm/day) from the weather provider. Undefined => insufficient data. */
  et0Mm?: number | null;
  /** Forecast used to estimate effective rainfall over the coming days. */
  dailyForecast?: DailyForecastPoint[];
  /** Farmer-reported field moisture, kept separate from modeled moisture. */
  farmerMoisture?: FarmerMoistureReading;
  /** Which provider the ET0 value came from, for the source label. */
  et0Source?: string;
}

export interface IrrigationAdviceResult {
  status: IrrigationStatus;
  /** Kc used, or null when the calculation could not run. */
  cropCoefficient: number | null;
  cropCoefficientLabel: { en: string; hi: string } | null;
  stageGroup: GrowthStageGroup;
  /** Crop water requirement ETc = Kc × ET0, in mm/day. Null when unavailable. */
  etcMmPerDay: number | null;
  et0MmPerDay: number | null;
  /** Effective rainfall assumed over the next 3 days (mm). */
  effectiveRainMm: number | null;
  /** ETc minus effective rainfall, floored at 0 (mm/day). */
  netRequirementMmPerDay: number | null;
  /** Net irrigation volume for the whole plot, m³ (1 mm over 1 ha = 10 m³). */
  netVolumeM3: number | null;
  rainNext3dMm: number;
  headlineEn: string;
  headlineHi: string;
  actionsEn: string[];
  actionsHi: string[];
  missingInfo: string[];
  confidenceEn: string;
  confidenceHi: string;
  dataSources: string[];
  disclaimerEn: string;
  disclaimerHi: string;
}

const RAIN_LOOKAHEAD_DAYS = 3;
/** Fraction of forecast rainfall assumed to reach the root zone (documented assumption). */
const EFFECTIVE_RAIN_FRACTION = 0.8;

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function computeIrrigationAdvice(input: IrrigationAdviceInput): IrrigationAdviceResult {
  const stageGroup = inferGrowthStageGroup(input.cropStage);
  const kcEntry = resolveCropCoefficient(input.cropType);
  const kc = kcEntry.kc[stageGroup];

  const days = (input.dailyForecast ?? []).slice(0, RAIN_LOOKAHEAD_DAYS);
  const rainNext3dMm = Number(
    days.reduce((sum, d) => sum + (finite(d.rainfallMm) ? d.rainfallMm : 0), 0).toFixed(1)
  );

  const et0 = finite(input.et0Mm) && input.et0Mm > 0 ? input.et0Mm : null;

  const dataSources: string[] = [];
  if (et0 !== null) dataSources.push(input.et0Source || 'Open-Meteo ET0 (FAO-56)');
  if (days.length > 0) dataSources.push('Open-Meteo precipitation forecast');

  const missingInfo: string[] = [];
  if (et0 === null) {
    missingInfo.push('Reference evapotranspiration (ET0) — provider did not return a usable value.');
  }
  if (!input.farmerMoisture || input.farmerMoisture === 'UNKNOWN') {
    missingInfo.push('Farmer-reported field moisture at root-zone depth.');
  }
  if (days.length === 0) {
    missingInfo.push('Rainfall forecast for the next 3 days.');
  }
  if (!input.cropType) {
    missingInfo.push('Crop type on this parcel.');
  }

  const disclaimerEn =
    'Guidance only. ETc = Kc × ET0 is an FAO-56 planning estimate built from a modeled forecast, not a soil-moisture sensor reading. Always confirm by feeling the soil before irrigating.';
  const disclaimerHi =
    'यह केवल मार्गदर्शन है। ETc = Kc × ET0 एक FAO-56 आधारित योजना अनुमान है जो पूर्वानुमानित डेटा से बना है, यह मिट्टी की नमी का सेंसर माप नहीं है। सिंचाई से पहले मिट्टी हाथ से जांचें।';

  if (et0 === null) {
    return {
      status: 'INSUFFICIENT_DATA',
      cropCoefficient: null,
      cropCoefficientLabel: { en: kcEntry.labelEn, hi: kcEntry.labelHi },
      stageGroup,
      etcMmPerDay: null,
      et0MmPerDay: null,
      effectiveRainMm: null,
      netRequirementMmPerDay: null,
      netVolumeM3: null,
      rainNext3dMm,
      headlineEn: 'Insufficient information for a reliable irrigation decision.',
      headlineHi: 'भरोसेमंद सिंचाई निर्णय के लिए पर्याप्त जानकारी नहीं है।',
      actionsEn: [
        'Check field moisture by hand at root depth before any irrigation.',
        'Retry once the weather provider returns ET0 for this location.',
      ],
      actionsHi: [
        'सिंचाई से पहले जड़ की गहराई पर मिट्टी की नमी हाथ से जांचें।',
        'मौसम सेवा से ET0 डेटा मिलने पर दोबारा प्रयास करें।',
      ],
      missingInfo,
      confidenceEn: 'Low — the water-balance inputs are incomplete, so no volume is shown.',
      confidenceHi: 'कम — जल-संतुलन के आधार अपूर्ण हैं, इसलिए कोई मात्रा नहीं दिखाई गई।',
      dataSources,
      disclaimerEn,
      disclaimerHi,
    };
  }

  const etcMmPerDay = Number((kc * et0).toFixed(2));
  const effectiveRainMm = Number((rainNext3dMm * EFFECTIVE_RAIN_FRACTION).toFixed(1));
  const rainPerDay = Number((effectiveRainMm / RAIN_LOOKAHEAD_DAYS).toFixed(2));
  const netRequirementMmPerDay = Number(Math.max(0, etcMmPerDay - rainPerDay).toFixed(2));
  const netVolumeM3 = Number((netRequirementMmPerDay * input.areaHectares * 10).toFixed(0));

  const kcLabel = {
    en: `${kcEntry.labelEn} · ${stageGroup} stage · Kc ${kc}`,
    hi: `${kcEntry.labelHi} · ${stageGroup === 'initial' ? 'प्रारंभिक' : stageGroup === 'development' ? 'विकास' : stageGroup === 'mid' ? 'मध्य' : 'अंतिम'} अवस्था · Kc ${kc}`,
  };

  const areaHa = finite(input.areaHectares) && input.areaHectares > 0 ? input.areaHectares : 0;
  const volumeLineEn =
    areaHa > 0 && netVolumeM3 !== null
      ? `For ${areaHa} ha, that is roughly ${netVolumeM3} m³ of water (${netRequirementMmPerDay} mm × ${areaHa} ha × 10).`
      : 'Add the parcel area to convert the depth into a water volume.';
  const volumeLineHi =
    areaHa > 0 && netVolumeM3 !== null
      ? `${areaHa} हेक्टेयर के लिए लगभग ${netVolumeM3} घन मीटर पानी चाहिए (${netRequirementMmPerDay} मिमी × ${areaHa} हे. × 10)।`
      : 'पानी की मात्रा निकालने के लिए प्लॉट का क्षेत्रफल जोड़ें।';

  const baseActionsEn: string[] = [
    `Estimated crop water use (ETc = Kc × ET0) is about ${etcMmPerDay} mm/day.`,
    `Forecast rain over the next ${RAIN_LOOKAHEAD_DAYS} days is about ${rainNext3dMm} mm; assuming ${Math.round(
      EFFECTIVE_RAIN_FRACTION * 100
    )}% reaches the root zone, net demand is about ${netRequirementMmPerDay} mm/day.`,
    volumeLineEn,
  ];
  const baseActionsHi: string[] = [
    `अनुमानित फसल जल-उपयोग (ETc = Kc × ET0) लगभग ${etcMmPerDay} मिमी/दिन है।`,
    `अगले ${RAIN_LOOKAHEAD_DAYS} दिनों में लगभग ${rainNext3dMm} मिमी वर्षा का अनुमान है; ${Math.round(
      EFFECTIVE_RAIN_FRACTION * 100
    )}% जड़ तक पहुंचने पर शुद्ध मांग लगभग ${netRequirementMmPerDay} मिमी/दिन है।`,
    volumeLineHi,
  ];

  const poorDrainage = input.drainageCondition === 'POOR';
  const heavyRainAhead = rainNext3dMm >= 20;

  if (poorDrainage && heavyRainAhead) {
    return {
      status: 'INSPECT_DRAINAGE',
      cropCoefficient: kc,
      cropCoefficientLabel: kcLabel,
      stageGroup,
      etcMmPerDay,
      et0MmPerDay: et0,
      effectiveRainMm,
      netRequirementMmPerDay,
      netVolumeM3,
      rainNext3dMm,
      headlineEn: 'Inspect waterlogging and drainage before irrigating.',
      headlineHi: 'सिंचाई से पहले जलभराव और निकासी की जांच करें।',
      actionsEn: [
        ...baseActionsEn,
        `Poor drainage with about ${rainNext3dMm} mm of rain forecast: clear bund outlets and hold off irrigation until the field drains.`,
      ],
      actionsHi: [
        ...baseActionsHi,
        `खराब निकासी और लगभग ${rainNext3dMm} मिमी वर्षा का अनुमान: मेड़ के निकास को साफ करें और खेत सूखने तक सिंचाई रोकें।`,
      ],
      missingInfo,
      confidenceEn: 'Moderate — the drainage and rainfall signals agree.',
      confidenceHi: 'मध्यम — निकासी और वर्षा के संकेत मेल खाते हैं।',
      dataSources,
      disclaimerEn,
      disclaimerHi,
    };
  }

  if (netRequirementMmPerDay <= 0) {
    return {
      status: 'POSTPONE',
      cropCoefficient: kc,
      cropCoefficientLabel: kcLabel,
      stageGroup,
      etcMmPerDay,
      et0MmPerDay: et0,
      effectiveRainMm,
      netRequirementMmPerDay,
      netVolumeM3,
      rainNext3dMm,
      headlineEn: 'Postpone irrigation — forecast rain is expected to cover the crop demand.',
      headlineHi: 'सिंचाई टालें — अनुमानित वर्षा फसल की जरूरत पूरी करने की संभावना है।',
      actionsEn: [
        ...baseActionsEn,
        'Re-check the forecast in 48 hours; if rain does not arrive, reassess before watering.',
      ],
      actionsHi: [
        ...baseActionsHi,
        '48 घंटे बाद पूर्वानुमान दोबारा देखें; वर्षा न हो तो पानी देने से पहले पुनः आंकलन करें।',
      ],
      missingInfo,
      confidenceEn: 'Moderate — based on forecast rainfall and modeled ET0.',
      confidenceHi: 'मध्यम — पूर्वानुमानित वर्षा और मॉडल ET0 पर आधारित।',
      dataSources,
      disclaimerEn,
      disclaimerHi,
    };
  }

  if (input.farmerMoisture === 'WET') {
    return {
      status: 'POSTPONE',
      cropCoefficient: kc,
      cropCoefficientLabel: kcLabel,
      stageGroup,
      etcMmPerDay,
      et0MmPerDay: et0,
      effectiveRainMm,
      netRequirementMmPerDay,
      netVolumeM3,
      rainNext3dMm,
      headlineEn: 'Postpone irrigation — you reported the field is already wet.',
      headlineHi: 'सिंचाई टालें — आपने बताया कि खेत में पर्याप्त नमी है।',
      actionsEn: [...baseActionsEn, 'Re-check moisture in 2 days before irrigating.'],
      actionsHi: [...baseActionsHi, 'सिंचाई से पहले 2 दिन बाद नमी दोबारा जांचें।'],
      missingInfo,
      confidenceEn: 'Moderate — the farmer-reported field condition takes priority over the model.',
      confidenceHi: 'मध्यम — किसान द्वारा बताई खेत की स्थिति को मॉडल से अधिक महत्व दिया गया है।',
      dataSources,
      disclaimerEn,
      disclaimerHi,
    };
  }

  if (input.farmerMoisture === 'DRY') {
    return {
      status: 'IRRIGATE_SOON',
      cropCoefficient: kc,
      cropCoefficientLabel: kcLabel,
      stageGroup,
      etcMmPerDay,
      et0MmPerDay: et0,
      effectiveRainMm,
      netRequirementMmPerDay,
      netVolumeM3,
      rainNext3dMm,
      headlineEn: 'Irrigate soon — you reported dry soil and crop demand is positive.',
      headlineHi: 'जल्द सिंचाई करें — आपने सूखी मिट्टी बताई और फसल की मांग धनात्मक है।',
      actionsEn: [...baseActionsEn, 'Irrigate in the early morning or evening to reduce evaporation loss.'],
      actionsHi: [...baseActionsHi, 'वाष्पीकरण कम करने के लिए सुबह या शाम को सिंचाई करें।'],
      missingInfo,
      confidenceEn: 'Moderate — farmer observation plus modeled ET0 both point to irrigation.',
      confidenceHi: 'मध्यम — किसान का अवलोकन और मॉडल ET0 दोनों सिंचाई की ओर इशारा करते हैं।',
      dataSources,
      disclaimerEn,
      disclaimerHi,
    };
  }

  return {
    status: 'CHECK_MOISTURE_FIRST',
    cropCoefficient: kc,
    cropCoefficientLabel: kcLabel,
    stageGroup,
    etcMmPerDay,
    et0MmPerDay: et0,
    effectiveRainMm,
    netRequirementMmPerDay,
    netVolumeM3,
    rainNext3dMm,
    headlineEn: 'Check field moisture by hand, then irrigate if the root zone feels dry.',
    headlineHi: 'पहले हाथ से मिट्टी की नमी जांचें, जड़ क्षेत्र सूखा लगे तो सिंचाई करें।',
    actionsEn: [
      ...baseActionsEn,
      'Dig about 15 cm and squeeze the soil; irrigate only if it crumbles without holding shape.',
    ],
    actionsHi: [
      ...baseActionsHi,
      'लगभग 15 सेमी गहराई तक मिट्टी निकालकर दबाएं; गोला न बने तो ही सिंचाई करें।',
    ],
    missingInfo,
    confidenceEn: 'Moderate — modeled demand is positive but field moisture is unconfirmed.',
    confidenceHi: 'मध्यम — मॉडल मांग धनात्मक है पर खेत की नमी की पुष्टि नहीं हुई।',
    dataSources,
    disclaimerEn,
    disclaimerHi,
  };
}

export interface IrrigationLogEntry {
  id: string;
  farmId: string;
  loggedAt: string;
  volumeM3: number | null;
  noteEn: string;
  noteHi: string;
}

/** Map an irrigation status onto a UI risk band. */
export function irrigationStatusTone(status: IrrigationStatus): 'low' | 'moderate' | 'high' | 'unknown' {
  switch (status) {
    case 'IRRIGATE_SOON':
      return 'moderate';
    case 'INSPECT_DRAINAGE':
      return 'high';
    case 'POSTPONE':
      return 'low';
    case 'CHECK_MOISTURE_FIRST':
      return 'moderate';
    default:
      return 'unknown';
  }
}
