import { useRef, type KeyboardEvent } from 'react';
import {
  Database,
  KeyRound,
  LayoutGrid,
  Loader2,
  MapPin,
  RefreshCw,
  Sparkles,
} from 'lucide-react';

export type WorkspaceTabId = 'cases' | 'matches' | 'recoveries' | 'zones';

const TABS: Array<{ id: WorkspaceTabId; label: string }> = [
  { id: 'cases', label: 'Case Board' },
  { id: 'matches', label: 'Detective Matches' },
  { id: 'recoveries', label: 'Safe-Handoff Desks & PINs' },
  { id: 'zones', label: 'Campus Zones' },
];

interface MetricsBarProps {
  activeTab: WorkspaceTabId;
  onSelectTab: (tab: WorkspaceTabId) => void;
  counts: Record<WorkspaceTabId, number>;
  isRefreshing: boolean;
  isSeeding: boolean;
  onRefresh: () => void;
  onSeedDemo: () => void;
}

function renderTabIcon(tabId: WorkspaceTabId) {
  switch (tabId) {
    case 'cases':
      return <LayoutGrid className="h-4 w-4" aria-hidden="true" />;
    case 'matches':
      return <Sparkles className="h-4 w-4" aria-hidden="true" />;
    case 'recoveries':
      return <KeyRound className="h-4 w-4" aria-hidden="true" />;
    case 'zones':
      return <MapPin className="h-4 w-4" aria-hidden="true" />;
  }
}

/** Accessible keyboard-navigable workspace tablist and quick refresh/seed toolbar. */
export function MetricsBar({
  activeTab,
  onSelectTab,
  counts,
  isRefreshing,
  isSeeding,
  onRefresh,
  onSeedDemo,
}: MetricsBarProps) {
  const tabRefs = useRef<Record<WorkspaceTabId, HTMLButtonElement | null>>({
    cases: null,
    matches: null,
    recoveries: null,
    zones: null,
  });

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = TABS.length - 1;

    if (nextIndex !== null) {
      event.preventDefault();
      const targetTab = TABS[nextIndex].id;
      onSelectTab(targetTab);
      tabRefs.current[targetTab]?.focus();
    }
  };

  return (
    <div className="mb-6 flex flex-col gap-3 border-b border-slate-200 pb-3 sm:flex-row sm:items-center sm:justify-between">
      <div
        role="tablist"
        aria-label="CampusTrace AI Workspace Views"
        className="flex flex-wrap gap-2"
      >
        {TABS.map((tab, index) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el;
              }}
              id={`tab-${tab.id}`}
              role="tab"
              type="button"
              aria-selected={isSelected}
              aria-controls={`panel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => onSelectTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 ${
                isSelected
                  ? 'bg-indigo-700 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-100'
              }`}
            >
              {renderTabIcon(tab.id)}
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${
                  isSelected ? 'bg-indigo-900 text-white' : 'bg-slate-100 text-slate-800'
                }`}
              >
                {counts[tab.id]}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </button>

        <button
          type="button"
          onClick={onSeedDemo}
          disabled={isSeeding}
          className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-900 hover:bg-indigo-100 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
        >
          {isSeeding ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Database className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>{isSeeding ? 'Seeding…' : 'Seed Demo Cases'}</span>
        </button>
      </div>
    </div>
  );
}
