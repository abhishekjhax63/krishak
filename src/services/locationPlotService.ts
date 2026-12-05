import {
  calculatePolygonAreaHectares,
  type LatLngPoint,
} from '../utils/geo';
import type { OsmFarmlandPolygon, StateBhulekhPortal } from '../utils/bhulekhPortals';
import type { FarmRecord } from './demoData';

export interface ReverseGeocodeResult {
  provider: string;
  village: string;
  district: string;
  state: string;
  displayName: string;
}

export interface IndiaPlaceSearchResult {
  label: string;
  village: string;
  district: string;
  state: string;
  lat: number;
  lng: number;
}

import {
  parseBhulekhTextDeterministic,
  type BhulekhParsedRecord,
} from '../utils/bhulekhParser';

export type { BhulekhParsedRecord };

export interface LandParcelResolveResponse {
  resolvedLocation: {
    displayName: string;
    village: string;
    tehsil: string;
    district: string;
    state: string;
    villageLat: number;
    villageLng: number;
  };
  placement: {
    centerLat: number;
    centerLng: number;
    boundaryPoints: LatLngPoint[];
    matchedOsmPolygon: OsmFarmlandPolygon | null;
    placementSource: 'OSM_FARMLAND_POLYGON' | 'VILLAGE_FOCUS_MANUAL_REQUIRED';
  };
  osmFarmlandPolygons: OsmFarmlandPolygon[];
  terrain: {
    elevationMeters: number | null;
    currentTempC: number | null;
    humidityPct: number | null;
    soilTemp0cmC?: number | null;
    soilMoistureM3?: number | null;
  };
  officialBhulekhPortal: StateBhulekhPortal;
  sourcesUsed: string[];
  honestLimitationEn: string;
  honestLimitationHi: string;
}

export async function parseBhulekhSlip(params: {
  imageBase64?: string;
  mimeType?: string;
  text?: string;
  stateHint?: string;
  language?: 'en' | 'hi';
}): Promise<BhulekhParsedRecord> {
  try {
    const res = await fetch('/api/land/parse-bhulekh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await res.json()) as BhulekhParsedRecord & { error?: string };
    if (!res.ok) {
      if (params.text && params.text.trim().length >= 4) {
        return parseBhulekhTextDeterministic(params.text);
      }
      throw new Error(data.error || 'Unable to read Bhulekh document.');
    }
    return data;
  } catch (err) {
    if (params.text && params.text.trim().length >= 4) {
      return parseBhulekhTextDeterministic(params.text);
    }
    throw err instanceof Error ? err : new Error('Failed to parse Bhulekh record.');
  }
}

export async function resolveLandParcelByKhataKhesra(params: {
  village?: string;
  tehsil?: string;
  district?: string;
  state?: string;
  khata?: string;
  khesra?: string;
  areaHa?: number;
  lang?: 'en' | 'hi';
}): Promise<LandParcelResolveResponse> {
  const qs = new URLSearchParams();
  if (params.village) qs.set('village', params.village.trim());
  if (params.tehsil) qs.set('tehsil', params.tehsil.trim());
  if (params.district) qs.set('district', params.district.trim());
  if (params.state) qs.set('state', params.state.trim());
  if (params.khata) qs.set('khata', params.khata.trim());
  if (params.khesra) qs.set('khesra', params.khesra.trim());
  if (params.areaHa && params.areaHa > 0) qs.set('areaHa', String(params.areaHa));
  qs.set('lang', params.lang === 'hi' ? 'hi' : 'en');

  const res = await fetch(`/api/land/resolve-plot?${qs.toString()}`);
  const data = (await res.json()) as LandParcelResolveResponse & { error?: string };
  if (!res.ok) {
    throw new Error(
      data.error ||
        (params.lang === 'hi'
          ? 'इस स्थान पर ज़मीन की जानकारी नहीं मिल सकी। कृपया जिला व राज्य जांचें।'
          : 'Unable to locate this parcel. Please check Village, District, and State.')
    );
  }
  return data;
}

export interface BuildLivePlotParams {
  lat: number;
  lng: number;
  farmerName: string;
  ownerId: string;
  areaHectares?: number;
  boundaryPoints?: LatLngPoint[];
  tehsil?: string;
  khataNumber?: string;
  khesraNumber?: string;
  soilType?: string;
  geoInfo?: Partial<ReverseGeocodeResult> | null;
  existingFarm?: FarmRecord | null;
  language?: 'en' | 'hi';
}

export function buildLiveLocationFarmRecord({
  lat,
  lng,
  farmerName,
  ownerId,
  boundaryPoints,
  tehsil = '',
  khataNumber = '',
  khesraNumber = '',
  soilType = 'Alluvial Loam',
  geoInfo,
  existingFarm,
  language = 'en',
}: BuildLivePlotParams): FarmRecord {
  const cleanLat = Number(lat.toFixed(6));
  const cleanLng = Number(lng.toFixed(6));
  const cleanOwner = farmerName.trim() || 'KRISHAK Farmer';

  // Phase 1 — a GPS fix is a location, not a boundary. A rectangle is never
  // fabricated here; the farmer must supply the real (drawn / walked /
  // imported) boundary explicitly. Without it the area is honestly 0.
  const cleanBoundary =
    Array.isArray(boundaryPoints) && boundaryPoints.length >= 3 ? boundaryPoints : [];
  const computedArea = cleanBoundary.length >= 3 ? calculatePolygonAreaHectares(cleanBoundary) : 0;

  const village =
    geoInfo?.village?.trim() ||
    `GPS (${cleanLat.toFixed(4)}, ${cleanLng.toFixed(4)})`;
  const district =
    geoInfo?.district?.trim() || (language === 'hi' ? 'लाइव GPS क्षेत्र' : 'Live GPS Zone');
  const state = geoInfo?.state?.trim() || (language === 'hi' ? 'भारत' : 'India');

  const locationTag = geoInfo?.village?.trim() || geoInfo?.district?.trim() || '';
  const defaultPlotName =
    language === 'hi'
      ? locationTag
        ? `${cleanOwner} का ${locationTag} लाइव प्लॉट`
        : `${cleanOwner} का लाइव लोकेशन प्लॉट`
      : locationTag
        ? `${cleanOwner}'s ${locationTag} Live Plot`
        : `${cleanOwner}'s Live Location Plot`;

  const now = new Date().toISOString();

  return {
    id: existingFarm ? existingFarm.id : `farm-live-${Date.now()}`,
    ownerId: existingFarm?.ownerId || ownerId || 'demo-user',
    farmerName: cleanOwner,
    state,
    district,
    village,
    tehsil: tehsil || existingFarm?.tehsil || '',
    khataNumber: khataNumber || existingFarm?.khataNumber || '',
    khesraNumber: khesraNumber || existingFarm?.khesraNumber || '',
    soilType: soilType || existingFarm?.soilType || 'Alluvial Loam',
    farmName: defaultPlotName,
    cropType: existingFarm?.cropType || 'Wheat',
    plantingDate: existingFarm?.plantingDate || now.slice(0, 10),
    cropStage: existingFarm?.cropStage || 'Vegetative / Tillering',
    areaHectares: computedArea,
    irrigationMethod: existingFarm?.irrigationMethod || 'Canal + Borewell',
    drainageCondition: existingFarm?.drainageCondition || 'MODERATE',
    expectedYieldQuintalsPerHa: existingFarm?.expectedYieldQuintalsPerHa ?? 45,
    expectedPricePerQuintal: existingFarm?.expectedPricePerQuintal ?? 2425,
    centerLat: cleanLat,
    centerLng: cleanLng,
    boundaryPoints: cleanBoundary,
    isDemo: false,
    createdAt: existingFarm?.createdAt || now,
    updatedAt: now,
  };
}

export async function reverseGeocodeCoordinates(
  lat: number,
  lng: number,
  language: 'en' | 'hi'
): Promise<ReverseGeocodeResult | null> {
  try {
    const res = await fetch(
      `/api/geocode/reverse?lat=${encodeURIComponent(lat.toFixed(6))}&lng=${encodeURIComponent(lng.toFixed(6))}&lang=${language}`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as ReverseGeocodeResult;
    return data;
  } catch {
    return null;
  }
}

export async function searchIndianLocations(
  query: string,
  language: 'en' | 'hi'
): Promise<IndiaPlaceSearchResult[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];
  try {
    const res = await fetch(
      `/api/geocode/search?q=${encodeURIComponent(clean)}&lang=${language}`
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: IndiaPlaceSearchResult[] };
    return Array.isArray(data.results) ? data.results : [];
  } catch {
    return [];
  }
}

export function requestBrowserLiveCoordinates(
  language: 'en' | 'hi'
): Promise<{ lat: number; lng: number; accuracyMeters: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(
        new Error(
          language === 'hi'
            ? 'इस ब्राउज़र में लाइव GPS लोकेशन समर्थित नहीं है।'
            : 'Live GPS geolocation is not supported in this browser.'
        )
      );
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracyMeters: Math.round(pos.coords.accuracy || 0),
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(
            new Error(
              language === 'hi'
                ? 'लोकेशन की अनुमति अस्वीकार की गई। कृपया ब्राउज़र में लोकेशन अनुमति दें या "नया खेत" में मानचित्र से अपना प्लॉट बनाएं।'
                : 'Location permission was denied. Allow location access in your browser or draw your plot manually from New Farm.'
            )
          );
        } else if (err.code === err.TIMEOUT) {
          reject(
            new Error(
              language === 'hi'
                ? 'GPS लोकेशन मिलने में समय समाप्त हो गया। कृपया पुनः प्रयास करें या मानचित्र से प्लॉट चुनें।'
                : 'GPS location request timed out. Try again or pick your plot directly on the map.'
            )
          );
        } else {
          reject(
            new Error(
              language === 'hi'
                ? `GPS लोकेशन उपलब्ध नहीं है (${err.message})। कृपया मानचित्र पर अपना प्लॉट बनाएं।`
                : `Live GPS unavailable (${err.message}). You can pick/draw your plot on the map.`
            )
          );
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  });
}
