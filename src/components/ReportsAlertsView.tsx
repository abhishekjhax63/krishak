import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bell, Check, Download, FileText, Volume2, VolumeX } from 'lucide-react';
import type { AlertItem, FarmRecord } from '../services/demoData';
import type { LiveWeatherData } from '../services/weatherService';
import type { RiskAssessmentResult } from '../utils/riskEngine';
import { calculateFinancialScenario } from '../utils/financialSimulator';
import { exportBilingualFarmReportPdf } from '../services/reportPdf';
import { formatKhataKhesraTag, formatKhataKhesraTagHi } from '../utils/plotAlerts';
import { describeFitBand, type SowingPlanResult } from '../utils/sowingAdvisor';
import {
  Chip,
  EmptyState,
  PremiumButton,
  PremiumCard,
  RiskIndicator,
  SectionHeader,
  StatPill,
  riskLevelFromSeverity,
} from './ui';

interface ReportsAlertsViewProps {
  activeFarm: FarmRecord;
  language: 'en' | 'hi';
  weather: LiveWeatherData | null;
  risk: RiskAssessmentResult | null;
  sowingPlan?: SowingPlanResult | null;
  alerts: AlertItem[];
  pendingSyncCount: number;
  isOnline: boolean;
  onMarkAlertRead: (id: string) => void;
}

export const ReportsAlertsView: React.FC<ReportsAlertsViewProps> = ({
  activeFarm,
  language,
  weather,
  risk,
  sowingPlan,
  alerts,
  pendingSyncCount,
  isOnline,
  onMarkAlertRead,
}) => {
  const { t } = useTranslation();
  const [filterMode, setFilterMode] = useState<'active' | 'all'>('active');
  const [speaking, setSpeaking] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const activeParcelTag =
    language === 'hi' ? formatKhataKhesraTagHi(activeFarm) : formatKhataKhesraTag(activeFarm);

  const visibleAlerts =
    filterMode === 'active'
      ? alerts.filter((a) => a.farmId === activeFarm.id)
      : alerts;

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  };

  const handleReadAlertsAloud = async () => {
    if (speaking) {
      stopAudio();
      return;
    }
    const items = visibleAlerts.slice(0, 4);
    const spokenText =
      items.length > 0
        ? items
            .map((a) => (language === 'hi' ? `${a.titleHi}। ${a.messageHi}` : `${a.titleEn}. ${a.messageEn}`))
            .join(' ')
        : language === 'hi'
          ? 'चयनित खेत के लिए अभी कोई सक्रिय अलर्ट नहीं है।'
          : 'No alerts found for this plot.';

    setSpeaking(true);
    try {
      const res = await fetch('/api/ai/voice-speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: spokenText.slice(0, 580), language }),
      });
      if (!res.ok) throw new Error('TTS fallback');
      const data = await res.json();
      if (!data.audioBase64) throw new Error('Empty audio');
      if (!audioRef.current) audioRef.current = new Audio();
      const el = audioRef.current;
      el.src = `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
      el.onended = () => setSpeaking(false);
      el.onerror = () => setSpeaking(false);
      await el.play();
    } catch {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(spokenText);
        utter.lang = language === 'hi' ? 'hi-IN' : 'en-IN';
        utter.onend = () => setSpeaking(false);
        utter.onerror = () => setSpeaking(false);
        window.speechSynthesis.speak(utter);
      } else {
        setSpeaking(false);
      }
    }
  };

  const handleDownload = (targetLang: 'en' | 'hi') => {
    const financial = calculateFinancialScenario({
      areaHectares: activeFarm.areaHectares,
      expectedYieldQuintalsPerHa: activeFarm.expectedYieldQuintalsPerHa,
      expectedPricePerQuintal: activeFarm.expectedPricePerQuintal,
      baselineLossPct: 30,
      interventionCost: 8500,
      residualLossPct: 10,
    });
    const topRec = sowingPlan?.recommendations[0];
    const topSowingText = topRec
      ? targetLang === 'hi'
        ? `${topRec.nameHi} (${describeFitBand(topRec.fitScore).labelHi}, बीज दर ${topRec.seedRateKgPerHa} किग्रा/हेक्टेयर)`
        : `${topRec.nameEn} (${describeFitBand(topRec.fitScore).labelEn}, seed rate ${topRec.seedRateKgPerHa} kg/ha)`
      : null;

    exportBilingualFarmReportPdf({
      farm: activeFarm,
      weather,
      risk,
      financial,
      topSowingRecommendation: topSowingText,
      language: targetLang,
    });
  };

  const unreadVisibleCount = visibleAlerts.filter((a) => !a.isRead).length;

  return (
    <div className="kr-module-enter space-y-5">
      <SectionHeader
        icon={<Bell className="size-4" />}
        title={t('reports.title')}
        subtitle={`${activeFarm.farmName} (${activeParcelTag})`}
        action={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Chip
              tone={isOnline ? 'emerald' : 'gold'}
              dot={isOnline ? 'var(--kr-risk-low)' : 'var(--kr-metallic-gold)'}
            >
              {isOnline ? t('dashboard.onlineSynced') : t('dashboard.offlineBanner')}
            </Chip>
            <Chip tone="neutral">
              {pendingSyncCount}{' '}
              {language === 'hi' ? 'लंबित सिंक कार्य' : 'pending offline queue actions'}
            </Chip>
          </div>
        }
      />

      {/* Export Bilingual PDF Reports */}
      <PremiumCard as="section" className="kr-slide-right p-5 sm:p-6">
        <SectionHeader
          icon={<FileText className="size-4" />}
          title={
            language === 'hi'
              ? 'कृषि बुद्धिमत्ता PDF रिपोर्ट'
              : 'Transparent Farm Intelligence PDF Reports'
          }
          subtitle={
            language === 'hi'
              ? 'इसमें ख़ाता-खेसरा विवरण, बुवाई सलाह, मौसम स्रोत, जोखिम नियम और वित्तीय गणना शामिल है।'
              : 'Includes Khata/Khesra metadata, sowing recommendation, weather timestamp, deterministic risk rule version, and financial assumptions.'
          }
        />
        <div className="flex flex-wrap gap-3">
          <PremiumButton
            type="button"
            variant="primary"
            size="md"
            icon={<Download className="size-4" />}
            onClick={() => handleDownload('en')}
          >
            {t('reports.downloadPdfEn')}
          </PremiumButton>
          <PremiumButton
            type="button"
            variant="secondary"
            size="md"
            icon={<Download className="size-4" />}
            onClick={() => handleDownload('hi')}
          >
            {t('reports.downloadPdfHi')}
          </PremiumButton>
        </div>
      </PremiumCard>

      {/* Plot-Linked Alerts List */}
      <PremiumCard as="section" className="kr-slide-right p-5 sm:p-6">
        <SectionHeader
          icon={<Bell className="size-4" />}
          title={`${t('dashboard.alertsTitle')} (${visibleAlerts.length})`}
        />

        <div className="mb-4 flex flex-wrap items-center gap-2">
          <PremiumButton
            type="button"
            size="sm"
            magnetic={false}
            variant={filterMode === 'active' ? 'primary' : 'secondary'}
            data-testid="alerts-filter-active-btn"
            onClick={() => setFilterMode('active')}
          >
            {language === 'hi' ? `वर्तमान प्लॉट (${activeParcelTag})` : `This Plot (${activeParcelTag})`}
          </PremiumButton>
          <PremiumButton
            type="button"
            size="sm"
            magnetic={false}
            variant={filterMode === 'all' ? 'primary' : 'secondary'}
            data-testid="alerts-filter-all-btn"
            onClick={() => setFilterMode('all')}
          >
            {language === 'hi' ? 'सभी खेत' : 'All Plots'}
          </PremiumButton>

          <PremiumButton
            type="button"
            size="sm"
            variant="secondary"
            magnetic={false}
            data-testid="read-alerts-aloud-btn"
            icon={speaking ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            onClick={() => void handleReadAlertsAloud()}
          >
            {speaking
              ? language === 'hi'
                ? 'बंद करें'
                : 'Stop'
              : language === 'hi'
                ? 'अलर्ट सुनें'
                : 'Read Aloud'}
          </PremiumButton>

          <StatPill label={t('reports.unread')} value={unreadVisibleCount} tone="emerald" />
        </div>

        {visibleAlerts.length === 0 ? (
          <EmptyState
            icon={<Bell className="size-6" />}
            title={
              language === 'hi'
                ? 'इस प्लॉट के लिए अभी कोई सक्रिय अलर्ट नहीं है।'
                : 'No active alerts for this parcel right now.'
            }
          />
        ) : (
          <div className="kr-stagger divide-y divide-[color:var(--kr-soft-border)]">
            {visibleAlerts.map((a) => (
              <div key={a.id} className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[color:var(--kr-premium-ink)]">
                      {language === 'hi' ? a.titleHi : a.titleEn}
                    </span>
                    <RiskIndicator
                      level={riskLevelFromSeverity(a.severity)}
                      label={a.severity}
                      size="sm"
                      pulse={a.severity === 'CRITICAL'}
                    />
                    <Chip tone={a.isRead ? 'neutral' : 'emerald'}>
                      {a.isRead ? t('reports.read') : t('reports.unread')}
                    </Chip>
                  </div>
                  <p className="kr-caption mt-1">
                    {language === 'hi' ? a.messageHi : a.messageEn}
                  </p>
                </div>
                {!a.isRead && (
                  <PremiumButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    magnetic={false}
                    icon={<Check className="size-4" />}
                    onClick={() => onMarkAlertRead(a.id)}
                    className="shrink-0 self-start sm:self-center"
                  >
                    {t('reports.markRead')}
                  </PremiumButton>
                )}
              </div>
            ))}
          </div>
        )}
      </PremiumCard>
    </div>
  );
};
