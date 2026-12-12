import { useMemo } from 'react';
import {
  AlertCircle,
  Clock,
  DollarSign,
  HeartHandshake,
  RotateCcw,
  Sparkles,
  TrendingDown,
  UserMinus,
  Users,
} from 'lucide-react';
import { DashboardAnalytics } from '../lib/analytics';
import {
  DashboardFilters,
  DatasetSummary,
  FeatureImportanceItem,
} from '../types/workforce';
import { PlotlyChart } from './PlotlyChart';

interface ExecutiveDashboardProps {
  dataset: DatasetSummary;
  filters: DashboardFilters;
  onChangeFilters: (next: DashboardFilters) => void;
  analytics: DashboardAnalytics;
  topModelDrivers: FeatureImportanceItem[];
  aiSummary: string;
  aiLoading: boolean;
  aiError: string | null;
  onRegenerateSummary: () => void;
  theme: 'light' | 'dark';
}

export function ExecutiveDashboard({
  dataset,
  filters,
  onChangeFilters,
  analytics,
  aiSummary,
  aiLoading,
  aiError,
  onRegenerateSummary,
  theme,
}: ExecutiveDashboardProps) {
  const availableRoles = useMemo(() => {
    if (filters.department === 'All') return dataset.jobRoles;
    return dataset.departmentRoles[filters.department] || dataset.jobRoles;
  }, [dataset, filters.department]);

  const hasActiveFilters =
    filters.department !== 'All' ||
    filters.jobRole !== 'All' ||
    filters.workLocation !== 'All' ||
    filters.shiftPattern !== 'All';

  const formatCad = (val: number) => {
    if (val >= 1_000_000) return `CAD $${(val / 1_000_000).toFixed(2)}M`;
    return `CAD $${Math.round(val).toLocaleString()}`;
  };

  // Chart 1: Historical Attrition Trends by Snapshot Cohort
  const trendsData = useMemo(() => {
    const x = analytics.historicalTrends.map((t) => t.snapshotMonth);
    const yRate = analytics.historicalTrends.map((t) =>
      Number(t.attritionRatePct.toFixed(1))
    );
    const yCount = analytics.historicalTrends.map((t) => t.resignedCount);
    const obsCount = analytics.historicalTrends.map((t) => t.observedCount);

    return [
      {
        x,
        y: yCount,
        type: 'bar' as const,
        name: '90-Day Resignations',
        marker: { color: 'rgba(255, 107, 0, 0.25)', line: { color: '#FF6B00', width: 1 } },
        yaxis: 'y2',
        customdata: obsCount,
        hovertemplate:
          '<b>%{x} Cohort</b><br>Resignations: %{y} of %{customdata} sampled<extra></extra>',
      },
      {
        x,
        y: yRate,
        type: 'scatter' as const,
        mode: 'lines+markers' as const,
        name: '90-Day Attrition Rate (%)',
        line: { color: '#FF6B00', width: 2.5 },
        marker: { color: '#FF6B00', size: 7 },
        customdata: obsCount,
        hovertemplate:
          '<b>%{x} Cohort</b><br>Attrition Rate: %{y:.1f}% (n=%{customdata})<extra></extra>',
      },
    ];
  }, [analytics.historicalTrends]);

  // Chart 2: Attrition Rate by Department
  const deptAttritionData = useMemo(() => {
    const sorted = [...analytics.departmentAttrition].reverse();
    return [
      {
        y: sorted.map((d) => d.department),
        x: sorted.map((d) => Number(d.attritionRatePct.toFixed(1))),
        type: 'bar' as const,
        orientation: 'h' as const,
        marker: {
          color: sorted.map((d) =>
            d.attritionRatePct >= 33
              ? '#FF6B00'
              : d.attritionRatePct >= 27
              ? '#FF8C42'
              : '#06B6D4'
          ),
        },
        text: sorted.map(
          (d) =>
            `${d.attritionRatePct.toFixed(1)}% (${d.resignedCount}/${d.historicalCount})`
        ),
        textposition: 'outside' as const,
        hovertemplate:
          '<b>%{y}</b><br>Historical 90d Rate: %{x:.1f}%<extra></extra>',
      },
    ];
  }, [analytics.departmentAttrition]);

  // Chart 3: Job Satisfaction vs Historical Attrition
  const satAttritionData = useMemo(() => {
    const x = analytics.satisfactionVsAttrition.map((s) => s.label);
    return [
      {
        x,
        y: analytics.satisfactionVsAttrition.map((s) =>
          Number(s.attritionRatePct.toFixed(1))
        ),
        type: 'bar' as const,
        name: 'Attrition Rate (%)',
        marker: {
          color: ['#EF4444', '#F59E0B', '#FF8C42', '#06B6D4', '#10B981'],
        },
        customdata: analytics.satisfactionVsAttrition.map((s) => [
          s.resigned,
          s.total,
        ]),
        hovertemplate:
          '<b>Satisfaction %{x}</b><br>Attrition Rate: %{y:.1f}%<br>Exits: %{customdata[0]} / %{customdata[1]}<extra></extra>',
      },
    ];
  }, [analytics.satisfactionVsAttrition]);

  // Chart 4: Overtime & Workload Analysis (Grouped Bar by Overtime Band x Workload)
  const overtimeWorkloadData = useMemo(() => {
    const bands = ['0–10 hrs', '11–20 hrs', '21–30 hrs'];
    const palette = ['#10B981', '#06B6D4', '#8B5CF6', '#F59E0B', '#FF6B00'];
    return [1, 2, 3, 4, 5].map((wl, idx) => {
      const subset = bands.map((band) => {
        const cell = analytics.overtimeWorkloadMatrix.find(
          (m) => m.overtimeBand === band && m.workloadScore === wl
        );
        return cell ? Number(cell.attritionRatePct.toFixed(1)) : 0;
      });
      const counts = bands.map((band) => {
        const cell = analytics.overtimeWorkloadMatrix.find(
          (m) => m.overtimeBand === band && m.workloadScore === wl
        );
        return cell ? `${cell.resigned}/${cell.count}` : '0/0';
      });
      return {
        x: bands,
        y: subset,
        type: 'bar' as const,
        name: `Workload ${wl}/5`,
        marker: { color: palette[idx] },
        customdata: counts,
        hovertemplate: `<b>Workload ${wl}/5 · %{x}</b><br>Attrition Rate: %{y:.1f}% (%{customdata})<extra></extra>`,
      };
    });
  }, [analytics.overtimeWorkloadMatrix]);

  // Chart 5: Employee Retention Factors (Normalized Stayed vs Resigned Comparison + Pearson r)
  const retentionFactorsData = useMemo(() => {
    const factors = analytics.retentionFactors;
    const labels = factors.map(
      (f) => `${f.factor} (r=${f.correlation >= 0 ? '+' : ''}${f.correlation.toFixed(2)})`
    );
    // Compute % difference of Resigned vs Stayed so different units align cleanly on one chart
    const pctDiff = factors.map((f) =>
      f.avgStayed !== 0
        ? Number((((f.avgResigned - f.avgStayed) / f.avgStayed) * 100).toFixed(1))
        : 0
    );
    return [
      {
        y: [...labels].reverse(),
        x: [...pctDiff].reverse(),
        type: 'bar' as const,
        orientation: 'h' as const,
        marker: {
          color: [...pctDiff]
            .reverse()
            .map((v) => (v >= 0 ? '#FF6B00' : '#10B981')),
        },
        customdata: [...factors]
          .reverse()
          .map((f) => [
            f.avgStayed.toFixed(1),
            f.avgResigned.toFixed(1),
            f.unit,
          ]),
        hovertemplate:
          '<b>%{y}</b><br>Resigned vs Stayed: %{x:+.1f}%<br>Avg Stayed: %{customdata[0]} %{customdata[2]}<br>Avg Resigned: %{customdata[1]} %{customdata[2]}<extra></extra>',
      },
    ];
  }, [analytics.retentionFactors]);

  // Chart 6: Departmental Workforce Distribution (Current Active)
  const workforceDistData = useMemo(() => {
    const sorted = [...analytics.workforceDistribution].reverse();
    return [
      {
        y: sorted.map((d) => d.department),
        x: sorted.map((d) => d.headcount),
        type: 'bar' as const,
        orientation: 'h' as const,
        marker: {
          color: '#8B5CF6',
        },
        text: sorted.map(
          (d) => `${d.headcount} (${d.sharePct.toFixed(1)}%)`
        ),
        textposition: 'outside' as const,
        customdata: sorted.map((d) => [
          Math.round(d.avgSalaryCad).toLocaleString(),
          d.avgOvertime.toFixed(1),
        ]),
        hovertemplate:
          '<b>%{y}</b><br>Active Headcount: %{x}<br>Avg Salary: CAD $%{customdata[0]}<br>Avg Overtime: %{customdata[1]} hrs<extra></extra>',
      },
    ];
  }, [analytics.workforceDistribution]);

  // Chart 7: Correlation Heat Map
  const heatmapData = useMemo(() => {
    const { labels, z } = analytics.correlationMatrix;
    const textVals = z.map((row) => row.map((v) => v.toFixed(2)));
    const colorscale: Array<[number, string]> = [
      [0, '#06B6D4'],
      [0.5, theme === 'dark' ? '#1E2029' : '#F8F9FC'],
      [1, '#FF6B00'],
    ];
    return [
      {
        z,
        x: labels,
        y: labels,
        type: 'heatmap' as const,
        zmin: -1,
        zmax: 1,
        colorscale,
        text: textVals as unknown as string[],
        texttemplate: '%{text}',
        textfont: { size: 10 },
        hovertemplate:
          '<b>%{y} × %{x}</b><br>Pearson r = %{z:.3f}<extra></extra>',
      },
    ];
  }, [analytics.correlationMatrix, theme]);

  return (
    <div className="space-y-6">
      {/* Filter Toolbar */}
      <section className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 flex-1">
            <div>
              <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">
                Department
              </label>
              <select
                value={filters.department}
                onChange={(e) =>
                  onChangeFilters({
                    ...filters,
                    department: e.target.value,
                    jobRole: 'All',
                  })
                }
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#1E2029] px-3 py-2 text-sm text-[#171717] dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#FF6B00]"
              >
                <option value="All">All Departments</option>
                {dataset.departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">
                Job Role
              </label>
              <select
                value={filters.jobRole}
                onChange={(e) =>
                  onChangeFilters({ ...filters, jobRole: e.target.value })
                }
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#1E2029] px-3 py-2 text-sm text-[#171717] dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#FF6B00]"
              >
                <option value="All">All Job Roles</option>
                {availableRoles.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">
                Work Location
              </label>
              <select
                value={filters.workLocation}
                onChange={(e) =>
                  onChangeFilters({ ...filters, workLocation: e.target.value })
                }
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#1E2029] px-3 py-2 text-sm text-[#171717] dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#FF6B00]"
              >
                <option value="All">All Locations</option>
                {dataset.workLocations.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">
                Shift Pattern
              </label>
              <select
                value={filters.shiftPattern}
                onChange={(e) =>
                  onChangeFilters({ ...filters, shiftPattern: e.target.value })
                }
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#1E2029] px-3 py-2 text-sm text-[#171717] dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#FF6B00]"
              >
                <option value="All">All Shifts</option>
                {dataset.shiftPatterns.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() =>
                onChangeFilters({
                  department: 'All',
                  jobRole: 'All',
                  workLocation: 'All',
                  shiftPattern: 'All',
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-[#FF6B00] bg-[#FFF0E5] dark:bg-[#FF6B00]/15 hover:bg-[#FF6B00]/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Filters</span>
            </button>
          )}
        </div>
      </section>

      {/* 7 Executive KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Total Active Employees */}
        <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500 dark:text-neutral-400">
            <span>Total Active Employees</span>
            <Users className="h-4 w-4 text-[#FF6B00]" />
          </div>
          <div className="mt-2.5 font-display text-3xl font-bold text-[#171717] dark:text-white font-mono tabular-nums">
            {analytics.totalActiveEmployees}
          </div>
          <div className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
            Snapshot date {dataset.referenceDate}
          </div>
        </div>

        {/* 2. Recent Employee Resignations */}
        <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500 dark:text-neutral-400">
            <span>Recent Resignations</span>
            <UserMinus className="h-4 w-4 text-[#FF6B00]" />
          </div>
          <div className="mt-2.5 font-display text-3xl font-bold text-[#FF6B00] font-mono tabular-nums">
            {analytics.recentExitsCount}
          </div>
          <div className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
            Voluntary exits in Nov 2026
          </div>
        </div>

        {/* 3. Historical 90-Day Attrition Rate */}
        <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500 dark:text-neutral-400">
            <span>Historical 90-Day Attrition</span>
            <TrendingDown className="h-4 w-4 text-[#8B5CF6]" />
          </div>
          <div className="mt-2.5 font-display text-3xl font-bold text-[#171717] dark:text-white font-mono tabular-nums">
            {analytics.historicalAttritionRatePct.toFixed(1)}%
          </div>
          <div className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
            {analytics.historicalAttritionCount} exits / {analytics.eligibleHistoricalCount} eligible
          </div>
        </div>

        {/* 4. Average Employee Satisfaction */}
        <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500 dark:text-neutral-400">
            <span>Avg Employee Satisfaction</span>
            <HeartHandshake className="h-4 w-4 text-[#10B981]" />
          </div>
          <div className="mt-2.5 font-display text-3xl font-bold text-[#171717] dark:text-white font-mono tabular-nums">
            {analytics.avgSatisfaction.toFixed(2)}
            <span className="text-base font-normal text-neutral-400"> / 5</span>
          </div>
          <div className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
            Current active cohort mean
          </div>
        </div>

        {/* 5. Average Monthly Overtime */}
        <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500 dark:text-neutral-400">
            <span>Average Monthly Overtime</span>
            <Clock className="h-4 w-4 text-[#F59E0B]" />
          </div>
          <div className="mt-2.5 font-display text-3xl font-bold text-[#171717] dark:text-white font-mono tabular-nums">
            {analytics.avgOvertimeHours.toFixed(1)}
            <span className="text-base font-normal text-neutral-400"> hrs</span>
          </div>
          <div className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
            Last 30 days across active staff
          </div>
        </div>

        {/* 6. Expected Departures Next 90 Days */}
        <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500 dark:text-neutral-400">
            <span>Expected Departures (90d)</span>
            <Users className="h-4 w-4 text-[#06B6D4]" />
          </div>
          <div className="mt-2.5 font-display text-3xl font-bold text-[#171717] dark:text-white font-mono tabular-nums">
            {analytics.expectedDepartures90.toFixed(1)}
          </div>
          <div className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
            95% CI: {analytics.expectedDepartures90Ci[0].toFixed(1)}–{analytics.expectedDepartures90Ci[1].toFixed(1)} employees
          </div>
        </div>

        {/* 7. Estimated Employee Replacement Costs */}
        <div className="sm:col-span-2 bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500 dark:text-neutral-400">
            <span>Estimated Replacement Cost Exposure (90d Model)</span>
            <DollarSign className="h-4 w-4 text-[#FF6B00]" />
          </div>
          <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-2">
            <div className="font-display text-3xl font-bold text-[#171717] dark:text-white font-mono tabular-nums">
              {formatCad(analytics.estimatedReplacementCostCad)}
            </div>
            <div className="text-xs text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
              95% CI: {formatCad(analytics.estimatedReplacementCostCi[0])} – {formatCad(analytics.estimatedReplacementCostCi[1])}
            </div>
          </div>
          <div className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
            Sum of ML-predicted 90-day resignation probabilities multiplied by role replacement cost in CAD
          </div>
        </div>
      </section>

      {/* AI Executive Summary */}
      <section className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-neutral-200 dark:border-neutral-800">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-[#FFF0E5] dark:bg-[#FF6B00]/15 flex items-center justify-center text-[#FF6B00]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-[#171717] dark:text-white">
                Executive Intelligence Briefing
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Synthesized from filtered descriptive statistics and ML risk drivers · Association does not imply causation
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onRegenerateSummary}
            disabled={aiLoading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#FF6B00] hover:bg-[#e56000] text-white disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{aiLoading ? 'Generating Brief...' : 'Refresh AI Briefing'}</span>
          </button>
        </div>

        <div className="pt-4">
          {aiLoading ? (
            <div className="space-y-2.5 animate-pulse">
              <div className="h-4 bg-neutral-200 dark:bg-neutral-800 rounded w-3/4" />
              <div className="h-4 bg-neutral-200 dark:bg-neutral-800 rounded w-full" />
              <div className="h-4 bg-neutral-200 dark:bg-neutral-800 rounded w-5/6" />
            </div>
          ) : aiError ? (
            <div className="flex items-start gap-2.5 text-sm text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-lg p-3.5">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-medium">Executive summary unavailable</div>
                <div className="text-xs mt-0.5">{aiError}</div>
              </div>
            </div>
          ) : aiSummary ? (
            <div className="text-sm leading-relaxed text-neutral-700 dark:text-neutral-300 whitespace-pre-line">
              {aiSummary}
            </div>
          ) : (
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Click Refresh AI Briefing to generate an executive summary for the active workforce filter selection.
            </p>
          )}
        </div>
      </section>

      {/* Row 1 of Charts: Historical Attrition Trends & Attrition Rate by Department */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
          <div className="mb-2">
            <h3 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Historical Employee Attrition Trends
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              90-day attrition rate by snapshot cohort month (historical sample cohorts, not monthly headcounts)
            </p>
          </div>
          {analytics.historicalTrends.length === 0 ? (
            <div className="h-[310px] flex items-center justify-center text-sm text-neutral-500">
              No eligible historical records match the active filters.
            </div>
          ) : (
            <PlotlyChart
              theme={theme}
              height={310}
              data={trendsData}
              layout={{
                margin: { t: 24, r: 48, b: 48, l: 48 },
                legend: { orientation: 'h', y: 1.14, x: 0 },
                xaxis: { title: { text: 'Snapshot Cohort Month' } },
                yaxis: { title: { text: 'Attrition Rate (%)' }, rangemode: 'tozero' },
                yaxis2: {
                  title: { text: 'Resigned Count' },
                  overlaying: 'y',
                  side: 'right',
                  showgrid: false,
                  rangemode: 'tozero',
                },
              }}
            />
          )}
        </div>

        <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
          <div className="mb-2">
            <h3 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Historical 90-Day Attrition Rate by Department
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Observed attrition percentage among eligible historical records per department
            </p>
          </div>
          {analytics.departmentAttrition.length === 0 ? (
            <div className="h-[310px] flex items-center justify-center text-sm text-neutral-500">
              No departmental data available for active filters.
            </div>
          ) : (
            <PlotlyChart
              theme={theme}
              height={310}
              data={deptAttritionData}
              layout={{
                margin: { t: 16, r: 90, b: 42, l: 125 },
                xaxis: {
                  title: { text: '90-Day Attrition Rate (%)' },
                  range: [
                    0,
                    Math.max(
                      45,
                      ...analytics.departmentAttrition.map(
                        (d) => d.attritionRatePct * 1.25
                      )
                    ),
                  ],
                },
              }}
            />
          )}
        </div>
      </section>

      {/* Row 2 of Charts: Satisfaction vs Attrition & Overtime/Workload Analysis */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
          <div className="mb-2">
            <h3 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Job Satisfaction vs. Historical Attrition
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Observed 90-day resignation rate across job satisfaction ratings (1 = Very Low, 5 = Very High)
            </p>
          </div>
          <PlotlyChart
            theme={theme}
            height={310}
            data={satAttritionData}
            layout={{
              margin: { t: 20, r: 20, b: 48, l: 50 },
              xaxis: { title: { text: 'Job Satisfaction Rating' } },
              yaxis: { title: { text: 'Attrition Rate (%)' }, rangemode: 'tozero' },
            }}
          />
        </div>

        <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
          <div className="mb-2">
            <h3 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Overtime &amp; Workload Attrition Analysis
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Historical 90-day attrition rate grouped by 30-day overtime tier and workload score (1–5)
            </p>
          </div>
          <PlotlyChart
            theme={theme}
            height={310}
            data={overtimeWorkloadData}
            layout={{
              barmode: 'group',
              margin: { t: 28, r: 20, b: 48, l: 50 },
              legend: { orientation: 'h', y: 1.15, x: 0 },
              xaxis: { title: { text: 'Monthly Overtime Tier' } },
              yaxis: { title: { text: 'Attrition Rate (%)' }, rangemode: 'tozero' },
            }}
          />
        </div>
      </section>

      {/* Row 3 of Charts: Retention Factors & Departmental Workforce Distribution */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
          <div className="mb-2">
            <h3 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Employee Retention Factors (Resigned vs. Stayed Gap)
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Relative difference in factor averages for resigned vs. retained historical staff (associational, non-causal)
            </p>
          </div>
          <PlotlyChart
            theme={theme}
            height={320}
            data={retentionFactorsData}
            layout={{
              margin: { t: 16, r: 24, b: 48, l: 215 },
              xaxis: {
                title: { text: '% Difference (Resigned vs. Stayed)' },
                zeroline: true,
                zerolinewidth: 1.5,
              },
            }}
          />
        </div>

        <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
          <div className="mb-2">
            <h3 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Current Departmental Workforce Distribution
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Active headcount composition across Forge Oil &amp; Gas departments as of {dataset.referenceDate}
            </p>
          </div>
          <PlotlyChart
            theme={theme}
            height={320}
            data={workforceDistData}
            layout={{
              margin: { t: 16, r: 80, b: 42, l: 125 },
              xaxis: {
                title: { text: 'Active Headcount' },
                range: [
                  0,
                  Math.max(
                    10,
                    ...analytics.workforceDistribution.map((d) => d.headcount * 1.25)
                  ),
                ],
              },
            }}
          />
        </div>
      </section>

      {/* Row 4: Correlation Heat Map & Recent Exits Table */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
          <div className="mb-2">
            <h3 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Workforce Variable Correlation Heat Map
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Pairwise Pearson correlation (r) across eligible historical records · Statistical correlation only, not causation
            </p>
          </div>
          <PlotlyChart
            theme={theme}
            height={390}
            data={heatmapData}
            layout={{
              margin: { t: 16, r: 24, b: 84, l: 96 },
              xaxis: { tickangle: -30 },
            }}
          />
        </div>

        <div className="xl:col-span-5 bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Recent Voluntary Resignations (Nov 2026)
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Separate from the 240 active headcount and 600 historical training observations
            </p>

            <div className="mt-4 overflow-x-auto">
              {analytics.recentExitsList.length === 0 ? (
                <div className="py-10 text-center text-sm text-neutral-500">
                  No recent resignations match the active filters.
                </div>
              ) : (
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400">
                      <th className="py-2.5 pr-3 font-medium">ID</th>
                      <th className="py-2.5 pr-3 font-medium">Role &amp; Dept</th>
                      <th className="py-2.5 pr-3 font-medium">Exit Date</th>
                      <th className="py-2.5 text-right font-medium">Repl. Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/70">
                    {analytics.recentExitsList.map((exit) => (
                      <tr key={exit.Employee_ID}>
                        <td className="py-3 pr-3 font-mono font-medium text-[#FF6B00]">
                          {exit.Employee_ID}
                        </td>
                        <td className="py-3 pr-3">
                          <div className="font-medium text-[#171717] dark:text-white">
                            {exit.Job_Role}
                          </div>
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                            {exit.Department} · {exit.Work_Location}
                          </div>
                        </td>
                        <td className="py-3 pr-3 font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
                          {exit.Exit_Date}
                        </td>
                        <td className="py-3 text-right font-mono tabular-nums font-medium text-[#171717] dark:text-white">
                          CAD ${(exit.Estimated_Replacement_Cost_CAD ?? 0).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500 dark:text-neutral-400 space-y-1">
            <div className="font-medium text-neutral-700 dark:text-neutral-300">
              Methodological Note
            </div>
            <p className="leading-relaxed">
              Historical cohorts represent point-in-time snapshots evaluated over a 90-day follow-up window. Observed correlations reflect statistical association in synthetic records and do not prove causal mechanisms.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
