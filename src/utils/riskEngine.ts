export type DrainageCondition = 'GOOD' | 'MODERATE' | 'POOR';
export type RiskCategory = 'LOW' | 'MODERATE' | 'HIGH' | 'SEVERE';

export interface DailyForecastPoint {
  date: string;
  tempMaxC: number;
  tempMinC: number;
  rainfallMm: number;
  humidityMaxPct: number;
  windMaxKmh: number;
  weatherCode: number;
  /** Open-Meteo max precipitation probability for the day (%), when returned. */
  precipProbabilityPct?: number;
  /** FAO-56 reference evapotranspiration for the day (mm), when returned. */
  et0Mm?: number;
}

export interface RiskEngineInput {
  cropType: string;
  cropStage: string;
  drainageCondition: DrainageCondition;
  irrigationMethod: string;
  currentTempC: number;
  humidityPct: number;
  windKmh: number;
  dailyForecast: DailyForecastPoint[];
}

export interface RiskFactorDetail {
  id: string;
  labelEn: string;
  labelHi: string;
  score: number;
  maxWeight: number;
  status: 'NOMINAL' | 'ELEVATED' | 'HIGH';
  evidenceEn: string;
  evidenceHi: string;
}

export interface RiskAssessmentResult {
  ruleVersion: string;
  isHeuristic: true;
  evaluatedAt: string;
  riskIndex: number;
  riskCategory: RiskCategory;
  factors: RiskFactorDetail[];
  explanationsEn: string[];
  explanationsHi: string[];
  recommendationsEn: string[];
  recommendationsHi: string[];
  dataSources: string[];
  disclaimerEn: string;
  disclaimerHi: string;
}

export const RISK_RULE_VERSION = 'KRISHAK-RULE-v2.1';

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function evaluateDeterministicCropRisk(input: RiskEngineInput): RiskAssessmentResult {
  const days = input.dailyForecast.slice(0, 7);
  const total7dRain = days.reduce((s, d) => s + (d.rainfallMm || 0), 0);
  const maxDailyRain = days.reduce((m, d) => Math.max(m, d.rainfallMm || 0), 0);
  const maxTemp = days.reduce((m, d) => Math.max(m, d.tempMaxC || 0), input.currentTempC);
  const avgHumidity =
    days.length > 0
      ? days.reduce((s, d) => s + (d.humidityMaxPct || input.humidityPct), 0) / days.length
      : input.humidityPct;
  const maxWind = days.reduce((m, d) => Math.max(m, d.windMaxKmh || 0), input.windKmh);

  const stageLower = input.cropStage.toLowerCase();
  const cropLower = input.cropType.toLowerCase();
  const isSensitiveStage =
    stageLower.includes('flower') ||
    stageLower.includes('grain') ||
    stageLower.includes('tillering') ||
    stageLower.includes('ripening') ||
    stageLower.includes('फूल') ||
    stageLower.includes('दाने');
  const isPaddy = cropLower.includes('paddy') || cropLower.includes('rice') || cropLower.includes('धान');
  const isRainfed = input.irrigationMethod.toLowerCase().includes('rainfed') || input.irrigationMethod.toLowerCase().includes('वर्षा');

  // 1. Heavy Rainfall (max weight 25)
  let rainScore = 0;
  if (maxDailyRain >= 65 || total7dRain >= 140) rainScore = 24;
  else if (maxDailyRain >= 35 || total7dRain >= 80) rainScore = 17;
  else if (maxDailyRain >= 15 || total7dRain >= 35) rainScore = 9;
  else rainScore = 2;

  // 2. Waterlogging Exposure (max weight 25)
  const drainageMultiplier =
    input.drainageCondition === 'POOR' ? 1.0 : input.drainageCondition === 'MODERATE' ? 0.65 : 0.25;
  const rawWaterlog = total7dRain >= 90 ? 25 : total7dRain >= 45 ? 18 : total7dRain >= 20 ? 10 : 3;
  // Paddy tolerates standing water in vegetative stage, but excess deep submergence hurts flowering/seedling
  const paddyAdjustment = isPaddy && !isSensitiveStage ? 0.7 : 1.0;
  const waterlogScore = Math.round(clamp(rawWaterlog * drainageMultiplier * paddyAdjustment, 0, 25));

  // 3. Heat Stress (max weight 18)
  const heatThreshold = cropLower.includes('wheat') || cropLower.includes('potato') ? 34 : 39;
  let heatScore = 2;
  if (maxTemp >= heatThreshold + 4) heatScore = 18;
  else if (maxTemp >= heatThreshold) heatScore = 13;
  else if (maxTemp >= heatThreshold - 3) heatScore = 7;

  // 4. Dry Spell / Moisture Deficit (max weight 12)
  let dryScore = 1;
  if (total7dRain < 3 && avgHumidity < 48) {
    dryScore = isRainfed ? 12 : 6;
  } else if (total7dRain < 8 && avgHumidity < 55) {
    dryScore = isRainfed ? 8 : 4;
  }

  // 5. High Humidity & Fungal Pressure (max weight 10)
  let humidityScore = 2;
  if (avgHumidity >= 86 && maxTemp >= 24 && maxTemp <= 35) humidityScore = 10;
  else if (avgHumidity >= 78) humidityScore = 7;
  else if (avgHumidity >= 68) humidityScore = 4;

  // 6. Wind & Lodging Exposure (max weight 10)
  let windScore = 1;
  if (maxWind >= 45) windScore = isSensitiveStage ? 10 : 8;
  else if (maxWind >= 30) windScore = isSensitiveStage ? 7 : 5;
  else if (maxWind >= 20) windScore = 3;

  const riskIndex = clamp(
    Math.round(rainScore + waterlogScore + heatScore + dryScore + humidityScore + windScore),
    0,
    100
  );

  let riskCategory: RiskCategory = 'LOW';
  if (riskIndex >= 72) riskCategory = 'SEVERE';
  else if (riskIndex >= 50) riskCategory = 'HIGH';
  else if (riskIndex >= 28) riskCategory = 'MODERATE';

  const factors: RiskFactorDetail[] = [
    {
      id: 'heavy_rainfall',
      labelEn: 'Heavy Rainfall Exposure',
      labelHi: 'अत्यधिक वर्षा का जोखिम',
      score: rainScore,
      maxWeight: 25,
      status: rainScore >= 16 ? 'HIGH' : rainScore >= 9 ? 'ELEVATED' : 'NOMINAL',
      evidenceEn: `7-day forecast total ${total7dRain.toFixed(1)} mm (peak day ${maxDailyRain.toFixed(1)} mm)`,
      evidenceHi: `7-दिन की अनुमानित कुल वर्षा ${total7dRain.toFixed(1)} मिमी (अधिकतम ${maxDailyRain.toFixed(1)} मिमी/दिन)`,
    },
    {
      id: 'waterlogging',
      labelEn: 'Waterlogging & Drainage',
      labelHi: 'जलभराव और जल निकासी',
      score: waterlogScore,
      maxWeight: 25,
      status: waterlogScore >= 15 ? 'HIGH' : waterlogScore >= 8 ? 'ELEVATED' : 'NOMINAL',
      evidenceEn: `Drainage rated ${input.drainageCondition}; 7-day accumulation ${total7dRain.toFixed(1)} mm`,
      evidenceHi: `खेत की जल निकासी स्थिति: ${input.drainageCondition}; वर्षा संचय ${total7dRain.toFixed(1)} मिमी`,
    },
    {
      id: 'heat_stress',
      labelEn: 'Heat Stress Index',
      labelHi: 'तापमान एवं लू दबाव',
      score: heatScore,
      maxWeight: 18,
      status: heatScore >= 12 ? 'HIGH' : heatScore >= 7 ? 'ELEVATED' : 'NOMINAL',
      evidenceEn: `Peak forecast temperature ${maxTemp.toFixed(1)}°C vs ${heatThreshold}°C crop threshold`,
      evidenceHi: `अधिकतम अनुमानित तापमान ${maxTemp.toFixed(1)}°C (सीमा ${heatThreshold}°C)`,
    },
    {
      id: 'dry_spell',
      labelEn: 'Dry Weather & Moisture Deficit',
      labelHi: 'शुष्क मौसम और नमी की कमी',
      score: dryScore,
      maxWeight: 12,
      status: dryScore >= 8 ? 'HIGH' : dryScore >= 5 ? 'ELEVATED' : 'NOMINAL',
      evidenceEn: `${input.irrigationMethod} irrigation with ${total7dRain.toFixed(1)} mm 7-day rain`,
      evidenceHi: `${input.irrigationMethod} सिंचाई व्यवस्था, 7-दिन की वर्षा ${total7dRain.toFixed(1)} मिमी`,
    },
    {
      id: 'high_humidity',
      labelEn: 'Humidity & Blight Conditions',
      labelHi: 'उच्च आर्द्रता और फफूंद जोखिम',
      score: humidityScore,
      maxWeight: 10,
      status: humidityScore >= 8 ? 'HIGH' : humidityScore >= 6 ? 'ELEVATED' : 'NOMINAL',
      evidenceEn: `Mean peak relative humidity ${avgHumidity.toFixed(0)}%`,
      evidenceHi: `औसत अधिकतम सापेक्ष आर्द्रता ${avgHumidity.toFixed(0)}%`,
    },
    {
      id: 'wind_lodging',
      labelEn: 'Wind & Crop Lodging',
      labelHi: 'तेज़ हवा और फसल गिरने का खतरा',
      score: windScore,
      maxWeight: 10,
      status: windScore >= 7 ? 'HIGH' : windScore >= 5 ? 'ELEVATED' : 'NOMINAL',
      evidenceEn: `Peak gusts up to ${maxWind.toFixed(0)} km/h during ${input.cropStage} stage`,
      evidenceHi: `${input.cropStage} अवस्था में अधिकतम हवा की गति ${maxWind.toFixed(0)} किमी/घंटा`,
    },
  ];

  const explanationsEn: string[] = [];
  const explanationsHi: string[] = [];
  const recommendationsEn: string[] = [];
  const recommendationsHi: string[] = [];

  if (waterlogScore >= 14 || rainScore >= 16) {
    explanationsEn.push(
      `Significant rainfall (${total7dRain.toFixed(1)} mm over 7 days) combined with ${input.drainageCondition.toLowerCase()} field drainage increases root-zone waterlogging stress.`
    );
    explanationsHi.push(
      `अगले 7 दिनों में ${total7dRain.toFixed(1)} मिमी संभावित वर्षा और ${input.drainageCondition} जल निकासी के कारण जड़ों में जलभराव का दबाव बढ़ सकता है।`
    );
    recommendationsEn.push('Clear field bund drainage channels and avoid nitrogen top-dressing immediately before heavy rain.');
    recommendationsHi.push('खेत की मेड़ों और जल निकासी नालियों को साफ रखें तथा तेज बारिश से ठीक पहले यूरिया का छिड़काव न करें।');
  }

  if (heatScore >= 12) {
    explanationsEn.push(`Daytime temperatures reaching ${maxTemp.toFixed(1)}°C may stress ${input.cropType} during ${input.cropStage}.`);
    explanationsHi.push(`${maxTemp.toFixed(1)}°C तक तापमान ${input.cropType} की ${input.cropStage} अवस्था में ताप दबाव पैदा कर सकता है।`);
    recommendationsEn.push('Schedule light evening irrigation to moderate canopy temperature if soil moisture drops.');
    recommendationsHi.push('नमी कम होने पर शाम के समय हल्की सिंचाई कर फसल के तापमान को संतुलित रखें।');
  }

  if (dryScore >= 8) {
    explanationsEn.push('Low rainfall and dry air increase moisture stress on rainfed plots.');
    explanationsHi.push('कम वर्षा और शुष्क हवा से असिंचित खेतों में नमी की कमी हो सकती है।');
    recommendationsEn.push('Apply organic mulching between rows to conserve soil moisture and arrange supplemental irrigation.');
    recommendationsHi.push('मिट्टी की नमी बचाने के लिए कतारों के बीच पलवार (मल्चिंग) करें और वैकल्पिक सिंचाई की योजना बनाएं।');
  }

  if (humidityScore >= 7) {
    explanationsEn.push(`Sustained humidity (${avgHumidity.toFixed(0)}%) creates favorable conditions for foliar fungal spots.`);
    explanationsHi.push(`लगातार उच्च आर्द्रता (${avgHumidity.toFixed(0)}%) पत्तियों में फफूंद रोगों के अनुकूल स्थिति बना सकती है।`);
    recommendationsEn.push('Inspect lower leaves every 48 hours and consult an agriculture officer before applying any fungicide.');
    recommendationsHi.push('हर 48 घंटे में निचली पत्तियों की जांच करें और किसी भी दवा के छिड़काव से पहले कृषि विशेषज्ञ से सलाह लें।');
  }

  if (windScore >= 7) {
    explanationsEn.push(`High wind speeds (${maxWind.toFixed(0)} km/h) raise lodging risk while crops are in ${input.cropStage}.`);
    explanationsHi.push(`${input.cropStage} अवस्था में ${maxWind.toFixed(0)} किमी/घंटा तक हवा फसल के झुकने या गिरने का जोखिम बढ़ाती है।`);
    recommendationsEn.push('Avoid over-irrigating right before high-wind days to keep root anchorage firm.');
    recommendationsHi.push('तेज हवा के पूर्वानुमान वाले दिनों से ठीक पहले अधिक सिंचाई न करें ताकि जड़ें मजबूत बनी रहें।');
  }

  if (recommendationsEn.length === 0) {
    explanationsEn.push('Forecast weather parameters remain within manageable bounds for the current crop stage.');
    explanationsHi.push('वर्तमान फसल अवस्था के लिए आगामी मौसम की स्थितियां सामान्य और नियंत्रित सीमा में हैं।');
    recommendationsEn.push('Continue routine weekly field scouting and log soil moisture observations in KRISHAK.');
    recommendationsHi.push('नियमित साप्ताहिक खेत निरीक्षण जारी रखें और कृषक ऐप में अवलोकन दर्ज करें।');
  }

  return {
    ruleVersion: RISK_RULE_VERSION,
    isHeuristic: true,
    evaluatedAt: new Date().toISOString(),
    riskIndex,
    riskCategory,
    factors,
    explanationsEn,
    explanationsHi,
    recommendationsEn,
    recommendationsHi,
    dataSources: ['Open-Meteo 7-Day Weather Forecast', 'Farmer-Registered Plot Metadata', RISK_RULE_VERSION],
    disclaimerEn:
      'Heuristic rule-based risk index (0–100) derived from forecast thresholds and farm attributes. It is NOT a validated actuarial or agronomic probability.',
    disclaimerHi:
      'यह 0–100 का एक नियम-आधारित अनुमानित जोखिम सूचकांक है जो मौसम पूर्वानुमान और खेत विवरण पर आधारित है। यह कोई प्रमाणित बीमा या वैज्ञानिक प्रायिकता नहीं है।',
  };
}
