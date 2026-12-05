import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Calculator, Download, Save } from 'lucide-react';
import type { FarmRecord, SavedScenarioRecord } from '../services/demoData';
import { calculateFinancialScenario } from '../utils/financialSimulator';
import {
  AnimatedChart,
  Chip,
  PremiumButton,
  PremiumCard,
  PremiumInput,
  SectionHeader,
} from './ui';

interface FinancialSimulatorViewProps {
  activeFarm: FarmRecord;
  language: 'en' | 'hi';
  savedScenarios: SavedScenarioRecord[];
  onSaveScenario: (scenario: SavedScenarioRecord) => Promise<void>;
  onExportPdf: () => void;
}

export const FinancialSimulatorView: React.FC<FinancialSimulatorViewProps> = ({
  activeFarm,
  language,
  savedScenarios,
  onSaveScenario,
  onExportPdf,
}) => {
  const { t } = useTranslation();
  const hi = language === 'hi';
  const [scenarioName, setScenarioName] = useState(
    `${activeFarm.village} Drainage & Bund Mitigation`
  );
  const [areaHectares, setAreaHectares] = useState(activeFarm.areaHectares);
  const [expectedYield, setExpectedYield] = useState(activeFarm.expectedYieldQuintalsPerHa);
  const [expectedPrice, setExpectedPrice] = useState(activeFarm.expectedPricePerQuintal);
  const [baselineLossPct, setBaselineLossPct] = useState(32);
  const [interventionCost, setInterventionCost] = useState(8500);
  const [residualLossPct, setResidualLossPct] = useState(10);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Reset the scenario inputs to the newly selected field's real defaults when
  // the active farm changes, so no previous field's figures leak across.
  useEffect(() => {
    setScenarioName(`${activeFarm.village} Drainage & Bund Mitigation`);
    setAreaHectares(activeFarm.areaHectares);
    setExpectedYield(activeFarm.expectedYieldQuintalsPerHa);
    setExpectedPrice(activeFarm.expectedPricePerQuintal);
  }, [
    activeFarm.id,
    activeFarm.village,
    activeFarm.areaHectares,
    activeFarm.expectedYieldQuintalsPerHa,
    activeFarm.expectedPricePerQuintal,
  ]);

  const output = useMemo(
    () =>
      calculateFinancialScenario({
        areaHectares,
        expectedYieldQuintalsPerHa: expectedYield,
        expectedPricePerQuintal: expectedPrice,
        baselineLossPct,
        interventionCost,
        residualLossPct,
      }),
    [areaHectares, expectedYield, expectedPrice, baselineLossPct, interventionCost, residualLossPct]
  );

  const chartData = [
    {
      name: hi ? 'बिना उपाय नुकसान' : 'Baseline Loss',
      amount: output.baselineScenarioLoss,
    },
    {
      name: hi ? 'उपाय के बाद नुकसान' : 'Residual Loss',
      amount: output.postInterventionScenarioLoss,
    },
    {
      name: hi ? 'बचाया गया मूल्य' : 'Avoided Loss',
      amount: output.potentialAvoidedLoss,
    },
    {
      name: hi ? 'शुद्ध लाभ' : 'Net Benefit',
      amount: Math.max(0, output.potentialNetBenefit),
    },
  ];

  const handleSave = async () => {
    const record: SavedScenarioRecord = {
      id: `fin-${Date.now()}`,
      farmId: activeFarm.id,
      scenarioName: scenarioName.trim() || 'Hypothetical Scenario',
      grossCropValue: output.grossCropValue,
      baselineScenarioLoss: output.baselineScenarioLoss,
      postInterventionScenarioLoss: output.postInterventionScenarioLoss,
      potentialAvoidedLoss: output.potentialAvoidedLoss,
      potentialNetBenefit: output.potentialNetBenefit,
      createdAt: new Date().toISOString(),
    };
    await onSaveScenario(record);
    setSavedNotice(hi ? 'परिदृश्य सफलतापूर्वक सहेजा गया।' : 'Financial scenario saved.');
  };

  const kpis = [
    { label: t('financial.grossValue'), val: output.grossCropValue },
    { label: t('financial.baselineLoss'), val: output.baselineScenarioLoss },
    { label: t('financial.postLoss'), val: output.postInterventionScenarioLoss },
    { label: t('financial.avoidedLoss'), val: output.potentialAvoidedLoss },
    { label: t('financial.netBenefit'), val: output.potentialNetBenefit },
  ];

  return (
    <div className="kr-module-enter space-y-5">
      <SectionHeader
        icon={<Calculator className="size-5" />}
        title={t('financial.title')}
        subtitle={t('financial.subtitle')}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <PremiumButton
              variant="secondary"
              size="sm"
              icon={<Save className="size-4" />}
              onClick={handleSave}
            >
              {t('financial.saveScenario')}
            </PremiumButton>
            <PremiumButton size="sm" icon={<Download className="size-4" />} onClick={onExportPdf}>
              {t('financial.exportReport')}
            </PremiumButton>
          </div>
        }
      />

      <PremiumCard tone="ivory" className="kr-rise-in">
        <p className="kr-body text-[0.78rem]">{t('financial.disclaimer')}</p>
      </PremiumCard>

      {savedNotice && (
        <div className="kr-rise-in flex flex-wrap items-center gap-2 rounded-2xl border border-[color:var(--kr-deep-emerald)]/20 bg-[color:var(--kr-deep-emerald)]/8 px-4 py-2.5 text-xs font-semibold text-[color:var(--kr-deep-emerald)]">
          <Chip tone="emerald">{savedNotice}</Chip>
        </div>
      )}

      {/* KPI row */}
      <div className="kr-stagger grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {kpis.map((kpi) => (
          <PremiumCard key={kpi.label}>
            <p className="kr-label">{kpi.label}</p>
            <p className="kr-num-lg mt-1.5 text-[color:var(--kr-premium-ink)]">
              ₹{Math.round(kpi.val).toLocaleString('en-IN')}
            </p>
          </PremiumCard>
        ))}
      </div>

      {/* Controls + chart */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <PremiumCard as="section" className="kr-rise-in space-y-4 lg:col-span-5">
          <PremiumInput
            id="sim-name"
            label={hi ? 'परिदृश्य का नाम' : 'Scenario name'}
            value={scenarioName}
            onChange={(e) => setScenarioName(e.target.value)}
          />

          <div className="grid grid-cols-3 gap-3">
            <PremiumInput
              id="sim-area"
              type="number"
              step="0.1"
              label={hi ? 'क्षेत्र (ha)' : 'Area (ha)'}
              value={areaHectares}
              onChange={(e) => setAreaHectares(Number(e.target.value) || 0)}
              className="kr-num"
            />
            <PremiumInput
              id="sim-yield"
              type="number"
              label={hi ? 'उपज (q/ha)' : 'Yield (q/ha)'}
              value={expectedYield}
              onChange={(e) => setExpectedYield(Number(e.target.value) || 0)}
              className="kr-num"
            />
            <PremiumInput
              id="sim-price"
              type="number"
              label={hi ? 'भाव (₹/q)' : 'Price (₹/q)'}
              value={expectedPrice}
              onChange={(e) => setExpectedPrice(Number(e.target.value) || 0)}
              className="kr-num"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs font-semibold">
              <label htmlFor="sim-base-loss" className="text-[color:var(--kr-secondary-text)]">
                {t('financial.baselineLoss')} (%)
              </label>
              <span className="kr-num text-[color:var(--kr-premium-ink)]">{baselineLossPct}%</span>
            </div>
            <input
              id="sim-base-loss"
              type="range"
              min={5}
              max={80}
              value={baselineLossPct}
              onChange={(e) => setBaselineLossPct(Number(e.target.value))}
              className="w-full accent-[color:var(--kr-risk-high)]"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs font-semibold">
              <label htmlFor="sim-res-loss" className="text-[color:var(--kr-secondary-text)]">
                {t('financial.postLoss')} (%)
              </label>
              <span className="kr-num text-[color:var(--kr-deep-emerald)]">{residualLossPct}%</span>
            </div>
            <input
              id="sim-res-loss"
              type="range"
              min={0}
              max={baselineLossPct}
              value={residualLossPct}
              onChange={(e) => setResidualLossPct(Number(e.target.value))}
              className="w-full accent-[color:var(--kr-deep-emerald)]"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs font-semibold">
              <label htmlFor="sim-cost" className="text-[color:var(--kr-secondary-text)]">
                {hi ? 'उपाय लागत (₹)' : 'Intervention cost (₹)'}
              </label>
              <span className="kr-num text-[color:var(--kr-premium-ink)]">
                ₹{interventionCost.toLocaleString('en-IN')}
              </span>
            </div>
            <input
              id="sim-cost"
              type="range"
              min={0}
              max={60000}
              step={500}
              value={interventionCost}
              onChange={(e) => setInterventionCost(Number(e.target.value))}
              className="w-full accent-[color:var(--kr-metallic-gold)]"
            />
          </div>
        </PremiumCard>

        <PremiumCard as="section" className="kr-rise-in space-y-5 lg:col-span-7">
          <SectionHeader
            title={hi ? 'उपाय पूर्व बनाम उपाय पश्चात तुलना' : 'Before / after scenario comparison'}
          />
          <AnimatedChart className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="#52635A" />
                <YAxis tick={{ fontSize: 11 }} stroke="#52635A" width={62} />
                <Tooltip
                  formatter={(val) => `₹${Math.round(Number(val ?? 0)).toLocaleString('en-IN')}`}
                />
                <Bar dataKey="amount" fill="#087F5B" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </AnimatedChart>

          <div className="kr-stagger grid grid-cols-1 gap-3 sm:grid-cols-3">
            {output.bands.map((b) => (
              <div
                key={b.label}
                className="rounded-2xl border border-[color:var(--kr-soft-border)] bg-[color:var(--kr-surface-sunken)] p-3.5"
              >
                <p className="kr-label">{b.label} {hi ? 'परिदृश्य' : 'scenario'}</p>
                <p className="kr-num mt-0.5 text-[0.72rem] text-[color:var(--kr-secondary-text)]">
                  {b.baselineLossPct}% → {b.residualLossPct}%
                </p>
                <p className="kr-num mt-2 text-sm font-extrabold text-[color:var(--kr-deep-emerald)]">
                  {hi ? 'शुद्ध' : 'Net'} ₹{Math.round(b.netBenefit).toLocaleString('en-IN')}
                </p>
              </div>
            ))}
          </div>
        </PremiumCard>
      </div>

      {/* Sensitivity + assumptions */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <PremiumCard as="section" className="kr-rise-in">
          <SectionHeader
            title={hi ? 'संवेदनशीलता विश्लेषण (Sensitivity Matrix)' : 'Sensitivity analysis'}
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[color:var(--kr-soft-border)] text-[color:var(--kr-secondary-text)]">
                  <th className="py-2 font-semibold">Baseline %</th>
                  <th className="py-2 font-semibold">Residual %</th>
                  <th className="py-2 text-right font-semibold">Avoided Loss</th>
                  <th className="py-2 text-right font-semibold">Net Benefit</th>
                </tr>
              </thead>
              <tbody className="kr-num divide-y divide-[color:var(--kr-soft-border)]">
                {output.sensitivity.map((row) => (
                  <tr key={row.baselineLossPct}>
                    <td className="py-2">{row.baselineLossPct}%</td>
                    <td className="py-2">{row.residualLossPct}%</td>
                    <td className="py-2 text-right">
                      ₹{Math.round(row.avoidedLoss).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2 text-right font-bold text-[color:var(--kr-deep-emerald)]">
                      ₹{Math.round(row.netBenefit).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </PremiumCard>

        <PremiumCard as="section" className="kr-rise-in space-y-3">
          <SectionHeader
            title={hi ? 'मान्यताएं और सहेजे गए परिदृश्य' : 'Assumptions & saved scenarios'}
          />
          <ul className="list-disc space-y-1 pl-5 text-xs text-[color:var(--kr-secondary-text)]">
            {output.assumptions.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
          {savedScenarios.length > 0 && (
            <div className="space-y-1.5 border-t border-[color:var(--kr-soft-border)] pt-3">
              {savedScenarios.slice(0, 4).map((s) => (
                <div key={s.id} className="flex justify-between text-xs">
                  <span className="font-semibold text-[color:var(--kr-premium-ink)]">
                    {s.scenarioName}
                  </span>
                  <span className="kr-num text-[color:var(--kr-deep-emerald)]">
                    {hi ? 'शुद्ध' : 'Net'} ₹{Math.round(s.potentialNetBenefit).toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </PremiumCard>
      </div>
    </div>
  );
};
