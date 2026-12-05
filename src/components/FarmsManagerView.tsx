import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Plus,
  Trash2,
  Edit3,
  CheckCircle2,
  Crosshair,
  User,
  Landmark,
  MapPin,
  Layers,
  Ruler,
  ScanLine,
  Sprout,
} from 'lucide-react';
import type { FarmRecord } from '../services/demoData';
import {
  isValidCoordinates,
  type LatLngPoint,
} from '../utils/geo';
import { validateBoundary } from '../utils/geometry';
import type { DrainageCondition } from '../utils/riskEngine';
import { SOIL_TYPE_OPTIONS, convertAreaToHectares } from '../utils/sowingAdvisor';
import { FarmMapPanel } from './FarmMapPanel';
import { CustomPlotMapPicker, type CustomPlotGeometryUpdate } from './CustomPlotMapPicker';
import {
  AnimatedStatistic,
  Chip,
  EmptyState,
  ErrorState,
  GlassButton,
  MapControl,
  MapControlButton,
  PremiumButton,
  PremiumCard,
  PremiumInput,
  RiskIndicator,
  SectionHeader,
  cx,
} from './ui';

interface FarmsManagerViewProps {
  farms: FarmRecord[];
  activeFarm: FarmRecord;
  farmerName: string;
  language: 'en' | 'hi';
  initialSearchQuery?: string;
  liveLocationBusy?: boolean;
  liveLocationError?: string | null;
  onSelectFarm: (id: string) => void;
  onSaveFarm: (farm: FarmRecord, isNew: boolean) => Promise<void>;
  onDeleteFarm: (id: string) => Promise<void>;
  onUpdateBoundary: (farmId: string, points: LatLngPoint[], areaHa: number, center: LatLngPoint) => void;
  onCoverLiveLocationPlot: () => Promise<void>;
  onOpenKhataMarker: () => void;
}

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

export const FarmsManagerView: React.FC<FarmsManagerViewProps> = ({
  farms,
  activeFarm,
  farmerName,
  language,
  initialSearchQuery,
  liveLocationBusy = false,
  liveLocationError = null,
  onSelectFarm,
  onSaveFarm,
  onDeleteFarm,
  onUpdateBoundary,
  onCoverLiveLocationPlot,
  onOpenKhataMarker,
}) => {
  const { t } = useTranslation();
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [draftBoundary, setDraftBoundary] = useState<LatLngPoint[]>(activeFarm.boundaryPoints);

  const [form, setForm] = useState({
    farmerName: farmerName || activeFarm.farmerName,
    state: activeFarm.state,
    district: activeFarm.district,
    village: activeFarm.village,
    tehsil: activeFarm.tehsil || '',
    khataNumber: activeFarm.khataNumber || '',
    khesraNumber: activeFarm.khesraNumber || '',
    soilType: activeFarm.soilType || 'Alluvial Loam',
    farmName: '',
    cropType: 'Paddy (Rice)',
    plantingDate: '2026-07-15',
    cropStage: 'Flowering / Panicle Initiation',
    areaHectares: '2.0',
    irrigationMethod: 'Canal + Borewell',
    drainageCondition: 'MODERATE' as DrainageCondition,
    expectedYieldQuintalsPerHa: '45',
    expectedPricePerQuintal: '2320',
    centerLat: String(activeFarm.centerLat),
    centerLng: String(activeFarm.centerLng),
  });

  const openNewForm = () => {
    const cleanOwner = (farmerName || activeFarm.farmerName).replace(' (Demo)', '').trim();
    setEditingId(null);
    setError(null);
    setSuccessMsg(null);
    setDraftBoundary([]);
    setForm({
      farmerName: cleanOwner,
      state: activeFarm.state,
      district: activeFarm.district,
      village: activeFarm.village,
      tehsil: activeFarm.tehsil || '',
      khataNumber: '',
      khesraNumber: '',
      soilType: 'Alluvial Loam',
      farmName:
        language === 'hi'
          ? `${cleanOwner} का कस्टम प्लॉट`
          : `${cleanOwner}'s Custom Plot`,
      cropType: 'Wheat',
      plantingDate: new Date().toISOString().slice(0, 10),
      cropStage: 'Vegetative / Tillering',
      // Area starts at 0 — it is computed from the boundary the farmer draws,
      // never invented from a placeholder square (Phase 1 / Phase 5).
      areaHectares: '0',
      irrigationMethod: 'Canal + Borewell',
      drainageCondition: 'MODERATE',
      expectedYieldQuintalsPerHa: '45',
      expectedPricePerQuintal: '2425',
      centerLat: String(activeFarm.centerLat),
      centerLng: String(activeFarm.centerLng),
    });
    setShowForm(true);
  };

  const openEditForm = (f: FarmRecord) => {
    setEditingId(f.id);
    setError(null);
    setSuccessMsg(null);
    setDraftBoundary(f.boundaryPoints);
    setForm({
      farmerName: f.farmerName,
      state: f.state,
      district: f.district,
      village: f.village,
      tehsil: f.tehsil || '',
      khataNumber: f.khataNumber || '',
      khesraNumber: f.khesraNumber || '',
      soilType: f.soilType || 'Alluvial Loam',
      farmName: f.farmName,
      cropType: f.cropType,
      plantingDate: f.plantingDate,
      cropStage: f.cropStage,
      areaHectares: String(f.areaHectares),
      irrigationMethod: f.irrigationMethod,
      drainageCondition: f.drainageCondition,
      expectedYieldQuintalsPerHa: String(f.expectedYieldQuintalsPerHa),
      expectedPricePerQuintal: String(f.expectedPricePerQuintal),
      centerLat: String(f.centerLat),
      centerLng: String(f.centerLng),
    });
    setShowForm(true);
  };

  const handlePickerChange = (update: CustomPlotGeometryUpdate) => {
    setDraftBoundary(update.boundaryPoints);
    setForm((prev) => ({
      ...prev,
      centerLat: String(update.centerLat),
      centerLng: String(update.centerLng),
      areaHectares: String(update.areaHectares),
      ...(update.geoInfo?.state ? { state: update.geoInfo.state } : {}),
      ...(update.geoInfo?.district ? { district: update.geoInfo.district } : {}),
      ...(update.geoInfo?.village ? { village: update.geoInfo.village } : {}),
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (
      !form.farmerName.trim() ||
      !form.state.trim() ||
      !form.district.trim() ||
      !form.village.trim() ||
      !form.farmName.trim()
    ) {
      setError(
        language === 'hi'
          ? 'कृपया किसान नाम, राज्य, जिला, गाँव और खेत का नाम भरें।'
          : 'Please fill in Farmer Name, State, District, Village, and Farm Name.'
      );
      return;
    }

    const area = Number(form.areaHectares);
    const yieldQ = Number(form.expectedYieldQuintalsPerHa);
    const price = Number(form.expectedPricePerQuintal);
    const lat = Number(form.centerLat);
    const lng = Number(form.centerLng);

    if (!Number.isFinite(area) || area <= 0 || area > 5000) {
      setError(
        language === 'hi'
          ? 'खेत का क्षेत्रफल 0 से 5000 हेक्टेयर के बीच होना चाहिए।'
          : 'Farm area must be between 0.01 and 5000 hectares.'
      );
      return;
    }
    if (!Number.isFinite(yieldQ) || yieldQ < 0 || !Number.isFinite(price) || price < 0) {
      setError(
        language === 'hi'
          ? 'कृपया वैध उपज और फसल मूल्य दर्ज करें।'
          : 'Enter valid non-negative yield and crop price.'
      );
      return;
    }
    if (!isValidCoordinates(lat, lng)) {
      setError(
        language === 'hi'
          ? 'अमान्य अक्षांश या देशांतर।'
          : 'Coordinates must be valid latitude (-90..90) and longitude (-180..180).'
      );
      return;
    }

    const existing = editingId ? farms.find((x) => x.id === editingId) : null;
    const now = new Date().toISOString();

    // Phase 1 / Phase 3 — never save an arbitrary or invalid boundary. The
    // farmer must have drawn a valid polygon (>= 3 points, no self-crossing).
    if (draftBoundary.length < 3) {
      setError(
        language === 'hi'
          ? 'कृपया मानचित्र पर अपने खेत की सीमा बनाएँ (कम से कम 3 कोने)। कोई वर्ग अपने-आप नहीं बनाया जाता।'
          : 'Please draw your field boundary on the map (at least 3 corners). No square is auto-created.'
      );
      return;
    }
    const boundaryCheck = validateBoundary(draftBoundary);
    if (!boundaryCheck.valid) {
      setError(
        language === 'hi'
          ? `सीमा अमान्य है: ${boundaryCheck.reasonHi} कृपया सुधारें।`
          : `Boundary is invalid: ${boundaryCheck.reasonEn} Please fix it before saving.`
      );
      return;
    }
    const resolvedBoundary = draftBoundary;

    const record: FarmRecord = {
      id: existing ? existing.id : `farm-${Date.now()}`,
      ownerId: existing ? existing.ownerId : activeFarm.ownerId,
      farmerName: form.farmerName.trim(),
      state: form.state.trim(),
      district: form.district.trim(),
      village: form.village.trim(),
      tehsil: form.tehsil.trim(),
      khataNumber: form.khataNumber.trim(),
      khesraNumber: form.khesraNumber.trim(),
      soilType: form.soilType,
      farmName: form.farmName.trim(),
      cropType: form.cropType,
      plantingDate: form.plantingDate,
      cropStage: form.cropStage,
      areaHectares: area,
      irrigationMethod: form.irrigationMethod,
      drainageCondition: form.drainageCondition,
      expectedYieldQuintalsPerHa: yieldQ,
      expectedPricePerQuintal: price,
      centerLat: lat,
      centerLng: lng,
      boundaryPoints: resolvedBoundary,
      isDemo: existing ? existing.isDemo : false,
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now,
    };

    await onSaveFarm(record, !existing);
    setShowForm(false);
    setSuccessMsg(
      language === 'hi'
        ? `प्लॉट "${record.farmName}" (${record.farmerName}) सफलतापूर्वक सहेजा गया।`
        : `Plot "${record.farmName}" (Owner: ${record.farmerName}) saved successfully.`
    );
  };

  // Real aggregates computed only from the farms prop.
  const totalHectares = farms.reduce((sum, f) => sum + f.areaHectares, 0);
  const plotsWithBoundary = farms.filter((f) => f.boundaryPoints.length >= 3).length;

  return (
    <div className="space-y-6">
      {/* ============================ Header ============================ */}
      <div className="kr-mask-up space-y-3">
        <SectionHeader
          title={t('farms.title')}
          subtitle={`${farms.length} ${
            language === 'hi' ? 'पंजीकृत खेत' : 'registered plots'
          } · ${activeFarm.village}, ${activeFarm.district}`}
          icon={<MapPin className="size-5" />}
        />

        <div className="flex flex-wrap items-center gap-2.5">
          <PremiumButton
            type="button"
            variant="secondary"
            icon={<Landmark className="size-4" />}
            onClick={onOpenKhataMarker}
            data-testid="farms-open-khata-btn"
          >
            {t('farms.markByKhataBtn')}
          </PremiumButton>

          <PremiumButton
            type="button"
            variant="secondary"
            icon={<Crosshair className="size-4" />}
            loading={liveLocationBusy}
            onClick={() => void onCoverLiveLocationPlot()}
            data-testid="farms-live-gps-btn"
          >
            {liveLocationBusy ? t('dashboard.coveringLiveLocation') : t('farms.coverLivePlotBtn')}
          </PremiumButton>

          <PremiumButton
            type="button"
            variant="primary"
            icon={<Plus className="size-4" />}
            onClick={openNewForm}
            data-testid="add-new-farm-btn"
          >
            {t('farms.addFarm')}
          </PremiumButton>
        </div>
      </div>

      {liveLocationError && (
        <ErrorState
          title={language === 'hi' ? 'लाइव लोकेशन उपलब्ध नहीं' : 'Live location unavailable'}
          description={liveLocationError}
        />
      )}

      {successMsg && (
        <PremiumCard tone="emerald" className="kr-rise-in flex items-center gap-2.5 p-4">
          <CheckCircle2 className="size-5 shrink-0 text-[color:var(--kr-fresh-lime)]" />
          <p className="min-w-0 text-xs font-semibold text-white">{successMsg}</p>
        </PremiumCard>
      )}

      {/* ===================== Aggregate statistics ===================== */}
      <div className="kr-stagger grid grid-cols-1 gap-3 sm:grid-cols-3">
        <AnimatedStatistic
          label={language === 'hi' ? 'पंजीकृत खेत' : 'Registered plots'}
          value={farms.length}
          icon={<Sprout className="size-4" />}
        />
        <AnimatedStatistic
          label={language === 'hi' ? 'कुल क्षेत्रफल' : 'Total hectares'}
          value={totalHectares}
          unit="ha"
          decimals={2}
          tone="emerald"
          icon={<Ruler className="size-4" />}
        />
        <AnimatedStatistic
          label={language === 'hi' ? 'सीमा सहित प्लॉट' : 'Plots with boundary'}
          value={plotsWithBoundary}
          unit={language === 'hi' ? 'प्लॉट' : 'plots'}
          icon={<ScanLine className="size-4" />}
        />
      </div>

      {/* ==================== Split-screen GIS layout =================== */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        {/* Map panel */}
        <div className="min-w-0">
          <SectionHeader
            title={language === 'hi' ? 'खेत का नक्शा' : 'Field map'}
            subtitle={activeFarm.farmName}
            icon={<Layers className="size-5" />}
          />
          <div className="kr-mask-up relative min-w-0">
            <FarmMapPanel
              farms={farms}
              activeFarm={activeFarm}
              language={language}
              initialSearchQuery={initialSearchQuery}
              onSelectFarm={onSelectFarm}
              onUpdateBoundary={onUpdateBoundary}
            />

            {/* Floating map quick-actions (bottom-left, clear of zoom + attribution + AI orb) */}
            <div className="pointer-events-none absolute bottom-16 left-3 z-[600]">
              <MapControl
                orientation="horizontal"
                className="pointer-events-auto shadow-[var(--kr-shadow-md)]"
              >
                <MapControlButton
                  label={t('farms.addFarm')}
                  icon={<Plus className="size-4" />}
                  onClick={openNewForm}
                />
                <MapControlButton
                  label={t('farms.markByKhataBtn')}
                  icon={<Landmark className="size-4" />}
                  onClick={onOpenKhataMarker}
                />
                <MapControlButton
                  label={t('farms.coverLivePlotBtn')}
                  icon={<Crosshair className="size-4" />}
                  disabled={liveLocationBusy}
                  onClick={() => void onCoverLiveLocationPlot()}
                />
              </MapControl>
            </div>
          </div>
        </div>

        {/* Control / list panel */}
        <div className="min-w-0">
          <PremiumCard className="p-4 sm:p-5">
            <SectionHeader
              title={language === 'hi' ? 'पंजीकृत प्लॉट' : 'Registered plots'}
              subtitle={`${farms.length} ${language === 'hi' ? 'खेत' : 'plots'}`}
              icon={<Layers className="size-5" />}
              action={
                <PremiumButton
                  type="button"
                  icon={<Plus className="size-4" />}
                  onClick={openNewForm}
                >
                  {t('farms.addFarm')}
                </PremiumButton>
              }
            />

            {farms.length === 0 ? (
              <EmptyState
                icon={<MapPin className="size-6" />}
                title={language === 'hi' ? 'कोई खेत पंजीकृत नहीं' : 'No plots registered yet'}
                description={
                  language === 'hi'
                    ? 'अपना पहला खेत जोड़ें और नक्शे पर उसकी सीमा तय करें।'
                    : 'Add your first plot and set its boundary on the map.'
                }
                action={
                  <PremiumButton
                    type="button"
                    icon={<Plus className="size-4" />}
                    onClick={openNewForm}
                  >
                    {t('farms.addFarm')}
                  </PremiumButton>
                }
              />
            ) : (
              <div className="kr-stagger space-y-3">
                {farms.map((f) => {
                  const isActive = f.id === activeFarm.id;
                  return (
                    <PremiumCard
                      key={f.id}
                      interactive
                      data-testid={`farm-card-${f.id}`}
                      className={cx(
                        'p-4 sm:p-5',
                        isActive &&
                          'border-[color:var(--kr-deep-emerald)]/45 ring-2 ring-[color:var(--kr-deep-emerald)]/20',
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectFarm(f.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Chip tone="emerald" dot="var(--kr-deep-emerald)">
                              {f.village}, {f.district}
                            </Chip>
                            {f.isDemo && <Chip tone="gold">DEMO</Chip>}
                            {isActive && (
                              <Chip tone="lime">{language === 'hi' ? 'सक्रिय' : 'Active'}</Chip>
                            )}
                          </div>

                          <h3 className="kr-h3 mt-2 truncate">{f.farmName}</h3>

                          {(f.khataNumber || f.khesraNumber) && (
                            <p className="kr-caption kr-num mt-0.5 truncate">
                              {language === 'hi'
                                ? `ख़ाता: ${f.khataNumber || '-'} · खेसरा: ${f.khesraNumber || '-'}`
                                : `Khata: ${f.khataNumber || '-'} · Khesra: ${f.khesraNumber || '-'}`}
                              {f.soilType ? ` · ${f.soilType}` : ''}
                            </p>
                          )}

                          <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-[color:var(--kr-secondary-text)]">
                            <User className="size-3.5 shrink-0 text-[color:var(--kr-deep-emerald)]" />
                            <span className="min-w-0 truncate">
                              {language === 'hi'
                                ? `यह ${f.farmerName} का प्लॉट है`
                                : `Owner: ${f.farmerName}`}
                            </span>
                          </p>

                          <p className="kr-caption mt-1 truncate">
                            {f.cropType} · {f.cropStage}
                          </p>

                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                            <span className="kr-num font-semibold text-[color:var(--kr-premium-ink)]">
                              {f.areaHectares} ha
                            </span>
                            <span className="kr-num font-semibold text-[color:var(--kr-premium-ink)]">
                              {f.boundaryPoints.length} pts
                            </span>
                            <RiskIndicator
                              size="sm"
                              label={f.drainageCondition}
                              level={
                                f.drainageCondition === 'POOR'
                                  ? 'high'
                                  : f.drainageCondition === 'MODERATE'
                                    ? 'moderate'
                                    : 'low'
                              }
                            />
                          </div>
                        </button>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Edit ${f.farmName}`}
                            onClick={() => openEditForm(f)}
                            className="inline-flex size-10 items-center justify-center rounded-xl text-[color:var(--kr-secondary-text)] transition-colors hover:bg-[color:var(--kr-surface-ivory)] hover:text-[color:var(--kr-premium-ink)]"
                          >
                            <Edit3 className="size-4" />
                          </button>
                          {farms.length > 1 && (
                            <button
                              type="button"
                              aria-label={`Delete ${f.farmName}`}
                              onClick={() => void onDeleteFarm(f.id)}
                              className="inline-flex size-10 items-center justify-center rounded-xl text-[color:var(--kr-risk-high)] transition-colors hover:bg-red-50"
                            >
                              <Trash2 className="size-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </PremiumCard>
                  );
                })}
              </div>
            )}
          </PremiumCard>
        </div>
      </div>

      {/* ============ Add / Edit form with integrated plot picker ============ */}
      {showForm && (
        <PremiumCard as="section" className="kr-mask-up p-5 sm:p-7">
          <form onSubmit={handleSubmit} data-testid="farm-registration-form" className="space-y-5">
            <SectionHeader
              title={editingId ? t('farms.editFarm') : t('farms.addFarm')}
              icon={<Sprout className="size-5" />}
              action={
                <GlassButton type="button" onClick={() => setShowForm(false)}>
                  {language === 'hi' ? 'रद्द करें' : 'Cancel'}
                </GlassButton>
              }
            />

            {error && (
              <div
                role="alert"
                className="rounded-2xl border border-red-200 bg-red-50/70 px-4 py-3 text-xs font-semibold text-red-700"
              >
                {error}
              </div>
            )}

            {/* Embedded Map Plot Picker */}
            <CustomPlotMapPicker
              language={language}
              farmerName={form.farmerName}
              centerLat={Number(form.centerLat) || activeFarm.centerLat}
              centerLng={Number(form.centerLng) || activeFarm.centerLng}
              areaHectares={Number(form.areaHectares) || 2.0}
              boundaryPoints={draftBoundary}
              onChange={handlePickerChange}
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <PremiumInput
                id="f-farmer"
                label={t('farms.farmerName')}
                type="text"
                value={form.farmerName}
                onChange={(e) => setForm({ ...form, farmerName: e.target.value })}
              />

              <PremiumInput
                id="f-name"
                label={t('farms.farmName')}
                type="text"
                placeholder="e.g. North Canal Paddy Plot"
                value={form.farmName}
                onChange={(e) => setForm({ ...form, farmName: e.target.value })}
              />

              <PremiumInput
                id="f-state"
                label={t('farms.state')}
                type="text"
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
              />

              <PremiumInput
                id="f-district"
                label={t('farms.district')}
                type="text"
                value={form.district}
                onChange={(e) => setForm({ ...form, district: e.target.value })}
              />

              <PremiumInput
                id="f-village"
                label={t('farms.village')}
                type="text"
                value={form.village}
                onChange={(e) => setForm({ ...form, village: e.target.value })}
              />

              <PremiumInput
                id="f-tehsil"
                label={t('farms.tehsil')}
                type="text"
                placeholder="e.g. Bihta Block"
                value={form.tehsil}
                onChange={(e) => setForm({ ...form, tehsil: e.target.value })}
              />

              <PremiumInput
                id="f-khata"
                label={t('farms.khataNumber')}
                type="text"
                placeholder="e.g. 142"
                className="kr-num"
                value={form.khataNumber}
                onChange={(e) => setForm({ ...form, khataNumber: e.target.value })}
              />

              <PremiumInput
                id="f-khesra"
                label={t('farms.khesraNumber')}
                type="text"
                placeholder="e.g. 418/2"
                className="kr-num"
                value={form.khesraNumber}
                onChange={(e) => setForm({ ...form, khesraNumber: e.target.value })}
              />

              <div>
                <label htmlFor="f-soil" className="kr-label mb-1.5 block">
                  {t('farms.soilType')}
                </label>
                <select
                  id="f-soil"
                  value={form.soilType}
                  onChange={(e) => setForm({ ...form, soilType: e.target.value })}
                  className="kr-field"
                >
                  {SOIL_TYPE_OPTIONS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {language === 'hi' ? s.labelHi : s.labelEn}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="f-crop" className="kr-label mb-1.5 block">
                  {t('farms.cropType')}
                </label>
                <select
                  id="f-crop"
                  value={form.cropType}
                  onChange={(e) => setForm({ ...form, cropType: e.target.value })}
                  className="kr-field"
                >
                  {CROP_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <PremiumInput
                id="f-date"
                label={t('farms.plantingDate')}
                type="date"
                value={form.plantingDate}
                onChange={(e) => setForm({ ...form, plantingDate: e.target.value })}
              />

              <div>
                <label htmlFor="f-stage" className="kr-label mb-1.5 block">
                  {t('farms.cropStage')}
                </label>
                <select
                  id="f-stage"
                  value={form.cropStage}
                  onChange={(e) => setForm({ ...form, cropStage: e.target.value })}
                  className="kr-field"
                >
                  {STAGE_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <PremiumInput
                  id="f-area"
                  label={t('farms.areaHectares')}
                  type="number"
                  step="0.01"
                  className="kr-num"
                  value={form.areaHectares}
                  onChange={(e) => setForm({ ...form, areaHectares: e.target.value })}
                />
                <div className="mt-1.5 flex flex-wrap gap-2">
                  <GlassButton
                    type="button"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        areaHectares: String(
                          convertAreaToHectares(Number(p.areaHectares) || 1, 'ACRE')
                        ),
                      }))
                    }
                  >
                    {language === 'hi' ? 'एकड़ → ha बदलें' : 'Convert Acre → ha'}
                  </GlassButton>
                  <GlassButton
                    type="button"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        areaHectares: String(
                          convertAreaToHectares(Number(p.areaHectares) || 1, 'BIGHA_STANDARD')
                        ),
                      }))
                    }
                  >
                    {language === 'hi' ? 'बीघा → ha बदलें' : 'Convert Bigha → ha'}
                  </GlassButton>
                </div>
              </div>

              <div>
                <label htmlFor="f-irrigation" className="kr-label mb-1.5 block">
                  {t('farms.irrigationMethod')}
                </label>
                <select
                  id="f-irrigation"
                  value={form.irrigationMethod}
                  onChange={(e) => setForm({ ...form, irrigationMethod: e.target.value })}
                  className="kr-field"
                >
                  {IRRIGATION_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="f-drainage" className="kr-label mb-1.5 block">
                  {t('farms.drainageCondition')}
                </label>
                <select
                  id="f-drainage"
                  value={form.drainageCondition}
                  onChange={(e) =>
                    setForm({ ...form, drainageCondition: e.target.value as DrainageCondition })
                  }
                  className="kr-field"
                >
                  <option value="GOOD">GOOD</option>
                  <option value="MODERATE">MODERATE</option>
                  <option value="POOR">POOR</option>
                </select>
              </div>

              <PremiumInput
                id="f-yield"
                label={t('farms.expectedYield')}
                type="number"
                step="0.5"
                className="kr-num"
                value={form.expectedYieldQuintalsPerHa}
                onChange={(e) => setForm({ ...form, expectedYieldQuintalsPerHa: e.target.value })}
              />

              <PremiumInput
                id="f-price"
                label={t('farms.expectedPrice')}
                type="number"
                className="kr-num"
                value={form.expectedPricePerQuintal}
                onChange={(e) => setForm({ ...form, expectedPricePerQuintal: e.target.value })}
              />
            </div>

            <div className="flex justify-end pt-1">
              <PremiumButton
                type="submit"
                size="lg"
                icon={<CheckCircle2 className="size-4" />}
                data-testid="save-farm-submit-btn"
              >
                {t('farms.saveFarm')}
              </PremiumButton>
            </div>
          </form>
        </PremiumCard>
      )}
    </div>
  );
};
