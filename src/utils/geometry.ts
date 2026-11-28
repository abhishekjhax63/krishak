/**
 * KRISHAK — Geometry & Geospatial utilities
 *
 * Pure, dependency-free planar geometry helpers used by the geospatial risk
 * intersection engine (Phase 7). All area math runs on an equirectangular local
 * tangent plane, which is accurate for agricultural field / district scales.
 *
 * NOTE: This is the Firestore-based equivalent of the PostGIS operations
 * ST_Intersects / ST_Intersection / ST_Area / ST_DWithin described in the spec.
 * Every result produced here is explicitly *approximate* for weather-derived
 * data and is labelled as such by callers.
 */

import { calculatePolygonAreaHectares, type LatLngPoint } from './geo';

const EARTH_RADIUS_M = 6378137;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export interface BBox {
  minLat: number;
  minLng: number;
  maxLat: number;
  maxLng: number;
}

export interface PlanarPoint {
  x: number;
  y: number;
}

/** Projects a lat/lng to a local metric plane (metres) around a reference latitude. */
export function projectToPlane(point: LatLngPoint, refLat: number): PlanarPoint {
  const cosLat = Math.cos(toRadians(refLat));
  return {
    x: toRadians(point.lng) * EARTH_RADIUS_M * cosLat,
    y: toRadians(point.lat) * EARTH_RADIUS_M,
  };
}

export function polygonBBox(points: LatLngPoint[]): BBox {
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  return {
    minLat: Math.min(...lats),
    minLng: Math.min(...lngs),
    maxLat: Math.max(...lats),
    maxLng: Math.max(...lngs),
  };
}

export function bboxIntersects(a: BBox, b: BBox): boolean {
  return !(a.maxLat < b.minLat || a.minLat > b.maxLat || a.maxLng < b.minLng || a.minLng > b.maxLng);
}

export function bboxContainsPoint(b: BBox, point: LatLngPoint): boolean {
  return (
    point.lat >= b.minLat && point.lat <= b.maxLat && point.lng >= b.minLng && point.lng <= b.maxLng
  );
}

/** Ray-casting point-in-polygon test. Ring must be an ordered, unclosed ring. */
export function pointInPolygon(point: LatLngPoint, ring: LatLngPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].lng;
    const yi = ring[i].lat;
    const xj = ring[j].lng;
    const yj = ring[j].lat;
    const intersect =
      yi > point.lat !== yj > point.lat &&
      point.lng < ((xj - xi) * (point.lat - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** 2-D cross product of (a-o) x (b-o) using lng as x and lat as y. */
function cross(o: LatLngPoint, a: LatLngPoint, b: LatLngPoint): number {
  return (a.lng - o.lng) * (b.lat - o.lat) - (a.lat - o.lat) * (b.lng - o.lng);
}

/** Signed polygon area (positive = counter-clockwise when x=lng, y=lat). */
function signedArea(ring: LatLngPoint[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    sum += a.lng * b.lat - b.lng * a.lat;
  }
  return sum / 2;
}

/** Andrew monotone chain convex hull. Used to build guaranteed-convex hazard zones. */
export function convexHull(points: LatLngPoint[]): LatLngPoint[] {
  if (points.length < 3) return [...points];
  const sorted = [...points].sort((a, b) => (a.lng === b.lng ? a.lat - b.lat : a.lng - b.lng));

  const lower: LatLngPoint[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: LatLngPoint[] = [];
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return dedupeRing(lower.concat(upper));
}

function dedupeRing(ring: LatLngPoint[]): LatLngPoint[] {
  const out: LatLngPoint[] = [];
  for (const p of ring) {
    const last = out[out.length - 1];
    if (!last || Math.abs(last.lat - p.lat) > 1e-9 || Math.abs(last.lng - p.lng) > 1e-9) {
      out.push(p);
    }
  }
  if (out.length > 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.abs(first.lat - last.lat) < 1e-9 && Math.abs(first.lng - last.lng) < 1e-9) {
      out.pop();
    }
  }
  return out;
}

/**
 * Sutherland–Hodgman clipping of `subject` against a CONVEX `clip` ring.
 * Handles concave subject polygons. Returns the clipped ring (may be empty).
 */
export function clipPolygonConvex(subject: LatLngPoint[], clipInput: LatLngPoint[]): LatLngPoint[] {
  if (subject.length < 3 || clipInput.length < 3) return [];
  // Normalise the convex clip ring to counter-clockwise so "inside" = left of edge.
  const clip = signedArea(clipInput) < 0 ? [...clipInput].reverse() : clipInput;
  let output = [...subject];

  for (let i = 0; i < clip.length; i += 1) {
    if (output.length === 0) return [];
    const a = clip[i];
    const b = clip[(i + 1) % clip.length];
    const input = output;
    output = [];

    const isInside = (p: LatLngPoint): boolean => cross(a, b, p) >= 0;

    for (let j = 0; j < input.length; j += 1) {
      const current = input[j];
      const previous = input[(j + input.length - 1) % input.length];
      const currentInside = isInside(current);
      const previousInside = isInside(previous);

      if (currentInside) {
        if (!previousInside) output.push(lineIntersection(previous, current, a, b));
        output.push(current);
      } else if (previousInside) {
        output.push(lineIntersection(previous, current, a, b));
      }
    }
  }
  return dedupeRing(output);
}

/** Intersection point of segment p1→p2 with the infinite line a→b (planar). */
function lineIntersection(p1: LatLngPoint, p2: LatLngPoint, a: LatLngPoint, b: LatLngPoint): LatLngPoint {
  const refLat = (p1.lat + p2.lat + a.lat + b.lat) / 4;
  const P1 = projectToPlane(p1, refLat);
  const P2 = projectToPlane(p2, refLat);
  const A = projectToPlane(a, refLat);
  const B = projectToPlane(b, refLat);

  const d1x = P2.x - P1.x;
  const d1y = P2.y - P1.y;
  const d2x = B.x - A.x;
  const d2y = B.y - A.y;
  const denom = d1x * d2y - d1y * d2x;

  if (Math.abs(denom) < 1e-12) {
    return { lat: p2.lat, lng: p2.lng };
  }
  const t = ((A.x - P1.x) * d2y - (A.y - P1.y) * d2x) / denom;
  const ix = P1.x + t * d1x;
  const iy = P1.y + t * d1y;

  const cosLat = Math.cos(toRadians(refLat));
  return {
    lat: Number(((iy / EARTH_RADIUS_M) * (180 / Math.PI)).toFixed(7)),
    lng: Number(((ix / (EARTH_RADIUS_M * cosLat)) * (180 / Math.PI)).toFixed(7)),
  };
}

export interface PolygonOverlapResult {
  intersects: boolean;
  overlapAreaHa: number;
  overlapPercent: number;
}

/**
 * Approximate polygon∩polygon overlap area (hectares) and overlap percentage
 * relative to the `subject` (farm) polygon. `clip` should be convex.
 */
export function polygonOverlap(subject: LatLngPoint[], clip: LatLngPoint[]): PolygonOverlapResult {
  const farmAreaHa = calculatePolygonAreaHectares(subject);
  if (farmAreaHa <= 0 || subject.length < 3 || clip.length < 3) {
    return { intersects: false, overlapAreaHa: 0, overlapPercent: 0 };
  }
  if (!bboxIntersects(polygonBBox(subject), polygonBBox(clip))) {
    return { intersects: false, overlapAreaHa: 0, overlapPercent: 0 };
  }
  const clipped = clipPolygonConvex(subject, clip);
  const overlapAreaHa = clipped.length < 3 ? 0 : calculatePolygonAreaHectares(clipped);
  const overlapPercent = Number(((overlapAreaHa / farmAreaHa) * 100).toFixed(1));
  return {
    intersects: overlapAreaHa > 0,
    overlapAreaHa: Number(overlapAreaHa.toFixed(3)),
    overlapPercent: Math.min(100, overlapPercent),
  };
}

function segmentIntersect(a: LatLngPoint, b: LatLngPoint, c: LatLngPoint, d: LatLngPoint): boolean {
  const refLat = (a.lat + b.lat + c.lat + d.lat) / 4;
  const A = projectToPlane(a, refLat);
  const B = projectToPlane(b, refLat);
  const C = projectToPlane(c, refLat);
  const D = projectToPlane(d, refLat);
  const ccw = (p: PlanarPoint, q: PlanarPoint, r: PlanarPoint): boolean =>
    (r.y - p.y) * (q.x - p.x) > (q.y - p.y) * (r.x - p.x);
  return ccw(A, C, D) !== ccw(B, C, D) && ccw(A, B, C) !== ccw(A, B, D);
}

/** Detects self-intersecting (invalid) polygon rings such as bow-ties. */
export function hasSelfIntersection(ring: LatLngPoint[]): boolean {
  const n = ring.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    for (let j = i + 1; j < n; j += 1) {
      // Skip adjacent edges (shared vertex)
      if (j === i || (j + 1) % n === i || (i + 1) % n === j) continue;
      const c = ring[j];
      const d = ring[(j + 1) % n];
      if (segmentIntersect(a, b, c, d)) return true;
    }
  }
  return false;
}

export interface PolygonValidation {
  valid: boolean;
  reasonEn: string;
  reasonHi: string;
}

/** Validates a drawn farm boundary (Phase 6) before persistence. */
export function validateBoundary(ring: LatLngPoint[]): PolygonValidation {
  const cleaned = dedupeRing(ring);
  if (cleaned.length < 3) {
    return {
      valid: false,
      reasonEn: 'A boundary needs at least 3 distinct corner points.',
      reasonHi: 'सीमा बनाने के लिए कम से कम 3 अलग कोने चाहिए।',
    };
  }
  if (hasSelfIntersection(cleaned)) {
    return {
      valid: false,
      reasonEn: 'The boundary crosses itself. Please redraw without overlapping edges.',
      reasonHi: 'सीमा स्वयं को काट रही है। कृपया बिना किनारे मिलाए दोबारा बनाएँ।',
    };
  }
  const areaHa = calculatePolygonAreaHectares(cleaned);
  if (areaHa <= 0.005) {
    return {
      valid: false,
      reasonEn: 'The marked area is too small to be a valid field (min ~0.005 ha).',
      reasonHi: 'चिह्नित क्षेत्र बहुत छोटा है (न्यूनतम ~0.005 हेक्टेयर)।',
    };
  }
  if (areaHa > 5000) {
    return {
      valid: false,
      reasonEn: 'The marked area is unrealistically large (> 5000 ha) for one field.',
      reasonHi: 'चिह्नित क्षेत्र असामान्य रूप से बड़ा है (> 5000 हेक्टेयर)।',
    };
  }
  return { valid: true, reasonEn: '', reasonHi: '' };
}

export function normalizeRing(ring: LatLngPoint[]): LatLngPoint[] {
  return dedupeRing(ring);
}

/** Great-circle distance in metres between two coordinates. */
export function haversineDistanceM(a: LatLngPoint, b: LatLngPoint): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Moves a coordinate by `distanceM` metres along `bearingDeg` (0 = north). */
export function destinationPoint(
  origin: LatLngPoint,
  bearingDeg: number,
  distanceM: number
): LatLngPoint {
  const bearing = toRadians(bearingDeg);
  const lat1 = toRadians(origin.lat);
  const lng1 = toRadians(origin.lng);
  const angular = distanceM / EARTH_RADIUS_M;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(bearing)
  );
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(bearing) * Math.sin(angular) * Math.cos(lat1),
      Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2)
    );
  return {
    lat: Number(((lat2 * 180) / Math.PI).toFixed(6)),
    lng: Number(((lng2 * 180) / Math.PI).toFixed(6)),
  };
}

/** Builds a guaranteed-convex regular polygon approximating a circle (hazard zone). */
export function circlePolygon(
  center: LatLngPoint,
  radiusM: number,
  segments = 12
): LatLngPoint[] {
  const ring: LatLngPoint[] = [];
  for (let i = 0; i < segments; i += 1) {
    ring.push(destinationPoint(center, (360 / segments) * i, radiusM));
  }
  return ring;
}

export { calculatePolygonAreaHectares, calculatePolygonCentroid } from './geo';
