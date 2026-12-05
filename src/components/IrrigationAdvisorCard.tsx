import React from 'react';
import { Droplet, Droplets, Info, Send, Waves } from 'lucide-react';
import type {
  FarmerMoistureReading,
  IrrigationAdviceResult,
  IrrigationLogEntry,
} from '../utils/irrigationAdvisor';
import { Chip, PremiumButton, PremiumCard, RiskIndicator, SectionHeader, cx } from './ui';

interface IrrigationAdvisorCardProps {
  language: 'en' | 'hi';
  advice: IrrigationAdviceResult;
  farmerMoisture: FarmerMoistureReading;
  onChangeMoisture: (reading: FarmerMoistureReading) => void;
  onLogIrrigation: () => void;
  irrigationLogs: IrrigationLogEntry[];
  farmAreaHectares: number;
}

const STATUS_TONE: Record<IrrigationAdviceResult['status'], 'high' | 'moderate' | 'low' | 'unknown'> = {
  IRRIGATE_SOON: 'moderate',
  CHECK_MOISTURE_FIRST: 'moderate',
  POSTPONE: 'low',
  INSPECT_DRAINAGE: 'high',
  INSUFFICIENT_DATA: 'unknown',
};

const MOISTURE_OPTIONS: Array<{ value: FarmerMoistureReading; en: string; hi: string }> = [
  { value: 'DRY', en: 'Dry', hi: 'सूखी' },
  { value: 'MOIST', en: 'Moist', hi: 'नम' },
  { value: 'WET', en: 'Wet', hi: 'गीली' },
  { value: 'UNKNOWN', en: 'Not checked', hi: 'जांच नहीं की' },
];

/**
 * Smart Irrigation Intelligence (spec §11).
 * Shows the ETc = Kc × ET0 water balance only when the provider supplied a
 * usable ET0, and always keeps the farmer-reported moisture separate from the
 * modeled estimate.
 */
export const IrrigationAdvisorCard: React.FC<IrrigationAdvisorCardProps> = ({
  language,
  advice,
  farmerMoisture,
  onChangeMoisture,
  onLogIrrigation,
  irrigationLogs,
  farmAreaHectares,
}) => {
  const hi = language === 'hi';
  const tone = STATUS_TONE[advice.status];

  return (
    <PremiumCard className="p-5 sm:p-6" data-testid="irrigation-advisor-card">
      <SectionHeader
        icon={<Droplets className="size-4" />}
        title={hi ? 'स्मार्ट सिंचाई सलाह' : 'Smart Irrigation Intelligence'}
        subtitle={hi ? 'ETc = Kc × ET0 जल-संतुलन' : 'ETc = Kc × ET0 water balance'}
        action={
          <span data-testid="irrigation-status-chip">
            <Chip tone={advice.status === 'INSUFFICIENT_DATA' ? 'neutral' : 'emerald'}>
              {advice.status.replace(/_/g, ' ').toLowerCase()}
            </Chip>
          </span>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <RiskIndicator
          level={tone}
          size="lg"
          pulse={tone === 'high'}
          label={hi ? advice.headlineHi : advice.headlineEn}
        />
      </div>

      {advice.etcMmPerDay !== null ? (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] p-3">
            <p className="kr-caption">ET0</p>
            <p className="kr-num mt-1 text-base font-bold text-[color:var(--kr-premium-ink)]">
              {advice.et0MmPerDay} mm
            </p>
          </div>
          <div className="rounded-2xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] p-3">
            <p className="kr-caption">Kc</p>
            <p className="kr-num mt-1 text-base font-bold text-[color:var(--kr-premium-ink)]">
              {advice.cropCoefficient}
            </p>
          </div>
          <div className="rounded-2xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] p-3">
            <p className="kr-caption">ETc</p>
            <p className="kr-num mt-1 text-base font-bold text-[color:var(--kr-premium-ink)]">
              {advice.etcMmPerDay} mm
            </p>
          </div>
          <div className="rounded-2xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] p-3">
            <p className="kr-caption">
              {hi ? `जल मात्रा (${farmAreaHectares} हे.)` : `Volume (${farmAreaHectares} ha)`}
            </p>
            <p className="kr-num mt-1 text-base font-bold text-[color:var(--kr-premium-ink)]">
              {advice.netVolumeM3 !== null ? `${advice.netVolumeM3} m³` : '—'}
            </p>
          </div>
        </div>
      ) : (
        <div className="mt-4 rounded-2xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] p-4 text-xs text-[color:var(--kr-secondary-text)]">
          <p className="flex items-start gap-2">
            <Info className="mt-0.5 size-4 shrink-0" />
            <span>
              {hi
                ? 'ET0 मान उपलब्ध न होने के कारण पानी की मात्रा नहीं दिखाई गई है। रिपोर्ट में कोई अनुमानित संख्या नहीं भरी जाती।'
                : 'No water volume is shown because the provider has not returned a usable ET0 value. No number is invented to fill the gap.'}
            </span>
          </p>
        </div>
      )}

      {advice.cropCoefficientLabel ? (
        <p className="kr-caption mt-3">
          {hi ? 'Kc आधार: ' : 'Kc assumption: '}
          {hi ? advice.cropCoefficientLabel.hi : advice.cropCoefficientLabel.en}
        </p>
      ) : null}

      <ul className="mt-4 space-y-1.5">
        {(hi ? advice.actionsHi : advice.actionsEn).map((line) => (
          <li key={line} className="flex items-start gap-2 text-xs text-[color:var(--kr-premium-ink)]">
            <Droplet className="mt-0.5 size-3.5 shrink-0 text-[color:var(--kr-deep-emerald)]" />
            <span>{line}</span>
          </li>
        ))}
      </ul>

      <div className="mt-4 rounded-2xl border border-[color:var(--kr-soft-border)] p-3.5">
        <p className="kr-caption font-semibold text-[color:var(--kr-deep-emerald)]">
          {hi ? 'खेत की नमी (आपका अवलोकन)' : 'Field moisture (your observation)'}
        </p>
        <p className="kr-caption mt-0.5">
          {hi
            ? 'यह आपका बताया हुआ माप है, किसी सेंसर का नहीं।'
            : 'This is what you observed in the field, not a sensor reading.'}
        </p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {MOISTURE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChangeMoisture(opt.value)}
              aria-pressed={farmerMoisture === opt.value}
              data-testid={`moisture-${opt.value}`}
              className={cx(
                'min-h-[44px] rounded-xl border px-3.5 text-xs font-semibold transition-colors',
                farmerMoisture === opt.value
                  ? 'border-[color:var(--kr-deep-emerald)] bg-[color:var(--kr-deep-emerald)] text-white'
                  : 'border-[color:var(--kr-soft-border)] bg-white text-[color:var(--kr-premium-ink)] hover:bg-[color:var(--kr-surface-ivory)]',
              )}
            >
              {hi ? opt.hi : opt.en}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[color:var(--kr-soft-border)] pt-4">
        <p className="kr-caption flex items-start gap-1.5">
          <Waves className="mt-0.5 size-3.5 shrink-0" />
          <span>
            {advice.rainNext3dMm > 0
              ? hi
                ? `अगले 3 दिनों में ${advice.rainNext3dMm} मिमी वर्षा का अनुमान`
                : `${advice.rainNext3dMm} mm rain forecast over the next 3 days`
              : hi
                ? 'अगले 3 दिनों में वर्षा का अनुमान नहीं'
                : 'No rain forecast over the next 3 days'}
          </span>
        </p>
        <PremiumButton
          variant="secondary"
          size="sm"
          icon={<Send className="size-3.5" />}
          onClick={onLogIrrigation}
          data-testid="log-irrigation-btn"
        >
          {hi ? 'सिंचाई दर्ज करें' : 'Log irrigation'}
        </PremiumButton>
      </div>

      {irrigationLogs.length > 0 ? (
        <div className="mt-3">
          <p className="kr-caption font-semibold">
            {hi ? `सिंचाई इतिहास (${irrigationLogs.length})` : `Irrigation history (${irrigationLogs.length})`}
          </p>
          <ul className="mt-1.5 space-y-1">
            {irrigationLogs.slice(0, 3).map((log) => (
              <li key={log.id} className="kr-caption kr-num">
                {new Date(log.loggedAt).toLocaleString(hi ? 'hi-IN' : 'en-IN')}
                {log.volumeM3 !== null ? ` · ${log.volumeM3} m³` : ''}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <p className="kr-caption mt-3">
        {hi
          ? `${advice.confidenceHi} · ${advice.disclaimerHi}`
          : `${advice.confidenceEn} ${advice.disclaimerEn}`}
      </p>
    </PremiumCard>
  );
};
