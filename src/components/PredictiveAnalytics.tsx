import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Box,
  ChevronDown,
  ChevronUp,
  Grid,
  RotateCcw,
  Sliders,
} from 'lucide-react';
import {
  aggregateForecasts,
  generate3DSurfaceData,
  predictWorkforce,
  TrainedAttritionSuite,
} from '../lib/mlPipeline';
import {
  DatasetSummary,
  WhatIfAdjustments,
  WorkforcePrediction,
} from '../types/workforce';
import { PlotlyChart } from './PlotlyChart';

interface PredictiveAnalyticsProps {
  dataset: DatasetSummary;
  suite: TrainedAttritionSuite;
  baselinePredictions: WorkforcePrediction[];
  theme: 'light' | 'dark';
}

const DEFAULT_WHAT_IF: WhatIfAdjustments = {
  salaryIncreasePct: 0,
  overtimeReductionPct: 0,
  satisfactionGain: 0,
  workloadReduction: 0,
  managerSupportGain: 0,
};

export function PredictiveAnalytics({
  dataset,
  suite,
  baselinePredictions,
  theme,
}: PredictiveAnalyticsProps) {
  const [perfExpanded, setPerfExpanded] = useState(false);
  const [surfaceView, setSurfaceView] = useState<'3d' | '2d'>('3d');
  const [whatIf, setWhatIf] = useState<WhatIfAdjustments>(DEFAULT_WHAT_IF);

  const baselineAggregate = useMemo(
    () => aggregateForecasts(baselinePredictions, suite),
    [baselinePredictions, suite]
  );

  const hasWhatIfChanges =
    whatIf.salaryIncreasePct !== 0 ||
    whatIf.overtimeReductionPct !== 0 ||
    whatIf.satisfactionGain !== 0 ||
    whatIf.workloadReduction !== 0 ||
    whatIf.managerSupportGain !== 0;

  const simulatedPredictions = useMemo(() => {
    if (!hasWhatIfChanges) return baselinePredictions;
    return predictWorkforce(dataset.current, suite, whatIf);
  }, [dataset.current, suite, whatIf, hasWhatIfChanges, baselinePredictions]);

  const simulatedAggregate = useMemo(
    () => aggregateForecasts(simulatedPredictions, suite),
    [simulatedPredictions, suite]
  );

  const surfaceData = useMemo(
    () => generate3DSurfaceData(dataset.current, suite),
    [dataset.current, suite]
  );

  const formatCad = (val: number) => {
    if (val >= 1_000_000) return `CAD $${(val / 1_000_000).toFixed(2)}M`;
    return `CAD $${Math.round(val).toLocaleString()}`;
  };

  // Key model drivers chart
  const topDrivers = useMemo(
    () => suite.model90.featureImportances.slice(0, 12),
    [suite]
  );

  const driverChartData = useMemo(() => {
    const rev = [...topDrivers].reverse();
    return [
      {
        y: rev.map((d) => d.label),
        x: rev.map((d) => Number(d.coefficient.toFixed(3))),
        type: 'bar' as const,
        orientation: 'h' as const,
        marker: {
          color: rev.map((d) => (d.coefficient >= 0 ? '#FF6B00' : '#10B981')),
        },
        customdata: rev.map((d) => [d.oddsRatio.toFixed(2)]),
        hovertemplate:
          '<b>%{y}</b><br>Standardized Log-Odds: %{x:+.3f}<br>Odds Ratio: %{customdata[0]}x<extra></extra>',
      },
    ];
  }, [topDrivers]);

  // Departmental forecast chart
  const deptForecastChartData = useMemo(() => {
    const sorted = [...baselineAggregate.byDepartment].reverse();
    return [
      {
        y: sorted.map((d) => d.department),
        x: sorted.map((d) => Number(d.expectedDepartures90.toFixed(2))),
        type: 'bar' as const,
        orientation: 'h' as const,
        name: 'Expected Departures (90d)',
        marker: { color: '#FF6B00' },
        customdata: sorted.map((d) => [
          d.headcount,
          d.expectedRate90Pct.toFixed(1),
          Math.round(d.expectedCostCad90).toLocaleString(),
        ]),
        hovertemplate:
          '<b>%{y}</b><br>Expected Departures (90d): %{x:.1f} of %{customdata[0]} (%{customdata[1]}%)<br>Exposure: CAD $%{customdata[2]}<extra></extra>',
      },
    ];
  }, [baselineAggregate.byDepartment]);

  // 3D Surface or 2D Contour plot
  const surfaceColorscale: Array<[number, string]> = [
    [0.0, '#10B981'],
    [0.35, '#FACC15'],
    [0.7, '#FF8C42'],
    [1.0, '#EF4444'],
  ];

  const surfacePlotData = useMemo(() => {
    if (surfaceView === '3d') {
      return [
        {
          type: 'surface' as const,
          x: surfaceData.overtimeGrid,
          y: surfaceData.satisfactionGrid,
          z: surfaceData.zProbabilities,
          colorscale: surfaceColorscale,
          cmin: 0,
          cmax: 85,
          colorbar: {
            title: { text: 'Prob (%)' },
            thickness: 14,
            len: 0.75,
          },
          hovertemplate:
            'Overtime: %{x} hrs/30d<br>Satisfaction: %{y}/5<br>90d Attrition Prob: <b>%{z:.1f}%</b><extra></extra>',
        },
      ];
    }
    return [
      {
        type: 'contour' as const,
        x: surfaceData.overtimeGrid,
        y: surfaceData.satisfactionGrid,
        z: surfaceData.zProbabilities,
        colorscale: surfaceColorscale,
        zmin: 0,
        zmax: 85,
        contours: {
          coloring: 'heatmap' as const,
          showlabels: true,
          labelfont: { size: 11, color: '#171717' },
        },
        colorbar: {
          title: { text: 'Prob (%)' },
          thickness: 14,
        },
        hovertemplate:
          'Overtime: %{x} hrs/30d<br>Satisfaction: %{y}/5<br>90d Attrition Prob: <b>%{z:.1f}%</b><extra></extra>',
      },
    ];
  }, [surfaceView, surfaceData]);

  // What-If comparison chart
  const whatIfComparisonData = useMemo(() => {
    const horizons = ['30 Days', '60 Days', '90 Days'];
    const baseVals = baselineAggregate.horizons.map((h) =>
      Number(h.expectedDepartures.toFixed(1))
    );
    const simVals = simulatedAggregate.horizons.map((h) =>
      Number(h.expectedDepartures.toFixed(1))
    );
    return [
      {
        x: horizons,
        y: baseVals,
        type: 'bar' as const,
        name: 'Baseline Forecast',
        marker: { color: '#71717A' },
      },
      {
        x: horizons,
        y: simVals,
        type: 'bar' as const,
        name: 'What-If Scenario',
        marker: { color: '#FF6B00' },
      },
    ];
  }, [baselineAggregate, simulatedAggregate]);

  const base90 = baselineAggregate.horizons.find((h) => h.horizonDays === 90)!;
  const sim90 = simulatedAggregate.horizons.find((h) => h.horizonDays === 90)!;
  const depDelta90 = sim90.expectedDepartures - base90.expectedDepartures;
  const costDelta90 = sim90.expectedCostCad - base90.expectedCostCad;

  return (
    <div className="space-y-6">
      {/* Horizon Forecast Cards: 30, 60, 90 Days */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {baselineAggregate.horizons.map((h) => (
          <div
            key={h.horizonDays}
            className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                {h.horizonDays}-Day Workforce Forecast
              </span>
              <Activity
                className={`h-4 w-4 ${
                  h.horizonDays === 90
                    ? 'text-[#FF6B00]'
                    : h.horizonDays === 60
                    ? 'text-[#8B5CF6]'
                    : 'text-[#06B6D4]'
                }`}
              />
            </div>

            {!h.supported ? (
              <div className="mt-3 text-xs text-amber-600 dark:text-amber-400 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{h.unsupportedReason}</span>
              </div>
            ) : (
              <>
                <div className="mt-2.5 flex items-baseline gap-2.5">
                  <span className="font-display text-3xl font-bold text-[#171717] dark:text-white font-mono tabular-nums">
                    {h.expectedDepartures.toFixed(1)}
                  </span>
                  <span className="text-xs font-mono text-neutral-500 dark:text-neutral-400 tabular-nums">
                    expected departures ({h.ratePct.toFixed(1)}%)
                  </span>
                </div>
                <div className="mt-1 text-xs font-mono text-neutral-500 dark:text-neutral-400 tabular-nums">
                  95% CI: {h.departuresCiLow.toFixed(1)} – {h.departuresCiHigh.toFixed(1)} staff
                </div>

                <div className="mt-4 pt-3 border-t border-neutral-100 dark:border-neutral-800 flex items-baseline justify-between">
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">
                    Financial Exposure
                  </span>
                  <span className="font-mono text-sm font-semibold text-[#FF6B00] tabular-nums">
                    {formatCad(h.expectedCostCad)}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-neutral-400 dark:text-neutral-500 text-right tabular-nums">
                  CI: {formatCad(h.costCiLow)} – {formatCad(h.costCiHigh)}
                </div>
              </>
            )}
          </div>
        ))}
      </section>

      {/* Collapsible Model Performance Section */}
      <section className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setPerfExpanded((v) => !v)}
          className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors cursor-pointer"
        >
          <div>
            <div className="font-display text-sm font-semibold text-[#171717] dark:text-white">
              ML Model Performance &amp; Validation Diagnostics (Chronological Split)
            </div>
            <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 font-mono tabular-nums">
              L2-Regularized Logistic Regression · 90d ROC-AUC:{' '}
              {suite.model90.metrics.rocAuc.toFixed(3)} · Accuracy:{' '}
              {(suite.model90.metrics.accuracy * 100).toFixed(1)}% · Train/Test:{' '}
              {suite.model90.metrics.trainCount}/{suite.model90.metrics.testCount}
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-[#FF6B00] shrink-0">
            <span>{perfExpanded ? 'Hide Details' : 'Inspect Metrics'}</span>
            {perfExpanded ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </div>
        </button>

        {perfExpanded && (
          <div className="px-5 pb-5 pt-2 border-t border-neutral-200 dark:border-neutral-800 space-y-4">
            <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
              Models are trained chronologically (earliest 80% snapshots for training, latest 20% for held-out evaluation). Median/mode imputation, one-hot categorical encoding, and z-score standardization are fitted strictly on training data. Identifiers, snapshot/hire/exit dates, employment status, outcomes, replacement cost, and protected attributes are excluded from features.
            </p>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400">
                    <th className="py-2 pr-3 font-medium">Horizon</th>
                    <th className="py-2 pr-3 font-medium">Train / Test</th>
                    <th className="py-2 pr-3 font-medium">Test Date Range</th>
                    <th className="py-2 pr-3 text-right font-medium">Accuracy</th>
                    <th className="py-2 pr-3 text-right font-medium">Precision</th>
                    <th className="py-2 pr-3 text-right font-medium">Recall</th>
                    <th className="py-2 pr-3 text-right font-medium">F1</th>
                    <th className="py-2 pr-3 text-right font-medium">ROC-AUC</th>
                    <th className="py-2 text-right font-medium">Matrix (TP/FP/TN/FN)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/70 font-mono tabular-nums">
                  {[suite.model90, suite.model60, suite.model30].map((m) => (
                    <tr key={m.horizonDays}>
                      <td className="py-2.5 pr-3 font-sans font-semibold text-[#171717] dark:text-white">
                        {m.horizonDays}-Day Model
                      </td>
                      {!m.supported ? (
                        <td
                          colSpan={8}
                          className="py-2.5 text-amber-600 dark:text-amber-400 font-sans"
                        >
                          {m.unsupportedReason}
                        </td>
                      ) : (
                        <>
                          <td className="py-2.5 pr-3">
                            {m.metrics.trainCount} / {m.metrics.testCount}
                          </td>
                          <td className="py-2.5 pr-3 text-neutral-500 dark:text-neutral-400">
                            {m.metrics.testDateRange[0]} → {m.metrics.testDateRange[1]}
                          </td>
                          <td className="py-2.5 pr-3 text-right">
                            {(m.metrics.accuracy * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 pr-3 text-right">
                            {(m.metrics.precision * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 pr-3 text-right">
                            {(m.metrics.recall * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 pr-3 text-right">
                            {(m.metrics.f1 * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 pr-3 text-right font-semibold text-[#FF6B00]">
                            {m.metrics.rocAuc.toFixed(3)}
                          </td>
                          <td className="py-2.5 text-right text-neutral-500 dark:text-neutral-400">
                            {m.metrics.confusionMatrix.tp}/
                            {m.metrics.confusionMatrix.fp}/
                            {m.metrics.confusionMatrix.tn}/
                            {m.metrics.confusionMatrix.fn}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-neutral-400 dark:text-neutral-500">
              Note: Classification metrics use a 0.50 probability decision threshold; for shorter horizons with lower base rates (e.g., 30-day exits ~8.5%), individual probabilities rarely cross 0.50, making ROC-AUC and probability calibration (used in expected departure sums) the primary quality indicators.
            </p>
          </div>
        )}
      </section>

      {/* Departmental Forecast & Key Model Drivers */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
          <div className="mb-3">
            <h2 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Forecasted Departmental Attrition &amp; Cost Exposure
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Expected 90-day departures summed from current active workforce probabilities
            </p>
          </div>

          <PlotlyChart
            theme={theme}
            height={280}
            data={deptForecastChartData}
            layout={{
              margin: { t: 10, r: 24, b: 42, l: 125 },
              xaxis: { title: { text: 'Expected 90-Day Departures (Headcount)' } },
            }}
          />

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400">
                  <th className="py-2 pr-3 font-medium">Department</th>
                  <th className="py-2 pr-3 text-right font-medium">Active</th>
                  <th className="py-2 pr-3 text-right font-medium">30d Exp.</th>
                  <th className="py-2 pr-3 text-right font-medium">60d Exp.</th>
                  <th className="py-2 pr-3 text-right font-medium">90d Exp.</th>
                  <th className="py-2 pr-3 text-right font-medium">90d Rate</th>
                  <th className="py-2 text-right font-medium">90d Cost Exposure</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/70 font-mono tabular-nums">
                {baselineAggregate.byDepartment.map((d) => (
                  <tr key={d.department}>
                    <td className="py-2 pr-3 font-sans font-medium text-[#171717] dark:text-white">
                      {d.department}
                    </td>
                    <td className="py-2 pr-3 text-right">{d.headcount}</td>
                    <td className="py-2 pr-3 text-right text-neutral-600 dark:text-neutral-300">
                      {d.expectedDepartures30.toFixed(1)}
                    </td>
                    <td className="py-2 pr-3 text-right text-neutral-600 dark:text-neutral-300">
                      {d.expectedDepartures60.toFixed(1)}
                    </td>
                    <td className="py-2 pr-3 text-right font-semibold text-[#FF6B00]">
                      {d.expectedDepartures90.toFixed(1)}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {d.expectedRate90Pct.toFixed(1)}%
                    </td>
                    <td className="py-2 text-right font-medium text-[#171717] dark:text-white">
                      {formatCad(d.expectedCostCad90)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-5 bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Key Factors Associated with 90-Day Attrition
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Standardized logistic log-odds coefficients (+ increases attrition odds, - reduces odds)
            </p>
          </div>
          <PlotlyChart
            theme={theme}
            height={460}
            data={driverChartData}
            layout={{
              margin: { t: 16, r: 20, b: 48, l: 175 },
              xaxis: {
                title: { text: 'Standardized Log-Odds Weight (β)' },
                zeroline: true,
                zerolinewidth: 1.5,
              },
            }}
          />
          <p className="text-[11px] text-neutral-400 dark:text-neutral-500 pt-2 border-t border-neutral-100 dark:border-neutral-800">
            Coefficients summarize statistical associations learned from historical snapshots and do not imply isolated causal effects.
          </p>
        </div>
      </section>

      {/* Interactive 3D Attrition Probability Surface + 2D Alternative */}
      <section className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-neutral-200 dark:border-neutral-800">
          <div>
            <h2 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Attrition Probability Surface: Monthly Overtime × Job Satisfaction
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Computed via live model inference across grid points using a {surfaceData.representativeSummary}
            </p>
          </div>

          <div className="inline-flex items-center p-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 shrink-0">
            <button
              type="button"
              onClick={() => setSurfaceView('3d')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                surfaceView === '3d'
                  ? 'bg-white dark:bg-[#171717] text-[#FF6B00] shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white'
              }`}
            >
              <Box className="h-3.5 w-3.5" />
              <span>3D Surface</span>
            </button>
            <button
              type="button"
              onClick={() => setSurfaceView('2d')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                surfaceView === '2d'
                  ? 'bg-white dark:bg-[#171717] text-[#FF6B00] shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white'
              }`}
            >
              <Grid className="h-3.5 w-3.5" />
              <span>2D Contour Map</span>
            </button>
          </div>
        </div>

        <div className="pt-3">
          {surfaceView === '3d' ? (
            <PlotlyChart
              theme={theme}
              height={470}
              data={surfacePlotData}
              layout={{
                margin: { t: 10, r: 10, b: 10, l: 10 },
                scene: {
                  xaxis: {
                    title: { text: 'Overtime (hrs / 30d)' },
                    gridcolor:
                      theme === 'dark'
                        ? 'rgba(255,255,255,0.12)'
                        : 'rgba(0,0,0,0.1)',
                  },
                  yaxis: {
                    title: { text: 'Job Satisfaction (1–5)' },
                    gridcolor:
                      theme === 'dark'
                        ? 'rgba(255,255,255,0.12)'
                        : 'rgba(0,0,0,0.1)',
                  },
                  zaxis: {
                    title: { text: '90d Attrition Prob (%)' },
                    range: [0, 85],
                    gridcolor:
                      theme === 'dark'
                        ? 'rgba(255,255,255,0.12)'
                        : 'rgba(0,0,0,0.1)',
                  },
                  camera: {
                    eye: { x: 1.55, y: -1.55, z: 1.05 },
                  },
                },
              }}
            />
          ) : (
            <PlotlyChart
              theme={theme}
              height={430}
              data={surfacePlotData}
              layout={{
                margin: { t: 20, r: 40, b: 56, l: 64 },
                xaxis: { title: { text: 'Monthly Overtime Hours (Last 30 Days)' } },
                yaxis: { title: { text: 'Job Satisfaction Score (1–5)' } },
              }}
            />
          )}
        </div>
      </section>

      {/* What-If Policy & Retention Analysis */}
      <section className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-neutral-200 dark:border-neutral-800">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-[#FFF0E5] dark:bg-[#FF6B00]/15 flex items-center justify-center text-[#FF6B00]">
              <Sliders className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-[#171717] dark:text-white">
                Workforce What-If Scenario Modeling
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Model-based sensitivity scenarios across all {dataset.current.length} active staff — not guaranteed causal effects
              </p>
            </div>
          </div>

          {hasWhatIfChanges && (
            <button
              type="button"
              onClick={() => setWhatIf(DEFAULT_WHAT_IF)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#FF6B00] bg-[#FFF0E5] dark:bg-[#FF6B00]/15 hover:bg-[#FF6B00]/20 transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Scenario</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Sliders */}
          <div className="lg:col-span-5 space-y-4">
            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">
                  Across-the-Board Salary Increase
                </span>
                <span className="font-mono font-semibold text-[#FF6B00] tabular-nums">
                  +{whatIf.salaryIncreasePct}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={20}
                step={1}
                value={whatIf.salaryIncreasePct}
                onChange={(e) =>
                  setWhatIf({
                    ...whatIf,
                    salaryIncreasePct: Number(e.target.value),
                  })
                }
                className="w-full forge-slider bg-neutral-200 dark:bg-neutral-700"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">
                  Monthly Overtime Reduction
                </span>
                <span className="font-mono font-semibold text-[#FF6B00] tabular-nums">
                  -{whatIf.overtimeReductionPct}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={60}
                step={5}
                value={whatIf.overtimeReductionPct}
                onChange={(e) =>
                  setWhatIf({
                    ...whatIf,
                    overtimeReductionPct: Number(e.target.value),
                  })
                }
                className="w-full forge-slider bg-neutral-200 dark:bg-neutral-700"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">
                  Job Satisfaction Improvement (capped at 5.0)
                </span>
                <span className="font-mono font-semibold text-[#FF6B00] tabular-nums">
                  +{whatIf.satisfactionGain.toFixed(1)} pts
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={2}
                step={0.2}
                value={whatIf.satisfactionGain}
                onChange={(e) =>
                  setWhatIf({
                    ...whatIf,
                    satisfactionGain: Number(e.target.value),
                  })
                }
                className="w-full forge-slider bg-neutral-200 dark:bg-neutral-700"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">
                  Workload Score Reduction (floor 1.0)
                </span>
                <span className="font-mono font-semibold text-[#FF6B00] tabular-nums">
                  -{whatIf.workloadReduction.toFixed(1)} pts
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={2}
                step={0.2}
                value={whatIf.workloadReduction}
                onChange={(e) =>
                  setWhatIf({
                    ...whatIf,
                    workloadReduction: Number(e.target.value),
                  })
                }
                className="w-full forge-slider bg-neutral-200 dark:bg-neutral-700"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">
                  Manager Support Improvement (capped at 5.0)
                </span>
                <span className="font-mono font-semibold text-[#FF6B00] tabular-nums">
                  +{whatIf.managerSupportGain.toFixed(1)} pts
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={2}
                step={0.2}
                value={whatIf.managerSupportGain}
                onChange={(e) =>
                  setWhatIf({
                    ...whatIf,
                    managerSupportGain: Number(e.target.value),
                  })
                }
                className="w-full forge-slider bg-neutral-200 dark:bg-neutral-700"
              />
            </div>
          </div>

          {/* Comparison Outcomes */}
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-4 bg-[#F8F9FC] dark:bg-[#1D1F27]">
                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                  90d Departures (Baseline → Sim)
                </div>
                <div className="mt-1.5 font-mono text-lg font-bold text-[#171717] dark:text-white tabular-nums">
                  {base90.expectedDepartures.toFixed(1)} →{' '}
                  <span className="text-[#FF6B00]">
                    {sim90.expectedDepartures.toFixed(1)}
                  </span>
                </div>
                <div
                  className={`mt-1 text-xs font-mono tabular-nums ${
                    depDelta90 <= 0 ? 'text-[#10B981]' : 'text-[#FF6B00]'
                  }`}
                >
                  {depDelta90 >= 0 ? '+' : ''}
                  {depDelta90.toFixed(1)} departures
                </div>
              </div>

              <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-4 bg-[#F8F9FC] dark:bg-[#1D1F27]">
                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                  90d Cost Exposure (Simulated)
                </div>
                <div className="mt-1.5 font-mono text-lg font-bold text-[#171717] dark:text-white tabular-nums">
                  {formatCad(sim90.expectedCostCad)}
                </div>
                <div className="mt-1 text-xs font-mono text-neutral-500 dark:text-neutral-400 tabular-nums">
                  Base: {formatCad(base90.expectedCostCad)}
                </div>
              </div>

              <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-4 bg-[#F8F9FC] dark:bg-[#1D1F27]">
                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                  Estimated Cost Impact
                </div>
                <div
                  className={`mt-1.5 font-mono text-lg font-bold tabular-nums ${
                    costDelta90 <= 0 ? 'text-[#10B981]' : 'text-[#FF6B00]'
                  }`}
                >
                  {costDelta90 <= 0 ? '-' : '+'}
                  {formatCad(Math.abs(costDelta90))}
                </div>
                <div className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                  90-day replacement delta
                </div>
              </div>
            </div>

            <PlotlyChart
              theme={theme}
              height={240}
              data={whatIfComparisonData}
              layout={{
                barmode: 'group',
                margin: { t: 24, r: 20, b: 40, l: 48 },
                legend: { orientation: 'h', y: 1.15, x: 0 },
                yaxis: { title: { text: 'Expected Departures' }, rangemode: 'tozero' },
              }}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
