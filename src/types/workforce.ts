export type RecordType = 'Historical' | 'Current' | 'Recent Exit';

export interface EmployeeRecord {
  Employee_ID: string;
  Record_Type: RecordType;
  Snapshot_Date: string;
  Department: string;
  Job_Role: string;
  Work_Location: string;
  Work_Arrangement: string;
  Shift_Pattern: string;
  Employment_Type: string;
  Hire_Date: string;
  Tenure_Months: number | null;
  Annual_Salary_CAD: number | null;
  Overtime_Hours_Last_30_Days: number | null;
  Workload_Score: number | null;
  Job_Satisfaction_Score: number | null;
  Work_Life_Balance_Score: number | null;
  Manager_Support_Score: number | null;
  Engagement_Score: number | null;
  Performance_Rating: number | null;
  Training_Hours_Last_90_Days: number | null;
  Absence_Days_Last_90_Days: number | null;
  Months_Since_Last_Promotion: number | null;
  Estimated_Replacement_Cost_CAD: number | null;
  Attrition_Within_90_Days: number | null;
  Exit_Date: string;
  Employment_Status: string;
}

export interface DatasetSummary {
  records: EmployeeRecord[];
  historical: EmployeeRecord[];
  current: EmployeeRecord[];
  recentExits: EmployeeRecord[];
  referenceDate: string;
  fileName: string;
  warnings: string[];
  missingFieldCount: number;
  departments: string[];
  jobRoles: string[];
  workLocations: string[];
  shiftPatterns: string[];
  workArrangements: string[];
  employmentTypes: string[];
  departmentRoles: Record<string, string[]>;
}

export interface DashboardFilters {
  department: string;
  jobRole: string;
  workLocation: string;
  shiftPattern: string;
}

export interface ModelMetrics {
  horizonDays: 30 | 60 | 90;
  supported: boolean;
  unsupportedReason?: string;
  trainCount: number;
  testCount: number;
  trainPositiveRate: number;
  testPositiveRate: number;
  trainDateRange: [string, string];
  testDateRange: [string, string];
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  rocAuc: number;
  brierScore: number;
  confusionMatrix: {
    tp: number;
    fp: number;
    tn: number;
    fn: number;
  };
}

export interface FeatureImportanceItem {
  feature: string;
  label: string;
  coefficient: number;
  absCoefficient: number;
  oddsRatio: number;
  direction: 'increases_risk' | 'reduces_risk';
}

export interface HorizonPrediction {
  probability: number;
  standardError: number;
  ciLow: number;
  ciHigh: number;
}

export interface WorkforcePrediction {
  employeeId: string;
  department: string;
  jobRole: string;
  workLocation: string;
  shiftPattern: string;
  replacementCostCad: number;
  p30: HorizonPrediction;
  p60: HorizonPrediction;
  p90: HorizonPrediction;
  wasMonotonicAdjusted: boolean;
}

export interface HorizonAggregateForecast {
  horizonDays: 30 | 60 | 90;
  supported: boolean;
  unsupportedReason?: string;
  expectedDepartures: number;
  departuresCiLow: number;
  departuresCiHigh: number;
  expectedCostCad: number;
  costCiLow: number;
  costCiHigh: number;
  ratePct: number;
}

export interface DepartmentForecast {
  department: string;
  headcount: number;
  expectedDepartures90: number;
  expectedDepartures60: number;
  expectedDepartures30: number;
  expectedRate90Pct: number;
  expectedCostCad90: number;
}

export interface WhatIfAdjustments {
  salaryIncreasePct: number;
  overtimeReductionPct: number;
  satisfactionGain: number;
  workloadReduction: number;
  managerSupportGain: number;
}

export interface SimulatorProfile {
  name?: string;
  Department: string;
  Job_Role: string;
  Work_Location: string;
  Work_Arrangement: string;
  Shift_Pattern: string;
  Employment_Type: string;
  Tenure_Months: number;
  Annual_Salary_CAD: number;
  Overtime_Hours_Last_30_Days: number;
  Workload_Score: number;
  Job_Satisfaction_Score: number;
  Work_Life_Balance_Score: number;
  Manager_Support_Score: number;
  Engagement_Score: number;
  Performance_Rating: number;
  Training_Hours_Last_90_Days: number;
  Absence_Days_Last_90_Days: number;
  Months_Since_Last_Promotion: number;
  Estimated_Replacement_Cost_CAD: number;
}

export interface ProfileFactorImpact {
  feature: string;
  label: string;
  valueDisplay: string;
  logOddsContribution: number;
  direction: 'risk' | 'protective';
}

export interface SimulatorPredictionResult {
  p30: HorizonPrediction | null;
  p60: HorizonPrediction | null;
  p90: HorizonPrediction;
  retentionProbability90: number;
  retentionProbability60: number | null;
  retentionProbability30: number | null;
  incrementalWindows: {
    days0to30: number;
    days31to60: number;
    days61to90: number;
  } | null;
  mostLikelyWindow: string;
  windowConfidenceNote: string;
  riskTier: 'Low' | 'Moderate' | 'Elevated' | 'High';
  topFactors: ProfileFactorImpact[];
  recommendations: string[];
  wasMonotonicAdjusted: boolean;
}
