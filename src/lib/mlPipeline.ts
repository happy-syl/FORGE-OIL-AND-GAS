import {
  DatasetSummary,
  DepartmentForecast,
  EmployeeRecord,
  FeatureImportanceItem,
  HorizonAggregateForecast,
  HorizonPrediction,
  ModelMetrics,
  ProfileFactorImpact,
  SimulatorPredictionResult,
  SimulatorProfile,
  WhatIfAdjustments,
  WorkforcePrediction,
} from '../types/workforce';
import { daysBetweenIso } from './csvParser';

// Strictly exclude identifiers, dates, status, outcomes, cost leakage, and protected attributes.
const NUMERIC_FEATURES = [
  'Tenure_Months',
  'Annual_Salary_CAD',
  'Overtime_Hours_Last_30_Days',
  'Workload_Score',
  'Job_Satisfaction_Score',
  'Work_Life_Balance_Score',
  'Manager_Support_Score',
  'Engagement_Score',
  'Performance_Rating',
  'Training_Hours_Last_90_Days',
  'Absence_Days_Last_90_Days',
  'Months_Since_Last_Promotion',
] as const;

type NumericFeatureKey = (typeof NUMERIC_FEATURES)[number];

const CATEGORICAL_FEATURES = [
  'Department',
  'Job_Role',
  'Work_Location',
  'Work_Arrangement',
  'Shift_Pattern',
  'Employment_Type',
] as const;

type CategoricalFeatureKey = (typeof CATEGORICAL_FEATURES)[number];

export const FEATURE_LABELS: Record<string, string> = {
  Tenure_Months: 'Tenure (Months)',
  Annual_Salary_CAD: 'Annual Salary (CAD)',
  Overtime_Hours_Last_30_Days: 'Monthly Overtime Hours',
  Workload_Score: 'Workload Score',
  Job_Satisfaction_Score: 'Job Satisfaction Score',
  Work_Life_Balance_Score: 'Work-Life Balance Score',
  Manager_Support_Score: 'Manager Support Score',
  Engagement_Score: 'Engagement Score',
  Performance_Rating: 'Performance Rating',
  Training_Hours_Last_90_Days: 'Training Hours (90d)',
  Absence_Days_Last_90_Days: 'Absence Days (90d)',
  Months_Since_Last_Promotion: 'Months Since Promotion',
  Department: 'Department',
  Job_Role: 'Job Role',
  Work_Location: 'Work Location',
  Work_Arrangement: 'Work Arrangement',
  Shift_Pattern: 'Shift Pattern',
  Employment_Type: 'Employment Type',
};

interface PreprocessParams {
  medians: Record<NumericFeatureKey, number>;
  means: Record<NumericFeatureKey, number>;
  stds: Record<NumericFeatureKey, number>;
  catModes: Record<CategoricalFeatureKey, string>;
  catLevels: Record<CategoricalFeatureKey, string[]>;
  featureNames: string[];
  featureDisplayLabels: string[];
}

interface LogisticModel {
  horizonDays: 30 | 60 | 90;
  supported: boolean;
  unsupportedReason?: string;
  weights: number[]; // index 0 is intercept, 1..p are features
  covMatrix: number[][]; // (p+1) x (p+1) inverse Hessian for uncertainty
  preprocess: PreprocessParams;
  metrics: ModelMetrics;
  featureImportances: FeatureImportanceItem[];
}

export interface TrainedAttritionSuite {
  model30: LogisticModel;
  model60: LogisticModel;
  model90: LogisticModel;
  eligibleHistoricalCount90: number;
  eligibleHistoricalCount60: number;
  eligibleHistoricalCount30: number;
}

function sigmoid(z: number): number {
  if (z >= 35) return 0.999999999999999;
  if (z <= -35) return 1e-15;
  return 1 / (1 + Math.exp(-z));
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function computeMode(values: string[]): string {
  if (values.length === 0) return '';
  const counts = new Map<string, number>();
  for (const v of values) {
    counts.set(v, (counts.get(v) || 0) + 1);
  }
  let best = values[0];
  let maxC = -1;
  for (const [k, c] of counts.entries()) {
    if (c > maxC) {
      maxC = c;
      best = k;
    }
  }
  return best;
}

function fitPreprocessor(trainRows: EmployeeRecord[]): PreprocessParams {
  const medians = {} as Record<NumericFeatureKey, number>;
  const means = {} as Record<NumericFeatureKey, number>;
  const stds = {} as Record<NumericFeatureKey, number>;

  for (const key of NUMERIC_FEATURES) {
    const valid = trainRows
      .map((r) => r[key])
      .filter((v): v is number => v !== null && Number.isFinite(v));
    const med = computeMedian(valid);
    medians[key] = med;

    const imputed = trainRows.map((r) => {
      const val = r[key];
      return val !== null && Number.isFinite(val) ? val : med;
    });
    const mean = imputed.reduce((a, b) => a + b, 0) / Math.max(1, imputed.length);
    const variance =
      imputed.reduce((a, b) => a + (b - mean) ** 2, 0) /
      Math.max(1, imputed.length);
    means[key] = mean;
    stds[key] = Math.sqrt(variance) > 1e-9 ? Math.sqrt(variance) : 1;
  }

  const catModes = {} as Record<CategoricalFeatureKey, string>;
  const catLevels = {} as Record<CategoricalFeatureKey, string[]>;

  for (const key of CATEGORICAL_FEATURES) {
    const valid = trainRows.map((r) => r[key]).filter((v) => Boolean(v));
    const mode = computeMode(valid);
    catModes[key] = mode;
    const unique = Array.from(new Set(valid)).sort();
    // Only one-hot encode if there are >= 2 distinct categories; skip single-value constants
    catLevels[key] = unique.length >= 2 ? unique.slice(1) : [];
  }

  const featureNames: string[] = [];
  const featureDisplayLabels: string[] = [];
  for (const key of NUMERIC_FEATURES) {
    featureNames.push(key);
    featureDisplayLabels.push(FEATURE_LABELS[key] || key);
  }
  for (const key of CATEGORICAL_FEATURES) {
    for (const level of catLevels[key]) {
      featureNames.push(`${key}=${level}`);
      featureDisplayLabels.push(`${FEATURE_LABELS[key] || key}: ${level}`);
    }
  }

  return {
    medians,
    means,
    stds,
    catModes,
    catLevels,
    featureNames,
    featureDisplayLabels,
  };
}

function transformRecord(
  record: Pick<EmployeeRecord, NumericFeatureKey | CategoricalFeatureKey>,
  prep: PreprocessParams
): number[] {
  const vec: number[] = [1]; // intercept term

  for (const key of NUMERIC_FEATURES) {
    const raw = record[key];
    const imputed =
      raw !== null && raw !== undefined && Number.isFinite(raw)
        ? raw
        : prep.medians[key];
    vec.push((imputed - prep.means[key]) / prep.stds[key]);
  }

  for (const key of CATEGORICAL_FEATURES) {
    const raw = record[key] || prep.catModes[key];
    for (const level of prep.catLevels[key]) {
      vec.push(raw === level ? 1 : 0);
    }
  }

  return vec;
}

function invertSymmetricMatrix(matrix: number[][]): number[][] {
  const n = matrix.length;
  const aug = matrix.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);

  for (let i = 0; i < n; i++) {
    let maxRow = i;
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(aug[k][i]) > Math.abs(aug[maxRow][i])) {
        maxRow = k;
      }
    }
    const tmp = aug[i];
    aug[i] = aug[maxRow];
    aug[maxRow] = tmp;

    const pivot = Math.abs(aug[i][i]) < 1e-10 ? 1e-10 : aug[i][i];
    for (let j = i; j < 2 * n; j++) {
      aug[i][j] /= pivot;
    }

    for (let k = 0; k < n; k++) {
      if (k === i) continue;
      const factor = aug[k][i];
      for (let j = i; j < 2 * n; j++) {
        aug[k][j] -= factor * aug[i][j];
      }
    }
  }

  return aug.map((row) => row.slice(n));
}

function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const aug = A.map((row, i) => [...row, b[i]]);

  for (let i = 0; i < n; i++) {
    let maxRow = i;
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(aug[k][i]) > Math.abs(aug[maxRow][i])) {
        maxRow = k;
      }
    }
    const tmp = aug[i];
    aug[i] = aug[maxRow];
    aug[maxRow] = tmp;

    const pivot = Math.abs(aug[i][i]) < 1e-10 ? 1e-10 : aug[i][i];
    for (let j = i; j <= n; j++) {
      aug[i][j] /= pivot;
    }

    for (let k = 0; k < n; k++) {
      if (k === i) continue;
      const factor = aug[k][i];
      for (let j = i; j <= n; j++) {
        aug[k][j] -= factor * aug[i][j];
      }
    }
  }

  return aug.map((row) => row[n]);
}

function fitLogisticRegressionIRLS(
  X: number[][],
  y: number[],
  lambda = 4.0
): { weights: number[]; covMatrix: number[][] } {
  const n = X.length;
  const d = X[0].length;
  const w = new Array<number>(d).fill(0);

  // Initialize intercept at empirical log-odds
  const posRate = Math.min(
    0.98,
    Math.max(0.02, y.reduce((a, b) => a + b, 0) / Math.max(1, n))
  );
  w[0] = Math.log(posRate / (1 - posRate));

  const maxIter = 25;
  let finalHessian: number[][] = Array.from({ length: d }, () =>
    new Array<number>(d).fill(0)
  );

  for (let iter = 0; iter < maxIter; iter++) {
    const grad = new Array<number>(d).fill(0);
    const hessian = Array.from({ length: d }, () =>
      new Array<number>(d).fill(0)
    );

    for (let i = 0; i < n; i++) {
      const xi = X[i];
      let z = 0;
      for (let j = 0; j < d; j++) z += w[j] * xi[j];
      const p = sigmoid(z);
      const err = p - y[i];
      const weight = Math.max(1e-6, p * (1 - p));

      for (let j = 0; j < d; j++) {
        grad[j] += err * xi[j];
        const xij = xi[j];
        if (xij === 0) continue;
        for (let k = j; k < d; k++) {
          if (xi[k] !== 0) {
            hessian[j][k] += weight * xij * xi[k];
          }
        }
      }
    }

    // Symmetrize and add L2 ridge penalty (do not penalize intercept w[0], only tiny ridge for stability)
    for (let j = 0; j < d; j++) {
      for (let k = 0; k < j; k++) {
        hessian[j][k] = hessian[k][j];
      }
      const reg = j === 0 ? 1e-4 : lambda;
      grad[j] += reg * w[j];
      hessian[j][j] += reg;
    }

    finalHessian = hessian;
    const step = solveLinearSystem(hessian, grad);
    let maxDelta = 0;
    for (let j = 0; j < d; j++) {
      w[j] -= step[j];
      maxDelta = Math.max(maxDelta, Math.abs(step[j]));
    }
    if (maxDelta < 1e-6) break;
  }

  const covMatrix = invertSymmetricMatrix(finalHessian);
  return { weights: w, covMatrix };
}

function computeRocAuc(probs: number[], labels: number[]): number {
  const pairs = probs
    .map((p, idx) => ({ p, y: labels[idx] }))
    .sort((a, b) => b.p - a.p);

  const totalPos = labels.filter((l) => l === 1).length;
  const totalNeg = labels.length - totalPos;
  if (totalPos === 0 || totalNeg === 0) return 0.5;

  let tp = 0;
  let fp = 0;
  let prevTpr = 0;
  let prevFpr = 0;
  let auc = 0;

  for (let i = 0; i < pairs.length; i++) {
    if (pairs[i].y === 1) tp++;
    else fp++;

    const isLastOrChanged =
      i === pairs.length - 1 || pairs[i + 1].p !== pairs[i].p;
    if (isLastOrChanged) {
      const tpr = tp / totalPos;
      const fpr = fp / totalNeg;
      auc += ((fpr - prevFpr) * (tpr + prevTpr)) / 2;
      prevTpr = tpr;
      prevFpr = fpr;
    }
  }
  return auc;
}

function evaluateBinaryModel(
  probs: number[],
  labels: number[],
  horizonDays: 30 | 60 | 90,
  trainRows: EmployeeRecord[],
  testRows: EmployeeRecord[],
  trainLabels: number[]
): ModelMetrics {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  let brierSum = 0;

  for (let i = 0; i < probs.length; i++) {
    const p = probs[i];
    const y = labels[i];
    brierSum += (p - y) ** 2;
    const pred = p >= 0.5 ? 1 : 0;
    if (pred === 1 && y === 1) tp++;
    else if (pred === 1 && y === 0) fp++;
    else if (pred === 0 && y === 0) tn++;
    else fn++;
  }

  const total = Math.max(1, labels.length);
  const accuracy = (tp + tn) / total;
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 =
    precision + recall > 0
      ? (2 * precision * recall) / (precision + recall)
      : 0;
  const rocAuc = computeRocAuc(probs, labels);
  const brierScore = brierSum / total;

  return {
    horizonDays,
    supported: true,
    trainCount: trainRows.length,
    testCount: testRows.length,
    trainPositiveRate:
      trainLabels.reduce((a, b) => a + b, 0) / Math.max(1, trainLabels.length),
    testPositiveRate:
      labels.reduce((a, b) => a + b, 0) / Math.max(1, labels.length),
    trainDateRange: [
      trainRows[0]?.Snapshot_Date || '',
      trainRows[trainRows.length - 1]?.Snapshot_Date || '',
    ],
    testDateRange: [
      testRows[0]?.Snapshot_Date || '',
      testRows[testRows.length - 1]?.Snapshot_Date || '',
    ],
    accuracy,
    precision,
    recall,
    f1,
    rocAuc,
    brierScore,
    confusionMatrix: { tp, fp, tn, fn },
  };
}

function buildUnsupportedModel(
  horizonDays: 30 | 60 | 90,
  reason: string,
  fallbackPreprocess: PreprocessParams
): LogisticModel {
  return {
    horizonDays,
    supported: false,
    unsupportedReason: reason,
    weights: [0],
    covMatrix: [[0]],
    preprocess: fallbackPreprocess,
    metrics: {
      horizonDays,
      supported: false,
      unsupportedReason: reason,
      trainCount: 0,
      testCount: 0,
      trainPositiveRate: 0,
      testPositiveRate: 0,
      trainDateRange: ['', ''],
      testDateRange: ['', ''],
      accuracy: 0,
      precision: 0,
      recall: 0,
      f1: 0,
      rocAuc: 0,
      brierScore: 0,
      confusionMatrix: { tp: 0, fp: 0, tn: 0, fn: 0 },
    },
    featureImportances: [],
  };
}

function trainHorizonModel(
  historical: EmployeeRecord[],
  referenceDate: string,
  horizonDays: 30 | 60 | 90
): { model: LogisticModel; eligibleCount: number } {
  const eligible: Array<{ record: EmployeeRecord; label: number }> = [];

  for (const r of historical) {
    const followUpDays = daysBetweenIso(r.Snapshot_Date, referenceDate);
    if (followUpDays === null || followUpDays < horizonDays) continue;

    if (horizonDays === 90) {
      if (r.Attrition_Within_90_Days === 0 || r.Attrition_Within_90_Days === 1) {
        eligible.push({ record: r, label: r.Attrition_Within_90_Days });
      }
    } else {
      if (r.Attrition_Within_90_Days === 0) {
        eligible.push({ record: r, label: 0 });
      } else if (r.Attrition_Within_90_Days === 1) {
        if (!r.Exit_Date) {
          // Cannot reliably determine 30d/60d label if Exit_Date is missing on resigned record
          continue;
        }
        const exitDays = daysBetweenIso(r.Snapshot_Date, r.Exit_Date);
        if (exitDays === null || exitDays < 0) continue;
        eligible.push({ record: r, label: exitDays <= horizonDays ? 1 : 0 });
      }
    }
  }

  // Chronological sorting by Snapshot_Date, then Employee_ID
  eligible.sort((a, b) => {
    const cmp = a.record.Snapshot_Date.localeCompare(b.record.Snapshot_Date);
    return cmp !== 0
      ? cmp
      : a.record.Employee_ID.localeCompare(b.record.Employee_ID);
  });

  if (eligible.length < 40) {
    const prep = fitPreprocessor(historical);
    return {
      model: buildUnsupportedModel(
        horizonDays,
        `Only ${eligible.length} eligible records have complete ${horizonDays}-day follow-up.`,
        prep
      ),
      eligibleCount: eligible.length,
    };
  }

  const splitIdx = Math.floor(eligible.length * 0.8);
  const trainSet = eligible.slice(0, splitIdx);
  const testSet = eligible.slice(splitIdx);

  const trainPos = trainSet.filter((x) => x.label === 1).length;
  const testPos = testSet.filter((x) => x.label === 1).length;

  if (trainPos < 8 || testPos < 3) {
    const prep = fitPreprocessor(trainSet.map((x) => x.record));
    return {
      model: buildUnsupportedModel(
        horizonDays,
        `Insufficient positive exit events in chronological split (train: ${trainPos}, test: ${testPos}) for reliable ${horizonDays}-day calibration.`,
        prep
      ),
      eligibleCount: eligible.length,
    };
  }

  // Fit preprocessing strictly on training data
  const trainRows = trainSet.map((x) => x.record);
  const testRows = testSet.map((x) => x.record);
  const preprocess = fitPreprocessor(trainRows);

  const XTrain = trainRows.map((r) => transformRecord(r, preprocess));
  const yTrain = trainSet.map((x) => x.label);

  const { weights, covMatrix } = fitLogisticRegressionIRLS(XTrain, yTrain, 4.0);

  const XTest = testRows.map((r) => transformRecord(r, preprocess));
  const yTest = testSet.map((x) => x.label);
  const testProbs = XTest.map((x) => {
    let z = 0;
    for (let j = 0; j < weights.length; j++) z += weights[j] * x[j];
    return sigmoid(z);
  });

  const metrics = evaluateBinaryModel(
    testProbs,
    yTest,
    horizonDays,
    trainRows,
    testRows,
    yTrain
  );

  const featureImportances: FeatureImportanceItem[] = preprocess.featureNames
    .map((fname, idx) => {
      const coef = weights[idx + 1];
      return {
        feature: fname,
        label: preprocess.featureDisplayLabels[idx],
        coefficient: coef,
        absCoefficient: Math.abs(coef),
        oddsRatio: Math.exp(coef),
        direction: (coef >= 0
          ? 'increases_risk'
          : 'reduces_risk') as 'increases_risk' | 'reduces_risk',
      };
    })
    .sort((a, b) => b.absCoefficient - a.absCoefficient);

  return {
    model: {
      horizonDays,
      supported: true,
      weights,
      covMatrix,
      preprocess,
      metrics,
      featureImportances,
    },
    eligibleCount: eligible.length,
  };
}

export function trainAttritionSuite(dataset: DatasetSummary): TrainedAttritionSuite {
  const res90 = trainHorizonModel(dataset.historical, dataset.referenceDate, 90);
  const res60 = trainHorizonModel(dataset.historical, dataset.referenceDate, 60);
  const res30 = trainHorizonModel(dataset.historical, dataset.referenceDate, 30);

  return {
    model30: res30.model,
    model60: res60.model,
    model90: res90.model,
    eligibleHistoricalCount90: res90.eligibleCount,
    eligibleHistoricalCount60: res60.eligibleCount,
    eligibleHistoricalCount30: res30.eligibleCount,
  };
}

function predictSingleWithUncertainty(
  record: Pick<EmployeeRecord, NumericFeatureKey | CategoricalFeatureKey>,
  model: LogisticModel
): { prob: number; se: number; ciLow: number; ciHigh: number; x: number[] } {
  const x = transformRecord(record, model.preprocess);
  let z = 0;
  for (let j = 0; j < model.weights.length; j++) {
    z += model.weights[j] * x[j];
  }
  const prob = sigmoid(z);

  // Delta-method variance: x^T * Sigma_w * x
  let logitVar = 0;
  for (let i = 0; i < x.length; i++) {
    if (x[i] === 0) continue;
    let rowDot = 0;
    for (let j = 0; j < x.length; j++) {
      if (x[j] !== 0) {
        rowDot += model.covMatrix[i][j] * x[j];
      }
    }
    logitVar += x[i] * rowDot;
  }
  const logitSe = Math.sqrt(Math.max(0, logitVar));
  const ciLow = sigmoid(z - 1.96 * logitSe);
  const ciHigh = sigmoid(z + 1.96 * logitSe);
  const se = prob * (1 - prob) * logitSe;

  return { prob, se, ciLow, ciHigh, x };
}

export function predictWorkforce(
  records: EmployeeRecord[],
  suite: TrainedAttritionSuite,
  adjustments?: WhatIfAdjustments
): WorkforcePrediction[] {
  return records.map((orig) => {
    const r: EmployeeRecord = adjustments
      ? {
          ...orig,
          Annual_Salary_CAD:
            orig.Annual_Salary_CAD !== null
              ? Math.round(
                  orig.Annual_Salary_CAD * (1 + adjustments.salaryIncreasePct / 100)
                )
              : null,
          Overtime_Hours_Last_30_Days:
            orig.Overtime_Hours_Last_30_Days !== null
              ? Math.max(
                  0,
                  orig.Overtime_Hours_Last_30_Days *
                    (1 - adjustments.overtimeReductionPct / 100)
                )
              : null,
          Job_Satisfaction_Score:
            orig.Job_Satisfaction_Score !== null
              ? Math.min(5, orig.Job_Satisfaction_Score + adjustments.satisfactionGain)
              : null,
          Workload_Score:
            orig.Workload_Score !== null
              ? Math.max(1, orig.Workload_Score - adjustments.workloadReduction)
              : null,
          Manager_Support_Score:
            orig.Manager_Support_Score !== null
              ? Math.min(5, orig.Manager_Support_Score + adjustments.managerSupportGain)
              : null,
        }
      : orig;

    const r90 = predictSingleWithUncertainty(r, suite.model90);
    const r60 = suite.model60.supported
      ? predictSingleWithUncertainty(r, suite.model60)
      : { prob: 0, se: 0, ciLow: 0, ciHigh: 0 };
    const r30 = suite.model30.supported
      ? predictSingleWithUncertainty(r, suite.model30)
      : { prob: 0, se: 0, ciLow: 0, ciHigh: 0 };

    let adjusted = false;
    let p30Prob = r30.prob;
    let p60Prob = r60.prob;
    let p90Prob = r90.prob;

    if (suite.model30.supported && suite.model60.supported && p60Prob < p30Prob) {
      p60Prob = p30Prob;
      adjusted = true;
    }
    if (suite.model60.supported && p90Prob < p60Prob) {
      p90Prob = p60Prob;
      adjusted = true;
    }
    if (suite.model30.supported && !suite.model60.supported && p90Prob < p30Prob) {
      p90Prob = p30Prob;
      adjusted = true;
    }

    const baseCost =
      orig.Estimated_Replacement_Cost_CAD !== null
        ? orig.Estimated_Replacement_Cost_CAD
        : (orig.Annual_Salary_CAD || 110000) * 0.45;
    // If salary increases in What-If, scale replacement cost proportionally (45% of salary convention)
    const replacementCostCad = adjustments
      ? baseCost * (1 + adjustments.salaryIncreasePct / 100)
      : baseCost;

    return {
      employeeId: orig.Employee_ID,
      department: orig.Department,
      jobRole: orig.Job_Role,
      workLocation: orig.Work_Location,
      shiftPattern: orig.Shift_Pattern,
      replacementCostCad,
      p30: {
        probability: p30Prob,
        standardError: r30.se,
        ciLow: Math.max(0, p30Prob - 1.96 * r30.se),
        ciHigh: Math.min(1, p30Prob + 1.96 * r30.se),
      },
      p60: {
        probability: p60Prob,
        standardError: r60.se,
        ciLow: Math.max(p30Prob, p60Prob - 1.96 * r60.se),
        ciHigh: Math.min(1, p60Prob + 1.96 * r60.se),
      },
      p90: {
        probability: p90Prob,
        standardError: r90.se,
        ciLow: Math.max(0, p90Prob - 1.96 * r90.se),
        ciHigh: Math.min(1, p90Prob + 1.96 * r90.se),
      },
      wasMonotonicAdjusted: adjusted,
    };
  });
}

export function aggregateForecasts(
  predictions: WorkforcePrediction[],
  suite: TrainedAttritionSuite
): {
  horizons: HorizonAggregateForecast[];
  byDepartment: DepartmentForecast[];
} {
  const n = Math.max(1, predictions.length);

  const summarizeHorizon = (
    horizonDays: 30 | 60 | 90,
    model: LogisticModel,
    pick: (p: WorkforcePrediction) => HorizonPrediction
  ): HorizonAggregateForecast => {
    if (!model.supported) {
      return {
        horizonDays,
        supported: false,
        unsupportedReason: model.unsupportedReason,
        expectedDepartures: 0,
        departuresCiLow: 0,
        departuresCiHigh: 0,
        expectedCostCad: 0,
        costCiLow: 0,
        costCiHigh: 0,
        ratePct: 0,
      };
    }

    let sumP = 0;
    let sumCost = 0;
    let binomialVar = 0;
    let costBinomialVar = 0;
    let paramSeSum = 0;
    let costParamSeSum = 0;

    for (const pred of predictions) {
      const h = pick(pred);
      sumP += h.probability;
      sumCost += h.probability * pred.replacementCostCad;
      binomialVar += h.probability * (1 - h.probability);
      costBinomialVar +=
        h.probability * (1 - h.probability) * pred.replacementCostCad ** 2;
      // Parameter uncertainty is positively correlated across employees
      paramSeSum += h.standardError;
      costParamSeSum += h.standardError * pred.replacementCostCad;
    }

    const totalSe = Math.sqrt(binomialVar + (paramSeSum * 0.65) ** 2);
    const totalCostSe = Math.sqrt(costBinomialVar + (costParamSeSum * 0.65) ** 2);

    return {
      horizonDays,
      supported: true,
      expectedDepartures: sumP,
      departuresCiLow: Math.max(0, sumP - 1.96 * totalSe),
      departuresCiHigh: Math.min(predictions.length, sumP + 1.96 * totalSe),
      expectedCostCad: sumCost,
      costCiLow: Math.max(0, sumCost - 1.96 * totalCostSe),
      costCiHigh: sumCost + 1.96 * totalCostSe,
      ratePct: (sumP / n) * 100,
    };
  };

  const horizons: HorizonAggregateForecast[] = [
    summarizeHorizon(30, suite.model30, (p) => p.p30),
    summarizeHorizon(60, suite.model60, (p) => p.p60),
    summarizeHorizon(90, suite.model90, (p) => p.p90),
  ];

  const deptMap = new Map<string, WorkforcePrediction[]>();
  for (const pred of predictions) {
    if (!deptMap.has(pred.department)) deptMap.set(pred.department, []);
    deptMap.get(pred.department)!.push(pred);
  }

  const byDepartment: DepartmentForecast[] = Array.from(deptMap.entries())
    .map(([department, list]) => {
      const exp90 = list.reduce((a, b) => a + b.p90.probability, 0);
      const exp60 = list.reduce((a, b) => a + b.p60.probability, 0);
      const exp30 = list.reduce((a, b) => a + b.p30.probability, 0);
      const cost90 = list.reduce(
        (a, b) => a + b.p90.probability * b.replacementCostCad,
        0
      );
      return {
        department,
        headcount: list.length,
        expectedDepartures90: exp90,
        expectedDepartures60: exp60,
        expectedDepartures30: exp30,
        expectedRate90Pct: (exp90 / Math.max(1, list.length)) * 100,
        expectedCostCad90: cost90,
      };
    })
    .sort((a, b) => b.expectedDepartures90 - a.expectedDepartures90);

  return { horizons, byDepartment };
}

export function generate3DSurfaceData(
  currentEmployees: EmployeeRecord[],
  suite: TrainedAttritionSuite
): {
  overtimeGrid: number[];
  satisfactionGrid: number[];
  zProbabilities: number[][]; // rows = satisfactionGrid, cols = overtimeGrid
  representativeSummary: string;
} {
  // Build a representative hypothetical profile from median/mode of current workforce
  const prep = fitPreprocessor(currentEmployees);
  const baseProfile: EmployeeRecord = {
    Employee_ID: 'HYP-REP',
    Record_Type: 'Current',
    Snapshot_Date: '2026-12-01',
    Department: prep.catModes.Department || 'Engineering',
    Job_Role: prep.catModes.Job_Role || 'Project Engineer',
    Work_Location: prep.catModes.Work_Location || 'Calgary',
    Work_Arrangement: prep.catModes.Work_Arrangement || 'Office',
    Shift_Pattern: prep.catModes.Shift_Pattern || 'Day',
    Employment_Type: prep.catModes.Employment_Type || 'Permanent',
    Hire_Date: '2020-01-01',
    Tenure_Months: Math.round(prep.medians.Tenure_Months),
    Annual_Salary_CAD: Math.round(prep.medians.Annual_Salary_CAD),
    Overtime_Hours_Last_30_Days: Math.round(prep.medians.Overtime_Hours_Last_30_Days),
    Workload_Score: Math.round(prep.medians.Workload_Score),
    Job_Satisfaction_Score: Math.round(prep.medians.Job_Satisfaction_Score),
    Work_Life_Balance_Score: Math.round(prep.medians.Work_Life_Balance_Score),
    Manager_Support_Score: Math.round(prep.medians.Manager_Support_Score),
    Engagement_Score: Math.round(prep.medians.Engagement_Score),
    Performance_Rating: Math.round(prep.medians.Performance_Rating),
    Training_Hours_Last_90_Days: Math.round(prep.medians.Training_Hours_Last_90_Days),
    Absence_Days_Last_90_Days: Math.round(prep.medians.Absence_Days_Last_90_Days),
    Months_Since_Last_Promotion: Math.round(prep.medians.Months_Since_Last_Promotion),
    Estimated_Replacement_Cost_CAD: Math.round(prep.medians.Annual_Salary_CAD * 0.45),
    Attrition_Within_90_Days: null,
    Exit_Date: '',
    Employment_Status: 'Active',
  };

  const overtimeGrid = [0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30];
  const satisfactionGrid = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

  const zProbabilities: number[][] = satisfactionGrid.map((sat) =>
    overtimeGrid.map((ot) => {
      const simRecord = {
        ...baseProfile,
        Overtime_Hours_Last_30_Days: ot,
        Job_Satisfaction_Score: sat,
      };
      const pred = predictSingleWithUncertainty(simRecord, suite.model90);
      return Number((pred.prob * 100).toFixed(2));
    })
  );

  const representativeSummary = `Representative profile (${baseProfile.Department}, ${baseProfile.Work_Location}, ${baseProfile.Shift_Pattern} shift, CAD ${(baseProfile.Annual_Salary_CAD ?? 0).toLocaleString()} salary, ${baseProfile.Tenure_Months} mos tenure, workload ${baseProfile.Workload_Score}/5, manager support ${baseProfile.Manager_Support_Score}/5)`;

  return {
    overtimeGrid,
    satisfactionGrid,
    zProbabilities,
    representativeSummary,
  };
}

export function predictSimulatorProfile(
  profile: SimulatorProfile,
  suite: TrainedAttritionSuite
): SimulatorPredictionResult {
  const r90 = predictSingleWithUncertainty(profile, suite.model90);
  const r60 = suite.model60.supported
    ? predictSingleWithUncertainty(profile, suite.model60)
    : null;
  const r30 = suite.model30.supported
    ? predictSingleWithUncertainty(profile, suite.model30)
    : null;

  let adjusted = false;
  const p30Val = r30 ? r30.prob : null;
  let p60Val = r60 ? r60.prob : null;
  let p90Val = r90.prob;

  if (p30Val !== null && p60Val !== null && p60Val < p30Val) {
    p60Val = p30Val;
    adjusted = true;
  }
  if (p60Val !== null && p90Val < p60Val) {
    p90Val = p60Val;
    adjusted = true;
  } else if (p30Val !== null && p90Val < p30Val) {
    p90Val = p30Val;
    adjusted = true;
  }

  const p30: HorizonPrediction | null =
    r30 && p30Val !== null
      ? {
          probability: p30Val,
          standardError: r30.se,
          ciLow: Math.max(0, p30Val - 1.96 * r30.se),
          ciHigh: Math.min(1, p30Val + 1.96 * r30.se),
        }
      : null;

  const p60: HorizonPrediction | null =
    r60 && p60Val !== null
      ? {
          probability: p60Val,
          standardError: r60.se,
          ciLow: Math.max(p30Val ?? 0, p60Val - 1.96 * r60.se),
          ciHigh: Math.min(1, p60Val + 1.96 * r60.se),
        }
      : null;

  const p90: HorizonPrediction = {
    probability: p90Val,
    standardError: r90.se,
    ciLow: Math.max(p60Val ?? p30Val ?? 0, p90Val - 1.96 * r90.se),
    ciHigh: Math.min(1, p90Val + 1.96 * r90.se),
  };

  let incrementalWindows: SimulatorPredictionResult['incrementalWindows'] = null;
  let mostLikelyWindow = 'Not estimated (insufficient multi-horizon support)';
  let windowConfidenceNote =
    '30-day and 60-day historical exit models are required to estimate hazard intervals.';

  if (p30 && p60) {
    const w1 = p30.probability;
    const w2 = Math.max(0, p60.probability - p30.probability);
    const w3 = Math.max(0, p90.probability - p60.probability);
    incrementalWindows = {
      days0to30: w1,
      days31to60: w2,
      days61to90: w3,
    };

    if (p90.probability < 0.25) {
      mostLikelyWindow = 'Low Near-Term Departure Likelihood (90+ Days Retention Favoured)';
      windowConfidenceNote =
        'Estimated 90-day attrition probability is below 25%; profile aligns with continued retention across all three 30-day intervals.';
    } else {
      const windows = [
        { label: '0–30 days from reference date', val: w1 },
        { label: '31–60 days from reference date', val: w2 },
        { label: '61–90 days from reference date', val: w3 },
      ];
      windows.sort((a, b) => b.val - a.val);
      const top = windows[0];
      const runnerUp = windows[1];
      if (top.val - runnerUp.val < 0.03) {
        mostLikelyWindow = `Distributed risk (${top.label} & ${runnerUp.label})`;
        windowConfidenceNote =
          'Incremental probabilities between adjacent 30-day windows are within 3 percentage points; risk is distributed rather than sharply concentrated.';
      } else {
        mostLikelyWindow = top.label;
        windowConfidenceNote =
          'Derived from cumulative probability increments (p30, p60 - p30, p90 - p60); reflects statistical hazard distribution, not a deterministic exit date.';
      }
    }
  }

  // Compute feature contributions on the 90-day model
  const prep = suite.model90.preprocess;
  const x = r90.x;
  const contributions: ProfileFactorImpact[] = [];

  for (let i = 0; i < prep.featureNames.length; i++) {
    const fname = prep.featureNames[i];
    const weight = suite.model90.weights[i + 1];
    const val = x[i + 1];
    const contrib = weight * val;

    // Only show numeric features or active categorical features (val !== 0)
    const isNumeric = (NUMERIC_FEATURES as readonly string[]).includes(fname);
    if (!isNumeric && val === 0) continue;

    let valueDisplay = '';
    if (isNumeric) {
      const rawVal = profile[fname as NumericFeatureKey];
      valueDisplay =
        fname === 'Annual_Salary_CAD'
          ? `CAD ${Number(rawVal).toLocaleString()}`
          : String(rawVal);
    } else {
      valueDisplay = fname.split('=')[1] || 'Selected';
    }

    contributions.push({
      feature: fname,
      label: prep.featureDisplayLabels[i],
      valueDisplay,
      logOddsContribution: contrib,
      direction: contrib >= 0 ? 'risk' : 'protective',
    });
  }

  contributions.sort(
    (a, b) => Math.abs(b.logOddsContribution) - Math.abs(a.logOddsContribution)
  );

  // Supportive recommendations tailored to profile attributes
  const recommendations: string[] = [];
  if (profile.Overtime_Hours_Last_30_Days >= 18) {
    recommendations.push(
      `Rebalance shift coverage and cap monthly overtime (currently ${profile.Overtime_Hours_Last_30_Days} hrs/30d) using rotational relief or cross-trained contractors.`
    );
  }
  if (profile.Job_Satisfaction_Score <= 2) {
    recommendations.push(
      `Conduct a confidential career-alignment stay conversation to address low job satisfaction (${profile.Job_Satisfaction_Score}/5) and clarify role growth paths.`
    );
  }
  if (profile.Workload_Score >= 4) {
    recommendations.push(
      `Redistribute high operational workload (${profile.Workload_Score}/5) and audit non-critical administrative tasks before peak field turnarounds.`
    );
  }
  if (profile.Manager_Support_Score <= 2) {
    recommendations.push(
      `Increase structured 1-on-1 coaching cadence and leadership support (currently ${profile.Manager_Support_Score}/5) with clear feedback loops.`
    );
  }
  if (profile.Work_Life_Balance_Score <= 2) {
    recommendations.push(
      `Evaluate flexible scheduling or predictable rotational rest days to improve work-life balance (${profile.Work_Life_Balance_Score}/5).`
    );
  }
  if (profile.Months_Since_Last_Promotion >= 36 && profile.Performance_Rating >= 3) {
    recommendations.push(
      `Review compensation progression and advancement eligibility (${profile.Months_Since_Last_Promotion} months since last promotion).`
    );
  }
  if (profile.Training_Hours_Last_90_Days < 15) {
    recommendations.push(
      `Offer targeted technical certification or safety leadership training (${profile.Training_Hours_Last_90_Days} hrs in last 90d).`
    );
  }
  if (recommendations.length === 0) {
    recommendations.push(
      'Maintain current supportive management cadence, recognize sustained engagement, and preserve balanced overtime allocation.'
    );
  }

  let riskTier: SimulatorPredictionResult['riskTier'] = 'Low';
  if (p90Val >= 0.6) riskTier = 'High';
  else if (p90Val >= 0.4) riskTier = 'Elevated';
  else if (p90Val >= 0.2) riskTier = 'Moderate';

  return {
    p30,
    p60,
    p90,
    retentionProbability90: 1 - p90.probability,
    retentionProbability60: p60 ? 1 - p60.probability : null,
    retentionProbability30: p30 ? 1 - p30.probability : null,
    incrementalWindows,
    mostLikelyWindow,
    windowConfidenceNote,
    riskTier,
    topFactors: contributions.slice(0, 6),
    recommendations: recommendations.slice(0, 4),
    wasMonotonicAdjusted: adjusted,
  };
}
