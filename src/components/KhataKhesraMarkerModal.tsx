import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  ExternalLink,
  Info,
  Layers,
  MapPin,
  Mountain,
  Satellite,
  Search,
  Sparkles,
  Thermometer,
  X,
} from 'lucide-react';
import type { FarmRecord } from '../services/demoData';
import {
  calculatePolygonAreaHectares,
  createDefaultRectangleAroundPoint,
  isValidCoordinates,
  type LatLngPoint,
} from '../utils/geo';
import type { DrainageCondition } from '../utils/riskEngine';
import {
  convertAreaToHectares,
  LAND_AREA_UNITS,
  SOIL_TYPE_OPTIONS,
  type LandAreaUnit,
} from '../utils/sowingAdvisor';
import {
  resolveLandParcelByKhataKhesra,
  searchIndianLocations,
  type IndiaPlaceSearchResult,
  type LandParcelResolveResponse,
} from '../services/locationPlotService';
import { CustomPlotMapPicker, type CustomPlotGeometryUpdate } from './CustomPlotMapPicker';

interface KhataKhesraMarkerModalProps {
  open: boolean;
  language: 'en' | 'hi';
  farmerName: string;
  activeFarm: FarmRecord;
  savedFarms?: FarmRecord[];
  onClose: () => void;
  onMarkParcel: (record: FarmRecord) => Promise<void>;
}

const IRRIGATION_OPTIONS = [
  'Canal + Borewell',
  'Tube Well',
  'Drip Irrigation',
  'Sprinkler',
  'Rainfed (Unirrigated)',
];

export const KhataKhesraMarkerModal: React.FC<KhataKhesraMarkerModalProps> = ({
  open,
  language,
  farmerName,
  activeFarm,
  savedFarms = [],
  onClose,
  onMarkParcel,
}) => {
  const cleanOwner = (farmerName || activeFarm.farmerName).replace(' (Demo)', '').trim();

  const [khataNumber, setKhataNumber] = useState('');
  const [khesraNumber, setKhesraNumber] = useState('');
  const [ownerName, setOwnerName] = useState(cleanOwner);
  const [tehsil, setTehsil] = useState(activeFarm.tehsil || '');
  const [village, setVillage] = useState(activeFarm.village);
  const [district, setDistrict] = useState(activeFarm.district);
  const [stateName, setStateName] = useState(activeFarm.state);
  const [soilType, setSoilType] = useState<string>(activeFarm.soilType || 'Alluvial Loam');
  const [irrigationMethod, setIrrigationMethod] = useState<string>(
    activeFarm.irrigationMethod || 'Canal + Borewell'
  );
  const [drainageCondition, setDrainageCondition] = useState<DrainageCondition>(
    activeFarm.drainageCondition || 'MODERATE'
  );
  const [areaValue, setAreaValue] = useState('2.0');
  const [areaUnit, setAreaUnit] = useState<LandAreaUnit>('HECTARE');
  const [centerLat, setCenterLat] = useState<number>(activeFarm.centerLat);
  const [centerLng, setCenterLng] = useState<number>(activeFarm.centerLng);
  const [boundaryPoints, setBoundaryPoints] = useState<LatLngPoint[]>(() =>
    createDefaultRectangleAroundPoint(activeFarm.centerLat, activeFarm.centerLng, 2.0)
  );
  const [mapViewKey, setMapViewKey] = useState<number>(0);

  const [resolveResult, setResolveResult] = useState<LandParcelResolveResponse | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);

  const [placeQuery, setPlaceQuery] = useState('');
  const [placeResults, setPlaceResults] = useState<IndiaPlaceSearchResult[]>([]);
  const [searchingPlace, setSearchingPlace] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const matchingSavedFarm = useMemo(() => {
    const k1 = khataNumber.trim().toLowerCase();
    const k2 = khesraNumber.trim().toLowerCase();
    if (!k1 || !k2) return null;
    return (
      savedFarms.find(
        (f) =>
          (f.khataNumber || '').trim().toLowerCase() === k1 &&
          (f.khesraNumber || '').trim().toLowerCase() === k2
      ) || null
    );
  }, [savedFarms, khataNumber, khesraNumber]);

  if (!open) return null;

  const convertedHectares = convertAreaToHectares(Number(areaValue), areaUnit) || 1.0;

  const syncAreaField = (ha: number) => {
    const unitSpec = LAND_AREA_UNITS.find((u) => u.value === areaUnit) || LAND_AREA_UNITS[0];
    setAreaValue((ha / unitSpec.hectaresPerUnit).toFixed(2));
  };

  const handleLoadSavedParcel = (farm: FarmRecord) => {
    setOwnerName(farm.farmerName);
    setVillage(farm.village);
    setDistrict(farm.district);
    setStateName(farm.state);
    setTehsil(farm.tehsil || '');
    if (farm.soilType) setSoilType(farm.soilType);
    setIrrigationMethod(farm.irrigationMethod);
    setDrainageCondition(farm.drainageCondition);
    setCenterLat(farm.centerLat);
    setCenterLng(farm.centerLng);
    setBoundaryPoints(farm.boundaryPoints);
    syncAreaField(farm.areaHectares);
    setMapViewKey((k) => k + 1);
    setError(null);
  };

  const handleResolveRealPlot = async () => {
    setError(null);
    if (!village.trim() && !district.trim() && !stateName.trim()) {
      setError(
        language === 'hi'
          ? 'सैटेलाइट मानचित्र पर प्लॉट खोजने के लिए कम से कम गाँव/मौजा, जिला या राज्य दर्ज करें।'
          : 'Enter at least Village/Mauza, District, or State to locate your real plot on satellite.'
      );
      return;
    }

    setLookupBusy(true);
    try {
      const resolved = await resolveLandParcelByKhataKhesra({
        village: village.trim(),
        tehsil: tehsil.trim(),
        district: district.trim(),
        state: stateName.trim(),
        khata: khataNumber.trim(),
        khesra: khesraNumber.trim(),
        areaHa: convertedHectares,
        lang: language,
      });

      setResolveResult(resolved);
      if (resolved.resolvedLocation.village) setVillage(resolved.resolvedLocation.village);
      if (resolved.resolvedLocation.tehsil && !tehsil.trim()) {
        setTehsil(resolved.resolvedLocation.tehsil);
      }
      if (resolved.resolvedLocation.district) setDistrict(resolved.resolvedLocation.district);
      if (resolved.resolvedLocation.state) setStateName(resolved.resolvedLocation.state);

      setCenterLat(resolved.placement.centerLat);
      setCenterLng(resolved.placement.centerLng);
      setBoundaryPoints(resolved.placement.boundaryPoints);
      if (resolved.placement.matchedOsmPolygon) {
        syncAreaField(resolved.placement.matchedOsmPolygon.areaHectares);
      }
      setMapViewKey((k) => k + 1);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : language === 'hi'
            ? 'प्लॉट खोजने में समस्या आई।'
            : 'Unable to resolve real plot coordinates.'
      );
    } finally {
      setLookupBusy(false);
    }
  };

  const handlePlaceSearch = async () => {
    const q = placeQuery.trim() || [village, tehsil, district, stateName].filter(Boolean).join(', ');
    if (q.length < 2) return;
    setSearchingPlace(true);
    const hits = await searchIndianLocations(q, language);
    setPlaceResults(hits);
    setSearchingPlace(false);
  };

  const applyPlaceHit = (hit: IndiaPlaceSearchResult) => {
    const rect = createDefaultRectangleAroundPoint(hit.lat, hit.lng, convertedHectares);
    setCenterLat(hit.lat);
    setCenterLng(hit.lng);
    setBoundaryPoints(rect);
    if (hit.village) setVillage(hit.village);
    if (hit.district) setDistrict(hit.district);
    if (hit.state) setStateName(hit.state);
    setPlaceResults([]);
    setMapViewKey((k) => k + 1);
  };

  const handlePickerChange = (update: CustomPlotGeometryUpdate) => {
    setBoundaryPoints(update.boundaryPoints);
    setCenterLat(update.centerLat);
    setCenterLng(update.centerLng);
    if (update.areaHectares > 0 && update.boundaryPoints.length >= 3) {
      syncAreaField(update.areaHectares);
    }
    if (update.geoInfo?.village) setVillage(update.geoInfo.village);
    if (update.geoInfo?.district) setDistrict(update.geoInfo.district);
    if (update.geoInfo?.state) setStateName(update.geoInfo.state);
  };

  const handleUnitOrAreaChange = (nextVal: string, nextUnit: LandAreaUnit) => {
    setAreaValue(nextVal);
    setAreaUnit(nextUnit);
    const nextHa = convertAreaToHectares(Number(nextVal), nextUnit);
    if (nextHa > 0 && nextHa <= 5000) {
      const rect = createDefaultRectangleAroundPoint(centerLat, centerLng, nextHa);
      setBoundaryPoints(rect);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!khataNumber.trim() || !khesraNumber.trim()) {
      setError(
        language === 'hi'
          ? 'कृपया अपनी ज़मीन की ख़ाता संख्या और खेसरा / खसरा संख्या दोनों दर्ज करें।'
          : 'Please enter both your Khata Number and Khesra / Plot Number.'
      );
      return;
    }
    if (!ownerName.trim() || !village.trim() || !district.trim() || !stateName.trim()) {
      setError(
        language === 'hi'
          ? 'कृपया खातेदार का नाम, गाँव/मौजा, जिला और राज्य भरें।'
          : 'Please fill in Owner Name, Village/Mauza, District, and State.'
      );
      return;
    }
    if (!Number.isFinite(convertedHectares) || convertedHectares <= 0 || convertedHectares > 5000) {
      setError(
        language === 'hi'
          ? 'कृपया वैध क्षेत्रफल दर्ज करें (0.01 से 5000 हेक्टेयर)।'
          : 'Please enter a valid plot area (0.01 to 5000 hectares).'
      );
      return;
    }
    if (!isValidCoordinates(centerLat, centerLng)) {
      setError(
        language === 'hi'
          ? 'कृपया मानचित्र पर वैध स्थान चुनें।'
          : 'Please select valid coordinates on the map.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const now = new Date().toISOString();
      const resolvedBoundary =
        boundaryPoints.length >= 3
          ? boundaryPoints
          : createDefaultRectangleAroundPoint(centerLat, centerLng, convertedHectares);

      const finalArea =
        boundaryPoints.length >= 3
          ? calculatePolygonAreaHectares(resolvedBoundary) || convertedHectares
          : convertedHectares;

      const labelPlot =
        language === 'hi'
          ? `ख़ाता ${khataNumber.trim()} / खेसरा ${khesraNumber.trim()} — ${village.trim()}`
          : `Khata ${khataNumber.trim()} / Khesra ${khesraNumber.trim()} — ${village.trim()}`;

      const record: FarmRecord = {
        id: `farm-khata-${Date.now()}`,
        ownerId: activeFarm.ownerId || 'demo-user',
        farmerName: ownerName.trim(),
        state: stateName.trim(),
        district: district.trim(),
        village: village.trim(),
        tehsil: tehsil.trim(),
        khataNumber: khataNumber.trim(),
        khesraNumber: khesraNumber.trim(),
        soilType,
        farmName: labelPlot,
        cropType: 'Wheat',
        plantingDate: now.slice(0, 10),
        cropStage: 'Seedling / Nursery',
        areaHectares: finalArea,
        irrigationMethod,
        drainageCondition,
        expectedYieldQuintalsPerHa: 45,
        expectedPricePerQuintal: 2425,
        centerLat: Number(centerLat.toFixed(6)),
        centerLng: Number(centerLng.toFixed(6)),
        boundaryPoints: resolvedBoundary,
        isDemo: false,
        createdAt: now,
        updatedAt: now,
      };

      await onMarkParcel(record);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="khata-modal-title"
      data-testid="khata-khesra-modal"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm overflow-y-auto p-3 sm:p-6 flex items-start justify-center"
    >
      <div className="kr-panel-in w-full max-w-5xl rounded-3xl bg-white border border-[#103c2d]/15 shadow-2xl overflow-hidden my-4">
        {/* Header */}
        <div className="px-5 py-4 sm:px-6 bg-[#103c2d] text-white flex items-start justify-between gap-3">
          <div>
            <h2 id="khata-modal-title" className="text-lg font-extrabold text-[#c7f17b]">
              {language === 'hi'
                ? 'ख़ाता / खेसरा व लोकेशन से वास्तविक प्लॉट खोजें और चिह्नित करें'
                : 'Find & Mark Real Plot on Satellite by Khata, Khesra & Location'}
            </h2>
            <p className="text-xs text-white/80 mt-0.5">
              {language === 'hi'
                ? 'ख़ाता-खेसरा + गाँव/जिला/राज्य डालकर "सैटेलाइट पर वास्तविक प्लॉट खोजें" दबाएं — OSM, Open-Meteo और भूलेख लिंक के साथ वास्तविक ज़मीन देखें।'
                : 'Enter Khata/Khesra & location to resolve real OSM village/farmland geometry, terrain elevation, satellite bund view, and official state Bhulekh portal.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-xl p-1.5 text-white/75 hover:text-white hover:bg-white/10 min-h-[36px] min-w-[36px] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5">
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs font-medium text-red-800">
              {error}
            </div>
          )}

          {matchingSavedFarm && (
            <div className="rounded-2xl bg-emerald-50 border border-[#16834a]/30 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-emerald-950">
                <strong>
                  {language === 'hi'
                    ? 'यह ख़ाता/खेसरा पहले से KRISHAK में सहेजा गया है:'
                    : 'Saved parcel found in your KRISHAK records:'}
                </strong>{' '}
                {matchingSavedFarm.farmName} ({matchingSavedFarm.areaHectares} ha)
              </div>
              <button
                type="button"
                onClick={() => handleLoadSavedParcel(matchingSavedFarm)}
                className="rounded-xl bg-[#16834a] px-3 py-1.5 font-bold text-white hover:bg-[#103c2d]"
              >
                {language === 'hi' ? 'सहेजा गया प्लॉट लोड करें' : 'Load Saved Plot'}
              </button>
            </div>
          )}

          {/* Khata, Khesra & Location Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label htmlFor="kk-khata" className="block text-xs font-bold text-[#103c2d] mb-1">
                {language === 'hi' ? 'ख़ाता संख्या (Khata No.) *' : 'Khata No. *'}
              </label>
              <input
                id="kk-khata"
                data-testid="khata-number-input"
                type="text"
                value={khataNumber}
                onChange={(e) => setKhataNumber(e.target.value)}
                placeholder={language === 'hi' ? 'जैसे: 148' : 'e.g. 148'}
                className="w-full rounded-xl border border-[#103c2d]/20 px-3 py-2 text-sm font-mono-tabular"
              />
            </div>

            <div>
              <label htmlFor="kk-khesra" className="block text-xs font-bold text-[#103c2d] mb-1">
                {language === 'hi' ? 'खेसरा / खसरा संख्या *' : 'Khesra / Khasra No. *'}
              </label>
              <input
                id="kk-khesra"
                data-testid="khesra-number-input"
                type="text"
                value={khesraNumber}
                onChange={(e) => setKhesraNumber(e.target.value)}
                placeholder={language === 'hi' ? 'जैसे: 512/3' : 'e.g. 512/3'}
                className="w-full rounded-xl border border-[#103c2d]/20 px-3 py-2 text-sm font-mono-tabular"
              />
            </div>

            <div>
              <label htmlFor="kk-owner" className="block text-xs font-bold text-[#103c2d] mb-1">
                {language === 'hi' ? 'खातेदार / किसान नाम *' : 'Owner / Farmer Name *'}
              </label>
              <input
                id="kk-owner"
                data-testid="khata-owner-input"
                type="text"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="w-full rounded-xl border border-[#103c2d]/20 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="kk-tehsil" className="block text-xs font-bold text-[#103c2d] mb-1">
                {language === 'hi' ? 'तहसील / अंचल / ब्लॉक' : 'Tehsil / Block'}
              </label>
              <input
                id="kk-tehsil"
                data-testid="khata-tehsil-input"
                type="text"
                value={tehsil}
                onChange={(e) => setTehsil(e.target.value)}
                placeholder={language === 'hi' ? 'जैसे: बिहटा अंचल' : 'e.g. Bihta Block'}
                className="w-full rounded-xl border border-[#103c2d]/20 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="kk-village" className="block text-xs font-bold text-[#103c2d] mb-1">
                {language === 'hi' ? 'गाँव / मौजा *' : 'Village / Mauza *'}
              </label>
              <input
                id="kk-village"
                data-testid="khata-village-input"
                type="text"
                value={village}
                onChange={(e) => setVillage(e.target.value)}
                className="w-full rounded-xl border border-[#103c2d]/20 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="kk-district" className="block text-xs font-bold text-[#103c2d] mb-1">
                {language === 'hi' ? 'जिला *' : 'District *'}
              </label>
              <input
                id="kk-district"
                data-testid="khata-district-input"
                type="text"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="w-full rounded-xl border border-[#103c2d]/20 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="kk-state" className="block text-xs font-bold text-[#103c2d] mb-1">
                {language === 'hi' ? 'राज्य *' : 'State *'}
              </label>
              <input
                id="kk-state"
                data-testid="khata-state-input"
                type="text"
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                className="w-full rounded-xl border border-[#103c2d]/20 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="kk-soil" className="block text-xs font-bold text-[#103c2d] mb-1">
                {language === 'hi' ? 'मिट्टी का प्रकार' : 'Soil Type'}
              </label>
              <select
                id="kk-soil"
                data-testid="khata-soil-select"
                value={soilType}
                onChange={(e) => setSoilType(e.target.value)}
                className="w-full rounded-xl border border-[#103c2d]/20 px-3 py-2 text-sm bg-white"
              >
                {SOIL_TYPE_OPTIONS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {language === 'hi' ? s.labelHi : s.labelEn}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Primary Action Bar: Resolve Real Plot on Satellite */}
          <div className="rounded-2xl bg-[#103c2d]/[0.04] border border-[#16834a]/25 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#111a15]/80 max-w-xl">
              <strong className="text-[#103c2d]">
                {language === 'hi'
                  ? 'रियल सैटेलाइट व भू-डेटा लुकअप:'
                  : 'Real Geospatial & Farmland Lookup:'}
              </strong>{' '}
              {language === 'hi'
                ? 'OSM Nominatim से गाँव केंद्र, Overpass से वास्तविक कृषि खेत सीमाएं, और Open-Meteo से ऊंचाई व मौसम लेकर सैटेलाइट नक्शा खोलें।'
                : 'Resolves real village GPS (OSM Nominatim), nearby mapped farmland polygons (OSM Overpass), ground elevation (Open-Meteo), and Esri Satellite view.'}
            </div>

            <button
              type="button"
              disabled={lookupBusy}
              data-testid="khata-lookup-btn"
              onClick={() => void handleResolveRealPlot()}
              className="btn-shine inline-flex items-center gap-2 rounded-xl bg-[#103c2d] px-4 py-2.5 text-xs font-bold text-[#c7f17b] hover:bg-[#16834a] hover:text-white transition-colors min-h-[42px] shrink-0"
            >
              <Satellite className="w-4 h-4" />
              {lookupBusy
                ? language === 'hi'
                  ? 'सैटेलाइट व खेत डेटा खोजा जा रहा है...'
                  : 'Locating Real Plot on Satellite...'
                : language === 'hi'
                  ? 'सैटेलाइट पर वास्तविक प्लॉट खोजें'
                  : 'Find Real Plot on Satellite'}
            </button>
          </div>

          {/* Real Resolved Plot Information & Official Bhulekh Link Card */}
          {resolveResult && (
            <div
              data-testid="resolved-plot-info-card"
              className="rounded-2xl border border-[#16834a]/30 bg-emerald-50/60 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-extrabold text-[#103c2d] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#16834a]" />
                    {language === 'hi'
                      ? 'वास्तविक स्थान व भू-डेटा प्राप्त हुआ'
                      : 'Real Geospatial Plot Data Resolved'}
                  </p>
                  <p className="text-xs text-[#111a15]/80 mt-0.5">
                    {resolveResult.resolvedLocation.displayName}
                  </p>
                </div>

                <a
                  href={resolveResult.officialBhulekhPortal.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="official-bhulekh-link"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#103c2d]/20 bg-white px-3 py-1.5 text-xs font-bold text-[#103c2d] hover:bg-[#103c2d] hover:text-[#c7f17b] transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  {language === 'hi'
                    ? resolveResult.officialBhulekhPortal.portalNameHi
                    : resolveResult.officialBhulekhPortal.portalNameEn}
                </a>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="rounded-xl bg-white border border-[#103c2d]/10 p-2.5">
                  <span className="text-[#111a15]/60 flex items-center gap-1">
                    <Compass className="w-3 h-3 text-[#16834a]" />
                    {language === 'hi' ? 'प्लॉट GPS' : 'Plot GPS'}
                  </span>
                  <p className="font-mono-tabular font-bold text-[#103c2d] mt-0.5">
                    {resolveResult.placement.centerLat.toFixed(5)},{' '}
                    {resolveResult.placement.centerLng.toFixed(5)}
                  </p>
                </div>

                <div className="rounded-xl bg-white border border-[#103c2d]/10 p-2.5">
                  <span className="text-[#111a15]/60 flex items-center gap-1">
                    <Mountain className="w-3 h-3 text-[#16834a]" />
                    {language === 'hi' ? 'समुद्र तल ऊंचाई' : 'Elevation'}
                  </span>
                  <p className="font-mono-tabular font-bold text-[#103c2d] mt-0.5">
                    {resolveResult.terrain.elevationMeters !== null
                      ? `${resolveResult.terrain.elevationMeters} m ASL`
                      : 'N/A'}
                  </p>
                </div>

                <div className="rounded-xl bg-white border border-[#103c2d]/10 p-2.5">
                  <span className="text-[#111a15]/60 flex items-center gap-1">
                    <Thermometer className="w-3 h-3 text-[#16834a]" />
                    {language === 'hi' ? 'ताज़ा मौसम' : 'Live Conditions'}
                  </span>
                  <p className="font-mono-tabular font-bold text-[#103c2d] mt-0.5">
                    {resolveResult.terrain.currentTempC !== null
                      ? `${resolveResult.terrain.currentTempC}°C`
                      : 'N/A'}
                    {resolveResult.terrain.humidityPct !== null
                      ? ` · ${resolveResult.terrain.humidityPct}%`
                      : ''}
                  </p>
                </div>

                <div className="rounded-xl bg-white border border-[#103c2d]/10 p-2.5">
                  <span className="text-[#111a15]/60 flex items-center gap-1">
                    <Layers className="w-3 h-3 text-[#16834a]" />
                    {language === 'hi' ? 'OSM कृषि खेत' : 'Mapped OSM Fields'}
                  </span>
                  <p className="font-mono-tabular font-bold text-[#103c2d] mt-0.5">
                    {resolveResult.osmFarmlandPolygons.length > 0
                      ? `${resolveResult.osmFarmlandPolygons.length} ${
                          language === 'hi' ? 'मिले' : 'found'
                        }`
                      : language === 'hi'
                        ? '0 (सैटेलाइट ग्रिड)'
                        : '0 (Satellite Grid)'}
                  </p>
                </div>
              </div>

              {resolveResult.osmFarmlandPolygons.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold text-[#103c2d]">
                    {language === 'hi'
                      ? 'OpenStreetMap से मिले वास्तविक खेत (1 क्लिक में चुनें):'
                      : 'Real OpenStreetMap Mapped Fields Nearby (click to snap boundary):'}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {resolveResult.osmFarmlandPolygons.slice(0, 6).map((poly) => (
                      <button
                        key={poly.id}
                        type="button"
                        onClick={() => {
                          setBoundaryPoints(poly.points);
                          setCenterLat(poly.centerLat);
                          setCenterLng(poly.centerLng);
                          syncAreaField(poly.areaHectares);
                          setMapViewKey((k) => k + 1);
                        }}
                        className="rounded-lg border border-[#16834a]/35 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#103c2d] hover:bg-[#c7f17b]/40"
                      >
                        {poly.name} · {poly.areaHectares} ha ({poly.points.length} pts)
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-950 flex items-start gap-2">
                <Info className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="leading-relaxed">
                    {language === 'hi'
                      ? resolveResult.honestLimitationHi
                      : resolveResult.honestLimitationEn}
                  </p>
                  <p className="mt-1 text-[10px] font-semibold text-amber-900/80">
                    {language === 'hi' ? 'स्रोत:' : 'Data Sources:'}{' '}
                    {resolveResult.sourcesUsed.join(' · ')}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Area Converter + Irrigation + Drainage */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label htmlFor="kk-area" className="block text-xs font-bold text-[#103c2d] mb-1">
                {language === 'hi' ? 'रकबा / क्षेत्रफल' : 'Plot Area'}
              </label>
              <div className="flex gap-1.5">
                <input
                  id="kk-area"
                  type="number"
                  step="0.01"
                  value={areaValue}
                  onChange={(e) => handleUnitOrAreaChange(e.target.value, areaUnit)}
                  className="w-24 rounded-xl border border-[#103c2d]/20 px-2.5 py-2 text-sm font-mono-tabular"
                />
                <select
                  aria-label="Area Unit"
                  value={areaUnit}
                  onChange={(e) => handleUnitOrAreaChange(areaValue, e.target.value as LandAreaUnit)}
                  className="flex-1 rounded-xl border border-[#103c2d]/20 px-2 py-2 text-xs bg-white"
                >
                  {LAND_AREA_UNITS.map((u) => (
                    <option key={u.value} value={u.value}>
                      {language === 'hi' ? u.labelHi : u.labelEn}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-[11px] font-mono-tabular text-[#16834a] mt-1">
                ≈ {convertedHectares} ha
              </p>
            </div>

            <div>
              <label htmlFor="kk-irrigation" className="block text-xs font-bold text-[#103c2d] mb-1">
                {language === 'hi' ? 'सिंचाई सुविधा' : 'Irrigation Access'}
              </label>
              <select
                id="kk-irrigation"
                value={irrigationMethod}
                onChange={(e) => setIrrigationMethod(e.target.value)}
                className="w-full rounded-xl border border-[#103c2d]/20 px-3 py-2 text-sm bg-white"
              >
                {IRRIGATION_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="kk-drainage" className="block text-xs font-bold text-[#103c2d] mb-1">
                {language === 'hi' ? 'जल निकासी' : 'Drainage Condition'}
              </label>
              <select
                id="kk-drainage"
                value={drainageCondition}
                onChange={(e) => setDrainageCondition(e.target.value as DrainageCondition)}
                className="w-full rounded-xl border border-[#103c2d]/20 px-3 py-2 text-sm bg-white"
              >
                <option value="GOOD">{language === 'hi' ? 'अच्छी (GOOD)' : 'GOOD'}</option>
                <option value="MODERATE">{language === 'hi' ? 'मध्यम (MODERATE)' : 'MODERATE'}</option>
                <option value="POOR">{language === 'hi' ? 'कमजोर / जलभराव (POOR)' : 'POOR'}</option>
              </select>
            </div>

            {/* Live India Village Locator */}
            <div>
              <label htmlFor="kk-search-place" className="block text-xs font-bold text-[#103c2d] mb-1">
                {language === 'hi' ? 'स्थान सुझाव खोजें (OSM)' : 'Search Village Candidates'}
              </label>
              <div className="flex gap-1.5">
                <input
                  id="kk-search-place"
                  type="text"
                  value={placeQuery}
                  onChange={(e) => setPlaceQuery(e.target.value)}
                  placeholder={language === 'hi' ? 'गाँव या ब्लॉक लिखें...' : 'Village, Block, State...'}
                  className="flex-1 min-w-0 rounded-xl border border-[#103c2d]/20 px-2.5 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={searchingPlace}
                  onClick={() => void handlePlaceSearch()}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#103c2d] px-3 py-2 text-xs font-bold text-[#c7f17b] hover:bg-[#16834a] hover:text-white shrink-0"
                >
                  <Search className="w-3.5 h-3.5" />
                  {searchingPlace ? '...' : language === 'hi' ? 'खोजें' : 'Find'}
                </button>
              </div>
            </div>
          </div>

          {placeResults.length > 0 && (
            <div className="rounded-2xl border border-[#16834a]/25 bg-[#f5f7f2] p-3 space-y-1.5">
              <p className="text-[11px] font-bold text-[#103c2d]">
                {language === 'hi' ? 'मानचित्र स्थान चुनें:' : 'Select matched Indian location:'}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {placeResults.map((hit, idx) => (
                  <button
                    key={`${hit.lat}-${hit.lng}-${idx}`}
                    type="button"
                    onClick={() => applyPlaceHit(hit)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-[#103c2d]/15 px-3 py-1.5 text-xs font-medium text-[#103c2d] hover:bg-[#c7f17b]/40 text-left"
                  >
                    <MapPin className="w-3.5 h-3.5 text-[#16834a] shrink-0" />
                    <span className="truncate max-w-xs">{hit.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Embedded Satellite Map Picker with Draggable Bund Vertices & OSM Fields */}
          <CustomPlotMapPicker
            language={language}
            farmerName={
              khataNumber && khesraNumber
                ? `${ownerName} (Khata ${khataNumber}/${khesraNumber})`
                : ownerName
            }
            centerLat={centerLat}
            centerLng={centerLng}
            areaHectares={convertedHectares}
            boundaryPoints={boundaryPoints}
            defaultLayer="satellite"
            initialDrawingMode={false}
            osmPolygons={resolveResult?.osmFarmlandPolygons || []}
            viewKey={mapViewKey}
            onChange={handlePickerChange}
          />

          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-2xl border border-[#103c2d]/20 px-5 py-2.5 text-xs font-semibold text-[#103c2d] hover:bg-[#f5f7f2] min-h-[42px]"
            >
              {language === 'hi' ? 'रद्द करें' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={submitting}
              data-testid="khata-mark-submit-btn"
              className="btn-shine inline-flex items-center gap-2 rounded-2xl bg-[#16834a] px-6 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-[#103c2d] transition-colors min-h-[44px]"
            >
              <CheckCircle2 className="w-4 h-4 text-[#c7f17b]" />
              {submitting
                ? language === 'hi'
                  ? 'ज़मीन सहेजी जा रही है...'
                  : 'Saving Parcel...'
                : language === 'hi'
                  ? 'ख़ाता-खेसरा ज़मीन चिह्नित करें और बुवाई सलाह पाएं'
                  : 'Mark Khata/Khesra Parcel & Get Crop Plan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
