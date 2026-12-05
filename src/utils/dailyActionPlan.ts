import type { LiveWeatherData } from '../services/weatherService';
import type { RiskAssessmentResult } from './riskEngine';
import type { IrrigationAdviceResult } from './irrigationAdvisor';

/**
 * AI Daily Farm Action Plan (spec §9) — the app's central decision surface.
 *
 * A plan is always available: `buildRuleBasedActionPlan` derives actions from
 * validated, field-specific inputs (weather, deterministic risk, irrigation
 * water balance, crop stage and parcel attributes). When Gemini is reachable the
 * server returns an enriched plan that is validated by `validateActionPlan`
 * before it reaches the UI, and its `source` is shown so a farmer can always
 * tell an AI narrative apart from the deterministic rule plan.
 */

export type ActionPriority = 'HIGH' | 'MEDIUM' | 'LOW';

export interface DailyAction {
  id: string;
  titleEn: string;
  titleHi: string;
  priority: ActionPriority;
  windowEn: string;
  windowHi: string;
  explanationEn: string;
  explanationHi: string;
  /** Concrete numbers pulled from the same context the farmer can see. */
  relevantData: string[];
  nextStepEn: string;
  nextStepHi: string;
  sourceRefs: string[];
  missingInfo: string[];
  confidenceEn: string;
  confidenceHi: string;
}

export type ActionPlanSource = 'GEMINI' | 'RULE_BASED';

export interface DailyActionPlan {
  generatedAt: string;
  /** Where the plan came from — rendered prominently so nothing is mislabelled. */
  source: ActionPlanSource;
  modelUsed?: string;
  /** Set when a Gemini attempt failed and the deterministic plan was used. */
  fallbackReasonEn?: string;
  fallbackReasonHi?: string;
  actions: DailyAction[];
  dataSources: string[];
  missingInfo: string[];
  disclaimerEn: string;
  disclaimerHi: string;
}

export interface ActionPlanInput {
  farmId: string;
  farmName: string;
  cropType: string;
  cropStage: string;
  plantingDate: string;
  village: string;
  district: string;
  soilType?: string;
  areaHectares: number;
  irrigationMethod: string;
  drainageCondition: string;
  weather: LiveWeatherData | null;
  risk: RiskAssessmentResult | null;
  irrigation: IrrigationAdviceResult;
  language: 'en' | 'hi';
}

const PLAN_DISCLAIMER_EN =
  'Field-specific guidance assembled from your parcel details, the live forecast and documented agricultural rules. Confirm locally before acting on chemicals or major spending.';
const PLAN_DISCLAIMER_HI =
  'यह मार्गदर्शन आपके प्लॉट विवरण, लाइव पूर्वानुमान और प्रलेखित कृषि नियमों से बनाया गया है। रसायन या बड़े खर्च से पहले स्थानीय सलाह अवश्य लें।';

function daysSince(iso: string): number | null {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return null;
  const diff = Date.now() - then;
  if (diff < 0) return null;
  return Math.floor(diff / 86_400_000);
}

/**
 * Deterministic fallback plan. Every number quoted here comes from the same
 * validated context rendered elsewhere on the dashboard.
 */
export function buildRuleBasedActionPlan(input: ActionPlanInput): DailyActionPlan {
  const actions: DailyAction[] = [];
  const missingInfo = new Set<string>(input.irrigation.missingInfo);
  const dataSources = new Set<string>();

  const w = input.weather;
  if (w) dataSources.add(w.provider);
  if (input.risk) dataSources.add(`Deterministic risk rules ${input.risk.ruleVersion}`);
  input.irrigation.dataSources.forEach((s) => dataSources.add(s));

  const rain7d = w ? Number(w.daily.slice(0, 7).reduce((s, d) => s + (d.rainfallMm || 0), 0).toFixed(1)) : null;
  const maxWind = w ? Number(Math.max(...w.daily.slice(0, 7).map((d) => d.windMaxKmh || 0), w.windKmh).toFixed(0)) : null;
  const maxTemp = w ? Number(Math.max(...w.daily.slice(0, 7).map((d) => d.tempMaxC || 0), w.currentTempC).toFixed(0)) : null;
  const stageLower = (input.cropStage || '').toLowerCase();
  const isSensitiveStage = /flower|panicle|grain|tillering|ripening|फूल|दाने/.test(stageLower);
  const stageAgeDays = daysSince(input.plantingDate);

  // 1) Irrigation water balance — the highest-value daily decision.
  if (input.irrigation.status === 'INSPECT_DRAINAGE') {
    actions.push({
      id: 'rule-drainage',
      titleEn: 'Inspect bunds and drainage before any irrigation',
      titleHi: 'सिंचाई से पहले मेड़ और निकासी की जांच करें',
      priority: 'HIGH',
      windowEn: 'Today, before the next forecast shower',
      windowHi: 'आज, अगली अनुमानित बारिश से पहले',
      explanationEn: `${input.irrigation.headlineEn} About ${input.irrigation.rainNext3dMm} mm of rain is forecast over the next 3 days with a ${input.drainageCondition.toLowerCase()} drainage rating on this parcel.`,
      explanationHi: `${input.irrigation.headlineHi} अगले 3 दिनों में लगभग ${input.irrigation.rainNext3dMm} मिमी वर्षा का अनुमान है और इस प्लॉट की निकासी स्थिति ${input.drainageCondition} है।`,
      relevantData: [
        `Rain next 3 days: ${input.irrigation.rainNext3dMm} mm`,
        `Drainage: ${input.drainageCondition}`,
        input.risk ? `Risk index: ${input.risk.riskIndex}/100 (${input.risk.riskCategory})` : 'Risk index: awaiting weather',
      ],
      nextStepEn: 'Clear outlet bunds and confirm water can leave the field, then re-check before irrigating.',
      nextStepHi: 'निकास मेड़ साफ करें और पानी बहने की पुष्टि करें, फिर सिंचाई से पहले दोबारा जांचें।',
      sourceRefs: ['Open-Meteo precipitation forecast', `KRISHAK drainage rule (${input.drainageCondition})`],
      missingInfo: [...missingInfo],
      confidenceEn: 'Moderate — rainfall forecast and parcel drainage agree.',
      confidenceHi: 'मध्यम — वर्षा पूर्वानुमान और प्लॉट की निकासी स्थिति मेल खाती है।',
    });
  } else if (input.irrigation.status === 'IRRIGATE_SOON') {
    actions.push({
      id: 'rule-irrigate',
      titleEn: 'Irrigate soon and record the water applied',
      titleHi: 'जल्द सिंचाई करें और पानी की मात्रा दर्ज करें',
      priority: 'HIGH',
      windowEn: 'Today, early morning or evening',
      windowHi: 'आज, सुबह जल्दी या शाम को',
      explanationEn: `${input.irrigation.headlineEn} Net demand is about ${input.irrigation.netRequirementMmPerDay} mm/day after allowing for forecast rain.`,
      explanationHi: `${input.irrigation.headlineHi} वर्षा को ध्यान में रखते हुए शुद्ध मांग लगभग ${input.irrigation.netRequirementMmPerDay} मिमी/दिन है।`,
      relevantData: [
        input.irrigation.etcMmPerDay !== null ? `ETc: ${input.irrigation.etcMmPerDay} mm/day` : 'ETc: unavailable',
        `Forecast rain next 3 days: ${input.irrigation.rainNext3dMm} mm`,
        input.irrigation.netVolumeM3 !== null ? `Plot water need: ~${input.irrigation.netVolumeM3} m³` : 'Plot water need: add area',
      ],
      nextStepEn: 'Irrigate to the calculated depth, then log the irrigation event so the timeline stays accurate.',
      nextStepHi: 'गणना की गई गहराई तक सिंचाई करें, फिर घटना दर्ज करें ताकि समय-रेखा सही रहे।',
      sourceRefs: ['FAO-56 ETc = Kc × ET0', 'Open-Meteo ET0 + precipitation forecast'],
      missingInfo: [...missingInfo],
      confidenceEn: 'Moderate — farmer observation and modeled demand both point to irrigation.',
      confidenceHi: 'मध्यम — किसान का अवलोकन और मॉडल मांग दोनों सिंचाई की ओर संकेत करते हैं।',
    });
  } else if (input.irrigation.status === 'CHECK_MOISTURE_FIRST') {
    actions.push({
      id: 'rule-check-moisture',
      titleEn: 'Check root-zone soil moisture by hand',
      titleHi: 'जड़ क्षेत्र की मिट्टी की नमी हाथ से जांचें',
      priority: 'MEDIUM',
      windowEn: 'Today before the afternoon heat',
      windowHi: 'आज दोपहर की गर्मी से पहले',
      explanationEn: `${input.irrigation.headlineEn} Modeled demand is about ${input.irrigation.netRequirementMmPerDay} mm/day, but no field observation has been recorded for this parcel.`,
      explanationHi: `${input.irrigation.headlineHi} मॉडल मांग लगभग ${input.irrigation.netRequirementMmPerDay} मिमी/दिन है, परंतु इस प्लॉट के लिए खेत का अवलोकन दर्ज नहीं है।`,
      relevantData: [
        input.irrigation.etcMmPerDay !== null ? `ETc: ${input.irrigation.etcMmPerDay} mm/day` : 'ETc: unavailable',
        `Forecast rain next 3 days: ${input.irrigation.rainNext3dMm} mm`,
      ],
      nextStepEn: 'Record the field moisture reading here so tomorrow\'s advice can drop the check step.',
      nextStepHi: 'यहां खेत की नमी दर्ज करें ताकि कल की सलाह में यह जांच हट सके।',
      sourceRefs: ['FAO-56 ETc = Kc × ET0', 'Open-Meteo ET0'],
      missingInfo: [...missingInfo],
      confidenceEn: 'Moderate — modeled demand is positive but field moisture is unconfirmed.',
      confidenceHi: 'मध्यम — मॉडल मांग धनात्मक है परंतु खेत की नमी की पुष्टि नहीं हुई।',
    });
  } else if (input.irrigation.status === 'POSTPONE') {
    actions.push({
      id: 'rule-postpone',
      titleEn: 'Postpone irrigation and re-check after the forecast rain',
      titleHi: 'सिंचाई टालें और अनुमानित वर्षा के बाद दोबारा जांचें',
      priority: 'LOW',
      windowEn: 'Re-check in 48 hours',
      windowHi: '48 घंटे बाद दोबारा जांचें',
      explanationEn: `${input.irrigation.headlineEn} Forecast rain covers the modeled crop demand on this parcel.`,
      explanationHi: `${input.irrigation.headlineHi} अनुमानित वर्षा इस प्लॉट की मॉडल फसल मांग को पूरा करती है।`,
      relevantData: [`Forecast rain next 3 days: ${input.irrigation.rainNext3dMm} mm`],
      nextStepEn: 'If the rain does not arrive, reassess moisture before switching the pump on.',
      nextStepHi: 'यदि वर्षा न हो, तो पंप चालू करने से पहले नमी का पुनः आंकलन करें।',
      sourceRefs: ['Open-Meteo precipitation forecast', 'FAO-56 ETc = Kc × ET0'],
      missingInfo: [...missingInfo],
      confidenceEn: 'Moderate — based on forecast rainfall and modeled ET0.',
      confidenceHi: 'मध्यम — पूर्वानुमानित वर्षा और मॉडल ET0 पर आधारित।',
    });
  } else {
    actions.push({
      id: 'rule-insufficient',
      titleEn: 'Insufficient information for a reliable irrigation decision',
      titleHi: 'भरोसेमंद सिंचाई निर्णय के लिए पर्याप्त जानकारी नहीं',
      priority: 'MEDIUM',
      windowEn: 'Today',
      windowHi: 'आज',
      explanationEn: `${input.irrigation.headlineEn} The provider has not returned a usable reference evapotranspiration value for this location yet.`,
      explanationHi: `${input.irrigation.headlineHi} सेवा ने इस स्थान के लिए भरोसेमंद ET0 मान अभी नहीं दिया है।`,
      relevantData: [`Forecast rain next 3 days: ${input.irrigation.rainNext3dMm} mm`],
      nextStepEn: 'Inspect the field by hand and record the moisture reading so the next plan can be complete.',
      nextStepHi: 'खेत को हाथ से जांचें और नमी दर्ज करें ताकि अगली योजना पूरी हो सके।',
      sourceRefs: ['Open-Meteo weather provider status'],
      missingInfo: [...missingInfo],
      confidenceEn: 'Low — the water-balance inputs are incomplete, so no volume is shown.',
      confidenceHi: 'कम — जल-संतुलन के आधार अपूर्ण हैं, इसलिए कोई मात्रा नहीं दिखाई गई।',
    });
  }

  // 2) Stage-timed disease scouting during humid, sensitive periods.
  if (w && (w.humidityPct >= 80 || (maxTemp !== null && maxTemp <= 28)) && isSensitiveStage) {
    actions.push({
      id: 'rule-scouting',
      titleEn: 'Scout leaves for early disease symptoms',
      titleHi: 'पत्तियों पर रोग के शुरुआती लक्षण देखें',
      priority: 'HIGH',
      windowEn: 'Next 48 hours, during the morning dew',
      windowHi: 'अगले 48 घंटे, सुबह की ओस के समय',
      explanationEn: `Humidity is ${w.humidityPct}% while the crop is at "${input.cropStage}", a stage where fungal leaf spots spread quickly in prolonged leaf wetness.`,
      explanationHi: `नमी ${w.humidityPct}% है और फसल "${input.cropStage}" अवस्था में है, जहां लंबे समय तक पत्ते गीले रहने पर फंगल धब्बे तेजी से फैलते हैं।`,
      relevantData: [
        `Humidity: ${w.humidityPct}%`,
        `Crop stage: ${input.cropStage}`,
        maxTemp !== null ? `Max forecast temp: ${maxTemp}°C` : '',
      ].filter(Boolean),
      nextStepEn: 'Inspect lower leaf sheaths and photograph any lesion pattern for the Crop Doctor scan.',
      nextStepHi: 'निचली पत्तियों की जांच करें और किसी भी धब्बे की फोटो क्रॉप डॉक्टर स्कैन के लिए लें।',
      sourceRefs: ['Open-Meteo current humidity', 'KRISHAK stage-sensitive scouting rule'],
      missingInfo: [...missingInfo],
      confidenceEn: 'Moderate — a rule-based watch, not a confirmed infection.',
      confidenceHi: 'मध्यम — यह नियम आधारित निगरानी है, पुष्ट रोग नहीं।',
    });
  }

  // 3) Heat stress precautions.
  if (maxTemp !== null && maxTemp >= 38) {
    actions.push({
      id: 'rule-heat',
      titleEn: 'Protect the crop from heat stress',
      titleHi: 'फसल को तापघात से बचाएं',
      priority: 'HIGH',
      windowEn: 'During the hottest part of the next 7 days',
      windowHi: 'अगले 7 दिनों के सबसे गर्म समय में',
      explanationEn: `A maximum of ${maxTemp}°C is forecast. At "${input.cropStage}" sustained heat can reduce grain set and raise water demand sharply.`,
      explanationHi: `अधिकतम ${maxTemp}°C का अनुमान है। "${input.cropStage}" अवस्था में लगातार गर्मी दाना बनने को घटा सकती है और पानी की मांग तेज बढ़ाती है।`,
      relevantData: [
        maxTemp !== null ? `Max forecast temp: ${maxTemp}°C` : '',
        input.irrigation.et0MmPerDay !== null ? `ET0: ${input.irrigation.et0MmPerDay} mm/day` : '',
      ].filter(Boolean),
      nextStepEn: 'Irrigate in the cool hours and avoid spraying or fertiliser in peak afternoon heat.',
      nextStepHi: 'ठंडे घंटों में सिंचाई करें और दोपहर की तेज गर्मी में छिड़काव या खाद न डालें।',
      sourceRefs: ['Open-Meteo 7-day temperature forecast', 'KRISHAK heat-stress rule'],
      missingInfo: [...missingInfo],
      confidenceEn: 'Moderate — threshold rule on the 7-day forecast.',
      confidenceHi: 'मध्यम — 7-दिवसीय पूर्वानुमान पर आधारित सीमा नियम।',
    });
  }

  // 4) Wind protection before spraying.
  if (maxWind !== null && maxWind >= 35) {
    actions.push({
      id: 'rule-wind',
      titleEn: 'Avoid spraying in forecast wind',
      titleHi: 'अनुमानित तेज हवा में छिड़काव न करें',
      priority: 'MEDIUM',
      windowEn: 'Until wind speeds drop below 20 km/h',
      windowHi: 'जब तक हवा 20 किमी/घंटा से नीचे न आए',
      explanationEn: `Peak wind of about ${maxWind} km/h is forecast. Spray drift wastes input and can damage neighbouring crops.`,
      explanationHi: `अधिकतम हवा लगभग ${maxWind} किमी/घंटा का अनुमान है। छिड़काव का बहाव दवा बर्बाद करता है और पड़ोसी फसल को नुकसान पहुंचा सकता है।`,
      relevantData: [maxWind !== null ? `Max forecast wind: ${maxWind} km/h` : ''],
      nextStepEn: 'Shift any spraying to a calm early-morning window and re-check the forecast first.',
      nextStepHi: 'छिड़काव को शांत सुबह के समय में करें और पहले पूर्वानुमान दोबारा देखें।',
      sourceRefs: ['Open-Meteo wind forecast', 'KRISHAK spray-window rule'],
      missingInfo: [...missingInfo],
      confidenceEn: 'Moderate — threshold rule on the 7-day forecast.',
      confidenceHi: 'मध्यम — 7-दिवसीय पूर्वानुमान पर आधारित सीमा नियम।',
    });
  }

  // 5) Rain-protection follow-up on poorly drained parcels.
  if (rain7d !== null && rain7d >= 50 && input.drainageCondition !== 'GOOD') {
    actions.push({
      id: 'rule-rain-prep',
      titleEn: 'Prepare the field for the coming wet spell',
      titleHi: 'आने वाली बारिश के लिए खेत तैयार करें',
      priority: 'HIGH',
      windowEn: 'Within the next 2 days',
      windowHi: 'अगले 2 दिनों में',
      explanationEn: `${rain7d} mm of rain is forecast over 7 days on ground rated "${input.drainageCondition}".`,
      explanationHi: `7 दिनों में ${rain7d} मिमी वर्षा का अनुमान है और इस भूमि की निकासी स्थिति "${input.drainageCondition}" है।`,
      relevantData: [
        `7-day forecast rain: ${rain7d} mm`,
        `Drainage: ${input.drainageCondition}`,
      ],
      nextStepEn: 'Deepen outlet channels and secure harvested produce or inputs before the rain arrives.',
      nextStepHi: 'निकास नालियां गहरी करें और बारिश से पहले कटी फसल या इनपुट सुरक्षित रखें।',
      sourceRefs: ['Open-Meteo 7-day precipitation forecast', `KRISHAK drainage rule (${input.drainageCondition})`],
      missingInfo: [...missingInfo],
      confidenceEn: 'Moderate — rule-based preparation advice, not a flood warning.',
      confidenceHi: 'मध्यम — नियम आधारित तैयारी सलाह, बाढ़ चेतावनी नहीं।',
    });
  }

  // 6) Generic but honest record-keeping when nothing urgent is flagged.
  if (actions.length === 0) {
    const ageLine =
      stageAgeDays !== null ? `It is about ${stageAgeDays} days since the recorded sowing date.` : '';
    actions.push({
      id: 'rule-routine',
      titleEn: 'No urgent action flagged — keep the record current',
      titleHi: 'कोई तात्कालिक कार्य नहीं — रिकॉर्ड अपडेट रखें',
      priority: 'LOW',
      windowEn: 'Today',
      windowHi: 'आज',
      explanationEn: `Forecast conditions and the deterministic risk rules do not raise an urgent action for this parcel right now. ${ageLine}`,
      explanationHi: `पूर्वानुमान और नियम आधारित जोखिम इस समय इस प्लॉट के लिए कोई तात्कालिक कार्य नहीं दिखाते। ${stageAgeDays !== null ? `दर्ज बुवाई तिथि से लगभग ${stageAgeDays} दिन हुए हैं।` : ''}`,
      relevantData: [
        rain7d !== null ? `7-day forecast rain: ${rain7d} mm` : '',
        w ? `Current temp: ${w.currentTempC.toFixed(1)}°C` : '',
        input.risk ? `Risk index: ${input.risk.riskIndex}/100` : '',
      ].filter(Boolean),
      nextStepEn: 'Add today\'s field observation so the timeline and tomorrow\'s plan stay accurate.',
      nextStepHi: 'आज का खेत अवलोकन दर्ज करें ताकि समय-रेखा और कल की योजना सही रहे।',
      sourceRefs: ['Open-Meteo forecast', `Deterministic risk rules ${input.risk?.ruleVersion ?? ''}`.trim()],
      missingInfo: [...missingInfo],
      confidenceEn: 'Moderate — the known inputs are complete for this parcel.',
      confidenceHi: 'मध्यम — इस प्लॉट के ज्ञात आधार पूर्ण हैं।',
    });
  }

  const priorityRank: Record<ActionPriority, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  const sorted = [...actions].sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority]);

  return {
    generatedAt: new Date().toISOString(),
    source: 'RULE_BASED',
    actions: sorted,
    dataSources: [...dataSources],
    missingInfo: [...missingInfo],
    disclaimerEn: PLAN_DISCLAIMER_EN,
    disclaimerHi: PLAN_DISCLAIMER_HI,
  };
}

const ALLOWED_PRIORITY: ActionPriority[] = ['HIGH', 'MEDIUM', 'LOW'];

function asStringArray(value: unknown, max = 8): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim().slice(0, 400))
    .slice(0, max);
}

function asText(value: unknown, max = 600): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/**
 * Validate a Gemini plan before it is rendered. Returns null when the payload is
 * structurally unusable so the caller keeps the deterministic plan instead.
 */
export function validateActionPlan(raw: unknown, modelUsed?: string): DailyActionPlan | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Record<string, unknown>;
  const rawActions = Array.isArray(candidate.actions) ? candidate.actions : null;
  if (!rawActions || rawActions.length === 0) return null;

  const actions: DailyAction[] = [];
  rawActions.slice(0, 4).forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const a = item as Record<string, unknown>;
    const titleEn = asText(a.titleEn, 160);
    const titleHi = asText(a.titleHi, 160);
    const explanationEn = asText(a.explanationEn);
    const nextStepEn = asText(a.nextStepEn, 300);
    // A renderable action needs, at minimum, a title, an explanation and a step.
    if (!titleEn || !explanationEn || !nextStepEn) return;
    const priority = ALLOWED_PRIORITY.includes(a.priority as ActionPriority)
      ? (a.priority as ActionPriority)
      : 'MEDIUM';
    actions.push({
      id: asText(a.id, 60) || `gemini-action-${index + 1}`,
      titleEn,
      titleHi: titleHi || titleEn,
      priority,
      windowEn: asText(a.windowEn, 120),
      windowHi: asText(a.windowHi, 120) || asText(a.windowEn, 120),
      explanationEn,
      explanationHi: asText(a.explanationHi) || explanationEn,
      relevantData: asStringArray(a.relevantData),
      nextStepEn,
      nextStepHi: asText(a.nextStepHi, 300) || nextStepEn,
      sourceRefs: asStringArray(a.sourceRefs, 6),
      missingInfo: asStringArray(a.missingInfo, 6),
      confidenceEn: asText(a.confidenceEn, 300),
      confidenceHi: asText(a.confidenceHi, 300) || asText(a.confidenceEn, 300),
    });
  });

  if (actions.length === 0) return null;

  return {
    generatedAt: new Date().toISOString(),
    source: 'GEMINI',
    modelUsed,
    actions,
    dataSources: asStringArray(candidate.dataSources, 8),
    missingInfo: asStringArray(candidate.missingInfo, 8),
    disclaimerEn: asText(candidate.disclaimerEn) || PLAN_DISCLAIMER_EN,
    disclaimerHi: asText(candidate.disclaimerHi) || PLAN_DISCLAIMER_HI,
  };
}

export function actionPriorityTone(priority: ActionPriority): 'low' | 'moderate' | 'high' {
  if (priority === 'HIGH') return 'high';
  if (priority === 'MEDIUM') return 'moderate';
  return 'low';
}
