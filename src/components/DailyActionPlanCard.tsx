import React from 'react';
import { Bot, CheckCircle2, Clock, ListChecks, RefreshCw, ShieldQuestion, Sparkles } from 'lucide-react';
import type { DailyAction, DailyActionPlan } from '../utils/dailyActionPlan';
import { Chip, PremiumButton, PremiumCard, RiskIndicator, SectionHeader, cx } from './ui';

interface DailyActionPlanCardProps {
  language: 'en' | 'hi';
  farmName: string;
  plan: DailyActionPlan | null;
  loading: boolean;
  error: string | null;
  completedActionIds: string[];
  historyCount: number;
  geminiConfigured: boolean;
  onRefresh: () => void;
  onToggleComplete: (action: DailyAction) => void;
}

const PRIORITY_TONE: Record<DailyAction['priority'], 'high' | 'moderate' | 'low'> = {
  HIGH: 'high',
  MEDIUM: 'moderate',
  LOW: 'low',
};

const PRIORITY_LABEL: Record<DailyAction['priority'], { en: string; hi: string }> = {
  HIGH: { en: 'High priority', hi: 'उच्च प्राथमिकता' },
  MEDIUM: { en: 'Medium priority', hi: 'मध्यम प्राथमिकता' },
  LOW: { en: 'Low priority', hi: 'कम प्राथमिकता' },
};

/**
 * AI Daily Farm Action Plan — the dashboard's primary decision surface.
 * The plan source is always visible so a Gemini narrative is never confused
 * with the deterministic rule-based fallback.
 */
export const DailyActionPlanCard: React.FC<DailyActionPlanCardProps> = ({
  language,
  farmName,
  plan,
  loading,
  error,
  completedActionIds,
  historyCount,
  geminiConfigured,
  onRefresh,
  onToggleComplete,
}) => {
  const hi = language === 'hi';
  const actions = plan?.actions.slice(0, 3) ?? [];
  const doneCount = actions.filter((a) => completedActionIds.includes(a.id)).length;
  const isAi = plan?.source === 'GEMINI';

  return (
    <PremiumCard className="p-5 sm:p-6" data-testid="daily-action-plan-card">
      <SectionHeader
        icon={<ListChecks className="size-4" />}
        title={hi ? 'आज की कृषि कार्य योजना' : "Today's Farm Action Plan"}
        subtitle={`${farmName} · ${new Date().toLocaleDateString(hi ? 'hi-IN' : 'en-IN')}`}
        action={
          <div className="flex items-center gap-2">
            {plan ? (
              <span data-testid="daily-plan-source-chip">
                <Chip tone={isAi ? 'emerald' : 'neutral'}>
                  {isAi ? <Sparkles className="size-3" /> : <ShieldQuestion className="size-3" />}
                  {isAi ? 'Gemini AI' : hi ? 'नियम आधारित' : 'Rule-based'}
                </Chip>
              </span>
            ) : null}
            <button
              type="button"
              onClick={onRefresh}
              aria-label={hi ? 'योजना रीफ़्रेश करें' : 'Refresh plan'}
              className="inline-flex size-9 items-center justify-center rounded-xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] text-[color:var(--kr-deep-emerald)] transition-colors hover:bg-white"
            >
              <RefreshCw className={cx('size-4', loading && 'animate-spin')} />
            </button>
          </div>
        }
      />

      {loading && !plan ? (
        <div className="space-y-3">
          <div className="kr-skeleton h-5 w-3/4" />
          <div className="kr-skeleton h-16 w-full" />
          <div className="kr-skeleton h-16 w-full" />
        </div>
      ) : error && !plan ? (
        <div className="rounded-2xl border border-amber-300/60 bg-amber-50 p-4 text-xs text-amber-900">
          {error}
        </div>
      ) : plan ? (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Chip tone="neutral">
              {doneCount}/{actions.length} {hi ? 'पूर्ण' : 'done'}
            </Chip>
            {historyCount > 0 ? (
              <Chip tone="neutral">
                {hi ? `इतिहास: ${historyCount} दर्ज` : `History: ${historyCount} logged`}
              </Chip>
            ) : null}
            {plan.modelUsed ? <Chip tone="neutral">{plan.modelUsed}</Chip> : null}
          </div>

          {plan.fallbackReasonEn ? (
            <p
              data-testid="daily-plan-fallback-notice"
              className="mb-3 rounded-2xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] px-3.5 py-2.5 text-[11px] leading-relaxed text-[color:var(--kr-secondary-text)]"
            >
              {hi ? plan.fallbackReasonHi || plan.fallbackReasonEn : plan.fallbackReasonEn}
            </p>
          ) : null}

          <ol className="space-y-3">
            {actions.map((action, index) => {
              const done = completedActionIds.includes(action.id);
              const tone = PRIORITY_TONE[action.priority];
              return (
                <li
                  key={action.id}
                  data-testid={`daily-action-${action.id}`}
                  className={cx(
                    'rounded-2xl border p-4 transition-colors',
                    done
                      ? 'border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-ivory)] opacity-70'
                      : 'border-[color:var(--kr-soft-border)] bg-white',
                  )}
                >
                  <div className="flex items-start gap-3">
                    <span className="kr-num mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-[color:var(--kr-surface-ivory)] text-xs font-bold text-[color:var(--kr-deep-emerald)] ring-1 ring-[color:var(--kr-soft-border)]">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3
                          className={cx(
                            'kr-h3',
                            done && 'line-through decoration-1',
                          )}
                        >
                          {hi ? action.titleHi : action.titleEn}
                        </h3>
                        <RiskIndicator
                          level={tone}
                          size="sm"
                          label={hi ? PRIORITY_LABEL[action.priority].hi : PRIORITY_LABEL[action.priority].en}
                        />
                      </div>

                      {(action.windowEn || action.windowHi) ? (
                        <p className="kr-caption mt-1 flex items-center gap-1.5">
                          <Clock className="size-3.5 shrink-0" />
                          {hi ? action.windowHi || action.windowEn : action.windowEn}
                        </p>
                      ) : null}

                      <p className="kr-body mt-2 text-sm">
                        {hi ? action.explanationHi : action.explanationEn}
                      </p>

                      {action.relevantData.length > 0 ? (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {action.relevantData.map((d) => (
                            <Chip key={d} tone="neutral">
                              {d}
                            </Chip>
                          ))}
                        </div>
                      ) : null}

                      <div className="mt-3 rounded-xl bg-[color:var(--kr-surface-ivory)] px-3 py-2">
                        <p className="kr-caption font-semibold text-[color:var(--kr-deep-emerald)]">
                          {hi ? 'अगला कदम' : 'Next step'}
                        </p>
                        <p className="mt-0.5 text-xs text-[color:var(--kr-premium-ink)]">
                          {hi ? action.nextStepHi : action.nextStepEn}
                        </p>
                      </div>

                      {action.missingInfo.length > 0 ? (
                        <p className="kr-caption mt-2 text-[color:var(--kr-secondary-text)]">
                          {hi ? 'अपूर्ण जानकारी: ' : 'Missing information: '}
                          {action.missingInfo.join(' · ')}
                        </p>
                      ) : null}

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <p className="kr-caption">
                          {hi ? action.confidenceHi : action.confidenceEn}
                        </p>
                        <PremiumButton
                          variant={done ? 'secondary' : 'primary'}
                          size="sm"
                          icon={<CheckCircle2 className="size-3.5" />}
                          onClick={() => onToggleComplete(action)}
                        >
                          {done
                            ? hi
                              ? 'पूर्ण चिह्न हटाएं'
                              : 'Undo'
                            : hi
                              ? 'पूर्ण करें'
                              : 'Mark done'}
                        </PremiumButton>
                      </div>

                      {action.sourceRefs.length > 0 ? (
                        <p className="kr-caption mt-2 flex items-start gap-1.5">
                          <Bot className="mt-0.5 size-3 shrink-0" />
                          <span>{action.sourceRefs.join(' · ')}</span>
                        </p>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>

          <div className="mt-4 border-t border-[color:var(--kr-soft-border)] pt-3">
            {plan.dataSources.length > 0 ? (
              <p className="kr-caption">
                {hi ? 'स्रोत: ' : 'Sources: '}
                {plan.dataSources.join(' · ')}
              </p>
            ) : null}
            {plan.missingInfo.length > 0 ? (
              <p className="kr-caption mt-1">
                {hi ? 'अपूर्ण जानकारी: ' : 'Missing information: '}
                {plan.missingInfo.join(' · ')}
              </p>
            ) : null}
            <p className="kr-caption mt-1">{hi ? plan.disclaimerHi : plan.disclaimerEn}</p>
            {!geminiConfigured ? (
              <p className="kr-caption mt-1 text-[color:var(--kr-secondary-text)]">
                {hi
                  ? 'Gemini कुंजी सेट नहीं है, इसलिए यह नियम आधारित योजना है।'
                  : 'No Gemini API key is configured on the server, so this is the deterministic rule-based plan.'}
              </p>
            ) : null}
          </div>
        </>
      ) : null}
    </PremiumCard>
  );
};
