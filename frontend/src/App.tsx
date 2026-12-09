import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  KeyRound,
  LayoutGrid,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  ApiError,
  getCampusZones,
  getHealth,
  getItemDetail,
  listItems,
  listMatches,
  listRecoveries,
  rematchItem,
  seedDemoData,
} from './api/client';
import { AgentTraceLog } from './components/AgentTraceLog';
import { CampusZoneMap } from './components/CampusZoneMap';
import { Header, type HeaderStats } from './components/Header';
import { ItemCard } from './components/ItemCard';
import { MatchDetectivePanel } from './components/MatchDetectivePanel';
import { RecoveryDeskCard } from './components/RecoveryDeskCard';
import { ReportItemModal } from './components/ReportItemModal';
import { VerificationModal } from './components/VerificationModal';
import type {
  CampusZoneResponse,
  HealthResponse,
  ItemCreateResponse,
  ItemDetailResponse,
  ItemResponse,
  ItemType,
  MatchDetailResponse,
  MatchResponse,
  RecoveryCompleteResponse,
  RecoveryDetailResponse,
  SafeHandoffDeskResponse,
  VerificationSubmitResponse,
} from './types';
import {
  CATEGORY_LABELS,
  formatCampusZone,
  formatScorePercent,
} from './utils/formatters';

type TabId = 'cases' | 'matches' | 'recoveries' | 'zones';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'cases', label: 'Case Board' },
  { id: 'matches', label: 'Detective Matches' },
  { id: 'recoveries', label: 'Safe-Handoff Desks & PINs' },
  { id: 'zones', label: 'Campus Zones' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('cases');
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({
    cases: null,
    matches: null,
    recoveries: null,
    zones: null,
  });

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [zones, setZones] = useState<CampusZoneResponse[]>([]);
  const [desks, setDesks] = useState<SafeHandoffDeskResponse[]>([]);
  const [items, setItems] = useState<ItemResponse[]>([]);
  const [matches, setMatches] = useState<MatchDetailResponse[]>([]);
  const [recoveries, setRecoveries] = useState<RecoveryDetailResponse[]>([]);

  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [matchingItemId, setMatchingItemId] = useState<string | null>(null);
  const [globalError, setGlobalError] = useState('');

  // Filters for Case Board
  const [typeFilter, setTypeFilter] = useState<ItemType | ''>('');
  const [zoneFilter, setZoneFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals & Drawers
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [activeMatchForVerify, setActiveMatchForVerify] =
    useState<MatchDetailResponse | null>(null);
  const [highlightedRecoveryId, setHighlightedRecoveryId] = useState<string | null>(null);

  const [traceDrawerOpen, setTraceDrawerOpen] = useState(false);
  const [traceDetail, setTraceDetail] = useState<ItemDetailResponse | null>(null);
  const [traceLoading, setTraceLoading] = useState(false);
  const [traceError, setTraceError] = useState('');

  const sessionItemsRef = useRef<ItemResponse[]>([]);
  const sessionMatchesRef = useRef<MatchDetailResponse[]>([]);

  // Global aria-live announcement & visual status notice
  const [announcement, setAnnouncement] = useState('');

  const announce = useCallback((message: string) => {
    setAnnouncement('');
    window.requestAnimationFrame(() => {
      setAnnouncement(message);
    });
  }, []);

  const fetchAllData = useCallback(async (showRefreshingSpinner = true) => {
    if (showRefreshingSpinner) setIsRefreshing(true);
    setGlobalError('');
    try {
      const [healthData, campusData, itemsData, matchesData, recoveriesData] =
        await Promise.all([
          getHealth(),
          getCampusZones(),
          listItems(),
          listMatches(),
          listRecoveries(),
        ]);

      // Preserve items/matches submitted in this browser session if serverless /tmp cold-starts on another container.
      const seenItemIds = new Set(itemsData.map((entry) => entry.id));
      const mergedItems = [
        ...sessionItemsRef.current.filter((entry) => !seenItemIds.has(entry.id)),
        ...itemsData,
      ];

      const seenMatchIds = new Set(matchesData.map((entry) => entry.id));
      const mergedMatches = [
        ...sessionMatchesRef.current.filter((entry) => !seenMatchIds.has(entry.id)),
        ...matchesData,
      ];

      setHealth(healthData);
      setZones(campusData.zones);
      setDesks(campusData.desks);
      setItems(mergedItems);
      setMatches(mergedMatches);
      setRecoveries(recoveriesData);
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.detail
          : 'Failed to load CampusTrace AI workspace data. Ensure the FastAPI backend is running.';
      setGlobalError(message);
    } finally {
      setIsInitialLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchAllData(false);
  }, [fetchAllData]);

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter && item.item_type !== typeFilter) return false;
      if (zoneFilter && item.campus_zone !== zoneFilter) return false;
      if (categoryFilter && item.category !== categoryFilter) return false;
      if (statusFilter && item.status !== statusFilter) return false;
      if (query) {
        const haystack = [
          item.title,
          item.description,
          item.brand,
          item.primary_color,
          item.location_detail,
          item.category,
          ...item.distinguishing_features,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [items, typeFilter, zoneFilter, categoryFilter, statusFilter, searchQuery]);

  const headerStats: HeaderStats = useMemo(() => {
    let lostCases = 0;
    let foundCases = 0;
    for (const item of items) {
      if (item.item_type === 'lost') lostCases += 1;
      if (item.item_type === 'found') foundCases += 1;
    }
    const readyRecoveries = recoveries.filter((r) => r.status === 'pending_handoff').length;
    const completedRecoveries = recoveries.filter((r) => r.status === 'completed').length;
    const highConfidenceMatches = matches.filter((m) => m.overall_score >= 70).length;

    return {
      totalCases: items.length,
      lostCases,
      foundCases,
      matchCount: highConfidenceMatches,
      readyRecoveries,
      completedRecoveries,
    };
  }, [items, matches, recoveries]);

  const handleSeedDemo = async () => {
    setIsSeeding(true);
    setGlobalError('');
    try {
      const result = await seedDemoData(false);
      await fetchAllData(false);
      if (result.skipped) {
        announce(
          `Demo cases already present (${result.existing_items ?? items.length} active reports).`
        );
      } else {
        announce(
          `Seeded ${result.items_created} demo cases and discovered ${result.matches_created} detective matches.`
        );
      }
    } catch (err) {
      const message =
        err instanceof ApiError ? err.detail : 'Failed to seed demo cases.';
      setGlobalError(message);
    } finally {
      setIsSeeding(false);
    }
  };

  const handleInspectItem = async (item: ItemResponse) => {
    setTraceDrawerOpen(true);
    setTraceLoading(true);
    setTraceError('');
    setTraceDetail(null);
    try {
      const detail = await getItemDetail(item.id);
      setTraceDetail(detail);
    } catch (err) {
      const message =
        err instanceof ApiError ? err.detail : 'Failed to load item details and traces.';
      setTraceError(message);
    } finally {
      setTraceLoading(false);
    }
  };

  const handleRunMatch = async (itemId: string) => {
    setMatchingItemId(itemId);
    setGlobalError('');
    try {
      const res = await rematchItem(itemId);
      await fetchAllData(false);
      if (traceDrawerOpen && traceDetail?.item.id === itemId) {
        const refreshed = await getItemDetail(itemId);
        setTraceDetail(refreshed);
      }
      const topScore =
        res.matches.length > 0 ? formatScorePercent(res.matches[0].overall_score) : null;
      announce(
        res.matches.length > 0
          ? `DetectiveMatcherAgent found ${res.matches.length} match(es) for ${res.item.title} (top score ${topScore}).`
          : `DetectiveMatcherAgent finished scanning ${res.item.title}: no matches above 70% yet.`
      );
    } catch (err) {
      const message =
        err instanceof ApiError ? err.detail : 'Failed to run DetectiveMatcherAgent.';
      setGlobalError(message);
    } finally {
      setMatchingItemId(null);
    }
  };

  const handleItemCreated = (result: ItemCreateResponse) => {
    const detailMatches: MatchDetailResponse[] = result.matches.map((match) => ({
      ...match,
      verification: null,
      recovery: null,
    }));

    sessionItemsRef.current = [
      result.item,
      ...sessionItemsRef.current.filter((entry) => entry.id !== result.item.id),
    ];
    if (detailMatches.length > 0) {
      const newMatchIds = new Set(detailMatches.map((m) => m.id));
      sessionMatchesRef.current = [
        ...detailMatches,
        ...sessionMatchesRef.current.filter((entry) => !newMatchIds.has(entry.id)),
      ];
    }

    // Update UI state immediately without waiting for a second network round-trip.
    setItems((prev) => [
      result.item,
      ...prev.filter((entry) => entry.id !== result.item.id),
    ]);
    if (detailMatches.length > 0) {
      const newMatchIds = new Set(detailMatches.map((m) => m.id));
      setMatches((prev) => [
        ...detailMatches,
        ...prev.filter((entry) => !newMatchIds.has(entry.id)),
      ]);
    }

    // Clear any active filters that would hide the newly reported item on the Case Board.
    const hiddenByFilter =
      (typeFilter && result.item.item_type !== typeFilter) ||
      (zoneFilter && result.item.campus_zone !== zoneFilter) ||
      (categoryFilter && result.item.category !== categoryFilter) ||
      (statusFilter && result.item.status !== statusFilter) ||
      Boolean(
        searchQuery.trim() &&
          ![
            result.item.title,
            result.item.description,
            result.item.brand,
            result.item.primary_color,
            result.item.location_detail,
            result.item.category,
            ...result.item.distinguishing_features,
          ]
            .join(' ')
            .toLowerCase()
            .includes(searchQuery.trim().toLowerCase())
      );
    if (hiddenByFilter) {
      setTypeFilter('');
      setZoneFilter('');
      setCategoryFilter('');
      setStatusFilter('');
      setSearchQuery('');
    }
    setActiveTab('cases');

    const piiSuffix = result.item.pii_redacted ? ' Sensitive PII was automatically redacted.' : '';
    const matchSuffix =
      result.matches.length > 0
        ? ` ${result.matches.length} detective match(es) discovered immediately.`
        : '';
    announce(
      `VisionProfilerAgent profiled ${result.item.title} in ${formatCampusZone(result.item.campus_zone)}.${piiSuffix}${matchSuffix}`
    );

    void fetchAllData(false);
  };

  const handleVerificationResult = async (result: VerificationSubmitResponse) => {
    await fetchAllData(false);
    if (result.passed && result.recovery) {
      setHighlightedRecoveryId(result.recovery.id);
      announce(
        `Ownership verified (${formatScorePercent(result.overall_confidence)}). Assigned ${result.recovery.desk_name} with 6-digit Recovery PIN ${result.recovery.pickup_pin}.`
      );
    } else {
      announce(
        `Verification attempt ${result.attempts} of 3 scored ${formatScorePercent(result.overall_confidence)}. ${result.feedback}`
      );
    }
  };

  const handleRecoveryCompleted = async (response: RecoveryCompleteResponse) => {
    await fetchAllData(false);
    setHighlightedRecoveryId(response.recovery.id);
    announce(
      `Recovery PIN ${response.recovery.pickup_pin} confirmed at ${response.recovery.desk_name}. Case marked recovered.`
    );
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % TABS.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + TABS.length) % TABS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = TABS.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      const targetTab = TABS[nextIndex].id;
      setActiveTab(targetTab);
      tabRefs.current[targetTab]?.focus();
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

  const clearCaseFilters = () => {
    setTypeFilter('');
    setZoneFilter('');
    setCategoryFilter('');
    setStatusFilter('');
    setSearchQuery('');
  };

  const hasActiveFilters = Boolean(
    typeFilter || zoneFilter || categoryFilter || statusFilter || searchQuery.trim()
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-indigo-700 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:ring-offset-2"
      >
        Skip to main content
      </a>

      <Header
        health={health}
        stats={headerStats}
        onOpenReportModal={() => setIsReportOpen(true)}
      />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl scroll-mt-4 px-4 py-6 focus:outline-none sm:px-6 lg:px-8"
      >
        {/* Global polite live announcement region */}
        <div aria-live="polite" aria-atomic="true" className="mb-4">
          {announcement ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm text-indigo-950 shadow-sm">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-indigo-700" aria-hidden="true" />
                <span className="font-medium">{announcement}</span>
              </div>
              <button
                type="button"
                onClick={() => setAnnouncement('')}
                aria-label="Dismiss status announcement"
                className="rounded-md p-1 text-indigo-800 hover:bg-indigo-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>

        {globalError ? (
          <div
            role="alert"
            className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
              <span>{globalError}</span>
            </div>
            <button
              type="button"
              onClick={() => setGlobalError('')}
              aria-label="Dismiss error alert"
              className="rounded-md p-1 text-rose-800 hover:bg-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {/* Accessible Workspace View Switcher */}
        <div className="mb-6 flex flex-col gap-3 border-b border-slate-200 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="tablist"
            aria-label="CampusTrace AI Workspace Views"
            className="flex flex-wrap gap-2"
          >
            {TABS.map((tab, index) => {
              const isSelected = activeTab === tab.id;
              let badgeCount: number | null = null;
              if (tab.id === 'cases') badgeCount = items.length;
              if (tab.id === 'matches') badgeCount = headerStats.matchCount;
              if (tab.id === 'recoveries') badgeCount = recoveries.length;
              if (tab.id === 'zones') badgeCount = zones.length;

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
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, index)}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 ${
                    isSelected
                      ? 'bg-indigo-700 text-white shadow-sm'
                      : 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  {tab.id === 'cases' ? (
                    <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                  ) : tab.id === 'matches' ? (
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                  ) : tab.id === 'recoveries' ? (
                    <KeyRound className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{tab.label}</span>
                  {badgeCount !== null ? (
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${
                        isSelected
                          ? 'bg-indigo-900 text-white'
                          : 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      {badgeCount}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchAllData(true)}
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
              onClick={handleSeedDemo}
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

        {isInitialLoading ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white py-16">
            <Loader2 className="h-8 w-8 animate-spin text-indigo-700" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-slate-700">
              Loading CampusTrace AI Lost &amp; Found Detective…
            </p>
          </div>
        ) : (
          <>
            {/* Tab Panel 1: Case Board */}
            <div
              id="panel-cases"
              role="tabpanel"
              aria-labelledby="tab-cases"
              hidden={activeTab !== 'cases'}
            >
              {activeTab === 'cases' ? (
                <section aria-labelledby="case-board-heading" className="space-y-5">
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <h2 id="case-board-heading" className="text-lg font-bold text-slate-900">
                          Campus Lost &amp; Found Case Board
                        </h2>
                        <p className="text-sm text-slate-700">
                          Showing{' '}
                          <span className="font-bold tabular-nums">{filteredItems.length}</span> of{' '}
                          <span className="font-bold tabular-nums">{items.length}</span> profiled
                          reports (PII redacted publicly).
                        </p>
                      </div>

                      {hasActiveFilters ? (
                        <button
                          type="button"
                          onClick={clearCaseFilters}
                          className="inline-flex items-center gap-1 self-start rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Clear Filters</span>
                        </button>
                      ) : null}
                    </div>

                    <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                      <div>
                        <label
                          htmlFor="filter-search"
                          className="block text-xs font-semibold text-slate-800"
                        >
                          Search Cases
                        </label>
                        <div className="relative mt-1">
                          <Search
                            className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-500"
                            aria-hidden="true"
                          />
                          <input
                            id="filter-search"
                            type="search"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Title, color, brand…"
                            className="block w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="filter-type"
                          className="block text-xs font-semibold text-slate-800"
                        >
                          Report Type
                        </label>
                        <select
                          id="filter-type"
                          value={typeFilter}
                          onChange={(e) => setTypeFilter(e.target.value as ItemType | '')}
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                        >
                          <option value="">All (Lost &amp; Found)</option>
                          <option value="lost">Lost Only</option>
                          <option value="found">Found Only</option>
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="filter-zone"
                          className="block text-xs font-semibold text-slate-800"
                        >
                          Campus Zone
                        </label>
                        <select
                          id="filter-zone"
                          value={zoneFilter}
                          onChange={(e) => setZoneFilter(e.target.value)}
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                        >
                          <option value="">All Campus Zones</option>
                          {zones.map((zone) => (
                            <option key={zone.id} value={zone.id}>
                              {zone.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="filter-category"
                          className="block text-xs font-semibold text-slate-800"
                        >
                          Category
                        </label>
                        <select
                          id="filter-category"
                          value={categoryFilter}
                          onChange={(e) => setCategoryFilter(e.target.value)}
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                        >
                          <option value="">All Categories</option>
                          {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                            <option key={key} value={key}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="filter-status"
                          className="block text-xs font-semibold text-slate-800"
                        >
                          Status
                        </label>
                        <select
                          id="filter-status"
                          value={statusFilter}
                          onChange={(e) => setStatusFilter(e.target.value)}
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                        >
                          <option value="">All Statuses</option>
                          <option value="open">Open</option>
                          <option value="matched">Matched</option>
                          <option value="verifying">Verifying</option>
                          <option value="ready_for_pickup">Ready for Pickup</option>
                          <option value="recovered">Recovered</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {filteredItems.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                      <Search className="mx-auto h-8 w-8 text-slate-500" aria-hidden="true" />
                      <h3 className="mt-3 text-base font-bold text-slate-900">
                        {items.length === 0
                          ? 'No campus cases reported yet'
                          : 'No cases match the selected filters'}
                      </h3>
                      <p className="mt-1 text-sm text-slate-700">
                        {items.length === 0
                          ? 'Click "Seed Demo Cases" to load realistic campus lost & found pairs, or report a new item.'
                          : 'Try clearing one or more filters to view all active cases.'}
                      </p>
                      <div className="mt-4 flex flex-wrap justify-center gap-2">
                        {items.length === 0 ? (
                          <button
                            type="button"
                            onClick={handleSeedDemo}
                            disabled={isSeeding}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                          >
                            <Database className="h-4 w-4" aria-hidden="true" />
                            <span>Seed Demo Cases</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={clearCaseFilters}
                            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                          >
                            Reset Filters
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                      {filteredItems.map((item) => (
                        <ItemCard
                          key={item.id}
                          item={item}
                          onInspect={(selected) => void handleInspectItem(selected)}
                          onRunMatch={(selected) => void handleRunMatch(selected.id)}
                          isMatching={matchingItemId === item.id}
                        />
                      ))}
                    </div>
                  )}
                </section>
              ) : null}
            </div>

            {/* Tab Panel 2: Detective Matches */}
            <div
              id="panel-matches"
              role="tabpanel"
              aria-labelledby="tab-matches"
              hidden={activeTab !== 'matches'}
            >
              {activeTab === 'matches' ? (
                <MatchDetectivePanel
                  matches={matches}
                  onStartVerification={(match) => setActiveMatchForVerify(match)}
                  onViewRecovery={(match) => {
                    if (match.recovery?.id) {
                      setHighlightedRecoveryId(match.recovery.id);
                    }
                    setActiveTab('recoveries');
                  }}
                />
              ) : null}
            </div>

            {/* Tab Panel 3: Safe-Handoff Desks & PINs */}
            <div
              id="panel-recoveries"
              role="tabpanel"
              aria-labelledby="tab-recoveries"
              hidden={activeTab !== 'recoveries'}
            >
              {activeTab === 'recoveries' ? (
                <section aria-labelledby="recoveries-heading" className="space-y-5">
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    <h2 id="recoveries-heading" className="text-lg font-bold text-slate-900">
                      Safe-Handoff Desks &amp; 6-Digit Recovery PINs
                    </h2>
                    <p className="text-sm text-slate-700">
                      Verified claimants receive a 6-digit PIN and nearest staffed campus desk assignment. Desk staff enter the PIN below to finalize handoff.
                    </p>
                  </div>

                  {recoveries.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                      <KeyRound className="mx-auto h-8 w-8 text-indigo-700" aria-hidden="true" />
                      <h3 className="mt-3 text-base font-bold text-slate-900">
                        No Safe-Handoff Desk recoveries issued yet
                      </h3>
                      <p className="mt-1 text-sm text-slate-700">
                        Complete ownership verification on a Detective Match to generate a staffed desk assignment and 6-digit Recovery PIN.
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('matches')}
                        className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                      >
                        <Sparkles className="h-4 w-4" aria-hidden="true" />
                        <span>Go to Detective Matches</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {recoveries.map((recovery) => (
                        <RecoveryDeskCard
                          key={recovery.id}
                          recovery={recovery}
                          desks={desks}
                          highlighted={highlightedRecoveryId === recovery.id}
                          onCompleted={(resp) => void handleRecoveryCompleted(resp)}
                        />
                      ))}
                    </div>
                  )}
                </section>
              ) : null}
            </div>

            {/* Tab Panel 4: Campus Zones */}
            <div
              id="panel-zones"
              role="tabpanel"
              aria-labelledby="tab-zones"
              hidden={activeTab !== 'zones'}
            >
              {activeTab === 'zones' ? (
                <CampusZoneMap
                  zones={zones}
                  desks={desks}
                  items={items}
                  selectedZone={zoneFilter}
                  onFilterByZone={(zoneId) => {
                    setZoneFilter(zoneId);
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
        onCreated={(result) => handleItemCreated(result)}
        onInspectMatches={() => {
          setActiveTab('matches');
        }}
      />

      <VerificationModal
        match={activeMatchForVerify}
        desks={desks}
        onClose={() => setActiveMatchForVerify(null)}
        onVerified={(res) => void handleVerificationResult(res)}
        onRecoveryCompleted={(resp) => void handleRecoveryCompleted(resp)}
        onOpenRecoveriesTab={() => setActiveTab('recoveries')}
      />

      <AgentTraceLog
        isOpen={traceDrawerOpen}
        onClose={() => setTraceDrawerOpen(false)}
        detail={traceDetail}
        isLoading={traceLoading}
        error={traceError}
        onRunMatch={(itemId) => void handleRunMatch(itemId)}
        onVerifyMatch={openVerificationFromSummary}
        isMatching={Boolean(traceDetail?.item && matchingItemId === traceDetail.item.id)}
      />
    </div>
  );
}
