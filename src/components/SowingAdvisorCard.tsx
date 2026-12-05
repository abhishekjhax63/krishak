import React, { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  IndianRupee,
  Sparkles,
  Sprout,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AlertItem, FarmRecord } from '../services/demoData';
import { describeFitBand, type SowingPlanResult, type SowingRecommendationItem } from '../utils/sowingAdvisor';
import { formatKhataKhesraTag, formatKhataKhesraTagHi } from '../utils/plotAlerts';
import {
  Chip,
  PremiumButton,
  PremiumCard,
  RiskIndicator,
  cx,
  riskLevelFromSeverity,
} from './ui';

interface GeminiSowingAdvice {
  headline?: string;
  cropRationale?: string;
  seedAndFertilizerPlan?: string;
  moistureAndRiskTip?: string;
  disclaimer?: string;
}

interface SowingAdvisorCardProps {
  language: 'en' | 'hi';
  activeFarm: FarmRecord;
  sowingPlan: SowingPlanResult;
  plotAlerts: AlertItem[];
  geminiConfigured: boolean;
  onAdoptRecommendedCrop: (item: SowingRecommendationItem) => Promise<void>;
  onOpenReportsAlerts: () => void;
}

export const SowingAdvisorCard: React.FC<SowingAdvisorCardProps> = ({
  language,
  activeFarm,
  sowingPlan,
  plotAlerts,
  geminiConfigured,
  onAdoptRecommendedCrop,
  onOpenReportsAlerts,
}) => {
  const [adoptingCrop, setAdoptingCrop] = useState<string | null>(null);
  const [adoptedMsg, setAdoptedMsg] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiAdvice, setAiAdvice] = useState<GeminiSowingAdvice | null>(null);
  const [speakingAlerts, setSpeakingAlerts] = useState(false);

  const parcelTag =
    language === 'hi' ? formatKhataKhesraTagHi(activeFarm) : formatKhataKhesraTag(activeFarm);

  const handleAdopt = async (item: SowingRecommendationItem) => {
    setAdoptingCrop(item.cropType);
    setAdoptedMsg(null);
    try {
      await onAdoptRecommendedCrop(item);
      setAdoptedMsg(
        language === 'hi'
          ? `${parcelTag} पर "${item.nameHi}" को सक्रिय फसल के रूप में सेट किया गया।`
          : `Set "${item.cropType}" as active crop on ${parcelTag}.`
      );
    } finally {
      setAdoptingCrop(null);
    }
  };

  const handleAskGeminiSowing = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/sowing-advice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          farmName: activeFarm.farmName,
          village: activeFarm.village,
          district: activeFarm.district,
          state: activeFarm.state,
          khataNumber: activeFarm.khataNumber,
          khesraNumber: activeFarm.khesraNumber,
          soilType: activeFarm.soilType || sowingPlan.soilType,
          drainageCondition: activeFarm.drainageCondition,
          irrigationMethod: activeFarm.irrigationMethod,
          areaHectares: activeFarm.areaHectares,
          seasonLabel: language === 'hi' ? sowingPlan.seasonLabelHi : sowingPlan.seasonLabelEn,
          avgTempC: sowingPlan.avgTempC,
          totalRain7dMm: sowingPlan.totalRain7dMm,
          topRecommendations: sowingPlan.recommendations.slice(0, 3).map((r) => ({
            cropType: r.cropType,
            fitScore: r.fitScore,
            seedRateKgPerHa: r.seedRateKgPerHa,
          })),
          language,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'AI sowing guide request failed');
      }
      setAiAdvice(data.advice || null);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate AI sowing guide.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSpeakPlotAlerts = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speakingAlerts) {
      window.speechSynthesis.cancel();
      setSpeakingAlerts(false);
      return;
    }

    const activePlotItems = plotAlerts.filter((a) => a.farmId === activeFarm.id).slice(0, 3);
    const spokenText =
      activePlotItems.length > 0
        ? activePlotItems
            .map((a) => (language === 'hi' ? `${a.titleHi}। ${a.messageHi}` : `${a.titleEn}. ${a.messageEn}`))
            .join(' ')
        : language === 'hi'
          ? 'इस प्लॉट के लिए अभी कोई नया अलर्ट नहीं है।'
          : 'No urgent alerts on this plot right now.';

    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(spokenText);
    utter.lang = language === 'hi' ? 'hi-IN' : 'en-IN';
    utter.onend = () => setSpeakingAlerts(false);
    utter.onerror = () => setSpeakingAlerts(false);
    setSpeakingAlerts(true);
    window.speechSynthesis.speak(utter);
  };

  const parcelSpecificAlerts = plotAlerts.filter((a) => a.farmId === activeFarm.id);

  return (
    <PremiumCard
      as="section"
      data-testid="sowing-advisor-card"
      className="kr-rise-in space-y-5 p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-start">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="kr-eyebrow inline-flex items-center gap-1.5 text-[color:var(--kr-deep-emerald)]">
              <Sprout className="size-4" />
              {language === 'hi'
                ? 'इस ज़मीन पर क्या बोना चाहिए — स्मार्ट बुवाई सलाह'
                : 'What to Sow on This Land — Crop & Plot Advisor'}
            </span>
            <Chip tone="gold">{parcelTag}</Chip>
          </div>
          <h2 className="kr-h2 mt-1.5">
            {language === 'hi' ? sowingPlan.seasonLabelHi : sowingPlan.seasonLabelEn}
          </h2>
          <p className="kr-caption mt-1">
            {language === 'hi'
              ? `मिट्टी: ${activeFarm.soilType || sowingPlan.soilType} · जल निकासी: ${activeFarm.drainageCondition} · 7-दिन औसत तापमान: ${sowingPlan.avgTempC}°C · वर्षा: ${sowingPlan.totalRain7dMm} मिमी`
              : `Soil: ${activeFarm.soilType || sowingPlan.soilType} · Drainage: ${activeFarm.drainageCondition} · 7d Avg Temp: ${sowingPlan.avgTempC}°C · Rain: ${sowingPlan.totalRain7dMm} mm`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PremiumButton
            type="button"
            size="sm"
            disabled={aiLoading || !geminiConfigured}
            loading={aiLoading}
            data-testid="ask-gemini-sowing-btn"
            icon={<Sparkles className="size-3.5" />}
            onClick={() => void handleAskGeminiSowing()}
          >
            {aiLoading
              ? language === 'hi'
                ? 'Gemini सलाह तैयार हो रही है...'
                : 'Generating AI Guide...'
              : language === 'hi'
                ? 'Gemini से विस्तृत बुवाई योजना पूछें'
                : 'Ask Gemini Detailed Sowing Guide'}
          </PremiumButton>

          <PremiumButton
            type="button"
            size="sm"
            variant="secondary"
            icon={
              speakingAlerts ? (
                <VolumeX className="size-3.5" />
              ) : (
                <Volume2 className="size-3.5" />
              )
            }
            onClick={handleSpeakPlotAlerts}
          >
            {speakingAlerts
              ? language === 'hi'
                ? 'बोलना रोकें'
                : 'Stop Reading'
              : language === 'hi'
                ? 'अलर्ट सुनें'
                : 'Read Alerts Aloud'}
          </PremiumButton>
        </div>
      </div>

      {adoptedMsg && (
        <div
          data-testid="crop-adopted-banner"
          className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-2.5 text-xs font-semibold text-emerald-900"
        >
          <Check className="size-4 text-[color:var(--kr-deep-emerald)]" />
          {adoptedMsg}
        </div>
      )}

      {/* Ranked crop recommendations */}
      <div className="kr-stagger grid grid-cols-1 gap-4 md:grid-cols-2">
        {sowingPlan.recommendations.map((rec, idx) => {
          const isCurrentCrop = activeFarm.cropType === rec.cropType;
          const isTop = idx === 0;
          const fit = describeFitBand(rec.fitScore);
          return (
            <PremiumCard
              key={rec.cropType}
              className={cx(
                'flex flex-col justify-between gap-3 p-4',
                isTop && 'kr-hairline-gold border-[color:var(--kr-deep-emerald)]/35',
              )}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Chip tone={isTop ? 'emerald' : 'neutral'}>
                        #{idx + 1}
                        {isTop ? ` · ${language === 'hi' ? 'शीर्ष चयन' : 'Top pick'}` : ''}
                      </Chip>
                      <span className="kr-caption">
                        {language === 'hi' ? rec.sowingWindowHi : rec.sowingWindowEn}
                      </span>
                    </div>
                    <h3 className="kr-h3 mt-1.5 truncate">
                      {language === 'hi' ? rec.nameHi : rec.nameEn}
                    </h3>
                  </div>
                  <div className="shrink-0 text-right">
                    <Chip tone={isTop ? 'emerald' : 'neutral'} className="whitespace-normal text-right">
                      {language === 'hi' ? fit.labelHi : fit.labelEn}
                    </Chip>
                    <p className="kr-caption mt-1">
                      {language === 'hi' ? 'नियम आधारित मार्गदर्शन' : 'Rule-based guidance'}
                    </p>
                  </div>
                </div>

                <div
                  className="kr-meter mt-2.5"
                  role="img"
                  aria-label={language === 'hi' ? fit.labelHi : fit.labelEn}
                >
                  <div className="kr-meter__fill" style={{ width: `${rec.fitScore}%` }} />
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-[color:var(--kr-soft-border)] bg-white p-2.5 text-[11px]">
                  <div>
                    <span className="kr-caption block">
                      {language === 'hi' ? 'बीज दर' : 'Seed Rate'}
                    </span>
                    <strong className="kr-num text-[color:var(--kr-premium-ink)]">
                      {rec.seedRateKgPerHa} kg/ha
                    </strong>
                  </div>
                  <div>
                    <span className="kr-caption block">
                      {language === 'hi' ? 'अनुमानित उपज' : 'Exp. Yield'}
                    </span>
                    <strong className="kr-num text-[color:var(--kr-premium-ink)]">
                      {rec.expectedYieldQPerHa} q/ha
                    </strong>
                  </div>
                  <div>
                    <span className="kr-caption block">
                      {language === 'hi' ? 'अवधि' : 'Duration'}
                    </span>
                    <strong className="kr-num text-[color:var(--kr-premium-ink)]">
                      {rec.durationDays}
                    </strong>
                  </div>
                </div>

                <ul className="mt-3 space-y-1.5 text-xs text-[color:var(--kr-secondary-text)]">
                  {(language === 'hi' ? rec.reasonsHi : rec.reasonsEn).map((r) => (
                    <li key={r} className="flex items-start gap-2">
                      <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[color:var(--kr-deep-emerald)]" />
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>

                {(language === 'hi' ? rec.cautionHi : rec.cautionEn) && (
                  <p className="mt-2.5 flex items-start gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-700" />
                    <span>{language === 'hi' ? rec.cautionHi : rec.cautionEn}</span>
                  </p>
                )}

                <p className="kr-caption mt-2.5">{language === 'hi' ? rec.tipHi : rec.tipEn}</p>

                {/* Spec §9 — verified market context (descriptive only, never affects ranking) */}
                {rec.market.available ? (
                  <p className="mt-2.5 flex items-start gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-[11px] text-emerald-900">
                    <IndianRupee className="mt-0.5 size-3.5 shrink-0 text-[color:var(--kr-deep-emerald)]" />
                    <span>{language === 'hi' ? rec.market.noteHi : rec.market.noteEn}</span>
                  </p>
                ) : (
                  <p className="kr-caption mt-2.5">{language === 'hi' ? rec.market.noteHi : rec.market.noteEn}</p>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-[color:var(--kr-soft-border)] pt-2.5">
                <span className="kr-caption">
                  {language === 'hi' ? 'बीज कुल:' : 'Plot seed:'}{' '}
                  <strong className="kr-num text-[color:var(--kr-premium-ink)]">
                    {(rec.seedRateKgPerHa * activeFarm.areaHectares).toFixed(1)} kg
                  </strong>
                </span>
                <PremiumButton
                  type="button"
                  size="sm"
                  variant={isCurrentCrop ? 'secondary' : 'primary'}
                  disabled={adoptingCrop === rec.cropType || isCurrentCrop}
                  loading={adoptingCrop === rec.cropType}
                  data-testid={
                    idx === 0 ? 'adopt-recommended-crop-btn' : `adopt-crop-${rec.cropType}`
                  }
                  onClick={() => void handleAdopt(rec)}
                >
                  {isCurrentCrop
                    ? language === 'hi'
                      ? 'वर्तमान में चयनित'
                      : 'Selected on Plot'
                    : language === 'hi'
                      ? 'इस प्लॉट पर यह फसल चुनें'
                      : 'Select for This Plot'}
                </PremiumButton>
              </div>
            </PremiumCard>
          );
        })}
      </div>

      {aiError && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900"
        >
          {aiError}
        </div>
      )}

      {aiAdvice && (
        <PremiumCard
          tone="forest"
          data-testid="gemini-sowing-advice-box"
          className="space-y-2 p-4 sm:p-5"
        >
          <div className="flex items-center gap-2 text-xs font-bold text-[color:var(--kr-fresh-lime)]">
            <Sparkles className="size-4" />
            <span>
              {aiAdvice.headline ||
                (language === 'hi' ? 'Gemini बुवाई मार्गदर्शन' : 'Gemini Sowing Guide')}
            </span>
          </div>
          {aiAdvice.cropRationale && (
            <p className="text-xs leading-relaxed text-white/90">{aiAdvice.cropRationale}</p>
          )}
          {aiAdvice.seedAndFertilizerPlan && (
            <p className="text-xs leading-relaxed text-white/85">{aiAdvice.seedAndFertilizerPlan}</p>
          )}
          {aiAdvice.moistureAndRiskTip && (
            <p className="text-xs leading-relaxed text-[color:var(--kr-fresh-lime)]">
              {aiAdvice.moistureAndRiskTip}
            </p>
          )}
          {aiAdvice.disclaimer && <p className="pt-1 text-[11px] text-white/65">{aiAdvice.disclaimer}</p>}
        </PremiumCard>
      )}

      {/* Plot-linked live updates & alerts */}
      <div className="rounded-2xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] p-4">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <h3 className="kr-h3 flex items-center gap-1.5">
            <Bell className="size-3.5 text-[color:var(--kr-metallic-gold)]" />
            {language === 'hi'
              ? `${parcelTag} से जुड़े लाइव अपडेट व अलर्ट`
              : `Live Updates & Alerts for ${parcelTag}`}
          </h3>
          <div className="flex items-center gap-2">
            <Chip>{parcelSpecificAlerts.length}</Chip>
            <button
              type="button"
              onClick={onOpenReportsAlerts}
              className="text-xs font-bold text-[color:var(--kr-deep-emerald)] underline-offset-2 hover:underline"
            >
              {language === 'hi' ? 'सभी अलर्ट देखें' : 'All Alerts'}
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {parcelSpecificAlerts.slice(0, 3).map((al) => {
            const level = riskLevelFromSeverity(al.severity);
            return (
              <div
                key={al.id}
                className="rounded-xl border border-[color:var(--kr-soft-border)] bg-white px-3 py-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[color:var(--kr-premium-ink)]">
                    {language === 'hi' ? al.titleHi : al.titleEn}
                  </span>
                  <RiskIndicator
                    level={level}
                    size="sm"
                    label={
                      level === 'high'
                        ? language === 'hi'
                          ? 'गंभीर'
                          : 'Critical'
                        : level === 'moderate'
                          ? language === 'hi'
                            ? 'चेतावनी'
                            : 'Warning'
                          : language === 'hi'
                            ? 'सामान्य'
                            : 'Info'
                    }
                  />
                </div>
                <p className="kr-caption mt-0.5">{language === 'hi' ? al.messageHi : al.messageEn}</p>
              </div>
            );
          })}
        </div>
      </div>

      <p className="kr-caption">{language === 'hi' ? sowingPlan.disclaimerHi : sowingPlan.disclaimerEn}</p>
      <p className="kr-caption">{language === 'hi' ? sowingPlan.marketAssumptionHi : sowingPlan.marketAssumptionEn}</p>
    </PremiumCard>
  );
};
