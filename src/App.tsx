import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { AttritionSimulator } from './components/AttritionSimulator';
import { ExecutiveDashboard } from './components/ExecutiveDashboard';
import { HeaderBar } from './components/HeaderBar';
import { PredictiveAnalytics } from './components/PredictiveAnalytics';
import { NavPage, Sidebar } from './components/Sidebar';
import { computeDashboardAnalytics } from './lib/analytics';
import { parseWorkforceCsv } from './lib/csvParser';
import {
  predictWorkforce,
  trainAttritionSuite,
  TrainedAttritionSuite,
} from './lib/mlPipeline';
import { DashboardFilters, DatasetSummary } from './types/workforce';

const DEFAULT_CSV_URL =
  '/assets/aistudio/Forge_Oil_and_Gas_Employee_Attrition_c10d79eb.csv';

const DEFAULT_FILTERS: DashboardFilters = {
  department: 'All',
  jobRole: 'All',
  workLocation: 'All',
  shiftPattern: 'All',
};

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('forge_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [activePage, setActivePage] = useState<NavPage>('executive');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [dataset, setDataset] = useState<DatasetSummary | null>(null);
  const [suite, setSuite] = useState<TrainedAttritionSuite | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const [filters, setFilters] = useState<DashboardFilters>(DEFAULT_FILTERS);

  const [aiSummary, setAiSummary] = useState<string>('');
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const initialBriefRequested = useRef(false);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('forge_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const ingestCsvText = useCallback((csvText: string, fileName: string) => {
    const parsed = parseWorkforceCsv(csvText, fileName);
    const trained = trainAttritionSuite(parsed);
    setDataset(parsed);
    setSuite(trained);
    setFilters(DEFAULT_FILTERS);
    setLoadError(null);
    initialBriefRequested.current = false;
  }, []);

  const loadDefaultDataset = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      let res = await fetch(DEFAULT_CSV_URL, { cache: 'no-store' });
      if (!res.ok) {
        res = await fetch('/api/dataset/default', { cache: 'no-store' });
      }
      if (!res.ok) {
        throw new Error(`Failed to fetch workforce dataset (HTTP ${res.status}).`);
      }
      const csvText = await res.text();
      ingestCsvText(csvText, 'Forge_Oil_and_Gas_Employee_Attrition.csv');
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Unable to load workforce attrition dataset.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [ingestCsvText]);

  useEffect(() => {
    loadDefaultDataset();
  }, [loadDefaultDataset]);

  const handleUploadCsv = async (file: File) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const text = await file.text();
      ingestCsvText(text, file.name);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? `CSV validation error: ${err.message}`
          : 'Unable to parse uploaded CSV.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const baselinePredictions = useMemo(() => {
    if (!dataset || !suite) return [];
    return predictWorkforce(dataset.current, suite);
  }, [dataset, suite]);

  const dashboardAnalytics = useMemo(() => {
    if (!dataset) return null;
    return computeDashboardAnalytics(dataset, filters, baselinePredictions);
  }, [dataset, filters, baselinePredictions]);

  const topModelDrivers = useMemo(() => {
    if (!suite) return [];
    return suite.model90.featureImportances.slice(0, 6);
  }, [suite]);

  const generateExecutiveBrief = useCallback(async () => {
    if (!dashboardAnalytics) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/insights/executive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filters,
          analytics: {
            totalActiveEmployees: dashboardAnalytics.totalActiveEmployees,
            recentExitsCount: dashboardAnalytics.recentExitsCount,
            eligibleHistoricalCount: dashboardAnalytics.eligibleHistoricalCount,
            historicalAttritionRatePct:
              dashboardAnalytics.historicalAttritionRatePct,
            avgSatisfaction: dashboardAnalytics.avgSatisfaction,
            avgOvertimeHours: dashboardAnalytics.avgOvertimeHours,
            expectedDepartures90: dashboardAnalytics.expectedDepartures90,
            expectedDepartures90Ci: dashboardAnalytics.expectedDepartures90Ci,
            estimatedReplacementCostCad:
              dashboardAnalytics.estimatedReplacementCostCad,
            departmentAttrition: dashboardAnalytics.departmentAttrition,
            retentionFactors: dashboardAnalytics.retentionFactors,
          },
          topModelDrivers: topModelDrivers.map((d) => ({
            label: d.label,
            coefficient: Number(d.coefficient.toFixed(3)),
            oddsRatio: Number(d.oddsRatio.toFixed(2)),
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Failed to generate AI executive summary.');
      }
      setAiSummary(json.summary);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Unable to generate AI executive briefing.'
      );
    } finally {
      setAiLoading(false);
    }
  }, [dashboardAnalytics, filters, topModelDrivers]);

  useEffect(() => {
    if (dashboardAnalytics && !initialBriefRequested.current) {
      initialBriefRequested.current = true;
      generateExecutiveBrief();
    }
  }, [dashboardAnalytics, generateExecutiveBrief]);

  return (
    <div className="min-h-screen flex bg-[#F8F9FC] dark:bg-[#0D0E12] text-[#171717] dark:text-[#F4F4F6] transition-colors duration-150">
      <Sidebar
        activePage={activePage}
        onSelectPage={setActivePage}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        counts={{
          historical: dataset?.historical.length ?? 0,
          current: dataset?.current.length ?? 0,
          recentExits: dataset?.recentExits.length ?? 0,
        }}
        referenceDate={dataset?.referenceDate ?? '2026-12-01'}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <HeaderBar
          activePage={activePage}
          fileName={dataset?.fileName ?? 'Loading dataset...'}
          theme={theme}
          onToggleTheme={() =>
            setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))
          }
          onUploadCsv={handleUploadCsv}
          onRefreshData={loadDefaultDataset}
          isRefreshing={isLoading}
          onOpenMobileNav={() => setMobileNavOpen(true)}
        />

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1480px] w-full mx-auto space-y-5">
          {loadError && (
            <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-4 flex items-start gap-3 text-sm text-red-700 dark:text-red-300">
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Dataset Loading Error</div>
                <div className="text-xs mt-0.5">{loadError}</div>
              </div>
            </div>
          )}

          {dataset && dataset.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/20 px-4 py-3 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                {dataset.warnings.map((w, i) => (
                  <div key={i}>{w}</div>
                ))}
              </div>
            </div>
          )}

          {isLoading && !dataset ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
              {[...Array(4)].map((_, i) => (
                <div
                  key={i}
                  className="h-32 rounded-xl bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800"
                />
              ))}
            </div>
          ) : dataset && suite && dashboardAnalytics ? (
            <>
              {activePage === 'executive' && (
                <ExecutiveDashboard
                  dataset={dataset}
                  filters={filters}
                  onChangeFilters={setFilters}
                  analytics={dashboardAnalytics}
                  topModelDrivers={topModelDrivers}
                  aiSummary={aiSummary}
                  aiLoading={aiLoading}
                  aiError={aiError}
                  onRegenerateSummary={generateExecutiveBrief}
                  theme={theme}
                />
              )}

              {activePage === 'predictive' && (
                <PredictiveAnalytics
                  dataset={dataset}
                  suite={suite}
                  baselinePredictions={baselinePredictions}
                  theme={theme}
                />
              )}

              {activePage === 'simulator' && (
                <AttritionSimulator
                  dataset={dataset}
                  suite={suite}
                  theme={theme}
                />
              )}
            </>
          ) : null}
        </main>
      </div>
    </div>
  );
}
