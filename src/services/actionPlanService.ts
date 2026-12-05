import type { FarmRecord } from '../services/demoData';
import type { LiveWeatherData } from '../services/weatherService';
import type { RiskAssessmentResult } from '../utils/riskEngine';
import type { FarmerMoistureReading, IrrigationAdviceResult } from '../utils/irrigationAdvisor';
import {
  buildRuleBasedActionPlan,
  validateActionPlan,
  type DailyActionPlan,
} from '../utils/dailyActionPlan';
import { loadCachedState, saveCachedState } from '../services/offlineDb';

/**
 * Builds the AI Daily Farm Action Plan.
 *
 * The deterministic plan is produced immediately and synchronously so the
 * dashboard always has something honest to show. When Gemini is configured we
 * also request an enriched plan and swap it in only after `validateActionPlan`
 * accepts it. Location is deliberately reduced to village + district before it
 * leaves the device.
 */

export interface ActionPlanRequest {
  farm: FarmRecord;
  weather: LiveWeatherData | null;
  risk: RiskAssessmentResult | null;
  irrigation: IrrigationAdviceResult;
  farmerMoisture: FarmerMoistureReading;
  language: 'en' | 'hi';
  geminiConfigured: boolean;
}

export interface ActionCompletionRecord {
  actionId: string;
  farmId: string;
  titleEn: string;
  titleHi: string;
  source: DailyActionPlan['source'];
  completedAt: string;
}

const HISTORY_KEY_PREFIX = 'krishak_action_history:';

export async function loadActionHistory(farmId: string): Promise<ActionCompletionRecord[]> {
  const cached = await loadCachedState<ActionCompletionRecord[]>(`${HISTORY_KEY_PREFIX}${farmId}`);
  if (!cached || !Array.isArray(cached.value)) return [];
  return cached.value;
}

export async function recordActionCompletion(record: ActionCompletionRecord): Promise<ActionCompletionRecord[]> {
  const existing = await loadActionHistory(record.farmId);
  const next = [record, ...existing.filter((r) => r.actionId !== record.actionId)].slice(0, 200);
  await saveCachedState(`${HISTORY_KEY_PREFIX}${record.farmId}`, next);
  return next;
}

export function buildDeterministicPlan(request: ActionPlanRequest): DailyActionPlan {
  return buildRuleBasedActionPlan({
    farmId: request.farm.id,
    farmName: request.farm.farmName,
    cropType: request.farm.cropType,
    cropStage: request.farm.cropStage,
    plantingDate: request.farm.plantingDate,
    village: request.farm.village,
    district: request.farm.district,
    soilType: request.farm.soilType,
    areaHectares: request.farm.areaHectares,
    irrigationMethod: request.farm.irrigationMethod,
    drainageCondition: request.farm.drainageCondition,
    weather: request.weather,
    risk: request.risk,
    irrigation: request.irrigation,
    language: request.language,
  });
}

export async function loadDailyActionPlan(request: ActionPlanRequest): Promise<DailyActionPlan> {
  const deterministic = buildDeterministicPlan(request);

  if (!request.geminiConfigured || !request.weather) {
    return {
      ...deterministic,
      fallbackReasonEn: request.geminiConfigured
        ? 'Live weather is not available yet, so the rule-based plan is shown.'
        : 'AI narrative is off because no Gemini API key is configured on the server.',
      fallbackReasonHi: request.geminiConfigured
        ? 'लाइव मौसम अभी उपलब्ध नहीं है, इसलिए नियम आधारित योजना दिखाई गई है।'
        : 'सर्वर पर Gemini API कुंजी सेट न होने के कारण AI विवरण बंद है।',
    };
  }

  const w = request.weather;
  const payload = {
    farmName: request.farm.farmName,
    // Location is reduced to village + district — no coordinates leave the device.
    village: request.farm.village,
    district: request.farm.district,
    cropType: request.farm.cropType,
    cropStage: request.farm.cropStage,
    sowingDate: request.farm.plantingDate,
    areaHectares: request.farm.areaHectares,
    soilType: request.farm.soilType,
    drainageCondition: request.farm.drainageCondition,
    irrigationMethod: request.farm.irrigationMethod,
    language: request.language,
    weather: {
      provider: w.provider,
      fetchedAt: w.fetchedAt,
      currentTempC: w.currentTempC,
      humidityPct: w.humidityPct,
      rainfallMm: w.rainfallMm,
      windKmh: w.windKmh,
      et0Mm: w.et0Mm ?? null,
      precipProbabilityPct: w.precipProbabilityPct ?? null,
      daily: w.daily.slice(0, 7),
    },
    risk: request.risk
      ? {
          ruleVersion: request.risk.ruleVersion,
          riskIndex: request.risk.riskIndex,
          riskCategory: request.risk.riskCategory,
          factors: request.risk.factors.slice(0, 5).map((f) => ({
            labelEn: f.labelEn,
            score: f.score,
            status: f.status,
          })),
        }
      : null,
    irrigation: {
      status: request.irrigation.status,
      et0MmPerDay: request.irrigation.et0MmPerDay,
      cropCoefficient: request.irrigation.cropCoefficient,
      etcMmPerDay: request.irrigation.etcMmPerDay,
      rainNext3dMm: request.irrigation.rainNext3dMm,
      netRequirementMmPerDay: request.irrigation.netRequirementMmPerDay,
      netVolumeM3: request.irrigation.netVolumeM3,
      farmerMoisture: request.farmerMoisture,
    },
  };

  try {
    const res = await fetch('/api/ai/daily-plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20000),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const message =
        (body && typeof body.error === 'string' && body.error) ||
        `AI plan service returned HTTP ${res.status}.`;
      return {
        ...deterministic,
        fallbackReasonEn: `${message} Showing the deterministic rule-based plan.`,
        fallbackReasonHi: `${message} नियम आधारित योजना दिखाई जा रही है।`,
      };
    }
    const validated = validateActionPlan(body?.plan, typeof body?.modelUsed === 'string' ? body.modelUsed : undefined);
    if (!validated) {
      return {
        ...deterministic,
        fallbackReasonEn: 'The AI response could not be validated, so the rule-based plan is shown.',
        fallbackReasonHi: 'AI उत्तर की पुष्टि नहीं हो सकी, इसलिए नियम आधारित योजना दिखाई जा रही है।',
      };
    }
    return validated;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI plan request failed.';
    return {
      ...deterministic,
      fallbackReasonEn: `${message} Showing the deterministic rule-based plan.`,
      fallbackReasonHi: `${message} नियम आधारित योजना दिखाई जा रही है।`,
    };
  }
}
