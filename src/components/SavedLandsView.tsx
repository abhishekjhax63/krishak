import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Bell,
  Crosshair,
  Droplets,
  FileText,
  Landmark,
  Layers,
  Map as MapIcon,
  MapPin,
  Pencil,
  Plus,
  Ruler,
  Save,
  ScanLine,
  ShieldAlert,
  Sparkles,
  Sprout,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_LAND_ALERT_PREFS,
  type BoundarySource,
  type FarmRecord,
  type LandAlertPreferences,
} from '../services/demoData';
import type { RiskHistoryEntry } from '../services/riskHistory';
import {
  calculatePolygonAreaAcres,
  calculatePolygonAreaHectares,
  calculatePolygonPerimeterM,
  isValidCoordinates,
  type LatLngPoint,
} from '../utils/geo';
import { validateBoundary } from '../utils/geometry';
import { DISASTER_TYPES, DISASTER_TYPE_MAP, severityToBand, RISK_BAND_STYLE } from '../utils/disasterIntelligence';
import {
  LandBoundaryEditor,
  type LandBoundaryUpdate,
} from './LandBoundaryEditor';
import {
  AnimatedStatistic,
  BentoGrid,
  BentoItem,
  Chip,
  EmptyState,
  ErrorState,
  PremiumButton,
  PremiumCard,
  RiskIndicator,
  SectionHeader,
  TabBar,
  cx,
  riskLevelFromSeverity,
} from './ui';

const CROP_OPTIONS = [
  'Paddy (Rice)',
  'Wheat',
  'Maize',
  'Mustard',
  'Potato',
  'Sugarcane',
  'Soybean',
  'Gram (Chickpea)',
  'Onion',
];

const STAGE_OPTIONS = [
  'Seedling / Nursery',
  'Vegetative / Tillering',
  'Crown Root Initiation',
  'Flowering / Panicle Initiation',
  'Grain Filling / Pod Development',
  'Ripening / Pre-Harvest',
];

const IRRIGATION_OPTIONS = [
  'Canal + Borewell',
  'Tube Well',
  'Drip Irrigation',
  'Sprinkler',
  'Rainfed (Unirrigated)',
];

const SOIL_OPTIONS = ['Alluvial Loam', 'Clay Loam', 'Sandy Loam', 'Black Cotton (Regur)', 'Red Lateritic'];

export interface SavedLandsViewProps {
  language: 'en' | 'hi';
  farms: FarmRecord[];
  activeFarm: FarmRecord;
  farmerName: string;
  isDemoMode: boolean;
  currentUserId: string | null;
  riskHistory: RiskHistoryEntry[];
  onSelectFarm: (id: string) => void;
  onSaveFarm: (record: FarmRecord, isNew: boolean) => Promise<void>;
  onDeleteFarm: (id: string) => Promise<void>;
  onUpdateBoundary: (
    farmId: string,
    points: LatLngPoint[],
    areaHa: number,
    center: LatLngPoint,
    source?: BoundarySource,
    gpsAccuracyM?: number
  ) => void;
  onOpenOnMap: (farmId: string) => void;
  /** Phase 11 — open the KRISHAK AI assistant focused on this land. */
  onAskKrishak?: (farmId: string) => void;
  /** Phase 11 — generate a report for this land. */
  onGenerateReport?: (farmId: string) => void;
  pendingLiveLocation?: {
    lat: number;
    lng: number;
    accuracyM: number;
    geoInfo: { village?: string; district?: string; state?: string } | null;
  } | null;
  onConsumePendingLocation?: () => void;
}

interface LandDraft {
  farmerName: string;
  state: string;
  district: string;
  village: string;
  tehsil: string;
  khataNumber: string;
  khesraNumber: string;
  soilType: string;
  farmName: string;
  cropType: string;
  plantingDate: string;
  cropStage: string;
  areaHectares: string;
  irrigationMethod: string;
  drainageCondition: FarmRecord['drainageCondition'];
  expectedYieldQuintalsPerHa: string;
  expectedPricePerQuintal: string;
  centerLat: string;
  centerLng: string;
  landNotes: string;
}

type FarmRiskItem = RiskHistoryEntry['items'][number];
type PassportTab = 'overview' | 'soil' | 'crops' | 'water' | 'risk';

function draftFromFarm(farm: FarmRecord): LandDraft {
  return {
    farmerName: farm.farmerName,
    state: farm.state,
    district: farm.district,
    village: farm.village,
    tehsil: farm.tehsil || '',
    khataNumber: farm.khataNumber || '',
    khesraNumber: farm.khesraNumber || '',
    soilType: farm.soilType || 'Alluvial Loam',
    farmName: farm.farmName,
    cropType: farm.cropType,
    plantingDate: farm.plantingDate,
    cropStage: farm.cropStage,
    areaHectares: String(farm.areaHectares),
    irrigationMethod: farm.irrigationMethod,
    drainageCondition: farm.drainageCondition,
    expectedYieldQuintalsPerHa: String(farm.expectedYieldQuintalsPerHa),
    expectedPricePerQuintal: String(farm.expectedPricePerQuintal),
    centerLat: String(farm.centerLat),
    centerLng: String(farm.centerLng),
    landNotes: farm.landNotes || '',
  };
}

/** Worst (highest risk-score) hazard recorded for one farm inside a cycle. */
function worstItemForFarm(entry: RiskHistoryEntry, farmId: string): FarmRiskItem | undefined {
  return entry.items
    .filter((i) => i.farmId === farmId)
    .sort((a, b) => b.riskScore - a.riskScore)[0];
}

const DISCLOSURE = {
  en: 'Saved land records are for agricultural monitoring only and are NOT a legal proof of land ownership or title. For legal records use the official Bhulekh / DILRMP portal.',
  hi: 'सहेजे गए भूमि रिकॉर्ड केवल कृषि निगरानी हेतु हैं और भूमि स्वामित्व या स्वत्व का कानूनी प्रमाण नहीं हैं। कानूनी रिकॉर्ड हेतु आधिकारिक भूलेख / DILRMP पोर्टल देखें।',
};

const BOUNDARY_SOURCE_LABEL: Record<BoundarySource, { en: string; hi: string }> = {
  MANUAL_DRAWN: { en: 'Manually drawn', hi: 'मैन्युअल रूप से बनाई' },
  GPS_RECORDED: { en: 'GPS walk recorded', hi: 'GPS चलकर रिकॉर्ड' },
  IMPORTED_GEOMETRY: { en: 'Imported (GeoJSON/KML)', hi: 'आयातित (GeoJSON/KML)' },
  AI_ASSISTED_ESTIMATE: { en: 'AI-assisted estimate', hi: 'AI सहायक अनुमान' },
  OFFICIAL_CADASTRAL: { en: 'Official cadastral record', hi: 'आधिकारिक भू-अभिलेख' },
};

export const SavedLandsView: React.FC<SavedLandsViewProps> = ({
  language,
  farms,
  activeFarm,
  farmerName,
  isDemoMode,
  currentUserId,
  riskHistory,
  onSelectFarm,
  onSaveFarm,
  onDeleteFarm,
  onUpdateBoundary,
  onOpenOnMap,
  onAskKrishak,
  onGenerateReport,
  pendingLiveLocation,
  onConsumePendingLocation,
}) => {
  const hi = language === 'hi';

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<LandDraft>(() => draftFromFarm(activeFarm));
  const [draftBoundary, setDraftBoundary] = useState<LatLngPoint[]>(activeFarm.boundaryPoints);
  const [draftSource, setDraftSource] = useState<BoundarySource>(
    activeFarm.boundarySource ?? 'MANUAL_DRAWN'
  );
  const [draftGpsAccuracy, setDraftGpsAccuracy] = useState<number | undefined>(activeFarm.gpsAccuracyM);
  const [boundaryReady, setBoundaryReady] = useState(activeFarm.boundaryPoints.length >= 3);
  const [draftPrefs, setDraftPrefs] = useState<LandAlertPreferences>(
    activeFarm.alertPreferences ?? DEFAULT_LAND_ALERT_PREFS
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [prefsLandId, setPrefsLandId] = useState<string | null>(null);
  const [pickerKey, setPickerKey] = useState(0);
  const [passportTab, setPassportTab] = useState<PassportTab>('overview');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [pendingRecord, setPendingRecord] = useState<FarmRecord | null>(null);

  const canEdit = (farm: FarmRecord) =>
    isDemoMode || farm.isDemo || !currentUserId || farm.ownerId === currentUserId;

  const activeLandHistory = useMemo(
    () => riskHistory.filter((h) => h.items.some((i) => i.farmId === activeFarm.id)).slice(0, 6),
    [riskHistory, activeFarm.id]
  );

  /* ---- Real aggregates derived purely from existing props (no invented data) ---- */
  const totalAreaHa = useMemo(
    () => farms.reduce((sum, f) => sum + (Number(f.areaHectares) || 0), 0),
    [farms]
  );
  const boundaryCount = useMemo(
    () => farms.filter((f) => f.boundaryPoints.length >= 3).length,
    [farms]
  );
  const worstRiskByFarm = useMemo(() => {
    const map = new Map<string, FarmRiskItem>();
    for (const entry of riskHistory) {
      for (const item of entry.items) {
        const current = map.get(item.farmId);
        if (!current || item.riskScore > current.riskScore) map.set(item.farmId, item);
      }
    }
    return map;
  }, [riskHistory]);
  const highRiskCount = useMemo(
    () =>
      activeLandHistory.filter((entry) => {
        const it = worstItemForFarm(entry, activeFarm.id);
        return it ? severityToBand(it.severity) === 'RED' : false;
      }).length,
    [activeLandHistory, activeFarm.id]
  );
  const activeWorst = worstRiskByFarm.get(activeFarm.id) ?? null;

  const passportTabs = (
    [
      { id: 'overview' as PassportTab, label: hi ? 'अवलोकन' : 'Overview', icon: <Landmark className="size-3.5" /> },
      { id: 'soil' as PassportTab, label: hi ? 'मिट्टी' : 'Soil', icon: <Layers className="size-3.5" /> },
      { id: 'crops' as PassportTab, label: hi ? 'फसलें' : 'Crops', icon: <Sprout className="size-3.5" /> },
      { id: 'water' as PassportTab, label: hi ? 'जल' : 'Water', icon: <Droplets className="size-3.5" /> },
      { id: 'risk' as PassportTab, label: hi ? 'जोखिम इतिहास' : 'Risk history', icon: <ShieldAlert className="size-3.5" /> },
    ] as Array<{ id: PassportTab; label: string; icon: React.ReactNode }>
  ).filter((t) => t.id !== 'soil' || Boolean(activeFarm.soilType));
  const safePassportTab: PassportTab = passportTabs.some((t) => t.id === passportTab)
    ? passportTab
    : 'overview';

  const openNew = () => {
    const owner = (farmerName || activeFarm.farmerName).replace(' (Demo)', '').trim();
    setEditingId(null);
    setDraft({
      ...draftFromFarm(activeFarm),
      farmerName: owner,
      farmName: '',
      cropType: 'Paddy (Rice)',
      cropStage: 'Seedling / Nursery',
      plantingDate: new Date().toISOString().slice(0, 10),
      areaHectares: '0',
      landNotes: '',
    });
    // Phase 1 — GPS gives a location, never an auto-created ~2 ha square.
    setDraftBoundary([]);
    setDraftSource('MANUAL_DRAWN');
    setDraftGpsAccuracy(undefined);
    setBoundaryReady(false);
    setDraftPrefs({ ...DEFAULT_LAND_ALERT_PREFS });
    setError(null);
    setNotice(null);
    setConfirmOpen(false);
    setConfirmChecked(false);
    setPickerKey((k) => k + 1);
    setEditorOpen(true);
  };

  const openEdit = (farm: FarmRecord) => {
    setEditingId(farm.id);
    setDraft(draftFromFarm(farm));
    setDraftBoundary(farm.boundaryPoints);
    setDraftSource(farm.boundarySource ?? 'MANUAL_DRAWN');
    setDraftGpsAccuracy(farm.gpsAccuracyM);
    setBoundaryReady(farm.boundaryPoints.length >= 3);
    setDraftPrefs(farm.alertPreferences ?? DEFAULT_LAND_ALERT_PREFS);
    setError(null);
    setNotice(null);
    setConfirmOpen(false);
    setConfirmChecked(false);
    setPickerKey((k) => k + 1);
    setEditorOpen(true);
  };

  useEffect(() => {
    if (!editorOpen) return;
    setError(null);
  }, [editorOpen]);

  // Phase 1 — a captured GPS fix opens the editor seeded with the location only.
  // No boundary is ever auto-generated; the farmer draws or confirms it.
  useEffect(() => {
    if (!pendingLiveLocation) return;
    const owner = (farmerName || activeFarm.farmerName).replace(' (Demo)', '').trim();
    setEditingId(null);
    setDraft({
      ...draftFromFarm(activeFarm),
      farmerName: owner,
      farmName: '',
      cropType: 'Paddy (Rice)',
      cropStage: 'Seedling / Nursery',
      plantingDate: new Date().toISOString().slice(0, 10),
      areaHectares: '0',
      landNotes: '',
      village: pendingLiveLocation.geoInfo?.village || '',
      district: pendingLiveLocation.geoInfo?.district || '',
      state: pendingLiveLocation.geoInfo?.state || activeFarm.state,
      centerLat: String(pendingLiveLocation.lat),
      centerLng: String(pendingLiveLocation.lng),
    });
    setDraftBoundary([]);
    setDraftSource('MANUAL_DRAWN');
    setDraftGpsAccuracy(pendingLiveLocation.accuracyM);
    setBoundaryReady(false);
    setDraftPrefs({ ...DEFAULT_LAND_ALERT_PREFS });
    setError(null);
    setConfirmOpen(false);
    setConfirmChecked(false);
    setPickerKey((k) => k + 1);
    setEditorOpen(true);
    setNotice(
      hi
        ? `GPS लोकेशन सेट (±${pendingLiveLocation.accuracyM} मी)। मानचित्र पर सीमा बनाकर सहेजें।`
        : `GPS location set (±${pendingLiveLocation.accuracyM} m). Draw the boundary on the map, then save.`
    );
    onConsumePendingLocation?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingLiveLocation]);

  const handleBoundaryUpdate = (update: LandBoundaryUpdate) => {
    setDraftBoundary(update.boundaryPoints);
    setDraftSource(update.source);
    setDraftGpsAccuracy(update.gpsAccuracyM);
    setDraft((d) => ({
      ...d,
      centerLat: String(update.center.lat),
      centerLng: String(update.center.lng),
      areaHectares: update.areaHectares > 0 ? update.areaHectares.toFixed(3) : '0',
    }));
  };

  const toggleHazard = (hazard: LandAlertPreferences['hazards'][number]) => {
    setDraftPrefs((p) => {
      const has = p.hazards.includes(hazard);
      const next = has ? p.hazards.filter((h) => h !== hazard) : [...p.hazards, hazard];
      return { ...p, hazards: next.length > 0 ? next : p.hazards };
    });
  };

  const handleSubmit = () => {
    const lat = Number(draft.centerLat);
    const lng = Number(draft.centerLng);
    if (!isValidCoordinates(lat, lng)) {
      setError(hi ? 'अक्षांश/देशांतर अमान्य है।' : 'Latitude / longitude are invalid.');
      return;
    }
    if (!draft.village.trim() || !draft.district.trim()) {
      setError(hi ? 'गाँव और ज़िला आवश्यक है।' : 'Village and district are required.');
      return;
    }
    if (!draft.farmName.trim()) {
      setError(hi ? 'भूमि का नाम आवश्यक है।' : 'A land name is required.');
      return;
    }
    // Phase 3 / Phase 9 — never save an invalid or missing polygon.
    if (draftBoundary.length < 3) {
      setError(
        hi
          ? 'कृपया मानचित्र पर अपने खेत की सीमा (कम से कम 3 कोने) बनाएँ।'
          : 'Please draw your field boundary (at least 3 corners) on the map.'
      );
      return;
    }
    const check = validateBoundary(draftBoundary);
    if (!check.valid) {
      setError(hi ? check.reasonHi : check.reasonEn);
      return;
    }

    const boundary = draftBoundary;
    const areaHa = calculatePolygonAreaHectares(boundary);
    const existing = editingId ? farms.find((f) => f.id === editingId) : null;
    const record: FarmRecord = {
      id: existing ? existing.id : `farm-${Date.now().toString(36)}`,
      ownerId: currentUserId || (isDemoMode ? 'demo-user' : `local-${Date.now()}`),
      farmerName: draft.farmerName.trim() || farmerName,
      state: draft.state.trim() || 'Bihar',
      district: draft.district.trim(),
      village: draft.village.trim(),
      tehsil: draft.tehsil.trim(),
      khataNumber: draft.khataNumber.trim(),
      khesraNumber: draft.khesraNumber.trim(),
      soilType: draft.soilType,
      farmName: draft.farmName.trim(),
      cropType: draft.cropType,
      plantingDate: draft.plantingDate,
      cropStage: draft.cropStage,
      areaHectares: Number(areaHa.toFixed(3)),
      irrigationMethod: draft.irrigationMethod,
      drainageCondition: draft.drainageCondition,
      expectedYieldQuintalsPerHa: Number(draft.expectedYieldQuintalsPerHa) || 40,
      expectedPricePerQuintal: Number(draft.expectedPricePerQuintal) || 2200,
      centerLat: lat,
      centerLng: lng,
      boundaryPoints: boundary,
      boundarySource: draftSource,
      verificationStatus: 'USER_CONFIRMED',
      gpsAccuracyM: draftGpsAccuracy,
      perimeterM: calculatePolygonPerimeterM(boundary),
      landNotes: draft.landNotes.trim(),
      monitoringEnabled: existing?.monitoringEnabled ?? true,
      alertPreferences: draftPrefs,
      isDemo: existing?.isDemo ?? isDemoMode,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    setError(null);
    setPendingRecord(record);
    setConfirmChecked(false);
    setConfirmOpen(true);
  };

  const handleConfirmSave = async () => {
    const record = pendingRecord;
    if (!record) return;
    const existing = editingId ? farms.find((f) => f.id === editingId) : null;
    await onSaveFarm(record, !existing);
    onUpdateBoundary(
      record.id,
      record.boundaryPoints,
      record.areaHectares,
      { lat: record.centerLat, lng: record.centerLng },
      record.boundarySource,
      record.gpsAccuracyM
    );
    setConfirmOpen(false);
    setPendingRecord(null);
    setEditorOpen(false);
    setNotice(
      existing
        ? hi
          ? `${record.farmName} अपडेट हो गया।`
          : `${record.farmName} updated successfully.`
        : hi
          ? `${record.farmName} (${record.areaHectares} हेक्टेयर) सहेजा गया।`
          : `${record.farmName} (${record.areaHectares} ha) saved successfully.`
    );
  };

  const handleSavePrefs = async (farm: FarmRecord) => {
    await onSaveFarm({ ...farm, alertPreferences: draftPrefs, updatedAt: new Date().toISOString() }, false);
    setPrefsLandId(null);
    setNotice(hi ? 'अलर्ट प्राथमिकताएँ सहेजी गईं।' : 'Alert preferences saved.');
  };

  const handleDelete = async (farm: FarmRecord) => {
    if (farms.length <= 1) {
      setNotice(hi ? 'कम से कम एक भूमि आवश्यक है।' : 'At least one land record is required.');
      return;
    }
    const ok = window.confirm(
      hi ? `${farm.farmName} को हटाना है?` : `Delete ${farm.farmName}?`
    );
    if (!ok) return;
    await onDeleteFarm(farm.id);
    setNotice(hi ? 'भूमि हटा दी गई।' : 'Land record deleted.');
  };

  return (
    <div className="space-y-6">
      {/* ============================ Page header ============================ */}
      <SectionHeader
        icon={<Landmark className="size-4" />}
        title={hi ? 'मेरी ज़मीन' : 'My Saved Lands'}
        subtitle={
          hi
            ? 'अपनी ज़मीन की सीमाएँ स्थायी रूप से सहेजें, सक्रिय भूमि चुनें और प्रत्येक भूमि के लिए अलर्ट सेट करें।'
            : 'Permanently save your farmland boundaries, choose an active land and configure alerts for each plot.'
        }
        action={
          <PremiumButton
            data-testid="saved-land-add-btn"
            onClick={openNew}
            icon={<Plus className="size-4" />}
          >
            {hi ? 'ज़मीन जोड़ें' : 'Add land'}
          </PremiumButton>
        }
      />

      {/* ========================= Legal disclosure ========================= */}
      <div className="kr-rise-in flex items-start gap-2.5 rounded-2xl border border-[color:var(--kr-metallic-gold)]/40 bg-[color:var(--kr-metallic-gold)]/10 px-4 py-3 text-xs text-[#7a5c14]">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        <span className="kr-body min-w-0">{hi ? DISCLOSURE.hi : DISCLOSURE.en}</span>
      </div>

      {/* ============================== Notice ============================== */}
      {notice && (
        <div className="kr-rise-in rounded-2xl border border-[color:var(--kr-deep-emerald)]/30 bg-[color:var(--kr-deep-emerald)]/10 px-4 py-3 text-xs font-semibold text-[#04513a]">
          {notice}
        </div>
      )}

      {/* ======================= Overview statistics ======================= */}
      <BentoGrid>
        <BentoItem span={3}>
          <AnimatedStatistic
            label={hi ? 'सहेजी गई भूमि' : 'Saved plots'}
            value={farms.length}
            unit={hi ? 'खेत' : 'plots'}
            icon={<MapPin className="size-4" />}
          />
        </BentoItem>
        <BentoItem span={3}>
          <AnimatedStatistic
            label={hi ? 'कुल क्षेत्र' : 'Total area'}
            value={totalAreaHa}
            unit="ha"
            decimals={2}
            icon={<Ruler className="size-4" />}
          />
        </BentoItem>
        <BentoItem span={3}>
          <AnimatedStatistic
            label={hi ? 'सीमा चिह्नित' : 'Boundary mapped'}
            value={boundaryCount}
            unit={hi ? 'भूखंड' : 'plots'}
            icon={<ScanLine className="size-4" />}
          />
        </BentoItem>
        <BentoItem span={3}>
          <AnimatedStatistic
            label={hi ? 'उच्च जोखिम चक्र' : 'High-risk cycles'}
            value={highRiskCount}
            unit={hi ? 'चक्र' : 'cycles'}
            tone="gold"
            icon={<ShieldAlert className="size-4" />}
          />
        </BentoItem>
      </BentoGrid>

      {/* ========================== Saved land grid ========================== */}
      <section>
        <SectionHeader
          icon={<MapPin className="size-4" />}
          title={hi ? 'सहेजी गई भूमि' : 'Saved plots'}
          subtitle={`${farms.length} ${hi ? 'भूखंड' : 'plots'}`}
        />
        {farms.length === 0 ? (
          <EmptyState
            icon={<MapPin className="size-6" />}
            title={hi ? 'अभी कोई भूमि सहेजी नहीं' : 'No lands saved yet'}
            description={
              hi
                ? 'शुरू करने के लिए अपनी पहली भूमि की सीमा जोड़ें।'
                : 'Add your first farm boundary to begin monitoring your land.'
            }
            action={
              <PremiumButton onClick={openNew} icon={<Plus className="size-4" />}>
                {hi ? 'ज़मीन जोड़ें' : 'Add land'}
              </PremiumButton>
            }
          />
        ) : (
          <div className="kr-stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {farms.map((farm) => {
              const isActive = farm.id === activeFarm.id;
              const editable = canEdit(farm);
              const prefs = farm.alertPreferences ?? DEFAULT_LAND_ALERT_PREFS;
              const worst = worstRiskByFarm.get(farm.id);
              return (
                <PremiumCard
                  as="article"
                  key={farm.id}
                  interactive
                  data-testid={`saved-land-card-${farm.id}`}
                  className={cx(
                    'flex flex-col p-4',
                    isActive &&
                      'border-[color:var(--kr-deep-emerald)] ring-1 ring-[color:var(--kr-deep-emerald)]/40'
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="kr-h3 truncate">{farm.farmName}</h3>
                      <p className="kr-caption mt-0.5 flex items-center gap-1">
                        <MapPin className="size-3.5 shrink-0" />
                        <span className="truncate">
                          {farm.village}, {farm.district}, {farm.state}
                        </span>
                      </p>
                    </div>
                    {isActive && (
                      <Chip tone="emerald" className="shrink-0">
                        <BadgeCheck className="size-3" />
                        {hi ? 'सक्रिय' : 'Active'}
                      </Chip>
                    )}
                  </div>

                  <p className="kr-caption mt-1.5 truncate">
                    {hi ? 'स्वामी' : 'Owner'}:{' '}
                    <span className="font-semibold text-[color:var(--kr-premium-ink)]">{farm.farmerName}</span>
                  </p>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <Chip
                      tone={prefs.enabled ? 'emerald' : 'neutral'}
                      dot={prefs.enabled ? 'var(--kr-risk-low)' : 'var(--kr-risk-unknown)'}
                    >
                      <Bell className="size-3" />
                      {prefs.enabled
                        ? `${prefs.hazards.length} ${hi ? 'खतरे' : 'hazards'}`
                        : hi
                          ? 'बंद'
                          : 'Off'}
                    </Chip>
                    <Chip>
                      <Sprout className="size-3" />
                      {farm.cropStage}
                    </Chip>
                    {farm.isDemo && <Chip tone="gold">{hi ? 'डेमो' : 'Demo'}</Chip>}
                  </div>

                  {worst && (
                    <div className="mt-2">
                      <RiskIndicator
                        size="sm"
                        level={riskLevelFromSeverity(worst.severity)}
                        label={`${DISASTER_TYPE_MAP[worst.hazardType].shortEn} · ${worst.severity}`}
                      />
                    </div>
                  )}

                  <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                    <div className="min-w-0">
                      <dt className="kr-label">{hi ? 'फसल' : 'Crop'}</dt>
                      <dd className="mt-0.5 truncate font-semibold text-[color:var(--kr-premium-ink)]">
                        {farm.cropType}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="kr-label">{hi ? 'क्षेत्र' : 'Area'}</dt>
                      <dd className="kr-num mt-0.5 font-semibold text-[color:var(--kr-premium-ink)]">
                        {farm.areaHectares} ha
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="kr-label">{hi ? 'खता/खेसरा' : 'Khata/Khesra'}</dt>
                      <dd className="kr-num mt-0.5 font-semibold text-[color:var(--kr-premium-ink)]">
                        {farm.khataNumber || '—'}/{farm.khesraNumber || '—'}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="kr-label">{hi ? 'जल निकासी' : 'Drainage'}</dt>
                      <dd className="mt-0.5 font-semibold text-[color:var(--kr-premium-ink)]">
                        {farm.drainageCondition}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-4 flex flex-1 items-end">
                    <div className="flex w-full flex-wrap gap-1.5">
                      {!isActive && (
                        <PremiumButton size="sm" variant="primary" onClick={() => onSelectFarm(farm.id)}>
                          {hi ? 'सक्रिय करें' : 'Set active'}
                        </PremiumButton>
                      )}
                      <PremiumButton
                        size="sm"
                        variant="secondary"
                        data-testid={`saved-land-map-${farm.id}`}
                        onClick={() => onOpenOnMap(farm.id)}
                        icon={<MapIcon className="size-3.5" />}
                      >
                        {hi ? 'नक्शे पर' : 'View on map'}
                      </PremiumButton>
                      {onAskKrishak && (
                        <PremiumButton
                          size="sm"
                          variant="ghost"
                          data-testid={`saved-land-ask-${farm.id}`}
                          onClick={() => onAskKrishak(farm.id)}
                          icon={<Sparkles className="size-3.5" />}
                        >
                          {hi ? 'KRISHAK AI' : 'Ask KRISHAK AI'}
                        </PremiumButton>
                      )}
                      {onGenerateReport && (
                        <PremiumButton
                          size="sm"
                          variant="ghost"
                          data-testid={`saved-land-report-${farm.id}`}
                          onClick={() => onGenerateReport(farm.id)}
                          icon={<FileText className="size-3.5" />}
                        >
                          {hi ? 'रिपोर्ट' : 'Report'}
                        </PremiumButton>
                      )}
                      {editable && (
                        <>
                          <PremiumButton
                            size="sm"
                            variant="secondary"
                            data-testid={`saved-land-edit-${farm.id}`}
                            onClick={() => openEdit(farm)}
                            icon={<Pencil className="size-3.5" />}
                          >
                            {hi ? 'संपादित' : 'Edit'}
                          </PremiumButton>
                          <PremiumButton
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setPrefsLandId(farm.id === prefsLandId ? null : farm.id);
                              setDraftPrefs(prefs);
                            }}
                            icon={<Bell className="size-3.5" />}
                          >
                            {hi ? 'अलर्ट' : 'Alerts'}
                          </PremiumButton>
                          <PremiumButton
                            size="sm"
                            variant="ghost"
                            data-testid={`saved-land-delete-${farm.id}`}
                            onClick={() => handleDelete(farm)}
                            icon={<Trash2 className="size-3.5 text-red-600" />}
                          >
                            {hi ? 'हटाएँ' : 'Delete'}
                          </PremiumButton>
                        </>
                      )}
                    </div>
                  </div>

                  {prefsLandId === farm.id && editable && (
                    <div className="mt-3 rounded-2xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] p-3">
                      <p className="kr-label font-bold">
                        {hi ? 'अलर्ट प्राथमिकताएँ' : 'Alert preferences'}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {DISASTER_TYPES.map((meta) => {
                          const on = draftPrefs.hazards.includes(meta.id);
                          return (
                            <button
                              key={meta.id}
                              type="button"
                              onClick={() => toggleHazard(meta.id)}
                              data-active={on}
                              className={cx(
                                'rounded-full px-2.5 py-1 text-[10px] font-bold transition-colors',
                                on
                                  ? 'bg-[color:var(--kr-deep-emerald)] text-white'
                                  : 'border border-[color:var(--kr-soft-border)] bg-white text-[color:var(--kr-secondary-text)]'
                              )}
                            >
                              {hi ? meta.labelHi : meta.labelEn}
                            </button>
                          );
                        })}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <label className="kr-label">
                          {hi ? 'न्यूनतम गंभीरता' : 'Min severity'}
                        </label>
                        <select
                          value={draftPrefs.minSeverity}
                          onChange={(e) =>
                            setDraftPrefs((p) => ({
                              ...p,
                              minSeverity: e.target.value as LandAlertPreferences['minSeverity'],
                            }))
                          }
                          className="rounded-lg border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface)] px-2 py-1 text-[11px] font-semibold text-[color:var(--kr-premium-ink)]"
                        >
                          <option value="MODERATE">{hi ? 'मध्यम' : 'Moderate'}</option>
                          <option value="HIGH">{hi ? 'उच्च' : 'High'}</option>
                          <option value="SEVERE">{hi ? 'गंभीर' : 'Severe'}</option>
                        </select>
                        <label className="kr-label ml-auto inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={draftPrefs.enabled}
                            onChange={(e) => setDraftPrefs((p) => ({ ...p, enabled: e.target.checked }))}
                          />
                          {hi ? 'सक्षम' : 'Enabled'}
                        </label>
                      </div>
                      <PremiumButton
                        size="sm"
                        className="mt-2"
                        onClick={() => handleSavePrefs(farm)}
                        icon={<Save className="size-3.5" />}
                      >
                        {hi ? 'सहेजें' : 'Save'}
                      </PremiumButton>
                    </div>
                  )}
                </PremiumCard>
              );
            })}
          </div>
        )}
      </section>

      {/* ==================== Land Passport (active plot) ==================== */}
      <section>
        <SectionHeader
          icon={<Landmark className="size-4" />}
          title={
            hi ? `भूमि पासपोर्ट — ${activeFarm.farmName}` : `Land Passport — ${activeFarm.farmName}`
          }
          subtitle={
            hi
              ? `${activeFarm.village}, ${activeFarm.district} · ${activeFarm.areaHectares} हेक्टेयर`
              : `${activeFarm.village}, ${activeFarm.district} · ${activeFarm.areaHectares} ha`
          }
          action={
            <PremiumButton
              size="sm"
              variant="secondary"
              onClick={() => onOpenOnMap(activeFarm.id)}
              icon={<MapIcon className="size-3.5" />}
            >
              {hi ? 'नक्शे पर देखें' : 'View on map'}
            </PremiumButton>
          }
        />
        <PremiumCard tone="ivory" className="p-4 sm:p-5">
          <TabBar tabs={passportTabs} active={safePassportTab} onChange={setPassportTab} />

          <div className="mt-4">
            {safePassportTab === 'overview' && (
              <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                <InfoTile label={hi ? 'स्वामी' : 'Owner'} value={activeFarm.farmerName} />
                <InfoTile
                  label={hi ? 'स्थान' : 'Location'}
                  value={`${activeFarm.village}${activeFarm.tehsil ? ` (${activeFarm.tehsil})` : ''}, ${activeFarm.district}, ${activeFarm.state}`}
                />
                <InfoTile
                  label={hi ? 'क्षेत्र' : 'Area'}
                  numeric
                  value={`${activeFarm.areaHectares} ha · ${activeFarm.boundaryPoints.length} ${hi ? 'बिंदु' : 'pts'}`}
                />
                <InfoTile
                  label="GPS"
                  numeric
                  value={`${activeFarm.centerLat.toFixed(4)}, ${activeFarm.centerLng.toFixed(4)}`}
                />
                {(activeFarm.khataNumber || activeFarm.khesraNumber) && (
                  <InfoTile
                    label={hi ? 'खता / खेसरा' : 'Khata / Khesra'}
                    numeric
                    value={`${activeFarm.khataNumber || '-'} / ${activeFarm.khesraNumber || '-'}`}
                  />
                )}
                <InfoTile
                  label={hi ? 'अंतिम अपडेट' : 'Last updated'}
                  value={new Date(activeFarm.updatedAt).toLocaleString(hi ? 'hi-IN' : 'en-IN')}
                />
              </div>
            )}

            {safePassportTab === 'soil' && (
              <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                <InfoTile
                  label={hi ? 'मिट्टी का प्रकार' : 'Soil type'}
                  value={activeFarm.soilType || '—'}
                />
              </div>
            )}

            {safePassportTab === 'crops' && (
              <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                <InfoTile label={hi ? 'फसल' : 'Crop'} value={activeFarm.cropType} />
                <InfoTile label={hi ? 'फसल अवस्था' : 'Crop stage'} value={activeFarm.cropStage} />
                <InfoTile
                  label={hi ? 'बुवाई तिथि' : 'Planting date'}
                  numeric
                  value={activeFarm.plantingDate}
                />
                <InfoTile
                  label={hi ? 'अपेक्षित उपज' : 'Expected yield'}
                  numeric
                  value={`${activeFarm.expectedYieldQuintalsPerHa} q/ha`}
                />
                <InfoTile
                  label={hi ? 'अपेक्षित मूल्य' : 'Expected price'}
                  numeric
                  value={`₹${activeFarm.expectedPricePerQuintal.toLocaleString('en-IN')}/q`}
                />
              </div>
            )}

            {safePassportTab === 'water' && (
              <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                <InfoTile
                  label={hi ? 'सिंचाई विधि' : 'Irrigation method'}
                  value={activeFarm.irrigationMethod}
                />
                <div className="min-w-0">
                  <span className="kr-label block">
                    {hi ? 'जल निकासी स्थिति' : 'Drainage condition'}
                  </span>
                  <div className="mt-1.5">
                    <Chip
                      tone={
                        activeFarm.drainageCondition === 'GOOD'
                          ? 'emerald'
                          : activeFarm.drainageCondition === 'MODERATE'
                            ? 'gold'
                            : 'neutral'
                      }
                      dot={
                        activeFarm.drainageCondition === 'GOOD'
                          ? 'var(--kr-risk-low)'
                          : activeFarm.drainageCondition === 'MODERATE'
                            ? 'var(--kr-risk-moderate)'
                            : 'var(--kr-risk-high)'
                      }
                    >
                      {activeFarm.drainageCondition}
                    </Chip>
                  </div>
                </div>
              </div>
            )}

            {safePassportTab === 'risk' && (
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="kr-caption kr-num">
                    {activeLandHistory.length} {hi ? 'प्रविष्टियाँ' : 'entries'}
                  </span>
                  {activeWorst && (
                    <RiskIndicator
                      size="sm"
                      level={riskLevelFromSeverity(activeWorst.severity)}
                      label={`${DISASTER_TYPE_MAP[activeWorst.hazardType].shortEn} · ${activeWorst.severity} (${activeWorst.riskScore})`}
                    />
                  )}
                </div>
                {activeLandHistory.length === 0 ? (
                  <EmptyState
                    icon={<ShieldAlert className="size-6" />}
                    title={hi ? 'कोई मूल्यांकन दर्ज नहीं' : 'No assessments yet'}
                    description={
                      hi
                        ? 'आपदा नक्शा खोलने पर मूल्यांकन स्वतः सहेजे जाते हैं।'
                        : 'Assessments are saved automatically when the disaster map evaluates this land.'
                    }
                  />
                ) : (
                  <ul className="space-y-2">
                    {activeLandHistory.map((entry) => {
                      const it = worstItemForFarm(entry, activeFarm.id);
                      const style = it ? RISK_BAND_STYLE[severityToBand(it.severity)] : null;
                      return (
                        <li
                          key={entry.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface)] px-3 py-2"
                        >
                          <span className="kr-caption kr-num min-w-0">
                            {new Date(entry.assessedAt).toLocaleString()} · {entry.horizon}
                          </span>
                          {it && style ? (
                            <span
                              className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                              style={{ backgroundColor: style.softHex, color: style.hex }}
                            >
                              {DISASTER_TYPE_MAP[it.hazardType].shortEn} · {it.severity} ({it.riskScore})
                            </span>
                          ) : (
                            <span className="text-[10px] font-semibold text-[color:var(--kr-secondary-text)]">
                              {hi ? 'कोई खतरा नहीं' : 'No hazard'}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>
        </PremiumCard>
      </section>

      {/* ============================== Editor ============================== */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[color:var(--kr-royal-forest)]/45 p-0 sm:items-center sm:p-4">
          <div className="kr-panel-in max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-t-3xl bg-[color:var(--kr-surface)] shadow-[var(--kr-shadow-lg)] sm:rounded-3xl">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[color:var(--kr-soft-border)] bg-white/95 px-4 py-3 backdrop-blur">
              <h2 className="kr-h3">
                {editingId ? (hi ? 'भूमि संपादित करें' : 'Edit land') : hi ? 'नई भूमि जोड़ें' : 'Add land'}
              </h2>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="rounded-xl p-1.5 text-[color:var(--kr-secondary-text)] transition-colors hover:bg-[color:var(--kr-surface-ivory)]"
                aria-label="Close"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="space-y-4 p-4">
              {error && <ErrorState title={hi ? 'इनपुट जाँचें' : 'Check the input'} description={error} />}

              <PremiumCard tone="ivory" className="p-4">
                <SectionHeader
                  icon={<Landmark className="size-4" />}
                  title={hi ? 'भूमि विवरण' : 'Land details'}
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={hi ? 'भूमि का नाम' : 'Land name'}>
                    <input
                      value={draft.farmName}
                      onChange={(e) => setDraft({ ...draft, farmName: e.target.value })}
                      data-testid="saved-land-name-input"
                      className="kr-field"
                      placeholder={hi ? 'जैसे: नहर किनारे वाला खेत' : 'e.g. Canal side plot'}
                    />
                  </Field>
                  <Field label={hi ? 'किसान का नाम' : 'Farmer name'}>
                    <input
                      value={draft.farmerName}
                      onChange={(e) => setDraft({ ...draft, farmerName: e.target.value })}
                      className="kr-field"
                    />
                  </Field>
                  <Field label={hi ? 'राज्य' : 'State'}>
                    <input
                      value={draft.state}
                      onChange={(e) => setDraft({ ...draft, state: e.target.value })}
                      className="kr-field"
                    />
                  </Field>
                  <Field label={hi ? 'ज़िला' : 'District'}>
                    <input
                      value={draft.district}
                      onChange={(e) => setDraft({ ...draft, district: e.target.value })}
                      className="kr-field"
                    />
                  </Field>
                  <Field label={hi ? 'गाँव' : 'Village'}>
                    <input
                      value={draft.village}
                      onChange={(e) => setDraft({ ...draft, village: e.target.value })}
                      className="kr-field"
                    />
                  </Field>
                  <Field label={hi ? 'तहसील / अंचल' : 'Tehsil / Anchal'}>
                    <input
                      value={draft.tehsil}
                      onChange={(e) => setDraft({ ...draft, tehsil: e.target.value })}
                      className="kr-field"
                    />
                  </Field>
                  <Field label={hi ? 'खता संख्या' : 'Khata number'}>
                    <input
                      value={draft.khataNumber}
                      onChange={(e) => setDraft({ ...draft, khataNumber: e.target.value })}
                      className="kr-field"
                    />
                  </Field>
                  <Field label={hi ? 'खेसरा संख्या' : 'Khesra number'}>
                    <input
                      value={draft.khesraNumber}
                      onChange={(e) => setDraft({ ...draft, khesraNumber: e.target.value })}
                      className="kr-field"
                    />
                  </Field>
                  <Field label={hi ? 'मिट्टी का प्रकार' : 'Soil type'}>
                    <select
                      value={draft.soilType}
                      onChange={(e) => setDraft({ ...draft, soilType: e.target.value })}
                      className="kr-field"
                    >
                      {SOIL_OPTIONS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={hi ? 'फसल' : 'Crop'}>
                    <select
                      value={draft.cropType}
                      onChange={(e) => setDraft({ ...draft, cropType: e.target.value })}
                      data-testid="saved-land-crop-select"
                      className="kr-field"
                    >
                      {CROP_OPTIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={hi ? 'फसल अवस्था' : 'Crop stage'}>
                    <select
                      value={draft.cropStage}
                      onChange={(e) => setDraft({ ...draft, cropStage: e.target.value })}
                      className="kr-field"
                    >
                      {STAGE_OPTIONS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={hi ? 'बुवाई तिथि' : 'Planting date'}>
                    <input
                      type="date"
                      value={draft.plantingDate}
                      onChange={(e) => setDraft({ ...draft, plantingDate: e.target.value })}
                      className="kr-field"
                    />
                  </Field>
                  <Field label={hi ? 'सिंचाई विधि' : 'Irrigation method'}>
                    <select
                      value={draft.irrigationMethod}
                      onChange={(e) => setDraft({ ...draft, irrigationMethod: e.target.value })}
                      className="kr-field"
                    >
                      {IRRIGATION_OPTIONS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={hi ? 'जल निकासी स्थिति' : 'Drainage condition'}>
                    <select
                      value={draft.drainageCondition}
                      onChange={(e) =>
                        setDraft({ ...draft, drainageCondition: e.target.value as FarmRecord['drainageCondition'] })
                      }
                      className="kr-field"
                    >
                      <option value="GOOD">GOOD</option>
                      <option value="MODERATE">MODERATE</option>
                      <option value="POOR">POOR</option>
                    </select>
                  </Field>
                  <Field label={hi ? 'अपेक्षित उपज (क्विंटल/हे)' : 'Expected yield (q/ha)'}>
                    <input
                      type="number"
                      value={draft.expectedYieldQuintalsPerHa}
                      onChange={(e) => setDraft({ ...draft, expectedYieldQuintalsPerHa: e.target.value })}
                      className="kr-field"
                    />
                  </Field>
                  <Field label={hi ? 'अपेक्षित मूल्य (₹/क्विंटल)' : 'Expected price (₹/quintal)'}>
                    <input
                      type="number"
                      value={draft.expectedPricePerQuintal}
                      onChange={(e) => setDraft({ ...draft, expectedPricePerQuintal: e.target.value })}
                      className="kr-field"
                    />
                  </Field>
                  <div className="sm:col-span-2">
                    <Field label={hi ? 'टिप्पणियाँ (वैकल्पिक)' : 'Notes (optional)'}>
                      <textarea
                        value={draft.landNotes}
                        onChange={(e) => setDraft({ ...draft, landNotes: e.target.value })}
                        rows={2}
                        className="kr-field resize-none"
                        placeholder={
                          hi
                            ? 'जैसे: नहर के पास, जलभराव वाला हिस्सा...'
                            : 'e.g. near the canal, waterlogging-prone patch...'
                        }
                      />
                    </Field>
                  </div>
                </div>
              </PremiumCard>

              {/* Boundary drawing — map component untouched, wrapped in a card */}
              <PremiumCard tone="ivory" className="p-4">
                <SectionHeader
                  icon={<Crosshair className="size-4" />}
                  title={hi ? 'भूमि सीमा चिह्नित करें' : 'Mark land boundary'}
                  action={
                    <span className="kr-num text-xs font-semibold text-[color:var(--kr-deep-emerald)]">
                      {draft.areaHectares} ha
                    </span>
                  }
                />
                <p className="kr-caption mb-2">
                  {hi
                    ? 'एक चयन मोड चुनें: मैन्युअल बहुभुज, आयत, लाइव GPS, चलकर मापें, या गाँव/खता खोजें। GPS केवल आपकी लोकेशन है — सीमा आप स्वयं बनाएँ।'
                    : 'Pick a selection mode: manual polygon, rectangle, live GPS, walk the field, or search village / khata. GPS is only your position — you draw the boundary.'}
                </p>
                <LandBoundaryEditor
                  key={pickerKey}
                  language={language}
                  farmerName={draft.farmerName || farmerName}
                  initialPoints={draftBoundary}
                  initialCenter={{
                    lat: Number(draft.centerLat) || activeFarm.centerLat,
                    lng: Number(draft.centerLng) || activeFarm.centerLng,
                  }}
                  initialSource={draftSource}
                  initialGps={
                    draftGpsAccuracy != null && Number(draft.centerLat) && Number(draft.centerLng)
                      ? {
                          lat: Number(draft.centerLat),
                          lng: Number(draft.centerLng),
                          accuracyM: draftGpsAccuracy,
                        }
                      : null
                  }
                  onUpdate={handleBoundaryUpdate}
                  onReadyChange={setBoundaryReady}
                />
                {draftBoundary.length >= 3 && (
                  <p className="kr-caption mt-2 inline-flex flex-wrap items-center gap-1.5 font-semibold text-[#04513a]">
                    <Crosshair className="size-3" />
                    {hi ? 'सीमा तैयार' : 'Boundary ready'} · {draftBoundary.length}{' '}
                    {hi ? 'कोने' : 'corners'} · {calculatePolygonAreaHectares(draftBoundary).toFixed(3)} ha ·{' '}
                    {calculatePolygonAreaAcres(draftBoundary).toFixed(2)} {hi ? 'एकड़' : 'acres'} ·{' '}
                    {calculatePolygonPerimeterM(draftBoundary)} m
                    <span className="rounded-full bg-[#103c2d]/10 px-2 py-0.5 text-[10px] font-bold text-[#103c2d]">
                      {BOUNDARY_SOURCE_LABEL[draftSource][hi ? 'hi' : 'en']}
                    </span>
                  </p>
                )}
              </PremiumCard>

              {/* Alert prefs */}
              <PremiumCard tone="ivory" className="p-4">
                <SectionHeader
                  icon={<Bell className="size-4" />}
                  title={hi ? 'इस भूमि के लिए अलर्ट' : 'Alerts for this land'}
                />
                <div className="flex flex-wrap gap-1.5">
                  {DISASTER_TYPES.map((meta) => {
                    const on = draftPrefs.hazards.includes(meta.id);
                    return (
                      <button
                        key={meta.id}
                        type="button"
                        onClick={() => toggleHazard(meta.id)}
                        className={cx(
                          'rounded-full px-2.5 py-1 text-[10px] font-bold transition-colors',
                          on
                            ? 'bg-[color:var(--kr-deep-emerald)] text-white'
                            : 'border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] text-[color:var(--kr-secondary-text)]'
                        )}
                      >
                        {hi ? meta.labelHi : meta.labelEn}
                      </button>
                    );
                  })}
                </div>
              </PremiumCard>

              <div className="flex flex-wrap items-center justify-end gap-2 pb-2">
                <PremiumButton variant="secondary" onClick={() => setEditorOpen(false)}>
                  {hi ? 'रद्द करें' : 'Cancel'}
                </PremiumButton>
                <PremiumButton
                  variant="primary"
                  onClick={handleSubmit}
                  disabled={!boundaryReady}
                  data-testid="saved-land-submit-btn"
                  icon={<Save className="size-4" />}
                >
                  {editingId
                    ? hi
                      ? 'समीक्षा करें और सहेजें'
                      : 'Review & save'
                    : hi
                      ? 'समीक्षा करें और सहेजें'
                      : 'Review & save'}
                </PremiumButton>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== Phase 9 — Save confirmation ==================== */}
      {confirmOpen && pendingRecord && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-[color:var(--kr-royal-forest)]/55 p-0 sm:items-center sm:p-4">
          <div className="kr-panel-in max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[color:var(--kr-surface)] p-5 shadow-[var(--kr-shadow-lg)] sm:rounded-3xl">
            <div className="flex items-start justify-between gap-2">
              <h2 className="kr-h3">
                {hi ? 'भूमि सहेजने की पुष्टि करें' : 'Confirm land details'}
              </h2>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="rounded-xl p-1.5 text-[color:var(--kr-secondary-text)] transition-colors hover:bg-[color:var(--kr-surface-ivory)]"
                aria-label="Close"
              >
                <X className="size-5" />
              </button>
            </div>
            <p className="kr-caption mt-1">
              {hi
                ? 'सहेजने से पहले नीचे के विवरण और गणना किया गया क्षेत्र जाँचें।'
                : 'Please review the details and the calculated area before saving.'}
            </p>

            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
              <ConfirmRow label={hi ? 'भूमि का नाम' : 'Land name'} value={pendingRecord.farmName} />
              <ConfirmRow label={hi ? 'स्वामी' : 'Owner'} value={pendingRecord.farmerName} />
              <ConfirmRow
                label={hi ? 'स्थान' : 'Location'}
                value={`${pendingRecord.village}, ${pendingRecord.district}, ${pendingRecord.state}`}
              />
              <ConfirmRow
                label={hi ? 'खता / खेसरा' : 'Khata / Khesra'}
                value={`${pendingRecord.khataNumber || '—'} / ${pendingRecord.khesraNumber || '—'}`}
              />
              <ConfirmRow label={hi ? 'फसल' : 'Crop'} value={pendingRecord.cropType} />
              <ConfirmRow label={hi ? 'सिंचाई' : 'Irrigation'} value={pendingRecord.irrigationMethod} />
              <ConfirmRow
                label={hi ? 'सीमा स्रोत' : 'Boundary source'}
                value={BOUNDARY_SOURCE_LABEL[pendingRecord.boundarySource ?? 'MANUAL_DRAWN'][hi ? 'hi' : 'en']}
              />
              <ConfirmRow
                label={hi ? 'गणना किया गया क्षेत्र' : 'Calculated area'}
                value={`${pendingRecord.areaHectares} ha · ${calculatePolygonAreaAcres(pendingRecord.boundaryPoints).toFixed(2)} acres`}
              />
              <ConfirmRow
                label={hi ? 'परिमाप' : 'Perimeter'}
                value={`${pendingRecord.perimeterM ?? 0} m · ${pendingRecord.boundaryPoints.length} ${hi ? 'कोने' : 'corners'}`}
              />
              {pendingRecord.gpsAccuracyM != null && (
                <ConfirmRow
                  label={hi ? 'GPS शुद्धता' : 'GPS accuracy'}
                  value={`±${Math.round(pendingRecord.gpsAccuracyM)} m`}
                />
              )}
            </dl>

            <label className="mt-4 flex items-start gap-2.5 rounded-2xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] px-3 py-2.5 text-xs">
              <input
                type="checkbox"
                checked={confirmChecked}
                onChange={(e) => setConfirmChecked(e.target.checked)}
                data-testid="saved-land-confirm-checkbox"
                className="mt-0.5"
              />
              <span className="kr-body">
                {hi
                  ? 'मैं पुष्टि करता/करती हूँ कि यह सीमा और क्षेत्र मेरे खेत से मेल खाते हैं। मैं समझता/समझती हूँ कि यह कानूनी स्वामित्व का प्रमाण नहीं है।'
                  : 'I confirm this boundary and area match my field. I understand this is not a legal proof of ownership.'}
              </span>
            </label>

            <div className="mt-4 flex items-center justify-end gap-2">
              <PremiumButton variant="secondary" onClick={() => setConfirmOpen(false)}>
                {hi ? 'वापस' : 'Back'}
              </PremiumButton>
              <PremiumButton
                variant="primary"
                disabled={!confirmChecked}
                onClick={() => void handleConfirmSave()}
                data-testid="saved-land-confirm-btn"
                icon={<Save className="size-4" />}
              >
                {hi ? 'पुष्टि करें और सहेजें' : 'Confirm & save'}
              </PremiumButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="block min-w-0">
    <span className="kr-label mb-1.5 block">{label}</span>
    {children}
  </label>
);

const InfoTile: React.FC<{ label: string; value: React.ReactNode; numeric?: boolean }> = ({
  label,
  value,
  numeric,
}) => (
  <div className="min-w-0">
    <span className="kr-label block">{label}</span>
    <p
      className={cx(
        'mt-0.5 break-words font-semibold text-[color:var(--kr-premium-ink)]',
        numeric && 'kr-num'
      )}
    >
      {value}
    </p>
  </div>
);

const ConfirmRow: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <div className="min-w-0">
    <dt className="kr-label">{label}</dt>
    <dd className="mt-0.5 break-words font-semibold text-[color:var(--kr-premium-ink)]">{value}</dd>
  </div>
);
