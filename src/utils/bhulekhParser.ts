import { convertAreaToHectares, type LandAreaUnit } from './sowingAdvisor';

export interface BhulekhParsedRecord {
  ownerName: string;
  khataNumber: string;
  khesraNumber: string;
  village: string;
  tehsil: string;
  district: string;
  state: string;
  areaValue: number | null;
  areaUnit: LandAreaUnit;
  areaHectares: number | null;
  soilType: string;
  irrigationMethod: string;
  summaryEn: string;
  summaryHi: string;
  source: 'deterministic-parser' | 'gemini-multimodal';
  fieldsFoundCount: number;
}

const KNOWN_STATES: Array<{ pattern: RegExp; canonical: string }> = [
  { pattern: /\b(bihar)\b|बिहार/i, canonical: 'Bihar' },
  { pattern: /\b(uttar\s*pradesh|u\.?p\.?)\b|उत्तर\s*प्रदेश/i, canonical: 'Uttar Pradesh' },
  { pattern: /\b(madhya\s*pradesh|m\.?p\.?)\b|मध्य\s*प्रदेश/i, canonical: 'Madhya Pradesh' },
  { pattern: /\b(rajasthan)\b|राजस्थान/i, canonical: 'Rajasthan' },
  { pattern: /\b(jharkhand)\b|झारखंड/i, canonical: 'Jharkhand' },
  { pattern: /\b(haryana)\b|हरियाणा/i, canonical: 'Haryana' },
  { pattern: /\b(punjab)\b|पंजाब/i, canonical: 'Punjab' },
  { pattern: /\b(maharashtra)\b|महाराष्ट्र/i, canonical: 'Maharashtra' },
  { pattern: /\b(odisha|orissa)\b|ओडिशा/i, canonical: 'Odisha' },
  { pattern: /\b(west\s*bengal)\b|पश्चिम\s*बंगाल/i, canonical: 'West Bengal' },
  { pattern: /\b(chhattisgarh)\b|छत्तीसगढ़/i, canonical: 'Chhattisgarh' },
  { pattern: /\b(uttarakhand)\b|उत्तराखंड/i, canonical: 'Uttarakhand' },
  { pattern: /\b(gujarat)\b|गुजरात/i, canonical: 'Gujarat' },
];

function extractByLabels(text: string, labelRegex: string): string {
  const re = new RegExp(`(?:${labelRegex})\\s*[:：\\-=]?\\s*([^\\n,;।|]+)`, 'i');
  const match = text.match(re);
  return match?.[1]?.trim() || '';
}

function normalizeUnit(rawUnit: string): LandAreaUnit {
  const u = rawUnit.toLowerCase();
  if (/acre|एकड़|एकड/i.test(u)) return 'ACRE';
  if (/bigha|बीघा/i.test(u)) return 'BIGHA_STANDARD';
  if (/katha|कट्ठा|कठ्ठा/i.test(u)) return 'KATHA_BIHAR';
  if (/decimal|डिसमिल/i.test(u)) return 'DECIMAL';
  return 'HECTARE';
}

export function inferSoilTypeFromText(text: string): string {
  if (/काली|रेगुर|black\s*cotton|clay/i.test(text)) return 'Clay / Black Cotton Soil';
  if (/बलुई|रेतीली|sandy/i.test(text)) return 'Sandy Loam';
  if (/लाल|पीली|red\s*loam/i.test(text)) return 'Red Loam';
  if (/ऊसर|क्षारीय|लवणीय|saline|alkaline/i.test(text)) return 'Saline / Alkaline Soil';
  if (/दोमट|जलोढ़|धनहर|चौर|alluvial|loam/i.test(text)) return 'Alluvial Loam';
  return '';
}

export function inferIrrigationFromText(text: string): string {
  if (/असिंचित|बारानी|rainfed|unirrigated/i.test(text)) return 'Rainfed (Unirrigated)';
  if (/ड्रिप|टपक|drip/i.test(text)) return 'Drip Irrigation';
  if (/फव्वारा|स्प्रिंकलर|sprinkler/i.test(text)) return 'Sprinkler';
  if (/नलकूप|बोरवेल|ट्यूबवेल|tubewell|tube\s*well|borewell/i.test(text)) return 'Tube Well';
  if (/नहर|सिंचित|canal|irrigated/i.test(text)) return 'Canal + Borewell';
  return '';
}

export function parseBhulekhTextDeterministic(rawText: string): BhulekhParsedRecord {
  const text = (rawText || '').trim();
  const khataNumber = extractByLabels(
    text,
    'ख़ाता\\s*(?:सं\\.?|संख्या|नंबर|नं\\.?)?|खता\\s*(?:संख्या|नंबर|नं\\.?)?|Khata\\s*(?:No\\.?|Number)?|Account\\s*No\\.?'
  ).split(/\s+/)[0] || '';

  const khesraNumber = extractByLabels(
    text,
    'खेसरा\\s*(?:सं\\.?|संख्या|नंबर|नं\\.?)?|खसरा\\s*(?:सं\\.?|संख्या|नंबर|नं\\.?)?|गाटा\\s*(?:संख्या|नं\\.?)?|Khesra\\s*(?:No\\.?|Number)?|Khasra\\s*(?:No\\.?|Number)?|Gata\\s*(?:No\\.?)?|Survey\\s*(?:No\\.?)?|Plot\\s*(?:No\\.?)?'
  ).split(/\s+/)[0] || '';

  const ownerName = extractByLabels(
    text,
    'खातेदार(?:\\s*का\\s*नाम)?|रैयत(?:\\s*का\\s*नाम)?|भूमिस्वामी(?:\\s*का\\s*नाम)?|किसान(?:\\s*का\\s*नाम)?|Owner(?:\\s*Name)?|Khatedar(?:\\s*Name)?|Farmer(?:\\s*Name)?'
  );

  const village = extractByLabels(
    text,
    'मौजा|मौज़ा|ग्राम|गाँव|गांव|Village|Mauza'
  );

  const tehsil = extractByLabels(
    text,
    'अंचल|तहसील|प्रखंड|ब्लॉक|तालुका|Tehsil|Anchal|Block|Taluka'
  );

  const district = extractByLabels(
    text,
    'जिला|जनपद|District|Dist\\.?'
  );

  let state = extractByLabels(text, 'राज्य|प्रदेश|State');
  if (!state) {
    const stateMatch = KNOWN_STATES.find((s) => s.pattern.test(text));
    if (stateMatch) state = stateMatch.canonical;
  }

  let areaValue: number | null = null;
  let areaUnit: LandAreaUnit = 'HECTARE';
  const areaRegex =
    /(?:रकबा|क्षेत्रफल|Area)?\s*[:：\-=]?\s*(\d+(?:\.\d+)?)\s*(हेक्टेयर|हे\.?|hectares?|ha|एकड़|एकड|acres?|बीघा|bigha|कट्ठा|कठ्ठा|katha|डिसमिल|decimal)/i;
  const areaMatch = text.match(areaRegex);
  if (areaMatch) {
    const parsedNum = Number(areaMatch[1]);
    if (Number.isFinite(parsedNum) && parsedNum > 0) {
      areaValue = parsedNum;
      areaUnit = normalizeUnit(areaMatch[2]);
    }
  }
  const areaHectares =
    areaValue !== null ? convertAreaToHectares(areaValue, areaUnit) : null;

  const soilType = inferSoilTypeFromText(text);
  const irrigationMethod = inferIrrigationFromText(text);

  const fields = [khataNumber, khesraNumber, ownerName, village, tehsil, district, state];
  const fieldsFoundCount =
    fields.filter((f) => Boolean(f)).length + (areaHectares ? 1 : 0);

  return {
    ownerName: ownerName.slice(0, 120),
    khataNumber: khataNumber.slice(0, 40),
    khesraNumber: khesraNumber.slice(0, 40),
    village: village.slice(0, 100),
    tehsil: tehsil.slice(0, 80),
    district: district.slice(0, 80),
    state: state.slice(0, 80),
    areaValue,
    areaUnit,
    areaHectares,
    soilType,
    irrigationMethod,
    summaryEn:
      fieldsFoundCount > 0
        ? `Extracted ${fieldsFoundCount} Bhulekh fields (${khataNumber ? `Khata ${khataNumber}` : 'No Khata'}, ${khesraNumber ? `Khesra ${khesraNumber}` : 'No Khesra'}${village ? ` · ${village}` : ''}).`
        : 'No structured Bhulekh fields recognized from text.',
    summaryHi:
      fieldsFoundCount > 0
        ? `भूलेख विवरण से ${fieldsFoundCount} जानकारी प्राप्त हुई (${khataNumber ? `ख़ाता ${khataNumber}` : ''}${khesraNumber ? ` / खेसरा ${khesraNumber}` : ''}${village ? ` · ${village}` : ''})।`
        : 'दिए गए पाठ से स्पष्ट भूलेख फ़ील्ड नहीं मिले।',
    source: 'deterministic-parser',
    fieldsFoundCount,
  };
}

export const SAMPLE_BHULEKH_SLIPS = {
  hiBihar:
    'खातेदार का नाम: रामेश्वर सिंह\nख़ाता संख्या: 148\nखेसरा संख्या: 512/3\nमौजा: बिहटा\nअंचल: बिहटा\nजिला: पटना\nराज्य: बिहार\nरकबा: 2.25 एकड़\nकिस्म ज़मीन: दोमट धनहर (सिंचित नहर/बोरवेल)',
  enUp:
    'Owner Name: Mahendra Pratap Yadav\nKhata No: 00314\nKhasra / Gata No: 742/2\nVillage: Chinhat\nTehsil: Lucknow Sadar\nDistrict: Lucknow\nState: Uttar Pradesh\nArea: 1.65 Hectare\nSoil: Alluvial Loam, Tube Well Irrigated',
};
