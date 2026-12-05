/* ==========================================================================
   KRISHAK MANDI INTELLIGENCE — premium module view
   White + lime mobile design system: header + location selector, search,
   commodity categories, My Crop Prices, latest AGMARKNET rates, market
   comparison, historical trend, AI Market Advisor, price alerts and the
   transportation-adjusted selling advisor.

   Honest by construction: it only ever renders quotations that came from the
   official feed, always with their reporting date, unit and source. When the
   data source is unavailable it shows an explicit state instead of a price.
   ========================================================================== */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  Calculator,
  CalendarDays,
  ChevronRight,
  IndianRupee,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  Sparkles,
  Sprout,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { FarmRecord } from '../services/demoData';
import {
  askMarketAdvisor,
  fetchMandiHistory,
  fetchMandiPrices,
  fetchMandiStatus,
  type MandiHistoryPoint,
  type MandiPricesResponse,
  type MandiStatusResponse,
  type MarketAdvisorResponse,
} from '../services/mandiService';
import {
  computeSellingEconomics,
  commodityLabel,
  formatINR,
  KG_LABEL,
  MANDI_CATEGORIES,
  MANDI_SOURCE_NAME,
  MANDI_SOURCE_URL,
  QUINTAL_LABEL,
  quintalToKg,
  type MandiCategoryId,
  type MandiRecord,
} from '../utils/mandiAdvisor';
import { EmptyState, PremiumButton, PremiumCard, PremiumInput, SectionHeader, cx } from './ui';

type Lang = 'en' | 'hi';

export interface MandiAlertDraft {
  titleEn: string;
  titleHi: string;
  messageEn: string;
  messageHi: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  farmId: string;
}

interface MandiViewProps {
  language: Lang;
  activeFarm: FarmRecord;
  onOpenMarketMap?: () => void;
  /** Pushes a real notification into the existing KRISHAK notification centre. */
  onCreateAlert: (draft: MandiAlertDraft) => void;
}

interface MandiAlert {
  id: string;
  commodity: string;
  type: 'ABOVE' | 'BELOW' | 'CHANGE_PCT';
  threshold: number;
  market: string;
  createdAt: string;
  lastTriggeredAt?: string;
}

const CATEGORY_ICON: Record<MandiCategoryId, string> = {
  all: '🌾',
  vegetables: '🥬',
  cereals: '🌾',
  fruits: '🍎',
  pulses: '🫘',
  oilseeds: '🌻',
  spices: '🌶️',
  other: '📦',
};

const ALERTS_KEY = 'krishak_mandi_alerts_v1';

function loadAlerts(): MandiAlert[] {
  try {
    const raw = window.localStorage.getItem(ALERTS_KEY);
    return raw ? (JSON.parse(raw) as MandiAlert[]) : [];
  } catch {
    return [];
  }
}

function saveAlerts(alerts: MandiAlert[]): void {
  try {
    window.localStorage.setItem(ALERTS_KEY, JSON.stringify(alerts));
  } catch {
    // Non-fatal.
  }
}

const M = {
  en: {
    title: 'Mandi Rates',
    subtitle: 'Official wholesale market prices',
    searchPlaceholder: 'Search commodity or market…',
    allCommodities: 'All commodities',
    myCrops: 'My Crop Prices',
    myCropsHint: 'Crops registered on your active land',
    latest: 'Latest reported mandi prices',
    noRecords: 'No verified record available',
    noRecordsDesc:
      'No official AGMARKNET quotation matches this filter yet. Nothing has been generated locally.',
    unavailableTitle: 'Mandi data source unavailable',
    missingKey:
      'The official data.gov.in API key (DATA_GOV_API_KEY) is not configured on the server, so no price can be shown. KRISHAK never displays an invented price.',
    upstreamDown: 'The AGMARKNET feed could not be reached right now. Showing the last verified snapshot.',
    cachedNote: 'Last verified snapshot (offline)',
    keyMissingShort: 'API key not configured',
    retry: 'Retry',
    modal: 'Modal',
    min: 'Min',
    max: 'Max',
    perQuintal: 'per quintal',
    perKg: 'per kg',
    market: 'Market',
    reported: 'Reported',
    detail: 'Commodity detail',
    trend: 'Price trend',
    trendEmpty: 'Not enough historical records yet. Trends build up as daily quotations are verified.',
    compare: 'Market comparison',
    advisor: 'Selling Advisor',
    advisorHint: 'Transportation-adjusted net revenue by market',
    quantity: 'Quantity (quintals)',
    price: 'Modal price (₹/quintal)',
    cultivation: 'Cultivation cost (₹ total)',
    transport: 'Transport (₹)',
    loading: 'Loading / unloading (₹)',
    marketFeePct: 'Market fee (%)',
    storage: 'Storage (₹)',
    other: 'Other expenses (₹)',
    gross: 'Gross revenue',
    expenses: 'Selling expenses',
    net: 'Net revenue',
    profit: 'Estimated profit',
    profitNA: 'Enter cultivation cost to estimate profit',
    bestMarket: 'Best net revenue',
    aiTitle: 'AI Market Advisor',
    aiHint: 'Answers only from verified records',
    aiPlaceholder: 'e.g. What is the wheat price today?',
    ask: 'Ask',
    askEmpty: 'Ask a question about mandi prices.',
    alerts: 'Price Alerts',
    alertsHint: 'Notify me when a price condition is met',
    addAlert: 'Add alert',
    alertAbove: 'Price rises above',
    alertBelow: 'Price falls below',
    alertChange: 'Price changes by (%)',
    condition: 'Condition',
    threshold: 'Threshold',
    noAlerts: 'No alerts yet.',
    remove: 'Remove',
    fired: 'Triggered',
    source: 'Data source',
    lastSync: 'Last successful sync',
    disclaimer:
      'Wholesale mandi prices, not retail. Informational only — KRISHAK does not guarantee any selling price or profit.',
    close: 'Close',
    records: 'records',
    filters: 'Filters',
    state: 'State',
    district: 'District',
    clearFilters: 'Clear',
    someMandi: 'Mandi',
  },
  hi: {
    title: 'मंडी भाव',
    subtitle: 'सरकारी थोक मंडी दरें',
    searchPlaceholder: 'फसल या मंडी खोजें…',
    allCommodities: 'सभी फसलें',
    myCrops: 'मेरी फसल के भाव',
    myCropsHint: 'आपकी सक्रिय ज़मीन पर पंजीकृत फसलें',
    latest: 'नवीनतम मंडी भाव',
    noRecords: 'कोई सत्यापित रिकॉर्ड उपलब्ध नहीं',
    noRecordsDesc:
      'इस फ़िल्टर से मेल खाता कोई आधिकारिक AGMARKNET रिकॉर्ड अभी नहीं है। कुछ भी स्थानीय रूप से नहीं बनाया गया है।',
    unavailableTitle: 'मंडी डेटा स्रोत उपलब्ध नहीं',
    missingKey:
      'सर्वर पर आधिकारिक data.gov.in API कुंजी (DATA_GOV_API_KEY) कॉन्फ़िगर नहीं है, इसलिए कोई भाव नहीं दिखाया जा सकता। कृषक कभी कृत्रिम भाव नहीं दिखाता।',
    upstreamDown: 'AGMARKNET फ़ीड अभी उपलब्ध नहीं है। अंतिम सत्यापित स्नैपशॉट दिखाया जा रहा है।',
    cachedNote: 'अंतिम सत्यापित स्नैपशॉट (ऑफ़लाइन)',
    keyMissingShort: 'API कुंजी कॉन्फ़िगर नहीं',
    retry: 'पुनः प्रयास',
    modal: 'मॉडल भाव',
    min: 'न्यूनतम',
    max: 'अधिकतम',
    perQuintal: 'प्रति क्विंटल',
    perKg: 'प्रति किग्रा',
    market: 'मंडी',
    reported: 'रिपोर्ट दिनांक',
    detail: 'फसल विवरण',
    trend: 'भाव रुझान',
    trendEmpty: 'अभी पर्याप्त ऐतिहासिक रिकॉर्ड नहीं। दैनिक भाव सत्यापित होने पर रुझान बनेगा।',
    compare: 'मंडी तुलना',
    advisor: 'बिक्री सलाहकार',
    advisorHint: 'परिवहन-समायोजित शुद्ध आय प्रति मंडी',
    quantity: 'मात्रा (क्विंटल)',
    price: 'मॉडल भाव (₹/क्विंटल)',
    cultivation: 'खेती लागत (₹ कुल)',
    transport: 'परिवहन (₹)',
    loading: 'चढ़ाई/उतराई (₹)',
    marketFeePct: 'मंडी शुल्क (%)',
    storage: 'भंडारण (₹)',
    other: 'अन्य खर्च (₹)',
    gross: 'कुल आय',
    expenses: 'बिक्री खर्च',
    net: 'शुद्ध आय',
    profit: 'अनुमानित लाभ',
    profitNA: 'लाभ अनुमान के लिए खेती लागत भरें',
    bestMarket: 'सर्वोत्तम शुद्ध आय',
    aiTitle: 'AI मंडी सलाहकार',
    aiHint: 'केवल सत्यापित रिकॉर्ड से उत्तर',
    aiPlaceholder: 'जैसे: आज गेहूं का भाव क्या है?',
    ask: 'पूछें',
    askEmpty: 'मंडी भाव के बारे में प्रश्न लिखें।',
    alerts: 'भाव अलर्ट',
    alertsHint: 'भाव शर्त पूरी होने पर सूचित करें',
    addAlert: 'अलर्ट जोड़ें',
    alertAbove: 'भाव इससे ऊपर जाए',
    alertBelow: 'भाव इससे नीचे जाए',
    alertChange: 'भाव बदले (%)',
    condition: 'शर्त',
    threshold: 'सीमा',
    noAlerts: 'अभी कोई अलर्ट नहीं।',
    remove: 'हटाएं',
    fired: 'सक्रिय हुआ',
    source: 'डेटा स्रोत',
    lastSync: 'अंतिम सफल सिंक',
    disclaimer:
      'ये थोक मंडी भाव हैं, खुदरा नहीं। केवल जानकारी के लिए — कृषक किसी बिक्री मूल्य या लाभ की गारंटी नहीं देता।',
    close: 'बंद करें',
    records: 'रिकॉर्ड',
    filters: 'फ़िल्टर',
    state: 'राज्य',
    district: 'जिला',
    clearFilters: 'साफ़ करें',
    someMandi: 'मंडी',
  },
} as const;

export function MandiView({ language, activeFarm, onOpenMarketMap, onCreateAlert }: MandiViewProps) {
  const t = M[language];

  const [status, setStatus] = useState<MandiStatusResponse | null>(null);
  const [meta, setMeta] = useState<MandiPricesResponse | null>(null);
  const [records, setRecords] = useState<MandiRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [stateFilter, setStateFilter] = useState(activeFarm.state || 'Bihar');
  const [districtFilter, setDistrictFilter] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<MandiCategoryId>('all');

  const [selected, setSelected] = useState<MandiRecord | null>(null);
  const [history, setHistory] = useState<MandiHistoryPoint[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const [advisorQ, setAdvisorQ] = useState('');
  const [advisorBusy, setAdvisorBusy] = useState(false);
  const [advisorResult, setAdvisorResult] = useState<MarketAdvisorResponse | null>(null);

  const [alerts, setAlerts] = useState<MandiAlert[]>(() =>
    typeof window === 'undefined' ? [] : loadAlerts()
  );
  const [alertCommodity, setAlertCommodity] = useState('');
  const [alertType, setAlertType] = useState<MandiAlert['type']>('ABOVE');
  const [alertThreshold, setAlertThreshold] = useState('');
  const [alertFired, setAlertFired] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchMandiPrices({
        state: stateFilter || undefined,
        district: districtFilter || undefined,
        limit: 300,
      });
      setMeta(res);
      setRecords(res.records);
      if (res.code === 'MISSING_API_KEY' || res.status === 'UNAVAILABLE') {
        setError(res.code === 'MISSING_API_KEY' ? 'MISSING_KEY' : 'UNAVAILABLE');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load mandi prices.');
    } finally {
      setLoading(false);
    }
  }, [stateFilter, districtFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    fetchMandiStatus()
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);

  // Farm Context Engine: switching the active field re-scopes the mandi search
  // to that field's state, so a previous field's state filter never persists.
  useEffect(() => {
    setStateFilter(activeFarm.state || 'Bihar');
    setDistrictFilter('');
  }, [activeFarm.id, activeFarm.state]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter((r) => {
      if (category !== 'all' && r.category !== category) return false;
      if (!q) return true;
      return (
        r.commodity.toLowerCase().includes(q) ||
        r.market.toLowerCase().includes(q) ||
        r.district.toLowerCase().includes(q)
      );
    });
  }, [records, category, query]);

  const myCrops = useMemo(() => {
    const crop = (activeFarm.cropType || '').toLowerCase().trim();
    if (!crop) return [];
    const first = crop.split(/[\s(]/)[0];
    return records.filter(
      (r) => r.commodity.toLowerCase().includes(first) || r.commodity.toLowerCase().includes(crop)
    );
  }, [records, activeFarm.cropType]);

  const activeCategories = useMemo(() => {
    const present = new Set(records.map((r) => r.category));
    return MANDI_CATEGORIES.filter((c) => c.id === 'all' || present.has(c.id));
  }, [records]);

  const marketsForCommodity = useMemo(() => {
    if (!selected) return [];
    return records
      .filter(
        (r) =>
          r.commodity.toLowerCase() === selected.commodity.toLowerCase() &&
          (!selected.variety || r.variety.toLowerCase() === selected.variety.toLowerCase())
      )
      .sort((a, b) => b.modalPrice - a.modalPrice)
      .slice(0, 8);
  }, [records, selected]);

  // Load verified history for the selected commodity (trend + change alerts).
  useEffect(() => {
    if (!selected) {
      setHistory([]);
      return;
    }
    setHistoryLoading(true);
    fetchMandiHistory(selected.commodity, undefined, 90)
      .then((res) => setHistory(res.series))
      .catch(() => setHistory([]))
      .finally(() => setHistoryLoading(false));
  }, [selected]);

  // Evaluate persisted alerts against the freshly verified records.
  useEffect(() => {
    if (!records.length) return;
    const fired = new Set(alertFired);
    let changed = false;
    const updated = alerts.map((a) => {
      const match = records.find(
        (r) =>
          r.commodity.toLowerCase().includes(a.commodity.toLowerCase()) &&
          (!a.market || r.market.toLowerCase().includes(a.market.toLowerCase()))
      );
      if (!match) return a;
      const hit = a.type === 'ABOVE' ? match.modalPrice >= a.threshold : match.modalPrice <= a.threshold;
      if (!hit || fired.has(a.id)) return a;
      fired.add(a.id);
      changed = true;
      onCreateAlert({
        titleEn: `Mandi price alert: ${match.commodity}`,
        titleHi: `मंडी भाव अलर्ट: ${match.commodity}`,
        messageEn: `${match.commodity} at ${match.market} is ₹${formatINR(match.modalPrice, 'en')}/quintal (reported ${match.arrivalDate}), meeting your ₹${a.threshold} condition.`,
        messageHi: `${match.market} में ${match.commodity} का भाव ₹${formatINR(match.modalPrice, 'hi')}/क्विंटल है (रिपोर्ट ${match.arrivalDate}), जो आपकी ₹${a.threshold} शर्त को पूरा करता है।`,
        severity: 'INFO',
        farmId: activeFarm.id,
      });
      return { ...a, lastTriggeredAt: new Date().toISOString() };
    });
    if (changed) {
      setAlertFired(fired);
      setAlerts(updated);
      saveAlerts(updated);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [records]);

  const dataStatus = meta?.status ?? 'UNAVAILABLE';
  const isUnavailable = dataStatus === 'UNAVAILABLE' && !records.length;

  const runAdvisor = async () => {
    const q = advisorQ.trim();
    if (!q) {
      setAdvisorResult({ ok: false, grounded: false, answer: t.askEmpty, records: [] });
      return;
    }
    setAdvisorBusy(true);
    try {
      const res = await askMarketAdvisor(q, language, {
        state: stateFilter || undefined,
        district: districtFilter || undefined,
      });
      setAdvisorResult(res);
    } catch (err) {
      setAdvisorResult({
        ok: false,
        grounded: false,
        answer: err instanceof Error ? err.message : 'Market advisor failed.',
        records: [],
      });
    } finally {
      setAdvisorBusy(false);
    }
  };

  const addAlert = () => {
    const threshold = Number(alertThreshold);
    if (!alertCommodity.trim() || !Number.isFinite(threshold)) return;
    const next = [
      ...alerts,
      {
        id: `mandi-${Date.now()}`,
        commodity: alertCommodity.trim(),
        type: alertType,
        threshold,
        market: '',
        createdAt: new Date().toISOString(),
      },
    ];
    setAlerts(next);
    saveAlerts(next);
    setAlertCommodity('');
    setAlertThreshold('');
  };

  const removeAlert = (id: string) => {
    const next = alerts.filter((a) => a.id !== id);
    setAlerts(next);
    saveAlerts(next);
  };

  return (
    <div className="space-y-6">
      {/* ------------------------------------------------ Header + location */}
      <PremiumCard className="p-5">
        <SectionHeader
          icon={<IndianRupee className="size-5" />}
          title={t.title}
          subtitle={t.subtitle}
          action={
            <PremiumButton
              size="sm"
              variant="secondary"
              icon={<RefreshCw className={cx('size-4', loading && 'animate-spin')} />}
              onClick={() => void load()}
              magnetic={false}
            >
              {t.retry}
            </PremiumButton>
          }
        />

        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <PremiumInput
            label={t.state}
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            leading={<MapPin className="size-4" />}
            placeholder="Bihar"
          />
          <PremiumInput
            label={t.district}
            value={districtFilter}
            onChange={(e) => setDistrictFilter(e.target.value)}
            leading={<MapPin className="size-4" />}
            placeholder={activeFarm.district}
          />
          <PremiumInput
            label={t.searchPlaceholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            leading={<Search className="size-4" />}
            placeholder={t.searchPlaceholder}
          />
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {activeCategories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              aria-pressed={category === c.id}
              className={cx(
                'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors',
                category === c.id
                  ? 'bg-[color:var(--kr-accent-lime)] text-[color:var(--kr-brand-forest)] ring-1 ring-[color:var(--kr-brand-forest)]/25'
                  : 'bg-[color:var(--kr-surface-ivory)] text-[color:var(--kr-secondary-text)] hover:text-[color:var(--kr-premium-ink)]',
              )}
            >
              <span aria-hidden>{CATEGORY_ICON[c.id]}</span>
              <span className="whitespace-nowrap">{language === 'hi' ? c.hi : c.en}</span>
            </button>
          ))}
        </div>
      </PremiumCard>

      {/* ------------------------------------------------------ Status note */}
      {!loading && records.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className={cx(
              'inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold',
              dataStatus === 'LIVE'
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-700',
            )}
          >
            <span className="size-1.5 rounded-full bg-current" aria-hidden />
            {dataStatus === 'LIVE' ? 'LIVE' : t.cachedNote}
          </span>
          <span className="text-[color:var(--kr-secondary-text)]">
            {filtered.length} {t.records}
            {meta?.total ? ` / ${meta.total}` : ''}
          </span>
        </div>
      )}

      {/* ---------------------------------------------------- Blocking state */}
      {!loading && isUnavailable && (
        <PremiumCard className="border-amber-200 bg-amber-50/70 p-6">
          <div className="flex flex-col gap-2">
            <p className="kr-h3 text-amber-900">{t.unavailableTitle}</p>
            <p className="kr-body text-amber-900/85">
              {error === 'MISSING_KEY' ? t.missingKey : t.upstreamDown}
            </p>
            {status && !status.keyConfigured && (
              <p className="kr-caption text-amber-900/70">
                {t.source}: {MANDI_SOURCE_NAME}
              </p>
            )}
          </div>
        </PremiumCard>
      )}

      {loading && (
        <PremiumCard className="p-6">
          <div className="flex items-center gap-3 text-[color:var(--kr-secondary-text)]">
            <Loader2 className="size-5 animate-spin" />
            <span className="kr-body">{t.latest}…</span>
          </div>
        </PremiumCard>
      )}

      {/* ------------------------------------------------------ My crop prices */}
      {myCrops.length > 0 && (
        <section>
          <SectionHeader icon={<Sprout className="size-5" />} title={t.myCrops} subtitle={t.myCropsHint} />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {myCrops.slice(0, 6).map((r) => (
              <RateCard key={r.id} record={r} language={language} t={t} onOpen={() => setSelected(r)} />
            ))}
          </div>
        </section>
      )}

      {/* ------------------------------------------------- Latest mandi prices */}
      <section>
        <SectionHeader
          icon={<IndianRupee className="size-5" />}
          title={t.latest}
          action={
            onOpenMarketMap ? (
              <PremiumButton size="sm" variant="ghost" arrow onClick={onOpenMarketMap} magnetic={false}>
                {language === 'hi' ? 'नक्शा' : 'Map'}
              </PremiumButton>
            ) : undefined
          }
        />
        {!loading && filtered.length === 0 && !isUnavailable ? (
          <EmptyState title={t.noRecords} description={t.noRecordsDesc} icon={<Search className="size-6" />} />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.slice(0, 60).map((r) => (
              <RateCard key={r.id} record={r} language={language} t={t} onOpen={() => setSelected(r)} />
            ))}
          </div>
        )}
      </section>

      {/* --------------------------------------------------- Selling advisor */}
      <SellingAdvisor
        language={language}
        t={t}
        records={records}
        initialCommodity={activeFarm.cropType}
        expectedPrice={activeFarm.expectedPricePerQuintal}
        quantityQuintals={activeFarm.expectedYieldQuintalsPerHa * (activeFarm.areaHectares || 1)}
      />

      {/* ---------------------------------------------------- AI market advisor */}
      <PremiumCard className="p-5">
        <SectionHeader icon={<Sparkles className="size-5" />} title={t.aiTitle} subtitle={t.aiHint} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="flex-1">
            <PremiumInput
              value={advisorQ}
              onChange={(e) => setAdvisorQ(e.target.value)}
              placeholder={t.aiPlaceholder}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void runAdvisor();
              }}
            />
          </div>
          <PremiumButton loading={advisorBusy} onClick={() => void runAdvisor()} icon={<Sparkles className="size-4" />}>
            {t.ask}
          </PremiumButton>
        </div>
        {advisorResult && (
          <div className="mt-3 rounded-2xl bg-[color:var(--kr-surface-ivory)] p-4">
            <p className="kr-body whitespace-pre-wrap text-[color:var(--kr-premium-ink)]">{advisorResult.answer}</p>
            {advisorResult.records.length > 0 && (
              <ul className="mt-3 space-y-1.5">
                {advisorResult.records.slice(0, 5).map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[color:var(--kr-premium-ink)]">
                      {commodityLabel(r.commodity, language)} · {r.market}
                    </span>
                    <span className="kr-num text-[color:var(--kr-secondary-text)]">
                      ₹{formatINR(r.modalPrice, language)}/{language === 'hi' ? 'क्विंटल' : 'quintal'} · {r.arrivalDate}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </PremiumCard>

      {/* -------------------------------------------------------- Price alerts */}
      <PremiumCard className="p-5">
        <SectionHeader icon={<Bell className="size-5" />} title={t.alerts} subtitle={t.alertsHint} />
        <div className="grid gap-2 sm:grid-cols-3">
          <PremiumInput
            label={t.allCommodities}
            value={alertCommodity}
            onChange={(e) => setAlertCommodity(e.target.value)}
            placeholder={activeFarm.cropType || 'Wheat'}
          />
          <label className="block">
            <span className="kr-label mb-1.5 block">{t.condition}</span>
            <select
              value={alertType}
              onChange={(e) => setAlertType(e.target.value as MandiAlert['type'])}
              className="kr-field"
            >
              <option value="ABOVE">{t.alertAbove}</option>
              <option value="BELOW">{t.alertBelow}</option>
            </select>
          </label>
          <PremiumInput
            label={t.threshold}
            type="number"
            inputMode="numeric"
            value={alertThreshold}
            onChange={(e) => setAlertThreshold(e.target.value)}
            placeholder="2700"
          />
        </div>
        <div className="mt-3">
          <PremiumButton size="sm" onClick={addAlert} icon={<Bell className="size-4" />}>
            {t.addAlert}
          </PremiumButton>
        </div>
        <ul className="mt-4 space-y-2">
          {alerts.length === 0 && <li className="kr-caption">{t.noAlerts}</li>}
          {alerts.map((a) => (
            <li
              key={a.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[color:var(--kr-surface-ivory)] px-3.5 py-2.5"
            >
              <span className="text-sm font-semibold text-[color:var(--kr-premium-ink)]">
                {a.commodity} {a.type === 'ABOVE' ? '≥' : '≤'} ₹{formatINR(a.threshold, language)}/{language === 'hi' ? 'क्विंटल' : 'quintal'}
              </span>
              <span className="flex items-center gap-2">
                {a.lastTriggeredAt && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[0.65rem] font-bold text-emerald-700">
                    {t.fired}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => removeAlert(a.id)}
                  className="text-xs font-semibold text-red-600"
                >
                  {t.remove}
                </button>
              </span>
            </li>
          ))}
        </ul>
      </PremiumCard>

      {/* ----------------------------------------------------- Source + footer */}
      <PremiumCard className="p-5">
        <div className="space-y-1 text-xs text-[color:var(--kr-secondary-text)]">
          <p className="font-semibold text-[color:var(--kr-premium-ink)]">{t.source}</p>
          <p>
            <a href={MANDI_SOURCE_URL} target="_blank" rel="noreferrer" className="underline">
              {MANDI_SOURCE_NAME}
            </a>
          </p>
          <p>
            {t.lastSync}: {meta?.fetchedAt ? new Date(meta.fetchedAt).toLocaleString(language === 'hi' ? 'hi-IN' : 'en-IN') : '—'}
          </p>
          {status && (
            <p>
              {language === 'hi' ? 'सत्यापित इतिहास बिंदु' : 'Verified history points'}: {status.historyPoints}
            </p>
          )}
          <p className="pt-1">{t.disclaimer}</p>
        </div>
      </PremiumCard>

      {/* ------------------------------------------------------- Detail sheet */}
      <AnimatePresence>
        {selected && (
          <div
            className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center"
            role="dialog"
            aria-modal="true"
            aria-label={t.detail}
          >
            <button type="button" aria-label={t.close} className="absolute inset-0" onClick={() => setSelected(null)} />
            <motion.div
              initial={{ y: '100%', opacity: 0.6 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: '100%', opacity: 0 }}
              transition={{ type: 'spring', stiffness: 320, damping: 34 }}
              className="relative max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border-t border-white/60 bg-[color:var(--kr-warm-ivory)] p-5 shadow-2xl sm:rounded-3xl sm:border"
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h3 className="kr-h2">{commodityLabel(selected.commodity, language)}</h3>
                  <p className="kr-caption">
                    {selected.market} · {selected.district}, {selected.state}
                    {selected.variety ? ` · ${selected.variety}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  aria-label={t.close}
                  className="inline-flex size-9 items-center justify-center rounded-xl border border-[color:var(--kr-soft-border)] bg-white"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <PriceStat label={t.modal} value={selected.modalPrice} language={language} tone="emerald" />
                <PriceStat label={t.min} value={selected.minPrice} language={language} />
                <PriceStat label={t.max} value={selected.maxPrice} language={language} />
              </div>
              <p className="kr-caption mt-2">
                ₹{formatINR(quintalToKg(selected.modalPrice), language)} {KG_LABEL[language]} · {t.reported}:{' '}
                {selected.arrivalDate}
              </p>

              <div className="mt-5">
                <p className="kr-h3 mb-2">{t.trend}</p>
                {historyLoading ? (
                  <div className="kr-skeleton h-40 w-full" />
                ) : history.length >= 2 ? (
                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={history}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(16,61,45,0.10)" />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                        <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={54} />
                        <Tooltip
                          formatter={(v) => [`₹${formatINR(Number(v), language)}`, t.modal]}
                          labelFormatter={(l) => `${t.reported}: ${l}`}
                        />
                        <Line type="monotone" dataKey="modalPrice" stroke="#3f8f5b" strokeWidth={2.4} dot={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="kr-caption">{t.trendEmpty}</p>
                )}
              </div>

              <div className="mt-5">
                <p className="kr-h3 mb-2">{t.compare}</p>
                <ul className="space-y-1.5">
                  {marketsForCommodity.map((r) => (
                    <li
                      key={r.id}
                      className={cx(
                        'flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5',
                        r.id === selected.id
                          ? 'bg-[color:var(--kr-accent-lime)]/25 ring-1 ring-[color:var(--kr-brand-forest)]/20'
                          : 'bg-[color:var(--kr-surface-ivory)]',
                      )}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-[color:var(--kr-premium-ink)]">
                          {r.market}
                        </span>
                        <span className="kr-caption block truncate">{r.district}</span>
                      </span>
                      <span className="kr-num text-sm font-bold text-[color:var(--kr-deep-emerald)]">
                        ₹{formatINR(r.modalPrice, language)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ------------------------------------------------------------ Rate card */
function RateCard({
  record,
  language,
  t,
  onOpen,
}: {
  record: MandiRecord;
  language: Lang;
  t: (typeof M)[Lang];
  onOpen: () => void;
}) {
  return (
    <PremiumCard
      interactive
      tone="plain"
      className="cursor-pointer p-4"
      onClick={onOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onOpen();
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-[color:var(--kr-premium-ink)]">
            {commodityLabel(record.commodity, language)}
          </p>
          <p className="kr-caption truncate">
            {record.market} · {record.district}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-[color:var(--kr-surface-ivory)] px-2 py-0.5 text-[0.65rem] font-semibold text-[color:var(--kr-secondary-text)]">
          {record.variety || record.grade || '—'}
        </span>
      </div>

      <div className="mt-3 flex items-end justify-between gap-2">
        <div>
          <p className="kr-num text-2xl font-bold text-[color:var(--kr-deep-emerald)]">
            ₹{formatINR(record.modalPrice, language)}
          </p>
          <p className="kr-caption">
            {QUINTAL_LABEL[language]} · ₹{formatINR(quintalToKg(record.modalPrice), language)} {KG_LABEL[language]}
          </p>
        </div>
        <ChevronRight className="size-5 shrink-0 text-[color:var(--kr-secondary-text)]" />
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-[color:var(--kr-soft-border)] pt-2.5 text-xs">
        <span className="text-[color:var(--kr-secondary-text)]">
          {t.min} ₹{formatINR(record.minPrice, language)} · {t.max} ₹{formatINR(record.maxPrice, language)}
        </span>
        <span className="inline-flex items-center gap-1 text-[color:var(--kr-secondary-text)]">
          <CalendarDays className="size-3.5" />
          {record.arrivalDate}
        </span>
      </div>
    </PremiumCard>
  );
}

function PriceStat({
  label,
  value,
  language,
  tone = 'plain',
}: {
  label: string;
  value: number;
  language: Lang;
  tone?: 'plain' | 'emerald';
}) {
  return (
    <div
      className={cx(
        'rounded-2xl px-3 py-2.5',
        tone === 'emerald' ? 'bg-[color:var(--kr-accent-lime)]/25' : 'bg-[color:var(--kr-surface-ivory)]',
      )}
    >
      <p className="kr-caption">{label}</p>
      <p className="kr-num text-lg font-bold text-[color:var(--kr-premium-ink)]">₹{formatINR(value, language)}</p>
    </div>
  );
}

/* ------------------------------------------------------ Selling advisor */
function SellingAdvisor({
  language,
  t,
  records,
  initialCommodity,
  expectedPrice,
  quantityQuintals,
}: {
  language: Lang;
  t: (typeof M)[Lang];
  records: MandiRecord[];
  initialCommodity: string;
  expectedPrice: number;
  quantityQuintals: number;
}) {
  const [commodity, setCommodity] = useState(initialCommodity || '');
  const [quantity, setQuantity] = useState(String(Math.round(quantityQuintals) || 20));
  const [price, setPrice] = useState(String(Math.round(expectedPrice) || ''));
  const [cultivation, setCultivation] = useState('');
  const [transport, setTransport] = useState('');
  const [loading, setLoading] = useState('');
  const [marketFeePct, setMarketFeePct] = useState('');
  const [storage, setStorage] = useState('');

  const num = (v: string) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };

  const result = useMemo(
    () =>
      computeSellingEconomics({
        quantityQuintals: num(quantity),
        modalPrice: num(price),
        cultivationCost: cultivation ? num(cultivation) : undefined,
        transportCost: num(transport),
        loadingCost: num(loading),
        marketFeePercent: num(marketFeePct),
        storageCost: num(storage),
      }),
    [quantity, price, cultivation, transport, loading, marketFeePct, storage]
  );

  const ranked = useMemo(() => {
    const q = commodity.trim().toLowerCase();
    const matches = q
      ? records.filter((r) => r.commodity.toLowerCase().includes(q.split(/[\s(]/)[0]))
      : [];
    return matches
      .map((r) => ({
        record: r,
        ...computeSellingEconomics({
          quantityQuintals: num(quantity),
          modalPrice: r.modalPrice,
          transportCost: num(transport),
          loadingCost: num(loading),
          marketFeePercent: num(marketFeePct),
          storageCost: num(storage),
        }),
      }))
      .sort((a, b) => b.netRevenue - a.netRevenue)
      .slice(0, 5);
  }, [records, commodity, quantity, transport, loading, marketFeePct, storage]);

  return (
    <PremiumCard className="p-5">
      <SectionHeader icon={<Calculator className="size-5" />} title={t.advisor} subtitle={t.advisorHint} />

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <PremiumInput label={t.allCommodities} value={commodity} onChange={(e) => setCommodity(e.target.value)} />
        <PremiumInput label={t.quantity} type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        <PremiumInput label={t.price} type="number" value={price} onChange={(e) => setPrice(e.target.value)} />
        <PremiumInput label={t.cultivation} type="number" value={cultivation} onChange={(e) => setCultivation(e.target.value)} />
        <PremiumInput label={t.transport} type="number" value={transport} onChange={(e) => setTransport(e.target.value)} />
        <PremiumInput label={t.loading} type="number" value={loading} onChange={(e) => setLoading(e.target.value)} />
        <PremiumInput label={t.marketFeePct} type="number" value={marketFeePct} onChange={(e) => setMarketFeePct(e.target.value)} />
        <PremiumInput label={t.storage} type="number" value={storage} onChange={(e) => setStorage(e.target.value)} />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
        <PriceStat label={t.gross} value={result.grossRevenue} language={language} />
        <PriceStat label={t.expenses} value={result.totalSellingExpenses} language={language} />
        <PriceStat label={t.net} value={result.netRevenue} language={language} tone="emerald" />
        {result.estimatedProfit != null ? (
          <PriceStat label={t.profit} value={result.estimatedProfit} language={language} />
        ) : (
          <div className="rounded-2xl bg-[color:var(--kr-surface-ivory)] px-3 py-2.5">
            <p className="kr-caption">{t.profit}</p>
            <p className="text-xs font-medium text-[color:var(--kr-secondary-text)]">{t.profitNA}</p>
          </div>
        )}
      </div>

      {ranked.length > 0 && (
        <div className="mt-4">
          <p className="kr-h3 mb-2">{t.bestMarket}</p>
          <ul className="space-y-1.5">
            {ranked.map(({ record, netRevenue }, i) => (
              <li
                key={record.id}
                className="flex items-center justify-between gap-2 rounded-2xl bg-[color:var(--kr-surface-ivory)] px-3.5 py-2.5"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-[color:var(--kr-deep-emerald)]">
                    {i + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-[color:var(--kr-premium-ink)]">
                      {record.market}
                    </span>
                    <span className="kr-caption block truncate">
                      ₹{formatINR(record.modalPrice, language)}/{QUINTAL_LABEL[language]}
                    </span>
                  </span>
                </span>
                <span className="flex items-center gap-1.5">
                  {i === 0 ? <TrendingUp className="size-4 text-emerald-600" /> : <TrendingDown className="size-4 text-[color:var(--kr-secondary-text)]" />}
                  <span className="kr-num text-sm font-bold text-[color:var(--kr-deep-emerald)]">
                    ₹{formatINR(netRevenue, language)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </PremiumCard>
  );
}
