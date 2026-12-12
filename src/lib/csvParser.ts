import { DatasetSummary, EmployeeRecord, RecordType } from '../types/workforce';

export const REFERENCE_SNAPSHOT_DATE = '2026-12-01';

const REQUIRED_COLUMNS = [
  'Employee_ID',
  'Record_Type',
  'Snapshot_Date',
  'Department',
  'Job_Role',
  'Work_Location',
  'Work_Arrangement',
  'Shift_Pattern',
  'Employment_Type',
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
  'Estimated_Replacement_Cost_CAD',
  'Attrition_Within_90_Days',
  'Exit_Date',
  'Employment_Status',
];

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

function parseNumeric(val: string | undefined): number | null {
  if (val === undefined || val === null || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function normalizeRecordType(raw: string): RecordType {
  const clean = raw.trim().toLowerCase();
  if (clean === 'historical') return 'Historical';
  if (clean === 'recent exit' || clean === 'recent_exit') return 'Recent Exit';
  return 'Current';
}

export function daysBetweenIso(startIso: string, endIso: string): number | null {
  if (!startIso || !endIso) return null;
  const s = Date.parse(`${startIso}T00:00:00Z`);
  const e = Date.parse(`${endIso}T00:00:00Z`);
  if (!Number.isFinite(s) || !Number.isFinite(e)) return null;
  return Math.round((e - s) / 86400000);
}

export function parseWorkforceCsv(
  csvText: string,
  fileName = 'Forge_Oil_and_Gas_Employee_Attrition.csv'
): DatasetSummary {
  const cleanText = csvText.replace(/^\uFEFF/, '').trim();
  if (!cleanText) {
    throw new Error('The uploaded CSV file is empty.');
  }

  const lines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    throw new Error('CSV must include a header row and at least one data row.');
  }

  const headers = parseCsvLine(lines[0]);
  const headerIdx = new Map<string, number>();
  headers.forEach((h, i) => headerIdx.set(h, i));

  const missingColumns = REQUIRED_COLUMNS.filter((col) => !headerIdx.has(col));
  if (missingColumns.length > 0) {
    throw new Error(
      `Missing required CSV columns: ${missingColumns.join(', ')}`
    );
  }

  const warnings: string[] = [];
  let missingFieldCount = 0;
  const records: EmployeeRecord[] = [];

  for (let rowIndex = 1; rowIndex < lines.length; rowIndex++) {
    const vals = parseCsvLine(lines[rowIndex]);
    if (vals.length < headers.length - 2) {
      warnings.push(`Row ${rowIndex + 1} skipped due to malformed column count.`);
      continue;
    }

    const get = (col: string): string => {
      const idx = headerIdx.get(col);
      return idx !== undefined ? (vals[idx] ?? '').trim() : '';
    };

    const tenure = parseNumeric(get('Tenure_Months'));
    const salary = parseNumeric(get('Annual_Salary_CAD'));
    const overtime = parseNumeric(get('Overtime_Hours_Last_30_Days'));
    const workload = parseNumeric(get('Workload_Score'));
    const satisfaction = parseNumeric(get('Job_Satisfaction_Score'));
    const wlb = parseNumeric(get('Work_Life_Balance_Score'));
    const managerSupport = parseNumeric(get('Manager_Support_Score'));
    const engagement = parseNumeric(get('Engagement_Score'));
    const performance = parseNumeric(get('Performance_Rating'));
    const training = parseNumeric(get('Training_Hours_Last_90_Days'));
    const absence = parseNumeric(get('Absence_Days_Last_90_Days'));
    const promo = parseNumeric(get('Months_Since_Last_Promotion'));
    const replacementCost = parseNumeric(get('Estimated_Replacement_Cost_CAD'));
    const attrition90 = parseNumeric(get('Attrition_Within_90_Days'));

    const numericFields = [
      tenure,
      salary,
      overtime,
      workload,
      satisfaction,
      wlb,
      managerSupport,
      engagement,
      performance,
      training,
      absence,
      promo,
      replacementCost,
    ];
    missingFieldCount += numericFields.filter((v) => v === null).length;

    const record: EmployeeRecord = {
      Employee_ID: get('Employee_ID') || `ROW-${rowIndex}`,
      Record_Type: normalizeRecordType(get('Record_Type')),
      Snapshot_Date: get('Snapshot_Date'),
      Department: get('Department') || 'Unknown',
      Job_Role: get('Job_Role') || 'Unknown',
      Work_Location: get('Work_Location') || 'Unknown',
      Work_Arrangement: get('Work_Arrangement') || 'Office',
      Shift_Pattern: get('Shift_Pattern') || 'Day',
      Employment_Type: get('Employment_Type') || 'Permanent',
      Hire_Date: get('Hire_Date'),
      Tenure_Months: tenure,
      Annual_Salary_CAD: salary,
      Overtime_Hours_Last_30_Days: overtime,
      Workload_Score: workload,
      Job_Satisfaction_Score: satisfaction,
      Work_Life_Balance_Score: wlb,
      Manager_Support_Score: managerSupport,
      Engagement_Score: engagement,
      Performance_Rating: performance,
      Training_Hours_Last_90_Days: training,
      Absence_Days_Last_90_Days: absence,
      Months_Since_Last_Promotion: promo,
      Estimated_Replacement_Cost_CAD: replacementCost,
      Attrition_Within_90_Days: attrition90,
      Exit_Date: get('Exit_Date'),
      Employment_Status: get('Employment_Status'),
    };

    records.push(record);
  }

  const historical = records.filter((r) => r.Record_Type === 'Historical');
  const current = records.filter((r) => r.Record_Type === 'Current');
  const recentExits = records.filter((r) => r.Record_Type === 'Recent Exit');

  if (historical.length < 30) {
    throw new Error(
      `Insufficient historical records (${historical.length}) to train predictive models. At least 30 historical observations are required.`
    );
  }
  if (current.length === 0) {
    warnings.push('No Current employee records found; workforce forecasts will be empty.');
  }
  if (missingFieldCount > 0) {
    warnings.push(
      `${missingFieldCount} missing feature values detected and handled via training-split median/mode imputation.`
    );
  }

  const sortedUnique = (arr: string[]) =>
    Array.from(new Set(arr.filter((v) => v && v !== 'Unknown'))).sort();

  const departmentRoles: Record<string, string[]> = {};
  for (const r of records) {
    if (!departmentRoles[r.Department]) {
      departmentRoles[r.Department] = [];
    }
    if (!departmentRoles[r.Department].includes(r.Job_Role)) {
      departmentRoles[r.Department].push(r.Job_Role);
    }
  }
  Object.keys(departmentRoles).forEach((d) => departmentRoles[d].sort());

  return {
    records,
    historical,
    current,
    recentExits,
    referenceDate: REFERENCE_SNAPSHOT_DATE,
    fileName,
    warnings,
    missingFieldCount,
    departments: sortedUnique(records.map((r) => r.Department)),
    jobRoles: sortedUnique(records.map((r) => r.Job_Role)),
    workLocations: sortedUnique(records.map((r) => r.Work_Location)),
    shiftPatterns: sortedUnique(records.map((r) => r.Shift_Pattern)),
    workArrangements: sortedUnique(records.map((r) => r.Work_Arrangement)),
    employmentTypes: sortedUnique(records.map((r) => r.Employment_Type)),
    departmentRoles,
  };
}
