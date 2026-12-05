import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Bell,
  Calculator,
  Camera,
  Contrast,
  FileText,
  Globe,
  Home,
  IndianRupee,
  LandPlot,
  Layers,
  MapPin,
  Menu,
  Settings,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import './i18n/i18n';
import { auth, db, handleFirestoreError, OperationType } from './services/firebase';
import {
  DEFAULT_LAND_ALERT_PREFS,
  DEMO_ALERTS,
  DEMO_FARMS,
  DEMO_OBSERVATIONS,
  type AlertItem,
  type BoundarySource,
  type CropScreeningRecord,
  type FarmRecord,
  type LandVerificationStatus,
  type ObservationRecord,
  type SavedScenarioRecord,
} from './services/demoData';
import { describeWeatherCode, fetchFarmWeather, type LiveWeatherData } from './services/weatherService';
import {
  clearOfflineAction,
  enqueueOfflineAction,
  listOfflineActions,
  loadCachedState,
  saveCachedState,
} from './services/offlineDb';
import { calculateFinancialScenario } from './utils/financialSimulator';
import { evaluateDeterministicCropRisk } from './utils/riskEngine';
import {
  buildMarketOutlook,
  describeFitBand,
  recommendCropsForPlot,
  type MarketOutlookInput,
  type SowingRecommendationItem,
} from './utils/sowingAdvisor';
import { fetchMandiPrices } from './services/mandiService';
import {
  buildDeterministicPlan,
  loadActionHistory,
  loadDailyActionPlan,
  recordActionCompletion,
  type ActionCompletionRecord,
} from './services/actionPlanService';
import {
  computeIrrigationAdvice,
  type FarmerMoistureReading,
  type IrrigationLogEntry,
} from './utils/irrigationAdvisor';
import type { DailyAction, DailyActionPlan } from './utils/dailyActionPlan';
import { generatePlotLinkedAlerts, formatKhataKhesraTagHi, formatKhataKhesraTag } from './utils/plotAlerts';
import {
  calculatePolygonCentroid,
  calculatePolygonPerimeterM,
  type LatLngPoint,
} from './utils/geo';
import { runMonitoringCycle } from './utils/monitoringEngine';
import {
  summarizeRisk,
  toAlertCandidate,
  type AlertCandidate,
  type FarmRiskResult,
} from './utils/farmRiskEngine';
import {
  severityRank,
  type DisasterType,
  type ForecastHorizon,
  type RiskSeverity,
} from './utils/disasterIntelligence';
import {
  DEFAULT_NOTIFICATION_PREFS,
  buildNotifications,
  buildEscalationNotification,
  fetchNotificationsOnce,
  loadLocalNotifications,
  loadLocalPrefs,
  markAllNotificationsRead as markAllNotificationsReadDb,
  markNotificationRead as markNotificationReadDb,
  persistNotifications,
  persistPreferences,
  recordDelivery,
  saveLocalNotifications,
  saveLocalPrefs,
  subscribeNotifications,
  type KrishakNotification,
  type NotificationPreferences,
} from './services/notifications';
import {
  buildHistoryEntry,
  fetchRiskHistory,
  loadLocalRiskHistory,
  persistRiskHistory,
  type RiskHistoryEntry,
} from './services/riskHistory';
import type { VoiceAction } from './utils/voiceCommands';
import type { MandiAlertDraft } from './components/MandiView';
import {
  requestBrowserLiveCoordinates,
  reverseGeocodeCoordinates,
  type ReverseGeocodeResult,
} from './services/locationPlotService';
import { exportBilingualFarmReportPdf } from './services/reportPdf';
import { shouldLaunchAppExperience } from './utils/appRuntime';
import { AnimatePresence } from 'motion/react';
import { AppSplash } from './components/AppSplash';
import { AppStatusBar } from './components/AppStatusBar';
import {
  AppSidebar,
  AppTopbar,
  LandSelector,
  MobileBottomNav,
  MobileHeader,
  MoreSheet,
  type ShellNavGroup,
} from './components/AppShell';
import { OnboardingCarousel } from './components/OnboardingCarousel';
import { AuthScreen } from './components/AuthScreen';
import PermissionSetupScreen, { PERMISSION_SETUP_FLAG } from './components/PermissionSetupScreen';
import { DashboardView, type NavTab } from './components/DashboardView';
import { RiskShieldView } from './components/RiskShieldView';
import { FarmProfileView } from './components/FarmProfileView';
import { NotificationCenter } from './components/NotificationCenter';
import { ReportsAlertsView } from './components/ReportsAlertsView';
import { VoiceAssistantOrb } from './components/VoiceAssistantOrb';
import { PWAInstallButton, useOnlineStatus } from './components/PWAInstallButton';
import { KhataKhesraMarkerModal } from './components/KhataKhesraMarkerModal';
import { UserProfileMenu } from './components/UserProfileMenu';

/* --------------------------------------------------------------------------
   Phase 21 — route-based code splitting.
   The cinematic landing page and the heavy map / chart modules are loaded on
   demand, so the installed application never downloads the marketing bundle
   and first paint stays small on basic Android devices.
   -------------------------------------------------------------------------- */
const LandingPage = React.lazy(() =>
  import('./components/LandingPage').then((m) => ({ default: m.LandingPage })),
);
const FarmsManagerView = React.lazy(() =>
  import('./components/FarmsManagerView').then((m) => ({ default: m.FarmsManagerView })),
);
const CropCareView = React.lazy(() =>
  import('./components/CropCareView').then((m) => ({ default: m.CropCareView })),
);
const FinancialSimulatorView = React.lazy(() =>
  import('./components/FinancialSimulatorView').then((m) => ({ default: m.FinancialSimulatorView })),
);
const DisasterIntelligenceView = React.lazy(() =>
  import('./components/DisasterIntelligenceView').then((m) => ({ default: m.DisasterIntelligenceView })),
);
const SavedLandsView = React.lazy(() =>
  import('./components/SavedLandsView').then((m) => ({ default: m.SavedLandsView })),
);
const DigitalTwinView = React.lazy(() =>
  import('./components/DigitalTwinView').then((m) => ({ default: m.DigitalTwinView })),
);
const MandiView = React.lazy(() =>
  import('./components/MandiView').then((m) => ({ default: m.MandiView })),
);

/** Lightweight, non-blocking placeholder shown while a lazy module loads. */
function ModuleFallback() {
  return (
    <div className="flex min-h-[45vh] items-center justify-center" role="status" aria-live="polite">
      <span className="size-8 animate-spin rounded-full border-2 border-[color:var(--kr-app-border)] border-t-[color:var(--kr-accent-lime)]" />
    </div>
  );
}

export default function App() {
  const { t, i18n } = useTranslation();
  const isOnline = useOnlineStatus();

  const initialAutostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  /**
   * Spec Phase 2 — the installed app (or the dedicated /app route) launches the
   * application experience; a plain browser visit keeps the cinematic website.
   */
  const appExperience =
    typeof window !== 'undefined' && (shouldLaunchAppExperience() || initialAutostart);

  const [stage, setStage] = useState<'landing' | 'onboarding' | 'auth' | 'app'>(
    initialAutostart ? 'app' : 'landing'
  );
  const [isDemoMode, setIsDemoMode] = useState<boolean>(initialAutostart);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  // Spec Phase 3 — the splash hides only after real initialization completes.
  const [splashDone, setSplashDone] = useState(!appExperience);
  const splashStartRef = useRef<number>(Date.now());

  const [language, setLanguage] = useState<'en' | 'hi'>(
    i18n.language === 'hi' ? 'hi' : 'en'
  );
  const [highContrast, setHighContrast] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [villageSearchQuery, setVillageSearchQuery] = useState('');
  const [disasterHighRiskOnly, setDisasterHighRiskOnly] = useState(false);
  // Phase 11/22 — bump to open the KRISHAK AI assistant from a land card.
  const [assistantOpenSignal, setAssistantOpenSignal] = useState(0);

  const initialSavedName =
    typeof window !== 'undefined' ? window.localStorage.getItem('krishak_farmer_name') || '' : '';

  const [customFarmerName, setCustomFarmerName] = useState<string>(initialSavedName);
  const [farms, setFarms] = useState<FarmRecord[]>(() =>
    initialSavedName
      ? DEMO_FARMS.map((f, idx) => ({
          ...f,
          farmerName: initialSavedName,
          farmName: idx === 0 ? `${initialSavedName}'s ${f.farmName}` : f.farmName,
        }))
      : DEMO_FARMS
  );
  const [activeFarmId, setActiveFarmId] = useState<string>(DEMO_FARMS[0].id);
  const [khataModalOpen, setKhataModalOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('krishak_sidebar_collapsed') === '1';
  });
  // Shell breakpoint — one header is rendered at a time so global actions
  // (notification bell, language toggle, profile) never appear twice in the DOM.
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.matchMedia('(min-width: 1024px)').matches
  );
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const handle = () => setIsDesktop(mq.matches);
    mq.addEventListener('change', handle);
    return () => mq.removeEventListener('change', handle);
  }, []);
  const [profilePhoto, setProfilePhoto] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return window.localStorage.getItem('krishak_user_photo') || '';
  });
  const [readAlertIds, setReadAlertIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem('krishak_read_alerts');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [baseAlerts, setBaseAlerts] = useState<AlertItem[]>(DEMO_ALERTS);
  const [observations, setObservations] = useState<ObservationRecord[]>(DEMO_OBSERVATIONS);
  const [screenings, setScreenings] = useState<CropScreeningRecord[]>([]);
  const [scenarios, setScenarios] = useState<SavedScenarioRecord[]>([]);
  /** Spec §9 — verified mandi signals fed into the market-aware crop planner. */
  const [marketSignals, setMarketSignals] = useState<MarketOutlookInput[]>([]);

  const [weather, setWeather] = useState<LiveWeatherData | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  /** Bumped by the manual refresh button to re-run the weather fetch effect. */
  const [weatherRefreshKey, setWeatherRefreshKey] = useState(0);
  /**
   * Spec §1 — when the farmer has not saved a field yet, live weather follows the
   * device location instead of a hardcoded default. Populated only when location
   * permission is ALREADY granted, so it never fires a surprise prompt outside the
   * permission setup screen.
   */
  const [deviceWeatherCoords, setDeviceWeatherCoords] = useState<{ lat: number; lng: number } | null>(
    null
  );
  /** First-time permission setup sheet (spec §5). */
  const [permissionSetupOpen, setPermissionSetupOpen] = useState(false);
  const [liveLocationBusy, setLiveLocationBusy] = useState(false);
  const [liveLocationError, setLiveLocationError] = useState<string | null>(null);
  const [liveLocationSuccess, setLiveLocationSuccess] = useState<string | null>(null);
  // Phase 1 — GPS only supplies a *location*; the farmer must draw the boundary.
  const [pendingLiveLocation, setPendingLiveLocation] = useState<{
    lat: number;
    lng: number;
    accuracyM: number;
    geoInfo: ReverseGeocodeResult | null;
  } | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);

  // ---- Spec §9/§11: daily action plan + irrigation intelligence state ----
  const [dailyActionPlan, setDailyActionPlan] = useState<DailyActionPlan | null>(null);
  const [dailyActionPlanLoading, setDailyActionPlanLoading] = useState(false);
  const [dailyActionPlanError, setDailyActionPlanError] = useState<string | null>(null);
  const [actionHistory, setActionHistory] = useState<ActionCompletionRecord[]>([]);
  const [irrigationLogs, setIrrigationLogs] = useState<IrrigationLogEntry[]>([]);
  const [moistureByFarm, setMoistureByFarm] = useState<Record<string, FarmerMoistureReading>>({});

  // ---- Phase 8/9/10/15/17: smart alerts + background monitoring state ----
  const [notifications, setNotifications] = useState<KrishakNotification[]>(() =>
    loadLocalNotifications()
  );
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>(() =>
    loadLocalPrefs('demo-user')
  );
  const [riskHistory, setRiskHistory] = useState<RiskHistoryEntry[]>(() => loadLocalRiskHistory());
  const [monitoringStatus, setMonitoringStatus] = useState<{
    label: string;
    lastEvalAt: string | null;
    nextEvalAt: string | null;
    intervalMinutes: number;
    errors: string[];
    source: 'backend' | 'local';
  }>({
    label: 'IDLE',
    lastEvalAt: null,
    nextEvalAt: null,
    intervalMinutes: 30,
    errors: [],
    source: 'local',
  });
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [disasterInitialHazard, setDisasterInitialHazard] = useState<DisasterType | undefined>(
    undefined
  );
  const previousSeverityRef = useRef<Record<string, RiskSeverity>>({});
  const notifiedDeliveryRef = useRef<Set<string>>(new Set());
  const mainRef = useRef<HTMLElement | null>(null);

  const activeFarm = useMemo(
    () => farms.find((f) => f.id === activeFarmId) || farms[0] || DEMO_FARMS[0],
    [farms, activeFarmId]
  );

  // Compute deterministic Crop Risk Shield whenever active farm or weather updates
  const riskAssessment = useMemo(() => {
    if (!weather) return null;
    return evaluateDeterministicCropRisk({
      cropType: activeFarm.cropType,
      cropStage: activeFarm.cropStage,
      drainageCondition: activeFarm.drainageCondition,
      irrigationMethod: activeFarm.irrigationMethod,
      currentTempC: weather.currentTempC,
      humidityPct: weather.humidityPct,
      windKmh: weather.windKmh,
      dailyForecast: weather.daily,
    });
  }, [activeFarm, weather]);

  // Spec §9 — fetch verified AGMARKNET signals for the active land's state/district.
  // Best-effort only: with no API key or no connectivity this resolves to an empty
  // list and the planner simply shows "no verified price available" — never a guess.
  useEffect(() => {
    let cancelled = false;
    fetchMandiPrices({
      state: activeFarm.state || 'Bihar',
      district: activeFarm.district || undefined,
      limit: 300,
    })
      .then((res) => {
        if (!cancelled) setMarketSignals(buildMarketOutlook(res.records ?? []));
      })
      .catch(() => {
        if (!cancelled) setMarketSignals([]);
      });
    return () => {
      cancelled = true;
    };
  }, [activeFarm.state, activeFarm.district]);

  // Compute deterministic Indian crop sowing recommendations for the active parcel
  const sowingPlan = useMemo(
    () =>
      recommendCropsForPlot({
        soilType: activeFarm.soilType,
        drainageCondition: activeFarm.drainageCondition,
        irrigationMethod: activeFarm.irrigationMethod,
        currentTempC: weather?.currentTempC,
        dailyForecast: weather?.daily,
        marketOutlook: marketSignals,
      }),
    [activeFarm.soilType, activeFarm.drainageCondition, activeFarm.irrigationMethod, weather, marketSignals]
  );

  // Farmer-reported field moisture is kept separate from any modeled moisture.
  const farmerMoisture: FarmerMoistureReading = moistureByFarm[activeFarm.id] ?? 'UNKNOWN';

  // Spec §11 — Smart Irrigation Intelligence (ETc = Kc × ET0 when ET0 exists).
  const irrigationAdvice = useMemo(
    () =>
      computeIrrigationAdvice({
        cropType: activeFarm.cropType,
        cropStage: activeFarm.cropStage,
        areaHectares: activeFarm.areaHectares,
        drainageCondition: activeFarm.drainageCondition,
        irrigationMethod: activeFarm.irrigationMethod,
        et0Mm: weather?.et0Mm ?? null,
        dailyForecast: weather?.daily,
        farmerMoisture,
        et0Source: weather ? `${weather.provider} ET0 (FAO-56)` : undefined,
      }),
    [activeFarm, weather, farmerMoisture]
  );

  // Generate dynamic plot-linked updates & alerts tagged with Khata/Khesra & live weather
  const alerts = useMemo(
    () =>
      generatePlotLinkedAlerts({
        farms,
        activeFarm,
        weather,
        risk: riskAssessment,
        sowingPlan,
        readAlertIds,
        existingAlerts: baseAlerts,
      }),
    [farms, activeFarm, weather, riskAssessment, sowingPlan, readAlertIds, baseAlerts]
  );

  // Keep the latest notifications / prefs reachable from async callbacks.
  const notifPrefsRef = useRef<NotificationPreferences>(notifPrefs);
  notifPrefsRef.current = notifPrefs;
  const notificationsRef = useRef<KrishakNotification[]>(notifications);
  notificationsRef.current = notifications;

  /**
   * Central risk-ingestion pipeline (Phase 8 / 9 / 10 / 15 / 17).
   * Turns validated farm-risk results into persisted notifications + a
   * risk-history entry, and raises browser push for elevated risks.
   */
  const ingestCycle = (
    results: FarmRiskResult[],
    horizon: ForecastHorizon,
    dataFreshness: 'LIVE' | 'CACHED' | 'UNAVAILABLE',
    backendCandidates?: AlertCandidate[],
    assessedAt?: string
  ) => {
    const uid = user?.uid || (isDemoMode ? 'demo-user' : 'local-user');
    const prefs = notifPrefsRef.current;
    const existing = new Set(notificationsRef.current.map((n) => n.dedupKey));

    // Escalations vs the previous cycle snapshot.
    const escalations = results
      .map((r) => {
        const key = `${r.farmId}::${r.hazardType}`;
        const prev = previousSeverityRef.current[key];
        previousSeverityRef.current[key] = r.severity;
        if (prev && severityRank(r.severity) > severityRank(prev)) {
          return { farmId: r.farmId, farmName: r.farmName, hazardType: r.hazardType, from: prev, to: r.severity, riskScore: r.riskScore, horizon: r.horizon };
        }
        return null;
      })
      .filter((e): e is NonNullable<typeof e> => e !== null);

    const candidates: AlertCandidate[] =
      backendCandidates ??
      results.map((r) => toAlertCandidate(r)).filter((c): c is AlertCandidate => c !== null);

    const built = buildNotifications({
      userId: uid,
      candidates,
      existingDedupKeys: existing,
      prefs,
      language,
      isDemo: isDemoMode,
    });

    const escalationNotifs = escalations.map((e) =>
      buildEscalationNotification({
        userId: uid,
        farmId: e.farmId,
        farmName: e.farmName,
        hazardType: e.hazardType,
        from: e.from,
        to: e.to,
        riskScore: e.riskScore,
        horizon: e.horizon,
        sourceLabel: 'KRISHAK background farm monitoring',
        isDemo: isDemoMode,
        language,
      })
    );

    const fresh = [...built, ...escalationNotifs].filter((n) => !existing.has(n.dedupKey));

    if (fresh.length > 0) {
      const next = [...fresh, ...notificationsRef.current].slice(0, 200);
      setNotifications(next);
      saveLocalNotifications(next);

      if (user && !isDemoMode && isOnline) {
        void persistNotifications(fresh).catch(() => {});
        fresh.forEach((n) =>
          n.deliveryChannels.forEach((ch) =>
            void recordDelivery(n.id, uid, ch, n.deliveryStatus).catch(() => {})
          )
        );
      }

      const canPush =
        prefs.browserPushEnabled &&
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted';
      if (canPush) {
        fresh
          .filter((n) => !n.isDemo && (n.severity === 'HIGH' || n.severity === 'SEVERE'))
          .slice(0, 3)
          .forEach((n) => {
            if (notifiedDeliveryRef.current.has(n.id)) return;
            notifiedDeliveryRef.current.add(n.id);
            try {
              // eslint-disable-next-line no-new
              new Notification(`${n.titleEn} / ${n.titleHi}`, {
                body: `${n.messageEn}\n${n.messageHi}`,
                tag: n.dedupKey,
              });
            } catch {
              /* notification construction blocked — non-fatal */
            }
          });
      }
    }

    const entry = buildHistoryEntry({
      userId: uid,
      assessedAt: assessedAt ?? new Date().toISOString(),
      horizon,
      dataFreshness,
      isDemo: isDemoMode,
      summary: summarizeRisk(results),
      results,
    });
    setRiskHistory((prev) => [entry, ...prev.filter((p) => p.id !== entry.id)].slice(0, 40));
    void persistRiskHistory(entry, { userId: user?.uid ?? null, online: isOnline && !isDemoMode });
  };

  // ---- Notification subscription + persistence hydration (Phase 9) ----
  useEffect(() => {
    const uid = user?.uid || (isDemoMode ? 'demo-user' : '');
    setNotifPrefs(loadLocalPrefs(uid || 'demo-user'));

    if (user && !isDemoMode) {
      const unsub = subscribeNotifications(user.uid, (items) => {
        setNotifications(items);
        saveLocalNotifications(items);
      });
      void fetchNotificationsOnce(user.uid)
        .then((items) => {
          if (items.length > 0) {
            setNotifications(items);
            saveLocalNotifications(items);
          }
        })
        .catch(() => {});
      void fetchRiskHistory(user.uid)
        .then((h) => {
          if (h.length > 0) setRiskHistory(h);
        })
        .catch(() => {});
      return unsub;
    }
    setNotifications(loadLocalNotifications());
    setRiskHistory(loadLocalRiskHistory());
    return undefined;
  }, [user, isDemoMode]);

  // ---- Register with the backend monitoring job + poll its status (Phase 8) ----
  const lastIngestedEvalRef = useRef<string | null>(null);
  useEffect(() => {
    if (stage !== 'app') return;
    const uid = user?.uid || (isDemoMode ? 'demo-user' : '');
    if (!uid) return;
    let cancelled = false;

    const applyStatus = (data: {
      intervalMinutes?: number;
      status?: {
        status?: string;
        lastEvalAt?: string | null;
        nextEvalAt?: string | null;
        errors?: string[];
        horizon?: ForecastHorizon;
        dataFreshness?: 'LIVE' | 'CACHED' | 'UNAVAILABLE';
        assessments?: FarmRiskResult[];
        candidates?: AlertCandidate[];
      };
    }) => {
      if (cancelled || !data?.status) return;
      const s = data.status;
      setMonitoringStatus({
        label: s.status ?? 'IDLE',
        lastEvalAt: s.lastEvalAt ?? null,
        nextEvalAt: s.nextEvalAt ?? null,
        intervalMinutes: data.intervalMinutes ?? 30,
        errors: Array.isArray(s.errors) ? s.errors : [],
        source: 'backend',
      });
      if (
        Array.isArray(s.assessments) &&
        s.assessments.length > 0 &&
        s.lastEvalAt &&
        lastIngestedEvalRef.current !== s.lastEvalAt
      ) {
        lastIngestedEvalRef.current = s.lastEvalAt;
        ingestCycle(
          s.assessments,
          s.horizon ?? '24H',
          s.dataFreshness ?? 'UNAVAILABLE',
          Array.isArray(s.candidates) ? s.candidates : undefined,
          s.lastEvalAt
        );
      }
    };

    const register = async () => {
      try {
        const res = await fetch('/api/monitoring/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: uid,
            language,
            farms,
            activeFarmId,
            includeSimulatedFlood: isDemoMode,
          }),
        });
        if (!res.ok) return;
        applyStatus(await res.json());
      } catch {
        /* backend unavailable — frontend evaluation still runs */
      }
    };

    const poll = async () => {
      try {
        const res = await fetch(`/api/monitoring/status?userId=${encodeURIComponent(uid)}`);
        if (!res.ok) return;
        applyStatus(await res.json());
      } catch {
        /* backend unavailable */
      }
    };

    void register();
    const id = window.setInterval(poll, 5 * 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, user, isDemoMode, language, farms, activeFarmId]);

  // Check server health & Gemini config status
  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setGeminiConfigured(Boolean(d.geminiConfigured)))
      .catch(() => setGeminiConfigured(false));
  }, []);

  // Load offline cached state on startup
  useEffect(() => {
    loadCachedState<FarmRecord[]>('farms').then((cached) => {
      if (cached?.value?.length && !isDemoMode) {
        setFarms(cached.value);
      }
    });
    listOfflineActions().then((q) => setPendingSyncCount(q.length));
  }, [isDemoMode]);

  // Toggle high-contrast class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('high-contrast', highContrast);
  }, [highContrast]);

  // Scroll to top when switching modules
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    setMoreOpen(false);
  }, [activeTab]);

  // Reveal each module's stacked sections as they scroll into view.
  // Adds `.kr-reveal` (hidden) up-front, then `.kr-in` on entry, so the page
  // animates gracefully while remaining fully visible without JavaScript.
  useEffect(() => {
    const mainEl = mainRef.current;
    if (!mainEl) return;
    if (
      typeof window === 'undefined' ||
      !('IntersectionObserver' in window) ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        let batchIndex = 0;
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const el = entry.target as HTMLElement;
          const delay = Math.min(batchIndex, 6) * 60;
          batchIndex += 1;
          window.setTimeout(() => el.classList.add('kr-in'), delay);
          observer.unobserve(el);
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.06 }
    );

    const decorate = () => {
      mainEl.querySelectorAll<HTMLElement>(':scope > .kr-module-root > * > *').forEach((el) => {
        if (el.dataset.krReveal === '1' || el.hasAttribute('data-no-reveal')) return;
        if (el.classList.contains('kr-reveal')) return;
        // Never animate floating overlays: revealing a modal would fight its
        // `position: fixed` box (or break `position: sticky` headers inside it).
        if (el.classList.contains('fixed') || el.classList.contains('absolute')) return;
        el.dataset.krReveal = '1';
        el.classList.add('kr-reveal');
        observer.observe(el);
      });
    };

    decorate();
    const mutation = new MutationObserver(() => decorate());
    mutation.observe(mainEl, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      mutation.disconnect();
    };
  }, [activeTab]);

  // Sync offline queue when back online
  useEffect(() => {
    if (!isOnline || !user || !user.emailVerified || isDemoMode) return;
    listOfflineActions().then(async (actions) => {
      for (const act of actions) {
        try {
          if (act.type === 'CREATE_OBSERVATION') {
            const p = act.payload as unknown as ObservationRecord;
            await setDoc(doc(db, 'cropObservations', p.id), {
              farmId: p.farmId,
              ownerId: user.uid,
              cropType: p.cropType,
              stage: p.stage,
              note: p.note,
              createdAt: serverTimestamp(),
            });
          }
          await clearOfflineAction(act.id);
        } catch {
          // Keep in queue if failed
        }
      }
      const remaining = await listOfflineActions();
      setPendingSyncCount(remaining.length);
    });
  }, [isOnline, user, isDemoMode]);

  // Firebase Auth subscription
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        setIsDemoMode(false);
        setStage('app');

        // Ensure Firestore user profile exists for verified users
        if (firebaseUser.emailVerified) {
          try {
            const userRef = doc(db, 'users', firebaseUser.uid);
            const snap = await getDoc(userRef);
            if (!snap.exists()) {
              await setDoc(userRef, {
                uid: firebaseUser.uid,
                displayName: firebaseUser.displayName || 'KRISHAK Farmer',
                email: firebaseUser.email || '',
                role: 'FARMER',
                preferredLanguage: language,
                state: 'Bihar',
                district: 'Patna',
                village: 'Bihta',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
          } catch (err) {
            console.warn('User profile sync skipped:', err);
          }
        }
      }
    });
    return () => unsub();
  }, [language]);

  /* ------------------------------------------------------------------ Phase 2/3
     Application launch: route the installed app / the /app entry to the right
     destination once the real session restore finishes, then release the splash.
     ------------------------------------------------------------------------- */
  useEffect(() => {
    if (!appExperience || !authReady) return;
    if (user || isDemoMode) {
      setStage('app');
      return;
    }
    const onboarded =
      typeof window !== 'undefined' && window.localStorage.getItem('krishak_onboarded') === '1';
    setStage(onboarded ? 'auth' : 'onboarding');
  }, [appExperience, authReady, user, isDemoMode]);

  useEffect(() => {
    if (!appExperience || splashDone || !authReady) return;
    const elapsed = Date.now() - splashStartRef.current;
    const wait = Math.max(0, 1400 - elapsed); // keep the animation ~1–2s
    const timer = window.setTimeout(() => setSplashDone(true), wait);
    return () => window.clearTimeout(timer);
  }, [appExperience, authReady, splashDone]);

  const splashStatusEn = isOnline
    ? 'Restoring your saved farms and session…'
    : 'You are offline — showing your saved farms.';
  const splashStatusHi = isOnline
    ? 'आपके सहेजे गए खेत और सत्र बहाल हो रहे हैं…'
    : 'आप ऑफ़लाइन हैं — सहेजे गए खेत दिखाए जा रहे हैं।';
  const handleSplashRetry = () => {
    if (typeof window !== 'undefined') window.location.reload();
  };

  // Firestore real-time farm listeners when authenticated
  useEffect(() => {
    if (!authReady || !user || isDemoMode) return;

    const farmsQuery = query(collection(db, 'farms'), where('ownerId', '==', user.uid));
    const unsubFarms = onSnapshot(
      farmsQuery,
      (snap) => {
        if (snap.empty) {
          // Seed initial starter plot for newly logged-in user in local state until saved
          return;
        }
        const loaded: FarmRecord[] = snap.docs.map((d) => {
          const data = d.data();
          const lat = Number(data.centerLat);
          const lng = Number(data.centerLng);
          const area = Number(data.areaHectares) || 2.0;
          return {
            id: d.id,
            ownerId: String(data.ownerId),
            farmerName: String(data.farmerName),
            state: String(data.state),
            district: String(data.district),
            village: String(data.village),
            tehsil: typeof data.tehsil === 'string' ? data.tehsil : '',
            khataNumber: typeof data.khataNumber === 'string' ? data.khataNumber : '',
            khesraNumber: typeof data.khesraNumber === 'string' ? data.khesraNumber : '',
            soilType: typeof data.soilType === 'string' ? data.soilType : 'Alluvial Loam',
            farmName: String(data.farmName),
            cropType: String(data.cropType),
            plantingDate: String(data.plantingDate),
            cropStage: String(data.cropStage),
            areaHectares: area,
            irrigationMethod: String(data.irrigationMethod),
            drainageCondition: data.drainageCondition,
            expectedYieldQuintalsPerHa: Number(data.expectedYieldQuintalsPerHa),
            expectedPricePerQuintal: Number(data.expectedPricePerQuintal),
            centerLat: lat,
            centerLng: lng,
            // Real stored geometry only — never fabricate a rectangle if absent.
            boundaryPoints: Array.isArray(data.boundaryPoints)
              ? (data.boundaryPoints as LatLngPoint[]).filter(
                  (p) => p && typeof p.lat === 'number' && typeof p.lng === 'number'
                )
              : [],
            alertPreferences: data.alertPreferences ?? DEFAULT_LAND_ALERT_PREFS,
            boundarySource: (typeof data.boundarySource === 'string'
              ? data.boundarySource
              : 'MANUAL_DRAWN') as BoundarySource,
            verificationStatus: (data.verificationStatus === 'USER_CONFIRMED'
              ? 'USER_CONFIRMED'
              : 'UNVERIFIED') as LandVerificationStatus,
            gpsAccuracyM: typeof data.gpsAccuracyM === 'number' ? data.gpsAccuracyM : undefined,
            perimeterM: typeof data.perimeterM === 'number' ? data.perimeterM : undefined,
            landNotes: typeof data.landNotes === 'string' ? data.landNotes : '',
            monitoringEnabled: data.monitoringEnabled !== false,
            isDemo: Boolean(data.isDemo),
            createdAt: data.createdAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
            updatedAt: data.updatedAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
          };
        });
        setFarms(loaded);
        setActiveFarmId((prev) => (loaded.some((x) => x.id === prev) ? prev : loaded[0].id));
        void saveCachedState('farms', loaded);

        // Hydrate custom drawn polygon vertices from farmBoundaries collection
        Promise.all(
          loaded.map(async (farmItem) => {
            try {
              const bSnap = await getDoc(doc(db, 'farmBoundaries', `bnd-${farmItem.id}`));
              if (bSnap.exists()) {
                const bData = bSnap.data();
                const pts = bData?.points;
                if (Array.isArray(pts) && pts.length >= 3) {
                  return {
                    id: farmItem.id,
                    points: pts as LatLngPoint[],
                    perimeterM: typeof bData.perimeterM === 'number' ? bData.perimeterM : undefined,
                    boundarySource:
                      typeof bData.boundarySource === 'string'
                        ? (bData.boundarySource as BoundarySource)
                        : undefined,
                    verificationStatus: (bData.verificationStatus === 'USER_CONFIRMED'
                      ? 'USER_CONFIRMED'
                      : undefined) as LandVerificationStatus | undefined,
                    gpsAccuracyM: typeof bData.gpsAccuracyM === 'number' ? bData.gpsAccuracyM : undefined,
                  };
                }
              }
            } catch {
              // fallback rectangle remains
            }
            return null;
          })
        ).then((patches) => {
          const valid = patches.filter(
            (p): p is NonNullable<typeof p> => p !== null
          );
          if (valid.length > 0) {
            setFarms((curr) =>
              curr.map((f) => {
                const found = valid.find((v) => v.id === f.id);
                if (!found) return f;
                return {
                  ...f,
                  boundaryPoints: found.points,
                  perimeterM: found.perimeterM ?? f.perimeterM,
                  boundarySource: found.boundarySource ?? f.boundarySource,
                  verificationStatus: found.verificationStatus ?? f.verificationStatus,
                  gpsAccuracyM: found.gpsAccuracyM ?? f.gpsAccuracyM,
                };
              })
            );
          }
        });
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'farms');
        } catch (wrapped) {
          console.error(wrapped);
        }
      }
    );

    const obsQuery = query(
      collection(db, 'cropObservations'),
      where('ownerId', '==', user.uid)
    );
    const unsubObs = onSnapshot(
      obsQuery,
      (snap) => {
        if (!snap.empty) {
          const items: ObservationRecord[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              farmId: String(data.farmId),
              cropType: String(data.cropType),
              stage: String(data.stage),
              note: String(data.note),
              createdAt: data.createdAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
            };
          });
          setObservations(items);
        }
      },
      () => {}
    );

    return () => {
      unsubFarms();
      unsubObs();
    };
  }, [authReady, user, isDemoMode]);

  /**
   * Spec §1 — resolve the coordinates live weather should be fetched for.
   *
   * A saved field always wins. Only when a real (non-demo) farmer has no saved
   * field yet does the device location take over, and only once it has been
   * granted — so no hardcoded default location drives production weather.
   */
  const weatherFetchPoint = useMemo(() => {
    const hasSavedField = farms.some((f) => !f.isDemo);
    if (!isDemoMode && !hasSavedField && deviceWeatherCoords) {
      return { lat: deviceWeatherCoords.lat, lng: deviceWeatherCoords.lng };
    }
    return { lat: activeFarm.centerLat, lng: activeFarm.centerLng };
  }, [isDemoMode, farms, deviceWeatherCoords, activeFarm.centerLat, activeFarm.centerLng]);

  /**
   * Spec §1 — "if no farm is selected, use the user's current location after
   * permission". Runs only for a real farmer with no saved field, and only when
   * geolocation is already granted (checked without prompting).
   */
  useEffect(() => {
    if (stage !== 'app' || isDemoMode) return;
    if (farms.some((f) => !f.isDemo)) return;
    if (deviceWeatherCoords) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;

    let cancelled = false;
    const resolve = () => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (cancelled) return;
          setDeviceWeatherCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        },
        () => {},
        { enableHighAccuracy: false, timeout: 12000, maximumAge: 5 * 60 * 1000 }
      );
    };

    const permissions = navigator.permissions;
    if (permissions?.query) {
      permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((status) => {
          if (!cancelled && status.state === 'granted') resolve();
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
    };
    // `permissionSetupOpen` re-runs this as soon as the farmer grants location in
    // the permission sheet, so weather switches to the device location immediately.
  }, [stage, isDemoMode, farms, deviceWeatherCoords, permissionSetupOpen]);

  // Fetch live Open-Meteo weather whenever the active field's coordinates change
  useEffect(() => {
    if (stage !== 'app') return;
    let cancelled = false;
    setWeatherLoading(true);
    setWeatherError(null);

    fetchFarmWeather(activeFarm.id, weatherFetchPoint.lat, weatherFetchPoint.lng)
      .then((data) => {
        if (!cancelled) setWeather(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setWeatherError(err instanceof Error ? err.message : 'Unable to fetch weather');
        }
      })
      .finally(() => {
        if (!cancelled) setWeatherLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    stage,
    activeFarm.id,
    weatherFetchPoint.lat,
    weatherFetchPoint.lng,
    weatherRefreshKey,
  ]);

  /** Manual weather refresh (spec §1) — re-runs the fetch for the active farm. */
  const handleRefreshWeather = useCallback(() => {
    setWeatherRefreshKey((key) => key + 1);
  }, []);

  /**
   * Spec §5 — show the one-time permission setup sheet on first entry into the
   * dashboard (browser or installed app). Existing grants are detected by the
   * sheet itself, which then offers Continue rather than re-prompting.
   */
  useEffect(() => {
    if (stage !== 'app') return;
    let alreadyDone = false;
    try {
      alreadyDone = window.localStorage.getItem(PERMISSION_SETUP_FLAG) === '1';
    } catch {
      alreadyDone = false;
    }
    if (!alreadyDone) setPermissionSetupOpen(true);
  }, [stage]);

  /**
   * Spec §9/§11 — restores the per-parcel irrigation inputs, irrigation log and
   * completed-action history from IndexedDB so they survive reloads and work
   * offline.
   */
  useEffect(() => {
    if (stage !== 'app') return;
    let cancelled = false;
    const farmId = activeFarm.id;
    void (async () => {
      const [moisture, logs, history] = await Promise.all([
        loadCachedState<FarmerMoistureReading>(`krishak_moisture:${farmId}`),
        loadCachedState<IrrigationLogEntry[]>(`krishak_irrigation_logs:${farmId}`),
        loadActionHistory(farmId),
      ]);
      if (cancelled) return;
      if (moisture?.value) {
        setMoistureByFarm((prev) => ({ ...prev, [farmId]: moisture.value }));
      }
      setIrrigationLogs(Array.isArray(logs?.value) ? logs.value : []);
      setActionHistory(history);
    })();
    return () => {
      cancelled = true;
    };
  }, [stage, activeFarm.id]);

  const planRequest = useMemo(
    () => ({
      farm: activeFarm,
      weather,
      risk: riskAssessment,
      irrigation: irrigationAdvice,
      farmerMoisture,
      language,
      geminiConfigured,
    }),
    [activeFarm, weather, riskAssessment, irrigationAdvice, farmerMoisture, language, geminiConfigured]
  );

  /**
   * Spec §9 — the deterministic plan renders immediately; the Gemini narrative
   * replaces it only after client-side validation succeeds.
   */
  useEffect(() => {
    if (stage !== 'app') return;
    if (!weather) {
      setDailyActionPlan(null);
      return;
    }
    let cancelled = false;
    setDailyActionPlanLoading(true);
    setDailyActionPlanError(null);
    setDailyActionPlan(buildDeterministicPlan(planRequest));
    loadDailyActionPlan(planRequest)
      .then((plan) => {
        if (!cancelled) setDailyActionPlan(plan);
      })
      .catch((err) => {
        if (!cancelled) {
          setDailyActionPlanError(err instanceof Error ? err.message : 'Unable to build the action plan.');
        }
      })
      .finally(() => {
        if (!cancelled) setDailyActionPlanLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [stage, weather, planRequest]);

  const handleRefreshActionPlan = () => {
    if (!weather) return;
    setDailyActionPlanLoading(true);
    setDailyActionPlanError(null);
    setDailyActionPlan(buildDeterministicPlan(planRequest));
    void loadDailyActionPlan(planRequest)
      .then((plan) => setDailyActionPlan(plan))
      .catch((err) =>
        setDailyActionPlanError(err instanceof Error ? err.message : 'Unable to build the action plan.')
      )
      .finally(() => setDailyActionPlanLoading(false));
  };

  const completedActionIds = useMemo(() => actionHistory.map((r) => r.actionId), [actionHistory]);

  const handleToggleActionComplete = async (action: DailyAction) => {
    const farmId = activeFarm.id;
    if (actionHistory.some((r) => r.actionId === action.id)) {
      const next = actionHistory.filter((r) => r.actionId !== action.id);
      setActionHistory(next);
      await saveCachedState(`krishak_action_history:${farmId}`, next);
      return;
    }
    const next = await recordActionCompletion({
      actionId: action.id,
      farmId,
      titleEn: action.titleEn,
      titleHi: action.titleHi,
      source: dailyActionPlan?.source ?? 'RULE_BASED',
      completedAt: new Date().toISOString(),
    });
    setActionHistory(next);
  };

  const handleChangeFarmerMoisture = (reading: FarmerMoistureReading) => {
    const farmId = activeFarm.id;
    setMoistureByFarm((prev) => ({ ...prev, [farmId]: reading }));
    void saveCachedState(`krishak_moisture:${farmId}`, reading);
  };

  const handleLogIrrigation = () => {
    const volume = irrigationAdvice.netVolumeM3;
    const entry: IrrigationLogEntry = {
      id: `irr-${activeFarm.id}-${Date.now()}`,
      farmId: activeFarm.id,
      loggedAt: new Date().toISOString(),
      volumeM3: volume,
      noteEn: volume !== null ? `Irrigation logged: about ${volume} m³ applied.` : 'Irrigation logged.',
      noteHi:
        volume !== null
          ? `सिंचाई दर्ज: लगभग ${volume} घन मीटर पानी दिया गया।`
          : 'सिंचाई दर्ज की गई।',
    };
    const next = [entry, ...irrigationLogs].slice(0, 50);
    setIrrigationLogs(next);
    void saveCachedState(`krishak_irrigation_logs:${activeFarm.id}`, next);
    // Mirrored into the observation timeline so the Digital Twin shows it.
    void handleAddObservation({
      id: entry.id,
      farmId: activeFarm.id,
      cropType: activeFarm.cropType,
      stage: activeFarm.cropStage,
      note: language === 'hi' ? entry.noteHi : entry.noteEn,
      createdAt: entry.loggedAt,
    });
  };

  const switchLanguage = (target?: 'en' | 'hi') => {
    const next = target ?? (language === 'en' ? 'hi' : 'en');
    setLanguage(next);
    void i18n.changeLanguage(next);
    window.localStorage.setItem('krishak_lang', next);
  };

  const handleSaveFarm = async (record: FarmRecord, isNew: boolean) => {
    const updatedList = isNew
      ? [record, ...farms]
      : farms.map((f) => (f.id === record.id ? record : f));
    setFarms(updatedList);
    setActiveFarmId(record.id);
    if (!record.id.startsWith('farm-live-')) {
      setLiveLocationSuccess(null);
    }
    await saveCachedState('farms', updatedList);

    if (user && user.emailVerified && !isDemoMode && isOnline) {
      try {
        const farmPayload = {
          ownerId: user.uid,
          farmerName: record.farmerName,
          state: record.state,
          district: record.district,
          village: record.village,
          tehsil: String(record.tehsil || '').slice(0, 80),
          khataNumber: String(record.khataNumber || '').slice(0, 40),
          khesraNumber: String(record.khesraNumber || '').slice(0, 40),
          soilType: String(record.soilType || 'Alluvial Loam').slice(0, 60),
          farmName: record.farmName,
          cropType: record.cropType,
          plantingDate: record.plantingDate,
          cropStage: record.cropStage,
          areaHectares: record.areaHectares,
          irrigationMethod: record.irrigationMethod,
          drainageCondition: record.drainageCondition,
          expectedYieldQuintalsPerHa: record.expectedYieldQuintalsPerHa,
          expectedPricePerQuintal: record.expectedPricePerQuintal,
          centerLat: record.centerLat,
          centerLng: record.centerLng,
          alertPreferences: record.alertPreferences ?? DEFAULT_LAND_ALERT_PREFS,
          // Phase 10 — boundary provenance + measurement cache.
          boundarySource: record.boundarySource ?? 'MANUAL_DRAWN',
          verificationStatus: record.verificationStatus ?? 'UNVERIFIED',
          gpsAccuracyM: record.gpsAccuracyM ?? null,
          perimeterM: record.perimeterM ?? calculatePolygonPerimeterM(record.boundaryPoints),
          landNotes: String(record.landNotes || '').slice(0, 400),
          monitoringEnabled: record.monitoringEnabled ?? true,
          isDemo: false,
          updatedAt: serverTimestamp(),
        };
        if (isNew) {
          await setDoc(doc(db, 'farms', record.id), {
            ...farmPayload,
            createdAt: serverTimestamp(),
          });
        } else {
          await updateDoc(doc(db, 'farms', record.id), farmPayload);
        }
        await setDoc(doc(db, 'farmBoundaries', `bnd-${record.id}`), {
          farmId: record.id,
          ownerId: user.uid,
          points: record.boundaryPoints,
          calculatedAreaHectares: record.areaHectares,
          perimeterM: record.perimeterM ?? calculatePolygonPerimeterM(record.boundaryPoints),
          boundarySource: record.boundarySource ?? 'MANUAL_DRAWN',
          verificationStatus: record.verificationStatus ?? 'UNVERIFIED',
          gpsAccuracyM: record.gpsAccuracyM ?? null,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Firestore farm write deferred:', err);
      }
    } else if (!isOnline) {
      await enqueueOfflineAction({
        id: `q-${Date.now()}`,
        type: 'SAVE_FARM',
        payload: record as unknown as Record<string, unknown>,
        createdAt: new Date().toISOString(),
      });
      setPendingSyncCount((c) => c + 1);
    }
  };

  const handleDeleteFarm = async (farmId: string) => {
    if (farms.length <= 1) return;
    const remaining = farms.filter((f) => f.id !== farmId);
    setFarms(remaining);
    if (activeFarmId === farmId) {
      setActiveFarmId(remaining[0].id);
    }
    await saveCachedState('farms', remaining);
    if (user && !isDemoMode && isOnline) {
      try {
        await deleteDoc(doc(db, 'farms', farmId));
      } catch (err) {
        console.warn('Firestore farm delete skipped:', err);
      }
    }
  };

  const handleUpdateBoundary = (
    farmId: string,
    points: LatLngPoint[],
    areaHa: number,
    center: LatLngPoint,
    source: BoundarySource = 'MANUAL_DRAWN',
    gpsAccuracyM?: number
  ) => {
    const perimeterM = points.length >= 2 ? calculatePolygonPerimeterM(points) : undefined;
    setFarms((prev) => {
      const updated = prev.map((f) =>
        f.id === farmId
          ? {
              ...f,
              boundaryPoints: points,
              areaHectares: areaHa > 0 ? areaHa : f.areaHectares,
              centerLat: center.lat,
              centerLng: center.lng,
              boundarySource: source,
              verificationStatus: 'USER_CONFIRMED' as const,
              perimeterM,
              gpsAccuracyM: gpsAccuracyM ?? f.gpsAccuracyM,
              updatedAt: new Date().toISOString(),
            }
          : f
      );
      void saveCachedState('farms', updated);
      return updated;
    });

    if (user && user.emailVerified && !isDemoMode && isOnline && points.length >= 3) {
      void setDoc(doc(db, 'farmBoundaries', `bnd-${farmId}`), {
        farmId,
        ownerId: user.uid,
        points,
        calculatedAreaHectares: areaHa > 0 ? areaHa : 2.0,
        perimeterM: perimeterM ?? null,
        boundarySource: source,
        verificationStatus: 'USER_CONFIRMED',
        gpsAccuracyM: gpsAccuracyM ?? null,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
  };

  const handleApplyFarmerName = (newName: string) => {
    const cleanName = newName.trim();
    if (!cleanName) return;
    setCustomFarmerName(cleanName);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('krishak_farmer_name', cleanName);
    }
    setFarms((prev) => {
      const updated = prev.map((f) => {
        if (f.isDemo || f.id === activeFarmId) {
          const updatedFarmName =
            f.farmName === 'Son Canal Paddy Plot 1'
              ? `${cleanName}'s Son Canal Paddy Plot 1`
              : f.farmName;
          return {
            ...f,
            farmerName: cleanName,
            farmName: updatedFarmName,
            updatedAt: new Date().toISOString(),
          };
        }
        return f;
      });
      void saveCachedState('farms', updated);
      return updated;
    });

    if (user && user.emailVerified && !isDemoMode && isOnline) {
      void updateDoc(doc(db, 'users', user.uid), {
        displayName: cleanName,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
  };

  const handleProfileSaved = (data: { name: string; photoUrl: string }) => {
    handleApplyFarmerName(data.name);
    setProfilePhoto(data.photoUrl);
    if (typeof window !== 'undefined') {
      if (data.photoUrl) {
        window.localStorage.setItem('krishak_user_photo', data.photoUrl);
      } else {
        window.localStorage.removeItem('krishak_user_photo');
      }
    }
  };

  const handleLogout = () => {
    setProfileOpen(false);
    void signOut(auth);
    setIsDemoMode(false);
    setStage('auth');
  };

  const handleCoverLiveLocationPlot = async () => {
    setLiveLocationBusy(true);
    setLiveLocationError(null);
    setLiveLocationSuccess(null);
    try {
      const coords = await requestBrowserLiveCoordinates(language);
      const geoInfo = await reverseGeocodeCoordinates(coords.lat, coords.lng, language);

      // Phase 1 — a GPS fix is a *location*, never a boundary. We hand the
      // fix to the land editor where the farmer draws or confirms the real
      // boundary; no arbitrary square is ever saved automatically.
      setPendingLiveLocation({
        lat: coords.lat,
        lng: coords.lng,
        accuracyM: coords.accuracyMeters,
        geoInfo: geoInfo ?? null,
      });
      setActiveTab('savedLands');
      setLiveLocationSuccess(
        language === 'hi'
          ? `आपकी लोकेशन मिल गई (±${coords.accuracyMeters} मी)${geoInfo?.village ? `, ${geoInfo.village}` : ''}। अब खेत की सीमा स्वयं बनाएँ — केवल GPS से कोई वर्ग अपने-आप नहीं सहेजा जाता।`
          : `Location captured (±${coords.accuracyMeters} m)${geoInfo?.village ? `, ${geoInfo.village}` : ''}. Now draw your field boundary — no square is auto-saved from GPS.`
      );
    } catch (err) {
      setLiveLocationError(
        err instanceof Error
          ? err.message
          : language === 'hi'
            ? 'लाइव लोकेशन प्राप्त करने में समस्या आई।'
            : 'Unable to fetch live GPS location.'
      );
    } finally {
      setLiveLocationBusy(false);
    }
  };

  const handleSaveScreening = async (record: CropScreeningRecord) => {
    setScreenings((prev) => [record, ...prev]);
    if (user && user.emailVerified && !isDemoMode && isOnline) {
      try {
        await setDoc(doc(db, 'cropScreenings', record.id), {
          farmId: record.farmId,
          ownerId: user.uid,
          cropType: record.cropType,
          imageName: record.imageName,
          analysisSummary: record.summary,
          uncertaintyNote: record.uncertaintyDisclosure,
          nextSteps: record.conservativeNextSteps.slice(0, 10),
          modelUsed: record.modelUsed,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Screening sync skipped:', err);
      }
    }
  };

  const handleSaveScenario = async (scenario: SavedScenarioRecord) => {
    setScenarios((prev) => [scenario, ...prev]);
    if (user && user.emailVerified && !isDemoMode && isOnline) {
      try {
        await setDoc(doc(db, 'financialScenarios', scenario.id), {
          farmId: scenario.farmId,
          ownerId: user.uid,
          scenarioName: scenario.scenarioName,
          grossValue: scenario.grossCropValue,
          baselineLossAmount: scenario.baselineScenarioLoss,
          postInterventionLossAmount: scenario.postInterventionScenarioLoss,
          avoidedLoss: scenario.potentialAvoidedLoss,
          netBenefit: scenario.potentialNetBenefit,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Scenario sync skipped:', err);
      }
    }
  };

  const handleAddObservation = async (obs: ObservationRecord) => {
    setObservations((prev) => [obs, ...prev]);
    if (user && user.emailVerified && !isDemoMode && isOnline) {
      try {
        await setDoc(doc(db, 'cropObservations', obs.id), {
          farmId: obs.farmId,
          ownerId: user.uid,
          cropType: obs.cropType,
          stage: obs.stage,
          note: obs.note,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Observation sync skipped:', err);
      }
    } else if (!isOnline) {
      await enqueueOfflineAction({
        id: obs.id,
        type: 'CREATE_OBSERVATION',
        payload: obs as unknown as Record<string, unknown>,
        createdAt: obs.createdAt,
      });
      setPendingSyncCount((c) => c + 1);
    }
  };

  const handleMarkAlertRead = (id: string) => {
    setReadAlertIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('krishak_read_alerts', JSON.stringify(next));
      }
      return next;
    });
    setBaseAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, isRead: true } : a)));
  };

  // ---- Mandi price alerts → existing KRISHAK notification centre (Phase 8) ----
  const handleMandiAlert = (draft: MandiAlertDraft) => {
    const alert: AlertItem = {
      id: `mandi-alert-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      farmId: draft.farmId,
      titleEn: draft.titleEn,
      titleHi: draft.titleHi,
      messageEn: draft.messageEn,
      messageHi: draft.messageHi,
      severity: draft.severity,
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    setBaseAlerts((prev) => [alert, ...prev]);
  };

  // ---- Smart notification handlers (Phase 9 / 10) ----
  const handleMarkNotificationRead = (id: string, isRead = true) => {
    const uid = user?.uid || (isDemoMode ? 'demo-user' : 'local-user');
    setNotifications((prev) => {
      const next = prev.map((n) =>
        n.id === id ? { ...n, isRead, readAt: isRead ? new Date().toISOString() : null } : n
      );
      saveLocalNotifications(next);
      return next;
    });
    if (isRead && user && !isDemoMode && isOnline) {
      void markNotificationReadDb(uid, id, true).catch(() => {});
    }
  };

  const handleMarkAllNotificationsRead = () => {
    const uid = user?.uid || (isDemoMode ? 'demo-user' : 'local-user');
    const updated = notificationsRef.current.map((n) =>
      n.isRead ? n : { ...n, isRead: true, readAt: new Date().toISOString() }
    );
    setNotifications(updated);
    saveLocalNotifications(updated);
    if (user && !isDemoMode && isOnline) {
      void markAllNotificationsReadDb(user.uid, notificationsRef.current).catch(() => {});
    } else {
      void uid;
    }
  };

  const handleUpdateNotifPrefs = (next: NotificationPreferences) => {
    setNotifPrefs(next);
    const uid = user?.uid || (isDemoMode ? 'demo-user' : 'local-user');
    saveLocalPrefs({ ...next, userId: uid });
    if (user && !isDemoMode && isOnline) {
      void persistPreferences({ ...next, userId: user.uid }).catch(() => {});
    }
  };

  const handleRequestBrowserPush = () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPushPermission('unsupported');
      return;
    }
    void Notification.requestPermission().then((perm) => {
      setPushPermission(perm);
      if (perm === 'granted') {
        handleUpdateNotifPrefs({ ...notifPrefsRef.current, browserPushEnabled: true });
      }
    });
  };

  /**
   * Click a notification → mark it read, focus its affected farm and open the
   * disaster map so the farmer can see the risk geometry (Phase 9).
   */
  const handleOpenNotification = (n: KrishakNotification) => {
    handleMarkNotificationRead(n.id);
    if (n.farmId && farms.some((f) => f.id === n.farmId)) {
      setActiveFarmId(n.farmId);
    }
    if (n.hazardType) {
      setDisasterInitialHazard(n.hazardType as DisasterType);
    }
    setDisasterHighRiskOnly(false);
    setActiveTab('disaster');
  };

  const handleMarkKhataParcel = async (record: FarmRecord) => {
    await handleSaveFarm(record, true);
    const tag = language === 'hi' ? formatKhataKhesraTagHi(record) : formatKhataKhesraTag(record);
    setLiveLocationError(null);
    setLiveLocationSuccess(
      language === 'hi'
        ? `${tag} (${record.village}, ${record.district}) सफलतापूर्वक मानचित्र पर चिह्नित हो गया — नीचे फसल बुवाई सलाह और लाइव अलर्ट देखें।`
        : `${tag} (${record.village}, ${record.district}) marked on map — see crop sowing recommendations and live alerts below.`
    );
  };

  const handleAdoptRecommendedCrop = async (item: SowingRecommendationItem) => {
    const updated: FarmRecord = {
      ...activeFarm,
      cropType: item.cropType,
      cropStage: 'Seedling / Nursery',
      plantingDate: new Date().toISOString().slice(0, 10),
      expectedYieldQuintalsPerHa: item.expectedYieldQPerHa,
      expectedPricePerQuintal: item.suggestedPricePerQ,
      updatedAt: new Date().toISOString(),
    };
    await handleSaveFarm(updated, false);
  };

  const handleExportPdf = () => {
    const fin = calculateFinancialScenario({
      areaHectares: activeFarm.areaHectares,
      expectedYieldQuintalsPerHa: activeFarm.expectedYieldQuintalsPerHa,
      expectedPricePerQuintal: activeFarm.expectedPricePerQuintal,
      baselineLossPct: 30,
      interventionCost: 8500,
      residualLossPct: 10,
    });
    const topRec = sowingPlan.recommendations[0];
    const topSowingText = topRec
      ? language === 'hi'
        ? `${topRec.nameHi} (${describeFitBand(topRec.fitScore).labelHi})`
        : `${topRec.nameEn} (${describeFitBand(topRec.fitScore).labelEn})`
      : null;

    exportBilingualFarmReportPdf({
      farm: activeFarm,
      weather,
      risk: riskAssessment,
      financial: fin,
      topSowingRecommendation: topSowingText,
      language,
    });
  };

  const handleVoiceAction = (
    action: VoiceAction,
    params?: {
      searchQuery?: string;
      targetLanguage?: 'en' | 'hi';
      disasterType?: DisasterType;
    }
  ) => {
    switch (action) {
      case 'OPEN_FARM':
        setActiveTab('twin');
        break;
      case 'SHOW_LOCATION':
        setActiveTab('farms');
        break;
      case 'SEARCH_VILLAGE':
        setVillageSearchQuery(params?.searchQuery || 'Bihta');
        setActiveTab('farms');
        break;
      case 'SHOW_WEATHER':
        setActiveTab('dashboard');
        break;
      case 'CHECK_RISK':
        setActiveTab('riskShield');
        break;
      case 'OPEN_CROP_CARE':
        setActiveTab('cropCare');
        break;
      case 'OPEN_DISASTER_MAP':
        setDisasterHighRiskOnly(false);
        setDisasterInitialHazard(undefined);
        setActiveTab('disaster');
        break;
      case 'OPEN_FLOOD_MAP':
        setDisasterHighRiskOnly(false);
        setDisasterInitialHazard(params?.disasterType || 'FLOOD');
        setActiveTab('disaster');
        break;
      case 'SHOW_HIGH_RISK_VILLAGES':
        setDisasterHighRiskOnly(true);
        setDisasterInitialHazard(undefined);
        setActiveTab('disaster');
        break;
      case 'SHOW_HIGH_RISK_AREAS':
        setDisasterHighRiskOnly(true);
        setDisasterInitialHazard(params?.disasterType || 'FLOOD');
        setActiveTab('disaster');
        break;
      case 'SHOW_MY_FARM_RISK':
        setDisasterHighRiskOnly(true);
        setDisasterInitialHazard(undefined);
        setActiveTab('disaster');
        break;
      case 'SHOW_MY_LANDS':
        setActiveTab('savedLands');
        break;
      case 'OPEN_FINANCIAL_SIM':
        setActiveTab('financial');
        break;
      case 'GENERATE_REPORT':
        setActiveTab('reports');
        break;
      case 'CHANGE_LANGUAGE':
        switchLanguage(params?.targetLanguage);
        break;
      case 'READ_ALERTS':
        setActiveTab('reports');
        break;
      case 'OPEN_MANDI':
        setActiveTab('mandi');
        break;
    }
  };

  const startDemoMode = (farmerName = customFarmerName) => {
    const cleanName = farmerName.trim().replace(/\s*\(Demo\)$/i, '') || 'Rajeshwar Prasad';
    setIsDemoMode(true);
    setCustomFarmerName(cleanName);
    setFarms(
      DEMO_FARMS.map((farm, idx) => ({
        ...farm,
        farmerName: cleanName,
        farmName: idx === 0 ? `${cleanName}'s ${farm.farmName}` : farm.farmName,
      }))
    );
    setActiveFarmId(DEMO_FARMS[0].id);
    setActiveTab('dashboard');
    setBaseAlerts(DEMO_ALERTS);
    setObservations(DEMO_OBSERVATIONS);
    setScreenings([]);
    setScenarios([]);
    setWeather(null);
    setWeatherError(null);
    setLiveLocationSuccess(null);
    setLiveLocationError(null);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('krishak_farmer_name', cleanName);
    }
    setStage('app');
  };

  let content: React.ReactNode;

  if (stage === 'landing') {
    // Installed app must never load the cinematic marketing landing page
    // (spec Phase 2 + Phase 21) — the splash covers this state instead.
    content = appExperience ? null : (
      <React.Suspense fallback={<div className="min-h-screen bg-[color:var(--kr-app-bg)]" />}>
        <LandingPage
          language={language}
          onToggleLanguage={() => switchLanguage()}
          onLogin={() => setStage('auth')}
          onSignup={() => setStage('auth')}
        />
      </React.Suspense>
    );
  } else if (stage === 'onboarding') {
    content = (
      <OnboardingCarousel
        language={language}
        onToggleLanguage={() => switchLanguage()}
        onComplete={(mode) => {
          if (typeof window !== 'undefined') window.localStorage.setItem('krishak_onboarded', '1');
          if (mode === 'demo') startDemoMode();
          else setStage('auth');
        }}
      />
    );
  } else if (stage === 'auth' && !user && !isDemoMode) {
    content = (
      <AuthScreen
        language={language}
        initialName={customFarmerName}
        onToggleLanguage={() => switchLanguage()}
        onBackHome={() => setStage('landing')}
        onNameCaptured={handleApplyFarmerName}
        onEnterDemoMode={startDemoMode}
      />
    );
  } else {
  const farmerDisplayName =
    customFarmerName || user?.displayName || activeFarm.farmerName || 'Rajeshwar Prasad';

  // Phase 13 — navigation contract (Admin is authorized-users only).
  const isAuthorizedAdmin = Boolean(user) && !isDemoMode && user?.emailVerified !== false;
  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: t('nav.dashboard'), icon: <Home className="w-4 h-4" /> },
    { id: 'savedLands', label: t('nav.myLands'), icon: <LandPlot className="w-4 h-4" /> },
    { id: 'farms', label: t('nav.findLand'), icon: <MapPin className="w-4 h-4" /> },
    { id: 'cropCare', label: t('nav.cropCare'), icon: <Camera className="w-4 h-4" /> },
    { id: 'riskShield', label: t('nav.riskShield'), icon: <ShieldCheck className="w-4 h-4" /> },
    { id: 'disaster', label: t('nav.disaster'), icon: <ShieldAlert className="w-4 h-4" /> },
    { id: 'twin', label: t('nav.twin'), icon: <Layers className="w-4 h-4" /> },
    { id: 'mandi', label: t('nav.mandi'), icon: <IndianRupee className="w-4 h-4" /> },
    { id: 'financial', label: t('nav.financial'), icon: <Calculator className="w-4 h-4" /> },
    { id: 'reports', label: t('nav.alerts'), icon: <Bell className="w-4 h-4" /> },
    ...(isAuthorizedAdmin
      ? [{ id: 'farmProfile' as NavTab, label: t('nav.profileSettings'), icon: <Settings className="w-4 h-4" /> }]
      : []),
  ];

  // Phase 2 — grouped sidebar model. Only real, existing tabs are linked.
  const navById = new Map(navItems.map((item) => [item.id, item] as const));
  const navGroupDefs: Array<{ id: string; label: string; ids: NavTab[] }> = [
    { id: 'overview', label: t('nav.groups.overview'), ids: ['dashboard', 'savedLands'] },
    { id: 'intelligence', label: t('nav.groups.intelligence'), ids: ['cropCare', 'farms'] },
    { id: 'protection', label: t('nav.groups.protection'), ids: ['riskShield', 'disaster'] },
    { id: 'management', label: t('nav.groups.management'), ids: ['twin', 'mandi', 'financial'] },
    { id: 'other', label: t('nav.groups.other'), ids: ['reports', 'farmProfile'] },
  ];
  const navGroups: ShellNavGroup[] = navGroupDefs
    .map((group) => ({
      id: group.id,
      label: group.label,
      items: group.ids
        .map((id) => navById.get(id))
        .filter((x): x is NonNullable<typeof x> => Boolean(x)),
    }))
    .filter((group) => group.items.length > 0);

  const activeNav = navById.get(activeTab);
  const activeGroup = navGroupDefs.find((group) => group.ids.includes(activeTab));
  const pageTitle = activeNav?.label ?? t('nav.dashboard');
  const breadcrumb = [activeGroup?.label, pageTitle].filter((x): x is string => Boolean(x));

  const handleToggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('krishak_sidebar_collapsed', next ? '1' : '0');
      }
      return next;
    });
  };

  // Persistent notification bell + language toggle + profile — shared by both shells.
  const shellActions = (
    <>
      <NotificationCenter
        language={language}
        notifications={notifications}
        prefs={notifPrefs}
        pushPermission={pushPermission}
        onOpenNotification={handleOpenNotification}
        onMarkRead={handleMarkNotificationRead}
        onMarkAllRead={handleMarkAllNotificationsRead}
        onUpdatePrefs={handleUpdateNotifPrefs}
        onRequestBrowserPush={handleRequestBrowserPush}
      />
      <button
        type="button"
        onClick={() => setPermissionSetupOpen(true)}
        aria-label={language === 'hi' ? 'अनुमतियाँ प्रबंधित करें' : 'Manage permissions'}
        data-testid="permissions-btn"
        className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-[color:var(--kr-soft-border)] bg-white px-3 py-2 text-xs font-bold text-[color:var(--kr-premium-ink)] hover:border-[color:var(--kr-deep-emerald)] transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
      >
        <ShieldCheck className="w-3.5 h-3.5 text-[color:var(--kr-deep-emerald)]" />
        {language === 'hi' ? 'अनुमतियाँ' : 'Permissions'}
      </button>
      <button
        type="button"
        onClick={() => switchLanguage()}
        aria-label="Switch Language"
        data-testid="language-toggle-btn"
        className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-[color:var(--kr-royal-forest)] px-3.5 py-2 text-xs font-bold text-[color:var(--kr-fresh-lime)] hover:bg-[color:var(--kr-deep-emerald)] hover:text-white transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
      >
        <Globe className="w-3.5 h-3.5" />
        {language === 'hi' ? 'English' : 'हिन्दी'}
      </button>
      {(user || isDemoMode) && (
        <button
          type="button"
          onClick={() => setProfileOpen(true)}
          aria-label={language === 'hi' ? 'प्रोफ़ाइल खोलें' : 'Open user profile'}
          data-testid="profile-menu-btn"
          className="kr-avatar-btn w-10 h-10 shrink-0"
        >
          <span className="w-full h-full rounded-full overflow-hidden bg-[color:var(--kr-royal-forest)] border-2 border-white shadow-md flex items-center justify-center">
            {profilePhoto || user?.photoURL ? (
              <img
                src={profilePhoto || user?.photoURL || ''}
                alt={farmerDisplayName}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-sm font-extrabold text-[color:var(--kr-fresh-lime)] font-display">
                {farmerDisplayName.trim().charAt(0).toUpperCase() || 'K'}
              </span>
            )}
          </span>
        </button>
      )}
    </>
  );

  const landSelectorNode = (user || isDemoMode) ? (
    <LandSelector
      farms={farms}
      activeFarmId={activeFarmId}
      onSelect={setActiveFarmId}
      language={language}
    />
  ) : null;

  const mobileLandSelectorNode = (user || isDemoMode) ? (
    <LandSelector
      farms={farms}
      activeFarmId={activeFarmId}
      onSelect={setActiveFarmId}
      language={language}
      compact
    />
  ) : null;

  content = (
    <div className="kr-app-canvas min-h-screen text-[color:var(--kr-premium-ink)]">
      <AppSidebar
        groups={navGroups}
        activeTab={activeTab}
        onNavigate={setActiveTab}
        collapsed={sidebarCollapsed}
        onToggleCollapsed={handleToggleSidebar}
        onBrandClick={() => setActiveTab('dashboard')}
        language={language}
      />

      <div
        className="flex min-h-screen flex-col"
        data-shell-content
        data-collapsed={sidebarCollapsed}
      >
        {isDesktop ? (
          <AppTopbar
            title={pageTitle}
            breadcrumb={breadcrumb}
            actions={shellActions}
            landSelector={landSelectorNode}
            mobileMenuButton={
              <button
                type="button"
                onClick={handleToggleSidebar}
                aria-label={language === 'hi' ? 'साइडबार टॉगल करें' : 'Toggle sidebar'}
                className="inline-flex size-9 items-center justify-center rounded-xl border border-[color:var(--kr-soft-border)] bg-white text-[color:var(--kr-premium-ink)]"
              >
                <Menu className="size-4" />
              </button>
            }
          />
        ) : (
          <MobileHeader
            onOpenMenu={() => setMoreOpen(true)}
            onBrandClick={() => setActiveTab('dashboard')}
            language={language}
            landSelector={mobileLandSelectorNode}
            actions={shellActions}
          />
        )}

        <main
          ref={mainRef}
          key={activeTab}
          className="kr-module-enter flex-1 w-full mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-6 pb-28 lg:pb-12 max-w-[1500px]"
        >
        <AppStatusBar
          isOnline={isOnline}
          pendingSyncCount={pendingSyncCount}
          lastUpdatedAt={weather?.fetchedAt ?? null}
          language={language}
        />

        {user && !user.emailVerified && !isDemoMode && (
          <div className="mb-5 rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900">
            {language === 'hi'
              ? 'क्लाउड फ़ायरस्टोर सिंक के लिए अपना ईमेल सत्यापित करें। तब तक डेटा स्थानीय रूप से सुरक्षित रहेगा।'
              : 'Verify your email address to enable Cloud Firestore syncing. Changes remain cached locally until verified.'}
          </div>
        )}

        {/* Module content — sections reveal as they scroll into view */}
        <div className="kr-module-root">
        {activeTab === 'dashboard' && (
          <DashboardView
            language={language}
            farmerName={farmerDisplayName}
            isDemoMode={isDemoMode}
            farms={farms}
            activeFarm={activeFarm}
            weather={weather}
            weatherLoading={weatherLoading}
            weatherError={weatherError}
            onRefreshWeather={handleRefreshWeather}
            risk={riskAssessment}
            sowingPlan={sowingPlan}
            geminiConfigured={geminiConfigured}
            alerts={alerts}
            liveLocationBusy={liveLocationBusy}
            liveLocationError={liveLocationError}
            liveLocationSuccess={liveLocationSuccess}
            onSelectFarm={setActiveFarmId}
            onNavigate={setActiveTab}
            onOpenAssistant={() => setAssistantOpenSignal((n) => n + 1)}
            onLoadBiharDemo={() => {
              const owner = customFarmerName.trim() || 'Rajeshwar Prasad (Demo)';
              setIsDemoMode(true);
              setFarms(
                DEMO_FARMS.map((f, idx) => ({
                  ...f,
                  farmerName: owner,
                  farmName: idx === 0 && customFarmerName.trim() ? `${owner}'s ${f.farmName}` : f.farmName,
                }))
              );
              setActiveFarmId(DEMO_FARMS[0].id);
              setBaseAlerts(DEMO_ALERTS);
              setObservations(DEMO_OBSERVATIONS);
              setLiveLocationSuccess(null);
              setLiveLocationError(null);
            }}
            onCoverLiveLocationPlot={handleCoverLiveLocationPlot}
            onOpenKhataMarker={() => setKhataModalOpen(true)}
            onAdoptRecommendedCrop={handleAdoptRecommendedCrop}
            onUpdateFarmerName={handleApplyFarmerName}
            dailyActionPlan={dailyActionPlan}
            dailyActionPlanLoading={dailyActionPlanLoading}
            dailyActionPlanError={dailyActionPlanError}
            completedActionIds={completedActionIds}
            actionHistoryCount={actionHistory.length}
            onRefreshActionPlan={handleRefreshActionPlan}
            onToggleActionComplete={handleToggleActionComplete}
            irrigationAdvice={irrigationAdvice}
            farmerMoisture={farmerMoisture}
            onChangeFarmerMoisture={handleChangeFarmerMoisture}
            irrigationLogs={irrigationLogs}
            onLogIrrigation={handleLogIrrigation}
          />
        )}

        {activeTab === 'farms' && (
          <React.Suspense fallback={<ModuleFallback />}>
            <FarmsManagerView
              farms={farms}
              activeFarm={activeFarm}
              farmerName={farmerDisplayName}
              language={language}
              initialSearchQuery={villageSearchQuery}
              liveLocationBusy={liveLocationBusy}
              liveLocationError={liveLocationError}
              onSelectFarm={setActiveFarmId}
              onSaveFarm={handleSaveFarm}
              onDeleteFarm={handleDeleteFarm}
              onUpdateBoundary={handleUpdateBoundary}
              onCoverLiveLocationPlot={handleCoverLiveLocationPlot}
              onOpenKhataMarker={() => setKhataModalOpen(true)}
            />
          </React.Suspense>
        )}

        {activeTab === 'cropCare' && (
          <React.Suspense fallback={<ModuleFallback />}>
            <CropCareView
              activeFarm={activeFarm}
              language={language}
              geminiConfigured={geminiConfigured}
              screenings={screenings}
              onSaveScreening={handleSaveScreening}
            />
          </React.Suspense>
        )}

        {activeTab === 'riskShield' && (
          <RiskShieldView
            activeFarm={activeFarm}
            language={language}
            risk={riskAssessment}
            geminiConfigured={geminiConfigured}
          />
        )}

        {activeTab === 'financial' && (
          <React.Suspense fallback={<ModuleFallback />}>
            <FinancialSimulatorView
              activeFarm={activeFarm}
              language={language}
              savedScenarios={scenarios}
              onSaveScenario={handleSaveScenario}
              onExportPdf={handleExportPdf}
            />
          </React.Suspense>
        )}

        {activeTab === 'disaster' && (
          <React.Suspense fallback={<ModuleFallback />}>
            <DisasterIntelligenceView
              language={language}
              farms={farms}
              activeFarm={activeFarm}
              weather={weather}
              isDemoMode={isDemoMode}
              notifications={notifications}
              riskHistory={riskHistory}
              onSelectFarm={setActiveFarmId}
              onOpenFarmAlerts={(farmId) => {
                setActiveFarmId(farmId);
                setActiveTab('disaster');
              }}
              onAssessmentsComputed={(results, horizon) =>
                ingestCycle(
                  results,
                  horizon,
                  weather ? (weather.isStaleCache ? 'CACHED' : 'LIVE') : 'UNAVAILABLE',
                  undefined,
                  weather?.fetchedAt
                )
              }
              initialHazard={disasterInitialHazard}
              highRiskOnly={disasterHighRiskOnly}
            />
          </React.Suspense>
        )}

        {activeTab === 'savedLands' && (
          <React.Suspense fallback={<ModuleFallback />}>
            <SavedLandsView
              language={language}
              farms={farms}
              activeFarm={activeFarm}
              farmerName={farmerDisplayName}
              isDemoMode={isDemoMode}
              currentUserId={user?.uid ?? null}
              riskHistory={riskHistory}
              onSelectFarm={setActiveFarmId}
              onSaveFarm={handleSaveFarm}
              onDeleteFarm={handleDeleteFarm}
              onUpdateBoundary={handleUpdateBoundary}
              pendingLiveLocation={pendingLiveLocation}
              onConsumePendingLocation={() => setPendingLiveLocation(null)}
              onOpenOnMap={(farmId) => {
                setActiveFarmId(farmId);
                setActiveTab('disaster');
              }}
              onAskKrishak={(farmId) => {
                setActiveFarmId(farmId);
                setAssistantOpenSignal((n) => n + 1);
              }}
              onGenerateReport={(farmId) => {
                setActiveFarmId(farmId);
                setActiveTab('reports');
              }}
            />
          </React.Suspense>
        )}

        {activeTab === 'farmProfile' && (
          <FarmProfileView
            language={language}
            farmerName={farmerDisplayName}
            user={user}
            isDemoMode={isDemoMode}
            currentUserId={user?.uid ?? null}
            highContrast={highContrast}
            farms={farms}
            activeFarm={activeFarm}
            weather={weather}
            risk={riskAssessment}
            notifications={notifications}
            prefs={notifPrefs}
            pushPermission={pushPermission}
            riskHistory={riskHistory}
            screenings={screenings}
            observations={observations}
            scenarios={scenarios}
            onToggleLanguage={() => switchLanguage()}
            onToggleContrast={() => setHighContrast((v) => !v)}
            onSelectFarm={setActiveFarmId}
            onSaveFarm={handleSaveFarm}
            onDeleteFarm={handleDeleteFarm}
            onUpdateBoundary={handleUpdateBoundary}
            onOpenOnMap={(farmId) => {
              setActiveFarmId(farmId);
              setActiveTab('disaster');
            }}
            onOpenNotification={handleOpenNotification}
            onMarkRead={handleMarkNotificationRead}
            onMarkAllRead={handleMarkAllNotificationsRead}
            onUpdatePrefs={handleUpdateNotifPrefs}
            onRequestBrowserPush={handleRequestBrowserPush}
            onOpenReports={() => setActiveTab('reports')}
            onOpenCropCare={() => setActiveTab('cropCare')}
            onExportPdf={handleExportPdf}
          />
        )}

        {activeTab === 'twin' && (
          <React.Suspense fallback={<ModuleFallback />}>
            <DigitalTwinView
              activeFarm={activeFarm}
              language={language}
              weather={weather}
              risk={riskAssessment}
              observations={observations}
              scenarios={scenarios}
              onAddObservation={handleAddObservation}
            />
          </React.Suspense>
        )}

        {activeTab === 'mandi' && (
          <React.Suspense fallback={<ModuleFallback />}>
            <MandiView
              language={language}
              activeFarm={activeFarm}
              onOpenMarketMap={() => setActiveTab('disaster')}
              onCreateAlert={handleMandiAlert}
            />
          </React.Suspense>
        )}

        {activeTab === 'reports' && (
          <ReportsAlertsView
            activeFarm={activeFarm}
            language={language}
            weather={weather}
            risk={riskAssessment}
            sowingPlan={sowingPlan}
            alerts={alerts}
            pendingSyncCount={pendingSyncCount}
            isOnline={isOnline}
            onMarkAlertRead={handleMarkAlertRead}
          />
        )}
        </div>
      </main>

      {/* Mobile bottom navigation — Phase 6: Home · My Farm · Crop Scan · Risk · More */}
      <MobileBottomNav
        activeTab={activeTab}
        onNavigate={setActiveTab}
        items={[
          { id: 'dashboard', label: language === 'hi' ? 'होम' : 'Home', icon: <Home className="w-5 h-5" /> },
          { id: 'savedLands', label: language === 'hi' ? 'मेरा खेत' : 'My Farm', icon: <LandPlot className="w-5 h-5" /> },
          { id: 'cropCare', label: language === 'hi' ? 'फसल स्कैन' : 'Crop Scan', icon: <Camera className="w-5 h-5" /> },
          { id: 'mandi', label: language === 'hi' ? 'मंडी भाव' : 'Mandi', icon: <IndianRupee className="w-5 h-5" /> },
          { id: 'riskShield', label: language === 'hi' ? 'जोखिम' : 'Risk', icon: <ShieldCheck className="w-5 h-5" /> },
        ]}
        onMore={() => setMoreOpen(true)}
        moreLabel={language === 'hi' ? 'और' : 'More'}
        moreActive={!['dashboard', 'savedLands', 'cropCare', 'mandi', 'riskShield'].includes(activeTab)}
      />

      {/* Organised "More" sheet for every remaining module */}
      <MoreSheet
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        groups={navGroups}
        activeTab={activeTab}
        onNavigate={setActiveTab}
        language={language}
        utility={
          <>
            <button
              type="button"
              onClick={() => switchLanguage()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[color:var(--kr-royal-forest)] px-3.5 py-2.5 text-xs font-bold text-[color:var(--kr-fresh-lime)] hover:bg-[color:var(--kr-deep-emerald)] hover:text-white transition-colors whitespace-nowrap"
            >
              <Globe className="w-4 h-4" />
              {language === 'hi' ? 'English' : 'हिन्दी'}
            </button>
            <button
              type="button"
              onClick={() => setHighContrast((v) => !v)}
              aria-pressed={highContrast}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[color:var(--kr-soft-border)] bg-white px-3.5 py-2.5 text-xs font-semibold text-[color:var(--kr-premium-ink)] whitespace-nowrap"
            >
              <Contrast className="w-4 h-4" />
              {language === 'hi' ? 'उच्च कंट्रास्ट' : 'Contrast'}
            </button>
            <PWAInstallButton language={language} />
          </>
        }
      />

      {/* Khata / Khesra Land Parcel Marker Modal */}
      <KhataKhesraMarkerModal
        open={khataModalOpen}
        language={language}
        farmerName={farmerDisplayName}
        activeFarm={activeFarm}
        savedFarms={farms}
        onClose={() => setKhataModalOpen(false)}
        onMarkParcel={handleMarkKhataParcel}
      />

      {/* User Profile — edit photo, name, email and contact details */}
      <UserProfileMenu
        open={profileOpen}
        language={language}
        user={user}
        isDemoMode={isDemoMode}
        isOnline={isOnline}
        farmerName={farmerDisplayName}
        photoUrl={profilePhoto}
        onClose={() => setProfileOpen(false)}
        onSaved={handleProfileSaved}
        onLogout={handleLogout}
      />

      {/* Siri-Inspired Voice Assistant Orb */}
      <VoiceAssistantOrb
        language={language}
        openSignal={assistantOpenSignal}
        farmContext={{
          farmName: activeFarm.farmName,
          cropType: activeFarm.cropType,
          cropStage: activeFarm.cropStage,
          village: activeFarm.village,
          district: activeFarm.district,
          drainageCondition: activeFarm.drainageCondition,
          irrigationMethod: activeFarm.irrigationMethod,
          khataNumber: activeFarm.khataNumber,
          khesraNumber: activeFarm.khesraNumber,
          soilType: activeFarm.soilType,
          topRecommendedCrop: sowingPlan.recommendations[0]?.nameEn,
          tempC: weather?.currentTempC,
          weatherLabel: weather ? describeWeatherCode(weather.weatherCode, language) : undefined,
          humidityPct: weather?.humidityPct,
          rainMm: weather?.daily?.[0]?.rainfallMm,
          riskIndex: riskAssessment?.riskIndex,
          riskCategory: riskAssessment?.riskCategory,
          areaHectares: activeFarm.areaHectares,
          boundaryCorners: activeFarm.boundaryPoints.length,
          activeAlerts: notifications.filter((n) => !n.isRead).length,
        }}
        onExecuteAction={handleVoiceAction}
      />

      {/* Spec §5 — one-time premium permission setup; dismissible, never blocks the dashboard. */}
      {permissionSetupOpen && (
        <PermissionSetupScreen
          language={language}
          onClose={() => setPermissionSetupOpen(false)}
        />
      )}
      </div>
    </div>
  );
  }

  return (
    <>
      {content}
      <AnimatePresence>
        {appExperience && !splashDone ? (
          <AppSplash
            language={language}
            statusEn={splashStatusEn}
            statusHi={splashStatusHi}
            onRetry={handleSplashRetry}
          />
        ) : null}
      </AnimatePresence>
    </>
  );
}
