import type { DailyForecastPoint, DrainageCondition } from './riskEngine';
import { detectCommodity, type MandiRecord } from './mandiAdvisor';

export type IndianCropSeason = 'RABI' | 'KHARIF' | 'ZAID';

export type SoilTypeOption =
  | 'Alluvial Loam'
  | 'Clay Loam'
  | 'Black Cotton (Regur)'
  | 'Sandy Loam'
  | 'Red & Laterite'
  | 'Saline / Alkaline';

export const SOIL_TYPE_OPTIONS: Array<{
  value: SoilTypeOption;
  labelEn: string;
  labelHi: string;
}> = [
  { value: 'Alluvial Loam', labelEn: 'Alluvial Loam (Domat)', labelHi: 'जलोढ़ दोमट मिट्टी' },
  { value: 'Clay Loam', labelEn: 'Clay Loam (Chikni Domat)', labelHi: 'चिकनी दोमट मिट्टी' },
  { value: 'Black Cotton (Regur)', labelEn: 'Black Cotton / Regur (Kali)', labelHi: 'काली / रेगुर मिट्टी' },
  { value: 'Sandy Loam', labelEn: 'Sandy Loam (Balui Domat)', labelHi: 'बलुई दोमट मिट्टी' },
  { value: 'Red & Laterite', labelEn: 'Red / Laterite Soil (Lal)', labelHi: 'लाल / लैटेराइट मिट्टी' },
  { value: 'Saline / Alkaline', labelEn: 'Saline / Alkaline (Usar)', labelHi: 'लवणीय / ऊसर मिट्टी' },
];

export type LandAreaUnit = 'HECTARE' | 'ACRE' | 'BIGHA_STANDARD' | 'KATHA_BIHAR' | 'DECIMAL';

export const LAND_AREA_UNITS: Array<{
  value: LandAreaUnit;
  labelEn: string;
  labelHi: string;
  hectaresPerUnit: number;
}> = [
  { value: 'HECTARE', labelEn: 'Hectare (ha)', labelHi: 'हेक्टेयर (ha)', hectaresPerUnit: 1 },
  { value: 'ACRE', labelEn: 'Acre (एकड़)', labelHi: 'एकड़ (Acre)', hectaresPerUnit: 0.404686 },
  { value: 'BIGHA_STANDARD', labelEn: 'Bigha (~0.25 ha / Pakka)', labelHi: 'बीघा (~0.25 हेक्टेयर)', hectaresPerUnit: 0.2529 },
  { value: 'KATHA_BIHAR', labelEn: 'Katha — Bihar (1/20 Bigha)', labelHi: 'कट्ठा — बिहार (1/20 बीघा)', hectaresPerUnit: 0.0126 },
  { value: 'DECIMAL', labelEn: 'Decimal / Dismil (1/100 Acre)', labelHi: 'डेसिमल (1/100 एकड़)', hectaresPerUnit: 0.0040469 },
];

export function convertAreaToHectares(value: number, unit: LandAreaUnit): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const spec = LAND_AREA_UNITS.find((u) => u.value === unit) || LAND_AREA_UNITS[0];
  return Number((value * spec.hectaresPerUnit).toFixed(2));
}

export function detectIndianCropSeason(date: Date = new Date()): {
  season: IndianCropSeason;
  labelEn: string;
  labelHi: string;
  windowEn: string;
  windowHi: string;
} {
  const month = date.getMonth() + 1; // 1-12
  if (month >= 10 || month <= 2) {
    return {
      season: 'RABI',
      labelEn: 'Rabi Season (Winter Crop)',
      labelHi: 'रबी मौसम (शरद ऋतु फसल)',
      windowEn: 'Oct – Mar',
      windowHi: 'अक्टूबर – मार्च',
    };
  }
  if (month >= 6 && month <= 9) {
    return {
      season: 'KHARIF',
      labelEn: 'Kharif Season (Monsoon Crop)',
      labelHi: 'ख़रीफ़ मौसम (मानसून फसल)',
      windowEn: 'Jun – Oct',
      windowHi: 'जून – अक्टूबर',
    };
  }
  return {
    season: 'ZAID',
    labelEn: 'Zaid Season (Summer Crop)',
    labelHi: 'जायद मौसम (गर्मी फसल)',
    windowEn: 'Mar – Jun',
    windowHi: 'मार्च – जून',
  };
}

interface CropAgronomyProfile {
  cropType: string;
  nameEn: string;
  nameHi: string;
  seasons: IndianCropSeason[];
  idealMinTempC: number;
  idealMaxTempC: number;
  preferredSoils: SoilTypeOption[];
  toleratesPoorDrainage: boolean;
  needsIrrigation: boolean;
  seedRateKgPerHa: number;
  expectedYieldQPerHa: number;
  suggestedPricePerQ: number;
  durationDays: string;
  sowingWindowEn: string;
  sowingWindowHi: string;
  tipEn: string;
  tipHi: string;
}

const CROP_PROFILES: CropAgronomyProfile[] = [
  {
    cropType: 'Wheat',
    nameEn: 'Wheat (HD-2967 / DBW-187)',
    nameHi: 'गेहूँ (HD-2967 / DBW-187)',
    seasons: ['RABI'],
    idealMinTempC: 10,
    idealMaxTempC: 27,
    preferredSoils: ['Alluvial Loam', 'Clay Loam', 'Black Cotton (Regur)'],
    toleratesPoorDrainage: false,
    needsIrrigation: true,
    seedRateKgPerHa: 100,
    expectedYieldQPerHa: 45,
    suggestedPricePerQ: 2425,
    durationDays: '120–135 days',
    sowingWindowEn: 'Nov – mid Dec',
    sowingWindowHi: 'नवंबर – मध्य दिसंबर',
    tipEn: 'Give Crown Root Initiation irrigation 21 days after sowing; maintain well-drained seedbed.',
    tipHi: 'बुवाई के 21 दिन बाद (ताज जड़ निकलने पर) पहली सिंचाई करें और खेत में पानी जमा न होने दें।',
  },
  {
    cropType: 'Mustard',
    nameEn: 'Mustard (Pusa Bold / RH-749)',
    nameHi: 'सरसों (पूसा बोल्ड / RH-749)',
    seasons: ['RABI'],
    idealMinTempC: 12,
    idealMaxTempC: 28,
    preferredSoils: ['Alluvial Loam', 'Sandy Loam', 'Saline / Alkaline'],
    toleratesPoorDrainage: false,
    needsIrrigation: false,
    seedRateKgPerHa: 5,
    expectedYieldQPerHa: 19,
    suggestedPricePerQ: 5950,
    durationDays: '110–125 days',
    sowingWindowEn: 'Oct – Nov',
    sowingWindowHi: 'अक्टूबर – नवंबर',
    tipEn: 'Low water requirement (~2 irrigations); ideal for plots with limited borewell/rainfed access.',
    tipHi: 'कम सिंचाई (सिर्फ 1–2 पानी) में बढ़िया पैदावार देती है; सीमित पानी वाले खेतों के लिए उत्तम।',
  },
  {
    cropType: 'Gram (Chickpea)',
    nameEn: 'Gram / Chickpea (Chana)',
    nameHi: 'चना (देसी / काबुली)',
    seasons: ['RABI'],
    idealMinTempC: 13,
    idealMaxTempC: 28,
    preferredSoils: ['Sandy Loam', 'Black Cotton (Regur)', 'Alluvial Loam', 'Red & Laterite'],
    toleratesPoorDrainage: false,
    needsIrrigation: false,
    seedRateKgPerHa: 75,
    expectedYieldQPerHa: 18,
    suggestedPricePerQ: 5650,
    durationDays: '115–130 days',
    sowingWindowEn: 'Oct – Nov',
    sowingWindowHi: 'अक्टूबर – नवंबर',
    tipEn: 'Pulse crop fixes atmospheric nitrogen in soil; avoid water stagnation at all stages.',
    tipHi: 'दलहनी फसल मिट्टी में नाइट्रोजन बढ़ाती है; जलभराव से बचाव ज़रूरी है।',
  },
  {
    cropType: 'Potato',
    nameEn: 'Potato (Kufri Jyoti / Pukhraj)',
    nameHi: 'आलू (कुफरी ज्योति / पुखराज)',
    seasons: ['RABI'],
    idealMinTempC: 11,
    idealMaxTempC: 25,
    preferredSoils: ['Sandy Loam', 'Alluvial Loam'],
    toleratesPoorDrainage: false,
    needsIrrigation: true,
    seedRateKgPerHa: 2200,
    expectedYieldQPerHa: 240,
    suggestedPricePerQ: 1100,
    durationDays: '85–105 days',
    sowingWindowEn: 'Oct – Nov',
    sowingWindowHi: 'अक्टूबर – नवंबर',
    tipEn: 'Plant on well-drained ridges (मेड़ विधि) and protect against late blight during high morning dew.',
    tipHi: 'मेड़ (रिज) बनाकर बुवाई करें और कोहरे व नमी में झुलसा रोग की नियमित निगरानी रखें।',
  },
  {
    cropType: 'Onion',
    nameEn: 'Rabi Onion (N-53 / Bhima Super)',
    nameHi: 'प्याज़ (रबी / भीमा सुपर)',
    seasons: ['RABI', 'KHARIF'],
    idealMinTempC: 13,
    idealMaxTempC: 30,
    preferredSoils: ['Sandy Loam', 'Alluvial Loam', 'Red & Laterite'],
    toleratesPoorDrainage: false,
    needsIrrigation: true,
    seedRateKgPerHa: 9,
    expectedYieldQPerHa: 210,
    suggestedPricePerQ: 1800,
    durationDays: '110–130 days',
    sowingWindowEn: 'Nov – Jan (Rabi) / Jul – Aug',
    sowingWindowHi: 'नवंबर – जनवरी / जुलाई – अगस्त',
    tipEn: 'Raised-bed transplanting with drip or light furrow irrigation gives uniform bulb size.',
    tipHi: 'उठी हुई क्यारी (रेज़्ड बेड) पर रोपाई और हल्की सिंचाई से कंद का आकार एक समान रहता है।',
  },
  {
    cropType: 'Paddy (Rice)',
    nameEn: 'Paddy / Rice (Swarna Sub-1 / MTU-7029)',
    nameHi: 'धान (स्वर्णा सब-1 / MTU-7029)',
    seasons: ['KHARIF'],
    idealMinTempC: 22,
    idealMaxTempC: 35,
    preferredSoils: ['Clay Loam', 'Alluvial Loam', 'Saline / Alkaline'],
    toleratesPoorDrainage: true,
    needsIrrigation: true,
    seedRateKgPerHa: 35,
    expectedYieldQPerHa: 48,
    suggestedPricePerQ: 2320,
    durationDays: '125–145 days',
    sowingWindowEn: 'Jun – Aug (Transplanting)',
    sowingWindowHi: 'जून – अगस्त (रोपाई)',
    tipEn: 'Best suited for moisture-retaining clay loam & low-lying plots; use Swarna Sub-1 where flood risk exists.',
    tipHi: 'नमी रोकने वाली चिकनी दोमट और निचले खेतों के लिए उपयुक्त; जलभराव वाले प्लॉट में स्वर्णा सब-1 चुनें।',
  },
  {
    cropType: 'Maize',
    nameEn: 'Maize (Rabi / Kharif Hybrid)',
    nameHi: 'मक्का (रबी / ख़रीफ़ संकर)',
    seasons: ['RABI', 'KHARIF', 'ZAID'],
    idealMinTempC: 16,
    idealMaxTempC: 32,
    preferredSoils: ['Alluvial Loam', 'Sandy Loam', 'Red & Laterite', 'Black Cotton (Regur)'],
    toleratesPoorDrainage: false,
    needsIrrigation: true,
    seedRateKgPerHa: 20,
    expectedYieldQPerHa: 55,
    suggestedPricePerQ: 2225,
    durationDays: '105–125 days',
    sowingWindowEn: 'Year-round (Nov or Jun)',
    sowingWindowHi: 'नवंबर (रबी) या जून (ख़रीफ़)',
    tipEn: 'Sensitive to waterlogging; sow on ridges if heavy rain is forecast or drainage is poor.',
    tipHi: 'मक्का जलभराव के प्रति संवेदनशील है; मेड़ पर बुवाई करने से जड़ गलन से बचाव होता है।',
  },
  {
    cropType: 'Soybean',
    nameEn: 'Soybean (JS-335 / JS-20-29)',
    nameHi: 'सोयाबीन (JS-335 / JS-20-29)',
    seasons: ['KHARIF'],
    idealMinTempC: 22,
    idealMaxTempC: 33,
    preferredSoils: ['Black Cotton (Regur)', 'Clay Loam', 'Alluvial Loam'],
    toleratesPoorDrainage: false,
    needsIrrigation: false,
    seedRateKgPerHa: 75,
    expectedYieldQPerHa: 22,
    suggestedPricePerQ: 4892,
    durationDays: '95–105 days',
    sowingWindowEn: 'Mid Jun – Jul',
    sowingWindowHi: 'मध्य जून – जुलाई',
    tipEn: 'Performs best in black cotton & fertile loam soils with broad-bed furrow drainage.',
    tipHi: 'काली और दोमट मिट्टी में बीबीएफ (चौड़ी मेड़-नाली) विधि से अच्छी उपज मिलती है।',
  },
  {
    cropType: 'Sugarcane',
    nameEn: 'Sugarcane (Co-0238 / Trench)',
    nameHi: 'गन्ना (Co-0238 / ट्रेंच विधि)',
    seasons: ['RABI', 'ZAID', 'KHARIF'],
    idealMinTempC: 18,
    idealMaxTempC: 35,
    preferredSoils: ['Alluvial Loam', 'Clay Loam', 'Black Cotton (Regur)'],
    toleratesPoorDrainage: true,
    needsIrrigation: true,
    seedRateKgPerHa: 5500,
    expectedYieldQPerHa: 750,
    suggestedPricePerQ: 340,
    durationDays: '10–12 months',
    sowingWindowEn: 'Oct–Nov (Autumn) / Feb–Mar (Spring)',
    sowingWindowHi: 'अक्टूबर–नवंबर / फरवरी–मार्च',
    tipEn: 'Long-duration cash crop suitable when reliable canal or borewell irrigation is available.',
    tipHi: 'नहर या बोरवेल सिंचाई वाले बड़े खेतों में ट्रेंच विधि से बुवाई अधिक लाभदायक है।',
  },
];

export interface SowingRecommendationItem {
  cropType: string;
  nameEn: string;
  nameHi: string;
  fitScore: number;
  seedRateKgPerHa: number;
  expectedYieldQPerHa: number;
  suggestedPricePerQ: number;
  durationDays: string;
  sowingWindowEn: string;
  sowingWindowHi: string;
  reasonsEn: string[];
  reasonsHi: string[];
  cautionEn: string | null;
  cautionHi: string | null;
  tipEn: string;
  tipHi: string;
  /**
   * Spec §9 — Market-Aware Crop Planning: verified mandi context for this crop.
   * Informational only. It NEVER changes fitScore or the ranking.
   */
  market: CropMarketOutlook;
}

/** One verified AGMARKNET signal surfaced to the planner. */
export interface MarketOutlookInput {
  commodity: string;
  modalPricePerQuintal: number;
  market: string;
  reportingDate: string;
}

export interface CropMarketOutlook {
  available: boolean;
  modalPricePerQuintal?: number;
  market?: string;
  reportingDate?: string;
  noteEn: string;
  noteHi: string;
}

/**
 * Collapse raw AGMARKNET records into one compact signal per commodity
 * (latest reporting date, then highest modal price). Never invents a value:
 * a commodity with no verified record simply yields no signal.
 */
export function buildMarketOutlook(records: MandiRecord[]): MarketOutlookInput[] {
  const best = new Map<string, MandiRecord>();
  for (const r of records) {
    if (!r || !Number.isFinite(r.modalPrice) || r.modalPrice <= 0) continue;
    const term = detectCommodity(r.commodity) ?? (r.commodity || '').toLowerCase().trim();
    if (!term) continue;
    const existing = best.get(term);
    if (
      !existing ||
      r.arrivalDate > existing.arrivalDate ||
      (r.arrivalDate === existing.arrivalDate && r.modalPrice > existing.modalPrice)
    ) {
      best.set(term, r);
    }
  }
  return Array.from(best.entries()).map(([term, r]) => ({
    commodity: term,
    modalPricePerQuintal: r.modalPrice,
    market: r.market,
    reportingDate: r.arrivalDate,
  }));
}

/**
 * Spec §10 — "Do not display unsupported 95% or 99% suitability claims."
 * The numeric fitScore is a rule-based ranking value kept for internal use
 * (sorting, thresholds). What the farmer ever sees is a qualitative band, never
 * a fabricated precision percentage.
 */
export type FitBand = 'strong' | 'good' | 'fair' | 'possible';

export function describeFitBand(fitScore: number): { band: FitBand; labelEn: string; labelHi: string } {
  if (fitScore >= 80) return { band: 'strong', labelEn: 'Strong match for these conditions', labelHi: 'इन परिस्थितियों में अच्छी अनुकूलता' };
  if (fitScore >= 65) return { band: 'good', labelEn: 'Good match for these conditions', labelHi: 'इन परिस्थितियों में उपयुक्त' };
  if (fitScore >= 50) return { band: 'fair', labelEn: 'Fair match, check cautions', labelHi: 'सामान्य अनुकूलता, सावधानियाँ देखें' };
  return { band: 'possible', labelEn: 'Possible match, verify locally', labelHi: 'संभावित, स्थानीय रूप से पुष्टि करें' };
}

export interface SowingPlanResult {
  season: IndianCropSeason;
  seasonLabelEn: string;
  seasonLabelHi: string;
  seasonWindowEn: string;
  seasonWindowHi: string;
  avgTempC: number;
  totalRain7dMm: number;
  soilType: string;
  recommendations: SowingRecommendationItem[];
  /** Spec §9 — whether verified mandi context was available for this plan. */
  marketContextAvailable: boolean;
  disclaimerEn: string;
  disclaimerHi: string;
  /** Spec §9 — assumptions & uncertainty around any market number shown. */
  marketAssumptionEn: string;
  marketAssumptionHi: string;
}

export interface SowingAdvisorInput {
  soilType?: string;
  drainageCondition: DrainageCondition;
  irrigationMethod: string;
  currentTempC?: number;
  dailyForecast?: DailyForecastPoint[];
  referenceDate?: Date;
  /** Spec §9 — verified mandi signals. Absent/empty ⇒ no market context is shown. */
  marketOutlook?: MarketOutlookInput[];
}

/** Canonical search term for a planner crop name (keeps both sides comparable). */
function cropTerm(cropType: string): string {
  return detectCommodity(cropType) ?? (cropType || '').toLowerCase().trim();
}

/**
 * Spec §9 — explainable, uncertainty-aware market context for one crop.
 * Purely descriptive: it reports a verified AGMARKNET number if one exists and
 * otherwise states plainly that no verified price is available. It never
 * changes the agronomic ranking and never labels a current rate as a harvest price.
 */
function buildCropMarketOutlook(
  crop: CropAgronomyProfile,
  signal: MarketOutlookInput | undefined,
): CropMarketOutlook {
  if (!signal || !Number.isFinite(signal.modalPricePerQuintal) || signal.modalPricePerQuintal <= 0) {
    return {
      available: false,
      noteEn:
        'No verified AGMARKNET price is available for this crop right now. The ranking above is agronomic only and no price is assumed.',
      noteHi:
        'इस फसल का पुष्ट AGMARKNET भाव अभी उपलब्ध नहीं है। ऊपर की रैंकिंग केवल कृषि-वैज्ञानिक आधार पर है और कोई भाव अनुमान नहीं लगाया गया।',
    };
  }

  const price = Math.round(signal.modalPricePerQuintal);
  const ref = crop.suggestedPricePerQ;
  const delta = Math.round(((price - ref) / ref) * 100);
  const directionEn = delta >= 0 ? 'above' : 'below';
  const directionHi = delta >= 0 ? 'अधिक' : 'कम';

  return {
    available: true,
    modalPricePerQuintal: price,
    market: signal.market,
    reportingDate: signal.reportingDate,
    noteEn: `Verified AGMARKNET modal price ₹${price}/quintal at ${signal.market} (reported ${signal.reportingDate}) — ${Math.abs(delta)}% ${directionEn} our planning reference of ₹${ref}/quintal. This is a current wholesale rate, not a guaranteed price at your harvest.`,
    noteHi: `AGMARKNET के अनुसार ${signal.market} में पुष्ट मॉडल भाव ₹${price}/क्विंटल (${signal.reportingDate} को दर्ज) — योजना संदर्भ ₹${ref}/क्विंटल से ${Math.abs(delta)}% ${directionHi}। यह वर्तमान थोक भाव है, आपकी कटाई के समय का गारंटीशुदा भाव नहीं।`,
  };
}

export function recommendCropsForPlot(input: SowingAdvisorInput): SowingPlanResult {
  const date = input.referenceDate ?? new Date();
  const seasonInfo = detectIndianCropSeason(date);
  const soil = (input.soilType || 'Alluvial Loam') as SoilTypeOption;

  const forecast = input.dailyForecast ?? [];
  const avgTempC =
    forecast.length > 0
      ? Number(
          (
            forecast.reduce((acc, d) => acc + (d.tempMaxC + d.tempMinC) / 2, 0) /
            forecast.length
          ).toFixed(1)
        )
      : input.currentTempC ?? (seasonInfo.season === 'RABI' ? 21 : seasonInfo.season === 'KHARIF' ? 29 : 33);

  const totalRain7dMm = Number(
    forecast.reduce((acc, d) => acc + (d.rainfallMm || 0), 0).toFixed(1)
  );

  const isRainfed = /rainfed|unirrigated/i.test(input.irrigationMethod || '');

  const signalByCommodity = new Map((input.marketOutlook ?? []).map((s) => [s.commodity, s]));

  const scored: SowingRecommendationItem[] = CROP_PROFILES.map((crop) => {
    let score = 45;
    const reasonsEn: string[] = [];
    const reasonsHi: string[] = [];
    let cautionEn: string | null = null;
    let cautionHi: string | null = null;

    if (crop.seasons.includes(seasonInfo.season)) {
      score += 24;
      reasonsEn.push(`Matches ${seasonInfo.labelEn} (${seasonInfo.windowEn})`);
      reasonsHi.push(`${seasonInfo.labelHi} (${seasonInfo.windowHi}) के अनुकूल`);
    } else {
      score -= 22;
      cautionEn = `Off-season crop for ${seasonInfo.season} window; yields may drop without polyhouse/micro-irrigation.`;
      cautionHi = `${seasonInfo.labelHi} के लिए यह मुख्य मौसमी फसल नहीं है।`;
    }

    if (crop.preferredSoils.includes(soil)) {
      score += 14;
      reasonsEn.push(`Suited to ${soil} soil`);
      reasonsHi.push(`${soil} मिट्टी में अच्छी बढ़वार`);
    } else {
      score -= 4;
    }

    if (avgTempC >= crop.idealMinTempC && avgTempC <= crop.idealMaxTempC) {
      score += 12;
      reasonsEn.push(`7-day mean temp (${avgTempC}°C) is within germination band`);
      reasonsHi.push(`7-दिन का औसत तापमान (${avgTempC}°C) अंकुरण के अनुकूल है`);
    } else {
      score -= 10;
      const tempNoteEn = `Forecast avg (${avgTempC}°C) is outside ideal ${crop.idealMinTempC}–${crop.idealMaxTempC}°C band.`;
      const tempNoteHi = `अनुमानित औसत तापमान (${avgTempC}°C) आदर्श ${crop.idealMinTempC}–${crop.idealMaxTempC}°C से बाहर है।`;
      cautionEn = cautionEn ? `${cautionEn} ${tempNoteEn}` : tempNoteEn;
      cautionHi = cautionHi ? `${cautionHi} ${tempNoteHi}` : tempNoteHi;
    }

    if (input.drainageCondition === 'POOR') {
      if (crop.toleratesPoorDrainage) {
        score += 8;
        reasonsEn.push('Tolerates water-retaining / low-lying drainage');
        reasonsHi.push('निचले या कम जल निकासी वाले खेत को सहन कर सकती है');
      } else {
        score -= 14;
        const drEn = 'Poor drainage detected — plant on raised ridges/beds to avoid root rot.';
        const drHi = 'खेत में जल निकासी कमजोर है — मेड़/उठी क्यारी पर ही बुवाई करें।';
        cautionEn = cautionEn ? `${cautionEn} ${drEn}` : drEn;
        cautionHi = cautionHi ? `${cautionHi} ${drHi}` : drHi;
      }
    } else if (input.drainageCondition === 'GOOD') {
      score += 4;
    }

    if (isRainfed) {
      if (!crop.needsIrrigation) {
        score += 10;
        reasonsEn.push('Low water requirement fits rainfed/limited irrigation');
        reasonsHi.push('कम सिंचाई की आवश्यकता (वर्षा आधारित खेत के लिए उपयुक्त)');
      } else {
        score -= 12;
        const irEn = 'Requires assured irrigation at critical stages.';
        const irHi = 'महत्वपूर्ण अवस्थाओं में सुनिश्चित सिंचाई की आवश्यकता होगी।';
        cautionEn = cautionEn ? `${cautionEn} ${irEn}` : irEn;
        cautionHi = cautionHi ? `${cautionHi} ${irHi}` : irHi;
      }
    }

    if (totalRain7dMm >= 40 && !crop.toleratesPoorDrainage) {
      score -= 6;
      const rainEn = `Heavy 7-day rain (${totalRain7dMm} mm) expected — delay sowing until topsoil drains.`;
      const rainHi = `अगले 7 दिन में ${totalRain7dMm} मिमी बारिश संभावित — पानी निकलने के बाद बुवाई करें।`;
      cautionEn = cautionEn ? `${cautionEn} ${rainEn}` : rainEn;
      cautionHi = cautionHi ? `${cautionHi} ${rainHi}` : rainHi;
    }

    return {
      cropType: crop.cropType,
      nameEn: crop.nameEn,
      nameHi: crop.nameHi,
      fitScore: Math.max(15, Math.min(98, Math.round(score))),
      seedRateKgPerHa: crop.seedRateKgPerHa,
      expectedYieldQPerHa: crop.expectedYieldQPerHa,
      suggestedPricePerQ: crop.suggestedPricePerQ,
      durationDays: crop.durationDays,
      sowingWindowEn: crop.sowingWindowEn,
      sowingWindowHi: crop.sowingWindowHi,
      reasonsEn: reasonsEn.length > 0 ? reasonsEn : [`${crop.sowingWindowEn} standard window`],
      reasonsHi: reasonsHi.length > 0 ? reasonsHi : [`मानक बुवाई अवधि: ${crop.sowingWindowHi}`],
      cautionEn,
      cautionHi,
      tipEn: crop.tipEn,
      tipHi: crop.tipHi,
      // Computed from the agronomic score above — market context is descriptive only.
      market: buildCropMarketOutlook(crop, signalByCommodity.get(cropTerm(crop.cropType))),
    };
  });

  scored.sort((a, b) => b.fitScore - a.fitScore);

  const recommendations = scored.slice(0, 4);
  const marketContextAvailable = recommendations.some((r) => r.market.available);

  return {
    season: seasonInfo.season,
    seasonLabelEn: seasonInfo.labelEn,
    seasonLabelHi: seasonInfo.labelHi,
    seasonWindowEn: seasonInfo.windowEn,
    seasonWindowHi: seasonInfo.windowHi,
    avgTempC,
    totalRain7dMm,
    soilType: soil,
    recommendations,
    marketContextAvailable,
    disclaimerEn:
      'Agronomic rule-based guidance from Open-Meteo weather, season, soil type & drainage. Confirm local variety with your district Krishi Vigyan Kendra (KVK) before buying seed.',
    disclaimerHi:
      'यह सुझाव मौसम (Open-Meteo), मौसम चक्र, मिट्टी और जल निकासी नियमों पर आधारित है। बीज खरीद से पहले स्थानीय कृषि विज्ञान केंद्र (KVK) से किस्म की पुष्टि अवश्य करें।',
    marketAssumptionEn:
      'Crop ranking is decided only by agronomy (season, soil, temperature, water & drainage) — never by price. Any mandi price shown is verified AGMARKNET context, can be unavailable, and is not a guarantee of the price you will get at harvest.',
    marketAssumptionHi:
      'फसल की रैंकिंग केवल कृषि-वैज्ञानिक कारकों (मौसम चक्र, मिट्टी, तापमान, पानी व जल निकासी) से तय होती है — भाव से कभी नहीं। दिखाया गया कोई भी मंडी भाव पुष्ट AGMARKNET संदर्भ है, अनुपलब्ध हो सकता है, और कटाई के समय मिलने वाले भाव की गारंटी नहीं है।',
  };
}
