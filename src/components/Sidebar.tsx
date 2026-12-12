import {
  Activity,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  SlidersHorizontal,
  X,
} from 'lucide-react';

export type NavPage = 'executive' | 'predictive' | 'simulator';

interface SidebarProps {
  activePage: NavPage;
  onSelectPage: (page: NavPage) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  counts: {
    historical: number;
    current: number;
    recentExits: number;
  };
  referenceDate: string;
}

const NAV_ITEMS: Array<{
  id: NavPage;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  {
    id: 'executive',
    label: 'Executive Dashboard',
    icon: LayoutDashboard,
  },
  {
    id: 'predictive',
    label: 'Predictive Analytics',
    icon: Activity,
  },
  {
    id: 'simulator',
    label: 'Employee Attrition Simulator',
    icon: SlidersHorizontal,
  },
];

export function Sidebar({
  activePage,
  onSelectPage,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  counts,
  referenceDate,
}: SidebarProps) {
  const sidebarContent = (isMobile: boolean) => (
    <div className="flex h-full flex-col justify-between bg-white dark:bg-[#14151B] border-r border-neutral-200 dark:border-neutral-800 select-none">
      <div>
        {/* Brand lockup */}
        <div
          className={`flex items-center ${
            collapsed && !isMobile ? 'justify-center px-3' : 'justify-between px-5'
          } h-16 border-b border-neutral-200 dark:border-neutral-800`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#FF6B00] text-white shadow-sm">
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 2c1.8 3.2 4.5 5.4 4.5 9.2a4.5 4.5 0 1 1-9 0c0-2.1.8-4 2.1-5.6" />
                <path d="M12 10.5c1 1.4 1.8 2.5 1.8 4a1.8 1.8 0 1 1-3.6 0c0-1 .5-1.8 1.8-4Z" />
              </svg>
            </div>
            {(!collapsed || isMobile) && (
              <div className="min-w-0">
                <div className="font-display text-base font-bold tracking-tight text-[#171717] dark:text-white whitespace-nowrap truncate">
                  Forge Oil &amp; Gas
                </div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400 whitespace-nowrap truncate">
                  Calgary HQ · Workforce AI
                </div>
              </div>
            )}
          </div>

          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="p-2 rounded-lg text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          ) : (
            !collapsed && (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Collapse sidebar"
                className="p-1.5 rounded-md text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            )
          )}
        </div>

        {/* Expand button when collapsed */}
        {collapsed && !isMobile && (
          <div className="flex justify-center pt-3">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Expand sidebar"
              className="p-2 rounded-lg text-neutral-500 hover:text-[#FF6B00] hover:bg-[#FFF0E5] dark:hover:bg-neutral-800 transition-colors"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Navigation - exactly 3 items */}
        <nav aria-label="Primary navigation" className="px-3 pt-5 space-y-1.5">
          {(!collapsed || isMobile) && (
            <div className="px-3 pb-1.5 text-[11px] font-medium text-neutral-400 dark:text-neutral-500">
              Analytics Workspace
            </div>
          )}
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectPage(item.id);
                  if (isMobile) onCloseMobile();
                }}
                title={collapsed && !isMobile ? item.label : undefined}
                className={`w-full flex items-center ${
                  collapsed && !isMobile ? 'justify-center px-2' : 'px-3'
                } py-2.5 rounded-lg text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] ${
                  isActive
                    ? 'bg-[#FFF0E5] text-[#FF6B00] dark:bg-[#FF6B00]/15 dark:text-[#FF8C42]'
                    : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800/70 hover:text-[#171717] dark:hover:text-white'
                }`}
              >
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 ${
                    isActive
                      ? 'text-[#FF6B00] dark:text-[#FF8C42]'
                      : 'text-neutral-500 dark:text-neutral-400'
                  }`}
                />
                {(!collapsed || isMobile) && (
                  <span className="ml-3 whitespace-nowrap truncate">
                    {item.label}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Dataset separation footer */}
      {(!collapsed || isMobile) && (
        <div className="p-4 border-t border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500 dark:text-neutral-400 space-y-1.5">
          <div className="font-medium text-neutral-700 dark:text-neutral-300">
            Reporting Snapshot · {referenceDate}
          </div>
          <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
            <span>Historical</span>
            <span className="text-neutral-900 dark:text-neutral-200 font-medium">
              {counts.historical}
            </span>
          </div>
          <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
            <span>Current Active</span>
            <span className="text-neutral-900 dark:text-neutral-200 font-medium">
              {counts.current}
            </span>
          </div>
          <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
            <span>Recent Exits</span>
            <span className="text-[#FF6B00] font-medium">
              {counts.recentExits}
            </span>
          </div>
          <div className="pt-1 text-[11px] text-neutral-400 dark:text-neutral-500 leading-snug">
            Synthetic demonstration dataset. Records are separated by cohort type.
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-200 ease-out ${
          collapsed ? 'w-[76px]' : 'w-[264px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{sidebarContent(false)}</div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 w-[272px] max-w-[85vw] h-full">
            {sidebarContent(true)}
          </div>
        </div>
      )}
    </>
  );
}
