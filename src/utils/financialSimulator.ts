export interface FinancialScenarioInput {
  areaHectares: number;
  expectedYieldQuintalsPerHa: number;
  expectedPricePerQuintal: number;
  baselineLossPct: number;
  interventionCost: number;
  residualLossPct: number;
}

export interface ScenarioBand {
  label: 'LOW' | 'MEDIUM' | 'HIGH';
  baselineLossPct: number;
  residualLossPct: number;
  baselineLossAmount: number;
  postInterventionLossAmount: number;
  avoidedLoss: number;
  netBenefit: number;
}

export interface SensitivityRow {
  baselineLossPct: number;
  residualLossPct: number;
  avoidedLoss: number;
  netBenefit: number;
}

export interface FinancialScenarioOutput {
  isHypothetical: true;
  grossCropValue: number;
  baselineScenarioLoss: number;
  postInterventionScenarioLoss: number;
  potentialAvoidedLoss: number;
  potentialNetBenefit: number;
  roiPercentage: number;
  bands: ScenarioBand[];
  sensitivity: SensitivityRow[];
  assumptions: string[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clampPct(n: number): number {
  return Math.max(0, Math.min(100, n));
}

export function calculateFinancialScenario(input: FinancialScenarioInput): FinancialScenarioOutput {
  const area = Math.max(0, input.areaHectares);
  const yieldPerHa = Math.max(0, input.expectedYieldQuintalsPerHa);
  const price = Math.max(0, input.expectedPricePerQuintal);
  const basePct = clampPct(input.baselineLossPct);
  const resPct = clampPct(Math.min(input.residualLossPct, basePct));
  const cost = Math.max(0, input.interventionCost);

  const grossCropValue = round2(area * yieldPerHa * price);
  const baselineScenarioLoss = round2(grossCropValue * (basePct / 100));
  const postInterventionScenarioLoss = round2(grossCropValue * (resPct / 100));
  const potentialAvoidedLoss = round2(baselineScenarioLoss - postInterventionScenarioLoss);
  const potentialNetBenefit = round2(potentialAvoidedLoss - cost);
  const roiPercentage = cost > 0 ? round2((potentialNetBenefit / cost) * 100) : 0;

  const bandSpecs: Array<{ label: 'LOW' | 'MEDIUM' | 'HIGH'; factor: number }> = [
    { label: 'LOW', factor: 0.65 },
    { label: 'MEDIUM', factor: 1.0 },
    { label: 'HIGH', factor: 1.35 },
  ];

  const bands: ScenarioBand[] = bandSpecs.map(({ label, factor }) => {
    const bPct = clampPct(round2(basePct * factor));
    const rPct = clampPct(round2(Math.min(resPct * factor, bPct)));
    const bLoss = round2(grossCropValue * (bPct / 100));
    const rLoss = round2(grossCropValue * (rPct / 100));
    const avoided = round2(bLoss - rLoss);
    const net = round2(avoided - cost);
    return {
      label,
      baselineLossPct: bPct,
      residualLossPct: rPct,
      baselineLossAmount: bLoss,
      postInterventionLossAmount: rLoss,
      avoidedLoss: avoided,
      netBenefit: net,
    };
  });

  const sensitivity: SensitivityRow[] = [15, 25, 35, 45].map((bPct) => {
    const rPct = round2(bPct * (basePct > 0 ? resPct / basePct : 0.35));
    const bLoss = round2(grossCropValue * (bPct / 100));
    const rLoss = round2(grossCropValue * (rPct / 100));
    const avoided = round2(bLoss - rLoss);
    return {
      baselineLossPct: bPct,
      residualLossPct: rPct,
      avoidedLoss: avoided,
      netBenefit: round2(avoided - cost),
    };
  });

  return {
    isHypothetical: true,
    grossCropValue,
    baselineScenarioLoss,
    postInterventionScenarioLoss,
    potentialAvoidedLoss,
    potentialNetBenefit,
    roiPercentage,
    bands,
    sensitivity,
    assumptions: [
      `Gross value = ${area} ha × ${yieldPerHa} q/ha × ₹${price.toLocaleString('en-IN')}/q`,
      `Assumed unmitigated baseline loss: ${basePct}% of gross value`,
      `Assumed residual loss after intervention: ${resPct}% of gross value`,
      `Intervention cost treated as upfront fixed outlay of ₹${cost.toLocaleString('en-IN')}`,
      'All outputs are hypothetical sensitivity scenarios, not guaranteed yields or market returns.',
    ],
  };
}
