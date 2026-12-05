import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculatePolygonAreaHectares,
  createDefaultRectangleAroundPoint,
  isValidCoordinates,
  searchVillagePresets,
} from './geo';
import { evaluateDeterministicCropRisk, RISK_RULE_VERSION } from './riskEngine';
import { calculateFinancialScenario } from './financialSimulator';
import { optimizeDistrictResources } from './resourceOptimizer';
import { parseVoiceCommandDeterministic, ALLOWED_VOICE_ACTIONS } from './voiceCommands';
import { buildLiveLocationFarmRecord } from '../services/locationPlotService';

test('geo: polygon area calculation produces accurate hectares for a 2ha rectangle', () => {
  const rect = createDefaultRectangleAroundPoint(25.5542, 84.8726, 2.0);
  const area = calculatePolygonAreaHectares(rect);
  assert.ok(Math.abs(area - 2.0) < 0.05, `Expected ~2.0 ha, got ${area}`);
  assert.equal(isValidCoordinates(25.5542, 84.8726), true);
  assert.equal(isValidCoordinates(95, 84.8726), false);
  assert.ok(searchVillagePresets('Bihta').length >= 1);
});

test('locationPlotService: builds live GPS plot with owner name and NO fabricated boundary', () => {
  const withGeo = buildLiveLocationFarmRecord({
    lat: 26.8467,
    lng: 80.9462,
    farmerName: 'Amit Kumar',
    ownerId: 'demo-user',
    areaHectares: 2.0,
    geoInfo: { village: 'Chinhat', district: 'Lucknow', state: 'Uttar Pradesh' },
    language: 'en',
  });
  assert.equal(withGeo.farmerName, 'Amit Kumar');
  assert.ok(withGeo.farmName.includes('Amit Kumar'));
  assert.equal(withGeo.village, 'Chinhat');
  assert.equal(withGeo.district, 'Lucknow');
  // Phase 1: a GPS fix is a location, not a boundary — nothing is invented.
  assert.equal(withGeo.boundaryPoints.length, 0);
  assert.equal(withGeo.areaHectares, 0);

  // When the farmer supplies a real boundary, its true area is used.
  const drawn = createDefaultRectangleAroundPoint(26.8467, 80.9462, 1.5);
  const withBoundary = buildLiveLocationFarmRecord({
    lat: 26.8467,
    lng: 80.9462,
    farmerName: 'Amit Kumar',
    ownerId: 'demo-user',
    boundaryPoints: drawn,
    geoInfo: null,
    language: 'en',
  });
  assert.equal(withBoundary.boundaryPoints.length, 4);
  assert.ok(Math.abs(withBoundary.areaHectares - 1.5) < 0.05);

  const withoutGeo = buildLiveLocationFarmRecord({
    lat: 26.8467,
    lng: 80.9462,
    farmerName: 'Sita Devi',
    ownerId: 'demo-user',
    geoInfo: null,
    language: 'hi',
  });
  assert.equal(withoutGeo.farmerName, 'Sita Devi');
  assert.ok(withoutGeo.village.includes('26.8467'));
  assert.equal(withoutGeo.boundaryPoints.length, 0);
  assert.equal(withoutGeo.areaHectares, 0);
});

test('riskEngine: heavy rain + poor drainage increases heuristic risk index deterministically', () => {
  const severeResult = evaluateDeterministicCropRisk({
    cropType: 'Paddy (Rice)',
    cropStage: 'Flowering',
    drainageCondition: 'POOR',
    irrigationMethod: 'Canal',
    currentTempC: 33,
    humidityPct: 88,
    windKmh: 38,
    dailyForecast: Array.from({ length: 7 }, (_, i) => ({
      date: `2026-11-${22 + i}`,
      tempMaxC: 33,
      tempMinC: 24,
      rainfallMm: i < 3 ? 45 : 10,
      humidityMaxPct: 88,
      windMaxKmh: 38,
      weatherCode: 65,
    })),
  });
  assert.equal(severeResult.ruleVersion, RISK_RULE_VERSION);
  assert.equal(severeResult.isHeuristic, true);
  assert.ok(severeResult.riskIndex >= 65, `Expected high/severe risk index, got ${severeResult.riskIndex}`);
  assert.ok(severeResult.riskCategory === 'HIGH' || severeResult.riskCategory === 'SEVERE');

  const lowResult = evaluateDeterministicCropRisk({
    cropType: 'Wheat',
    cropStage: 'Vegetative',
    drainageCondition: 'GOOD',
    irrigationMethod: 'Tube Well',
    currentTempC: 24,
    humidityPct: 55,
    windKmh: 10,
    dailyForecast: Array.from({ length: 7 }, (_, i) => ({
      date: `2026-11-${22 + i}`,
      tempMaxC: 25,
      tempMinC: 14,
      rainfallMm: 2,
      humidityMaxPct: 58,
      windMaxKmh: 12,
      weatherCode: 1,
    })),
  });
  assert.ok(lowResult.riskIndex < 30, `Expected low risk index, got ${lowResult.riskIndex}`);
  assert.equal(lowResult.riskCategory, 'LOW');
});

test('financialSimulator: calculates gross value, avoided loss, and net benefit accurately', () => {
  const out = calculateFinancialScenario({
    areaHectares: 2,
    expectedYieldQuintalsPerHa: 45,
    expectedPricePerQuintal: 2300,
    baselineLossPct: 30,
    interventionCost: 8000,
    residualLossPct: 10,
  });
  assert.equal(out.isHypothetical, true);
  assert.equal(out.grossCropValue, 207000);
  assert.equal(out.baselineScenarioLoss, 62100);
  assert.equal(out.postInterventionScenarioLoss, 20700);
  assert.equal(out.potentialAvoidedLoss, 41400);
  assert.equal(out.potentialNetBenefit, 33400);
  assert.equal(out.bands.length, 3);
});

test('resourceOptimizer: obeys supply and budget constraints deterministically', () => {
  const result = optimizeDistrictResources(
    [
      { id: 'v1', villageName: 'Bihta', cropAreaHa: 120, riskScore: 85, primaryHazard: 'Flood', isSimulated: true },
      { id: 'v2', villageName: 'Maner', cropAreaHa: 90, riskScore: 60, primaryHazard: 'Waterlogging', isSimulated: true },
    ],
    [
      { id: 'r1', resourceType: 'Diesel Dewatering Pump', unit: 'unit', availableQuantity: 10, costPerUnit: 12000, hectaresCoveredPerUnit: 15, mitigationWeight: 0.85 },
      { id: 'r2', resourceType: 'Drainage Clearing Kit', unit: 'kit', availableQuantity: 20, costPerUnit: 3000, hectaresCoveredPerUnit: 6, mitigationWeight: 0.7 },
    ],
    150000
  );
  assert.equal(result.isSimulated, true);
  assert.ok(result.totalAllocatedCost <= 150000);
  assert.ok(result.totalProtectedAreaHa > 0);
  assert.ok(result.allocations.length > 0);
});

test('voiceCommands: parses bilingual English and Hindi commands and conversational chat', () => {
  const en = parseVoiceCommandDeterministic('Check my crop risk');
  assert.equal(en?.action, 'CHECK_RISK');
  const hi = parseVoiceCommandDeterministic('मौसम दिखाओ');
  assert.equal(hi?.action, 'SHOW_WEATHER');
  const chat = parseVoiceCommandDeterministic('नमस्ते कृषक, कैसे हो');
  assert.equal(chat?.action, 'CHAT_REPLY');
  const lang = parseVoiceCommandDeterministic('भाषा बदलें हिंदी');
  assert.equal(lang?.action, 'CHANGE_LANGUAGE');
  assert.equal(ALLOWED_VOICE_ACTIONS.length, 17);
});

test('voiceCommands Phase 11: bilingual disaster / saved-lands / alerts intents resolve to real navigation actions', () => {
  const floodEn = parseVoiceCommandDeterministic('Show the flood map');
  assert.equal(floodEn?.action, 'OPEN_FLOOD_MAP');
  assert.equal(floodEn?.disasterType, 'FLOOD');

  const floodHi = parseVoiceCommandDeterministic('बाढ़ का नक्शा दिखाओ');
  assert.equal(floodHi?.action, 'OPEN_FLOOD_MAP');

  const landsEn = parseVoiceCommandDeterministic('Show my saved lands');
  assert.equal(landsEn?.action, 'SHOW_MY_LANDS');

  const landsHi = parseVoiceCommandDeterministic('मेरी ज़मीन दिखाओ');
  assert.equal(landsHi?.action, 'SHOW_MY_LANDS');

  const highRiskEn = parseVoiceCommandDeterministic('Show the highest-risk areas');
  assert.equal(highRiskEn?.action, 'SHOW_HIGH_RISK_AREAS');

  const highRiskHi = parseVoiceCommandDeterministic('सबसे ज्यादा खतरे वाले इलाके दिखाओ');
  assert.equal(highRiskHi?.action, 'SHOW_HIGH_RISK_AREAS');

  const myFarmEn = parseVoiceCommandDeterministic('What is my farm risk?');
  assert.equal(myFarmEn?.action, 'SHOW_MY_FARM_RISK');

  const myFarmHi = parseVoiceCommandDeterministic('मेरे खेत का जोखिम बताओ');
  assert.equal(myFarmHi?.action, 'SHOW_MY_FARM_RISK');

  const alertsEn = parseVoiceCommandDeterministic('Read my alerts');
  assert.equal(alertsEn?.action, 'READ_ALERTS');

  const alertsHi = parseVoiceCommandDeterministic('मेरे अलर्ट पढ़ो');
  assert.equal(alertsHi?.action, 'READ_ALERTS');
});

import {
  convertAreaToHectares,
  detectIndianCropSeason,
  recommendCropsForPlot,
} from './sowingAdvisor';
import { generatePlotLinkedAlerts, formatKhataKhesraTag } from './plotAlerts';
import type { FarmRecord } from '../services/demoData';

test('sowingAdvisor: converts Acre/Bigha accurately and recommends seasonal Rabi/Kharif crops', () => {
  assert.ok(Math.abs(convertAreaToHectares(2.5, 'ACRE') - 1.01) < 0.02);
  assert.ok(Math.abs(convertAreaToHectares(4, 'BIGHA_STANDARD') - 1.01) < 0.02);

  assert.equal(detectIndianCropSeason(new Date('2026-11-22')).season, 'RABI');
  assert.equal(detectIndianCropSeason(new Date('2026-07-15')).season, 'KHARIF');

  const rabiPlan = recommendCropsForPlot({
    soilType: 'Alluvial Loam',
    drainageCondition: 'GOOD',
    irrigationMethod: 'Tube Well',
    currentTempC: 21,
    referenceDate: new Date('2026-11-22'),
  });
  assert.equal(rabiPlan.season, 'RABI');
  assert.ok(rabiPlan.recommendations.some((r) => r.cropType === 'Wheat'));
  assert.ok(rabiPlan.recommendations[0].fitScore >= 75);

  const poorDrainageRabi = recommendCropsForPlot({
    soilType: 'Sandy Loam',
    drainageCondition: 'POOR',
    irrigationMethod: 'Rainfed (Unirrigated)',
    currentTempC: 22,
    referenceDate: new Date('2026-11-22'),
  });
  assert.ok(poorDrainageRabi.recommendations.some((r) => Boolean(r.cautionEn)));
});

test('plotAlerts: generates Khata/Khesra tagged updates, weather hazards, and preserves read state', () => {
  const sampleFarm: FarmRecord = {
    id: 'farm-khata-test',
    ownerId: 'demo-user',
    farmerName: 'Ramesh Verma',
    state: 'Bihar',
    district: 'Patna',
    village: 'Bihta',
    tehsil: 'Bihta Anchal',
    khataNumber: '148',
    khesraNumber: '512/3',
    soilType: 'Alluvial Loam',
    farmName: 'Khata 148 / Khesra 512/3 — Bihta',
    cropType: 'Wheat',
    plantingDate: '2026-11-22',
    cropStage: 'Seedling / Nursery',
    areaHectares: 1.5,
    irrigationMethod: 'Tube Well',
    drainageCondition: 'MODERATE',
    expectedYieldQuintalsPerHa: 45,
    expectedPricePerQuintal: 2425,
    centerLat: 25.5542,
    centerLng: 84.8726,
    boundaryPoints: createDefaultRectangleAroundPoint(25.5542, 84.8726, 1.5),
    isDemo: false,
    createdAt: '2026-11-22T07:00:00.000Z',
    updatedAt: '2026-11-22T07:00:00.000Z',
  };

  assert.equal(formatKhataKhesraTag(sampleFarm), 'Khata 148 / Khesra 512/3');

  const sowingPlan = recommendCropsForPlot({
    soilType: 'Alluvial Loam',
    drainageCondition: 'MODERATE',
    irrigationMethod: 'Tube Well',
    referenceDate: new Date('2026-11-22'),
  });

  const alerts = generatePlotLinkedAlerts({
    farms: [sampleFarm],
    activeFarm: sampleFarm,
    weather: {
      farmId: sampleFarm.id,
      lat: 25.5542,
      lng: 84.8726,
      provider: 'Open-Meteo Weather API',
      fetchedAt: '2026-11-22T07:00:00.000Z',
      isStaleCache: false,
      currentTempC: 26,
      humidityPct: 86,
      rainfallMm: 5,
      windKmh: 32,
      weatherCode: 63,
      daily: [
        {
          date: '2026-11-22',
          tempMaxC: 27,
          tempMinC: 18,
          rainfallMm: 38,
          humidityMaxPct: 88,
          windMaxKmh: 32,
          weatherCode: 65,
        },
      ],
    },
    risk: null,
    sowingPlan,
    readAlertIds: [`alert-parcel-${sampleFarm.id}-148-512/3`],
  });

  assert.ok(alerts.length >= 4);
  assert.ok(alerts.some((a) => a.titleEn.includes('Khata 148 / Khesra 512/3')));
  assert.ok(alerts.some((a) => a.id.startsWith('alert-rain-')));
  const parcelAlert = alerts.find((a) => a.id.startsWith('alert-parcel-'));
  assert.equal(parcelAlert?.isRead, true);
});

import { getOfficialBhulekhPortal, deriveInitialPlotPlacement } from './bhulekhPortals';

test('bhulekhPortals: resolves state official Bhulekh portals and derives deterministic real-field placement', () => {
  const bihar = getOfficialBhulekhPortal('Bihar');
  assert.ok(bihar.url.includes('biharbhumi.bihar.gov.in'));
  const up = getOfficialBhulekhPortal('Uttar Pradesh');
  assert.ok(up.url.includes('upbhulekh.gov.in'));
  const fallback = getOfficialBhulekhPortal('Unknown State');
  assert.ok(fallback.url.includes('dilrmp.gov.in'));

  const sampleOsmPoly = {
    id: 'osm-way-101',
    name: 'Mapped Field #101',
    landuse: 'farmland',
    areaHectares: 1.85,
    centerLat: 25.556,
    centerLng: 84.874,
    points: createDefaultRectangleAroundPoint(25.556, 84.874, 1.85),
  };

  const withOsm = deriveInitialPlotPlacement({
    villageLat: 25.5542,
    villageLng: 84.8726,
    khataNumber: '148',
    khesraNumber: '512/3',
    requestedAreaHa: 2.0,
    osmFarmlandPolygons: [sampleOsmPoly],
  });
  assert.equal(withOsm.placementSource, 'OSM_FARMLAND_POLYGON');
  assert.equal(withOsm.matchedOsmPolygon?.id, 'osm-way-101');

  const withoutOsmA = deriveInitialPlotPlacement({
    villageLat: 25.5542,
    villageLng: 84.8726,
    khataNumber: '148',
    khesraNumber: '512/3',
    requestedAreaHa: 2.0,
    osmFarmlandPolygons: [],
  });
  const withoutOsmB = deriveInitialPlotPlacement({
    villageLat: 25.5542,
    villageLng: 84.8726,
    khataNumber: '148',
    khesraNumber: '512/4',
    requestedAreaHa: 2.0,
    osmFarmlandPolygons: [],
  });
  // Phase 1 / Phase 7: with no mapped OSM farmland polygon we never fabricate a
  // parcel. We only suggest a deterministic village-belt focus point and require
  // the farmer to draw or import the real boundary.
  assert.equal(withoutOsmA.placementSource, 'VILLAGE_FOCUS_MANUAL_REQUIRED');
  assert.equal(withoutOsmA.boundaryPoints.length, 0);
  assert.equal(withoutOsmA.matchedOsmPolygon, null);
  assert.equal(withoutOsmB.boundaryPoints.length, 0);
  // The focus point is a deterministic hash of the khata/khesra pair, so distinct
  // plots still land on distinct focus points — but no geometry is invented.
  assert.notEqual(withoutOsmA.centerLat, withoutOsmB.centerLat);
});



