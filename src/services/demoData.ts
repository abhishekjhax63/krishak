import { createDefaultRectangleAroundPoint, type LatLngPoint } from '../utils/geo';
import type { DrainageCondition } from '../utils/riskEngine';
import type { DisasterType } from '../utils/disasterIntelligence';
import type { ResourceSupplyItem, VillageExposureItem } from '../utils/resourceOptimizer';

/** Per-land alert preferences (Phase 5). */
export interface LandAlertPreferences {
  enabled: boolean;
  hazards: DisasterType[];
  minSeverity: 'MODERATE' | 'HIGH' | 'SEVERE';
}

export const DEFAULT_LAND_ALERT_PREFS: LandAlertPreferences = {
  enabled: true,
  hazards: ['FLOOD', 'HEAVY_RAINFALL', 'DROUGHT', 'HEATWAVE', 'STRONG_WIND'],
  minSeverity: 'MODERATE',
};

/** How a saved boundary was produced (Phase 9 — boundary provenance). */
export type BoundarySource =
  | 'MANUAL_DRAWN'
  | 'GPS_RECORDED'
  | 'IMPORTED_GEOMETRY'
  | 'AI_ASSISTED_ESTIMATE'
  | 'OFFICIAL_CADASTRAL';

/** A hand-drawn or GPS polygon is never proof of legal ownership. */
export type LandVerificationStatus = 'UNVERIFIED' | 'USER_CONFIRMED';

export interface FarmRecord {
  id: string;
  ownerId: string;
  farmerName: string;
  state: string;
  district: string;
  village: string;
  tehsil?: string;
  khataNumber?: string;
  khesraNumber?: string;
  soilType?: string;
  farmName: string;
  cropType: string;
  plantingDate: string;
  cropStage: string;
  areaHectares: number;
  irrigationMethod: string;
  drainageCondition: DrainageCondition;
  expectedYieldQuintalsPerHa: number;
  expectedPricePerQuintal: number;
  centerLat: number;
  centerLng: number;
  boundaryPoints: LatLngPoint[];
  /** Phase 5 — per-land alert preferences. */
  alertPreferences?: LandAlertPreferences;
  /** Phase 9/10 — provenance of the stored boundary. */
  boundarySource?: BoundarySource;
  /** Whether the farmer explicitly reviewed and confirmed the boundary. */
  verificationStatus?: LandVerificationStatus;
  /** Mean GPS accuracy (metres) when the boundary came from Walk My Field. */
  gpsAccuracyM?: number;
  /** Cached perimeter (metres) so lists/notifications don't recompute it. */
  perimeterM?: number;
  /** Free-text field notes entered by the farmer. */
  landNotes?: string;
  /** Phase 20 — opt-in for background hazard monitoring of this land. */
  monitoringEnabled?: boolean;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AlertItem {
  id: string;
  farmId: string;
  titleEn: string;
  titleHi: string;
  messageEn: string;
  messageHi: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  isRead: boolean;
  createdAt: string;
}

export interface ObservationRecord {
  id: string;
  farmId: string;
  cropType: string;
  stage: string;
  note: string;
  createdAt: string;
}

export interface CropScreeningRecord {
  id: string;
  farmId: string;
  cropType: string;
  imageName: string;
  summary: string;
  visualObservations: string[];
  possibleConditions: string[];
  uncertaintyDisclosure: string;
  conservativeNextSteps: string[];
  whenToConsultExpert: string;
  modelUsed: string;
  createdAt: string;
}

export interface SavedScenarioRecord {
  id: string;
  farmId: string;
  scenarioName: string;
  grossCropValue: number;
  baselineScenarioLoss: number;
  postInterventionScenarioLoss: number;
  potentialAvoidedLoss: number;
  potentialNetBenefit: number;
  createdAt: string;
}

export const DEMO_FARMS: FarmRecord[] = [
  {
    id: 'demo-bihar-paddy-1',
    ownerId: 'demo-user',
    farmerName: 'Rajeshwar Prasad (Demo)',
    state: 'Bihar',
    district: 'Patna',
    village: 'Bihta',
    tehsil: 'Bihta Anchal',
    khataNumber: '142',
    khesraNumber: '418/2',
    soilType: 'Alluvial Loam',
    farmName: 'Son Canal Paddy Plot 1',
    cropType: 'Paddy (Rice)',
    plantingDate: '2026-07-08',
    cropStage: 'Flowering / Panicle Initiation',
    areaHectares: 2.4,
    irrigationMethod: 'Canal + Borewell',
    drainageCondition: 'MODERATE',
    expectedYieldQuintalsPerHa: 48,
    expectedPricePerQuintal: 2320,
    centerLat: 25.5542,
    centerLng: 84.8726,
    boundaryPoints: createDefaultRectangleAroundPoint(25.5542, 84.8726, 2.4),
    boundarySource: 'MANUAL_DRAWN',
    verificationStatus: 'USER_CONFIRMED',
    perimeterM: 620,
    landNotes: 'Demo plot. Canal-fed lowland; check outlet bunds before heavy rain.',
    monitoringEnabled: true,
    isDemo: true,
    createdAt: '2026-07-08T08:30:00.000Z',
    updatedAt: '2026-11-20T09:15:00.000Z',
  },
  {
    id: 'demo-bihar-nalanda-2',
    ownerId: 'demo-user',
    farmerName: 'Rajeshwar Prasad (Demo)',
    state: 'Bihar',
    district: 'Nalanda',
    village: 'Silao',
    tehsil: 'Silao Anchal',
    khataNumber: '89',
    khesraNumber: '205',
    soilType: 'Clay Loam',
    farmName: 'Silao High-Ground Wheat Plot',
    cropType: 'Wheat',
    plantingDate: '2026-11-10',
    cropStage: 'Crown Root Initiation',
    areaHectares: 1.6,
    irrigationMethod: 'Tube Well',
    drainageCondition: 'GOOD',
    expectedYieldQuintalsPerHa: 42,
    expectedPricePerQuintal: 2425,
    centerLat: 25.0882,
    centerLng: 85.4241,
    boundaryPoints: createDefaultRectangleAroundPoint(25.0882, 85.4241, 1.6),
    boundarySource: 'MANUAL_DRAWN',
    verificationStatus: 'USER_CONFIRMED',
    perimeterM: 506,
    landNotes: 'Demo plot. High ground, good drainage; tube-well irrigated.',
    monitoringEnabled: true,
    isDemo: true,
    createdAt: '2026-11-10T07:45:00.000Z',
    updatedAt: '2026-11-20T09:15:00.000Z',
  },
];

export const DEMO_ALERTS: AlertItem[] = [
  {
    id: 'alert-demo-1',
    farmId: 'demo-bihar-paddy-1',
    titleEn: 'Drainage Channel Check Recommended (Demo)',
    titleHi: 'जल निकासी नाली की जांच की सलाह (डेमो)',
    messageEn: 'Moderate drainage detected on Son Canal Paddy Plot 1. Inspect outlet bunds prior to any forecasted shower.',
    messageHi: 'सोन नहर धान प्लॉट 1 पर मध्यम जल निकासी दर्ज है। बारिश के पूर्वानुमान से पहले मेड़ नाली साफ रखें।',
    severity: 'WARNING',
    isRead: false,
    createdAt: '2026-11-21T06:00:00.000Z',
  },
  {
    id: 'alert-demo-2',
    farmId: 'demo-bihar-paddy-1',
    titleEn: 'Flowering Stage Scouting Reminder (Demo)',
    titleHi: 'फूल आने की अवस्था में खेत निरीक्षण (डेमो)',
    messageEn: 'Check lower leaf sheaths every 48 hours during high morning dew and log observations in Digital Twin.',
    messageHi: 'सुबह की ओस के दौरान हर 48 घंटे में निचली पत्तियों की जांच करें और डिजिटल ट्विन में दर्ज करें।',
    severity: 'INFO',
    isRead: false,
    createdAt: '2026-11-20T14:30:00.000Z',
  },
];

export const DEMO_OBSERVATIONS: ObservationRecord[] = [
  {
    id: 'obs-demo-1',
    farmId: 'demo-bihar-paddy-1',
    cropType: 'Paddy (Rice)',
    stage: 'Flowering / Panicle Initiation',
    note: 'Uniform panicle emergence across north and central bunds; standing water level maintained at ~4 cm.',
    createdAt: '2026-11-19T10:20:00.000Z',
  },
  {
    id: 'obs-demo-2',
    farmId: 'demo-bihar-paddy-1',
    cropType: 'Paddy (Rice)',
    stage: 'Active Tillering',
    note: 'Bund weeds cleared manually; no visible stem borer dead-heart clusters observed.',
    createdAt: '2026-10-12T09:00:00.000Z',
  },
];

export interface SimulatedDistrictVillage extends VillageExposureItem {
  state: string;
  district: string;
  lat: number;
  lng: number;
  floodDepthLabel: string;
}

export const SIMULATED_DISASTER_VILLAGES: SimulatedDistrictVillage[] = [
  {
    id: 'sim-v-bihta',
    state: 'Bihar',
    district: 'Patna',
    villageName: 'Bihta (Simulated)',
    lat: 25.5542,
    lng: 84.8726,
    cropAreaHa: 340,
    riskScore: 84,
    primaryHazard: 'Flood & Waterlogging (Simulated)',
    floodDepthLabel: '0.45m simulated surge scenario',
    isSimulated: true,
  },
  {
    id: 'sim-v-maner',
    state: 'Bihar',
    district: 'Patna',
    villageName: 'Maner (Simulated)',
    lat: 25.6471,
    lng: 84.8781,
    cropAreaHa: 410,
    riskScore: 91,
    primaryHazard: 'Riverine Overflow (Simulated)',
    floodDepthLabel: '0.65m simulated surge scenario',
    isSimulated: true,
  },
  {
    id: 'sim-v-danapur',
    state: 'Bihar',
    district: 'Patna',
    villageName: 'Danapur Diara (Simulated)',
    lat: 25.6352,
    lng: 85.0419,
    cropAreaHa: 280,
    riskScore: 76,
    primaryHazard: 'Heavy Rain Runoff (Simulated)',
    floodDepthLabel: '0.30m simulated waterlogging',
    isSimulated: true,
  },
  {
    id: 'sim-v-paliganj',
    state: 'Bihar',
    district: 'Patna',
    villageName: 'Paliganj (Simulated)',
    lat: 25.3238,
    lng: 84.8191,
    cropAreaHa: 220,
    riskScore: 58,
    primaryHazard: 'Moderate Drainage Stress (Simulated)',
    floodDepthLabel: '0.15m simulated pooling',
    isSimulated: true,
  },
  {
    id: 'sim-v-masaurhi',
    state: 'Bihar',
    district: 'Patna',
    villageName: 'Masaurhi (Simulated)',
    lat: 25.3492,
    lng: 85.0332,
    cropAreaHa: 195,
    riskScore: 44,
    primaryHazard: 'Dry Spell Watch (Simulated)',
    floodDepthLabel: 'Moisture deficit watch',
    isSimulated: true,
  },
];

export const SIMULATED_RESOURCE_INVENTORY: ResourceSupplyItem[] = [
  {
    id: 'res-pump-5hp',
    resourceType: '5HP Portable Dewatering Pump',
    unit: 'unit',
    availableQuantity: 18,
    costPerUnit: 14500,
    hectaresCoveredPerUnit: 22,
    mitigationWeight: 0.9,
  },
  {
    id: 'res-drain-kit',
    resourceType: 'Bund & Drainage Restoration Kit',
    unit: 'kit',
    availableQuantity: 45,
    costPerUnit: 3200,
    hectaresCoveredPerUnit: 8,
    mitigationWeight: 0.72,
  },
  {
    id: 'res-seed-pack',
    resourceType: 'Submergence-Tolerant Re-Sowing Seed Pack',
    unit: 'pack',
    availableQuantity: 60,
    costPerUnit: 2400,
    hectaresCoveredPerUnit: 5,
    mitigationWeight: 0.65,
  },
  {
    id: 'res-tarpaulin',
    resourceType: 'Harvest Protection Tarpaulin & Grain Bag Set',
    unit: 'set',
    availableQuantity: 80,
    costPerUnit: 1500,
    hectaresCoveredPerUnit: 4,
    mitigationWeight: 0.55,
  },
];
