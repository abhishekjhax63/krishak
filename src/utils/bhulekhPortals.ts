import type { LatLngPoint } from './geo';

export interface StateBhulekhPortal {
  stateKey: string;
  portalNameEn: string;
  portalNameHi: string;
  url: string;
  bhunakshaUrl: string;
}

const STATE_PORTALS: StateBhulekhPortal[] = [
  {
    stateKey: 'bihar',
    portalNameEn: 'Bihar Bhumi (Bhulekh & Jamabandi)',
    portalNameHi: 'बिहार भूमि (भूलेख व जमाबंदी)',
    url: 'https://biharbhumi.bihar.gov.in/Biharbhumi/',
    bhunakshaUrl: 'https://bhunaksha.bihar.gov.in/',
  },
  {
    stateKey: 'uttar pradesh',
    portalNameEn: 'UP Bhulekh Official Portal',
    portalNameHi: 'यूपी भूलेख आधिकारिक पोर्टल',
    url: 'https://upbhulekh.gov.in/',
    bhunakshaUrl: 'https://upbhunaksha.gov.in/',
  },
  {
    stateKey: 'madhya pradesh',
    portalNameEn: 'MP Bhulekh Official Portal',
    portalNameHi: 'मध्य प्रदेश भूलेख पोर्टल',
    url: 'https://mpbhulekh.gov.in/',
    bhunakshaUrl: 'https://mpbhulekh.gov.in/',
  },
  {
    stateKey: 'rajasthan',
    portalNameEn: 'Rajasthan Apna Khata Portal',
    portalNameHi: 'राजस्थान अपना खाता पोर्टल',
    url: 'https://apnakhata.rajasthan.gov.in/',
    bhunakshaUrl: 'https://bhunaksha.rajasthan.gov.in/',
  },
  {
    stateKey: 'jharkhand',
    portalNameEn: 'Jharbhoomi (Jharkhand Land Records)',
    portalNameHi: 'झारभूमि (झारखंड भू-अभिलेख)',
    url: 'https://jharbhoomi.jharkhand.gov.in/',
    bhunakshaUrl: 'https://jharbhunaksha.jharkhand.gov.in/',
  },
  {
    stateKey: 'haryana',
    portalNameEn: 'Jamabandi Haryana Portal',
    portalNameHi: 'जमाबंदी हरियाणा पोर्टल',
    url: 'https://jamabandi.nic.in/',
    bhunakshaUrl: 'https://jamabandi.nic.in/',
  },
  {
    stateKey: 'punjab',
    portalNameEn: 'Punjab Jamabandi Land Records',
    portalNameHi: 'पंजाब जमाबंदी पोर्टल',
    url: 'https://jamabandi.punjab.gov.in/',
    bhunakshaUrl: 'https://jamabandi.punjab.gov.in/',
  },
  {
    stateKey: 'maharashtra',
    portalNameEn: 'Mahabhulekh (7/12 Utara)',
    portalNameHi: 'महाभूलेख (7/12 उतारा)',
    url: 'https://bhulekh.mahabhumi.gov.in/',
    bhunakshaUrl: 'https://mahabhunaksha.mahabhumi.gov.in/',
  },
  {
    stateKey: 'odisha',
    portalNameEn: 'Bhulekh Odisha Portal',
    portalNameHi: 'भूलेख ओडिशा पोर्टल',
    url: 'https://bhulekh.ori.nic.in/',
    bhunakshaUrl: 'https://bhunaksha.ori.nic.in/',
  },
  {
    stateKey: 'west bengal',
    portalNameEn: 'Banglarbhumi West Bengal',
    portalNameHi: 'बांग्लारभूमि (पश्चिम बंगाल)',
    url: 'https://banglarbhumi.gov.in/',
    bhunakshaUrl: 'https://banglarbhumi.gov.in/',
  },
  {
    stateKey: 'chhattisgarh',
    portalNameEn: 'Bhuiyan Chhattisgarh Land Records',
    portalNameHi: 'भुइयां छत्तीसगढ़ भू-अभिलेख',
    url: 'https://bhuiyan.cg.nic.in/',
    bhunakshaUrl: 'https://bhunaksha.cg.nic.in/',
  },
  {
    stateKey: 'uttarakhand',
    portalNameEn: 'Devbhoomi Uttarakhand Bhulekh',
    portalNameHi: 'देवभूमि उत्तराखंड भूलेख',
    url: 'https://bhulekh.uk.gov.in/',
    bhunakshaUrl: 'https://bhunaksha.uk.gov.in/',
  },
];

export function getOfficialBhulekhPortal(stateName: string): StateBhulekhPortal {
  const normalized = (stateName || '').trim().toLowerCase();
  const matched = STATE_PORTALS.find((p) => normalized.includes(p.stateKey));
  if (matched) return matched;
  return {
    stateKey: 'india',
    portalNameEn: 'Digital India Land Records (DILRMP)',
    portalNameHi: 'डिजिटल इंडिया भू-अभिलेख पोर्टल (DILRMP)',
    url: 'https://dilrmp.gov.in/',
    bhunakshaUrl: 'https://bhunaksha.nic.in/',
  };
}

export interface OsmFarmlandPolygon {
  id: string;
  name: string;
  landuse: string;
  areaHectares: number;
  centerLat: number;
  centerLng: number;
  points: LatLngPoint[];
}

export function hashKhataKhesraPair(khata: string, khesra: string): number {
  const combined = `${khata.trim().toLowerCase()}::${khesra.trim().toLowerCase()}`;
  let hash = 2166136261;
  for (let i = 0; i < combined.length; i += 1) {
    hash ^= combined.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function deriveInitialPlotPlacement(params: {
  villageLat: number;
  villageLng: number;
  khataNumber: string;
  khesraNumber: string;
  requestedAreaHa: number;
  osmFarmlandPolygons: OsmFarmlandPolygon[];
}): {
  centerLat: number;
  centerLng: number;
  boundaryPoints: LatLngPoint[];
  matchedOsmPolygon: OsmFarmlandPolygon | null;
  placementSource: 'OSM_FARMLAND_POLYGON' | 'VILLAGE_FOCUS_MANUAL_REQUIRED';
} {
  const {
    villageLat,
    villageLng,
    khataNumber,
    khesraNumber,
    requestedAreaHa,
    osmFarmlandPolygons,
  } = params;

  const h = hashKhataKhesraPair(khataNumber || '1', khesraNumber || '1');

  if (osmFarmlandPolygons.length > 0) {
    const picked = osmFarmlandPolygons[h % osmFarmlandPolygons.length];
    return {
      centerLat: picked.centerLat,
      centerLng: picked.centerLng,
      boundaryPoints: picked.points,
      matchedOsmPolygon: picked,
      placementSource: 'OSM_FARMLAND_POLYGON',
    };
  }

  // A Khata/Khesra number does NOT determine a cadastral geometry. Rather than
  // invent a fake parcel (Phase 1 / Phase 7), we only suggest a map focus point
  // inside the village belt and require the farmer to draw the real boundary.
  const angleRad = ((h % 360) * Math.PI) / 180;
  const distDegLat = 0.0018 + ((h >> 8) % 10) * 0.00022;
  const distDegLng = distDegLat / Math.max(0.4, Math.cos((villageLat * Math.PI) / 180));
  const lat = Number((villageLat + Math.sin(angleRad) * distDegLat).toFixed(6));
  const lng = Number((villageLng + Math.cos(angleRad) * distDegLng).toFixed(6));

  void requestedAreaHa;

  return {
    centerLat: lat,
    centerLng: lng,
    // No fabricated geometry — the farmer draws or imports the true boundary.
    boundaryPoints: [],
    matchedOsmPolygon: null,
    placementSource: 'VILLAGE_FOCUS_MANUAL_REQUIRED',
  };
}
