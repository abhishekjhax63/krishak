import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BadgeCheck,
  Bell,
  Camera,
  Contrast,
  Download,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Layers,
  MapPin,
  Mic,
  ShieldAlert,
  ShieldCheck,
  Sprout,
  User as UserIcon,
} from 'lucide-react';
import type {
  CropScreeningRecord,
  FarmRecord,
  ObservationRecord,
  SavedScenarioRecord,
} from '../services/demoData';
import type { LiveWeatherData } from '../services/weatherService';
import type { RiskAssessmentResult } from '../utils/riskEngine';
import type { KrishakNotification, NotificationPreferences } from '../services/notifications';
import { CATEGORY_LABEL } from '../services/notifications';
import type { RiskHistoryEntry } from '../services/riskHistory';
import { DISASTER_TYPE_MAP, severityToBand, RISK_BAND_STYLE } from '../utils/disasterIntelligence';
import { describeWeatherCode } from '../services/weatherService';
import type { LatLngPoint } from '../utils/geo';
import {
  PremiumCard,
  PremiumButton,
  SectionHeader,
  Chip,
  EmptyState,
  RiskIndicator,
  riskLevelFromSeverity,
  BentoGrid,
  BentoItem,
  cx,
} from './ui';

const SavedLandsView = React.lazy(() =>
  import('./SavedLandsView').then((module) => ({ default: module.SavedLandsView }))
);

export interface FarmProfileViewProps {
  language: 'en' | 'hi';
  farmerName: string;
  user: User | null;
  isDemoMode: boolean;
  currentUserId: string | null;
  highContrast: boolean;
  farms: FarmRecord[];
  activeFarm: FarmRecord;
  weather: LiveWeatherData | null;
  risk: RiskAssessmentResult | null;
  notifications: KrishakNotification[];
  prefs: NotificationPreferences;
  pushPermission: NotificationPermission | 'unsupported';
  riskHistory: RiskHistoryEntry[];
  screenings: CropScreeningRecord[];
  observations: ObservationRecord[];
  scenarios: SavedScenarioRecord[];
  onToggleLanguage: () => void;
  onToggleContrast: () => void;
  onSelectFarm: (id: string) => void;
  onSaveFarm: (record: FarmRecord, isNew: boolean) => Promise<void>;
  onDeleteFarm: (id: string) => Promise<void>;
  onUpdateBoundary: (
    farmId: string,
    points: LatLngPoint[],
    areaHa: number,
    center: LatLngPoint
  ) => void;
  onOpenOnMap: (farmId: string) => void;
  onOpenNotification: (n: KrishakNotification) => void;
  onMarkRead: (id: string, isRead: boolean) => void;
  onMarkAllRead: () => void;
  onUpdatePrefs: (prefs: NotificationPreferences) => void;
  onRequestBrowserPush: () => void;
  onOpenReports: () => void;
  onOpenCropCare: () => void;
  onExportPdf: () => void;
}

type ProfileTab =
  | 'overview'
  | 'lands'
  | 'cropHealth'
  | 'disasterRisks'
  | 'alertHistory'
  | 'reports'
  | 'settings';

export const FarmProfileView: React.FC<FarmProfileViewProps> = ({
  language,
  farmerName,
  user,
  isDemoMode,
  currentUserId,
  highContrast,
  farms,
  activeFarm,
  weather,
  risk,
  notifications,
  prefs,
  pushPermission,
  riskHistory,
  screenings,
  observations,
  scenarios,
  onToggleLanguage,
  onToggleContrast,
  onSelectFarm,
  onSaveFarm,
  onDeleteFarm,
  onUpdateBoundary,
  onOpenOnMap,
  onOpenNotification,
  onMarkRead,
  onMarkAllRead,
  onUpdatePrefs,
  onRequestBrowserPush,
  onOpenReports,
  onOpenCropCare,
  onExportPdf,
}) => {
  const hi = language === 'hi';
  const [tab, setTab] = useState<ProfileTab>('overview');

  const TABS: Array<{ id: ProfileTab; en: string; hi: string; icon: React.ReactNode }> = [
    { id: 'overview', en: 'Overview', hi: 'सारांश', icon: <UserIcon className="w-3.5 h-3.5" /> },
    { id: 'lands', en: 'My Lands', hi: 'मेरी ज़मीन', icon: <MapPin className="w-3.5 h-3.5" /> },
    { id: 'cropHealth', en: 'Crop Health', hi: 'फसल स्वास्थ्य', icon: <Sprout className="w-3.5 h-3.5" /> },
    { id: 'disasterRisks', en: 'Disaster Risks', hi: 'आपदा जोखिम', icon: <ShieldAlert className="w-3.5 h-3.5" /> },
    { id: 'alertHistory', en: 'Alert History', hi: 'चेतावनी इतिहास', icon: <Bell className="w-3.5 h-3.5" /> },
    { id: 'reports', en: 'Reports', hi: 'रिपोर्ट', icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'settings', en: 'Settings', hi: 'सेटिंग', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
  ];

  const unread = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="kr-module-enter space-y-5">
      <SectionHeader
        className="kr-rise-in"
        icon={<UserIcon className="size-5" />}
        title={hi ? 'कृषक प्रोफ़ाइल' : 'KRISHAK Profile'}
        subtitle={
          hi
            ? 'आपकी भूमि, फसल, आपदा जोखिम, चेतावनियाँ और सेटिंग एक ही स्थान पर।'
            : 'Your lands, crops, disaster risks, alerts and settings in one place.'
        }
      />

      <div className="kr-stagger flex gap-1.5 overflow-x-auto no-scrollbar">
        {TABS.map((tb) => (
          <button
            key={tb.id}
            type="button"
            onClick={() => setTab(tb.id)}
            data-active={tab === tb.id}
            data-testid={`profile-tab-${tb.id}`}
            className={cx(
              'inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition-colors',
              tab === tb.id
                ? 'bg-[color:var(--kr-deep-emerald)] text-white shadow-[var(--kr-shadow-sm)]'
                : 'bg-[color:var(--kr-surface-ivory)] text-[color:var(--kr-secondary-text)] hover:text-[color:var(--kr-premium-ink)]',
            )}
          >
            {tb.icon}
            {hi ? tb.hi : tb.en}
            {tb.id === 'alertHistory' && unread > 0 && (
              <span className="ml-0.5 rounded-full bg-[color:var(--kr-risk-high)] px-1.5 text-[10px] font-bold text-white">
                {unread}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* OVERVIEW */}
      {tab === 'overview' && (
        <BentoGrid className="kr-stagger">
          <BentoItem span={4}>
            <PremiumCard className="h-full p-4">
              <SectionHeader title={hi ? 'किसान जानकारी' : 'Farmer information'} />
              <dl className="space-y-2 text-sm">
                <Row label={hi ? 'नाम' : 'Name'} value={farmerName} />
                <Row label={hi ? 'ईमेल' : 'Email'} value={user?.email || (isDemoMode ? 'demo@krishak.app' : '—')} />
                <Row
                  label={hi ? 'मोड' : 'Mode'}
                  value={isDemoMode ? (hi ? 'डेमो' : 'Demo') : hi ? 'प्रमाणित' : 'Authenticated'}
                />
                <Row label={hi ? 'सहेजी भूमि' : 'Saved lands'} value={String(farms.length)} />
              </dl>
            </PremiumCard>
          </BentoItem>

          <BentoItem span={4}>
            <PremiumCard className="h-full p-4">
              <SectionHeader title={hi ? 'सक्रिय भूमि' : 'Active land'} />
              <p className="kr-h3 text-[color:var(--kr-deep-emerald)]">{activeFarm.farmName}</p>
              <dl className="mt-2 space-y-2 text-sm">
                <Row label={hi ? 'फसल' : 'Crop'} value={`${activeFarm.cropType} · ${activeFarm.cropStage}`} />
                <Row label={hi ? 'स्थान' : 'Location'} value={`${activeFarm.village}, ${activeFarm.district}, ${activeFarm.state}`} />
                <Row label={hi ? 'क्षेत्र' : 'Area'} value={`${activeFarm.areaHectares} ha`} />
                <Row
                  label={hi ? 'मौसम' : 'Weather'}
                  value={weather ? `${weather.currentTempC}°C · ${describeWeatherCode(weather.weatherCode, language)}` : '—'}
                />
              </dl>
            </PremiumCard>
          </BentoItem>

          <BentoItem span={4}>
            <PremiumCard className="h-full space-y-2 p-4">
              <SectionHeader title={hi ? 'वर्तमान जोखिम सारांश' : 'Current risk summary'} />
              {risk ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="kr-caption">{hi ? 'जोखिम स्कोर' : 'Risk index'}</span>
                    <span className="kr-num-lg text-[color:var(--kr-premium-ink)]">{risk.riskIndex}</span>
                  </div>
                  <RiskIndicator
                    level={riskLevelFromSeverity(risk.riskCategory)}
                    label={risk.riskCategory}
                    size="sm"
                  />
                  <p className="kr-caption leading-relaxed">{hi ? risk.disclaimerHi : risk.disclaimerEn}</p>
                </div>
              ) : (
                <p className="kr-caption">{hi ? 'मौसम डेटा की प्रतीक्षा है।' : 'Waiting for live weather data.'}</p>
              )}
            </PremiumCard>
          </BentoItem>
        </BentoGrid>
      )}

      {/* MY LANDS */}
      {tab === 'lands' && (
        <React.Suspense
          fallback={
            <div role="status" className="kr-caption p-4">
              {hi ? 'भूमि जानकारी लोड हो रही है…' : 'Loading saved lands…'}
            </div>
          }
        >
          <SavedLandsView
            language={language}
            farms={farms}
            activeFarm={activeFarm}
            farmerName={farmerName}
            isDemoMode={isDemoMode}
            currentUserId={currentUserId}
            riskHistory={riskHistory}
            onSelectFarm={onSelectFarm}
            onSaveFarm={onSaveFarm}
            onDeleteFarm={onDeleteFarm}
            onUpdateBoundary={onUpdateBoundary}
            onOpenOnMap={onOpenOnMap}
          />
        </React.Suspense>
      )}

      {/* CROP HEALTH */}
      {tab === 'cropHealth' && (
        <div className="kr-stagger space-y-4">
          <PremiumCard className="p-4">
            <SectionHeader
              title={hi ? 'फसल स्क्रीनिंग' : 'Crop screenings'}
              action={
                <PremiumButton
                  type="button"
                  size="sm"
                  onClick={onOpenCropCare}
                  icon={<Camera className="w-3.5 h-3.5" />}
                >
                  {hi ? 'नई स्क्रीनिंग' : 'New screening'}
                </PremiumButton>
              }
            />
            {screenings.length === 0 ? (
              <EmptyState
                title={hi ? 'अभी कोई स्क्रीनिंग नहीं।' : 'No crop screenings yet.'}
                icon={<Camera className="size-6" />}
              />
            ) : (
              <ul className="space-y-2">
                {screenings.slice(0, 5).map((s) => (
                  <li
                    key={s.id}
                    className="rounded-2xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] px-3 py-2 text-xs"
                  >
                    <p className="font-semibold text-[color:var(--kr-premium-ink)]">{s.imageName || s.id}</p>
                    <p className="kr-caption mt-0.5">{s.summary}</p>
                  </li>
                ))}
              </ul>
            )}
          </PremiumCard>

          <PremiumCard className="p-4">
            <SectionHeader title={hi ? 'फील्ड अवलोकन' : 'Field observations'} />
            {observations.length === 0 ? (
              <EmptyState
                title={hi ? 'अभी कोई अवलोकन दर्ज नहीं।' : 'No observations recorded yet.'}
                icon={<Sprout className="size-6" />}
              />
            ) : (
              <ul className="space-y-2">
                {observations.slice(0, 6).map((o) => (
                  <li
                    key={o.id}
                    className="rounded-2xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] px-3 py-2 text-xs"
                  >
                    <p className="font-semibold text-[color:var(--kr-premium-ink)]">
                      {o.cropType} · {o.stage}
                    </p>
                    <p className="kr-caption mt-0.5">{o.note}</p>
                  </li>
                ))}
              </ul>
            )}
          </PremiumCard>
        </div>
      )}

      {/* DISASTER RISKS */}
      {tab === 'disasterRisks' && (
        <PremiumCard className="kr-rise-in p-4">
          <SectionHeader
            title={hi ? 'जोखिम टाइमलाइन' : 'Risk timeline'}
            action={
              <PremiumButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => onOpenOnMap(activeFarm.id)}
                icon={<Layers className="w-3.5 h-3.5" />}
              >
                {hi ? 'आपदा नक्शा' : 'Disaster map'}
              </PremiumButton>
            }
          />
          {riskHistory.length === 0 ? (
            <EmptyState
              title={hi ? 'कोई जोखिम इतिहास नहीं।' : 'No risk history yet.'}
              description={
                hi
                  ? 'आपदा नक्शा मूल्यांकन करते ही टाइमलाइन भर जाएगी।'
                  : 'The timeline fills once the disaster map evaluates your lands.'
              }
              icon={<ShieldAlert className="size-6" />}
            />
          ) : (
            <ul className="space-y-3">
              {riskHistory.map((entry) => (
                <li key={entry.id} className="rounded-2xl border border-[color:var(--kr-soft-border)] p-3">
                  <div className="flex items-center justify-between kr-caption">
                    <span>{new Date(entry.assessedAt).toLocaleString()}</span>
                    <span>
                      {entry.horizon} · {entry.dataFreshness}
                      {entry.isDemo ? ' · DEMO' : ''}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {entry.items.slice(0, 6).map((it, idx) => {
                      const style = RISK_BAND_STYLE[severityToBand(it.severity)];
                      return (
                        <span
                          key={`${it.farmId}-${it.hazardType}-${idx}`}
                          className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                          style={{ backgroundColor: style.softHex, color: style.hex }}
                          title={`${it.farmName} — ${DISASTER_TYPE_MAP[it.hazardType].labelEn}`}
                        >
                          {DISASTER_TYPE_MAP[it.hazardType].shortEn} · {it.farmName} · {it.riskScore}
                        </span>
                      );
                    })}
                    {entry.items.length === 0 && (
                      <span className="kr-caption">No hazard overlap</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </PremiumCard>
      )}

      {/* ALERT HISTORY */}
      {tab === 'alertHistory' && (
        <PremiumCard className="kr-rise-in p-4">
          <SectionHeader
            title={hi ? 'प्राप्त चेतावनियाँ' : 'Received alerts'}
            action={
              <PremiumButton type="button" variant="secondary" size="sm" onClick={onMarkAllRead}>
                {hi ? 'सभी पढ़ा' : 'Mark all read'}
              </PremiumButton>
            }
          />
          {notifications.length === 0 ? (
            <EmptyState
              title={hi ? 'अभी कोई चेतावनी नहीं।' : 'No alerts yet.'}
              icon={<Bell className="size-6" />}
            />
          ) : (
            <ul className="divide-y divide-[color:var(--kr-soft-border)]">
              {notifications.map((n) => (
                <li
                  key={n.id}
                  className={cx('flex items-start gap-2 py-2.5', !n.isRead && 'font-semibold')}
                >
                  <span className="mt-0.5 text-[color:var(--kr-secondary-text)]">
                    {n.isRead ? (
                      <Eye className="w-4 h-4" />
                    ) : (
                      <EyeOff className="w-4 h-4 text-[color:var(--kr-deep-emerald)]" />
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenNotification(n);
                      onMarkRead(n.id, true);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="text-xs font-bold text-[color:var(--kr-premium-ink)]">{hi ? n.titleHi : n.titleEn}</p>
                    <p className="kr-caption mt-0.5">{hi ? n.messageHi : n.messageEn}</p>
                    <p className="kr-eyebrow mt-0.5 text-[color:var(--kr-secondary-text)]">
                      {CATEGORY_LABEL[n.category][hi ? 'hi' : 'en']} · {n.farmName} ·{' '}
                      {new Date(n.createdAt).toLocaleString()}
                      {n.isDemo ? ' · DEMO' : ''}
                    </p>
                  </button>
                  <Chip
                    tone="neutral"
                    className="shrink-0"
                    dot={RISK_BAND_STYLE[severityToBand(n.severity)].hex}
                  >
                    {n.severity}
                  </Chip>
                </li>
              ))}
            </ul>
          )}
        </PremiumCard>
      )}

      {/* REPORTS */}
      {tab === 'reports' && (
        <div className="kr-stagger grid gap-4 sm:grid-cols-2">
          <PremiumCard className="p-4">
            <SectionHeader title={hi ? 'फसल जोखिम रिपोर्ट' : 'Farm risk reports'} />
            <p className="kr-caption leading-relaxed">
              {hi
                ? 'बहुभाषी PDF रिपोर्ट में मौसम, जोखिम और वित्तीय अनुमान शामिल हैं।'
                : 'The bilingual PDF report bundles weather, risk and financial estimates.'}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <PremiumButton
                type="button"
                size="sm"
                onClick={onExportPdf}
                data-testid="profile-export-pdf"
                icon={<Download className="w-3.5 h-3.5" />}
              >
                {hi ? 'PDF डाउनलोड' : 'Download PDF'}
              </PremiumButton>
              <PremiumButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={onOpenReports}
                icon={<FileText className="w-3.5 h-3.5" />}
              >
                {hi ? 'सभी रिपोर्ट' : 'All reports'}
              </PremiumButton>
            </div>
          </PremiumCard>

          <PremiumCard className="p-4">
            <SectionHeader title={hi ? 'वित्तीय परिदृश्य' : 'Financial scenarios'} />
            {scenarios.length === 0 ? (
              <EmptyState
                title={hi ? 'कोई सहेजा गया परिदृश्य नहीं।' : 'No saved scenarios yet.'}
                icon={<FileText className="size-6" />}
              />
            ) : (
              <ul className="space-y-2">
                {scenarios.slice(0, 5).map((s) => (
                  <li
                    key={s.id}
                    className="rounded-2xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] px-3 py-2 text-xs"
                  >
                    <p className="font-semibold text-[color:var(--kr-premium-ink)]">{s.scenarioName}</p>
                    <p className="kr-caption mt-0.5">
                      {hi ? 'शुद्ध लाभ' : 'Net benefit'}: ₹{s.potentialNetBenefit.toLocaleString()}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </PremiumCard>
        </div>
      )}

      {/* SETTINGS */}
      {tab === 'settings' && (
        <div className="kr-stagger grid gap-4 sm:grid-cols-2">
          <PremiumCard className="p-4">
            <SectionHeader title={hi ? 'भाषा' : 'Language'} />
            <PremiumButton
              type="button"
              className="mt-1"
              onClick={onToggleLanguage}
              icon={<Globe className="w-3.5 h-3.5" />}
            >
              {hi ? 'English पर स्विच करें' : 'Switch to हिन्दी'}
            </PremiumButton>
          </PremiumCard>

          <PremiumCard className="p-4">
            <SectionHeader title={hi ? 'पहुँच-योग्यता' : 'Accessibility'} />
            <label className="mt-1 flex items-center justify-between gap-2 kr-label text-[color:var(--kr-premium-ink)]">
              <span className="inline-flex items-center gap-1.5">
                <Contrast className="w-3.5 h-3.5 text-[color:var(--kr-deep-emerald)]" />
                {hi ? 'उच्च कंट्रास्ट' : 'High contrast'}
              </span>
              <input
                type="checkbox"
                checked={highContrast}
                onChange={onToggleContrast}
                className="size-4 accent-[color:var(--kr-deep-emerald)]"
              />
            </label>
          </PremiumCard>

          <PremiumCard className="p-4">
            <SectionHeader title={hi ? 'सूचनाएँ' : 'Notifications'} />
            <label className="mt-1 flex items-center justify-between gap-2 kr-label text-[color:var(--kr-premium-ink)]">
              {hi ? 'इन-ऐप सूचनाएँ' : 'In-app alerts'}
              <input
                type="checkbox"
                checked={prefs.inAppEnabled}
                onChange={(e) => onUpdatePrefs({ ...prefs, inAppEnabled: e.target.checked })}
                className="size-4 accent-[color:var(--kr-deep-emerald)]"
              />
            </label>
            <label className="mt-2 flex items-center justify-between gap-2 kr-label text-[color:var(--kr-premium-ink)]">
              {hi ? 'ब्राउज़र पुश' : 'Browser push'}
              <input
                type="checkbox"
                checked={prefs.browserPushEnabled}
                onChange={(e) => {
                  onUpdatePrefs({ ...prefs, browserPushEnabled: e.target.checked });
                  if (e.target.checked && pushPermission !== 'granted') onRequestBrowserPush();
                }}
                className="size-4 accent-[color:var(--kr-deep-emerald)]"
              />
            </label>
            <p className="kr-caption mt-2">
              {hi ? 'पुश अनुमति' : 'Push permission'}: {pushPermission}
            </p>
          </PremiumCard>

          <PremiumCard className="p-4">
            <SectionHeader title={hi ? 'वॉइस असिस्टेंट' : 'Voice assistant'} />
            <p className="kr-caption mt-1 inline-flex items-start gap-1.5 leading-relaxed">
              <Mic className="w-3.5 h-3.5 shrink-0 text-[color:var(--kr-deep-emerald)]" />
              {hi
                ? 'नीचे दाएँ कोने में कृषक वॉइस ऑर्ब। "बाढ़ का नक्शा खोलो" कहें।'
                : 'Use the KRISHAK voice orb at the bottom-right. Try “open flood map”.'}
            </p>
          </PremiumCard>

          <PremiumCard className="p-4 sm:col-span-2">
            <SectionHeader title={hi ? 'गोपनीयता' : 'Privacy'} />
            <p className="kr-caption leading-relaxed">
              {hi
                ? 'सहेजे गए भूमि रिकॉर्ड केवल आपके खाते में संग्रहीत होते हैं और कृषि निगरानी के लिए उपयोग होते हैं। ये भूमि स्वामित्व का कानूनी प्रमाण नहीं हैं।'
                : 'Saved land records are stored under your account only and are used for agricultural monitoring. They are not a legal proof of land ownership.'}
            </p>
          </PremiumCard>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] px-3 py-2 text-[11px] font-semibold text-[color:var(--kr-secondary-text)]">
        <BadgeCheck className="w-3.5 h-3.5 text-[color:var(--kr-deep-emerald)]" />
        {hi ? 'सक्रिय भूमि' : 'Active land'}: {activeFarm.farmName} · {activeFarm.cropType}
      </div>
    </div>
  );
};

const Row: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="flex items-start justify-between gap-3">
    <dt className="kr-caption">{label}</dt>
    <dd className="text-right font-semibold text-[color:var(--kr-premium-ink)]">{value}</dd>
  </div>
);
