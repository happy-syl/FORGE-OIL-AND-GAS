import { useRef } from 'react';
import {
  Menu,
  Moon,
  RefreshCw,
  Sun,
  Upload,
} from 'lucide-react';
import { NavPage } from './Sidebar';

interface HeaderBarProps {
  activePage: NavPage;
  fileName: string;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onUploadCsv: (file: File) => void;
  onRefreshData: () => void;
  isRefreshing: boolean;
  onOpenMobileNav: () => void;
}

const PAGE_TITLES: Record<NavPage, string> = {
  executive: 'Executive Dashboard',
  predictive: 'Predictive Analytics',
  simulator: 'Employee Attrition Simulator',
};

export function HeaderBar({
  activePage,
  fileName,
  theme,
  onToggleTheme,
  onUploadCsv,
  onRefreshData,
  isRefreshing,
  onOpenMobileNav,
}: HeaderBarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-[#14151B]/95 backdrop-blur-sm border-b border-neutral-200 dark:border-neutral-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 rounded-lg text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
            <span>Forge Oil and Gas</span>
            <span aria-hidden="true">/</span>
            <span className="truncate">{PAGE_TITLES[activePage]}</span>
          </div>
          <h1 className="font-display text-lg font-semibold text-[#171717] dark:text-white tracking-tight truncate">
            {PAGE_TITLES[activePage]}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <span
          className="hidden md:inline-block max-w-[220px] truncate text-xs font-mono text-neutral-500 dark:text-neutral-400 mr-1"
          title={fileName}
        >
          {fileName}
        </span>

        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onUploadCsv(file);
              e.target.value = '';
            }
          }}
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1D1F27] text-[#171717] dark:text-neutral-100 hover:border-[#FF6B00] hover:text-[#FF6B00] dark:hover:text-[#FF8C42] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>Upload CSV</span>
        </button>

        <button
          type="button"
          onClick={onRefreshData}
          disabled={isRefreshing}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1D1F27] text-[#171717] dark:text-neutral-100 hover:border-[#FF6B00] hover:text-[#FF6B00] dark:hover:text-[#FF8C42] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          title="Reload dataset and retrain models"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
          />
          <span className="hidden sm:inline">Refresh</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
          className="inline-flex items-center justify-center h-9 w-9 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1D1F27] text-neutral-700 dark:text-neutral-200 hover:border-[#FF6B00] hover:text-[#FF6B00] dark:hover:text-[#FF8C42] transition-colors shrink-0 cursor-pointer"
        >
          {theme === 'light' ? (
            <Moon className="h-4 w-4" />
          ) : (
            <Sun className="h-4 w-4" />
          )}
        </button>
      </div>
    </header>
  );
}
