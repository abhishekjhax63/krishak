export interface VillageExposureItem {
  id: string;
  villageName: string;
  cropAreaHa: number;
  riskScore: number; // 0-100 heuristic exposure
  primaryHazard: string;
  isSimulated: boolean;
}

export interface ResourceSupplyItem {
  id: string;
  resourceType: string;
  unit: string;
  availableQuantity: number;
  costPerUnit: number;
  hectaresCoveredPerUnit: number;
  mitigationWeight: number; // 0.1 - 1.0 effectiveness factor
}

export interface AllocationLineItem {
  villageId: string;
  villageName: string;
  resourceId: string;
  resourceType: string;
  unitsAllocated: number;
  costIncurred: number;
  protectedAreaHa: number;
  priorityScore: number;
}

export interface ResourceOptimizationResult {
  algorithmName: string;
  isSimulated: true;
  objectiveFunction: string;
  constraints: string[];
  assumptions: string[];
  totalBudgetLimit: number;
  totalAllocatedCost: number;
  totalProtectedAreaHa: number;
  totalAtRiskAreaHa: number;
  coveragePct: number;
  allocations: AllocationLineItem[];
  villagePriorityRanking: Array<{
    villageId: string;
    villageName: string;
    riskScore: number;
    cropAreaHa: number;
    allocatedUnits: number;
    protectedAreaHa: number;
  }>;
}

/**
 * Deterministic Constrained Resource Allocation Solver
 * Objective: Maximize risk-weighted protected crop hectares:
 *   Max sum_v sum_r (riskScore_v / 100) * coveragePerUnit_r * mitigationWeight_r * x_{v,r}
 * Subject to:
 *   1. sum_v x_{v,r} <= availableQuantity_r  (Supply capacity per resource)
 *   2. sum_{v,r} costPerUnit_r * x_{v,r} <= budgetLimit  (District emergency budget)
 *   3. sum_r coveragePerUnit_r * x_{v,r} <= cropAreaHa_v (Do not over-allocate beyond village crop area)
 *   4. x_{v,r} >= 0, integer units
 */
export function optimizeDistrictResources(
  villages: VillageExposureItem[],
  resources: ResourceSupplyItem[],
  budgetLimit: number
): ResourceOptimizationResult {
  const sortedVillages = [...villages].sort(
    (a, b) => b.riskScore * b.cropAreaHa - a.riskScore * a.cropAreaHa
  );

  const remainingSupply = new Map<string, number>();
  for (const r of resources) {
    remainingSupply.set(r.id, Math.max(0, Math.floor(r.availableQuantity)));
  }

  const villageRemainingHa = new Map<string, number>();
  for (const v of sortedVillages) {
    villageRemainingHa.set(v.id, Math.max(0, v.cropAreaHa));
  }

  // Build candidate (village, resource) pairs ranked by marginal risk-weighted hectares per rupee
  const candidates: Array<{
    village: VillageExposureItem;
    resource: ResourceSupplyItem;
    efficiencyPerRupee: number;
    priorityScore: number;
  }> = [];

  for (const v of sortedVillages) {
    for (const r of resources) {
      if (r.costPerUnit <= 0 || r.hectaresCoveredPerUnit <= 0) continue;
      const riskWeight = Math.max(0.1, v.riskScore / 100);
      const priorityScore = riskWeight * r.hectaresCoveredPerUnit * r.mitigationWeight;
      const efficiencyPerRupee = priorityScore / r.costPerUnit;
      candidates.push({ village: v, resource: r, efficiencyPerRupee, priorityScore });
    }
  }

  candidates.sort((a, b) => b.efficiencyPerRupee - a.efficiencyPerRupee);

  let remainingBudget = Math.max(0, budgetLimit);
  const allocations: AllocationLineItem[] = [];

  for (const cand of candidates) {
    const availUnits = remainingSupply.get(cand.resource.id) ?? 0;
    const remHa = villageRemainingHa.get(cand.village.id) ?? 0;
    if (availUnits <= 0 || remHa <= 0 || remainingBudget < cand.resource.costPerUnit) {
      continue;
    }

    const maxByBudget = Math.floor(remainingBudget / cand.resource.costPerUnit);
    const maxByArea = Math.ceil(remHa / cand.resource.hectaresCoveredPerUnit);
    const units = Math.min(availUnits, maxByBudget, maxByArea);

    if (units <= 0) continue;

    const costIncurred = units * cand.resource.costPerUnit;
    const protectedHa = Math.min(remHa, Number((units * cand.resource.hectaresCoveredPerUnit).toFixed(2)));

    remainingSupply.set(cand.resource.id, availUnits - units);
    villageRemainingHa.set(cand.village.id, Math.max(0, Number((remHa - protectedHa).toFixed(2))));
    remainingBudget -= costIncurred;

    allocations.push({
      villageId: cand.village.id,
      villageName: cand.village.villageName,
      resourceId: cand.resource.id,
      resourceType: cand.resource.resourceType,
      unitsAllocated: units,
      costIncurred,
      protectedAreaHa: protectedHa,
      priorityScore: Number(cand.priorityScore.toFixed(3)),
    });
  }

  const totalAllocatedCost = allocations.reduce((s, a) => s + a.costIncurred, 0);
  const totalProtectedAreaHa = Number(
    allocations.reduce((s, a) => s + a.protectedAreaHa, 0).toFixed(2)
  );
  const totalAtRiskAreaHa = Number(
    villages.reduce((s, v) => s + v.cropAreaHa, 0).toFixed(2)
  );
  const coveragePct =
    totalAtRiskAreaHa > 0
      ? Number(((totalProtectedAreaHa / totalAtRiskAreaHa) * 100).toFixed(1))
      : 0;

  const villagePriorityRanking = sortedVillages.map((v) => {
    const vAllocs = allocations.filter((a) => a.villageId === v.id);
    return {
      villageId: v.id,
      villageName: v.villageName,
      riskScore: v.riskScore,
      cropAreaHa: v.cropAreaHa,
      allocatedUnits: vAllocs.reduce((s, a) => s + a.unitsAllocated, 0),
      protectedAreaHa: Number(vAllocs.reduce((s, a) => s + a.protectedAreaHa, 0).toFixed(2)),
    };
  });

  return {
    algorithmName: 'Deterministic Marginal-Benefit Knapsack Solver v1.0',
    isSimulated: true,
    objectiveFunction:
      'Maximize Σ (village_risk_weight × hectares_covered_per_unit × mitigation_weight × allocated_units)',
    constraints: [
      'Resource units allocated cannot exceed district inventory stock',
      `Total procurement & deployment cost ≤ ₹${budgetLimit.toLocaleString('en-IN')} budget cap`,
      'Allocated coverage per village is capped at total exposed crop hectares',
      'Integer unit allocations only (no fractional pumps or kits)',
    ],
    assumptions: [
      'Simulated village exposure scores and district stock counts are used for planning.',
      'Uniform per-unit hectare coverage assumed within each resource category.',
      'Deterministic greedy marginal-benefit solver provides reproducible priority dispatch, not a substitute for field verification.',
    ],
    totalBudgetLimit: budgetLimit,
    totalAllocatedCost,
    totalProtectedAreaHa,
    totalAtRiskAreaHa,
    coveragePct,
    allocations,
    villagePriorityRanking,
  };
}
