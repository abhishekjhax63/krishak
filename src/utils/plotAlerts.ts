import type { AlertItem, FarmRecord } from '../services/demoData';
import type { LiveWeatherData } from '../services/weatherService';
import type { RiskAssessmentResult } from './riskEngine';
import { describeFitBand, type SowingPlanResult } from './sowingAdvisor';

export interface PlotAlertsInput {
  farms: FarmRecord[];
  activeFarm: FarmRecord;
  weather: LiveWeatherData | null;
  risk: RiskAssessmentResult | null;
  sowingPlan: SowingPlanResult | null;
  readAlertIds: string[];
  existingAlerts?: AlertItem[];
}

export function formatKhataKhesraTag(farm: FarmRecord): string {
  const khata = farm.khataNumber?.trim();
  const khesra = farm.khesraNumber?.trim();
  if (khata && khesra) {
    return `Khata ${khata} / Khesra ${khesra}`;
  }
  if (khata) return `Khata ${khata}`;
  if (khesra) return `Khesra ${khesra}`;
  return farm.village;
}

export function formatKhataKhesraTagHi(farm: FarmRecord): string {
  const khata = farm.khataNumber?.trim();
  const khesra = farm.khesraNumber?.trim();
  if (khata && khesra) {
    return `ख़ाता ${khata} / खेसरा ${khesra}`;
  }
  if (khata) return `ख़ाता ${khata}`;
  if (khesra) return `खेसरा ${khesra}`;
  return farm.village;
}

export function generatePlotLinkedAlerts({
  activeFarm,
  weather,
  risk,
  sowingPlan,
  readAlertIds,
  existingAlerts = [],
}: PlotAlertsInput): AlertItem[] {
  const readSet = new Set(readAlertIds);
  const generated: AlertItem[] = [];
  const tagEn = formatKhataKhesraTag(activeFarm);
  const tagHi = formatKhataKhesraTagHi(activeFarm);
  const nowIso = new Date().toISOString();

  // 1. Land Parcel & Khata/Khesra Registration / Active Status Update
  if (activeFarm.khataNumber?.trim() || activeFarm.khesraNumber?.trim()) {
    const parcelId = `alert-parcel-${activeFarm.id}-${activeFarm.khataNumber || ''}-${activeFarm.khesraNumber || ''}`;
    generated.push({
      id: parcelId,
      farmId: activeFarm.id,
      titleEn: `Parcel Marked: ${tagEn} (${activeFarm.village})`,
      titleHi: `ज़मीन चिह्नित: ${tagHi} (${activeFarm.village})`,
      messageEn: `${activeFarm.farmerName}'s ${activeFarm.areaHectares} ha parcel at ${activeFarm.village}, ${activeFarm.district} (${activeFarm.soilType || 'Alluvial Loam'}) is synced with live weather & sowing advisories.`,
      messageHi: `${activeFarm.farmerName} की ${activeFarm.areaHectares} हेक्टेयर ज़मीन (${activeFarm.village}, ${activeFarm.district} · ${activeFarm.soilType || 'जलोढ़ दोमट'}) लाइव मौसम और बुवाई सलाह से जुड़ चुकी है।`,
      severity: 'INFO',
      isRead: readSet.has(parcelId),
      createdAt: activeFarm.updatedAt || nowIso,
    });
  }

  // 2. Top Sowing Window Recommendation Alert
  const topCrop = sowingPlan?.recommendations[0];
  if (topCrop && sowingPlan) {
    const sowId = `alert-sowing-${activeFarm.id}-${sowingPlan.season}-${topCrop.cropType}`;
    const topBand = describeFitBand(topCrop.fitScore);
    generated.push({
      id: sowId,
      farmId: activeFarm.id,
      titleEn: `Best Crop to Sow on ${tagEn}: ${topCrop.nameEn} (${topBand.labelEn})`,
      titleHi: `${tagHi} पर बुवाई सलाह: ${topCrop.nameHi} (${topBand.labelHi})`,
      messageEn: `Season: ${sowingPlan.seasonLabelEn} · Seed rate ~${topCrop.seedRateKgPerHa} kg/ha (${topCrop.sowingWindowEn}). ${topCrop.tipEn}`,
      messageHi: `${sowingPlan.seasonLabelHi} · बीज दर ~${topCrop.seedRateKgPerHa} किग्रा/हेक्टेयर (${topCrop.sowingWindowHi})। ${topCrop.tipHi}`,
      severity: 'INFO',
      isRead: readSet.has(sowId),
      createdAt: nowIso,
    });
  }

  // 3. Deterministic Risk Shield Alert
  if (risk && (risk.riskCategory === 'SEVERE' || risk.riskCategory === 'HIGH')) {
    const riskId = `alert-risk-${activeFarm.id}-${risk.riskCategory}-${risk.riskIndex}`;
    generated.push({
      id: riskId,
      farmId: activeFarm.id,
      titleEn: `${risk.riskCategory} Field Risk (${risk.riskIndex}/100) on ${tagEn}`,
      titleHi: `${tagHi} पर ${risk.riskCategory === 'SEVERE' ? 'अत्यधिक' : 'उच्च'} जोखिम (${risk.riskIndex}/100)`,
      messageEn: risk.recommendationsEn[0] || risk.explanationsEn[0] || 'Inspect field drainage immediately.',
      messageHi: risk.recommendationsHi[0] || risk.explanationsHi[0] || 'तुरंत खेत की मेड़ और जल निकासी की जांच करें।',
      severity: risk.riskCategory === 'SEVERE' ? 'CRITICAL' : 'WARNING',
      isRead: readSet.has(riskId),
      createdAt: nowIso,
    });
  }

  // 4. Open-Meteo Live Weather Hazard Alerts for this specific parcel
  if (weather) {
    const maxRainDay = weather.daily.reduce(
      (best, d) => (d.rainfallMm > best.rainfallMm ? d : best),
      weather.daily[0] || { date: nowIso.slice(0, 10), rainfallMm: 0, tempMaxC: weather.currentTempC, tempMinC: weather.currentTempC, windMaxKmh: weather.windKmh, humidityMaxPct: weather.humidityPct, weatherCode: 0 }
    );
    const total7dRain = weather.daily.reduce((s, d) => s + d.rainfallMm, 0);
    const maxWind = Math.max(weather.windKmh, ...weather.daily.map((d) => d.windMaxKmh));
    const maxTemp = Math.max(weather.currentTempC, ...weather.daily.map((d) => d.tempMaxC));
    const minTemp = Math.min(weather.currentTempC, ...weather.daily.map((d) => d.tempMinC));

    if (maxRainDay.rainfallMm >= 20 || total7dRain >= 45) {
      const rainId = `alert-rain-${activeFarm.id}-${maxRainDay.date}`;
      generated.push({
        id: rainId,
        farmId: activeFarm.id,
        titleEn: `Heavy Rain Watch (${total7dRain.toFixed(1)} mm / 7d) at ${tagEn}`,
        titleHi: `${tagHi} पर भारी बारिश की चेतावनी (${total7dRain.toFixed(1)} मिमी / 7 दिन)`,
        messageEn: `Peak shower ~${maxRainDay.rainfallMm.toFixed(1)} mm expected on ${maxRainDay.date}. Clear drainage bunds and pause basal spraying/sowing.`,
        messageHi: `${maxRainDay.date} को लगभग ${maxRainDay.rainfallMm.toFixed(1)} मिमी बारिश संभावित है। नाली साफ रखें और छिड़काव/बुवाई टालें।`,
        severity: maxRainDay.rainfallMm >= 35 ? 'CRITICAL' : 'WARNING',
        isRead: readSet.has(rainId),
        createdAt: weather.fetchedAt,
      });
    }

    if (maxTemp >= 37) {
      const heatId = `alert-heat-${activeFarm.id}-${Math.round(maxTemp)}`;
      generated.push({
        id: heatId,
        farmId: activeFarm.id,
        titleEn: `Heat Stress Alert (${maxTemp.toFixed(1)}°C) for ${activeFarm.cropType}`,
        titleHi: `${tagHi} पर लू / उच्च तापमान चेतावनी (${maxTemp.toFixed(1)}°C)`,
        messageEn: `Daytime temperature projected up to ${maxTemp.toFixed(1)}°C. Schedule light evening irrigation to prevent moisture stress.`,
        messageHi: `दिन का तापमान ${maxTemp.toFixed(1)}°C तक जा सकता है। नमी बनाए रखने के लिए शाम के समय हल्की सिंचाई करें।`,
        severity: 'WARNING',
        isRead: readSet.has(heatId),
        createdAt: weather.fetchedAt,
      });
    } else if (minTemp <= 7) {
      const coldId = `alert-cold-${activeFarm.id}-${Math.round(minTemp)}`;
      generated.push({
        id: coldId,
        farmId: activeFarm.id,
        titleEn: `Cold / Frost Watch (${minTemp.toFixed(1)}°C) on ${tagEn}`,
        titleHi: `${tagHi} पर पाला / शीतलहर सतर्कता (${minTemp.toFixed(1)}°C)`,
        messageEn: `Night temperature may dip to ${minTemp.toFixed(1)}°C. Keep soil lightly moist on vegetable/potato ridges.`,
        messageHi: `रात का तापमान ${minTemp.toFixed(1)}°C तक गिर सकता है। आलू/सब्जी व रबी फसल में हल्की नमी बनाए रखें।`,
        severity: 'WARNING',
        isRead: readSet.has(coldId),
        createdAt: weather.fetchedAt,
      });
    }

    if (maxWind >= 28) {
      const windId = `alert-wind-${activeFarm.id}-${Math.round(maxWind)}`;
      generated.push({
        id: windId,
        farmId: activeFarm.id,
        titleEn: `High Wind Advisory (${maxWind.toFixed(0)} km/h) at ${tagEn}`,
        titleHi: `${tagHi} पर तेज हवा की चेतावनी (${maxWind.toFixed(0)} किमी/घंटा)`,
        messageEn: `Avoid pesticide spraying or heavy flood irrigation during peak gusts to prevent crop lodging.`,
        messageHi: `तेज हवा के दौरान छिड़काव न करें और खड़ी फसल को गिरने से बचाने हेतु भारी सिंचाई टालें।`,
        severity: 'WARNING',
        isRead: readSet.has(windId),
        createdAt: weather.fetchedAt,
      });
    }

    if (weather.humidityPct >= 82 && weather.currentTempC >= 18 && weather.currentTempC <= 30) {
      const dewId = `alert-dew-${activeFarm.id}-${weather.humidityPct}`;
      generated.push({
        id: dewId,
        farmId: activeFarm.id,
        titleEn: `High Humidity (${weather.humidityPct}%) Scouting Update — ${tagEn}`,
        titleHi: `${tagHi} पर अधिक नमी (${weather.humidityPct}%) — फफूंद निगरानी अपडेट`,
        messageEn: `Warm humid air (${weather.humidityPct}% RH) favors leaf blight/rust on ${activeFarm.cropType}. Inspect lower leaves and use Crop Care AI if spots appear.`,
        messageHi: `अधिक नमी (${weather.humidityPct}%) में ${activeFarm.cropType} की पत्तियों पर झुलसा/रतुआ रोग आ सकता है। धब्बे दिखें तो फसल देखभाल AI से जांच करें।`,
        severity: 'INFO',
        isRead: readSet.has(dewId),
        createdAt: weather.fetchedAt,
      });
    }
  }

  // Merge non-duplicate existing demo/other alerts
  const seen = new Set(generated.map((a) => a.id));
  const merged = [...generated];
  existingAlerts.forEach((ex) => {
    if (!seen.has(ex.id)) {
      merged.push({ ...ex, isRead: ex.isRead || readSet.has(ex.id) });
    }
  });

  return merged;
}
