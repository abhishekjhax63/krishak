export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface VillagePreset {
  id: string;
  state: string;
  district: string;
  village: string;
  lat: number;
  lng: number;
  primaryCrops: string[];
}

export const INDIAN_VILLAGE_PRESETS: VillagePreset[] = [
  {
    id: 'br-pat-bihta',
    state: 'Bihar',
    district: 'Patna',
    village: 'Bihta',
    lat: 25.5542,
    lng: 84.8726,
    primaryCrops: ['Paddy (Rice)', 'Wheat', 'Maize'],
  },
  {
    id: 'br-nal-rajgir',
    state: 'Bihar',
    district: 'Nalanda',
    village: 'Silao',
    lat: 25.0882,
    lng: 85.4241,
    primaryCrops: ['Paddy (Rice)', 'Potato', 'Lentil'],
  },
  {
    id: 'br-dar-benipur',
    state: 'Bihar',
    district: 'Darbhanga',
    village: 'Benipur',
    lat: 26.0593,
    lng: 86.1355,
    primaryCrops: ['Paddy (Rice)', 'Makhana', 'Wheat'],
  },
  {
    id: 'br-sup-nirmali',
    state: 'Bihar',
    district: 'Supaul',
    village: 'Nirmali',
    lat: 26.3186,
    lng: 86.5882,
    primaryCrops: ['Paddy (Rice)', 'Maize', 'Jute'],
  },
  {
    id: 'pb-ldh-jagraon',
    state: 'Punjab',
    district: 'Ludhiana',
    village: 'Jagraon',
    lat: 30.7885,
    lng: 75.4732,
    primaryCrops: ['Wheat', 'Paddy (Rice)', 'Cotton'],
  },
  {
    id: 'mh-nsk-niphad',
    state: 'Maharashtra',
    district: 'Nashik',
    village: 'Niphad',
    lat: 20.0759,
    lng: 74.1112,
    primaryCrops: ['Onion', 'Grapes', 'Soybean'],
  },
  {
    id: 'mp-shr-sehore',
    state: 'Madhya Pradesh',
    district: 'Sehore',
    village: 'Ashta',
    lat: 23.0205,
    lng: 76.7204,
    primaryCrops: ['Soybean', 'Wheat', 'Gram'],
  },
  {
    id: 'up-vns-pindra',
    state: 'Uttar Pradesh',
    district: 'Varanasi',
    village: 'Pindra',
    lat: 25.4484,
    lng: 82.8473,
    primaryCrops: ['Wheat', 'Paddy (Rice)', 'Sugarcane'],
  },
  {
    id: 'ka-mnd-maddur',
    state: 'Karnataka',
    district: 'Mandya',
    village: 'Maddur',
    lat: 12.5844,
    lng: 77.0439,
    primaryCrops: ['Sugarcane', 'Paddy (Rice)', 'Ragi'],
  },
  {
    id: 'od-ctc-athagarh',
    state: 'Odisha',
    district: 'Cuttack',
    village: 'Athagarh',
    lat: 20.5262,
    lng: 85.6238,
    primaryCrops: ['Paddy (Rice)', 'Black Gram', 'Mustard'],
  },
];

const EARTH_RADIUS_M = 6378137;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export const SQM_PER_HECTARE = 10000;
export const SQM_PER_ACRE = 4046.8564224;

/** Rounds a coordinate to 6 decimals (~0.11 m at the equator). */
function r6(value: number): number {
  return Number(value.toFixed(6));
}

/**
 * Polygon area in square metres, computed with the Shoelace formula on an
 * equirectangular local tangent plane around the centroid. Accurate for
 * agricultural field sizes (< 5000 ha) and used as the base for every other
 * unit so hectares/acres never drift apart.
 */
export function polygonAreaSquareMeters(points: LatLngPoint[]): number {
  if (points.length < 3) return 0;

  const avgLat = points.reduce((sum, p) => sum + p.lat, 0) / points.length;
  const cosLat = Math.cos(toRadians(avgLat));

  let areaM2 = 0;
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    const x1 = toRadians(p1.lng) * EARTH_RADIUS_M * cosLat;
    const y1 = toRadians(p1.lat) * EARTH_RADIUS_M;
    const x2 = toRadians(p2.lng) * EARTH_RADIUS_M * cosLat;
    const y2 = toRadians(p2.lat) * EARTH_RADIUS_M;
    areaM2 += x1 * y2 - x2 * y1;
  }

  return Math.abs(areaM2) / 2;
}

/**
 * Calculates approximate spherical polygon area in hectares using the
 * Shoelace formula on an equirectangular local tangent plane around the centroid,
 * accurate for agricultural field sizes (< 5000 ha).
 */
export function calculatePolygonAreaHectares(points: LatLngPoint[]): number {
  const hectares = polygonAreaSquareMeters(points) / SQM_PER_HECTARE;
  return Number(hectares.toFixed(2));
}

/** Polygon area in acres (1 acre = 4046.8564224 m²). */
export function calculatePolygonAreaAcres(points: LatLngPoint[]): number {
  const acres = polygonAreaSquareMeters(points) / SQM_PER_ACRE;
  return Number(acres.toFixed(2));
}

/** Great-circle distance in metres between two coordinates. */
export function haversineMeters(a: LatLngPoint, b: LatLngPoint): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Closed-ring perimeter in metres — the sum of the great-circle lengths of
 * every boundary edge. Used for the live measurement panel (Phase 5).
 */
export function calculatePolygonPerimeterM(points: LatLngPoint[]): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < points.length; i += 1) {
    total += haversineMeters(points[i], points[(i + 1) % points.length]);
  }
  return Number(total.toFixed(1));
}

export interface PolygonBounds {
  minLat: number;
  minLng: number;
  maxLat: number;
  maxLng: number;
}

export function polygonBounds(points: LatLngPoint[]): PolygonBounds {
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  return {
    minLat: Math.min(...lats),
    minLng: Math.min(...lngs),
    maxLat: Math.max(...lats),
    maxLng: Math.max(...lngs),
  };
}

/** Shifts every vertex by a lat/lng delta (used for drag-move of the whole shape). */
export function translatePolygon(points: LatLngPoint[], dLat: number, dLng: number): LatLngPoint[] {
  return points.map((p) => ({ lat: r6(p.lat + dLat), lng: r6(p.lng + dLng) }));
}

/** Uniformly scales a polygon about a pivot (used for the resize handle). */
export function scalePolygon(points: LatLngPoint[], pivot: LatLngPoint, factor: number): LatLngPoint[] {
  const f = Math.max(0.02, factor);
  return points.map((p) => ({
    lat: r6(pivot.lat + (p.lat - pivot.lat) * f),
    lng: r6(pivot.lng + (p.lng - pivot.lng) * f),
  }));
}

/**
 * Rotates a polygon about a pivot by `angleDeg` (clockwise). The rotation is
 * applied on the same local tangent plane the area math uses, so a rotated
 * shape keeps its true land area.
 */
export function rotatePolygon(points: LatLngPoint[], pivot: LatLngPoint, angleDeg: number): LatLngPoint[] {
  const rad = toRadians(angleDeg);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cosLat = Math.cos(toRadians(pivot.lat));
  return points.map((p) => {
    const x = (p.lng - pivot.lng) * cosLat;
    const y = p.lat - pivot.lat;
    const xr = x * cos - y * sin;
    const yr = x * sin + y * cos;
    return { lat: r6(pivot.lat + yr), lng: r6(pivot.lng + xr / cosLat) };
  });
}

/**
 * Builds a 4-corner rectangle of an exact width×height (metres) centred on a
 * point and optionally rotated — the backbone of the Adjustable Rectangle mode.
 * Dimensions are metric, so map zoom never changes the real land area.
 */
export function rectanglePolygon(
  centerLat: number,
  centerLng: number,
  widthM: number,
  heightM: number,
  rotationDeg = 0
): LatLngPoint[] {
  const halfW = Math.max(1, widthM) / 2;
  const halfH = Math.max(1, heightM) / 2;
  const dLat = (halfH / EARTH_RADIUS_M) * (180 / Math.PI);
  const dLng = (halfW / (EARTH_RADIUS_M * Math.cos(toRadians(centerLat)))) * (180 / Math.PI);
  const corners: LatLngPoint[] = [
    { lat: centerLat + dLat, lng: centerLng - dLng },
    { lat: centerLat + dLat, lng: centerLng + dLng },
    { lat: centerLat - dLat, lng: centerLng + dLng },
    { lat: centerLat - dLat, lng: centerLng - dLng },
  ].map((p) => ({ lat: r6(p.lat), lng: r6(p.lng) }));
  return rotationDeg ? rotatePolygon(corners, { lat: centerLat, lng: centerLng }, rotationDeg) : corners;
}

export function calculatePolygonCentroid(points: LatLngPoint[]): LatLngPoint {
  if (points.length === 0) return { lat: 25.5542, lng: 84.8726 };
  const lat = points.reduce((s, p) => s + p.lat, 0) / points.length;
  const lng = points.reduce((s, p) => s + p.lng, 0) / points.length;
  return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
}

export function createDefaultRectangleAroundPoint(
  centerLat: number,
  centerLng: number,
  areaHectares = 2.0
): LatLngPoint[] {
  const sideMeters = Math.sqrt(Math.max(0.25, areaHectares) * 10000);
  const halfLat = (sideMeters / 2 / EARTH_RADIUS_M) * (180 / Math.PI);
  const halfLng =
    (sideMeters / 2 / (EARTH_RADIUS_M * Math.cos(toRadians(centerLat)))) * (180 / Math.PI);

  return [
    { lat: Number((centerLat + halfLat).toFixed(6)), lng: Number((centerLng - halfLng).toFixed(6)) },
    { lat: Number((centerLat + halfLat).toFixed(6)), lng: Number((centerLng + halfLng).toFixed(6)) },
    { lat: Number((centerLat - halfLat).toFixed(6)), lng: Number((centerLng + halfLng).toFixed(6)) },
    { lat: Number((centerLat - halfLat).toFixed(6)), lng: Number((centerLng - halfLng).toFixed(6)) },
  ];
}

export function isValidCoordinates(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function searchVillagePresets(query: string): VillagePreset[] {
  const q = query.trim().toLowerCase();
  if (!q) return INDIAN_VILLAGE_PRESETS;
  return INDIAN_VILLAGE_PRESETS.filter(
    (v) =>
      v.village.toLowerCase().includes(q) ||
      v.district.toLowerCase().includes(q) ||
      v.state.toLowerCase().includes(q)
  );
}
