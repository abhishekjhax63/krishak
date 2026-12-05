import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Check,
  Crosshair,
  Layers,
  MapPin,
  PenTool,
  RotateCcw,
  Search,
  Undo2,
} from 'lucide-react';
import {
  calculatePolygonAreaHectares,
  calculatePolygonCentroid,
  createDefaultRectangleAroundPoint,
  searchVillagePresets,
  type LatLngPoint,
} from '../utils/geo';
import type { OsmFarmlandPolygon } from '../utils/bhulekhPortals';
import {
  requestBrowserLiveCoordinates,
  reverseGeocodeCoordinates,
  searchIndianLocations,
  type IndiaPlaceSearchResult,
  type ReverseGeocodeResult,
} from '../services/locationPlotService';

export interface CustomPlotGeometryUpdate {
  boundaryPoints: LatLngPoint[];
  centerLat: number;
  centerLng: number;
  areaHectares: number;
  geoInfo?: Partial<ReverseGeocodeResult> | null;
}

interface CustomPlotMapPickerProps {
  language: 'en' | 'hi';
  farmerName: string;
  centerLat: number;
  centerLng: number;
  areaHectares: number;
  boundaryPoints: LatLngPoint[];
  defaultLayer?: 'street' | 'satellite';
  initialDrawingMode?: boolean;
  osmPolygons?: OsmFarmlandPolygon[];
  viewKey?: string | number;
  onChange: (update: CustomPlotGeometryUpdate) => void;
}

export const CustomPlotMapPicker: React.FC<CustomPlotMapPickerProps> = ({
  language,
  farmerName,
  centerLat,
  centerLng,
  areaHectares,
  boundaryPoints,
  defaultLayer = 'street',
  initialDrawingMode,
  osmPolygons = [],
  viewKey,
  onChange,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const streetLayerRef = useRef<L.TileLayer | null>(null);
  const satLayerRef = useRef<L.TileLayer | null>(null);

  const [layerType, setLayerType] = useState<'street' | 'satellite'>(defaultLayer);
  const [drawingMode, setDrawingMode] = useState<boolean>(
    initialDrawingMode !== undefined ? initialDrawingMode : boundaryPoints.length < 3
  );
  const [villageQuery, setVillageQuery] = useState('');
  const [livePlaceHits, setLivePlaceHits] = useState<IndiaPlaceSearchResult[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busyGps, setBusyGps] = useState(false);
  const [gpsFix, setGpsFix] = useState<{ lat: number; lng: number; accuracyM: number } | null>(null);

  const pointsRef = useRef<LatLngPoint[]>(boundaryPoints);
  const onChangeRef = useRef(onChange);
  const areaRef = useRef(areaHectares);

  useEffect(() => {
    pointsRef.current = boundaryPoints;
  }, [boundaryPoints]);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    areaRef.current = areaHectares;
  }, [areaHectares]);

  // Initialize Leaflet picker map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [centerLat, centerLng],
      zoom: defaultLayer === 'satellite' ? 17 : 16,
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

    if (defaultLayer === 'satellite') {
      sat.addTo(map);
    } else {
      street.addTo(map);
    }
    const group = L.layerGroup().addTo(map);

    mapRef.current = map;
    streetLayerRef.current = street;
    satLayerRef.current = sat;
    layerGroupRef.current = group;

    setTimeout(() => {
      map.invalidateSize();
    }, 120);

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

  // Pan & zoom explicitly when viewKey updates (e.g. after resolving Khata/Khesra location)
  useEffect(() => {
    if (viewKey === undefined || !mapRef.current) return;
    mapRef.current.setView([centerLat, centerLng], 17, { animate: true });
    if (defaultLayer === 'satellite') {
      setLayerType('satellite');
    }
    setDrawingMode(false);
  }, [viewKey]);

  // Click handler for placing custom plot boundary vertices
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handleMapClick = (e: L.LeafletMouseEvent) => {
      if (!drawingMode) return;
      const newPt: LatLngPoint = {
        lat: Number(e.latlng.lat.toFixed(6)),
        lng: Number(e.latlng.lng.toFixed(6)),
      };
      const nextPts = [...pointsRef.current, newPt];
      if (nextPts.length >= 3) {
        const area = calculatePolygonAreaHectares(nextPts);
        const centroid = calculatePolygonCentroid(nextPts);
        onChangeRef.current({
          boundaryPoints: nextPts,
          centerLat: centroid.lat,
          centerLng: centroid.lng,
          areaHectares: area > 0 ? area : areaRef.current || 1,
        });
      } else {
        onChangeRef.current({
          boundaryPoints: nextPts,
          centerLat: newPt.lat,
          centerLng: newPt.lng,
          areaHectares: areaRef.current || 1,
        });
      }
    };

    map.on('click', handleMapClick);
    return () => {
      map.off('click', handleMapClick);
    };
  }, [drawingMode]);

  // Draw OSM candidate farmland polygons + current draggable parcel polygon & vertices
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    // 1. Render real OpenStreetMap mapped farmland polygons nearby as clickable snap targets
    osmPolygons.forEach((poly) => {
      if (poly.points.length < 3) return;
      const osmLayer = L.polygon(
        poly.points.map((p) => [p.lat, p.lng] as [number, number]),
        {
          color: '#38BDF8',
          fillColor: '#0EA5E9',
          fillOpacity: 0.16,
          weight: 2,
          dashArray: '5 4',
        }
      );
      osmLayer.bindTooltip(
        language === 'hi'
          ? `${poly.name} (${poly.areaHectares} ha) — चुनने के लिए क्लिक करें`
          : `${poly.name} (${poly.areaHectares} ha) — Click to select this mapped field`
      );
      osmLayer.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        setDrawingMode(false);
        onChangeRef.current({
          boundaryPoints: poly.points,
          centerLat: poly.centerLat,
          centerLng: poly.centerLng,
          areaHectares: poly.areaHectares,
        });
        mapRef.current?.setView([poly.centerLat, poly.centerLng], 17, { animate: true });
        setStatusMsg(
          language === 'hi'
            ? `OpenStreetMap खेत (${poly.areaHectares} ha) चिह्नित किया गया। आप कोनों को खींचकर समायोजित कर सकते हैं।`
            : `Snapped to OpenStreetMap mapped field (${poly.areaHectares} ha). Drag corners to fine-tune.`
        );
      });
      osmLayer.addTo(group);
    });

    // 2. Render active plot polygon
    if (boundaryPoints.length >= 3) {
      L.polygon(
        boundaryPoints.map((p) => [p.lat, p.lng] as [number, number]),
        {
          color: '#c7f17b',
          fillColor: '#16834a',
          fillOpacity: 0.34,
          weight: 3,
        }
      )
        .bindTooltip(
          `${farmerName || 'Farmer'} · ${calculatePolygonAreaHectares(boundaryPoints)} ha`
        )
        .addTo(group);
    } else if (boundaryPoints.length === 2) {
      L.polyline(
        boundaryPoints.map((p) => [p.lat, p.lng] as [number, number]),
        { color: '#c7f17b', weight: 2.5, dashArray: '4 4' }
      ).addTo(group);
    }

    // 3. Draggable corner vertices so farmer can pull boundary right onto satellite field bunds
    boundaryPoints.forEach((pt, idx) => {
      const handleIcon = L.divIcon({
        className: 'krishak-vertex-handle',
        html: `<div style="width:16px;height:16px;border-radius:9999px;background:#c7f17b;border:2.5px solid #103c2d;box-shadow:0 1px 4px rgba(0,0,0,0.45);cursor:grab;"></div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });

      const marker = L.marker([pt.lat, pt.lng], {
        draggable: true,
        icon: handleIcon,
        zIndexOffset: 500,
      }).bindTooltip(
        language === 'hi' ? `कोना V${idx + 1} (खींचकर सेट करें)` : `Corner V${idx + 1} (Drag to adjust)`
      );

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        const updated = pointsRef.current.map((existing, i) =>
          i === idx
            ? { lat: Number(pos.lat.toFixed(6)), lng: Number(pos.lng.toFixed(6)) }
            : existing
        );
        const area = calculatePolygonAreaHectares(updated);
        const centroid = calculatePolygonCentroid(updated);
        onChangeRef.current({
          boundaryPoints: updated,
          centerLat: updated.length >= 3 ? centroid.lat : centerLat,
          centerLng: updated.length >= 3 ? centroid.lng : centerLng,
          areaHectares: area > 0 ? area : areaRef.current || 1,
        });
      });

      marker.addTo(group);
    });

    L.circleMarker([centerLat, centerLng], {
      radius: 5,
      color: '#FFFFFF',
      fillColor: '#c08b57',
      fillOpacity: 1,
      weight: 2,
    }).addTo(group);

    // 4. Live GPS fix — blue marker + accuracy circle (location, not boundary)
    if (gpsFix) {
      L.circle([gpsFix.lat, gpsFix.lng], {
        radius: Math.max(gpsFix.accuracyM, 5),
        color: '#1D4ED8',
        weight: 1.5,
        fillColor: '#3B82F6',
        fillOpacity: 0.16,
      })
        .bindTooltip(
          language === 'hi'
            ? `GPS सटीकता ±${Math.round(gpsFix.accuracyM)} मी`
            : `GPS accuracy ±${Math.round(gpsFix.accuracyM)} m`
        )
        .addTo(group);
      L.marker([gpsFix.lat, gpsFix.lng], {
        icon: L.divIcon({
          className: 'krishak-gps-marker',
          html: `<div style="width:18px;height:18px;border-radius:9999px;background:#1D4ED8;border:3px solid #FFFFFF;box-shadow:0 0 0 3px rgba(29,78,216,0.35),0 1px 4px rgba(0,0,0,0.5);"></div>`,
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        }),
        zIndexOffset: 1000,
      })
        .bindTooltip(language === 'hi' ? 'आपकी लाइव लोकेशन (GPS)' : 'Your live GPS location')
        .addTo(group);
    }
  }, [boundaryPoints, centerLat, centerLng, farmerName, osmPolygons, language, gpsFix]);

  const handleUseLiveGps = async () => {
    setBusyGps(true);
    setStatusMsg(
      language === 'hi'
        ? 'लाइव GPS लोकेशन ली जा रही है...'
        : 'Capturing your live GPS coordinates...'
    );
    try {
      const coords = await requestBrowserLiveCoordinates(language);
      const geoInfo = await reverseGeocodeCoordinates(coords.lat, coords.lng, language);

      // Phase 1 — a GPS fix is a LOCATION, never a boundary. We centre the map,
      // drop a blue marker + accuracy circle, and let the farmer draw the real
      // field. No rectangle is ever fabricated or saved from GPS.
      setGpsFix({ lat: coords.lat, lng: coords.lng, accuracyM: coords.accuracyMeters });
      mapRef.current?.setView([coords.lat, coords.lng], 17, { animate: true });
      setDrawingMode(true);
      // Keep any boundary the farmer already drew; only refresh the map centre.
      onChange({
        boundaryPoints: pointsRef.current,
        centerLat: coords.lat,
        centerLng: coords.lng,
        areaHectares:
          pointsRef.current.length >= 3
            ? calculatePolygonAreaHectares(pointsRef.current)
            : areaRef.current,
        geoInfo,
      });
      setStatusMsg(
        language === 'hi'
          ? `GPS लोकेशन मिल गई (±${coords.accuracyMeters} मी)। यह केवल आपकी स्थिति है, सीमा नहीं — अब मानचित्र पर क्लिक करके अपने खेत की सीमा बनाएँ।`
          : `GPS location captured (±${coords.accuracyMeters} m). This is only your position, not a boundary — now tap on the map to draw your field boundary.`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to capture live location.');
    } finally {
      setBusyGps(false);
    }
  };

  const handleUndoVertex = () => {
    if (boundaryPoints.length === 0) return;
    const next = boundaryPoints.slice(0, -1);
    if (next.length >= 3) {
      const area = calculatePolygonAreaHectares(next);
      const centroid = calculatePolygonCentroid(next);
      onChange({
        boundaryPoints: next,
        centerLat: centroid.lat,
        centerLng: centroid.lng,
        areaHectares: area > 0 ? area : areaHectares,
      });
    } else {
      onChange({
        boundaryPoints: next,
        centerLat: next[0]?.lat ?? centerLat,
        centerLng: next[0]?.lng ?? centerLng,
        areaHectares,
      });
    }
  };

  const handleClearToDraw = () => {
    setDrawingMode(true);
    onChange({
      boundaryPoints: [],
      centerLat,
      centerLng,
      areaHectares,
    });
    setStatusMsg(
      language === 'hi'
        ? 'अब सैटेलाइट नक्शे पर अपने खेत के कम से कम 3 कोनों पर क्लिक करें।'
        : 'Click at least 3 corners of your field directly on the satellite map.'
    );
  };

  const handleFinishCustomPlot = async () => {
    setDrawingMode(false);
    if (boundaryPoints.length >= 3) {
      const centroid = calculatePolygonCentroid(boundaryPoints);
      const area = calculatePolygonAreaHectares(boundaryPoints);
      setStatusMsg(
        language === 'hi'
          ? `कस्टम प्लॉट तैयार (${area} ha) — स्थान विवरण खोजा जा रहा है...`
          : `Custom plot ready (${area} ha) — resolving location details...`
      );
      const geoInfo = await reverseGeocodeCoordinates(centroid.lat, centroid.lng, language);
      onChange({
        boundaryPoints,
        centerLat: centroid.lat,
        centerLng: centroid.lng,
        areaHectares: area > 0 ? area : areaHectares,
        geoInfo,
      });
      setStatusMsg(
        language === 'hi'
          ? `कस्टम प्लॉट तैयार: ${area} हेक्टेयर (${boundaryPoints.length} कोने)`
          : `Custom plot ready: ${area} ha (${boundaryPoints.length} vertices)`
      );
    }
  };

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

  const villageMatches = villageQuery.trim() ? searchVillagePresets(villageQuery).slice(0, 4) : [];

  return (
    <div className="rounded-2xl border border-[#16834a]/25 bg-[#f5f7f2]/60 overflow-hidden">
      <div className="p-3.5 sm:p-4 bg-white border-b border-[#103c2d]/10 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-[#103c2d]">
            {language === 'hi'
              ? 'सैटेलाइट मानचित्र पर खेत का प्लॉट (कोनों को खींचकर मेड़ मिलाएं)'
              : 'Satellite Field Map (Drag corners onto your exact field bunds)'}
          </p>
          <p className="text-[11px] text-[#111a15]/70">
            {drawingMode
              ? language === 'hi'
                ? 'मानचित्र पर क्लिक करके अपने प्लॉट के कोने (V1, V2, V3...) जोड़ें।'
                : 'Click corners on the map below to draw your custom plot boundary.'
              : language === 'hi'
                ? 'पीले-हरे कोनों को खींचकर सटीक मेड़ सेट करें या "नया प्लॉट बनाएं" दबाएं।'
                : 'Drag lime corner handles to match field bunds, or click "Draw Custom Plot".'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={busyGps}
            data-testid="picker-live-gps-btn"
            onClick={() => void handleUseLiveGps()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#103c2d] px-3 py-2 text-xs font-semibold text-[#c7f17b] hover:bg-[#16834a] hover:text-white transition-colors min-h-[36px]"
          >
            <Crosshair className="w-3.5 h-3.5" />
            {busyGps
              ? language === 'hi'
                ? 'लोकेशन ली जा रही है...'
                : 'Locating...'
              : language === 'hi'
                ? 'लाइव GPS से प्लॉट'
                : 'Cover at Live GPS'}
          </button>

          <button
            type="button"
            data-testid="picker-draw-custom-btn"
            onClick={handleClearToDraw}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors min-h-[36px] ${
              drawingMode
                ? 'bg-[#16834a] text-white'
                : 'border border-[#16834a]/35 bg-[#16834a]/10 text-[#103c2d] hover:bg-[#16834a]/20'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            {language === 'hi' ? 'मानचित्र पर नया बनाएं' : 'Draw Custom Plot'}
          </button>

          {drawingMode && (
            <>
              <button
                type="button"
                onClick={handleUndoVertex}
                disabled={boundaryPoints.length === 0}
                className="inline-flex items-center gap-1 rounded-xl border border-[#103c2d]/15 bg-white px-2.5 py-2 text-xs font-medium text-[#103c2d] hover:bg-[#f5f7f2] disabled:opacity-40 min-h-[36px]"
              >
                <Undo2 className="w-3.5 h-3.5" />
                {language === 'hi' ? 'पीछे' : 'Undo'}
              </button>
              <button
                type="button"
                data-testid="picker-finish-plot-btn"
                disabled={boundaryPoints.length < 3}
                onClick={() => void handleFinishCustomPlot()}
                className="inline-flex items-center gap-1 rounded-xl bg-[#103c2d] px-3 py-2 text-xs font-bold text-[#c7f17b] hover:bg-[#16834a] hover:text-white disabled:opacity-45 min-h-[36px]"
              >
                <Check className="w-3.5 h-3.5" />
                {language === 'hi' ? `प्लॉट लॉक करें (${boundaryPoints.length})` : `Apply Plot (${boundaryPoints.length})`}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              const rect = createDefaultRectangleAroundPoint(
                centerLat,
                centerLng,
                areaHectares > 0 ? areaHectares : 2.0
              );
              onChange({
                boundaryPoints: rect,
                centerLat,
                centerLng,
                areaHectares: calculatePolygonAreaHectares(rect) || 2.0,
              });
              setDrawingMode(false);
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-[#103c2d]/15 bg-white px-2.5 py-2 text-xs font-medium text-[#111a15]/75 hover:bg-[#f5f7f2] min-h-[36px]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {language === 'hi' ? 'आरंभिक वर्ग (खींचकर मिलाएँ)' : 'Starter rectangle (drag to fit)'}
          </button>

          <button
            type="button"
            data-testid="picker-layer-toggle-btn"
            onClick={() => setLayerType((p) => (p === 'street' ? 'satellite' : 'street'))}
            className="inline-flex items-center gap-1 rounded-xl border border-[#103c2d]/15 bg-white px-2.5 py-2 text-xs font-medium text-[#103c2d] hover:bg-[#f5f7f2] min-h-[36px]"
          >
            <Layers className="w-3.5 h-3.5" />
            {layerType === 'street'
              ? language === 'hi'
                ? 'सैटेलाइट दृश्य'
                : 'Satellite'
              : language === 'hi'
                ? 'सड़क मानचित्र'
                : 'Street'}
          </button>
        </div>
      </div>

      {/* Quick Village Jump Bar */}
      <div className="px-3.5 py-2.5 bg-[#f5f7f2] border-b border-[#103c2d]/10 flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-[#111a15]/45 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={villageQuery}
            onChange={(e) => setVillageQuery(e.target.value)}
            placeholder={
              language === 'hi'
                ? 'मानचित्र केंद्र करने के लिए गाँव/जिला खोजें...'
                : 'Jump map to village/district (e.g., Bihta, Ludhiana)...'
            }
            className="w-full rounded-xl border border-[#103c2d]/15 bg-white pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#16834a]"
          />
        </div>
        <div className="text-[11px] font-mono-tabular font-semibold text-[#103c2d]">
          {boundaryPoints.length >= 3
            ? `${calculatePolygonAreaHectares(boundaryPoints)} ha`
            : `${boundaryPoints.length}/3 pts`}{' '}
          · {centerLat.toFixed(4)}, {centerLng.toFixed(4)}
        </div>
      </div>

      {(villageMatches.length > 0 || livePlaceHits.length > 0) && (
        <div className="px-3.5 py-2 bg-white border-b border-[#103c2d]/10 flex flex-wrap gap-1.5">
          {villageMatches.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => {
                mapRef.current?.setView([v.lat, v.lng], 16, { animate: true });
                setDrawingMode(true);
                onChange({
                  boundaryPoints: pointsRef.current,
                  centerLat: v.lat,
                  centerLng: v.lng,
                  areaHectares:
                    pointsRef.current.length >= 3
                      ? calculatePolygonAreaHectares(pointsRef.current)
                      : areaRef.current,
                  geoInfo: { state: v.state, district: v.district, village: v.village },
                });
                setVillageQuery('');
                setLivePlaceHits([]);
                setStatusMsg(
                  language === 'hi'
                    ? 'गाँव पर मानचित्र केंद्रित। अब खेत के कम से कम 3 कोनों पर क्लिक करें।'
                    : 'Map centred on village. Now click at least 3 corners of your field.'
                );
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#103c2d]/15 bg-[#f5f7f2] px-2.5 py-1 text-xs font-medium text-[#103c2d] hover:bg-[#c7f17b]/40"
            >
              <MapPin className="w-3 h-3 text-[#16834a]" />
              {v.village}, {v.district}
            </button>
          ))}
          {livePlaceHits.map((hit, idx) => (
            <button
              key={`osm-${hit.lat}-${hit.lng}-${idx}`}
              type="button"
              onClick={() => {
                mapRef.current?.setView([hit.lat, hit.lng], 16, { animate: true });
                setDrawingMode(true);
                onChange({
                  boundaryPoints: pointsRef.current,
                  centerLat: hit.lat,
                  centerLng: hit.lng,
                  areaHectares:
                    pointsRef.current.length >= 3
                      ? calculatePolygonAreaHectares(pointsRef.current)
                      : areaRef.current,
                  geoInfo: { state: hit.state, district: hit.district, village: hit.village },
                });
                setVillageQuery('');
                setLivePlaceHits([]);
                setStatusMsg(
                  language === 'hi'
                    ? 'स्थान पर मानचित्र केंद्रित। अब खेत के कम से कम 3 कोनों पर क्लिक करें।'
                    : 'Map centred on location. Now click at least 3 corners of your field.'
                );
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#16834a]/30 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-[#103c2d] hover:bg-[#c7f17b]/40"
            >
              <MapPin className="w-3 h-3 text-[#16834a]" />
              <span className="truncate max-w-[230px]">
                {hit.village}
                {hit.district ? `, ${hit.district}` : ''}
              </span>
            </button>
          ))}
        </div>
      )}

      {statusMsg && (
        <div className="px-3.5 py-2 bg-emerald-50 border-b border-emerald-200 text-xs font-medium text-emerald-900">
          {statusMsg}
        </div>
      )}

      <div
        ref={mapContainerRef}
        data-testid="custom-plot-picker-map"
        className={`w-full h-[290px] sm:h-[330px] bg-[#e9efe9] ${drawingMode ? 'cursor-crosshair' : ''}`}
      />
    </div>
  );
};
