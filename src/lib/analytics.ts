import {
  DashboardFilters,
  DatasetSummary,
  EmployeeRecord,
  WorkforcePrediction,
} from '../types/workforce';
import { daysBetweenIso } from './csvParser';

export function filterRecords(
  records: EmployeeRecord[],
  filters: DashboardFilters
): EmployeeRecord[] {
  return records.filter((r) => {
    if (filters.department !== 'All' && r.Department !== filters.department)
      return false;
    if (filters.jobRole !== 'All' && r.Job_Role !== filters.jobRole)
      return false;
    if (filters.workLocation !== 'All' && r.Work_Location !== filters.workLocation)
      return false;
    if (filters.shiftPattern !== 'All' && r.Shift_Pattern !== filters.shiftPattern)
      return false;
    return true;
  });
}

export function avgNumeric(
  records: EmployeeRecord[],
  getter: (r: EmployeeRecord) => number | null
): number {
  const vals = records
    .map(getter)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  if (vals.length === 0) return 0;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

export function pearsonCorrelation(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return 0;
  let sx = 0,
    sy = 0,
    sxx = 0,
    syy = 0,
    sxy = 0;
  for (let i = 0; i < n; i++) {
    sx += xs[i];
    sy += ys[i];
    sxx += xs[i] * xs[i];
    syy += ys[i] * ys[i];
    sxy += xs[i] * ys[i];
  }
  const num = n * sxy - sx * sy;
  const den = Math.sqrt((n * sxx - sx * sx) * (n * syy - sy * sy));
  return den > 1e-12 ? num / den : 0;
}

export interface DashboardAnalytics {
  totalActiveEmployees: number;
  recentExitsCount: number;
  recentExitsList: EmployeeRecord[];
  eligibleHistoricalCount: number;
  historicalAttritionCount: number;
  historicalAttritionRatePct: number;
  avgSatisfaction: number;
  avgOvertimeHours: number;
  expectedDepartures90: number;
  expectedDepartures90Ci: [number, number];
  estimatedReplacementCostCad: number;
  estimatedReplacementCostCi: [number, number];
  historicalTrends: Array<{
    snapshotMonth: string;
    observedCount: number;
    resignedCount: number;
    attritionRatePct: number;
  }>;
  departmentAttrition: Array<{
    department: string;
    historicalCount: number;
    resignedCount: number;
    attritionRatePct: number;
    currentCount: number;
  }>;
  satisfactionVsAttrition: Array<{
    score: number;
    label: string;
    total: number;
    resigned: number;
    attritionRatePct: number;
  }>;
  overtimeWorkloadMatrix: Array<{
    overtimeBand: string;
    workloadScore: number;
    count: number;
    resigned: number;
    attritionRatePct: number;
  }>;
  retentionFactors: Array<{
    factor: string;
    avgStayed: number;
    avgResigned: number;
    correlation: number;
    unit: string;
  }>;
  workforceDistribution: Array<{
    department: string;
    headcount: number;
    sharePct: number;
    avgSalaryCad: number;
    avgOvertime: number;
  }>;
  correlationMatrix: {
    labels: string[];
    z: number[][];
  };
}

export function computeDashboardAnalytics(
  dataset: DatasetSummary,
  filters: DashboardFilters,
  currentPredictions: WorkforcePrediction[]
): DashboardAnalytics {
  const filteredCurrent = filterRecords(dataset.current, filters);
  const filteredHistorical = filterRecords(dataset.historical, filters);
  const filteredRecentExits = filterRecords(dataset.recentExits, filters);

  const eligibleHist = filteredHistorical.filter((r) => {
    const days = daysBetweenIso(r.Snapshot_Date, dataset.referenceDate);
    return (
      days !== null &&
      days >= 90 &&
      (r.Attrition_Within_90_Days === 0 || r.Attrition_Within_90_Days === 1)
    );
  });

  const histResigned = eligibleHist.filter(
    (r) => r.Attrition_Within_90_Days === 1
  ).length;
  const histRatePct =
    eligibleHist.length > 0 ? (histResigned / eligibleHist.length) * 100 : 0;

  const filteredIds = new Set(filteredCurrent.map((c) => c.Employee_ID));
  const matchedPreds = currentPredictions.filter((p) =>
    filteredIds.has(p.employeeId)
  );

  let exp90 = 0;
  let expCost = 0;
  let binVar = 0;
  let costBinVar = 0;
  let paramSeSum = 0;
  let costParamSeSum = 0;

  for (const p of matchedPreds) {
    exp90 += p.p90.probability;
    expCost += p.p90.probability * p.replacementCostCad;
    binVar += p.p90.probability * (1 - p.p90.probability);
    costBinVar +=
      p.p90.probability * (1 - p.p90.probability) * p.replacementCostCad ** 2;
    paramSeSum += p.p90.standardError;
    costParamSeSum += p.p90.standardError * p.replacementCostCad;
  }

  const depSe = Math.sqrt(binVar + (paramSeSum * 0.65) ** 2);
  const costSe = Math.sqrt(costBinVar + (costParamSeSum * 0.65) ** 2);

  // 1. Historical trends grouped by Snapshot_Date (chronological snapshot cohorts)
  const trendMap = new Map<string, { total: number; resigned: number }>();
  for (const r of eligibleHist) {
    const key = r.Snapshot_Date.slice(0, 7); // YYYY-MM
    const prev = trendMap.get(key) || { total: 0, resigned: 0 };
    prev.total += 1;
    if (r.Attrition_Within_90_Days === 1) prev.resigned += 1;
    trendMap.set(key, prev);
  }
  const historicalTrends = Array.from(trendMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([snapshotMonth, stats]) => ({
      snapshotMonth,
      observedCount: stats.total,
      resignedCount: stats.resigned,
      attritionRatePct:
        stats.total > 0 ? (stats.resigned / stats.total) * 100 : 0,
    }));

  // 2. Attrition rate by department
  const deptHistMap = new Map<string, { total: number; resigned: number }>();
  for (const r of eligibleHist) {
    const prev = deptHistMap.get(r.Department) || { total: 0, resigned: 0 };
    prev.total += 1;
    if (r.Attrition_Within_90_Days === 1) prev.resigned += 1;
    deptHistMap.set(r.Department, prev);
  }
  const deptCurrMap = new Map<string, number>();
  for (const r of filteredCurrent) {
    deptCurrMap.set(r.Department, (deptCurrMap.get(r.Department) || 0) + 1);
  }
  const allDepts = Array.from(
    new Set([...deptHistMap.keys(), ...deptCurrMap.keys()])
  );
  const departmentAttrition = allDepts
    .map((dept) => {
      const h = deptHistMap.get(dept) || { total: 0, resigned: 0 };
      return {
        department: dept,
        historicalCount: h.total,
        resignedCount: h.resigned,
        attritionRatePct: h.total > 0 ? (h.resigned / h.total) * 100 : 0,
        currentCount: deptCurrMap.get(dept) || 0,
      };
    })
    .sort((a, b) => b.attritionRatePct - a.attritionRatePct);

  // 3. Job satisfaction (1..5) vs historical attrition
  const satLabels: Record<number, string> = {
    1: '1 · Very Low',
    2: '2 · Low',
    3: '3 · Neutral',
    4: '4 · High',
    5: '5 · Very High',
  };
  const satisfactionVsAttrition = [1, 2, 3, 4, 5].map((score) => {
    const subset = eligibleHist.filter(
      (r) => Math.round(r.Job_Satisfaction_Score ?? 0) === score
    );
    const resigned = subset.filter(
      (r) => r.Attrition_Within_90_Days === 1
    ).length;
    return {
      score,
      label: satLabels[score],
      total: subset.length,
      resigned,
      attritionRatePct: subset.length > 0 ? (resigned / subset.length) * 100 : 0,
    };
  });

  // 4. Overtime & Workload analysis matrix
  const overtimeBands = [
    { label: '0–10 hrs', min: 0, max: 10 },
    { label: '11–20 hrs', min: 11, max: 20 },
    { label: '21–30 hrs', min: 21, max: 999 },
  ];
  const overtimeWorkloadMatrix: DashboardAnalytics['overtimeWorkloadMatrix'] =
    [];
  for (const band of overtimeBands) {
    for (let wl = 1; wl <= 5; wl++) {
      const subset = eligibleHist.filter(
        (r) =>
          (r.Overtime_Hours_Last_30_Days ?? -1) >= band.min &&
          (r.Overtime_Hours_Last_30_Days ?? -1) <= band.max &&
          Math.round(r.Workload_Score ?? 0) === wl
      );
      const resigned = subset.filter(
        (r) => r.Attrition_Within_90_Days === 1
      ).length;
      overtimeWorkloadMatrix.push({
        overtimeBand: band.label,
        workloadScore: wl,
        count: subset.length,
        resigned,
        attritionRatePct:
          subset.length > 0 ? (resigned / subset.length) * 100 : 0,
      });
    }
  }

  // 5. Retention factors (comparison of stayed vs resigned + correlation)
  const stayed = eligibleHist.filter((r) => r.Attrition_Within_90_Days === 0);
  const left = eligibleHist.filter((r) => r.Attrition_Within_90_Days === 1);
  const factorDefs: Array<{
    name: string;
    unit: string;
    get: (r: EmployeeRecord) => number | null;
  }> = [
    { name: 'Job Satisfaction (1–5)', unit: '/5', get: (r) => r.Job_Satisfaction_Score },
    { name: 'Engagement Score (0–100)', unit: '/100', get: (r) => r.Engagement_Score },
    { name: 'Manager Support (1–5)', unit: '/5', get: (r) => r.Manager_Support_Score },
    { name: 'Work-Life Balance (1–5)', unit: '/5', get: (r) => r.Work_Life_Balance_Score },
    { name: 'Monthly Overtime (hrs)', unit: 'hrs', get: (r) => r.Overtime_Hours_Last_30_Days },
    { name: 'Workload Score (1–5)', unit: '/5', get: (r) => r.Workload_Score },
    { name: 'Training Hours (90d)', unit: 'hrs', get: (r) => r.Training_Hours_Last_90_Days },
  ];

  const retentionFactors = factorDefs.map((f) => {
    const pairs = eligibleHist
      .map((r) => ({ x: f.get(r), y: r.Attrition_Within_90_Days }))
      .filter(
        (p): p is { x: number; y: number } => p.x !== null && p.y !== null
      );
    return {
      factor: f.name,
      avgStayed: avgNumeric(stayed, f.get),
      avgResigned: avgNumeric(left, f.get),
      correlation: pearsonCorrelation(
        pairs.map((p) => p.x),
        pairs.map((p) => p.y)
      ),
      unit: f.unit,
    };
  });

  // 6. Current departmental workforce distribution
  const currByDept = new Map<string, EmployeeRecord[]>();
  for (const r of filteredCurrent) {
    if (!currByDept.has(r.Department)) currByDept.set(r.Department, []);
    currByDept.get(r.Department)!.push(r);
  }
  const totalCurr = Math.max(1, filteredCurrent.length);
  const workforceDistribution = Array.from(currByDept.entries())
    .map(([dept, list]) => ({
      department: dept,
      headcount: list.length,
      sharePct: (list.length / totalCurr) * 100,
      avgSalaryCad: avgNumeric(list, (r) => r.Annual_Salary_CAD),
      avgOvertime: avgNumeric(list, (r) => r.Overtime_Hours_Last_30_Days),
    }))
    .sort((a, b) => b.headcount - a.headcount);

  // 7. Correlation heat map across key workforce variables and historical attrition
  const corrVars: Array<{
    label: string;
    get: (r: EmployeeRecord) => number | null;
  }> = [
    { label: 'Attrition (90d)', get: (r) => r.Attrition_Within_90_Days },
    { label: 'Overtime (30d)', get: (r) => r.Overtime_Hours_Last_30_Days },
    { label: 'Workload', get: (r) => r.Workload_Score },
    { label: 'Satisfaction', get: (r) => r.Job_Satisfaction_Score },
    { label: 'Engagement', get: (r) => r.Engagement_Score },
    { label: 'Mgr Support', get: (r) => r.Manager_Support_Score },
    { label: 'Work-Life Bal.', get: (r) => r.Work_Life_Balance_Score },
    { label: 'Salary (CAD)', get: (r) => r.Annual_Salary_CAD },
    { label: 'Tenure (Mos)', get: (r) => r.Tenure_Months },
  ];

  const corrZ: number[][] = corrVars.map((v1) =>
    corrVars.map((v2) => {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const r of eligibleHist) {
        const a = v1.get(r);
        const b = v2.get(r);
        if (a !== null && b !== null && Number.isFinite(a) && Number.isFinite(b)) {
          xs.push(a);
          ys.push(b);
        }
      }
      return Number(pearsonCorrelation(xs, ys).toFixed(3));
    })
  );

  return {
    totalActiveEmployees: filteredCurrent.length,
    recentExitsCount: filteredRecentExits.length,
    recentExitsList: filteredRecentExits,
    eligibleHistoricalCount: eligibleHist.length,
    historicalAttritionCount: histResigned,
    historicalAttritionRatePct: histRatePct,
    avgSatisfaction: avgNumeric(filteredCurrent, (r) => r.Job_Satisfaction_Score),
    avgOvertimeHours: avgNumeric(
      filteredCurrent,
      (r) => r.Overtime_Hours_Last_30_Days
    ),
    expectedDepartures90: exp90,
    expectedDepartures90Ci: [
      Math.max(0, exp90 - 1.96 * depSe),
      Math.min(filteredCurrent.length, exp90 + 1.96 * depSe),
    ],
    estimatedReplacementCostCad: expCost,
    estimatedReplacementCostCi: [
      Math.max(0, expCost - 1.96 * costSe),
      expCost + 1.96 * costSe,
    ],
    historicalTrends,
    departmentAttrition,
    satisfactionVsAttrition,
    overtimeWorkloadMatrix,
    retentionFactors,
    workforceDistribution,
    correlationMatrix: {
      labels: corrVars.map((v) => v.label),
      z: corrZ,
    },
  };
}
