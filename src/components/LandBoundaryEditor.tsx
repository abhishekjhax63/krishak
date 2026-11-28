import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Check,
  Crosshair,
  Footprints,
  Layers,
  MapPin,
  Move,
  Pause,
  PenTool,
  Play,
  Redo2,
  RotateCw,
  Ruler,
  Search,
  Square,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {
  calculatePolygonAreaAcres,
  calculatePolygonAreaHectares,
  calculatePolygonCentroid,
  calculatePolygonPerimeterM,
  haversineMeters,
  polygonAreaSquareMeters,
  polygonBounds,
  rectanglePolygon,
  rotatePolygon,
  scalePolygon,
  searchVillagePresets,
  translatePolygon,
  type LatLngPoint,
} from '../utils/geo';
import { hasSelfIntersection, validateBoundary } from '../utils/geometry';
import {
  requestBrowserLiveCoordinates,
  reverseGeocodeCoordinates,
  searchIndianLocations,
  type IndiaPlaceSearchResult,
  type ReverseGeocodeResult,
} from '../services/locationPlotService';
import { getOfficialBhulekhPortal } from '../utils/bhulekhPortals';
import type { BoundarySource } from '../services/demoData';

const M_PER_DEG_LAT = 111320;
function metresPerDegLng(lat: number): number {
  return M_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180);
}
function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Field-walkperimeter recording sample. */
interface WalkSample extends LatLngPoint {
  accuracyM: number;
  at: number;
}

export type BoundaryMode = 'MANUAL' | 'RECTANGLE' | 'LIVE_GPS' | 'WALK' | 'SEARCH';

export interface LandBoundaryUpdate {
  boundaryPoints: LatLngPoint[];
  center: LatLngPoint;
  areaHectares: number;
  perimeterM: number;
  source: BoundarySource;
  gpsAccuracyM?: number;
}

interface LandBoundaryEditorProps {
  language: 'en' | 'hi';
  farmerName: string;
  initialPoints: LatLngPoint[];
  initialCenter: LatLngPoint;
  initialSource?: BoundarySource;
  initialGps?: { lat: number; lng: number; accuracyM: number } | null;
  onUpdate: (update: LandBoundaryUpdate) => void;
  onReadyChange?: (ready: boolean) => void;
}

const VERTEX_HANDLE_HTML =
  '<div style="width:26px;height:26px;border-radius:9999px;background:#c7f17b;border:3px solid #103c2d;box-shadow:0 1px 5px rgba(0,0,0,0.5);cursor:grab;display:flex;align-items:center;justify-content:center;"><span style="width:8px;height:8px;border-radius:9999px;background:#103c2d;"></span></div>';
const VERTEX_REMOVE_HTML =
  '<div style="width:26px;height:26px;border-radius:9999px;background:#fecaca;border:3px solid #b91c1c;box-shadow:0 1px 5px rgba(0,0,0,0.5);cursor:pointer;display:flex;align-items:center;justify-content:center;color:#b91c1c;font-weight:800;font-size:15px;line-height:1;">×</div>';
const MIDPOINT_HTML =
  '<div style="width:18px;height:18px;border-radius:4px;background:#38bdf8;border:2.5px solid #0c4a6e;box-shadow:0 1px 4px rgba(0,0,0,0.45);cursor:copy;display:flex;align-items:center;justify-content:center;color:#0c4a6e;font-weight:800;font-size:13px;line-height:1;">+</div>';
const MOVE_HANDLE_HTML =
  '<div style="width:34px;height:34px;border-radius:9999px;background:#103c2d;border:3px solid #c7f17b;box-shadow:0 2px 6px rgba(0,0,0,0.5);cursor:move;display:flex;align-items:center;justify-content:center;color:#c7f17b;font-size:15px;line-height:1;">✥</div>';

export const LandBoundaryEditor: React.FC<LandBoundaryEditorProps> = ({
  language,
  farmerName,
  initialPoints,
  initialCenter,
  initialSource,
  initialGps,
  onUpdate,
  onReadyChange,
}) => {
  const hi = language === 'hi';

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const groupRef = useRef<L.LayerGroup | null>(null);
  const streetRef = useRef<L.TileLayer | null>(null);
  const satRef = useRef<L.TileLayer | null>(null);

  const [layerType, setLayerType] = useState<'street' | 'satellite'>('satellite');
  const [mode, setMode] = useState<BoundaryMode>('MANUAL');
  const [points, setPoints] = useState<LatLngPoint[]>(initialPoints);
  const [center, setCenter] = useState<LatLngPoint>(initialCenter);
  const [source, setSource] = useState<BoundarySource>(initialSource ?? 'MANUAL_DRAWN');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [removeMode, setRemoveMode] = useState(false);
  const [gpsPoint, setGpsPoint] = useState<{ lat: number; lng: number; accuracyM: number } | null>(
    initialGps ?? null
  );
  const [gpsBusy, setGpsBusy] = useState(false);
  const [rect, setRect] = useState({ widthM: 150, heightM: 130, rotationDeg: 0 });
  const [rotationDeg, setRotationDeg] = useState(0);
  const [scalePct, setScalePct] = useState(100);
  const [walking, setWalking] = useState(false);
  const [walkSamples, setWalkSamples] = useState<WalkSample[]>([]);
  const [geoInfo, setGeoInfo] = useState<Partial<ReverseGeocodeResult> | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHits, setSearchHits] = useState<IndiaPlaceSearchResult[]>([]);
  const [importError, setImportError] = useState<string | null>(null);

  const undoStack = useRef<LatLngPoint[][]>([]);
  const redoStack = useRef<LatLngPoint[][]>([]);
  const walkWatchRef = useRef<number | null>(null);
  const lastRotateRef = useRef(0);
  const lastScaleRef = useRef(100);

  const pointsRef = useRef(points);
  const modeRef = useRef(mode);
  const rectRef = useRef(rect);
  const sourceRef = useRef(source);
  const gpsRef = useRef(gpsPoint);

  useEffect(() => {
    pointsRef.current = points;
  }, [points]);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  useEffect(() => {
    rectRef.current = rect;
  }, [rect]);
  useEffect(() => {
    sourceRef.current = source;
  }, [source]);
  useEffect(() => {
    gpsRef.current = gpsPoint;
  }, [gpsPoint]);

  /* ------------------------- derived geometry ------------------------- */
  const displayPoints = useMemo<LatLngPoint[]>(() => {
    if (mode === 'RECTANGLE') {
      return rectanglePolygon(center.lat, center.lng, rect.widthM, rect.heightM, rect.rotationDeg);
    }
    return points;
  }, [mode, points, center.lat, center.lng, rect.widthM, rect.heightM, rect.rotationDeg]);

  const perimeterM = useMemo(
    () => (displayPoints.length >= 2 ? calculatePolygonPerimeterM(displayPoints) : 0),
    [displayPoints]
  );
  const areaM2 = useMemo(() => Math.round(polygonAreaSquareMeters(displayPoints)), [displayPoints]);
  const areaHa = useMemo(() => calculatePolygonAreaHectares(displayPoints), [displayPoints]);
  const areaAcres = useMemo(() => calculatePolygonAreaAcres(displayPoints), [displayPoints]);
  const measurementCenter = useMemo(
    () => (displayPoints.length >= 3 ? calculatePolygonCentroid(displayPoints) : center),
    [displayPoints, center]
  );
  const validity = useMemo(() => validateBoundary(displayPoints), [displayPoints]);
  const hasShape = displayPoints.length >= 3;

  /** Bihar-standard local units (documented conversions). */
  const localUnits = useMemo(() => {
    if (areaM2 <= 0) return null;
    const decimal = areaM2 / 40.4686; // 1 Decimal = 1/100 acre = 40.4686 m²
    const katha = areaM2 / 1361.25; // Bihar: 1 Katha = 1361.25 m²
    const bigha = areaM2 / 27225; // Bihar: 1 Bigha = 20 Katha = 27225 m²
    return { decimal, katha, bigha };
  }, [areaM2]);

  useEffect(() => {
    onReadyChange?.(hasShape && validity.valid);
  }, [hasShape, validity.valid, onReadyChange]);

  /* ----------------------------- emit ----------------------------- */
  useEffect(() => {
    if (displayPoints.length === 0) {
      onUpdate({
        boundaryPoints: [],
        center,
        areaHectares: 0,
        perimeterM: 0,
        source,
        gpsAccuracyM: gpsPoint?.accuracyM,
      });
      return;
    }
    onUpdate({
      boundaryPoints: displayPoints,
      center: displayPoints.length >= 3 ? measurementCenter : center,
      areaHectares: areaHa,
      perimeterM,
      source,
      gpsAccuracyM: gpsPoint?.accuracyM,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayPoints, perimeterM, areaHa, source, gpsPoint?.accuracyM]);

  /* --------------------------- history --------------------------- */
  const pushHistory = useCallback(() => {
    undoStack.current.push(pointsRef.current.map((p) => ({ ...p })));
    if (undoStack.current.length > 60) undoStack.current.shift();
    redoStack.current = [];
  }, []);

  const applyPoints = useCallback(
    (next: LatLngPoint[], nextSource?: BoundarySource) => {
      pushHistory();
      setPoints(next);
      if (nextSource) setSource(nextSource);
      else if (sourceRef.current !== 'MANUAL_DRAWN') setSource('MANUAL_DRAWN');
      if (next.length >= 1) {
        const c = next.length >= 3 ? calculatePolygonCentroid(next) : next[0];
        setCenter(c);
      }
      lastRotateRef.current = 0;
      lastScaleRef.current = 100;
      setRotationDeg(0);
      setScalePct(100);
    },
    [pushHistory]
  );

  const handleUndo = () => {
    if (undoStack.current.length === 0) return;
    redoStack.current.push(pointsRef.current.map((p) => ({ ...p })));
    const prev = undoStack.current.pop()!;
    setPoints(prev);
    setSource('MANUAL_DRAWN');
  };
  const handleRedo = () => {
    if (redoStack.current.length === 0) return;
    undoStack.current.push(pointsRef.current.map((p) => ({ ...p })));
    const next = redoStack.current.pop()!;
    setPoints(next);
    setSource('MANUAL_DRAWN');
  };

  /* ---------------------------- map init ---------------------------- */
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = L.map(mapContainerRef.current, {
      center: [initialCenter.lat, initialCenter.lng],
      zoom: 16,
      zoomControl: true,
    });
    const street = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    });
    const sat = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { attribution: 'Esri World Imagery', maxZoom: 18 }
    );
    sat.addTo(map);
    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    streetRef.current = street;
    satRef.current = sat;
    groupRef.current = group;
    setTimeout(() => map.invalidateSize(), 120);
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const street = streetRef.current;
    const sat = satRef.current;
    if (!map || !street || !sat) return;
    if (layerType === 'satellite') {
      if (map.hasLayer(street)) map.removeLayer(street);
      if (!map.hasLayer(sat)) sat.addTo(map);
    } else {
      if (map.hasLayer(sat)) map.removeLayer(sat);
      if (!map.hasLayer(street)) street.addTo(map);
    }
  }, [layerType]);

  /* ------------------------ click to draw ------------------------ */
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const handleClick = (e: L.LeafletMouseEvent) => {
      if (modeRef.current === 'RECTANGLE') {
        setCenter({ lat: Number(e.latlng.lat.toFixed(6)), lng: Number(e.latlng.lng.toFixed(6)) });
        return;
      }
      if (modeRef.current !== 'MANUAL' && modeRef.current !== 'SEARCH') return;
      const pt: LatLngPoint = {
        lat: Number(e.latlng.lat.toFixed(6)),
        lng: Number(e.latlng.lng.toFixed(6)),
      };
      const next = [...pointsRef.current, pt];
      applyPoints(next, 'MANUAL_DRAWN');
      if (next.length === 1) {
        setStatusMsg(
          hi
            ? 'शुरू हो गया। अपने खेत के अगले कोनों पर टैप करें (कम से कम 3)।'
            : 'Started. Tap the next corners of your field (at least 3).'
        );
      }
    };
    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
    };
  }, [applyPoints, hi]);

  /* ------------------------- render layers ------------------------- */
  useEffect(() => {
    const group = groupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;
    group.clearLayers();

    // GPS marker + accuracy circle (Phase 1 — location, never a boundary).
    if (gpsPoint) {
      L.circle([gpsPoint.lat, gpsPoint.lng], {
        radius: Math.max(5, gpsPoint.accuracyM),
        color: '#2563eb',
        weight: 1.5,
        fillColor: '#3b82f6',
        fillOpacity: 0.15,
      }).addTo(group);
      L.marker([gpsPoint.lat, gpsPoint.lng], {
        icon: L.divIcon({
          className: 'krishak-gps-dot',
          html: '<div style="width:18px;height:18px;border-radius:9999px;background:#2563eb;border:3px solid #ffffff;box-shadow:0 0 0 3px rgba(37,99,235,0.35);"></div>',
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        }),
        zIndexOffset: 900,
      })
        .bindTooltip(
          hi
            ? `आपकी लोकेशन (±${Math.round(gpsPoint.accuracyM)} मी)`
            : `Your location (±${Math.round(gpsPoint.accuracyM)} m)`,
          { permanent: false }
        )
        .addTo(group);
    }

    // Active polygon
    if (displayPoints.length >= 3) {
      L.polygon(
        displayPoints.map((p) => [p.lat, p.lng] as [number, number]),
        {
          color: validity.valid ? '#c7f17b' : '#f97316',
          fillColor: validity.valid ? '#16834a' : '#fb923c',
          fillOpacity: 0.32,
          weight: 3,
        }
      )
        .bindTooltip(
          `${farmerName || 'Farmer'} · ${areaHa} ha · ${perimeterM} m`,
          { sticky: true }
        )
        .addTo(group);
    } else if (displayPoints.length === 2) {
      L.polyline(
        displayPoints.map((p) => [p.lat, p.lng] as [number, number]),
        { color: '#c7f17b', weight: 2.5, dashArray: '5 5' }
      ).addTo(group);
    }

    // Rectangle mode: draggable center + 4 corner + 4 side handles.
    if (mode === 'RECTANGLE') {
      const centerMarker = L.marker([center.lat, center.lng], {
        draggable: true,
        icon: L.divIcon({
          className: 'krishak-rect-center',
          html: MOVE_HANDLE_HTML,
          iconSize: [34, 34],
          iconAnchor: [17, 17],
        }),
        zIndexOffset: 1000,
      })
        .bindTooltip(hi ? 'पूरा आयत खींचें' : 'Drag to move the rectangle')
        .addTo(group);
      centerMarker.on('dragend', () => {
        const pos = centerMarker.getLatLng();
        setCenter({ lat: Number(pos.lat.toFixed(6)), lng: Number(pos.lng.toFixed(6)) });
      });

      const mPerLng = metresPerDegLng(center.lat);
      const halfW = rect.widthM / 2;
      const halfH = rect.heightM / 2;
      const a = toRadians(rect.rotationDeg);
      // local (east, north) metre offsets for each handle
      const localHandles: Array<{ key: string; ex: number; ny: number; kind: 'corner' | 'side' }> = [
        { key: 'c0', ex: -halfW, ny: halfH, kind: 'corner' },
        { key: 'c1', ex: halfW, ny: halfH, kind: 'corner' },
        { key: 'c2', ex: halfW, ny: -halfH, kind: 'corner' },
        { key: 'c3', ex: -halfW, ny: -halfH, kind: 'corner' },
        { key: 'sN', ex: 0, ny: halfH, kind: 'side' },
        { key: 'sS', ex: 0, ny: -halfH, kind: 'side' },
        { key: 'sE', ex: halfW, ny: 0, kind: 'side' },
        { key: 'sW', ex: -halfW, ny: 0, kind: 'side' },
      ];
      localHandles.forEach((h) => {
        const east = h.ex * Math.cos(a) - h.ny * Math.sin(a);
        const north = h.ex * Math.sin(a) + h.ny * Math.cos(a);
        const lat = center.lat + north / M_PER_DEG_LAT;
        const lng = center.lng + east / mPerLng;
        const icon = L.divIcon({
          className: 'krishak-rect-handle',
          html:
            h.kind === 'corner'
              ? '<div style="width:22px;height:22px;background:#fde68a;border:3px solid #92400e;border-radius:4px;box-shadow:0 1px 4px rgba(0,0,0,0.45);"></div>'
              : '<div style="width:20px;height:20px;background:#bfdbfe;border:3px solid #1e3a8a;border-radius:9999px;box-shadow:0 1px 4px rgba(0,0,0,0.45);"></div>',
          iconSize: h.kind === 'corner' ? [22, 22] : [20, 20],
          iconAnchor: h.kind === 'corner' ? [11, 11] : [10, 10],
        });
        const marker = L.marker([lat, lng], {
          draggable: true,
          icon,
          zIndexOffset: 800,
        }).addTo(group);
        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          const vx = (pos.lng - center.lng) * mPerLng;
          const vy = (pos.lat - center.lat) * M_PER_DEG_LAT;
          const back = toRadians(-rect.rotationDeg);
          const lx = vx * Math.cos(back) - vy * Math.sin(back);
          const ly = vx * Math.sin(back) + vy * Math.cos(back);
          setRect((r) => ({
            ...r,
            widthM: h.kind === 'side' && (h.key === 'sN' || h.key === 'sS') ? r.widthM : Math.max(10, Math.abs(lx) * 2),
            heightM: h.kind === 'side' && (h.key === 'sE' || h.key === 'sW') ? r.heightM : Math.max(10, Math.abs(ly) * 2),
          }));
        });
      });
      return;
    }

    // Polygon vertex editing handles
    if (mode !== 'MANUAL' && mode !== 'SEARCH') return;

    displayPoints.forEach((pt, idx) => {
      const marker = L.marker([pt.lat, pt.lng], {
        draggable: !removeMode,
        icon: L.divIcon({
          className: 'krishak-vertex',
          html: removeMode ? VERTEX_REMOVE_HTML : VERTEX_HANDLE_HTML,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        }),
        zIndexOffset: 700,
      })
        .bindTooltip(
          removeMode
            ? hi
              ? `कोना V${idx + 1} हटाने के लिए टैप करें`
              : `Tap to remove corner V${idx + 1}`
            : hi
              ? `कोना V${idx + 1} (खींचें)`
              : `Corner V${idx + 1} (drag)`
        )
        .addTo(group);

      if (removeMode && displayPoints.length > 3) {
        marker.on('click', () => {
          const next = points.filter((_, i) => i !== idx);
          applyPoints(next);
        });
      } else if (!removeMode) {
        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          const next = points.map((existing, i) =>
            i === idx
              ? { lat: Number(pos.lat.toFixed(6)), lng: Number(pos.lng.toFixed(6)) }
              : existing
          );
          applyPoints(next);
        });
      }
    });

    // Midpoint insert handles
    if (!removeMode && displayPoints.length >= 2) {
      displayPoints.forEach((pt, idx) => {
        const nxt = displayPoints[(idx + 1) % displayPoints.length];
        if (displayPoints.length === 2 && idx === displayPoints.length - 1) return;
        const mid: LatLngPoint = { lat: (pt.lat + nxt.lat) / 2, lng: (pt.lng + nxt.lng) / 2 };
        const marker = L.marker([mid.lat, mid.lng], {
          icon: L.divIcon({
            className: 'krishak-midpoint',
            html: MIDPOINT_HTML,
            iconSize: [18, 18],
            iconAnchor: [9, 9],
          }),
          zIndexOffset: 600,
        })
          .bindTooltip(hi ? 'नया कोना जोड़ें' : 'Insert a corner here')
          .addTo(group);
        marker.on('click', (ev) => {
          L.DomEvent.stopPropagation(ev);
          const next = [...points];
          next.splice(idx + 1, 0, mid);
          applyPoints(next);
        });
      });
    }

    // Whole-polygon move handle
    if (!removeMode && displayPoints.length >= 3) {
      const c = calculatePolygonCentroid(displayPoints);
      let dragStart: LatLngPoint | null = null;
      let basePoints: LatLngPoint[] = [];
      const moveMarker = L.marker([c.lat, c.lng], {
        draggable: true,
        icon: L.divIcon({
          className: 'krishak-move',
          html: MOVE_HANDLE_HTML,
          iconSize: [34, 34],
          iconAnchor: [17, 17],
        }),
        zIndexOffset: 950,
      })
        .bindTooltip(hi ? 'पूरा प्लॉट खींचें' : 'Drag to move the whole plot')
        .addTo(group);
      moveMarker.on('dragstart', () => {
        dragStart = moveMarker.getLatLng();
        basePoints = pointsRef.current.map((p) => ({ ...p }));
      });
      moveMarker.on('drag', () => {
        if (!dragStart) return;
        const pos = moveMarker.getLatLng();
        const moved = translatePolygon(basePoints, pos.lat - dragStart.lat, pos.lng - dragStart.lng);
        setPoints(moved);
      });
      moveMarker.on('dragend', () => {
        dragStart = null;
        pushHistory();
        const moved = pointsRef.current;
        if (moved.length >= 3) setCenter(calculatePolygonCentroid(moved));
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayPoints, mode, removeMode, center, rect, gpsPoint, areaHa, perimeterM, validity.valid, farmerName, hi]);

  /* ----------------------- GPS capture (no auto-square) ----------------------- */
  const handleCaptureGps = async () => {
    setGpsBusy(true);
    setErrorMsg(null);
    setStatusMsg(hi ? 'लाइव GPS लोकेशन ली जा रही है...' : 'Capturing your live GPS location...');
    try {
      const coords = await requestBrowserLiveCoordinates(language);
      setGpsPoint({ lat: coords.lat, lng: coords.lng, accuracyM: coords.accuracyMeters });
      setCenter({ lat: coords.lat, lng: coords.lng });
      mapRef.current?.setView([coords.lat, coords.lng], 17, { animate: true });
      const geo = await reverseGeocodeCoordinates(coords.lat, coords.lng, language);
      if (geo) setGeoInfo(geo);
      setStatusMsg(
        hi
          ? `लोकेशन मिली (±${coords.accuracyMeters} मी)। GPS केवल स्थान है, सीमा नहीं — अब अपने खेत की सीमा मैन्युअल रूप से बनाएँ या "जॉग" मोड से घेरें।`
          : `Location captured (±${coords.accuracyMeters} m). GPS is only your position, not a boundary — now draw your field boundary or use Walk mode.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : hi ? 'GPS लोकेशन नहीं मिली।' : 'Unable to get GPS location.');
    } finally {
      setGpsBusy(false);
    }
  };

  /* ----------------------------- Walk mode ----------------------------- */
  const startWalk = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setErrorMsg(hi ? 'इस ब्राउज़र में GPS समर्थित नहीं है।' : 'GPS is not supported in this browser.');
      return;
    }
    setMode('WALK');
    setWalking(true);
    setErrorMsg(null);
    setStatusMsg(
      hi
        ? 'चलते-चलते रिकॉर्ड हो रहा है। अपने खेत की मेड़ पर एक चक्कर लगाएँ, फिर "खेत बंद करें" दबाएँ।'
        : 'Recording as you walk. Move around your field bunds once, then tap "Close field".'
    );
    walkWatchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const sample: WalkSample = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracyM: Math.round(pos.coords.accuracy || 0),
          at: Date.now(),
        };
        setGpsPoint({ lat: sample.lat, lng: sample.lng, accuracyM: sample.accuracyM });
        setWalkSamples((prev) => {
          if (sample.accuracyM > 35) return prev; // filter unreliable fixes
          const last = prev[prev.length - 1];
          if (last && haversineMeters(last, sample) < 2) return prev;
          return [...prev, sample];
        });
      },
      (err) => {
        setErrorMsg(
          err.code === err.PERMISSION_DENIED
            ? hi
              ? 'लोकेशन की अनुमति अस्वीकार की गई।'
              : 'Location permission was denied.'
            : hi
              ? 'GPS पढ़ने में त्रुटि हुई।'
              : 'Error reading GPS.'
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const stopWalk = useCallback(() => {
    if (walkWatchRef.current !== null && typeof navigator !== 'undefined') {
      navigator.geolocation.clearWatch(walkWatchRef.current);
      walkWatchRef.current = null;
    }
    setWalking(false);
  }, []);

  const closeWalk = () => {
    stopWalk();
    const pts = walkSamples.map((s) => ({ lat: s.lat, lng: s.lng }));
    if (pts.length < 3) {
      setErrorMsg(
        hi
          ? 'कम से कम 3 विश्वसनीय GPS बिंदु चाहिए। कृपया थोड़ा और चलें या मैन्युअल मोड चुनें।'
          : 'At least 3 reliable GPS points are needed. Walk a bit more or use Manual mode.'
      );
      return;
    }
    pushHistory();
    setPoints(pts);
    setSource('GPS_RECORDED');
    setCenter(calculatePolygonCentroid(pts));
    setMode('MANUAL');
    setStatusMsg(
      hi
        ? `${pts.length} GPS बिंदुओं से सीमा बन गई। आवश्यक हो तो कोनों को खींचकर ठीक करें। (यह सर्वे-ग्रेड नहीं है।)`
        : `Boundary built from ${pts.length} GPS points. Drag corners to fine-tune if needed. (This is not survey-grade.)`
    );
  };

  useEffect(() => () => stopWalk(), [stopWalk]);

  /* ----------------------------- transforms ----------------------------- */
  const handleRotate = (deg: number) => {
    const delta = deg - lastRotateRef.current;
    lastRotateRef.current = deg;
    setRotationDeg(deg);
    if (mode === 'RECTANGLE') {
      setRect((r) => ({ ...r, rotationDeg: deg }));
      return;
    }
    if (pointsRef.current.length >= 3) {
      setPoints(rotatePolygon(pointsRef.current, calculatePolygonCentroid(pointsRef.current), delta));
    }
  };
  const handleScale = (pct: number) => {
    const factor = pct / lastScaleRef.current;
    lastScaleRef.current = pct;
    setScalePct(pct);
    if (pointsRef.current.length >= 3) {
      setPoints(scalePolygon(pointsRef.current, calculatePolygonCentroid(pointsRef.current), factor));
    }
  };

  /* ----------------------------- import ----------------------------- */
  const handleImportFile = async (file: File) => {
    setImportError(null);
    try {
      const text = await file.text();
      const ring = parseGeometryFile(text);
      if (!ring || ring.length < 3) {
        setImportError(
          hi
            ? 'इस फ़ाइल में मान्य सीमा (polygon) नहीं मिली। GeoJSON या KML आज़माएँ।'
            : 'No valid polygon found in this file. Try GeoJSON or KML.'
        );
        return;
      }
      pushHistory();
      setMode('MANUAL');
      setPoints(ring);
      setSource('IMPORTED_GEOMETRY');
      const c = calculatePolygonCentroid(ring);
      setCenter(c);
      mapRef.current?.flyToBounds(
        [
          [polygonBounds(ring).minLat, polygonBounds(ring).minLng],
          [polygonBounds(ring).maxLat, polygonBounds(ring).maxLng],
        ],
        { padding: [30, 30] }
      );
      setStatusMsg(
        hi
          ? `फ़ाइल से ${ring.length} कोनों की सीमा आयात की गई — सत्यापित करके सहेजें।`
          : `Imported a ${ring.length}-corner boundary from the file — verify and save.`
      );
    } catch {
      setImportError(hi ? 'फ़ाइल पढ़ी नहीं जा सकी।' : 'Could not read the file.');
    }
  };

  /* ----------------------------- search ----------------------------- */
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchHits([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void searchIndianLocations(q, language).then(setSearchHits);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchQuery, language]);

  const villageMatches = searchQuery.trim() ? searchVillagePresets(searchQuery).slice(0, 4) : [];
  const portal = getOfficialBhulekhPortal(geoInfo?.state || '');

  const handleFinish = () => {
    if (displayPoints.length < 3) return;
    if (!validity.valid) {
      setErrorMsg(hi ? validity.reasonHi : validity.reasonEn);
      return;
    }
    setRemoveMode(false);
    setStatusMsg(
      hi
        ? `सीमा तैयार: ${areaHa} हेक्टेयर (${displayPoints.length} कोने)।`
        : `Boundary ready: ${areaHa} ha (${displayPoints.length} corners).`
    );
  };

  const handleClear = () => {
    pushHistory();
    setPoints([]);
    setRect((r) => ({ ...r, rotationDeg: 0 }));
    setRotationDeg(0);
    lastRotateRef.current = 0;
    setScalePct(100);
    lastScaleRef.current = 100;
    setStatusMsg(hi ? 'साफ़ कर दिया। नक्शे पर क्लिक करके नए कोने जोड़ें।' : 'Cleared. Tap the map to add new corners.');
  };

  const handleFit = () => {
    const map = mapRef.current;
    if (!map || displayPoints.length === 0) return;
    const b = polygonBounds(displayPoints);
    map.flyToBounds(
      [
        [b.minLat, b.minLng],
        [b.maxLat, b.maxLng],
      ],
      { padding: [40, 40], duration: 0.6 }
    );
  };

  const modeTabs: Array<{ id: BoundaryMode; label: string; icon: React.ReactNode }> = [
    { id: 'LIVE_GPS', label: hi ? 'लाइव GPS' : 'Live GPS', icon: <Crosshair className="size-3.5" /> },
    { id: 'MANUAL', label: hi ? 'मैन्युअल' : 'Manual', icon: <PenTool className="size-3.5" /> },
    { id: 'RECTANGLE', label: hi ? 'आयत' : 'Rectangle', icon: <Square className="size-3.5" /> },
    { id: 'WALK', label: hi ? 'चलकर' : 'Walk', icon: <Footprints className="size-3.5" /> },
    { id: 'SEARCH', label: hi ? 'खोज / आयात' : 'Search / Import', icon: <Search className="size-3.5" /> },
  ];

  return (
    <div className="overflow-hidden rounded-2xl border border-[#16834a]/25 bg-[#f5f7f2]/60">
      {/* Mode tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#103c2d]/10 bg-white px-3 py-2">
        {modeTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            data-testid={`boundary-mode-${tab.id.toLowerCase()}`}
            onClick={() => {
              if (tab.id === 'WALK' && !walking) startWalk();
              else {
                if (walking) stopWalk();
                setMode(tab.id);
              }
              setRemoveMode(false);
              setErrorMsg(null);
            }}
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
              mode === tab.id
                ? 'bg-[#103c2d] text-[#c7f17b]'
                : 'border border-[#103c2d]/15 bg-white text-[#103c2d] hover:bg-[#f5f7f2]'
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setLayerType((p) => (p === 'street' ? 'satellite' : 'street'))}
          className="ml-auto inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[#103c2d]/15 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#103c2d] hover:bg-[#f5f7f2]"
        >
          <Layers className="size-3.5" />
          {layerType === 'satellite' ? (hi ? 'सड़क' : 'Street') : hi ? 'सैटेलाइट' : 'Satellite'}
        </button>
      </div>

      {/* Mode-specific toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#103c2d]/10 bg-[#f5f7f2] px-3 py-2">
        {mode === 'LIVE_GPS' && (
          <button
            type="button"
            disabled={gpsBusy}
            data-testid="boundary-gps-btn"
            onClick={() => void handleCaptureGps()}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#103c2d] px-3 py-2 text-xs font-semibold text-[#c7f17b] hover:bg-[#16834a] hover:text-white disabled:opacity-50"
          >
            <Crosshair className="size-3.5" />
            {gpsBusy ? (hi ? 'लोकेशन...' : 'Locating...') : hi ? 'मेरी लोकेशन लें' : 'Capture my location'}
          </button>
        )}

        {(mode === 'MANUAL' || mode === 'SEARCH') && (
          <>
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.current.length === 0}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[#103c2d]/15 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#103c2d] hover:bg-[#f5f7f2] disabled:opacity-40"
            >
              <Undo2 className="size-3.5" />
              {hi ? 'पीछे' : 'Undo'}
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.current.length === 0}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[#103c2d]/15 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#103c2d] hover:bg-[#f5f7f2] disabled:opacity-40"
            >
              <Redo2 className="size-3.5" />
              {hi ? 'आगे' : 'Redo'}
            </button>
            <button
              type="button"
              onClick={() => setRemoveMode((v) => !v)}
              disabled={displayPoints.length < 4}
              className={`inline-flex min-h-[34px] items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-medium transition-colors disabled:opacity-40 ${
                removeMode
                  ? 'bg-red-600 text-white'
                  : 'border border-[#103c2d]/15 bg-white text-[#103c2d] hover:bg-[#f5f7f2]'
              }`}
            >
              <X className="size-3.5" />
              {hi ? 'कोना हटाएँ' : 'Remove corner'}
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[#103c2d]/15 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#103c2d] hover:bg-[#f5f7f2]"
            >
              <Trash2 className="size-3.5" />
              {hi ? 'साफ़' : 'Clear'}
            </button>
            <button
              type="button"
              onClick={handleFit}
              disabled={displayPoints.length === 0}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[#103c2d]/15 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#103c2d] hover:bg-[#f5f7f2] disabled:opacity-40"
            >
              <Move className="size-3.5" />
              {hi ? 'फिट' : 'Fit'}
            </button>
            <button
              type="button"
              data-testid="boundary-finish-btn"
              onClick={handleFinish}
              disabled={displayPoints.length < 3 || !validity.valid}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-[#103c2d] px-3 py-1.5 text-[11px] font-bold text-[#c7f17b] hover:bg-[#16834a] hover:text-white disabled:opacity-45"
            >
              <Check className="size-3.5" />
              {hi ? `सीमा पूरी (${displayPoints.length})` : `Finish (${displayPoints.length})`}
            </button>
          </>
        )}

        {mode === 'RECTANGLE' && (
          <>
            <span className="text-[11px] font-semibold text-[#103c2d]">
              {hi ? 'पीले कोनों को खींचें • हरे हैंडल आयत मोड़ें' : 'Drag yellow corners • blue handles resize sides'}
            </span>
            <button
              type="button"
              data-testid="boundary-rect-to-polygon"
              onClick={() => {
                pushHistory();
                setPoints(displayPoints.map((p) => ({ ...p })));
                setSource('MANUAL_DRAWN');
                setMode('MANUAL');
                setStatusMsg(hi ? 'आयत को संपादन योग्य बहुभुज में बदल दिया।' : 'Rectangle converted to an editable polygon.');
              }}
              className="ml-auto inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-[#103c2d] px-3 py-1.5 text-[11px] font-bold text-[#c7f17b] hover:bg-[#16834a] hover:text-white"
            >
              <PenTool className="size-3.5" />
              {hi ? 'बहुभुज में बदलें' : 'Convert to polygon'}
            </button>
          </>
        )}

        {mode === 'WALK' && (
          <>
            <span className="text-[11px] font-semibold text-[#103c2d]">
              {hi ? `${walkSamples.length} बिंदु रिकॉर्ड` : `${walkSamples.length} points recorded`}
            </span>
            <button
              type="button"
              onClick={() => (walking ? stopWalk() : startWalk())}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[#103c2d]/15 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#103c2d] hover:bg-[#f5f7f2]"
            >
              {walking ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
              {walking ? (hi ? 'रोकें' : 'Pause') : hi ? 'जारी रखें' : 'Resume'}
            </button>
            <button
              type="button"
              data-testid="boundary-walk-close"
              onClick={closeWalk}
              disabled={walkSamples.length < 3}
              className="ml-auto inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-[#103c2d] px-3 py-1.5 text-[11px] font-bold text-[#c7f17b] hover:bg-[#16834a] hover:text-white disabled:opacity-45"
            >
              <Check className="size-3.5" />
              {hi ? 'खेत बंद करें' : 'Close field'}
            </button>
          </>
        )}

        {mode === 'SEARCH' && (
          <>
            <div className="relative min-w-[190px] flex-1">
              <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[#111a15]/45" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={hi ? 'गाँव / ज़िला खोजें...' : 'Search village / district...'}
                className="w-full rounded-xl border border-[#103c2d]/15 bg-white py-1.5 pl-8 pr-3 text-xs focus:outline-none focus:ring-2 focus:ring-[#16834a]"
              />
            </div>
            <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-xl border border-[#103c2d]/15 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#103c2d] hover:bg-[#f5f7f2]">
              <Upload className="size-3.5" />
              {hi ? 'GeoJSON/KML' : 'GeoJSON/KML'}
              <input
                type="file"
                accept=".geojson,.json,.kml"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleImportFile(f);
                  e.target.value = '';
                }}
              />
            </label>
          </>
        )}
      </div>

      {(villageMatches.length > 0 || searchHits.length > 0) && mode === 'SEARCH' && (
        <div className="flex flex-wrap gap-1.5 border-b border-[#103c2d]/10 bg-white px-3 py-2">
          {villageMatches.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => {
                setCenter({ lat: v.lat, lng: v.lng });
                setGeoInfo({ state: v.state, district: v.district, village: v.village });
                mapRef.current?.setView([v.lat, v.lng], 16, { animate: true });
                setSearchQuery('');
                setSearchHits([]);
                setMode('MANUAL');
                setStatusMsg(
                  hi
                    ? 'मानचित्र इस स्थान पर पहुँचा। अब खेत की सीमा बनाएँ।'
                    : 'Map moved to this location. Now draw your field boundary.'
                );
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#103c2d]/15 bg-[#f5f7f2] px-2.5 py-1 text-xs font-medium text-[#103c2d] hover:bg-[#c7f17b]/40"
            >
              <MapPin className="size-3 text-[#16834a]" />
              {v.village}, {v.district}
            </button>
          ))}
          {searchHits.map((hit, idx) => (
            <button
              key={`hit-${hit.lat}-${hit.lng}-${idx}`}
              type="button"
              onClick={() => {
                setCenter({ lat: hit.lat, lng: hit.lng });
                setGeoInfo({ state: hit.state, district: hit.district, village: hit.village });
                mapRef.current?.setView([hit.lat, hit.lng], 16, { animate: true });
                setSearchQuery('');
                setSearchHits([]);
                setMode('MANUAL');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#16834a]/30 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-[#103c2d] hover:bg-[#c7f17b]/40"
            >
              <MapPin className="size-3 text-[#16834a]" />
              <span className="max-w-[220px] truncate">
                {hit.village}
                {hit.district ? `, ${hit.district}` : ''}
              </span>
            </button>
          ))}
        </div>
      )}

      {statusMsg && (
        <div className="border-b border-emerald-200 bg-emerald-50 px-3.5 py-2 text-[11px] font-medium text-emerald-900">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="border-b border-red-200 bg-red-50 px-3.5 py-2 text-[11px] font-medium text-red-800">
          {errorMsg}
        </div>
      )}
      {hasShape && !validity.valid && (
        <div className="border-b border-amber-200 bg-amber-50 px-3.5 py-2 text-[11px] font-medium text-amber-900">
          {hi ? validity.reasonHi : validity.reasonEn}
        </div>
      )}
      {importError && (
        <div className="border-b border-red-200 bg-red-50 px-3.5 py-2 text-[11px] font-medium text-red-800">
          {importError}
        </div>
      )}

      <div
        ref={mapContainerRef}
        data-testid="land-boundary-editor-map"
        className={`h-[340px] w-full bg-[#e9efe9] ${mode === 'MANUAL' || mode === 'SEARCH' || mode === 'RECTANGLE' ? 'cursor-crosshair' : ''}`}
      />

      {/* Phase 5 — live measurement panel */}
      <div className="border-t border-[#103c2d]/10 bg-white px-3 py-2.5">
        <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4">
          <Measure label={hi ? 'क्षेत्र (हेक्टेयर)' : 'Area (ha)'} value={hasShape ? String(areaHa) : '—'} />
          <Measure label={hi ? 'क्षेत्र (एकड़)' : 'Area (acres)'} value={hasShape ? String(areaAcres) : '—'} />
          <Measure
            label={hi ? 'क्षेत्र (वर्ग मी)' : 'Area (m²)'}
            value={hasShape ? areaM2.toLocaleString('en-IN') : '—'}
          />
          <Measure label={hi ? 'परिमाप (मी)' : 'Perimeter (m)'} value={hasShape ? String(perimeterM) : '—'} />
          <Measure label={hi ? 'कोने' : 'Corners'} value={String(displayPoints.length)} />
          <Measure
            label="Centroid"
            value={
              displayPoints.length
                ? `${measurementCenter.lat.toFixed(5)}, ${measurementCenter.lng.toFixed(5)}`
                : '—'
            }
          />
          {localUnits && (
            <Measure
              label={hi ? 'देसी मात्रक (बिहार)' : 'Local units (Bihar)'}
              value={`${localUnits.decimal.toFixed(2)} डिसमिल · ${localUnits.katha.toFixed(2)} कट्ठा · ${localUnits.bigha.toFixed(3)} बीघा`}
            />
          )}
          {gpsPoint && (
            <Measure label={hi ? 'GPS शुद्धता' : 'GPS accuracy'} value={`±${Math.round(gpsPoint.accuracyM)} m`} />
          )}
        </div>
      </div>

      {/* Advanced transform panel */}
      {(mode === 'MANUAL' || mode === 'SEARCH' || mode === 'RECTANGLE') && (
        <div className="space-y-2.5 border-t border-[#103c2d]/10 bg-[#f5f7f2] px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex min-w-[210px] flex-1 items-center gap-2 text-[11px] font-semibold text-[#103c2d]">
              <RotateCw className="size-3.5" />
              {hi ? 'घुमाएँ' : 'Rotate'}
              <input
                type="range"
                min={0}
                max={359}
                value={rotationDeg}
                onChange={(e) => handleRotate(Number(e.target.value))}
                disabled={!hasShape}
                className="flex-1 accent-[#16834a]"
              />
              <span className="kr-num w-9 text-right">{rotationDeg}°</span>
            </label>
            {mode !== 'RECTANGLE' && (
              <label className="flex min-w-[210px] flex-1 items-center gap-2 text-[11px] font-semibold text-[#103c2d]">
                <Ruler className="size-3.5" />
                {hi ? 'आकार' : 'Scale'}
                <input
                  type="range"
                  min={20}
                  max={300}
                  value={scalePct}
                  onChange={(e) => handleScale(Number(e.target.value))}
                  disabled={!hasShape}
                  className="flex-1 accent-[#16834a]"
                />
                <span className="kr-num w-10 text-right">{scalePct}%</span>
              </label>
            )}
          </div>

          {mode === 'RECTANGLE' && (
            <div className="flex flex-wrap items-end gap-2">
              <NumberField
                label={hi ? 'चौड़ाई (मी)' : 'Width (m)'}
                value={rect.widthM}
                onChange={(v) => setRect((r) => ({ ...r, widthM: Math.max(2, v) }))}
              />
              <NumberField
                label={hi ? 'लंबाई (मी)' : 'Height (m)'}
                value={rect.heightM}
                onChange={(v) => setRect((r) => ({ ...r, heightM: Math.max(2, v) }))}
              />
              <button
                type="button"
                onClick={() => {
                  setRect({ widthM: 150, heightM: 130, rotationDeg: 0 });
                  setRotationDeg(0);
                  lastRotateRef.current = 0;
                }}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[#103c2d]/15 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#103c2d] hover:bg-white/60"
              >
                {hi ? 'रीसेट' : 'Reset'}
              </button>
            </div>
          )}

          {mode === 'SEARCH' && (
            <p className="text-[11px] text-[#111a15]/70">
              {hi ? 'आधिकारिक भू-अभिलेख पोर्टल: ' : 'Official land-records portal: '}
              <a
                href={portal.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#16834a] underline"
              >
                {hi ? portal.portalNameHi : portal.portalNameEn}
              </a>
              {' · '}
              <a
                href={portal.bhunakshaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#16834a] underline"
              >
                Bhu-Naksha
              </a>
            </p>
          )}
        </div>
      )}
    </div>
  );
};

const Measure: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="min-w-0">
    <span className="block text-[10px] font-bold uppercase tracking-wide text-[#111a15]/55">
      {label}
    </span>
    <span className="kr-num mt-0.5 block truncate text-xs font-semibold text-[#103c2d]">{value}</span>
  </div>
);

const NumberField: React.FC<{ label: string; value: number; onChange: (v: number) => void }> = ({
  label,
  value,
  onChange,
}) => (
  <label className="block min-w-[110px]">
    <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[#111a15]/55">
      {label}
    </span>
    <input
      type="number"
      value={Math.round(value)}
      min={2}
      onChange={(e) => onChange(Number(e.target.value) || 0)}
      className="w-full rounded-xl border border-[#103c2d]/15 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#16834a]"
    />
  </label>
);

/** Parses a GeoJSON / KML file's first polygon ring into an ordered lat/lng list. */
export function parseGeometryFile(text: string): LatLngPoint[] | null {
  const trimmed = text.trim();

  // GeoJSON
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const json = JSON.parse(trimmed) as unknown;
      const ring = extractGeoJsonRing(json);
      if (ring) return ring;
    } catch {
      /* fall through to KML */
    }
  }

  // KML
  const coordMatch = /<coordinates>([\s\S]*?)<\/coordinates>/i.exec(trimmed);
  if (coordMatch) {
    const pairs = coordMatch[1]
      .trim()
      .split(/\s+/)
      .map((token) => token.split(',').map(Number))
      .filter((nums) => nums.length >= 2 && Number.isFinite(nums[0]) && Number.isFinite(nums[1]))
      .map((nums) => ({ lat: Number(nums[1].toFixed(6)), lng: Number(nums[0].toFixed(6)) }));
    if (pairs.length >= 3) {
      // Drop duplicated closing vertex
      if (
        pairs.length > 3 &&
        pairs[0].lat === pairs[pairs.length - 1].lat &&
        pairs[0].lng === pairs[pairs.length - 1].lng
      ) {
        pairs.pop();
      }
      return pairs;
    }
  }

  return null;
}

function extractGeoJsonRing(node: unknown): LatLngPoint[] | null {
  if (!node || typeof node !== 'object') return null;
  const obj = node as Record<string, unknown>;
  if (obj.type === 'Feature') return extractGeoJsonRing(obj.geometry);
  if (obj.type === 'FeatureCollection' && Array.isArray(obj.features)) {
    for (const f of obj.features) {
      const ring = extractGeoJsonRing(f);
      if (ring) return ring;
    }
    return null;
  }
  if (obj.type === 'Polygon' && Array.isArray(obj.coordinates)) {
    const outer = obj.coordinates[0];
    return toRing(outer);
  }
  if (obj.type === 'MultiPolygon' && Array.isArray(obj.coordinates)) {
    for (const poly of obj.coordinates as unknown[]) {
      if (Array.isArray(poly)) {
        const ring = toRing((poly as unknown[])[0]);
        if (ring) return ring;
      }
    }
  }
  return null;
}

function toRing(coords: unknown): LatLngPoint[] | null {
  if (!Array.isArray(coords)) return null;
  const ring: LatLngPoint[] = [];
  for (const pair of coords as unknown[]) {
    if (Array.isArray(pair) && pair.length >= 2) {
      const lng = Number(pair[0]);
      const lat = Number(pair[1]);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        ring.push({ lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) });
      }
    }
  }
  if (ring.length > 3) {
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first.lat === last.lat && first.lng === last.lng) ring.pop();
  }
  return ring.length >= 3 ? ring : null;
}

/** Re-exported for callers that need the self-intersection check directly. */
export { hasSelfIntersection };
