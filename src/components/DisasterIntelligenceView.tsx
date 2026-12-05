import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { useTranslation } from 'react-i18next';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  CloudRain,
  Crosshair,
  Database,
  Droplets,
  Expand,
  Gauge,
  Layers as LayersIcon,
  ListFilter,
  Locate,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  Satellite,
  Search,
  ShieldAlert,
  Siren,
  ThermometerSun,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import type { FarmRecord } from '../services/demoData';
import { SIMULATED_DISASTER_VILLAGES } from '../services/demoData';
import type { LiveWeatherData } from '../services/weatherService';
import { searchVillagePresets, type LatLngPoint } from '../utils/geo';
import {
  DISASTER_TYPES,
  DISASTER_TYPE_MAP,
  DATA_STATUS_LABEL,
  FORECAST_HORIZONS,
  RISK_BAND_STYLE,
  SOURCE_TYPE_LABEL,
  severityLabel,
  severityRank,
  type DisasterType,
  type ForecastHorizon,
  type RiskBand,
} from '../utils/disasterIntelligence';
import { buildHazardZones, type HazardZone } from '../utils/hazardEngine';
import { evaluateFarmsAgainstZones, summarizeRisk, type FarmRiskResult } from '../utils/farmRiskEngine';
import type { KrishakNotification } from '../services/notifications';
import type { RiskHistoryEntry } from '../services/riskHistory';
import {
  fetchNasaPower,
  fetchRiverDischarge,
  fetchSoilMoisture,
  type NasaPowerData,
  type ProviderEnvelope,
  type RiverDischargeData,
  type SoilMoistureData,
} from '../services/disasterDataProviders';
import {
  BentoGrid,
  BentoItem,
  Chip,
  cx,
  DataSourceLabel,
  EmptyState,
  MapControl,
  MapControlButton,
  PremiumButton,
  PremiumCard,
  RiskIndicator,
  riskLevelFromSeverity,
  SectionHeader,
} from './ui';

interface DisasterIntelligenceViewProps {
  language: 'en' | 'hi';
  farms: FarmRecord[];
  activeFarm: FarmRecord;
  weather: LiveWeatherData | null;
  isDemoMode: boolean;
  notifications: KrishakNotification[];
  riskHistory: RiskHistoryEntry[];
  onSelectFarm: (id: string) => void;
  onOpenFarmAlerts: (farmId: string) => void;
  onAssessmentsComputed?: (results: FarmRiskResult[], horizon: ForecastHorizon) => void;
  /** Voice-driven initial hazard layer. */
  initialHazard?: DisasterType;
  /** Voice-driven "high-risk only" filter. */
  highRiskOnly?: boolean;
}

const HAZARD_ICON: Record<DisasterType, React.ReactNode> = {
  HEAVY_RAINFALL: <CloudRain className="w-3.5 h-3.5" />,
  FLOOD: <Waves className="w-3.5 h-3.5" />,
  HEATWAVE: <ThermometerSun className="w-3.5 h-3.5" />,
  STRONG_WIND: <Wind className="w-3.5 h-3.5" />,
  DROUGHT: <Droplets className="w-3.5 h-3.5" />,
};

const NEXT_STEP: Record<DisasterType, { en: string; hi: string }> = {
  FLOOD: {
    en: 'Check field drainage, move stored produce to higher ground and review official flood warnings.',
    hi: 'खेत की जल निकासी जाँचें, भंडारित उपज ऊँचाई पर रखें और आधिकारिक बाढ़ चेतावनी देखें।',
  },
  HEAVY_RAINFALL: {
    en: 'Clear drainage channels and review official weather warnings.',
    hi: 'जल निकासी नालियाँ साफ़ करें और आधिकारिक मौसम चेतावनी देखें।',
  },
  DROUGHT: {
    en: 'Plan supplementary irrigation and mulch to conserve soil moisture.',
    hi: 'पूरक सिंचाई और मल्चिंग की योजना बनाएँ।',
  },
  HEATWAVE: {
    en: 'Irrigate in the early morning or evening and avoid midday field work.',
    hi: 'सुबह जल्दी या शाम को सिंचाई करें और दोपहर में खेत का काम टालें।',
  },
  STRONG_WIND: {
    en: 'Avoid spraying and secure nursery covers and harvested produce.',
    hi: 'छिड़काव टालें और नर्सरी कवर तथा कटी फसल सुरक्षित रखें।',
  },
};

const BASEMAP = {
  street: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    labelEn: 'Street map (OSM)',
    labelHi: 'स्ट्रीट मैप (OSM)',
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution:
      'Imagery &copy; Esri, Maxar, Earthstar Geographics — licensed World Imagery basemap',
    labelEn: 'Satellite (Esri World Imagery)',
    labelHi: 'सैटेलाइट (Esri World Imagery)',
  },
} as const;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const DisasterIntelligenceView: React.FC<DisasterIntelligenceViewProps> = ({
  language,
  farms,
  activeFarm,
  weather,
  isDemoMode,
  notifications,
  riskHistory,
  onSelectFarm,
  onOpenFarmAlerts,
  onAssessmentsComputed,
  initialHazard,
  highRiskOnly = false,
}) => {
  const { t } = useTranslation();
  const isHi = language === 'hi';

  const mapRef = useRef<HTMLDivElement | null>(null);
  const mapInstance = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const hazardGroupRef = useRef<L.LayerGroup | null>(null);
  const farmGroupRef = useRef<L.LayerGroup | null>(null);
  const markerGroupRef = useRef<L.LayerGroup | null>(null);
  const pulseGroupRef = useRef<L.LayerGroup | null>(null);
  const realGroupRef = useRef<L.LayerGroup | null>(null);

  const [selectedDisaster, setSelectedDisaster] = useState<DisasterType>(
    initialHazard ?? 'HEAVY_RAINFALL'
  );
  const [horizon, setHorizon] = useState<ForecastHorizon>(initialHazard === 'DROUGHT' ? '7D' : 'NOW');
  const [bandFilter, setBandFilter] = useState<RiskBand | 'ALL'>('ALL');
  const [highRiskToggle, setHighRiskToggle] = useState(highRiskOnly);
  const [baseLayer, setBaseLayer] = useState<'street' | 'satellite'>('street');
  const [showHazards, setShowHazards] = useState(true);
  const [showFarms, setShowFarms] = useState(true);
  const [showVillages, setShowVillages] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [villageQuery, setVillageQuery] = useState('');
  const [locatedPoint, setLocatedPoint] = useState<LatLngPoint | null>(null);

  // Phase 14/15/19 — real provider data (river discharge, soil moisture, NASA POWER).
  const [realData, setRealData] = useState<{
    flood: ProviderEnvelope<RiverDischargeData> | null;
    soil: ProviderEnvelope<SoilMoistureData> | null;
    power: ProviderEnvelope<NasaPowerData> | null;
  }>({ flood: null, soil: null, power: null });
  const [realLoading, setRealLoading] = useState(false);
  const [showRealLayers, setShowRealLayers] = useState(true);
  const [chartTab, setChartTab] = useState<'RAINFALL' | 'RIVER' | 'SOIL'>('RAINFALL');

  // Phase 15 — per-layer visibility, opacity and the left-side layers panel.
  const [layerOpacity, setLayerOpacity] = useState<Record<string, number>>({
    HAZARD_ZONES: 1,
    FARM_BOUNDARIES: 1,
    VILLAGE_MARKERS: 1,
    RIVER_DISCHARGE: 1,
  });
  const [layersPanelOpen, setLayersPanelOpen] = useState(true);

  // Phase 19 — forecast playback over the real GloFAS discharge time series.
  const [playIdx, setPlayIdx] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    // Command-centre default: layers panel is docked open on desktop, closed on
    // phones (where it becomes a bottom sheet) to keep the map usable.
    setLayersPanelOpen(window.matchMedia('(min-width: 1024px)').matches);
  }, []);

  const opacityOf = (key: string) => layerOpacity[key] ?? 1;
  const setOpacityOf = (key: string, value: number) =>
    setLayerOpacity((prev) => ({ ...prev, [key]: value }));

  useEffect(() => {
    if (initialHazard) {
      setSelectedDisaster(initialHazard);
      const meta = DISASTER_TYPE_MAP[initialHazard];
      if (!meta.supportedHorizons.includes(horizon)) {
        setHorizon(meta.supportedHorizons[0]);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialHazard]);

  useEffect(() => {
    if (highRiskOnly) setHighRiskToggle(true);
  }, [highRiskOnly]);

  const meta = DISASTER_TYPE_MAP[selectedDisaster];

  // Reset the horizon if the selected hazard does not support it.
  useEffect(() => {
    if (!meta.supportedHorizons.includes(horizon)) {
      setHorizon(meta.supportedHorizons[0]);
    }
  }, [meta, horizon]);

  const allZones = useMemo(
    () =>
      buildHazardZones({
        weather,
        farms,
        horizon,
        includeSimulatedFlood: isDemoMode,
        simulatedFloodVillages: SIMULATED_DISASTER_VILLAGES,
      }),
    [weather, farms, horizon, isDemoMode]
  );

  const districtOptions = useMemo(() => {
    const set = new Set(farms.map((f) => `${f.district} (${f.state})`));
    return [...set];
  }, [farms]);

  const visibleZones = useMemo(() => {
    return allZones.filter((z) => {
      if (z.disasterType !== selectedDisaster) return false;
      if (bandFilter !== 'ALL' && z.band !== bandFilter) return false;
      if (highRiskToggle && z.band !== 'RED') return false;
      return true;
    });
  }, [allZones, selectedDisaster, bandFilter, highRiskToggle]);

  const assessments = useMemo(
    () => evaluateFarmsAgainstZones(farms, visibleZones, horizon),
    [farms, visibleZones, horizon]
  );

  const summary = useMemo(() => summarizeRisk(assessments), [assessments]);

  useEffect(() => {
    onAssessmentsComputed?.(assessments, horizon);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assessments, horizon]);

  const farmById = useMemo(() => {
    const map = new Map<string, FarmRecord>();
    farms.forEach((f) => map.set(f.id, f));
    return map;
  }, [farms]);

  const activeAlerts = useMemo(
    () =>
      notifications
        .filter((n) => !n.isRead)
        .sort((a, b) => severityRank(b.severity) - severityRank(a.severity))
        .slice(0, 8),
    [notifications]
  );

  const selectedZone = useMemo(
    () => visibleZones.find((z) => z.id === selectedZoneId) ?? visibleZones[0] ?? null,
    [visibleZones, selectedZoneId]
  );

  /* ---------------- Phase 14/15/19 — real provider data ---------------- */
  const loadRealData = useCallback(async () => {
    setRealLoading(true);
    const [flood, soil, power] = await Promise.all([
      fetchRiverDischarge(activeFarm.centerLat, activeFarm.centerLng, {
        forecastDays: 30,
        pastDays: 7,
      }),
      fetchSoilMoisture(activeFarm.centerLat, activeFarm.centerLng, 3),
      fetchNasaPower(activeFarm.centerLat, activeFarm.centerLng, 10),
    ]);
    setRealData({ flood, soil, power });
    setRealLoading(false);
  }, [activeFarm.centerLat, activeFarm.centerLng]);

  useEffect(() => {
    void loadRealData();
  }, [loadRealData]);

  // Rainfall: observed past days (NASA POWER) + forecast days (Open-Meteo weather).
  const rainfallChart = useMemo(() => {
    const past = (realData.power?.data?.series ?? [])
      .slice(-7)
      .map((p) => ({ label: p.date.slice(5), past: p.precipitationMm ?? 0, forecast: null as number | null }));
    const forecast = (weather?.daily ?? [])
      .slice(0, 7)
      .map((d) => ({ label: d.date.slice(5), past: null as number | null, forecast: d.rainfallMm ?? 0 }));
    return [...past, ...forecast];
  }, [realData.power, weather]);

  const riverChart = useMemo(
    () =>
      (realData.flood?.data?.points ?? []).map((p) => ({
        label: p.date.slice(5),
        discharge: p.dischargeM3s ?? 0,
      })),
    [realData.flood]
  );

  const soilChart = useMemo(() => {
    const series = realData.soil?.data?.series ?? [];
    return series
      .filter((_, i) => i % 3 === 0)
      .map((p) => ({
        label: p.time.slice(11, 16),
        moisture: p.soilMoisture0to7 ?? 0,
      }));
  }, [realData.soil]);

  const realLayerStatus = useMemo(
    () => [
      { id: 'FLOOD', env: realData.flood },
      { id: 'SOIL', env: realData.soil },
      { id: 'POWER', env: realData.power },
    ],
    [realData]
  );

  // Phase 19 — advance the forecast playback frame while playing.
  const riverFrameCount = riverChart.length;
  useEffect(() => {
    if (!playing || riverFrameCount === 0) return;
    const id = window.setInterval(() => {
      setPlayIdx((i) => (i + 1) % riverFrameCount);
    }, 900);
    return () => window.clearInterval(id);
  }, [playing, riverFrameCount]);

  // Keep the frame index in range when the real time series changes length.
  useEffect(() => {
    if (riverFrameCount > 0 && playIdx >= riverFrameCount) setPlayIdx(0);
  }, [playIdx, riverFrameCount]);

  /* ---------------- Leaflet map lifecycle ---------------- */
  useEffect(() => {
    if (!mapRef.current || mapInstance.current) return;
    const map = L.map(mapRef.current, {
      center: [activeFarm.centerLat, activeFarm.centerLng],
      zoom: 10,
      zoomControl: true,
    });
    const tile = L.tileLayer(BASEMAP.street.url, {
      attribution: BASEMAP.street.attribution,
      maxZoom: 19,
    }).addTo(map);
    baseLayerRef.current = tile;
    hazardGroupRef.current = L.layerGroup().addTo(map);
    farmGroupRef.current = L.layerGroup().addTo(map);
    markerGroupRef.current = L.layerGroup().addTo(map);
    pulseGroupRef.current = L.layerGroup().addTo(map);
    realGroupRef.current = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      setLocatedPoint({ lat: e.latlng.lat, lng: e.latlng.lng });
    });

    mapInstance.current = map;
    return () => {
      map.remove();
      mapInstance.current = null;
      baseLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recenter when the active farm changes.
  useEffect(() => {
    const map = mapInstance.current;
    if (!map) return;
    map.setView([activeFarm.centerLat, activeFarm.centerLng], map.getZoom(), { animate: true });
  }, [activeFarm.centerLat, activeFarm.centerLng, activeFarm.id]);

  // Swap basemap tiles.
  useEffect(() => {
    const map = mapInstance.current;
    if (!map) return;
    if (baseLayerRef.current) map.removeLayer(baseLayerRef.current);
    const conf = BASEMAP[baseLayer];
    baseLayerRef.current = L.tileLayer(conf.url, { attribution: conf.attribution, maxZoom: 19 }).addTo(map);
  }, [baseLayer]);

  // Draw hazard polygons.
  useEffect(() => {
    const group = hazardGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showHazards) return;

    visibleZones.forEach((zone) => {
      const latlngs = zone.geometry.map((p) => [p.lat, p.lng] as [number, number]);
      const op = opacityOf('HAZARD_ZONES');
      const polygon = L.polygon(latlngs, {
        color: zone.bandHex,
        weight: 2,
        opacity: op,
        fillColor: zone.bandHex,
        fillOpacity: 0.16 * op,
        dashArray: zone.sourceType === 'SIMULATION' ? '6 6' : undefined,
      });
      const affected = zone.affectedFarmIds
        .map((id) => farmById.get(id)?.farmName)
        .filter(Boolean) as string[];
      const sev = severityLabel(zone.severity);
      const next = NEXT_STEP[zone.disasterType];
      const sourceLabel =
        zone.sourceType === 'SIMULATION'
          ? isHi
            ? 'सिम्युलेटेड परिदृश्य'
            : 'Simulated scenario'
          : zone.provenance.sourceName;
      polygon.bindPopup(
        `<div style="min-width:230px;font-size:12px;line-height:1.45">
          <strong style="color:#103c2d">${escapeHtml(isHi ? zone.areaNameHi : zone.areaNameEn)}</strong><br/>
          <span style="color:${zone.bandHex};font-weight:700">● ${escapeHtml(
            isHi ? DISASTER_TYPE_MAP[zone.disasterType].labelHi : DISASTER_TYPE_MAP[zone.disasterType].labelEn
          )} — ${escapeHtml(isHi ? sev.hi : sev.en)}</span><br/>
          <b>${isHi ? 'समय' : 'Window'}:</b> ${escapeHtml(
            isHi ? FORECAST_HORIZONS.find((h) => h.id === zone.horizon)?.labelHi ?? zone.horizon
                 : FORECAST_HORIZONS.find((h) => h.id === zone.horizon)?.labelEn ?? zone.horizon
          )}<br/>
          <b>${isHi ? 'स्रोत' : 'Source'}:</b> ${escapeHtml(sourceLabel)}<br/>
          <b>${isHi ? 'अंतिम अद्यतन' : 'Last updated'}:</b> ${escapeHtml(
            new Date(zone.provenance.retrievedAt).toLocaleString()
          )}<br/>
          <b>${isHi ? 'डेटा स्थिति' : 'Data status'}:</b> ${escapeHtml(
            isHi ? DATA_STATUS_LABEL[zone.dataStatus].hi : DATA_STATUS_LABEL[zone.dataStatus].en
          )}${zone.approximate ? (isHi ? ' · अनुमानित' : ' · approximate') : ''}<br/>
          <span style="display:block;margin-top:4px">${escapeHtml(
            isHi ? zone.explanationHi : zone.explanationEn
          )}</span>
          <b style="display:block;margin-top:5px">${isHi ? 'प्रभावित खेत' : 'Affected farms'}:</b>
          ${affected.length ? escapeHtml(affected.join(', ')) : isHi ? 'कोई पंजीकृत खेत नहीं' : 'No registered farm inside'}
          <b style="display:block;margin-top:5px">${isHi ? 'अगले कदम' : 'Next steps'}:</b>
          ${escapeHtml(isHi ? next.hi : next.en)}
        </div>`
      );
      polygon.on('click', () => {
        setSelectedZoneId(zone.id);
        setSidebarOpen(true);
      });
      group.addLayer(polygon);
    });
  }, [visibleZones, showHazards, farmById, isHi, layerOpacity.HAZARD_ZONES]);

  // Draw farm boundaries.
  useEffect(() => {
    const group = farmGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showFarms) return;
    farms.forEach((farm) => {
      if (farm.boundaryPoints.length < 3) return;
      const isActive = farm.id === activeFarm.id;
      const op = opacityOf('FARM_BOUNDARIES');
      const latlngs = farm.boundaryPoints.map((p) => [p.lat, p.lng] as [number, number]);
      const poly = L.polygon(latlngs, {
        color: isActive ? '#103c2d' : '#16834a',
        weight: isActive ? 3 : 2,
        opacity: op,
        fillColor: '#91bd65',
        fillOpacity: (isActive ? 0.28 : 0.14) * op,
      });
      poly.bindPopup(
        `<div style="font-size:12px">
          <strong style="color:#103c2d">${escapeHtml(farm.farmName)}</strong><br/>
          ${escapeHtml(farm.village)}, ${escapeHtml(farm.district)}<br/>
          ${farm.areaHectares} ha · ${escapeHtml(farm.cropType)}
        </div>`
      );
      poly.on('click', () => onSelectFarm(farm.id));
      group.addLayer(poly);
    });
  }, [farms, activeFarm.id, showFarms, onSelectFarm, layerOpacity.FARM_BOUNDARIES]);

  // Draw village markers (saved farm villages + simulated flood villages in demo).
  useEffect(() => {
    const group = markerGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showVillages) return;

    farms.forEach((farm) => {
      L.circleMarker([farm.centerLat, farm.centerLng], {
        radius: 5,
        color: '#103c2d',
        weight: 2,
        opacity: opacityOf('VILLAGE_MARKERS'),
        fillColor: '#c7f17b',
        fillOpacity: 0.95 * opacityOf('VILLAGE_MARKERS'),
      })
        .bindTooltip(`${farm.village} · ${farm.farmName}`, { direction: 'top' })
        .addTo(group);
    });

    if (isDemoMode && selectedDisaster === 'FLOOD') {
      SIMULATED_DISASTER_VILLAGES.forEach((v) => {
        L.circleMarker([v.lat, v.lng], {
          radius: 6,
          color: '#DC2626',
          weight: 2,
          opacity: opacityOf('VILLAGE_MARKERS'),
          fillColor: '#FEE2E2',
          fillOpacity: 0.9 * opacityOf('VILLAGE_MARKERS'),
        })
          .bindTooltip(
            `${v.villageName} · ${isHi ? 'सिम्युलेटेड' : 'SIMULATED'} ${v.riskScore}/100`,
            { direction: 'top' }
          )
          .addTo(group);
      });
    }
  }, [farms, showVillages, isDemoMode, selectedDisaster, isHi, layerOpacity.VILLAGE_MARKERS]);

  // Restrained pulse on high-risk affected farm centroids (Phase 14).
  useEffect(() => {
    const group = pulseGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showFarms) return;
    assessments
      .filter((a) => a.band === 'RED' && a.withinRegion)
      .forEach((a) => {
        const farm = farmById.get(a.farmId);
        if (!farm) return;
        const icon = L.divIcon({
          className: 'kr-pulse-marker',
          html: '<span class="kr-pulse-ring"></span>',
          iconSize: [18, 18],
        });
        L.marker([farm.centerLat, farm.centerLng], { icon, interactive: false }).addTo(group);
      });
  }, [assessments, farmById, showFarms]);

  // Located point marker (location selection).
  useEffect(() => {
    const map = mapInstance.current;
    if (!map) return;
    const existing = (map as unknown as { _krLocated?: L.Marker })._krLocated;
    if (existing) map.removeLayer(existing);
    if (locatedPoint) {
      const marker = L.marker([locatedPoint.lat, locatedPoint.lng])
        .bindTooltip(
          `${locatedPoint.lat.toFixed(5)}, ${locatedPoint.lng.toFixed(5)}`,
          { direction: 'top' }
        )
        .addTo(map);
      (map as unknown as { _krLocated?: L.Marker })._krLocated = marker;
    }
  }, [locatedPoint]);

  // Phase 15 — real, independently-selectable provider markers (river gauge + soil sample).
  useEffect(() => {
    const group = realGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showRealLayers) return;

    const flood = realData.flood;
    if (flood?.ok && flood.data) {
      const pts = flood.data.points;
      const op = opacityOf('RIVER_DISCHARGE');
      const frame = pts[Math.min(playIdx, Math.max(0, pts.length - 1))];
      const latest = pts[0]?.dischargeM3s ?? null;
      const frameValue = frame?.dischargeM3s ?? latest;
      const peak = pts.reduce<number | null>((m, p) => {
        if (p.dischargeM3s == null) return m;
        return m == null ? p.dischargeM3s : Math.max(m, p.dischargeM3s);
      }, null);
      L.circleMarker([activeFarm.centerLat, activeFarm.centerLng], {
        radius: 7,
        color: '#38bdf8',
        weight: 2,
        opacity: op,
        fillColor: '#0ea5e9',
        fillOpacity: 0.85 * op,
      })
        .bindTooltip(
          `${isHi ? 'नदी प्रवाह (GloFAS)' : 'River discharge (GloFAS)'} · ${
            frameValue != null ? `${frameValue.toFixed(1)} m³/s` : '—'
          }${frame?.date ? ` · ${frame.date.slice(5)}` : ''}`,
          { direction: 'top' }
        )
        .bindPopup(
          `<div style="font-size:12px;min-width:200px">
            <strong>${isHi ? 'नदी प्रवाह पूर्वानुमान' : 'River discharge forecast'}</strong><br/>
            GloFAS v4 · Open-Meteo Flood API<br/>
            ${isHi ? 'फ़्रेम' : 'Frame'}: <b>${escapeHtml(frame?.date ?? '—')}</b><br/>
            ${isHi ? 'अब' : 'Current'}: <b>${latest != null ? latest.toFixed(1) : '—'}</b> m³/s<br/>
            ${isHi ? 'चयनित' : 'Selected'}: <b>${frameValue != null ? frameValue.toFixed(1) : '—'}</b> m³/s<br/>
            ${isHi ? 'पूर्वानुमान अधिकतम' : 'Forecast peak'}: <b>${peak != null ? peak.toFixed(1) : '—'}</b> m³/s
          </div>`
        )
        .addTo(group);
    } else if (flood) {
      L.marker([activeFarm.centerLat, activeFarm.centerLng], {
        icon: L.divIcon({
          className: '',
          html: '<div style="background:#111;border:1px solid #666;color:#aaa;font-size:10px;padding:2px 6px;border-radius:8px">no river cell</div>',
          iconSize: [70, 18],
          iconAnchor: [35, 9],
        }),
        interactive: false,
      }).addTo(group);
    }
  }, [realData.flood, showRealLayers, activeFarm.centerLat, activeFarm.centerLng, isHi, playIdx, layerOpacity.RIVER_DISCHARGE]);

  const handleFullscreen = () => {
    const el = mapRef.current?.parentElement;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        const req = el.requestFullscreen?.();
        if (req && typeof req.then === 'function') {
          req.then(() => setFullscreen(true)).catch(() => setFullscreen(false));
        } else {
          setFullscreen(true);
        }
      } else {
        const exit = document.exitFullscreen?.();
        if (exit && typeof exit.then === 'function') {
          exit.then(() => setFullscreen(false)).catch(() => {});
        } else {
          setFullscreen(false);
        }
      }
    } catch {
      setFullscreen(false);
    }
  };

  useEffect(() => {
    const onFsChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleVillageSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = villageQuery.trim();
    if (!q) return;
    const farmMatch = farms.find(
      (f) =>
        f.village.toLowerCase().includes(q.toLowerCase()) ||
        f.district.toLowerCase().includes(q.toLowerCase()) ||
        f.farmName.toLowerCase().includes(q.toLowerCase())
    );
    if (farmMatch) {
      onSelectFarm(farmMatch.id);
      mapInstance.current?.setView([farmMatch.centerLat, farmMatch.centerLng], 13, { animate: true });
      return;
    }
    const preset = searchVillagePresets(q)[0];
    if (preset) {
      mapInstance.current?.setView([preset.lat, preset.lng], 13, { animate: true });
    }
  };

  const lastUpdated =
    selectedZone?.provenance.retrievedAt || weather?.fetchedAt || null;

  const provenanceSources = useMemo(() => {
    const seen = new Map<string, HazardZone['provenance']>();
    allZones.forEach((z) => {
      if (z.provenance.sourceName && !seen.has(z.provenance.sourceName)) {
        seen.set(z.provenance.sourceName, z.provenance);
      }
    });
    return [...seen.values()];
  }, [allZones]);

  return (
    <div className="kr-module-enter kr-command space-y-5">
      {/* Command strip — live operational readout */}
      <div className="kr-rise-in kr-command-strip">
        <span>
          {isHi ? 'संचालन केंद्र' : 'OPS CENTRE'}
        </span>
        <span>
          {isHi ? 'सक्रिय खेत' : 'ACTIVE FARM'}: <strong>{activeFarm.farmName}</strong>
        </span>
        <span>
          GPS: <strong>{activeFarm.centerLat.toFixed(4)}, {activeFarm.centerLng.toFixed(4)}</strong>
        </span>
        <span>
          {isHi ? 'हैज़र्ड' : 'HAZARD'}:{' '}
          <strong style={{ color: RISK_BAND_STYLE[bandFilter === 'ALL' ? 'GREY' : bandFilter].hex }}>
            {isHi ? DISASTER_TYPE_MAP[selectedDisaster].labelHi : DISASTER_TYPE_MAP[selectedDisaster].labelEn}
          </strong>
        </span>
        <span>
          {isHi ? 'क्षेत्र' : 'ZONES'}: <strong>{visibleZones.length}</strong>
        </span>
        <span>
          {isHi ? 'अंतिम डेटा' : 'DATA'}:{' '}
          <strong>{lastUpdated ? new Date(lastUpdated).toLocaleTimeString() : '—'}</strong>
        </span>
        <span className="ml-auto inline-flex items-center gap-1.5">
          <span
            className="size-2 rounded-full"
            style={{ background: realLoading ? '#f59e0b' : realData.flood?.ok || realData.soil?.ok ? '#34d399' : '#94a3b8' }}
          />
          {isHi ? 'रियल प्रोवाइडर' : 'REAL PROVIDERS'}:{' '}
          <strong>
            {[realData.flood?.ok, realData.soil?.ok, realData.power?.ok].filter(Boolean).length}/3
          </strong>
          <button
            type="button"
            onClick={() => void loadRealData()}
            className="ml-1 inline-flex items-center gap-1 rounded-md border border-[color:var(--kr-soft-border)] px-1.5 py-0.5 text-[10px] font-bold hover:bg-white/10"
            aria-label={isHi ? 'रीयल डेटा पुनः लोड करें' : 'Refresh real provider data'}
          >
            <RefreshCw className={cx('size-3', realLoading && 'animate-spin')} />
          </button>
        </span>
      </div>

      {/* Header */}
      <SectionHeader
        className="kr-rise-in"
        icon={<ShieldAlert className="size-5" />}
        title={isHi ? 'कृषक आपदा निगरानी' : 'KRISHAK Disaster Intelligence'}
        subtitle={
          isHi
            ? 'वास्तविक Open-Meteo पूर्वानुमान से बने क्षेत्रीय जोखिम संकेतक, सिम्युलेटेड बाढ़ परत और अज्ञात-डेटा ग्रे स्थिति। किसी भी क्षेत्र का रंग वास्तविक डेटा या स्पष्ट सिम्युलेशन पर आधारित है।'
            : 'Regional hazard indicators derived from real Open-Meteo forecasts, a labelled simulated flood layer, and a grey unknown-data state. Every colour is backed by real data or an explicit simulation.'
        }
        action={
          lastUpdated ? (
            <Chip tone="gold">
              {isHi ? 'अंतिम अद्यतन' : 'Last updated'}: {new Date(lastUpdated).toLocaleString()}
            </Chip>
          ) : null
        }
      />

      {/* Control bar */}
      <PremiumCard className="kr-rise-in space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="district-select">District</label>
          <select
            id="district-select"
            className="min-h-[40px] rounded-xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] px-3 py-2 text-xs font-semibold text-[color:var(--kr-premium-ink)]"
            value={activeFarm.district}
            onChange={(e) => {
              const target = farms.find((f) => f.district === e.target.value);
              if (target) onSelectFarm(target.id);
            }}
          >
            {districtOptions.map((d) => (
              <option key={d} value={d.split(' (')[0]}>{d}</option>
            ))}
          </select>

          <label className="sr-only" htmlFor="farm-select">Farm</label>
          <select
            id="farm-select"
            className="min-h-[40px] max-w-[220px] rounded-xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] px-3 py-2 text-xs font-semibold text-[color:var(--kr-premium-ink)]"
            value={activeFarm.id}
            onChange={(e) => onSelectFarm(e.target.value)}
          >
            {farms.map((f) => (
              <option key={f.id} value={f.id}>
                {f.farmName} — {f.village}
              </option>
            ))}
          </select>

          <form onSubmit={handleVillageSearch} className="flex flex-wrap items-center gap-1.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[color:var(--kr-secondary-text)]" />
              <input
                value={villageQuery}
                onChange={(e) => setVillageQuery(e.target.value)}
                placeholder={isHi ? 'गाँव / जिला खोजें' : 'Search village / district'}
                className="min-h-[40px] w-[190px] rounded-xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] py-2 pl-8 pr-2.5 text-xs text-[color:var(--kr-premium-ink)]"
              />
            </div>
            <PremiumButton type="submit" size="md">
              {isHi ? 'खोजें' : 'Find'}
            </PremiumButton>
          </form>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <PremiumButton
              type="button"
              variant="secondary"
              size="md"
              onClick={() => setBaseLayer((b) => (b === 'street' ? 'satellite' : 'street'))}
              icon={baseLayer === 'street' ? <Satellite className="w-3.5 h-3.5" /> : <Locate className="w-3.5 h-3.5" />}
            >
              {baseLayer === 'street'
                ? (isHi ? 'सैटेलाइट' : 'Satellite')
                : (isHi ? 'स्ट्रीट' : 'Street')}
            </PremiumButton>
            <PremiumButton
              type="button"
              variant="secondary"
              size="md"
              onClick={handleFullscreen}
              icon={fullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Expand className="w-3.5 h-3.5" />}
            >
              <span className="hidden sm:inline">{isHi ? 'पूर्ण स्क्रीन' : 'Fullscreen'}</span>
            </PremiumButton>
          </div>
        </div>

        {/* Disaster type chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          {DISASTER_TYPES.map((d) => {
            const active = d.id === selectedDisaster;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => {
                  setSelectedDisaster(d.id);
                  setSelectedZoneId(null);
                  if (!d.supportedHorizons.includes(horizon)) setHorizon(d.supportedHorizons[0]);
                }}
                data-active={active}
                className={cx('kr-chip min-h-[32px] cursor-pointer transition-colors', active && 'kr-chip--emerald')}
              >
                {HAZARD_ICON[d.id]}
                {isHi ? d.labelHi : d.labelEn}
              </button>
            );
          })}
        </div>

        {/* Forecast timeline */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="kr-label mr-1">
            {isHi ? 'समय-सीमा' : 'Timeline'}:
          </span>
          {FORECAST_HORIZONS.map((h) => {
            const supported = meta.supportedHorizons.includes(h.id);
            const active = h.id === horizon;
            return (
              <button
                key={h.id}
                type="button"
                disabled={!supported}
                onClick={() => setHorizon(h.id)}
                title={!supported ? (isHi ? 'इस परत के लिए डेटा उपलब्ध नहीं' : 'No data for this hazard at this horizon') : undefined}
                className={cx(
                  'kr-chip min-h-[32px] cursor-pointer transition-colors',
                  active && 'kr-chip--emerald',
                  !supported && 'cursor-not-allowed opacity-55',
                )}
              >
                {isHi ? h.labelHi : h.labelEn}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setHighRiskToggle((v) => !v)}
            className={cx(
              'ml-auto inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors',
              highRiskToggle
                ? 'border-red-700 bg-red-700 text-white'
                : 'border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] text-[color:var(--kr-premium-ink)]',
            )}
          >
            <Siren className="w-3.5 h-3.5" />
            {isHi ? 'केवल उच्च जोखिम' : 'High-risk only'}
          </button>
        </div>

        {/* Severity filter */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="kr-label mr-1 inline-flex items-center gap-1">
            <ListFilter className="w-3.5 h-3.5" />
            {isHi ? 'गंभीरता' : 'Severity'}:
          </span>
          {(['ALL', 'RED', 'YELLOW', 'GREEN', 'GREY'] as const).map((band) => {
            const active = bandFilter === band;
            const style = band === 'ALL' ? null : RISK_BAND_STYLE[band];
            return (
              <button
                key={band}
                type="button"
                onClick={() => setBandFilter(band)}
                className={cx('kr-chip min-h-[32px] cursor-pointer transition-colors', active && 'kr-chip--emerald')}
              >
                {style && <span className="h-2.5 w-2.5 rounded-full" style={{ background: style.hex }} />}
                {band === 'ALL' ? (isHi ? 'सभी' : 'All') : isHi ? style!.labelHi : style!.labelEn}
              </button>
            );
          })}
        </div>
      </PremiumCard>

      {/* Map + sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="relative overflow-hidden rounded-3xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface)] shadow-[var(--kr-shadow-sm)] lg:col-span-8">
          <div ref={mapRef} className="w-full h-[380px] sm:h-[480px] lg:h-[620px] z-0" />

          {/* Phase 15 — left layers panel (becomes a bottom sheet on mobile) */}
          <button
            type="button"
            onClick={() => setLayersPanelOpen((v) => !v)}
            aria-expanded={layersPanelOpen}
            className="kr-panel-glass absolute left-3 top-3 z-[660] inline-flex min-h-[38px] items-center gap-1.5 px-3 py-2 text-[11px] font-bold text-[color:var(--kr-premium-ink)]"
          >
            <LayersIcon className="size-3.5" />
            {isHi ? 'परतें' : 'Layers'}
          </button>

          {layersPanelOpen && (
            <div className="kr-panel-glass absolute inset-x-0 bottom-0 z-[660] max-h-[72%] space-y-3 overflow-y-auto rounded-t-3xl p-3.5 text-[11px] sm:inset-x-auto sm:bottom-auto sm:left-3 sm:top-14 sm:max-h-[calc(100%-4.5rem)] sm:w-[272px] sm:rounded-2xl">
              <div className="flex items-center justify-between">
                <p className="kr-label font-bold text-[color:var(--kr-premium-ink)]">
                  {isHi ? 'परत नियंत्रण' : 'Layer controls'}
                </p>
                <button
                  type="button"
                  onClick={() => setLayersPanelOpen(false)}
                  className="inline-flex size-7 items-center justify-center rounded-md hover:bg-white/10"
                  aria-label={isHi ? 'पैनल बंद करें' : 'Close panel'}
                >
                  <X className="size-3.5" />
                </button>
              </div>

              {/* Base layer */}
              <div>
                <p className="kr-label mb-1">{isHi ? 'आधार परत' : 'Base layer'}</p>
                <div className="flex gap-1.5">
                  {(['street', 'satellite'] as const).map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setBaseLayer(b)}
                      className={cx('kr-chip min-h-[30px] flex-1 justify-center', baseLayer === b && 'kr-chip--emerald')}
                    >
                      {b === 'street' ? (isHi ? 'स्ट्रीट' : 'Street') : isHi ? 'सैटेलाइट' : 'Satellite'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Overlay layers */}
              <div className="space-y-2">
                <p className="kr-label">{isHi ? 'अतिव्यापी परतें' : 'Overlay layers'}</p>
                <LayerRow
                  isHi={isHi}
                  icon={<LayersIcon className="size-4" />}
                  labelEn="Hazard zones"
                  labelHi="जोखिम क्षेत्र"
                  source={
                    (isHi ? 'Open-Meteo पूर्वानुमान' : 'Open-Meteo forecast') +
                    (isDemoMode && selectedDisaster === 'FLOOD' ? (isHi ? ' + सिम्युलेटेड बाढ़' : ' + simulated flood') : '') +
                    (lastUpdated ? ` · ${new Date(lastUpdated).toLocaleTimeString()}` : '')
                  }
                  enabled={showHazards}
                  onToggle={() => setShowHazards((v) => !v)}
                  opacity={opacityOf('HAZARD_ZONES')}
                  onOpacity={(v) => setOpacityOf('HAZARD_ZONES', v)}
                />
                <LayerRow
                  isHi={isHi}
                  icon={<Crosshair className="size-4" />}
                  labelEn="Farm boundaries"
                  labelHi="खेत सीमाएँ"
                  source={isHi ? 'Firestore · किसान द्वारा खींची सीमा' : 'Firestore · farmer-drawn boundary'}
                  enabled={showFarms}
                  onToggle={() => setShowFarms((v) => !v)}
                  opacity={opacityOf('FARM_BOUNDARIES')}
                  onOpacity={(v) => setOpacityOf('FARM_BOUNDARIES', v)}
                />
                <LayerRow
                  isHi={isHi}
                  icon={<Locate className="size-4" />}
                  labelEn="Village markers"
                  labelHi="गाँव मार्कर"
                  source={isHi ? 'पंजीकृत खेत गाँव' : 'Registered farm villages'}
                  enabled={showVillages}
                  onToggle={() => setShowVillages((v) => !v)}
                  opacity={opacityOf('VILLAGE_MARKERS')}
                  onOpacity={(v) => setOpacityOf('VILLAGE_MARKERS', v)}
                />
                <LayerRow
                  isHi={isHi}
                  icon={<Waves className="size-4" />}
                  labelEn="River discharge gauge"
                  labelHi="नदी प्रवाह गेज"
                  source={`GloFAS v4 · Open-Meteo Flood API${
                    realData.flood?.ok ? (isHi ? ' · लाइव' : ' · live') : ''
                  }`}
                  enabled={showRealLayers}
                  onToggle={() => setShowRealLayers((v) => !v)}
                  opacity={opacityOf('RIVER_DISCHARGE')}
                  onOpacity={(v) => setOpacityOf('RIVER_DISCHARGE', v)}
                  disabled={!realData.flood?.ok}
                  unavailableNoteEn="No modelled river cell at this coordinate."
                  unavailableNoteHi="इस निर्देशांक पर कोई मॉडल नदी सेल नहीं।"
                />
              </div>

              {/* Gridded & unavailable variables (honest availability) */}
              <div className="space-y-1.5 border-t border-[color:var(--kr-soft-border)] pt-2.5">
                <p className="kr-label">{isHi ? 'ग्रिड चर (चार्ट)' : 'Gridded variables (chart)'}</p>
                {[
                  { en: 'Observed rainfall', hi: 'अवलोकित वर्षा', ok: Boolean(realData.power?.ok), src: 'NASA POWER' },
                  { en: 'Forecast rainfall', hi: 'पूर्वानुमान वर्षा', ok: Boolean(weather), src: 'Open-Meteo Weather' },
                  { en: 'Soil moisture 0–7 cm', hi: 'मृदा नमी 0–7 सेमी', ok: Boolean(realData.soil?.ok), src: 'Open-Meteo' },
                ].map((v) => (
                  <div key={v.en} className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full" style={{ background: v.ok ? '#34d399' : '#f59e0b' }} />
                    <span className="font-semibold text-[color:var(--kr-premium-ink)]">{isHi ? v.hi : v.en}</span>
                    <span className="kr-caption ml-auto">{v.src}</span>
                  </div>
                ))}
                <p className="kr-label pt-1.5">{isHi ? 'इस बिल्ड में जुड़ा नहीं' : 'Not connected in this build'}</p>
                {[
                  { en: 'Observed flood extent (Sentinel-1)', hi: 'अवलोकित जलमग्नता (Sentinel-1)' },
                  { en: 'Modelled flood susceptibility', hi: 'मॉडल बाढ़ संवेदनशीलता' },
                  { en: 'Official warnings (CWC / IMD / NDMA)', hi: 'आधिकारिक चेतावनी (CWC / IMD / NDMA)' },
                  { en: 'Administrative district boundaries', hi: 'प्रशासनिक जिला सीमाएँ' },
                ].map((v) => (
                  <div key={v.en} className="flex items-center gap-1.5 opacity-55">
                    <span className="size-2 rounded-full bg-slate-500" />
                    <span className="text-[color:var(--kr-secondary-text)]">{isHi ? v.hi : v.en}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Floating layer controls */}
          <div className="pointer-events-none absolute bottom-16 left-3 z-[600]">
            <MapControl orientation="horizontal" className="pointer-events-auto">
              <MapControlButton
                label={isHi ? 'जोखिम परतें' : 'Hazard zones'}
                icon={<LayersIcon className="size-4" />}
                active={showHazards}
                onClick={() => setShowHazards((v) => !v)}
              />
              <MapControlButton
                label={isHi ? 'खेत सीमाएँ' : 'Farm boundaries'}
                icon={<Crosshair className="size-4" />}
                active={showFarms}
                onClick={() => setShowFarms((v) => !v)}
              />
              <MapControlButton
                label={isHi ? 'गाँव मार्कर' : 'Village markers'}
                icon={<Locate className="size-4" />}
                active={showVillages}
                onClick={() => setShowVillages((v) => !v)}
              />
              <MapControlButton
                label={isHi ? 'रियल नदी/मृदा परतें' : 'Real river / soil layers'}
                icon={<Gauge className="size-4" />}
                active={showRealLayers}
                onClick={() => setShowRealLayers((v) => !v)}
              />
            </MapControl>
          </div>

          {/* Legend (always visible) */}
          <div className="absolute top-3 right-3 z-[400] kr-panel-glass max-w-[220px] space-y-1.5 p-3 text-[11px]">
            <p className="kr-label mb-1 font-bold text-[color:var(--kr-premium-ink)]">{isHi ? 'जोखिम संकेत' : 'Risk legend'}</p>
            {(['RED', 'YELLOW', 'GREEN', 'GREY'] as RiskBand[]).map((band) => (
              <div key={band} className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-sm border" style={{ background: RISK_BAND_STYLE[band].softHex, borderColor: RISK_BAND_STYLE[band].hex }} />
                <span className="font-semibold text-[color:var(--kr-premium-ink)]">
                  {isHi ? RISK_BAND_STYLE[band].labelHi : RISK_BAND_STYLE[band].labelEn}
                </span>
              </div>
            ))}
            <p className="kr-caption border-t border-[color:var(--kr-soft-border)] pt-1">
              {isHi ? 'डैश = सिम्युलेटेड परत' : 'Dashed = simulated layer'}
            </p>
          </div>

          {/* Mobile sidebar toggle */}
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className="lg:hidden kr-panel-glass absolute bottom-3 left-3 z-[600] inline-flex min-h-[40px] items-center gap-1.5 px-3 py-2 text-xs font-bold text-[color:var(--kr-premium-ink)]"
          >
            {sidebarOpen ? <X className="w-3.5 h-3.5" /> : <Database className="w-3.5 h-3.5" />}
            {isHi ? 'विवरण' : 'Details'}
          </button>
        </div>

        {/* Information sidebar */}
        <div
          className={`kr-stagger lg:col-span-4 space-y-4 ${
            sidebarOpen ? 'block' : 'hidden lg:block'
          }`}
        >
          {/* Risk statistics */}
          <PremiumCard className="p-4">
            <SectionHeader title={isHi ? 'जोखिम सांख्यिकी' : 'Risk statistics'} />
            <BentoGrid>
              <BentoItem span={4}>
                <Stat label={isHi ? 'खेत' : 'Farms'} value={summary.totalFarms} tone="ink" />
              </BentoItem>
              <BentoItem span={4}>
                <Stat label={isHi ? 'अत्यधिक' : 'Severe'} value={summary.severe} tone="red" />
              </BentoItem>
              <BentoItem span={4}>
                <Stat label={isHi ? 'उच्च' : 'High'} value={summary.high} tone="red" />
              </BentoItem>
              <BentoItem span={4}>
                <Stat label={isHi ? 'मध्यम' : 'Moderate'} value={summary.moderate} tone="yellow" />
              </BentoItem>
              <BentoItem span={4}>
                <Stat label={isHi ? 'कम' : 'Low'} value={summary.low} tone="green" />
              </BentoItem>
              <BentoItem span={4}>
                <Stat label={isHi ? 'अज्ञात' : 'Unknown'} value={summary.unknown} tone="grey" />
              </BentoItem>
            </BentoGrid>
            <p className="kr-caption mt-2.5">
              {isHi ? 'उच्चतम स्कोर' : 'Highest score'}: <span className="kr-num font-bold text-[color:var(--kr-premium-ink)]">{summary.highestScore}</span>/100
            </p>
          </PremiumCard>

          {/* Detailed hazard explanation */}
          {selectedZone && (
            <PremiumCard className="space-y-2 p-4">
              <SectionHeader
                title={isHi ? 'विस्तृत जोखिम व्याख्या' : 'Hazard detail'}
                action={
                  <RiskIndicator
                    level={riskLevelFromSeverity(selectedZone.severity)}
                    label={isHi ? severityLabel(selectedZone.severity).hi : severityLabel(selectedZone.severity).en}
                    size="sm"
                  />
                }
              />
              <p className="kr-label text-[color:var(--kr-premium-ink)]">
                {isHi ? selectedZone.areaNameHi : selectedZone.areaNameEn}
              </p>
              <p className="kr-caption text-[color:var(--kr-secondary-text)]">
                {isHi ? selectedZone.explanationHi : selectedZone.explanationEn}
              </p>
              <div className="space-y-0.5 text-[11px] text-[color:var(--kr-secondary-text)]">
                <p>
                  <b>{isHi ? 'हैज़र्ड' : 'Hazard'}:</b>{' '}
                  {isHi ? DISASTER_TYPE_MAP[selectedZone.disasterType].labelHi : DISASTER_TYPE_MAP[selectedZone.disasterType].labelEn}
                </p>
                <p>
                  <b>{isHi ? 'मीट्रिक' : 'Metric'}:</b>{' '}
                  {selectedZone.metricValue ?? '—'} {isHi ? selectedZone.metricLabelHi : selectedZone.metricLabelEn}
                </p>
                <p>
                  <b>{isHi ? 'समय' : 'Window'}:</b>{' '}
                  {isHi
                    ? FORECAST_HORIZONS.find((h) => h.id === selectedZone.horizon)?.labelHi
                    : FORECAST_HORIZONS.find((h) => h.id === selectedZone.horizon)?.labelEn}
                </p>
                <p>
                  <b>{isHi ? 'स्रोत प्रकार' : 'Source type'}:</b>{' '}
                  {isHi ? SOURCE_TYPE_LABEL[selectedZone.sourceType].hi : SOURCE_TYPE_LABEL[selectedZone.sourceType].en}
                </p>
                <p>
                  <b>{isHi ? 'अनिश्चितता' : 'Uncertainty'}:</b>{' '}
                  {isHi ? meta.uncertaintyHi : meta.uncertaintyEn}
                </p>
              </div>
              <div className="border-t border-[color:var(--kr-soft-border)] pt-1.5">
                <p className="kr-label text-[color:var(--kr-premium-ink)]">{isHi ? 'अगले कदम' : 'Recommended next steps'}</p>
                <p className="text-[11px] text-[color:var(--kr-secondary-text)]">
                  {isHi ? NEXT_STEP[selectedZone.disasterType].hi : NEXT_STEP[selectedZone.disasterType].en}
                </p>
              </div>
            </PremiumCard>
          )}

          {/* Active alerts */}
          <PremiumCard className="p-4">
            <SectionHeader title={isHi ? 'सक्रिय अलर्ट' : 'Active alerts'} />
            {activeAlerts.length === 0 ? (
              <EmptyState title={isHi ? 'कोई सक्रिय चेतावनी नहीं।' : 'No active alerts right now.'} />
            ) : (
              <ul className="space-y-2">
                {activeAlerts.map((n) => {
                  const band: RiskBand = n.severity === 'SEVERE' || n.severity === 'HIGH' ? 'RED' : n.severity === 'MODERATE' ? 'YELLOW' : 'GREEN';
                  return (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => onOpenFarmAlerts(n.farmId)}
                        className="w-full rounded-2xl border border-[color:var(--kr-soft-border)] p-2.5 text-left transition-colors hover:bg-[color:var(--kr-surface-ivory)]"
                        style={{ borderLeft: `4px solid ${RISK_BAND_STYLE[band].hex}` }}
                      >
                        <p className="kr-label text-[color:var(--kr-premium-ink)]">
                          {isHi ? n.titleHi : n.titleEn}
                        </p>
                        <p className="kr-caption mt-0.5 line-clamp-2">
                          {isHi ? n.messageHi : n.messageEn}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </PremiumCard>

          {/* Data sources & provenance */}
          <PremiumCard className="space-y-2 p-4">
            <SectionHeader
              icon={<Database className="size-5" />}
              title={isHi ? 'डेटा स्रोत एवं प्रामाणिकता' : 'Data sources & provenance'}
            />
            {provenanceSources.map((p) => (
              <div key={p.sourceName} className="space-y-0.5 border-t border-[color:var(--kr-soft-border)] pt-2">
                <DataSourceLabel source={<span className="font-bold text-[color:var(--kr-premium-ink)]">{p.sourceName}</span>} />
                {p.sourceUrl && (
                  <a href={p.sourceUrl} target="_blank" rel="noreferrer" className="block break-all text-[11px] text-[color:var(--kr-deep-emerald)] underline">
                    {p.sourceUrl}
                  </a>
                )}
                <p className="text-[11px] text-[color:var(--kr-secondary-text)]">Resolution: {p.resolution}</p>
                <p className="text-[11px] text-[color:var(--kr-secondary-text)]">License: {p.license}</p>
                <p className="text-[11px] text-[color:var(--kr-secondary-text)]">{p.qualityNote}</p>
              </div>
            ))}
            <div className="space-y-0.5 border-t border-[color:var(--kr-soft-border)] pt-2 text-[11px] text-[color:var(--kr-secondary-text)]">
              <DataSourceLabel source={<span className="font-bold text-[color:var(--kr-premium-ink)]">Basemaps</span>} />
              <p>{isHi ? BASEMAP[baseLayer].labelHi : BASEMAP[baseLayer].labelEn}</p>
              <p className="text-[10px] opacity-70">{BASEMAP[baseLayer].attribution}</p>
              <p className="mt-1 text-amber-800">
                {isHi
                  ? 'प्रशासनिक जिला सीमा डेटासेट इस बिल्ड में जुड़ा नहीं है।'
                  : 'Administrative district boundary dataset is not connected in this build.'}
              </p>
            </div>
          </PremiumCard>

          {/* Risk history */}
          <PremiumCard className="p-4">
            <SectionHeader title={isHi ? 'जोखिम इतिहास' : 'Risk history'} />
            {riskHistory.length === 0 ? (
              <EmptyState title={isHi ? 'अभी कोई संग्रहीत आकलन नहीं।' : 'No stored assessments yet.'} />
            ) : (
              <ul className="space-y-2">
                {riskHistory.slice(0, 6).map((entry) => (
                  <li key={entry.id} className="border-t border-[color:var(--kr-soft-border)] pt-2 text-[11px]">
                    <p className="font-mono-tabular text-[color:var(--kr-secondary-text)]">
                      {new Date(entry.assessedAt).toLocaleString()}
                    </p>
                    <p className="text-[color:var(--kr-premium-ink)]">
                      {isHi ? 'उच्चतम' : 'Highest'} {entry.summary.highestScore}/100 · {entry.horizon}
                      {entry.isDemo ? (isHi ? ' · डेमो' : ' · demo') : ''}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </PremiumCard>
        </div>
      </div>

      {/* Phase 19 — Real analytics & forecast charts */}
      <PremiumCard className="space-y-4 p-4 sm:p-5">
        <SectionHeader
          icon={<Activity className="size-5" />}
          title={isHi ? 'विश्लेषण एवं पूर्वानुमान' : 'Analytics & forecast'}
          subtitle={
            isHi
              ? 'वास्तविक समय-श्रृंखला: अतीत का अवलोकन + मॉडल पूर्वानुमान (Open-Meteo · NASA POWER · GloFAS)'
              : 'Real time-series: observed past + modelled forecast (Open-Meteo · NASA POWER · GloFAS)'
          }
          action={
            <div className="flex flex-wrap gap-1.5">
              {([
                ['RAINFALL', isHi ? 'वर्षा' : 'Rainfall'],
                ['RIVER', isHi ? 'नदी प्रवाह' : 'River discharge'],
                ['SOIL', isHi ? 'मृदा नमी' : 'Soil moisture'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setChartTab(id)}
                  className={cx('kr-chip min-h-[30px] cursor-pointer', chartTab === id && 'kr-chip--emerald')}
                >
                  {label}
                </button>
              ))}
            </div>
          }
        />

        {chartTab === 'RAINFALL' && (
          <div className="kr-chart-frame">
            <ChartCaption
              isHi={isHi}
              title={isHi ? '7 दिन अतीत + 7 दिन पूर्वानुमान वर्षा (mm/दिन)' : '7-day past + 7-day forecast rainfall (mm/day)'}
              source={`NASA POWER (${realData.power?.ok ? 'live' : 'unavailable'}) · Open-Meteo Weather`}
              estimated
            />
            {rainfallChart.length === 0 ? (
              <ChartEmpty isHi={isHi} />
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={rainfallChart} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis dataKey="label" stroke="#9db0c2" />
                  <YAxis stroke="#9db0c2" />
                  <Tooltip contentStyle={CHART_TOOLTIP} />
                  <ReferenceLine x={rainfallChart[6]?.label} stroke="#f59e0b" strokeDasharray="4 4" />
                  <Bar dataKey="past" name={isHi ? 'अतीत (अवलोकन)' : 'Past (observed)'} fill="#38bdf8" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="forecast" name={isHi ? 'पूर्वानुमान' : 'Forecast'} fill="#34d399" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        )}

        {chartTab === 'RIVER' && (
          <div className="kr-chart-frame">
            <ChartCaption
              isHi={isHi}
              title={isHi ? 'नदी प्रवाह पूर्वानुमान (m³/s)' : 'River discharge forecast (m³/s)'}
              source={`GloFAS v4 · Open-Meteo Flood API (${realData.flood?.ok ? 'live' : 'unavailable'})`}
              estimated
            />
            {riverChart.length === 0 ? (
              <ChartEmpty
                isHi={isHi}
                message={
                  realData.flood && !realData.flood.ok
                    ? isHi
                      ? 'इस निर्देशांक पर कोई मॉडल नदी सेल उपलब्ध नहीं।'
                      : 'No modelled river cell is available for this coordinate.'
                    : undefined
                }
              />
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart data={riverChart} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="krRiverFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.55} />
                      <stop offset="100%" stopColor="#38bdf8" stopOpacity={0.04} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis dataKey="label" stroke="#9db0c2" interval={Math.max(0, Math.floor(riverChart.length / 8))} />
                  <YAxis stroke="#9db0c2" />
                  <Tooltip contentStyle={CHART_TOOLTIP} />
                  <ReferenceLine x={riverChart[playIdx]?.label} stroke="#f59e0b" strokeDasharray="4 4" />
                  <Area type="monotone" dataKey="discharge" name="m³/s" stroke="#38bdf8" fill="url(#krRiverFill)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            )}
            {riverChart.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-2 px-1">
                <button
                  type="button"
                  onClick={() => setPlaying((v) => !v)}
                  className="inline-flex size-8 items-center justify-center rounded-lg border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] text-[color:var(--kr-premium-ink)] hover:bg-white/10"
                  aria-label={
                    playing
                      ? isHi ? 'पूर्वानुमान चलाना रोकें' : 'Pause forecast playback'
                      : isHi ? 'पूर्वानुमान चलाएँ' : 'Play forecast playback'
                  }
                >
                  {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
                </button>
                <label className="flex flex-1 items-center gap-2">
                  <span className="kr-label shrink-0">{isHi ? 'पूर्वानुमान प्लेबैक' : 'Forecast playback'}</span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, riverChart.length - 1)}
                    value={playIdx}
                    onChange={(e) => {
                      setPlaying(false);
                      setPlayIdx(Number(e.target.value));
                    }}
                    className="h-1 flex-1 cursor-pointer accent-[color:var(--kr-deep-emerald)]"
                    aria-label={isHi ? 'पूर्वानुमान फ़्रेम' : 'Forecast frame'}
                  />
                  <span className="kr-num w-24 shrink-0 text-right text-[color:var(--kr-secondary-text)]">
                    {riverChart[playIdx]?.label ?? '—'} · {(riverChart[playIdx]?.discharge ?? 0).toFixed(1)} m³/s
                  </span>
                </label>
              </div>
            )}
          </div>
        )}

        {chartTab === 'SOIL' && (
          <div className="kr-chart-frame">
            <ChartCaption
              isHi={isHi}
              title={isHi ? 'सतह मृदा नमी 0–7 सेमी (m³/m³)' : 'Surface soil moisture 0–7 cm (m³/m³)'}
              source={`Open-Meteo soil variables (${realData.soil?.ok ? 'live' : 'unavailable'})`}
              estimated
            />
            {soilChart.length === 0 ? (
              <ChartEmpty isHi={isHi} />
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={soilChart} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis dataKey="label" stroke="#9db0c2" />
                  <YAxis stroke="#9db0c2" domain={['auto', 'auto']} />
                  <Tooltip contentStyle={CHART_TOOLTIP} />
                  <Line type="monotone" dataKey="moisture" name="m³/m³" stroke="#a3e635" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        )}

        {/* Real provider availability readout */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {realLayerStatus.map(({ id, env }) => (
            <div
              key={id}
              className="rounded-2xl border border-[color:var(--kr-soft-border)] p-3 text-[11px]"
            >
              <p className="flex items-center gap-1.5 font-bold text-[color:var(--kr-premium-ink)]">
                {id === 'FLOOD' ? <Waves className="size-3.5" /> : id === 'SOIL' ? <Droplets className="size-3.5" /> : <CloudRain className="size-3.5" />}
                {id === 'FLOOD'
                  ? isHi ? 'नदी प्रवाह (GloFAS)' : 'River discharge (GloFAS)'
                  : id === 'SOIL'
                    ? isHi ? 'मृदा नमी' : 'Soil moisture'
                    : isHi ? 'अवलोकित वर्षा (NASA POWER)' : 'Observed rainfall (NASA POWER)'}
              </p>
              <p className="mt-0.5" style={{ color: env?.ok ? '#34d399' : env?.unavailable ? '#f59e0b' : '#94a3b8' }}>
                {realLoading
                  ? isHi ? 'लोड हो रहा है…' : 'Loading…'
                  : env?.ok
                    ? isHi ? 'लाइव · प्रामाणिक' : 'Live · authoritative'
                    : env?.unavailable
                      ? isHi ? 'उपलब्ध नहीं (क्षेत्र) ' : 'Unavailable (coverage)'
                      : env?.error ?? (isHi ? 'प्रतीक्षा में' : 'Pending')}
              </p>
            </div>
          ))}
        </div>
      </PremiumCard>

      {/* Farm risk table */}
      <PremiumCard className="p-4 sm:p-5">
        <SectionHeader
          title={isHi ? 'खेत-वार जोखिम आकलन' : 'Per-farm risk assessment'}
          subtitle={
            isHi
              ? 'ST_Intersects / ST_Intersection / ST_Area / ST_DWithin समकक्ष'
              : 'Equivalent of ST_Intersects / ST_Intersection / ST_Area / ST_DWithin'
          }
        />
        {assessments.length === 0 ? (
          <EmptyState title={isHi ? 'इस परत के लिए कोई आकलन नहीं।' : 'No assessments for this layer.'} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[color:var(--kr-soft-border)] text-[color:var(--kr-secondary-text)]">
                  <th className="py-2">{isHi ? 'खेत' : 'Farm'}</th>
                  <th className="py-2">{isHi ? 'हैज़र्ड' : 'Hazard'}</th>
                  <th className="py-2">{isHi ? 'गंभीरता' : 'Severity'}</th>
                  <th className="py-2 text-right">Score</th>
                  <th className="py-2 text-right">{isHi ? 'ओवरलैप' : 'Overlap'}</th>
                  <th className="py-2">{isHi ? 'स्रोत' : 'Source'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[color:var(--kr-soft-border)]">
                {assessments.map((a) => (
                  <tr key={`${a.farmId}-${a.hazardType}`} className="hover:bg-[color:var(--kr-surface-ivory)]">
                    <td className="py-2 font-semibold text-[color:var(--kr-premium-ink)]">{a.farmName}</td>
                    <td className="py-2">{isHi ? DISASTER_TYPE_MAP[a.hazardType].labelHi : DISASTER_TYPE_MAP[a.hazardType].labelEn}</td>
                    <td className="py-2">
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold"
                        style={{ background: RISK_BAND_STYLE[a.band].softHex, color: RISK_BAND_STYLE[a.band].hex }}
                      >
                        {isHi ? severityLabel(a.severity).hi : severityLabel(a.severity).en}
                      </span>
                    </td>
                    <td className="py-2 text-right font-mono-tabular">{a.riskScore}</td>
                    <td className="py-2 text-right font-mono-tabular">
                      {a.overlapPercent === null ? (isHi ? 'अनुमानित' : 'approx.') : `${a.overlapPercent}%`}
                    </td>
                    <td className="py-2">
                      {isHi ? SOURCE_TYPE_LABEL[a.sourceType].hi : SOURCE_TYPE_LABEL[a.sourceType].en}
                      {a.dataStatus === 'SIMULATED' && (
                        <span className="ml-1 text-[10px] font-bold text-amber-800">SIM</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </PremiumCard>

      {/* Simulated scenario disclosure */}
      {isDemoMode && selectedDisaster === 'FLOOD' && (
        <div className="rounded-2xl bg-amber-50 border border-amber-300 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            {isHi
              ? 'बाढ़ परत सिम्युलेटेड डेमो परिदृश्य है और वास्तविक जलमग्नता मॉडल से नहीं बनी। इसका उपयोग जीवन-सुरक्षा निर्णयों के लिए न करें।'
              : 'The flood layer is a SIMULATED demo scenario, not derived from any real inundation model. Do not use it for life-safety decisions.'}
          </span>
        </div>
      )}
    </div>
  );
};

type StatTone = 'ink' | 'red' | 'yellow' | 'green' | 'grey';

/** Shared dark recharts tooltip style for the command centre. */
const CHART_TOOLTIP = {
  background: '#0e1a2c',
  border: '1px solid rgba(255,255,255,0.16)',
  borderRadius: 12,
  fontSize: 12,
  color: '#e8eef5',
} as const;

const ChartCaption: React.FC<{ isHi: boolean; title: string; source: string; estimated?: boolean }> = ({
  isHi,
  title,
  source,
  estimated,
}) => (
  <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-1">
    <p className="text-xs font-bold text-[color:var(--kr-premium-ink)]">{title}</p>
    <p className="text-[10px] text-[color:var(--kr-secondary-text)]">
      {isHi ? 'स्रोत' : 'Source'}: {source}
      {estimated ? ` · ${isHi ? 'अनुमानित ग्रिड' : 'modelled grid'}` : ''}
    </p>
  </div>
);

const ChartEmpty: React.FC<{ isHi: boolean; message?: string }> = ({ isHi, message }) => (
  <div className="flex h-[220px] items-center justify-center px-4 text-center text-xs text-[color:var(--kr-secondary-text)]">
    {message ?? (isHi ? 'इस परत के लिए अभी कोई वास्तविक डेटा उपलब्ध नहीं।' : 'No real data available for this layer yet.')}
  </div>
);

/** Phase 15 — a single, independently-selectable GIS layer with opacity control. */
const LayerRow: React.FC<{
  isHi: boolean;
  icon?: React.ReactNode;
  labelEn: string;
  labelHi: string;
  source: string;
  enabled: boolean;
  onToggle: () => void;
  opacity?: number;
  onOpacity?: (value: number) => void;
  disabled?: boolean;
  unavailableNoteEn?: string;
  unavailableNoteHi?: string;
}> = ({
  isHi,
  icon,
  labelEn,
  labelHi,
  source,
  enabled,
  onToggle,
  opacity = 1,
  onOpacity,
  disabled = false,
  unavailableNoteEn,
  unavailableNoteHi,
}) => {
  const label = isHi ? labelHi : labelEn;
  return (
    <div className={cx('rounded-xl border border-[color:var(--kr-soft-border)] p-2.5', disabled && 'opacity-60')}>
      <div className="flex items-start gap-2">
        <button
          type="button"
          role="switch"
          aria-checked={enabled && !disabled}
          aria-label={label}
          disabled={disabled}
          onClick={onToggle}
          className={cx(
            'mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg border transition-colors',
            enabled && !disabled
              ? 'border-emerald-400/60 bg-[color:var(--kr-deep-emerald)] text-[#04160f]'
              : 'border-[color:var(--kr-soft-border)] text-[color:var(--kr-secondary-text)]',
            disabled && 'cursor-not-allowed',
          )}
        >
          {icon}
        </button>
        <div className="min-w-0 flex-1">
          <p className="font-bold text-[color:var(--kr-premium-ink)]">{label}</p>
          <p className="kr-caption break-words">{source}</p>
        </div>
      </div>
      {onOpacity && (
        <label className="mt-1.5 flex items-center gap-2">
          <span className="kr-caption shrink-0">{isHi ? 'पारदर्शिता' : 'Opacity'}</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(opacity * 100)}
            disabled={disabled || !enabled}
            onChange={(e) => onOpacity(Number(e.target.value) / 100)}
            className="h-1 flex-1 cursor-pointer accent-[color:var(--kr-deep-emerald)] disabled:cursor-not-allowed"
            aria-label={`${label} ${isHi ? 'पारदर्शिता' : 'opacity'}`}
          />
          <span className="kr-num w-8 text-right">{Math.round(opacity * 100)}%</span>
        </label>
      )}
      {disabled && (unavailableNoteEn || unavailableNoteHi) && (
        <p className="mt-1 text-[10px] font-semibold text-amber-500">
          {isHi ? unavailableNoteHi : unavailableNoteEn}
        </p>
      )}
    </div>
  );
};

const Stat: React.FC<{ label: string; value: number; tone: StatTone }> = ({
  label,
  value,
  tone,
}) => {
  const colors: Record<StatTone, string> = {
    ink: 'text-[color:var(--kr-premium-ink)] bg-[color:var(--kr-surface-ivory)]',
    red: 'text-[color:var(--kr-risk-high)] bg-[color:var(--kr-surface-ivory)]',
    yellow: 'text-[color:var(--kr-risk-moderate)] bg-[color:var(--kr-surface-ivory)]',
    green: 'text-[color:var(--kr-risk-low)] bg-[color:var(--kr-surface-ivory)]',
    grey: 'text-[color:var(--kr-risk-unknown)] bg-[color:var(--kr-surface-ivory)]',
  };
  return (
    <div className={`rounded-2xl px-2 py-2 ${colors[tone]}`}>
      <p className="text-lg font-extrabold font-mono-tabular">{value}</p>
      <p className="text-[10px] font-semibold opacity-80">{label}</p>
    </div>
  );
};
