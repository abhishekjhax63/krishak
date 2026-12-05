import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  Bell,
  Calculator,
  Camera,
  Check,
  ChevronRight,
  CloudRain,
  Crosshair,
  Droplets,
  Edit3,
  FileText,
  Landmark,
  Layers,
  MapPin,
  RefreshCw,
  Ruler,
  ScanLine,
  ShieldAlert,
  Sparkles,
  Sprout,
  User,
  Wind,
} from 'lucide-react';
import type { AlertItem, FarmRecord } from '../services/demoData';
import { describeWeatherCode, type LiveWeatherData } from '../services/weatherService';
import type { RiskAssessmentResult } from '../utils/riskEngine';
import type { SowingPlanResult, SowingRecommendationItem } from '../utils/sowingAdvisor';
import type { DailyAction, DailyActionPlan } from '../utils/dailyActionPlan';
import type {
  FarmerMoistureReading,
  IrrigationAdviceResult,
  IrrigationLogEntry,
} from '../utils/irrigationAdvisor';
import { SowingAdvisorCard } from './SowingAdvisorCard';
import { DailyActionPlanCard } from './DailyActionPlanCard';
import { IrrigationAdvisorCard } from './IrrigationAdvisorCard';
import { DashboardPlotMapPreview } from './DashboardPlotMapPreview';
import {
  AnimatedStatistic,
  BentoGrid,
  BentoItem,
  Chip,
  DataSourceLabel,
  ImageCard,
  PremiumButton,
  PremiumCard,
  RiskIndicator,
  SectionHeader,
  cx,
  riskLevelFromSeverity,
} from './ui';

export type NavTab =
  | 'dashboard'
  | 'savedLands'
  | 'farms'
  | 'cropCare'
  | 'riskShield'
  | 'financial'
  | 'disaster'
  | 'twin'
  | 'mandi'
  | 'reports'
  | 'farmProfile';

interface DashboardViewProps {
  language: 'en' | 'hi';
  farmerName: string;
  isDemoMode: boolean;
  farms: FarmRecord[];
  activeFarm: FarmRecord;
  weather: LiveWeatherData | null;
  weatherLoading: boolean;
  weatherError: string | null;
  /** Spec §1 — manual refresh of the live weather for the active farm. */
  onRefreshWeather: () => void;
  risk: RiskAssessmentResult | null;
  sowingPlan: SowingPlanResult;
  dailyActionPlan: DailyActionPlan | null;
  dailyActionPlanLoading: boolean;
  dailyActionPlanError: string | null;
  completedActionIds: string[];
  actionHistoryCount: number;
  onRefreshActionPlan: () => void;
  onToggleActionComplete: (action: DailyAction) => void;
  irrigationAdvice: IrrigationAdviceResult;
  farmerMoisture: FarmerMoistureReading;
  onChangeFarmerMoisture: (reading: FarmerMoistureReading) => void;
  irrigationLogs: IrrigationLogEntry[];
  onLogIrrigation: () => void;
  geminiConfigured: boolean;
  alerts: AlertItem[];
  liveLocationBusy?: boolean;
  liveLocationError?: string | null;
  liveLocationSuccess?: string | null;
  onSelectFarm: (id: string) => void;
  onNavigate: (tab: NavTab) => void;
  /** Opens the KRISHAK AI assistant (Phase 7 quick action). */
  onOpenAssistant: () => void;
  onLoadBiharDemo: () => void;
  onCoverLiveLocationPlot: () => Promise<void>;
  onOpenKhataMarker: () => void;
  onAdoptRecommendedCrop: (item: SowingRecommendationItem) => Promise<void>;
  onUpdateFarmerName: (newName: string) => void;
}

type WeatherCond = 'clear' | 'cloud' | 'rain' | 'storm' | 'fog' | 'snow';

/** Map a WMO weather code onto one of the six atmospheric backgrounds. */
function weatherConditionFromCode(code: number): WeatherCond {
  if (code === 0) return 'clear';
  if (code >= 1 && code <= 3) return 'cloud';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 67) return 'rain';
  if (code >= 71 && code <= 77) return 'snow';
  if (code >= 80 && code <= 82) return 'rain';
  if (code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  return 'cloud';
}

/**
 * Formats an Open-Meteo local wall-clock time (`2026-12-05T13:00`) for the hourly
 * strip. Open-Meteo already returns farm-local time (IST for Indian farms), so the
 * hour is read straight from the string — no timezone re-interpretation needed.
 */
function formatHourLabel(localIso: string, language: 'en' | 'hi'): string {
  const hourStr = localIso.slice(11, 13);
  const hour = Number(hourStr);
  if (!Number.isFinite(hour) || hourStr.length !== 2) return localIso;
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const period = hour < 12 ? (language === 'hi' ? 'सुबह' : 'AM') : language === 'hi' ? 'शाम' : 'PM';
  return `${h12} ${period}`;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  language,
  farmerName,
  isDemoMode,
  activeFarm,
  weather,
  weatherLoading,
  weatherError,
  onRefreshWeather,
  risk,
  sowingPlan,
  dailyActionPlan,
  dailyActionPlanLoading,
  dailyActionPlanError,
  completedActionIds,
  actionHistoryCount,
  onRefreshActionPlan,
  onToggleActionComplete,
  irrigationAdvice,
  farmerMoisture,
  onChangeFarmerMoisture,
  irrigationLogs,
  onLogIrrigation,
  geminiConfigured,
  alerts,
  liveLocationBusy = false,
  liveLocationError = null,
  liveLocationSuccess = null,
  onNavigate,
  onOpenAssistant,
  onLoadBiharDemo,
  onCoverLiveLocationPlot,
  onOpenKhataMarker,
  onAdoptRecommendedCrop,
  onUpdateFarmerName,
}) => {
  const { t } = useTranslation();
  const reduce = useReducedMotion();
  const unreadCount = alerts.filter((a) => !a.isRead).length;
  const severityOrder = { CRITICAL: 0, WARNING: 1, INFO: 2 } as const;
  const highPriorityAlerts = [...alerts]
    .filter((a) => !a.isRead && a.severity !== 'INFO')
    .sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity])
    .slice(0, 2);

  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(farmerName);
  useEffect(() => {
    setDraftName(farmerName);
  }, [farmerName]);

  // Subtle hero parallax — transform only, never opacity.
  const heroRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ['start end', 'end start'] });
  const heroMediaY = useTransform(scrollYProgress, [0, 1], ['-4%', '6%']);

  const forecastData =
    weather?.daily.slice(0, 7).map((d) => ({
      day: d.date.slice(5),
      maxC: d.tempMaxC,
      rainMm: d.rainfallMm,
    })) ?? [];

  const weatherCond: WeatherCond = weather ? weatherConditionFromCode(weather.weatherCode) : 'cloud';
  const riskLevel = riskLevelFromSeverity(risk?.riskCategory);

  const ha = language === 'hi' ? 'हे' : 'ha';

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* ============================ Welcome hero ============================ */}
      <div ref={heroRef} className="kr-hero-frame kr-mask-up min-h-[15rem] shadow-[var(--kr-shadow-lg)]">
        <motion.div className="kr-hero-frame__media" style={reduce ? undefined : { y: heroMediaY }}>
          <img
            src="/src/assets/images/hero_cinematic_field.jpg"
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
          />
        </motion.div>
        <span className="kr-hero-frame__scrim" />

        <div className="kr-hero-frame__body p-5 sm:p-7 lg:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[color:var(--kr-accent-lime)] px-3 py-1 text-[0.72rem] font-bold text-[color:var(--kr-brand-forest)] shadow-[0_6px_16px_-8px_rgba(16,61,45,0.7)]">
              {t('dashboard.greeting')} · {t('nav.groups.overview')}
            </span>
            {isDemoMode && activeFarm.isDemo ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[color:var(--kr-color-gold)]/60 bg-[color:var(--kr-color-gold)] px-3 py-1 text-[0.72rem] font-bold text-[#3a2c07] shadow-[0_6px_16px_-8px_rgba(90,70,20,0.7)]">
                {t('dashboard.demoBadge')}
              </span>
            ) : null}
          </div>

          <div className="mt-4 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-3">
                <img
                  src="/src/assets/images/farmer_avatar_1795356357467.jpg"
                  alt={farmerName}
                  referrerPolicy="no-referrer"
                  className="size-12 shrink-0 rounded-2xl object-cover ring-2 ring-[color:var(--kr-fresh-lime)]/70 sm:size-14"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {editingName ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (draftName.trim()) {
                            onUpdateFarmerName(draftName.trim());
                            setEditingName(false);
                          }
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <input
                          type="text"
                          aria-label={t('auth.ownerNameLabel')}
                          value={draftName}
                          onChange={(e) => setDraftName(e.target.value)}
                          className="kr-field h-9 max-w-[12rem] px-2.5 text-xs"
                        />
                        <PremiumButton type="submit" size="sm" icon={<Check className="size-3.5" />}>
                          {language === 'hi' ? 'सहेजें' : 'Save'}
                        </PremiumButton>
                      </form>
                    ) : (
                      <span className="kr-lead text-[#dcebd6]">
                        {t('dashboard.greeting')},{' '}
                        <strong className="font-bold text-white">{farmerName}</strong>
                      </span>
                    )}
                    {!editingName ? (
                      <button
                        type="button"
                        data-testid="edit-owner-name-btn"
                        onClick={() => setEditingName(true)}
                        className="inline-flex items-center gap-1 rounded-full bg-white/12 px-2.5 py-1 text-[11px] font-semibold text-[color:var(--kr-fresh-lime)] backdrop-blur-sm transition-colors hover:bg-white/20"
                      >
                        <Edit3 className="size-3" />
                        {t('dashboard.editOwnerName')}
                      </button>
                    ) : null}
                  </div>

                  <h1 className="kr-h1 mt-1 text-white text-shadow-hero">{activeFarm.farmName}</h1>
                </div>
              </div>

              <p
                data-testid="dashboard-plot-owner"
                className="mt-2 flex items-center gap-1.5 text-xs font-bold text-[color:var(--kr-accent-lime)]"
              >
                <User className="size-3.5 shrink-0" />
                {language === 'hi'
                  ? `यह ${activeFarm.farmerName} का प्लॉट है`
                  : `${t('dashboard.plotOwnershipPrefix')}: ${activeFarm.farmerName}`}
              </p>

              <p className="kr-caption mt-1 text-[#cfe3c8]">
                {activeFarm.village}
                {activeFarm.tehsil ? ` (${activeFarm.tehsil})` : ''}, {activeFarm.district}, {activeFarm.state}
                {' · '}
                {activeFarm.cropType}
                {' · '}
                <span className="kr-num font-bold text-[color:var(--kr-accent-lime)]">
                  {activeFarm.areaHectares} {ha} ({activeFarm.boundaryPoints.length} pts)
                </span>
              </p>
              {(activeFarm.khataNumber || activeFarm.khesraNumber || activeFarm.soilType) && (
                <p
                  data-testid="dashboard-khata-summary"
                  className="kr-caption mt-1 text-[#e6f4df]"
                >
                  <span className="kr-num font-semibold">
                    {language === 'hi' ? 'ख़ाता:' : 'Khata No:'}{' '}
                    <span className="text-[color:var(--kr-accent-lime)]">{activeFarm.khataNumber || '-'}</span>
                    {' · '}
                    {language === 'hi' ? 'खेसरा:' : 'Khesra No:'}{' '}
                    <span className="text-[color:var(--kr-accent-lime)]">{activeFarm.khesraNumber || '-'}</span>
                  </span>
                  {activeFarm.soilType ? (
                    <>
                      {' · '}
                      <span className="kr-num font-semibold text-[color:var(--kr-accent-lime)]">
                        {activeFarm.soilType}
                      </span>
                    </>
                  ) : null}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 lg:justify-end">
              <PremiumButton
                variant="primary"
                size="md"
                data-testid="open-khata-khesra-btn"
                onClick={onOpenKhataMarker}
                icon={<Landmark className="size-4" />}
              >
                {t('farms.markByKhataBtn')}
              </PremiumButton>
              <PremiumButton
                variant="gold"
                size="md"
                data-testid="cover-live-location-btn"
                loading={liveLocationBusy}
                onClick={() => void onCoverLiveLocationPlot()}
                icon={<Crosshair className="size-4" />}
              >
                {liveLocationBusy ? t('dashboard.coveringLiveLocation') : t('dashboard.coverLiveLocation')}
              </PremiumButton>
              <PremiumButton
                variant="secondary"
                size="md"
                onClick={() => onNavigate('farms')}
                icon={<MapPin className="size-4" />}
              >
                {t('dashboard.viewOnMap')}
              </PremiumButton>
              <button
                type="button"
                onClick={onLoadBiharDemo}
                className="rounded-full px-3 py-2 text-xs font-medium text-white/60 underline-offset-2 transition-colors hover:text-white hover:underline"
              >
                {t('dashboard.loadBiharDemo')}
              </button>
            </div>
          </div>

          {liveLocationSuccess && (
            <div
              data-testid="live-location-success-banner"
              className="mt-4 rounded-2xl border border-[color:var(--kr-fresh-lime)]/35 bg-[color:var(--kr-fresh-lime)]/15 px-4 py-2.5 text-xs font-semibold text-[color:var(--kr-fresh-lime)]"
            >
              {liveLocationSuccess}
            </div>
          )}
          {liveLocationError && (
            <div
              data-testid="live-location-error-banner"
              className="mt-4 rounded-2xl border border-amber-300/40 bg-amber-400/15 px-4 py-2.5 text-xs text-amber-100"
            >
              {liveLocationError}
            </div>
          )}
        </div>
      </div>

      {/* Phase 7 — three primary quick actions (My Farm · Scan Crop · Ask AI) */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3" data-testid="dashboard-quick-actions">
        {[
          {
            key: 'farm',
            label: language === 'hi' ? 'मेरा खेत' : 'My Farm',
            icon: <Sprout className="size-5" />,
            onClick: () => onNavigate('savedLands'),
          },
          {
            key: 'scan',
            label: language === 'hi' ? 'फसल स्कैन' : 'Scan Crop',
            icon: <Camera className="size-5" />,
            onClick: () => onNavigate('cropCare'),
          },
          {
            key: 'ai',
            label: language === 'hi' ? 'AI से पूछें' : 'Ask AI',
            icon: <Sparkles className="size-5" />,
            onClick: onOpenAssistant,
          },
        ].map((action) => (
          <button
            key={action.key}
            type="button"
            onClick={action.onClick}
            data-testid={`dashboard-quick-${action.key}`}
            className="group flex min-h-[76px] flex-col items-center justify-center gap-2 rounded-2xl border border-[color:var(--kr-app-border)] bg-[color:var(--kr-app-card)] px-2 py-3 text-center transition-transform active:scale-[0.97]"
          >
            <span className="inline-flex size-10 items-center justify-center rounded-full bg-[color:var(--kr-accent-lime)] text-[color:var(--kr-brand-forest)] shadow-[0_6px_16px_-8px_rgba(16,61,45,0.55)]">
              {action.icon}
            </span>
            <span className="text-[11px] font-bold text-[color:var(--kr-app-text)]">{action.label}</span>
          </button>
        ))}
      </div>

      {/* ========================= Overview statistics ======================= */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <AnimatedStatistic
          label={t('farms.areaHectares')}
          value={activeFarm.areaHectares}
          unit={ha}
          decimals={2}
          icon={<Ruler className="size-4" />}
        />
        <AnimatedStatistic
          label={language === 'hi' ? 'सीमा बिंदु' : 'Boundary points'}
          value={activeFarm.boundaryPoints.length}
          unit="pts"
          icon={<ScanLine className="size-4" />}
        />
        <AnimatedStatistic
          label={language === 'hi' ? 'जोखिम सूचकांक' : 'Risk Index'}
          value={risk?.riskIndex ?? null}
          unit="/ 100"
          tone="emerald"
          icon={<Activity className="size-4" />}
        />
        <AnimatedStatistic
          label={t('dashboard.alertsTitle')}
          value={unreadCount}
          unit={language === 'hi' ? 'नए' : 'new'}
          tone="gold"
          icon={<Bell className="size-4" />}
        />
      </div>

      {/* ================ AI Daily Farm Action Plan (primary) =============== */}
      <DailyActionPlanCard
        language={language}
        farmName={activeFarm.farmName}
        plan={dailyActionPlan}
        loading={dailyActionPlanLoading}
        error={dailyActionPlanError}
        completedActionIds={completedActionIds}
        historyCount={actionHistoryCount}
        geminiConfigured={geminiConfigured}
        onRefresh={onRefreshActionPlan}
        onToggleComplete={onToggleActionComplete}
      />

      {/* ==================== High-priority alerts surfaces ================== */}
      {highPriorityAlerts.length > 0 && (
        <section
          data-testid="dashboard-high-priority-alerts"
          className="kr-card kr-card--emerald kr-mask-up p-4 sm:p-5"
        >
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2 className="kr-h3 flex items-center gap-2 text-white">
              <AlertTriangle className="size-4 text-[color:var(--kr-fresh-lime)]" />
              {language === 'hi' ? 'उच्च प्राथमिकता अलर्ट' : 'High-priority alerts'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('disaster')}
              className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[color:var(--kr-fresh-lime)] hover:underline"
            >
              {language === 'hi' ? 'आपदा नक्शा' : 'Disaster map'}
              <ChevronRight className="size-3.5" />
            </button>
          </div>
          <ul className="space-y-1.5">
            {highPriorityAlerts.map((a) => (
              <li key={a.id} className="flex items-start gap-2">
                <span
                  aria-hidden="true"
                  className={cx(
                    'mt-1 inline-block size-2 shrink-0 rounded-full',
                    a.severity === 'CRITICAL' ? 'bg-[color:var(--kr-risk-high)]' : 'bg-[color:var(--kr-metallic-gold)]',
                  )}
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white">{language === 'hi' ? a.titleHi : a.titleEn}</p>
                  <p className="text-[11px] text-white/70">{language === 'hi' ? a.messageHi : a.messageEn}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ==================== Weather + Risk Shield bento ==================== */}
      <BentoGrid>
        {/* Cinematic, condition-specific weather atmosphere */}
        <BentoItem span={7}>
          <section
            className="kr-wx flex h-full min-h-[19rem] flex-col justify-between rounded-[1.75rem] p-6 shadow-[var(--kr-shadow-lg)]"
            data-wx={weatherCond}
          >
            <span className="kr-wx__sky" aria-hidden="true" />
            <span className="kr-wx__fx" aria-hidden="true" />

            <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="kr-eyebrow text-[color:var(--kr-fresh-lime)]">
                  {t('dashboard.liveWeather')} · {activeFarm.village}
                </p>
                <div className="mt-1.5">
                  {weather ? (
                    <DataSourceLabel
                      className="!text-white/70"
                      source={weather.provider}
                      observedAt={new Date(weather.fetchedAt).toLocaleString(
                        language === 'hi' ? 'hi-IN' : 'en-IN',
                      )}
                      estimated={Boolean(weather.isStaleCache)}
                    />
                  ) : (
                    <span className="text-[11px] text-white/70">{t('dashboard.forecast7d')}</span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('farms')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/15 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/25"
                >
                  <MapPin className="size-3.5" />
                  {activeFarm.centerLat.toFixed(2)}, {activeFarm.centerLng.toFixed(2)}
                </button>
                <button
                  type="button"
                  onClick={onRefreshWeather}
                  disabled={weatherLoading}
                  aria-label={language === 'hi' ? 'मौसम रीफ़्रेश करें' : 'Refresh weather'}
                  data-testid="weather-refresh-btn"
                  className="inline-flex size-8 items-center justify-center rounded-xl border border-white/20 bg-white/15 text-white backdrop-blur-md transition-colors hover:bg-white/25 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <RefreshCw className={`size-3.5 ${weatherLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            <div className="relative z-10 mt-6">
              {weatherLoading ? (
                <div className="space-y-3">
                  <div className="kr-skeleton h-12 w-40 !bg-white/15" />
                  <div className="kr-skeleton h-4 w-56 !bg-white/12" />
                </div>
              ) : weatherError && !weather ? (
                <div className="rounded-2xl border border-red-400/30 bg-red-950/60 p-4 text-xs text-red-100">
                  {weatherError}
                </div>
              ) : weather ? (
                <>
                <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <div className="kr-num-lg text-4xl text-white sm:text-5xl">
                      {weather.currentTempC.toFixed(1)}°C
                    </div>
                    <p className="mt-1 text-sm font-semibold text-[color:var(--kr-fresh-lime)]">
                      {describeWeatherCode(weather.weatherCode, language)}
                    </p>
                    {weather.precipProbabilityPct !== undefined && (
                      <p className="mt-1 text-[11px] font-semibold text-white/75">
                        <CloudRain className="mr-1 inline size-3.5 align-[-2px]" />
                        {language === 'hi' ? 'बारिश की संभावना' : 'Rain chance'}{' '}
                        {Math.round(weather.precipProbabilityPct)}%
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-4 rounded-2xl border border-white/15 bg-black/25 p-3.5 text-xs backdrop-blur-md">
                    <div>
                      <p className="flex items-center gap-1 text-white/65">
                        <Droplets className="size-3.5 text-[color:var(--kr-fresh-lime)]" />
                        {language === 'hi' ? 'नमी' : 'Humidity'}
                      </p>
                      <p className="kr-num mt-1 text-sm font-bold text-white">{weather.humidityPct}%</p>
                    </div>
                    <div>
                      <p className="flex items-center gap-1 text-white/65">
                        <CloudRain className="size-3.5 text-[color:var(--kr-fresh-lime)]" />
                        {language === 'hi' ? 'वर्षा' : 'Rain'}
                      </p>
                      <p className="kr-num mt-1 text-sm font-bold text-white">{weather.rainfallMm} mm</p>
                    </div>
                    <div>
                      <p className="flex items-center gap-1 text-white/65">
                        <Wind className="size-3.5 text-[color:var(--kr-fresh-lime)]" />
                        {language === 'hi' ? 'हवा' : 'Wind'}
                      </p>
                      <p className="kr-num mt-1 text-sm font-bold text-white">{weather.windKmh} km/h</p>
                    </div>
                  </div>
                </div>

                {/* Next 24 hours — real Open-Meteo hourly forecast (never fabricated). */}
                {weather.hourly && weather.hourly.length > 0 && (
                  <div className="mt-5 border-t border-white/15 pt-4" data-testid="weather-hourly">
                    <p className="kr-caption mb-2 text-white/70">
                      {language === 'hi' ? 'अगले 24 घंटे' : 'Next 24 hours'}
                    </p>
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {weather.hourly.slice(0, 12).map((hour) => (
                        <div
                          key={hour.time}
                          className="flex min-w-[4.5rem] shrink-0 flex-col items-center gap-1 rounded-2xl border border-white/15 bg-black/20 px-2.5 py-2 text-center backdrop-blur-md"
                        >
                          <span className="text-[10px] font-semibold text-white/70">
                            {formatHourLabel(hour.time, language)}
                          </span>
                          <span className="kr-num text-sm font-bold text-white">
                            {hour.tempC.toFixed(0)}°
                          </span>
                          <span className="text-[10px] font-semibold text-[color:var(--kr-fresh-lime)]">
                            {hour.precipProbabilityPct !== undefined
                              ? `${Math.round(hour.precipProbabilityPct)}%`
                              : `${hour.rainfallMm.toFixed(1)}mm`}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                </>
              ) : null}
            </div>
          </section>
        </BentoItem>

        {/* Risk Shield summary */}
        <BentoItem span={5}>
          <PremiumCard className="flex h-full flex-col justify-between p-6">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="kr-h2">{t('dashboard.riskSummary')}</h2>
                <span className="kr-num kr-caption">{risk?.ruleVersion || 'KRISHAK-RULE-v2.1'}</span>
              </div>

              {risk ? (
                <div className="mt-4">
                  <div className="flex items-center gap-3">
                    <span className="kr-num-lg text-4xl text-[color:var(--kr-premium-ink)]">{risk.riskIndex}</span>
                    <span className="kr-caption">/ 100</span>
                    <RiskIndicator
                      className="ml-auto"
                      level={riskLevel}
                      size="lg"
                      pulse={riskLevel === 'high'}
                      label={risk.riskCategory}
                    />
                  </div>
                  <p className="kr-body mt-3">{language === 'hi' ? risk.explanationsHi[0] : risk.explanationsEn[0]}</p>
                  <p className="kr-caption mt-3">{language === 'hi' ? risk.disclaimerHi : risk.disclaimerEn}</p>
                </div>
              ) : (
                <p className="kr-body mt-4">
                  {language === 'hi'
                    ? 'मौसम डेटा मिलते ही जोखिम स्कोर दिखेगा।'
                    : 'Risk score computes automatically once weather loads.'}
                </p>
              )}
            </div>

            <div className="mt-5 flex items-center justify-between gap-3 border-t border-[color:var(--kr-soft-border)] pt-4">
              <PremiumButton
                variant="primary"
                size="sm"
                onClick={() => onNavigate('riskShield')}
                icon={<ShieldAlert className="size-4" />}
              >
                {language === 'hi' ? 'जोखिम रिपोर्ट खोलें' : 'Open Risk Report'}
              </PremiumButton>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="whitespace-nowrap text-xs font-semibold text-[color:var(--kr-deep-emerald)] hover:underline"
              >
                {unreadCount} {language === 'hi' ? 'नए अलर्ट' : 'unread alerts'}
              </button>
            </div>
          </PremiumCard>
        </BentoItem>

        {/* 7-day forecast */}
        {weather && forecastData.length > 0 && (
          <BentoItem span={12}>
            <PremiumCard className="p-5 sm:p-6">
              <SectionHeader
                title={t('dashboard.forecast7d')}
                subtitle={`${weather.provider} · ${weather.lat.toFixed(2)}, ${weather.lng.toFixed(2)}`}
              />

              <div className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
                {weather.daily.slice(0, 7).map((d) => (
                  <div
                    key={d.date}
                    className="flex flex-col justify-between rounded-2xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] p-3"
                  >
                    <span className="kr-caption kr-num font-semibold">{d.date.slice(5)}</span>
                    <div className="kr-num mt-1.5 flex items-baseline gap-1">
                      <span className="text-base font-bold text-[color:var(--kr-premium-ink)]">
                        {d.tempMaxC.toFixed(0)}°
                      </span>
                      <span className="text-xs text-[color:var(--kr-secondary-text)]">/{d.tempMinC.toFixed(0)}°</span>
                    </div>
                    <span className="kr-num mt-1 text-[11px] font-medium text-[color:var(--kr-deep-emerald)]">
                      {d.rainfallMm.toFixed(1)} mm
                    </span>
                  </div>
                ))}
              </div>

              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={forecastData}>
                    <defs>
                      <linearGradient id="krMaxGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#087f5b" stopOpacity={0.45} />
                        <stop offset="100%" stopColor="#087f5b" stopOpacity={0.03} />
                      </linearGradient>
                      <linearGradient id="krRainGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#c6f36b" stopOpacity={0.6} />
                        <stop offset="100%" stopColor="#c6f36b" stopOpacity={0.05} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="day" tick={{ fontSize: 11 }} stroke="#52635a" />
                    <YAxis tick={{ fontSize: 11 }} stroke="#52635a" width={36} />
                    <Tooltip
                      contentStyle={{ borderRadius: 14, border: '1px solid var(--kr-soft-border)', fontSize: 12 }}
                    />
                    <Area
                      type="monotone"
                      dataKey="maxC"
                      name={language === 'hi' ? 'अधिकतम °C' : 'Max °C'}
                      stroke="#087f5b"
                      fill="url(#krMaxGrad)"
                    />
                    <Area
                      type="monotone"
                      dataKey="rainMm"
                      name={language === 'hi' ? 'वर्षा (mm)' : 'Rain (mm)'}
                      stroke="#1f8f6a"
                      fill="url(#krRainGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </PremiumCard>
          </BentoItem>
        )}

        {/* Active plot satellite preview */}
        <BentoItem span={12}>
          <DashboardPlotMapPreview
            language={language}
            activeFarm={activeFarm}
            onOpenKhataMarker={onOpenKhataMarker}
            onOpenFullMap={() => onNavigate('farms')}
          />
        </BentoItem>
      </BentoGrid>

      {/* ================== Smart irrigation intelligence ================== */}
      <IrrigationAdvisorCard
        language={language}
        advice={irrigationAdvice}
        farmerMoisture={farmerMoisture}
        onChangeMoisture={onChangeFarmerMoisture}
        onLogIrrigation={onLogIrrigation}
        irrigationLogs={irrigationLogs}
        farmAreaHectares={activeFarm.areaHectares}
      />

      {/* ================== Smart crop recommendation ================== */}
      <SowingAdvisorCard
        language={language}
        activeFarm={activeFarm}
        sowingPlan={sowingPlan}
        plotAlerts={alerts}
        geminiConfigured={geminiConfigured}
        onAdoptRecommendedCrop={onAdoptRecommendedCrop}
        onOpenReportsAlerts={() => onNavigate('reports')}
      />

      {/* ================== Intelligence modules ================== */}
      <section>
        <SectionHeader title={t('dashboard.quickTools')} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <ImageCard
            src="/src/assets/images/feat_crop_intelligence.jpg"
            alt={t('nav.cropCare')}
            ratio="16 / 10"
            onClick={() => onNavigate('cropCare')}
            title={t('nav.cropCare')}
            subtitle={t('nav.groups.intelligence')}
            badge={
              <Chip tone="lime">
                <Camera className="size-3" />
              </Chip>
            }
          >
            <p className="kr-caption">
              {language === 'hi'
                ? 'फसल की पत्ती की फोटो अपलोड करें और AI दृश्य मार्गदर्शन प्राप्त करें।'
                : 'Upload a crop leaf image for conservative Gemini visual interpretation.'}
            </p>
          </ImageCard>

          <ImageCard
            src="/src/assets/images/digital_twin_aerial_1795356357819.jpg"
            alt={t('nav.twin')}
            ratio="16 / 10"
            onClick={() => onNavigate('twin')}
            title={t('nav.twin')}
            subtitle={language === 'hi' ? 'खेत की सीमा व इतिहास' : 'Field geometry & timeline'}
            badge={
              <Chip tone="lime">
                <Layers className="size-3" />
              </Chip>
            }
          >
            <p className="kr-caption">
              {language === 'hi'
                ? 'खेत की सीमा, अवलोकन इतिहास और सैटेलाइट स्थिति देखें।'
                : 'Inspect field geometry, observation timeline, and satellite status.'}
            </p>
          </ImageCard>

          <ImageCard
            src="/src/assets/images/feat_disaster_shield.jpg"
            alt={t('nav.disaster')}
            ratio="16 / 10"
            onClick={() => onNavigate('disaster')}
            title={t('nav.disaster')}
            subtitle={t('nav.groups.protection')}
            badge={
              <Chip tone="gold">
                <ShieldAlert className="size-3" />
              </Chip>
            }
          >
            <p className="kr-caption">
              {language === 'hi'
                ? 'जिला जोखिम, आपदा नक्शा और संसाधन आवंटन देखें।'
                : 'District hazard map, live layers and resource allocation.'}
            </p>
          </ImageCard>

          <PremiumCard interactive onClick={() => onNavigate('financial')} className="flex items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className="kr-h3">{t('nav.financial')}</p>
              <p className="kr-caption mt-0.5">
                {language === 'hi' ? 'लागत-लाभ परिदृश्य गणना' : 'What-If crop loss & ROI calculator'}
              </p>
            </div>
            <Calculator className="size-5 shrink-0 text-[color:var(--kr-deep-emerald)]" />
          </PremiumCard>

          <PremiumCard interactive onClick={() => onNavigate('riskShield')} className="flex items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className="kr-h3">{t('nav.riskShield')}</p>
              <p className="kr-caption mt-0.5">
                {language === 'hi' ? 'जोखिम कारण और सिफारिशें' : 'Explainable risk drivers & guidance'}
              </p>
            </div>
            <Activity className="size-5 shrink-0 text-[color:var(--kr-deep-emerald)]" />
          </PremiumCard>

          <PremiumCard interactive onClick={() => onNavigate('reports')} className="flex items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className="kr-h3">{t('nav.reports')}</p>
              <p className="kr-caption mt-0.5">
                {language === 'hi' ? 'हिंदी और अंग्रेजी PDF डाउनलोड' : 'Bilingual PDF export & alerts'}
              </p>
            </div>
            <FileText className="size-5 shrink-0 text-[color:var(--kr-deep-emerald)]" />
          </PremiumCard>
        </div>
      </section>

      {/* ================== Crop status + alerts ================== */}
      <BentoGrid>
        <BentoItem span={6}>
          <PremiumCard className="h-full p-5 sm:p-6">
            <SectionHeader
              icon={<Sprout className="size-4" />}
              title={t('dashboard.cropStatus')}
              action={
                <button
                  type="button"
                  onClick={() => onNavigate('farms')}
                  className="text-xs font-semibold text-[color:var(--kr-deep-emerald)] hover:underline"
                >
                  {t('farms.editFarm')}
                </button>
              }
            />
            <div className="grid grid-cols-2 gap-x-4 gap-y-4 text-xs sm:grid-cols-3">
              <div>
                <span className="kr-caption">{t('dashboard.plotOwnershipPrefix')}</span>
                <p className="mt-0.5 font-bold text-[color:var(--kr-premium-ink)]">{activeFarm.farmerName}</p>
              </div>
              <div>
                <span className="kr-caption">{t('farms.areaHectares')}</span>
                <p className="kr-num mt-0.5 font-bold text-[color:var(--kr-premium-ink)]">
                  {activeFarm.areaHectares} {ha} ({activeFarm.boundaryPoints.length} pts)
                </p>
              </div>
              <div>
                <span className="kr-caption">GPS</span>
                <p className="kr-num mt-0.5 font-bold text-[color:var(--kr-premium-ink)]">
                  {activeFarm.centerLat.toFixed(4)}, {activeFarm.centerLng.toFixed(4)}
                </p>
              </div>
              <div>
                <span className="kr-caption">{t('farms.cropType')}</span>
                <p className="mt-0.5 font-bold text-[color:var(--kr-premium-ink)]">{activeFarm.cropType}</p>
              </div>
              <div>
                <span className="kr-caption">{t('farms.cropStage')}</span>
                <p className="mt-0.5 font-bold text-[color:var(--kr-premium-ink)]">{activeFarm.cropStage}</p>
              </div>
              <div>
                <span className="kr-caption">{t('farms.drainageCondition')}</span>
                <p className="mt-0.5 font-bold text-[color:var(--kr-premium-ink)]">{activeFarm.drainageCondition}</p>
              </div>
              <div>
                <span className="kr-caption">{t('farms.irrigationMethod')}</span>
                <p className="mt-0.5 font-bold text-[color:var(--kr-premium-ink)]">{activeFarm.irrigationMethod}</p>
              </div>
              <div>
                <span className="kr-caption">{t('farms.expectedYield')}</span>
                <p className="kr-num mt-0.5 font-bold text-[color:var(--kr-premium-ink)]">
                  {activeFarm.expectedYieldQuintalsPerHa} q/ha
                </p>
              </div>
              <div>
                <span className="kr-caption">{t('farms.expectedPrice')}</span>
                <p className="kr-num mt-0.5 font-bold text-[color:var(--kr-premium-ink)]">
                  ₹{activeFarm.expectedPricePerQuintal.toLocaleString('en-IN')}/q
                </p>
              </div>
              {(activeFarm.khataNumber || activeFarm.khesraNumber) && (
                <div>
                  <span className="kr-caption">{language === 'hi' ? 'ख़ाता / खेसरा' : 'Khata / Khesra'}</span>
                  <p className="kr-num mt-0.5 font-bold text-[color:var(--kr-premium-ink)]">
                    {activeFarm.khataNumber || '-'} / {activeFarm.khesraNumber || '-'}
                  </p>
                </div>
              )}
              {activeFarm.soilType && (
                <div>
                  <span className="kr-caption">{t('farms.soilType')}</span>
                  <p className="mt-0.5 font-bold text-[color:var(--kr-premium-ink)]">{activeFarm.soilType}</p>
                </div>
              )}
            </div>
          </PremiumCard>
        </BentoItem>

        <BentoItem span={6}>
          <PremiumCard className="h-full p-5 sm:p-6">
            <SectionHeader
              icon={<AlertTriangle className="size-4" />}
              title={t('dashboard.alertsTitle')}
              action={
                <button
                  type="button"
                  onClick={() => onNavigate('reports')}
                  className="text-xs font-semibold text-[color:var(--kr-deep-emerald)] hover:underline"
                >
                  {language === 'hi' ? 'सभी देखें' : 'View All'}
                </button>
              }
            />
            <div className="divide-y divide-[color:var(--kr-soft-border)]">
              {alerts.slice(0, 3).map((a) => (
                <div key={a.id} className="flex items-start gap-2 py-2.5 first:pt-0 last:pb-0">
                  <span
                    aria-hidden="true"
                    className={cx(
                      'mt-1.5 inline-block size-2 shrink-0 rounded-full',
                      a.severity === 'CRITICAL'
                        ? 'bg-[color:var(--kr-risk-high)]'
                        : a.severity === 'WARNING'
                          ? 'bg-[color:var(--kr-risk-moderate)]'
                          : 'bg-[color:var(--kr-risk-low)]',
                    )}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[color:var(--kr-premium-ink)]">
                      {language === 'hi' ? a.titleHi : a.titleEn}
                    </p>
                    <p className="kr-caption mt-0.5">{language === 'hi' ? a.messageHi : a.messageEn}</p>
                  </div>
                </div>
              ))}
            </div>
          </PremiumCard>
        </BentoItem>
      </BentoGrid>
    </div>
  );
};
