import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { useTranslation } from 'react-i18next';
import { Check, Crosshair, Layers, MapPin, PenTool, RotateCcw, Satellite, Search } from 'lucide-react';
import type { FarmRecord } from '../services/demoData';
import {
  calculatePolygonAreaHectares,
  calculatePolygonCentroid,
  isValidCoordinates,
  searchVillagePresets,
  type LatLngPoint,
} from '../utils/geo';
import type { OsmFarmlandPolygon } from '../utils/bhulekhPortals';
import {
  resolveLandParcelByKhataKhesra,
  searchIndianLocations,
  type IndiaPlaceSearchResult,
} from '../services/locationPlotService';

interface FarmMapPanelProps {
  farms: FarmRecord[];
  activeFarm: FarmRecord;
  language: 'en' | 'hi';
  initialSearchQuery?: string;
  onSelectFarm: (farmId: string) => void;
  onUpdateBoundary: (farmId: string, points: LatLngPoint[], areaHa: number, center: LatLngPoint) => void;
}

export const FarmMapPanel: React.FC<FarmMapPanelProps> = ({
  farms,
  activeFarm,
  language,
  initialSearchQuery = '',
  onSelectFarm,
  onUpdateBoundary,
}) => {
  const { t } = useTranslation();
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const streetLayerRef = useRef<L.TileLayer | null>(null);
  const satLayerRef = useRef<L.TileLayer | null>(null);

  const hasKhataInfo = Boolean(activeFarm.khataNumber || activeFarm.khesraNumber);
  const [layerType, setLayerType] = useState<'street' | 'satellite'>(
    hasKhataInfo ? 'satellite' : 'street'
  );
  const [drawingMode, setDrawingMode] = useState(false);
  const [draftPoints, setDraftPoints] = useState<LatLngPoint[]>(activeFarm.boundaryPoints);
  const [villageQuery, setVillageQuery] = useState(initialSearchQuery);
  const [livePlaceHits, setLivePlaceHits] = useState<IndiaPlaceSearchResult[]>([]);
  const [osmPolygons, setOsmPolygons] = useState<OsmFarmlandPolygon[]>([]);
  const [loadingOsm, setLoadingOsm] = useState(false);
  const [manualLat, setManualLat] = useState(String(activeFarm.centerLat));
  const [manualLng, setManualLng] = useState(String(activeFarm.centerLng));
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [gpsFix, setGpsFix] = useState<{ lat: number; lng: number; accuracyM: number } | null>(
    null
  );

  const draftPointsRef = useRef<LatLngPoint[]>(draftPoints);
  useEffect(() => {
    draftPointsRef.current = draftPoints;
  }, [draftPoints]);

  useEffect(() => {
    setDraftPoints(activeFarm.boundaryPoints);
    setManualLat(String(activeFarm.centerLat));
    setManualLng(String(activeFarm.centerLng));
    if (activeFarm.khataNumber || activeFarm.khesraNumber) {
      setLayerType('satellite');
    }
  }, [
    activeFarm.id,
    activeFarm.boundaryPoints,
    activeFarm.centerLat,
    activeFarm.centerLng,
    activeFarm.khataNumber,
    activeFarm.khesraNumber,
  ]);

  useEffect(() => {
    if (initialSearchQuery) {
      setVillageQuery(initialSearchQuery);
    }
  }, [initialSearchQuery]);

  // Live Indian Nominatim village search
  useEffect(() => {
    const clean = villageQuery.trim();
    if (clean.length < 2) {
      setLivePlaceHits([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void searchIndianLocations(clean, language).then((hits) => {
        setLivePlaceHits(hits);
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [villageQuery, language]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [activeFarm.centerLat, activeFarm.centerLng],
      zoom: hasKhataInfo ? 17 : 15,
      zoomControl: true,
    });

    const street = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    });

    const sat = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Esri World Imagery',
        maxZoom: 18,
      }
    );

    if (hasKhataInfo) {
      sat.addTo(map);
    } else {
      street.addTo(map);
    }
    const group = L.layerGroup().addTo(map);

    mapRef.current = map;
    streetLayerRef.current = street;
    satLayerRef.current = sat;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Switch tile layers
  useEffect(() => {
    const map = mapRef.current;
    const street = streetLayerRef.current;
    const sat = satLayerRef.current;
    if (!map || !street || !sat) return;

    if (layerType === 'satellite') {
      if (map.hasLayer(street)) map.removeLayer(street);
      if (!map.hasLayer(sat)) sat.addTo(map);
    } else {
      if (map.hasLayer(sat)) map.removeLayer(sat);
      if (!map.hasLayer(street)) street.addTo(map);
    }
  }, [layerType]);

  // Map click handler for drawing boundary vertices
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handleClick = (e: L.LeafletMouseEvent) => {
      if (!drawingMode) return;
      const newPt: LatLngPoint = {
        lat: Number(e.latlng.lat.toFixed(6)),
        lng: Number(e.latlng.lng.toFixed(6)),
      };
      setDraftPoints((prev) => [...prev, newPt]);
    };

    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
    };
  }, [drawingMode]);

  // Render OSM candidate fields + farms + draggable active polygon corners
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    osmPolygons.forEach((poly) => {
      if (poly.points.length < 3) return;
      const layer = L.polygon(
        poly.points.map((p) => [p.lat, p.lng] as [number, number]),
        {
          color: '#38BDF8',
          fillColor: '#0EA5E9',
          fillOpacity: 0.16,
          weight: 2,
          dashArray: '5 4',
        }
      );
      layer.bindTooltip(
        language === 'hi'
          ? `${poly.name} (${poly.areaHectares} ha) — चुनने के लिए क्लिक करें`
          : `${poly.name} (${poly.areaHectares} ha) — Click to apply field boundary`
      );
      layer.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        setDraftPoints(poly.points);
        onUpdateBoundary(activeFarm.id, poly.points, poly.areaHectares, {
          lat: poly.centerLat,
          lng: poly.centerLng,
        });
        setGpsStatus(
          language === 'hi'
            ? `OSM वास्तविक खेत सीमा लागू की गई (${poly.areaHectares} ha)।`
            : `Applied OSM mapped field boundary (${poly.areaHectares} ha).`
        );
      });
      layer.addTo(group);
    });

    farms.forEach((f) => {
      const isActive = f.id === activeFarm.id;
      const polyPts = isActive ? draftPoints : f.boundaryPoints;
      if (polyPts.length >= 3) {
        const polygon = L.polygon(
          polyPts.map((p) => [p.lat, p.lng] as [number, number]),
          {
            color: isActive ? '#c7f17b' : '#16834a',
            fillColor: isActive ? '#91bd65' : '#103c2d',
            fillOpacity: isActive ? 0.35 : 0.18,
            weight: isActive ? 3 : 2,
          }
        );
        const ownerLabel =
          language === 'hi' ? `यह ${f.farmerName} का प्लॉट है` : `Owner: ${f.farmerName}`;
        const khataBit =
          f.khataNumber || f.khesraNumber
            ? language === 'hi'
              ? ` · ख़ाता ${f.khataNumber || '-'}/खेसरा ${f.khesraNumber || '-'}`
              : ` · Khata ${f.khataNumber || '-'}/${f.khesraNumber || '-'}`
            : '';
        polygon.bindTooltip(`${f.farmName} (${f.areaHectares} ha)${khataBit} · ${ownerLabel}`);
        polygon.on('click', () => {
          if (!drawingMode) onSelectFarm(f.id);
        });
        polygon.addTo(group);
      }

      if (isActive) {
        polyPts.forEach((pt, idx) => {
          const handleIcon = L.divIcon({
            className: 'krishak-vertex-handle',
            html: `<div style="width:15px;height:15px;border-radius:9999px;background:#c7f17b;border:2px solid #103c2d;box-shadow:0 1px 4px rgba(0,0,0,0.45);cursor:grab;"></div>`,
            iconSize: [15, 15],
            iconAnchor: [7, 7],
          });

          const marker = L.marker([pt.lat, pt.lng], {
            draggable: true,
            icon: handleIcon,
            zIndexOffset: 500,
          }).bindTooltip(`V${idx + 1}`);

          marker.on('dragend', () => {
            const pos = marker.getLatLng();
            const updated = draftPointsRef.current.map((existing, i) =>
              i === idx
                ? { lat: Number(pos.lat.toFixed(6)), lng: Number(pos.lng.toFixed(6)) }
                : existing
            );
            setDraftPoints(updated);
            if (updated.length >= 3) {
              const area = calculatePolygonAreaHectares(updated);
              const centroid = calculatePolygonCentroid(updated);
              onUpdateBoundary(activeFarm.id, updated, area, centroid);
            }
          });

          marker.addTo(group);
        });
      }

      const khataPopupRow =
        f.khataNumber || f.khesraNumber
          ? `<br/><span>${language === 'hi' ? 'ख़ाता / खेसरा' : 'Khata / Khesra'}: <strong>${f.khataNumber || '-'} / ${f.khesraNumber || '-'}</strong></span>`
          : '';
      const soilPopupRow = f.soilType ? ` · ${f.soilType}` : '';

      L.circleMarker([f.centerLat, f.centerLng], {
        radius: isActive ? 7 : 5,
        color: '#FFFFFF',
        fillColor: isActive ? '#c08b57' : '#16834a',
        fillOpacity: 1,
        weight: 2,
      })
        .bindPopup(
          `<strong>${f.farmName}</strong><br/><em>${
            language === 'hi' ? `मालिक: ${f.farmerName}` : `Owner: ${f.farmerName}`
          }</em>${khataPopupRow}<br/>${f.village}, ${f.district}<br/>${f.cropType} (${f.areaHectares} ha${soilPopupRow})`
        )
        .addTo(group);
    });

    // Live GPS fix — blue marker + accuracy circle. Position only, never a boundary.
    if (gpsFix) {
      L.circle([gpsFix.lat, gpsFix.lng], {
        radius: Math.max(gpsFix.accuracyM, 5),
        color: '#1D4ED8',
        weight: 1,
        fillColor: '#3B82F6',
        fillOpacity: 0.16,
      }).addTo(group);

      const gpsIcon = L.divIcon({
        className: 'krishak-gps-fix-marker',
        html: `<div style="width:16px;height:16px;border-radius:9999px;background:#1D4ED8;border:3px solid #FFFFFF;box-shadow:0 0 0 2px rgba(29,78,216,0.5);"></div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });
      L.marker([gpsFix.lat, gpsFix.lng], { icon: gpsIcon, zIndexOffset: 800 })
        .bindTooltip(
          `GPS ±${Math.round(gpsFix.accuracyM)} m${
            language === 'hi' ? ' · केवल स्थिति' : ' · position only'
          }`
        )
        .addTo(group);
    }
  }, [
    farms,
    activeFarm.id,
    draftPoints,
    drawingMode,
    osmPolygons,
    gpsFix,
    onSelectFarm,
    onUpdateBoundary,
    language,
  ]);

  // Pan map when active farm changes
  useEffect(() => {
    if (mapRef.current) {
      mapRef.current.setView(
        [activeFarm.centerLat, activeFarm.centerLng],
        hasKhataInfo ? 17 : 15,
        { animate: true }
      );
    }
  }, [activeFarm.id, activeFarm.centerLat, activeFarm.centerLng, hasKhataInfo]);

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus(language === 'hi' ? 'इस ब्राउज़र में GPS उपलब्ध नहीं है।' : 'Geolocation is not supported in this browser.');
      return;
    }
    setGpsStatus(language === 'hi' ? 'GPS लोकेशन प्राप्त की जा रही है...' : 'Requesting GPS coordinates...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const accuracyM = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : 20;
        setManualLat(String(lat));
        setManualLng(String(lng));
        setGpsFix({ lat, lng, accuracyM });
        // GPS only marks the user's position. It never creates or saves a boundary.
        mapRef.current?.setView([lat, lng], 17);
        setDrawingMode(true);
        setGpsStatus(
          language === 'hi'
            ? `यह केवल आपकी स्थिति है, सीमा नहीं — अब नक्शे पर टैप करके अपने खेत की सीमा बनाएँ (${lat.toFixed(4)}, ${lng.toFixed(4)}).`
            : `This is only your position, not a boundary — now tap the map to draw your field boundary (${lat.toFixed(4)}, ${lng.toFixed(4)}).`
        );
      },
      (err) => {
        setGpsStatus(
          language === 'hi'
            ? `GPS अनुमति अस्वीकार या अनुपलब्ध (${err.message})। कृपया नीचे गाँव खोजें या निर्देशांक दर्ज करें।`
            : `GPS permission denied or unavailable (${err.message}). Use village search or manual coordinates below.`
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleLoadNearbyOsmFields = async () => {
    setLoadingOsm(true);
    setGpsStatus(
      language === 'hi'
        ? `${activeFarm.village} के पास वास्तविक OSM कृषि खेत खोजे जा रहे हैं...`
        : `Loading nearby mapped OSM farmlands near ${activeFarm.village}...`
    );
    try {
      const res = await resolveLandParcelByKhataKhesra({
        village: activeFarm.village,
        tehsil: activeFarm.tehsil,
        district: activeFarm.district,
        state: activeFarm.state,
        khata: activeFarm.khataNumber,
        khesra: activeFarm.khesraNumber,
        areaHa: activeFarm.areaHectares,
        lang: language,
      });
      setOsmPolygons(res.osmFarmlandPolygons);
      setLayerType('satellite');
      setGpsStatus(
        res.osmFarmlandPolygons.length > 0
          ? language === 'hi'
            ? `${res.osmFarmlandPolygons.length} वास्तविक खेत सीमाएं नीले रंग में दिखाई गई हैं — किसी पर भी क्लिक करें या कोने खींचें।`
            : `Loaded ${res.osmFarmlandPolygons.length} mapped OSM fields (blue outlines) — click any field or drag lime corners.`
          : language === 'hi'
            ? 'इस गाँव में OSM खेत सीमाएं उपलब्ध नहीं हैं; सैटेलाइट तस्वीर देखकर पीले-हरे कोनों को खींचकर सेट करें।'
            : 'No individual OSM polygons mapped in this village yet; drag the lime corner handles onto visible satellite bunds.'
      );
    } catch (err) {
      setGpsStatus(err instanceof Error ? err.message : 'Could not fetch OSM fields.');
    } finally {
      setLoadingOsm(false);
    }
  };

  const handleApplyCoordinates = () => {
    const lat = Number(manualLat);
    const lng = Number(manualLng);
    if (!isValidCoordinates(lat, lng)) {
      setGpsStatus(language === 'hi' ? 'अमान्य अक्षांश/देशांतर मान।' : 'Invalid latitude or longitude values.');
      return;
    }
    // Coordinates only move the map centre. No boundary is auto-created.
    mapRef.current?.setView([lat, lng], 16);
    setDrawingMode(true);
    setGpsStatus(
      language === 'hi'
        ? 'निर्देशांक पर नक्शा केंद्रित। अब खेत की सीमा खींचें।'
        : 'Map centred on coordinates. Now draw your field boundary.'
    );
  };

  const villageMatches = searchVillagePresets(villageQuery).slice(0, 5);
  const draftArea = calculatePolygonAreaHectares(draftPoints);

  return (
    <div className="rounded-3xl bg-white border border-[#103c2d]/10 overflow-hidden shadow-sm">
      {/* Toolbar */}
      <div className="p-4 sm:p-5 border-b border-[#103c2d]/10 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleUseGps}
            className="inline-flex items-center gap-2 rounded-xl bg-[#103c2d] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#16834a] transition-colors min-h-[40px]"
          >
            <Crosshair className="w-3.5 h-3.5 text-[#c7f17b]" />
            {t('farms.useMyLocation')}
          </button>

          <button
            type="button"
            onClick={() => setLayerType((prev) => (prev === 'street' ? 'satellite' : 'street'))}
            className="inline-flex items-center gap-2 rounded-xl border border-[#103c2d]/20 bg-[#f5f7f2] px-3.5 py-2 text-xs font-semibold text-[#103c2d] hover:bg-[#edefe9] transition-colors min-h-[40px]"
          >
            <Layers className="w-3.5 h-3.5" />
            {layerType === 'street' ? t('farms.layerSatellite') : t('farms.layerStreet')}
          </button>

          <button
            type="button"
            disabled={loadingOsm}
            onClick={() => void handleLoadNearbyOsmFields()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#16834a]/35 bg-emerald-50 px-3 py-2 text-xs font-semibold text-[#103c2d] hover:bg-[#c7f17b]/40 transition-colors min-h-[40px]"
          >
            <Satellite className="w-3.5 h-3.5 text-[#16834a]" />
            {loadingOsm
              ? language === 'hi'
                ? 'खोज जारी...'
                : 'Loading...'
              : language === 'hi'
                ? 'आस-पास के OSM खेत दिखाएं'
                : 'Nearby OSM Fields'}
          </button>

          {!drawingMode ? (
            <button
              type="button"
              onClick={() => {
                setDraftPoints([]);
                setDrawingMode(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-[#16834a]/40 bg-[#16834a]/10 px-3.5 py-2 text-xs font-semibold text-[#103c2d] hover:bg-[#16834a]/20 transition-colors min-h-[40px]"
            >
              <PenTool className="w-3.5 h-3.5" />
              {t('farms.drawBoundary')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setDrawingMode(false);
                if (draftPoints.length >= 3) {
                  const area = calculatePolygonAreaHectares(draftPoints);
                  const center = calculatePolygonCentroid(draftPoints);
                  onUpdateBoundary(activeFarm.id, draftPoints, area, center);
                } else {
                  setDraftPoints(activeFarm.boundaryPoints);
                }
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-[#16834a] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#103c2d] transition-colors min-h-[40px]"
            >
              <Check className="w-3.5 h-3.5" />
              {t('farms.finishDrawing')} ({draftPoints.length} pts)
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setDrawingMode(false);
              // Restore the farm's own saved boundary (never fabricate a rectangle).
              setDraftPoints(activeFarm.boundaryPoints);
              setGpsStatus(
                language === 'hi'
                  ? 'सीमा बहाल की गई। बदलाव के लिए फिर से खींचें।'
                  : 'Boundary restored. Redraw to edit.'
              );
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#103c2d]/15 px-3 py-2 text-xs font-medium text-[#111a15]/75 hover:bg-[#f5f7f2] min-h-[40px]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {t('farms.resetBoundary')}
          </button>
        </div>

        <div className="text-xs font-mono-tabular text-[#111a15]/75">
          {draftPoints.length >= 3 ? `${draftArea} ha` : `${draftPoints.length} vertices`} ·{' '}
          {activeFarm.centerLat.toFixed(4)}, {activeFarm.centerLng.toFixed(4)}
        </div>
      </div>

      {gpsStatus && (
        <div className="px-4 py-2 bg-[#f5f7f2] border-b border-[#103c2d]/10 text-xs text-[#103c2d]">
          {gpsStatus}
        </div>
      )}

      {/* Search Village + Manual Coordinates Bar */}
      <div className="p-4 bg-[#f5f7f2]/60 border-b border-[#103c2d]/10 grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div>
          <label htmlFor="village-search" className="sr-only">
            {t('farms.searchVillage')}
          </label>
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-[#111a15]/45 absolute left-3" />
            <input
              id="village-search"
              type="text"
              value={villageQuery}
              onChange={(e) => setVillageQuery(e.target.value)}
              placeholder={t('farms.searchVillage')}
              className="w-full rounded-xl border border-[#103c2d]/15 bg-white pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#16834a]"
            />
          </div>
          {villageQuery.trim().length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {villageMatches.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    // Centre the map on the village only — no boundary is fabricated.
                    setManualLat(String(v.lat));
                    setManualLng(String(v.lng));
                    mapRef.current?.setView([v.lat, v.lng], 16);
                    setDrawingMode(true);
                    setGpsStatus(
                      language === 'hi'
                        ? `${v.village}, ${v.district}, ${v.state} (${v.lat}, ${v.lng}) — अब खेत की सीमा खींचें`
                        : `${v.village}, ${v.district}, ${v.state} (${v.lat}, ${v.lng}) — now draw your field boundary`
                    );
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#103c2d]/15 bg-white px-2.5 py-1 text-xs font-medium text-[#103c2d] hover:bg-[#c7f17b]/40"
                >
                  <MapPin className="w-3 h-3 text-[#16834a]" />
                  {v.village}, {v.district}
                </button>
              ))}
              {livePlaceHits.map((hit, idx) => (
                <button
                  key={`farm-osm-${hit.lat}-${hit.lng}-${idx}`}
                  type="button"
                  onClick={() => {
                    // Centre the map on the place only — no boundary is fabricated.
                    setManualLat(String(hit.lat));
                    setManualLng(String(hit.lng));
                    mapRef.current?.setView([hit.lat, hit.lng], 16);
                    setDrawingMode(true);
                    setGpsStatus(
                      language === 'hi'
                        ? `${hit.village}, ${hit.district}, ${hit.state} (${hit.lat}, ${hit.lng}) — अब खेत की सीमा खींचें`
                        : `${hit.village}, ${hit.district}, ${hit.state} (${hit.lat}, ${hit.lng}) — now draw your field boundary`
                    );
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#16834a]/30 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-[#103c2d] hover:bg-[#c7f17b]/40"
                >
                  <MapPin className="w-3 h-3 text-[#16834a]" />
                  {hit.village}
                  {hit.district ? `, ${hit.district}` : ''}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="number"
            step="0.0001"
            aria-label="Latitude"
            value={manualLat}
            onChange={(e) => setManualLat(e.target.value)}
            className="w-28 rounded-xl border border-[#103c2d]/15 bg-white px-2.5 py-2 text-xs font-mono-tabular"
            placeholder="Lat"
          />
          <input
            type="number"
            step="0.0001"
            aria-label="Longitude"
            value={manualLng}
            onChange={(e) => setManualLng(e.target.value)}
            className="w-28 rounded-xl border border-[#103c2d]/15 bg-white px-2.5 py-2 text-xs font-mono-tabular"
            placeholder="Lng"
          />
          <button
            type="button"
            onClick={handleApplyCoordinates}
            className="rounded-xl border border-[#103c2d]/20 bg-white px-3 py-2 text-xs font-semibold text-[#103c2d] hover:bg-[#103c2d] hover:text-white transition-colors min-h-[36px]"
          >
            {language === 'hi' ? 'निर्देशांक लागू करें' : 'Set Coordinates'}
          </button>
        </div>
      </div>

      {/* Interactive Leaflet Map Canvas */}
      <div
        ref={mapContainerRef}
        data-testid="farm-leaflet-map"
        className="w-full h-[340px] sm:h-[420px] bg-[#e9efe9]"
      />

      <div className="px-4 py-2.5 bg-[#f5f7f2] border-t border-[#103c2d]/10 text-[11px] text-[#111a15]/70">
        {t('farms.boundaryNote')}
      </div>
    </div>
  );
};
