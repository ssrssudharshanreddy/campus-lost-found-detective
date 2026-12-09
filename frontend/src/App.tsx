import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { ApiError, getItemDetail } from './api/client';
import { AgentTraceLog } from './components/AgentTraceLog';
import { CampusZoneMap } from './components/CampusZoneMap';
import { CaseBoardSection } from './components/CaseBoardSection';
import { Header } from './components/Header';
import { MatchDetectivePanel } from './components/MatchDetectivePanel';
import { MetricsBar, type WorkspaceTabId } from './components/MetricsBar';
import { RecoveriesSection } from './components/RecoveriesSection';
import { ReportItemModal } from './components/ReportItemModal';
import { StatusBanners } from './components/StatusBanners';
import { VerificationModal } from './components/VerificationModal';
import { useCampusTrace } from './hooks/useCampusTrace';
import { useCaseFilters } from './hooks/useCaseFilters';
import type { ItemDetailResponse, ItemResponse, MatchDetailResponse, MatchResponse } from './types';
import { formatCampusZone } from './utils/formatters';

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTabId>('cases');
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [activeMatchForVerify, setActiveMatchForVerify] =
    useState<MatchDetailResponse | null>(null);
  const [highlightedRecoveryId, setHighlightedRecoveryId] = useState<string | null>(null);
  const [traceDrawerOpen, setTraceDrawerOpen] = useState(false);
  const [traceDetail, setTraceDetail] = useState<ItemDetailResponse | null>(null);
  const [traceLoading, setTraceLoading] = useState(false);
  const [traceError, setTraceError] = useState('');

  const {
    health, zones, desks, items, matches, recoveries, headerStats,
    isInitialLoading, isRefreshing, isSeeding, matchingItemId,
    globalError, setGlobalError, announcement, setAnnouncement, announce,
    fetchAllData, handleSeedDemo, handleRunMatch, registerCreatedItem,
    handleVerificationResult, handleRecoveryCompleted,
  } = useCampusTrace();

  const filters = useCaseFilters(items);

  const handleInspectItem = async (item: ItemResponse) => {
    setTraceDrawerOpen(true);
    setTraceLoading(true);
    setTraceError('');
    setTraceDetail(null);
    try {
      setTraceDetail(await getItemDetail(item.id));
    } catch (err) {
      setTraceError(
        err instanceof ApiError ? err.detail : 'Failed to load item details and traces.'
      );
    } finally {
      setTraceLoading(false);
    }
  };

  const handleMatchAndRefreshDrawer = async (itemId: string) => {
    await handleRunMatch(itemId);
    if (traceDrawerOpen && traceDetail?.item.id === itemId) {
      setTraceDetail(await getItemDetail(itemId));
    }
  };

  const openVerificationFromSummary = (match: MatchResponse) => {
    const full = matches.find((m) => m.id === match.id) ?? {
      ...match,
      verification: null,
      recovery: null,
    };
    setTraceDrawerOpen(false);
    setActiveMatchForVerify(full);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-indigo-700 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:ring-offset-2"
      >
        Skip to main content
      </a>

      <Header health={health} stats={headerStats} onOpenReportModal={() => setIsReportOpen(true)} />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl scroll-mt-4 px-4 py-6 focus:outline-none sm:px-6 lg:px-8"
      >
        <StatusBanners
          announcement={announcement}
          globalError={globalError}
          onDismissAnnouncement={() => setAnnouncement('')}
          onDismissError={() => setGlobalError('')}
        />

        <MetricsBar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          counts={{
            cases: items.length,
            matches: headerStats.matchCount,
            recoveries: recoveries.length,
            zones: zones.length,
          }}
          isRefreshing={isRefreshing}
          isSeeding={isSeeding}
          onRefresh={() => void fetchAllData(true)}
          onSeedDemo={() => void handleSeedDemo()}
        />

        {isInitialLoading ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white py-16">
            <Loader2 className="h-8 w-8 animate-spin text-indigo-700" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-slate-700">
              Loading CampusTrace AI Lost &amp; Found Detective…
            </p>
          </div>
        ) : (
          <>
            <div id="panel-cases" role="tabpanel" aria-labelledby="tab-cases" hidden={activeTab !== 'cases'}>
              {activeTab === 'cases' ? (
                <CaseBoardSection
                  items={items}
                  filteredItems={filters.filteredItems}
                  zones={zones}
                  typeFilter={filters.typeFilter}
                  zoneFilter={filters.zoneFilter}
                  categoryFilter={filters.categoryFilter}
                  statusFilter={filters.statusFilter}
                  searchQuery={filters.searchQuery}
                  hasActiveFilters={filters.hasActiveFilters}
                  isSeeding={isSeeding}
                  matchingItemId={matchingItemId}
                  onTypeFilterChange={filters.setTypeFilter}
                  onZoneFilterChange={filters.setZoneFilter}
                  onCategoryFilterChange={filters.setCategoryFilter}
                  onStatusFilterChange={filters.setStatusFilter}
                  onSearchQueryChange={filters.setSearchQuery}
                  onClearFilters={filters.clearFilters}
                  onSeedDemo={() => void handleSeedDemo()}
                  onInspectItem={(selected) => void handleInspectItem(selected)}
                  onRunMatch={(itemId) => void handleMatchAndRefreshDrawer(itemId)}
                />
              ) : null}
            </div>
            <div id="panel-matches" role="tabpanel" aria-labelledby="tab-matches" hidden={activeTab !== 'matches'}>
              {activeTab === 'matches' ? (
                <MatchDetectivePanel
                  matches={matches}
                  onStartVerification={(match) => setActiveMatchForVerify(match)}
                  onViewRecovery={(match) => {
                    if (match.recovery?.id) setHighlightedRecoveryId(match.recovery.id);
                    setActiveTab('recoveries');
                  }}
                />
              ) : null}
            </div>
            <div id="panel-recoveries" role="tabpanel" aria-labelledby="tab-recoveries" hidden={activeTab !== 'recoveries'}>
              {activeTab === 'recoveries' ? (
                <RecoveriesSection
                  recoveries={recoveries}
                  desks={desks}
                  highlightedRecoveryId={highlightedRecoveryId}
                  onGoToMatches={() => setActiveTab('matches')}
                  onRecoveryCompleted={(resp) => {
                    setHighlightedRecoveryId(resp.recovery.id);
                    void handleRecoveryCompleted(resp);
                  }}
                />
              ) : null}
            </div>
            <div id="panel-zones" role="tabpanel" aria-labelledby="tab-zones" hidden={activeTab !== 'zones'}>
              {activeTab === 'zones' ? (
                <CampusZoneMap
                  zones={zones}
                  desks={desks}
                  items={items}
                  selectedZone={filters.zoneFilter}
                  onFilterByZone={(zoneId) => {
                    filters.setZoneFilter(zoneId);
                    if (zoneId) {
                      setActiveTab('cases');
                      announce(`Filtered Case Board to ${formatCampusZone(zoneId)}.`);
                    } else {
                      announce('Cleared campus zone filter.');
                    }
                  }}
                />
              ) : null}
            </div>
          </>
        )}
      </main>

      <ReportItemModal
        isOpen={isReportOpen}
        onClose={() => setIsReportOpen(false)}
        zones={zones}
        onCreated={(result) => {
          if (filters.wouldHideItem(result.item)) filters.clearFilters();
          setActiveTab('cases');
          registerCreatedItem(result);
        }}
        onInspectMatches={() => setActiveTab('matches')}
      />

      <VerificationModal
        match={activeMatchForVerify}
        desks={desks}
        onClose={() => setActiveMatchForVerify(null)}
        onVerified={(res) => {
          if (res.passed && res.recovery) setHighlightedRecoveryId(res.recovery.id);
          void handleVerificationResult(res);
        }}
        onRecoveryCompleted={(resp) => {
          setHighlightedRecoveryId(resp.recovery.id);
          void handleRecoveryCompleted(resp);
        }}
        onOpenRecoveriesTab={() => setActiveTab('recoveries')}
      />

      <AgentTraceLog
        isOpen={traceDrawerOpen}
        onClose={() => setTraceDrawerOpen(false)}
        detail={traceDetail}
        isLoading={traceLoading}
        error={traceError}
        onRunMatch={(itemId) => void handleMatchAndRefreshDrawer(itemId)}
        onVerifyMatch={openVerificationFromSummary}
        isMatching={Boolean(traceDetail?.item && matchingItemId === traceDetail.item.id)}
      />
    </div>
  );
}
