import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import {
  predictSimulatorProfile,
  TrainedAttritionSuite,
} from '../lib/mlPipeline';
import {
  DatasetSummary,
  SimulatorPredictionResult,
  SimulatorProfile,
} from '../types/workforce';
import { PlotlyChart } from './PlotlyChart';

interface AttritionSimulatorProps {
  dataset: DatasetSummary;
  suite: TrainedAttritionSuite;
  theme: 'light' | 'dark';
}

const SAMPLE_PROFILES: Array<{
  id: string;
  label: string;
  subtitle: string;
  profile: SimulatorProfile;
}> = [
  {
    id: 'high-strain-field',
    label: 'High-Strain Field Technician',
    subtitle: 'High overtime · Low satisfaction · Night shift',
    profile: {
      name: 'High-Strain Field Technician',
      Department: 'Maintenance',
      Job_Role: 'Maintenance Technician',
      Work_Location: 'Fort McMurray',
      Work_Arrangement: 'Field',
      Shift_Pattern: 'Night',
      Employment_Type: 'Permanent',
      Tenure_Months: 34,
      Annual_Salary_CAD: 94000,
      Overtime_Hours_Last_30_Days: 27,
      Workload_Score: 5,
      Job_Satisfaction_Score: 1,
      Work_Life_Balance_Score: 2,
      Manager_Support_Score: 2,
      Engagement_Score: 41,
      Performance_Rating: 4,
      Training_Hours_Last_90_Days: 10,
      Absence_Days_Last_90_Days: 4,
      Months_Since_Last_Promotion: 30,
      Estimated_Replacement_Cost_CAD: 42300,
    },
  },
  {
    id: 'balanced-calgary',
    label: 'Engaged Calgary Engineer',
    subtitle: 'Low overtime · Strong manager support · Office',
    profile: {
      name: 'Engaged Calgary Engineer',
      Department: 'Engineering',
      Job_Role: 'Project Engineer',
      Work_Location: 'Calgary',
      Work_Arrangement: 'Office',
      Shift_Pattern: 'Day',
      Employment_Type: 'Permanent',
      Tenure_Months: 78,
      Annual_Salary_CAD: 138000,
      Overtime_Hours_Last_30_Days: 6,
      Workload_Score: 3,
      Job_Satisfaction_Score: 5,
      Work_Life_Balance_Score: 4,
      Manager_Support_Score: 5,
      Engagement_Score: 90,
      Performance_Rating: 4,
      Training_Hours_Last_90_Days: 40,
      Absence_Days_Last_90_Days: 1,
      Months_Since_Last_Promotion: 14,
      Estimated_Replacement_Cost_CAD: 62100,
    },
  },
  {
    id: 'mid-risk-analyst',
    label: 'Stalled Career IT Analyst',
    subtitle: 'Moderate overtime · Long time since promotion',
    profile: {
      name: 'Stalled Career IT Analyst',
      Department: 'Corporate IT',
      Job_Role: 'IT Analyst',
      Work_Location: 'Calgary',
      Work_Arrangement: 'Office',
      Shift_Pattern: 'Day',
      Employment_Type: 'Permanent',
      Tenure_Months: 86,
      Annual_Salary_CAD: 106000,
      Overtime_Hours_Last_30_Days: 19,
      Workload_Score: 4,
      Job_Satisfaction_Score: 2,
      Work_Life_Balance_Score: 3,
      Manager_Support_Score: 2,
      Engagement_Score: 52,
      Performance_Rating: 4,
      Training_Hours_Last_90_Days: 16,
      Absence_Days_Last_90_Days: 2,
      Months_Since_Last_Promotion: 58,
      Estimated_Replacement_Cost_CAD: 47700,
    },
  },
];

export function AttritionSimulator({
  dataset,
  suite,
  theme,
}: AttritionSimulatorProps) {
  const [profile, setProfile] = useState<SimulatorProfile>(
    SAMPLE_PROFILES[0].profile
  );
  const [activePresetId, setActivePresetId] = useState<string>(
    SAMPLE_PROFILES[0].id
  );
  const [result, setResult] = useState<SimulatorPredictionResult>(() =>
    predictSimulatorProfile(SAMPLE_PROFILES[0].profile, suite)
  );

  const [aiExplanation, setAiExplanation] = useState<string>('');
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const availableRoles =
    dataset.departmentRoles[profile.Department] || dataset.jobRoles;

  const fetchAiExplanation = async (
    targetProfile: SimulatorProfile,
    prediction: SimulatorPredictionResult
  ) => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/insights/simulator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile: targetProfile, prediction }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Failed to generate AI explanation.');
      }
      setAiExplanation(json.explanation);
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Unable to reach AI explanation service.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  useEffect(() => {
    // Re-evaluate initial preset cleanly if dataset/models reload
    const initialPred = predictSimulatorProfile(profile, suite);
    setResult(initialPred);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suite]);

  const handlePredict = () => {
    const nextResult = predictSimulatorProfile(profile, suite);
    setResult(nextResult);
    fetchAiExplanation(profile, nextResult);
  };

  const handleSelectPreset = (preset: (typeof SAMPLE_PROFILES)[number]) => {
    setActivePresetId(preset.id);
    setProfile(preset.profile);
    const nextResult = predictSimulatorProfile(preset.profile, suite);
    setResult(nextResult);
    setAiExplanation('');
    setAiError(null);
  };

  const p90Pct = result.p90.probability * 100;
  const retention90Pct = result.retentionProbability90 * 100;
  const gaugeRadius = 64;
  const gaugeCircumference = 2 * Math.PI * gaugeRadius;
  const gaugeOffset =
    gaugeCircumference - (p90Pct / 100) * gaugeCircumference;

  const gaugeColor =
    p90Pct >= 60
      ? '#EF4444'
      : p90Pct >= 40
      ? '#FF6B00'
      : p90Pct >= 20
      ? '#F59E0B'
      : '#10B981';

  const horizonTimelineData = [
    {
      x: [
        result.p30 ? '30 Days' : null,
        result.p60 ? '60 Days' : null,
        '90 Days',
      ].filter((v): v is string => v !== null),
      y: [
        result.p30 ? Number((result.p30.probability * 100).toFixed(1)) : null,
        result.p60 ? Number((result.p60.probability * 100).toFixed(1)) : null,
        Number((result.p90.probability * 100).toFixed(1)),
      ].filter((v): v is number => v !== null),
      type: 'bar' as const,
      name: 'Resignation Risk (%)',
      marker: { color: '#FF6B00' },
    },
    {
      x: [
        result.p30 ? '30 Days' : null,
        result.p60 ? '60 Days' : null,
        '90 Days',
      ].filter((v): v is string => v !== null),
      y: [
        result.retentionProbability30 !== null
          ? Number((result.retentionProbability30 * 100).toFixed(1))
          : null,
        result.retentionProbability60 !== null
          ? Number((result.retentionProbability60 * 100).toFixed(1))
          : null,
        Number((result.retentionProbability90 * 100).toFixed(1)),
      ].filter((v): v is number => v !== null),
      type: 'bar' as const,
      name: 'Retention Likelihood (%)',
      marker: { color: '#10B981' },
    },
  ];

  return (
    <div className="space-y-6">
      {/* Ethical & Analytical Guardrail Banner */}
      <section className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 sm:px-5 flex items-start gap-3">
        <ShieldAlert className="h-5 w-5 text-[#FF6B00] shrink-0 mt-0.5" />
        <div className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
          <span className="font-semibold text-[#171717] dark:text-white">
            Hypothetical Profile Simulation Only:
          </span>{' '}
          This simulator evaluates hypothetical workplace scenarios for retention planning and educational demonstration. It must not be used to rank identifiable employees or make adverse employment decisions.
        </div>
      </section>

      {/* Three Preloaded Sample Profiles */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {SAMPLE_PROFILES.map((preset) => {
          const isSelected = activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSelectPreset(preset)}
              className={`text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                isSelected
                  ? 'border-[#FF6B00] bg-[#FFF0E5]/70 dark:bg-[#FF6B00]/10'
                  : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#171717] hover:border-[#FF8C42]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-sm font-semibold text-[#171717] dark:text-white">
                  {preset.label}
                </span>
                <span className="text-[11px] font-medium text-[#FF6B00] shrink-0">
                  {isSelected ? 'Loaded' : 'Load Preset'}
                </span>
              </div>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                {preset.subtitle}
              </p>
            </button>
          );
        })}
      </section>

      {/* Split Layout: Profile Form (Left) + Prediction Results (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Input Form */}
        <section className="xl:col-span-6 bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Hypothetical Employee Profile
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Adjust role, compensation, workload, and workplace support inputs, then run the trained ML models.
            </p>
          </div>

          {/* Role & Organizational Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Department
              </label>
              <select
                value={profile.Department}
                onChange={(e) => {
                  const dept = e.target.value;
                  const roles = dataset.departmentRoles[dept] || dataset.jobRoles;
                  setProfile({
                    ...profile,
                    Department: dept,
                    Job_Role: roles.includes(profile.Job_Role)
                      ? profile.Job_Role
                      : roles[0] || profile.Job_Role,
                  });
                }}
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#1E2029] px-3 py-2 text-sm text-[#171717] dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#FF6B00]"
              >
                {dataset.departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Job Role
              </label>
              <select
                value={profile.Job_Role}
                onChange={(e) =>
                  setProfile({ ...profile, Job_Role: e.target.value })
                }
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#1E2029] px-3 py-2 text-sm text-[#171717] dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#FF6B00]"
              >
                {availableRoles.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Work Location
              </label>
              <select
                value={profile.Work_Location}
                onChange={(e) =>
                  setProfile({ ...profile, Work_Location: e.target.value })
                }
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#1E2029] px-3 py-2 text-sm text-[#171717] dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#FF6B00]"
              >
                {dataset.workLocations.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Shift Pattern
              </label>
              <select
                value={profile.Shift_Pattern}
                onChange={(e) =>
                  setProfile({ ...profile, Shift_Pattern: e.target.value })
                }
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#1E2029] px-3 py-2 text-sm text-[#171717] dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#FF6B00]"
              >
                {dataset.shiftPatterns.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Numeric Inputs: Salary, Tenure, Overtime, Promotion, Training */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-neutral-100 dark:border-neutral-800">
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Annual Salary (CAD)
              </label>
              <input
                type="number"
                min={45000}
                max={300000}
                step={1000}
                value={profile.Annual_Salary_CAD}
                onChange={(e) => {
                  const sal = Math.max(0, Number(e.target.value));
                  setProfile({
                    ...profile,
                    Annual_Salary_CAD: sal,
                    Estimated_Replacement_Cost_CAD: Math.round(sal * 0.45),
                  });
                }}
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#1E2029] px-3 py-2 text-sm font-mono tabular-nums text-[#171717] dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#FF6B00]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Tenure (Months)
              </label>
              <input
                type="number"
                min={1}
                max={360}
                value={profile.Tenure_Months}
                onChange={(e) =>
                  setProfile({
                    ...profile,
                    Tenure_Months: Math.max(0, Number(e.target.value)),
                  })
                }
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#1E2029] px-3 py-2 text-sm font-mono tabular-nums text-[#171717] dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#FF6B00]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Months Since Promotion
              </label>
              <input
                type="number"
                min={0}
                max={120}
                value={profile.Months_Since_Last_Promotion}
                onChange={(e) =>
                  setProfile({
                    ...profile,
                    Months_Since_Last_Promotion: Math.max(
                      0,
                      Number(e.target.value)
                    ),
                  })
                }
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#1E2029] px-3 py-2 text-sm font-mono tabular-nums text-[#171717] dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#FF6B00]"
              />
            </div>
          </div>

          {/* Sliders for Working Conditions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 pt-2 border-t border-neutral-100 dark:border-neutral-800">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">
                  Monthly Overtime (Last 30d)
                </span>
                <span className="font-mono font-semibold text-[#FF6B00] tabular-nums">
                  {profile.Overtime_Hours_Last_30_Days} hrs
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={40}
                step={1}
                value={profile.Overtime_Hours_Last_30_Days}
                onChange={(e) =>
                  setProfile({
                    ...profile,
                    Overtime_Hours_Last_30_Days: Number(e.target.value),
                  })
                }
                className="w-full forge-slider bg-neutral-200 dark:bg-neutral-700"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">
                  Workload Score
                </span>
                <span className="font-mono font-semibold text-[#FF6B00] tabular-nums">
                  {profile.Workload_Score} / 5
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={5}
                step={1}
                value={profile.Workload_Score}
                onChange={(e) =>
                  setProfile({
                    ...profile,
                    Workload_Score: Number(e.target.value),
                  })
                }
                className="w-full forge-slider bg-neutral-200 dark:bg-neutral-700"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">
                  Job Satisfaction Score
                </span>
                <span className="font-mono font-semibold text-[#FF6B00] tabular-nums">
                  {profile.Job_Satisfaction_Score} / 5
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={5}
                step={1}
                value={profile.Job_Satisfaction_Score}
                onChange={(e) =>
                  setProfile({
                    ...profile,
                    Job_Satisfaction_Score: Number(e.target.value),
                  })
                }
                className="w-full forge-slider bg-neutral-200 dark:bg-neutral-700"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">
                  Work-Life Balance Score
                </span>
                <span className="font-mono font-semibold text-[#FF6B00] tabular-nums">
                  {profile.Work_Life_Balance_Score} / 5
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={5}
                step={1}
                value={profile.Work_Life_Balance_Score}
                onChange={(e) =>
                  setProfile({
                    ...profile,
                    Work_Life_Balance_Score: Number(e.target.value),
                  })
                }
                className="w-full forge-slider bg-neutral-200 dark:bg-neutral-700"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">
                  Manager Support Score
                </span>
                <span className="font-mono font-semibold text-[#FF6B00] tabular-nums">
                  {profile.Manager_Support_Score} / 5
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={5}
                step={1}
                value={profile.Manager_Support_Score}
                onChange={(e) =>
                  setProfile({
                    ...profile,
                    Manager_Support_Score: Number(e.target.value),
                  })
                }
                className="w-full forge-slider bg-neutral-200 dark:bg-neutral-700"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">
                  Employee Engagement
                </span>
                <span className="font-mono font-semibold text-[#FF6B00] tabular-nums">
                  {profile.Engagement_Score} / 100
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                step={1}
                value={profile.Engagement_Score}
                onChange={(e) =>
                  setProfile({
                    ...profile,
                    Engagement_Score: Number(e.target.value),
                  })
                }
                className="w-full forge-slider bg-neutral-200 dark:bg-neutral-700"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">
                  Performance Rating
                </span>
                <span className="font-mono font-semibold text-[#FF6B00] tabular-nums">
                  {profile.Performance_Rating} / 5
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={5}
                step={1}
                value={profile.Performance_Rating}
                onChange={(e) =>
                  setProfile({
                    ...profile,
                    Performance_Rating: Number(e.target.value),
                  })
                }
                className="w-full forge-slider bg-neutral-200 dark:bg-neutral-700"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">
                  Training Hours (Last 90d)
                </span>
                <span className="font-mono font-semibold text-[#FF6B00] tabular-nums">
                  {profile.Training_Hours_Last_90_Days} hrs
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={80}
                step={1}
                value={profile.Training_Hours_Last_90_Days}
                onChange={(e) =>
                  setProfile({
                    ...profile,
                    Training_Hours_Last_90_Days: Number(e.target.value),
                  })
                }
                className="w-full forge-slider bg-neutral-200 dark:bg-neutral-700"
              />
            </div>
          </div>

          {/* Transparent Editable Model Defaults */}
          <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800">
            <div className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 mb-2.5">
              Additional Model Feature Inputs (Editable Defaults)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                  Work Arrangement
                </label>
                <select
                  value={profile.Work_Arrangement}
                  onChange={(e) =>
                    setProfile({ ...profile, Work_Arrangement: e.target.value })
                  }
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#1E2029] px-3 py-1.5 text-xs text-[#171717] dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#FF6B00]"
                >
                  {dataset.workArrangements.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                  Employment Type
                </label>
                <select
                  value={profile.Employment_Type}
                  onChange={(e) =>
                    setProfile({ ...profile, Employment_Type: e.target.value })
                  }
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#1E2029] px-3 py-1.5 text-xs text-[#171717] dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#FF6B00]"
                >
                  {dataset.employmentTypes.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                  Absence Days (90d)
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={profile.Absence_Days_Last_90_Days}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      Absence_Days_Last_90_Days: Math.max(
                        0,
                        Number(e.target.value)
                      ),
                    })
                  }
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#1E2029] px-3 py-1.5 text-xs font-mono tabular-nums text-[#171717] dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#FF6B00]"
                />
              </div>
            </div>
          </div>

          {/* Primary Action Button */}
          <div className="pt-2">
            <button
              type="button"
              onClick={handlePredict}
              className="w-full py-3 px-5 rounded-xl bg-[#FF6B00] hover:bg-[#e56000] active:scale-[0.99] text-white font-display text-sm font-semibold shadow-sm transition-all cursor-pointer"
            >
              Predict Employee Attrition
            </button>
          </div>
        </section>

        {/* Right: Prediction Results */}
        <section className="xl:col-span-6 space-y-6">
          {/* Circular Gauge + Horizon Outlook */}
          <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-neutral-200 dark:border-neutral-800">
              <div>
                <h2 className="font-display text-base font-semibold text-[#171717] dark:text-white">
                  Predicted Attrition &amp; Retention Outlook
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {profile.Department} · {profile.Job_Role} · {profile.Work_Location}
                </p>
              </div>
              <span
                className="text-xs font-semibold"
                style={{ color: gaugeColor }}
              >
                {result.riskTier} Risk Tier
              </span>
            </div>

            <div className="pt-5 grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
              {/* Animated Circular Gauge */}
              <div className="sm:col-span-5 flex flex-col items-center justify-center">
                <div className="relative h-40 w-40 flex items-center justify-center">
                  <svg className="h-40 w-40 -rotate-90" viewBox="0 0 160 160">
                    <circle
                      cx="80"
                      cy="80"
                      r={gaugeRadius}
                      fill="none"
                      stroke={theme === 'dark' ? '#27272A' : '#E5E7EB'}
                      strokeWidth="12"
                    />
                    <circle
                      cx="80"
                      cy="80"
                      r={gaugeRadius}
                      fill="none"
                      stroke={gaugeColor}
                      strokeWidth="12"
                      strokeLinecap="round"
                      strokeDasharray={gaugeCircumference}
                      strokeDashoffset={gaugeOffset}
                      style={{
                        transition:
                          'stroke-dashoffset 0.6s cubic-bezier(0.16, 1, 0.3, 1), stroke 0.3s ease',
                      }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="font-display text-3xl font-bold font-mono tabular-nums text-[#171717] dark:text-white">
                      {p90Pct.toFixed(1)}%
                    </span>
                    <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      90d Resignation
                    </span>
                  </div>
                </div>
                <div className="mt-2 text-[11px] font-mono text-neutral-500 dark:text-neutral-400 tabular-nums text-center">
                  95% CI: {(result.p90.ciLow * 100).toFixed(1)}% –{' '}
                  {(result.p90.ciHigh * 100).toFixed(1)}%
                </div>
              </div>

              {/* Cumulative Retention & Resignation Table */}
              <div className="sm:col-span-7 space-y-3">
                <div className="rounded-lg bg-[#F8F9FC] dark:bg-[#1D1F27] border border-neutral-200 dark:border-neutral-800 p-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
                      <UserCheck className="h-3.5 w-3.5 text-[#10B981]" />
                      <span>90-Day Retention Likelihood</span>
                    </span>
                    <span className="font-mono font-bold text-[#10B981] tabular-nums">
                      {retention90Pct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full rounded-full bg-neutral-200 dark:bg-neutral-700 overflow-hidden flex">
                    <div
                      className="h-full bg-[#10B981] transition-all duration-500"
                      style={{ width: `${retention90Pct}%` }}
                    />
                    <div
                      className="h-full bg-[#FF6B00] transition-all duration-500"
                      style={{ width: `${p90Pct}%` }}
                    />
                  </div>
                </div>

                <div className="divide-y divide-neutral-100 dark:divide-neutral-800 text-xs">
                  <div className="py-2 flex items-center justify-between">
                    <span className="font-medium text-neutral-700 dark:text-neutral-300">
                      Within 30 Days
                    </span>
                    {result.p30 ? (
                      <span className="font-mono tabular-nums">
                        <strong className="text-[#FF6B00]">
                          {(result.p30.probability * 100).toFixed(1)}%
                        </strong>{' '}
                        exit ·{' '}
                        <span className="text-[#10B981]">
                          {((result.retentionProbability30 ?? 0) * 100).toFixed(1)}%
                        </span>{' '}
                        stay
                      </span>
                    ) : (
                      <span className="text-neutral-400">Unsupported</span>
                    )}
                  </div>

                  <div className="py-2 flex items-center justify-between">
                    <span className="font-medium text-neutral-700 dark:text-neutral-300">
                      Within 60 Days
                    </span>
                    {result.p60 ? (
                      <span className="font-mono tabular-nums">
                        <strong className="text-[#FF6B00]">
                          {(result.p60.probability * 100).toFixed(1)}%
                        </strong>{' '}
                        exit ·{' '}
                        <span className="text-[#10B981]">
                          {((result.retentionProbability60 ?? 0) * 100).toFixed(1)}%
                        </span>{' '}
                        stay
                      </span>
                    ) : (
                      <span className="text-neutral-400">Unsupported</span>
                    )}
                  </div>

                  <div className="py-2 flex items-center justify-between">
                    <span className="font-medium text-neutral-700 dark:text-neutral-300">
                      Within 90 Days
                    </span>
                    <span className="font-mono tabular-nums">
                      <strong className="text-[#FF6B00]">
                        {p90Pct.toFixed(1)}%
                      </strong>{' '}
                      exit ·{' '}
                      <span className="text-[#10B981]">
                        {retention90Pct.toFixed(1)}%
                      </span>{' '}
                      stay
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Most Likely Resignation Time Window */}
            <div className="mt-5 pt-4 border-t border-neutral-200 dark:border-neutral-800 flex items-start gap-2.5">
              <CalendarClock className="h-4 w-4 text-[#FF6B00] shrink-0 mt-0.5" />
              <div className="text-xs space-y-1">
                <div className="font-semibold text-[#171717] dark:text-white">
                  Estimated Risk Window: {result.mostLikelyWindow}
                </div>
                {result.incrementalWindows && (
                  <div className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                    Incremental hazard: 0–30d{' '}
                    {(result.incrementalWindows.days0to30 * 100).toFixed(1)}% · 31–60d{' '}
                    {(result.incrementalWindows.days31to60 * 100).toFixed(1)}% · 61–90d{' '}
                    {(result.incrementalWindows.days61to90 * 100).toFixed(1)}%
                  </div>
                )}
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  {result.windowConfidenceNote}
                </p>
              </div>
            </div>

            {/* Visual Horizon Timeline Chart */}
            <div className="mt-4">
              <PlotlyChart
                theme={theme}
                height={190}
                data={horizonTimelineData}
                layout={{
                  barmode: 'group',
                  margin: { t: 24, r: 16, b: 36, l: 44 },
                  legend: { orientation: 'h', y: 1.2, x: 0 },
                  yaxis: { title: { text: 'Probability (%)' }, range: [0, 100] },
                }}
              />
            </div>
          </div>

          {/* Main Influencing Factors & Supportive Interventions */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
              <h3 className="font-display text-sm font-semibold text-[#171717] dark:text-white">
                Main Workplace Factors (This Profile)
              </h3>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                Individual log-odds contributions relative to baseline
              </p>

              <div className="mt-3.5 space-y-2.5">
                {result.topFactors.map((factor) => {
                  const isRisk = factor.direction === 'risk';
                  return (
                    <div
                      key={factor.feature}
                      className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-neutral-100 dark:border-neutral-800/70 last:border-0"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[#171717] dark:text-neutral-100 truncate">
                          {factor.label}
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono">
                          Value: {factor.valueDisplay}
                        </div>
                      </div>
                      <div
                        className={`font-mono text-xs font-semibold shrink-0 tabular-nums ${
                          isRisk ? 'text-[#FF6B00]' : 'text-[#10B981]'
                        }`}
                      >
                        {factor.logOddsContribution >= 0 ? '+' : ''}
                        {factor.logOddsContribution.toFixed(2)} ({isRisk ? 'Risk' : 'Retention'})
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
              <h3 className="font-display text-sm font-semibold text-[#171717] dark:text-white">
                Supportive Retention Interventions
              </h3>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                Constructive workplace actions aligned with model drivers
              </p>

              <ul className="mt-3.5 space-y-3">
                {result.recommendations.map((rec, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-2.5 text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed"
                  >
                    <CheckCircle2 className="h-4 w-4 text-[#10B981] shrink-0 mt-0.5" />
                    <span>{rec}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Gemini AI Plain-Language Explanation */}
          <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-neutral-200 dark:border-neutral-800">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#FF6B00]" />
                <h3 className="font-display text-sm font-semibold text-[#171717] dark:text-white">
                  Plain-Language AI Explanation
                </h3>
              </div>

              <button
                type="button"
                onClick={() => fetchAiExplanation(profile, result)}
                disabled={aiLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[#FF6B00] text-[#FF6B00] hover:bg-[#FFF0E5] dark:hover:bg-[#FF6B00]/15 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{aiLoading ? 'Explaining...' : 'Explain Results with AI'}</span>
              </button>
            </div>

            <div className="pt-3.5">
              {aiLoading ? (
                <div className="space-y-2 animate-pulse">
                  <div className="h-3.5 bg-neutral-200 dark:bg-neutral-800 rounded w-5/6" />
                  <div className="h-3.5 bg-neutral-200 dark:bg-neutral-800 rounded w-full" />
                  <div className="h-3.5 bg-neutral-200 dark:bg-neutral-800 rounded w-2/3" />
                </div>
              ) : aiError ? (
                <div className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-lg p-3">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{aiError}</span>
                </div>
              ) : aiExplanation ? (
                <p className="text-xs sm:text-sm leading-relaxed text-neutral-700 dark:text-neutral-300 whitespace-pre-line">
                  {aiExplanation}
                </p>
              ) : (
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Click &ldquo;Predict Employee Attrition&rdquo; or &ldquo;Explain Results with AI&rdquo; to generate a plain-language interpretation of these hypothetical predictions and supportive actions.
                </p>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
