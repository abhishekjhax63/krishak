/* ==========================================================================
   KRISHAK MANDI INTELLIGENCE — shared domain model
   Pure, dependency-free helpers used by BOTH the Express backend and the
   React client: category catalogue, commodity classification, unit conversion,
   record normalisation and the selling-economics calculator.

   This file never invents prices. It only shapes data that came from the
   official AGMARKNET / data.gov.in feed.
   ========================================================================== */

export const MANDI_SOURCE_NAME =
  'AGMARKNET (Directorate of Marketing & Inspection) via data.gov.in';
export const MANDI_SOURCE_URL =
  'https://data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi';

/** One normalised wholesale mandi quotation. All prices are INR per quintal. */
export interface MandiRecord {
  id: string;
  state: string;
  district: string;
  market: string;
  commodity: string;
  variety: string;
  grade: string;
  arrivalDate: string; // ISO yyyy-mm-dd
  minPrice: number;
  maxPrice: number;
  modalPrice: number;
  category: MandiCategoryId;
}

export type MandiCategoryId =
  | 'all'
  | 'vegetables'
  | 'cereals'
  | 'fruits'
  | 'pulses'
  | 'oilseeds'
  | 'spices'
  | 'other';

export interface MandiCategory {
  id: MandiCategoryId;
  en: string;
  hi: string;
  icon: string; // emoji fallback glyph; the UI uses lucide icons where possible
}

export const MANDI_CATEGORIES: MandiCategory[] = [
  { id: 'all', en: 'All commodities', hi: 'सभी फसलें', icon: '🌾' },
  { id: 'vegetables', en: 'Vegetables', hi: 'सब्ज़ियाँ', icon: '🥬' },
  { id: 'cereals', en: 'Food grains', hi: 'अनाज', icon: '🌾' },
  { id: 'fruits', en: 'Fruits', hi: 'फल', icon: '🍎' },
  { id: 'pulses', en: 'Pulses', hi: 'दलहन', icon: '🫘' },
  { id: 'oilseeds', en: 'Oilseeds', hi: 'तिलहन', icon: '🌻' },
  { id: 'spices', en: 'Spices', hi: 'मसाले', icon: '🌶️' },
  { id: 'other', en: 'Other', hi: 'अन्य', icon: '📦' },
];

const CATEGORY_KEYWORDS: Record<Exclude<MandiCategoryId, 'all' | 'other'>, string[]> = {
  vegetables: [
    'potato', 'onion', 'tomato', 'cauliflower', 'cabbage', 'brinjal', 'bhindi', 'okra',
    'lady finger', 'pea', 'green pea', 'carrot', 'radish', 'spinach', 'palak', 'bottle gourd',
    'bitter gourd', 'pumpkin', 'cucumber', 'capsicum', 'chilli', 'chili', 'garlic', 'ginger',
    'beetroot', 'bean', 'drumstick', 'sweet potato', 'pointed gourd', 'ridged gourd',
    'banana green', 'coriander', 'methi', 'fenugreek', 'cowpea',
  ],
  cereals: [
    'wheat', 'paddy', 'rice', 'maize', 'jowar', 'bajra', 'barley', 'ragi', 'cereal',
    'gram husked', 'paddy(dhan)', 'dhan', 'millet', 'kodo', 'kutki', 'small millet',
  ],
  fruits: [
    'banana', 'mango', 'apple', 'orange', 'grapes', 'papaya', 'guava', 'lemon', 'lime',
    'pomegranate', 'pineapple', 'watermelon', 'muskmelon', 'custard apple', 'sapota',
    'litchi', 'lichi', 'pear', 'plum', 'peach', 'strawberry', 'coconut', 'jackfruit',
    'kinnow', 'mosambi', 'ber', 'aonla', 'amla',
  ],
  pulses: [
    'lentil', 'masur', 'masoor', 'gram', 'chana', 'chickpea', 'arhar', 'tur', 'pigeon pea',
    'moong', 'mung', 'urad', 'urd', 'black gram', 'horse gram', 'kulthi', 'pea whole',
    'matar', 'rajma', 'kidney bean', 'cowpea', 'lobia', 'field pea',
  ],
  oilseeds: [
    'mustard', 'rapeseed', 'groundnut', 'sesamum', 'sesame', 'til', 'soyabean', 'soybean',
    'sunflower', 'safflower', 'castor', 'linseed', 'niger', 'copra', 'oilseed', 'coconut oil',
  ],
  spices: [
    'turmeric', 'haldi', 'coriander seed', 'jeera', 'cumin', 'black pepper', 'pepper',
    'dry chilli', 'red chilli', 'chilli', 'ginger', 'garlic', 'cardamom', 'clove', 'cinnamon',
    'fenugreek seed', 'mustard seed', 'ajwain', 'fennel', 'saunf', 'nutmeg', 'tamarind',
  ],
};

/** Best-effort classification of an AGMARKNET commodity string. */
export function classifyCommodity(commodity: string): MandiCategoryId {
  const name = (commodity || '').toLowerCase().trim();
  if (!name) return 'other';
  // AGMARKNET lists "Dry Chillies"/"Red Chillies" under spices, but the bare
  // word "chilli" also appears under vegetables — resolve the specific case first.
  if (/dry chill|red chill|chillies\(dry\)/.test(name)) return 'spices';
  for (const [category, words] of Object.entries(CATEGORY_KEYWORDS)) {
    if (words.some((w) => name === w || name.includes(w))) {
      return category as MandiCategoryId;
    }
  }
  return 'other';
}

/** Hindi display names for the commodities farmers ask about most often. */
export const COMMODITY_HINDI: Record<string, string> = {
  wheat: 'गेहूँ',
  paddy: 'धान',
  'paddy(dhan)': 'धान',
  rice: 'चावल',
  maize: 'मक्का',
  potato: 'आलू',
  onion: 'प्याज़',
  tomato: 'टमाटर',
  cauliflower: 'फूलगोभी',
  cabbage: 'पत्तागोभी',
  brinjal: 'बैंगन',
  garlic: 'लहसुन',
  ginger: 'अदरक',
  mustard: 'सरसों',
  lentil: 'मसूर',
  'lentil (masur)(whole)': 'मसूर',
  'gram(whole)': 'चना',
  gram: 'चना',
  'arhar (tur/red gram)(whole)': 'अरहर',
  arhar: 'अरहर',
  moong: 'मूंग',
  'moong(whole)': 'मूंग',
  banana: 'केला',
  mango: 'आम',
  apple: 'सेब',
  orange: 'संतरा',
  grapes: 'अंगूर',
  papaya: 'पपीता',
  guava: 'अमरूद',
  lemon: 'नींबू',
  bhindi: 'भिंडी',
  okra: 'भिंडी',
  pea: 'मटर',
  'green pea': 'मटर',
  carrot: 'गाजर',
  radish: 'मूली',
  spinach: 'पालक',
  'bottle gourd': 'लौकी',
  'bitter gourd': 'करेला',
  pumpkin: 'कद्दू',
  cucumber: 'खीरा',
  capsicum: 'शिमला मिर्च',
  chilli: 'मिर्च',
  'dry chilli': 'सूखी मिर्च',
  turmeric: 'हल्दी',
  groundnut: 'मूंगफली',
  soybean: 'सोयाबीन',
  soyabean: 'सोयाबीन',
  sunflower: 'सूरजमुखी',
  'sesamum(sesame,gingelly,till)': 'तिल',
  barley: 'जौ',
  jowar: 'ज्वार',
  bajra: 'बाजरा',
  'sweet potato': 'शकरकंद',
  watermelon: 'तरबूज़',
  pomegranate: 'अनार',
  coriander: 'धनिया',
  'coriander(leaves)': 'धनिया',
  'methi(leaves)': 'मेथी',
};

export function commodityLabel(commodity: string, language: 'en' | 'hi'): string {
  if (language !== 'hi') return commodity;
  const key = (commodity || '').toLowerCase().trim();
  return COMMODITY_HINDI[key] ?? commodity;
}

/* ------------------------------------------------------------ unit helpers */
/** 1 quintal = 100 kg. Prices from AGMARKNET are per quintal. */
export function quintalToKg(pricePerQuintal: number): number {
  return pricePerQuintal / 100;
}

export const QUINTAL_LABEL = { en: '₹/quintal', hi: '₹/क्विंटल' } as const;
export const KG_LABEL = { en: '₹/kg', hi: '₹/किग्रा' } as const;

export function formatINR(value: number, language: 'en' | 'hi'): string {
  if (!Number.isFinite(value)) return '—';
  const locale = language === 'hi' ? 'hi-IN' : 'en-IN';
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
}

/* ------------------------------------------------- selling economics model */
export interface SellingCostInput {
  /** Sellable quantity in quintals. */
  quantityQuintals: number;
  /** Modal (most common) price at the market, INR per quintal. */
  modalPrice: number;
  /** One-time cultivation cost for the lot (optional — profit needs it). */
  cultivationCost?: number;
  /** Freight to the market, total INR. */
  transportCost?: number;
  /** Loading + unloading charges, total INR. */
  loadingCost?: number;
  /** Statutory market/commission fee as a percentage of gross. */
  marketFeePercent?: number;
  /** Statutory fee as an absolute amount (ADDED to the % fee). */
  marketFeeAmount?: number;
  /** Storage/warehousing cost for the lot, total INR. */
  storageCost?: number;
  /** Any other cost, total INR. */
  otherCost?: number;
}

export interface SellingResult {
  grossRevenue: number;
  marketFee: number;
  totalSellingExpenses: number;
  netRevenue: number;
  /** null when no cultivation cost was supplied (profit would be meaningless). */
  estimatedProfit: number | null;
}

/**
 * Gross = quantity × modal price.
 * Net   = gross − (transport + loading + market fees + storage + other).
 * Profit= net − cultivation cost (only when a cultivation cost is given).
 */
export function computeSellingEconomics(input: SellingCostInput): SellingResult {
  const qty = Math.max(0, Number(input.quantityQuintals) || 0);
  const price = Math.max(0, Number(input.modalPrice) || 0);

  const grossRevenue = qty * price;
  const feePercent = Math.max(0, Number(input.marketFeePercent) || 0);
  const marketFee = (grossRevenue * feePercent) / 100 + Math.max(0, Number(input.marketFeeAmount) || 0);

  const transportCost = Math.max(0, Number(input.transportCost) || 0);
  const loadingCost = Math.max(0, Number(input.loadingCost) || 0);
  const storageCost = Math.max(0, Number(input.storageCost) || 0);
  const otherCost = Math.max(0, Number(input.otherCost) || 0);

  const totalSellingExpenses = transportCost + loadingCost + marketFee + storageCost + otherCost;
  const netRevenue = grossRevenue - totalSellingExpenses;

  const cultivation = Number(input.cultivationCost);
  const estimatedProfit = Number.isFinite(cultivation) && cultivation > 0 ? netRevenue - cultivation : null;

  return { grossRevenue, marketFee, totalSellingExpenses, netRevenue, estimatedProfit };
}

/* --------------------------------------------------------- normalisation */
function num(value: unknown): number {
  const n = Number(String(value ?? '').replace(/,/g, '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : NaN;
}

function str(value: unknown): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Turn one raw data.gov.in record into a MandiRecord.
 * Returns null when the record is incomplete or the prices are unusable, so a
 * malformed upstream row is dropped rather than shown as a bogus price.
 */
export function normalizeMandiRecord(raw: Record<string, unknown>): MandiRecord | null {
  const market = str(raw.market ?? raw.Market ?? raw.market_name);
  const commodity = str(raw.commodity ?? raw.Commodity);
  const state = str(raw.state ?? raw.State);
  const district = str(raw.district ?? raw.District);
  const modalPrice = num(raw.modal_price ?? raw.modalPrice);
  const minPrice = num(raw.min_price ?? raw.minPrice);
  const maxPrice = num(raw.max_price ?? raw.maxPrice);

  if (!market || !commodity || !state) return null;
  if (!Number.isFinite(modalPrice) || modalPrice <= 0) return null;

  const arrivalDate = normalizeDate(str(raw.arrival_date ?? raw.arrivalDate ?? raw.date));
  const variety = str(raw.variety ?? raw.Variety);
  const grade = str(raw.grade ?? raw.Grade);

  const id = [state, district, market, commodity, variety, grade, arrivalDate]
    .join('|')
    .toLowerCase();

  return {
    id,
    state,
    district,
    market,
    commodity,
    variety,
    grade,
    arrivalDate,
    minPrice: Number.isFinite(minPrice) ? minPrice : modalPrice,
    maxPrice: Number.isFinite(maxPrice) ? maxPrice : modalPrice,
    modalPrice,
    category: classifyCommodity(commodity),
  };
}

/** AGMARKNET dates arrive as dd/mm/yyyy; emit ISO yyyy-mm-dd when possible. */
export function normalizeDate(input: string): string {
  if (!input) return '';
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(input);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(input);
  if (dmy) {
    const [, d, m, y] = dmy;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  const parsed = new Date(input);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return '';
}

/* ------------------------------------------------- question commodity scan */
/** Canonical English search term per (Hindi/English) alias. */
const COMMODITY_ALIASES: Array<{ term: string; aliases: string[] }> = [
  { term: 'wheat', aliases: ['wheat', 'gehun', 'गेहूं', 'गेहूँ', 'गेहू'] },
  { term: 'paddy', aliases: ['paddy', 'dhan', 'धान', 'chawal', 'rice', 'चावल'] },
  { term: 'maize', aliases: ['maize', 'makka', 'मक्का', 'corn'] },
  { term: 'potato', aliases: ['potato', 'aloo', 'आलू'] },
  { term: 'onion', aliases: ['onion', 'pyaz', 'प्याज', 'प्याज़'] },
  { term: 'tomato', aliases: ['tomato', 'tamatar', 'टमाटर'] },
  { term: 'cauliflower', aliases: ['cauliflower', 'gobhi', 'फूलगोभी', 'गोभी'] },
  { term: 'cabbage', aliases: ['cabbage', 'patta gobhi', 'पत्तागोभी'] },
  { term: 'brinjal', aliases: ['brinjal', 'baingan', 'बैंगन', 'eggplant'] },
  { term: 'garlic', aliases: ['garlic', 'lehsun', 'लहसुन'] },
  { term: 'ginger', aliases: ['ginger', 'adrak', 'अदरक'] },
  { term: 'mustard', aliases: ['mustard', 'sarson', 'सरसों'] },
  { term: 'lentil', aliases: ['lentil', 'masoor', 'masur', 'मसूर'] },
  { term: 'gram', aliases: ['gram', 'chana', 'chickpea', 'चना'] },
  { term: 'arhar', aliases: ['arhar', 'tur', 'अरहर', 'toor'] },
  { term: 'moong', aliases: ['moong', 'mung', 'मूंग'] },
  { term: 'banana', aliases: ['banana', 'kela', 'केला'] },
  { term: 'mango', aliases: ['mango', 'aam', 'आम'] },
  { term: 'apple', aliases: ['apple', 'seb', 'सेब'] },
  { term: 'orange', aliases: ['orange', 'santra', 'संतरा'] },
  { term: 'grapes', aliases: ['grapes', 'angoor', 'अंगूर'] },
  { term: 'groundnut', aliases: ['groundnut', 'moongphali', 'मूंगफली', 'peanut'] },
  { term: 'soyabean', aliases: ['soyabean', 'soybean', 'soya', 'सोयाबीन'] },
  { term: 'turmeric', aliases: ['turmeric', 'haldi', 'हल्दी'] },
  { term: 'chilli', aliases: ['chilli', 'chili', 'mirch', 'मिर्च'] },
  { term: 'sugarcane', aliases: ['sugarcane', 'ganna', 'गन्ना'] },
  { term: 'cotton', aliases: ['cotton', 'kapas', 'कपास'] },
  { term: 'jute', aliases: ['jute', 'joot', 'जूट'] },
  { term: 'barley', aliases: ['barley', 'jau', 'जौ'] },
  { term: 'pea', aliases: ['pea', 'matar', 'मटर'] },
];

/** Find the canonical commodity a free-text question is about, if any. */
export function detectCommodity(question: string): string | null {
  const q = (question || '').toLowerCase();
  if (!q) return null;
  for (const { term, aliases } of COMMODITY_ALIASES) {
    if (aliases.some((a) => q.includes(a.toLowerCase()))) return term;
  }
  return null;
}

/** Remove duplicate quotations that share an identity key (keeps the newest). */
export function dedupeRecords(records: MandiRecord[]): MandiRecord[] {
  const map = new Map<string, MandiRecord>();
  for (const r of records) {
    const existing = map.get(r.id);
    if (!existing || r.arrivalDate >= existing.arrivalDate) map.set(r.id, r);
  }
  return Array.from(map.values());
}
