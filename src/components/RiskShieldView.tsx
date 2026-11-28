import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Activity, AlertCircle, Loader2, ShieldCheck, Sparkles } from 'lucide-react';
import type { FarmRecord } from '../services/demoData';
import type { RiskAssessmentResult } from '../utils/riskEngine';
import {
  Chip,
  DataSourceLabel,
  PremiumButton,
  PremiumCard,
  RiskIndicator,
  SectionHeader,
  riskLevelFromSeverity,
} from './ui';

interface RiskShieldViewProps {
  activeFarm: FarmRecord;
  language: 'en' | 'hi';
  risk: RiskAssessmentResult | null;
  geminiConfigured: boolean;
}

const CATEGORY_LABEL: Record<string, { en: string; hi: string; color: string }> = {
  LOW: { en: 'Low', hi: 'कम', color: 'var(--kr-risk-low)' },
  MODERATE: { en: 'Moderate', hi: 'मध्यम', color: 'var(--kr-risk-moderate)' },
  HIGH: { en: 'High', hi: 'उच्च', color: 'var(--kr-risk-high)' },
  SEVERE: { en: 'Severe', hi: 'गंभीर', color: 'var(--kr-risk-high)' },
};

export const RiskShieldView: React.FC<RiskShieldViewProps> = ({
  activeFarm,
  language,
  risk,
  geminiConfigured,
}) => {
  const { t } = useTranslation();
  const [aiNarrative, setAiNarrative] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);

  const handleExplainWithAi = async () => {
    if (!risk) return;
    setLoadingAi(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/risk-explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          farmName: activeFarm.farmName,
          cropType: activeFarm.cropType,
          cropStage: activeFarm.cropStage,
          riskIndex: risk.riskIndex,
          riskCategory: risk.riskCategory,
          factors: risk.factors,
          language,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setAiNarrative(data.explanation);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to fetch Gemini explanation.');
    } finally {
      setLoadingAi(false);
    }
  };

  if (!risk) {
    return (
      <div className="space-y-6">
        <SectionHeader
          title={t('risk.title')}
          subtitle={t('risk.subtitle')}
          icon={<ShieldCheck className="size-5" />}
        />
        <PremiumCard className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
          <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-[color:var(--kr-surface-ivory)] text-[color:var(--kr-deep-emerald)]">
            <Loader2 className="size-6 animate-spin" />
          </span>
          <p className="kr-body max-w-md">
            {language === 'hi'
              ? 'लाइव मौसम डेटा लोड होने की प्रतीक्षा है ताकि जोखिम शील्ड की गणना हो सके।'
              : 'Waiting for live Open-Meteo weather data to compute deterministic Risk Shield.'}
          </p>
        </PremiumCard>
      </div>
    );
  }

  const level = riskLevelFromSeverity(risk.riskCategory);
  const cat = CATEGORY_LABEL[risk.riskCategory] ?? CATEGORY_LABEL.LOW;

  return (
    <div className="space-y-6">
      <SectionHeader
        title={t('risk.title')}
        subtitle={t('risk.subtitle')}
        icon={<ShieldCheck className="size-5" />}
        action={
          <div className="flex flex-col items-end gap-1">
            <Chip tone="gold">{risk.ruleVersion}</Chip>
            <span className="kr-caption hidden sm:block">{activeFarm.farmName}</span>
          </div>
        }
      />

      {/* Index hero */}
      <PremiumCard tone="forest" className="kr-rise-in p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-start">
          <div className="max-w-xl">
            <p className="kr-eyebrow text-[color:var(--kr-fresh-lime)]">{t('risk.heuristicBadge')}</p>
            <div className="mt-3 flex flex-wrap items-end gap-x-4 gap-y-2">
              <span className="kr-num-lg text-5xl leading-none text-white">{risk.riskIndex}</span>
              <span className="text-sm font-semibold text-white/70">/ 100</span>
              <RiskIndicator
                level={level}
                size="lg"
                pulse={level === 'high'}
                label={<span className="text-white">{language === 'hi' ? cat.hi : cat.en}</span>}
              />
            </div>
            <div className="kr-meter mt-4 max-w-md">
              <div
                className="h-full rounded-full"
                style={{ width: `${Math.min(100, risk.riskIndex)}%`, background: cat.color }}
              />
            </div>
            <p className="mt-3 text-xs leading-relaxed text-white/80">
              {language === 'hi' ? risk.disclaimerHi : risk.disclaimerEn}
            </p>
            <p className="mt-2 flex items-start gap-1.5 text-[11px] text-white/65">
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
              {language === 'hi'
                ? 'यह सूचकांक सुरक्षा की गारंटी नहीं देता; यह केवल चालू मौसम के जोखिम का संकेत है।'
                : 'This index does not guarantee farm safety; it only flags current weather-driven exposure.'}
            </p>
          </div>

          <div className="flex shrink-0 flex-col gap-2.5">
            <PremiumButton
              type="button"
              variant="gold"
              loading={loadingAi}
              disabled={loadingAi}
              icon={<Sparkles className="size-4" />}
              onClick={handleExplainWithAi}
            >
              {t('risk.explainWithAi')}
            </PremiumButton>
            {!geminiConfigured && (
              <span className="text-[11px] text-white/70">
                {language === 'hi' ? 'Gemini कुंजी कॉन्फ़िगर नहीं है' : 'Gemini key not configured'}
              </span>
            )}
          </div>
        </div>
      </PremiumCard>

      {aiError && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50/80 px-4 py-3 text-xs font-medium text-red-800"
        >
          {aiError}
        </div>
      )}

      {aiNarrative && (
        <PremiumCard tone="emerald" className="kr-rise-in p-5 sm:p-6">
          <h2 className="kr-h3 mb-2 flex items-center gap-2 text-white">
            <Sparkles className="size-4 text-[color:var(--kr-fresh-lime)]" />
            {language === 'hi' ? 'सरल भाषा में Gemini व्याख्या' : 'Gemini Plain-Language Explanation'}
          </h2>
          <p className="whitespace-pre-line text-sm leading-relaxed text-white/90">{aiNarrative}</p>
        </PremiumCard>
      )}

      {/* Deterministic factors */}
      <PremiumCard className="p-5 sm:p-6">
        <SectionHeader
          title={t('risk.factorsTitle')}
          subtitle={
            language === 'hi'
              ? 'प्रत्येक कारक का भार एवं प्रमाण नीचे दर्शाया गया है।'
              : 'Each factor is shown with its weight and the evidence behind it.'
          }
          icon={<Activity className="size-5" />}
        />
        <div className="kr-stagger grid grid-cols-1 gap-4 md:grid-cols-2">
          {risk.factors.map((factor) => {
            const pct = Math.round((factor.score / factor.maxWeight) * 100);
            const fLevel =
              factor.status === 'HIGH' ? 'high' : factor.status === 'ELEVATED' ? 'moderate' : 'low';
            const fColor =
              factor.status === 'HIGH'
                ? 'var(--kr-risk-high)'
                : factor.status === 'ELEVATED'
                  ? 'var(--kr-risk-moderate)'
                  : 'var(--kr-risk-low)';
            return (
              <div
                key={factor.id}
                className="space-y-2 rounded-2xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="kr-label text-[color:var(--kr-premium-ink)]">
                    {language === 'hi' ? factor.labelHi : factor.labelEn}
                  </span>
                  <RiskIndicator level={fLevel} size="sm" />
                </div>
                <div className="kr-meter">
                  <div
                    className="kr-meter__fill"
                    style={{ width: `${Math.min(100, pct)}%`, background: fColor }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="kr-caption">
                    {language === 'hi' ? 'जोखिम योगदान' : 'Risk contribution'}
                  </span>
                  <span className="kr-num font-bold text-[color:var(--kr-premium-ink)]">
                    {factor.score} / {factor.maxWeight} · {factor.status}
                  </span>
                </div>
                <p className="kr-caption">{language === 'hi' ? factor.evidenceHi : factor.evidenceEn}</p>
              </div>
            );
          })}
        </div>
      </PremiumCard>

      {/* Recommended actions & provenance */}
      <PremiumCard className="p-5 sm:p-6">
        <h2 className="kr-h3 mb-3 flex items-center gap-2">
          <ShieldCheck className="size-4 text-[color:var(--kr-deep-emerald)]" />
          {t('risk.recommendationsTitle')}
        </h2>
        <ul className="space-y-2.5">
          {(language === 'hi' ? risk.recommendationsHi : risk.recommendationsEn).map((rec, i) => (
            <li key={i} className="flex items-start gap-2 text-sm text-[color:var(--kr-premium-ink)]">
              <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[color:var(--kr-deep-emerald)]" />
              <span>{rec}</span>
            </li>
          ))}
        </ul>
        <div className="mt-4 border-t border-[color:var(--kr-soft-border)] pt-3">
          <DataSourceLabel
            source={`${t('risk.factorsTitle')} · ${risk.ruleVersion}`}
            observedAt={activeFarm.farmName}
          />
          <p className="kr-caption mt-1.5">Sources: {risk.dataSources.join(' · ')}</p>
        </div>
      </PremiumCard>
    </div>
  );
};
