import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ApiError,
  getCampusZones,
  getHealth,
  listItems,
  listMatches,
  listRecoveries,
  rematchItem,
  seedDemoData,
} from '../api/client';
import type {
  CampusZoneResponse,
  HealthResponse,
  ItemCreateResponse,
  ItemResponse,
  MatchDetailResponse,
  RecoveryCompleteResponse,
  RecoveryDetailResponse,
  SafeHandoffDeskResponse,
  VerificationSubmitResponse,
} from '../types';
import { formatCampusZone, formatScorePercent } from '../utils/formatters';
import type { HeaderStats } from '../components/Header';

/** Central state and API orchestration hook for the CampusTrace AI workspace. */
export function useCampusTrace() {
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
  const [announcement, setAnnouncement] = useState('');

  const sessionItemsRef = useRef<ItemResponse[]>([]);
  const sessionMatchesRef = useRef<MatchDetailResponse[]>([]);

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

  const handleSeedDemo = useCallback(async () => {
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
      setGlobalError(err instanceof ApiError ? err.detail : 'Failed to seed demo cases.');
    } finally {
      setIsSeeding(false);
    }
  }, [announce, fetchAllData, items.length]);

  const handleRunMatch = useCallback(
    async (itemId: string) => {
      setMatchingItemId(itemId);
      setGlobalError('');
      try {
        const res = await rematchItem(itemId);
        await fetchAllData(false);
        const topScore =
          res.matches.length > 0 ? formatScorePercent(res.matches[0].overall_score) : null;
        announce(
          res.matches.length > 0
            ? `DetectiveMatcherAgent found ${res.matches.length} match(es) for ${res.item.title} (top score ${topScore}).`
            : `DetectiveMatcherAgent finished scanning ${res.item.title}: no matches above 70% yet.`
        );
        return res;
      } catch (err) {
        setGlobalError(
          err instanceof ApiError ? err.detail : 'Failed to run DetectiveMatcherAgent.'
        );
        return null;
      } finally {
        setMatchingItemId(null);
      }
    },
    [announce, fetchAllData]
  );

  const registerCreatedItem = useCallback(
    (result: ItemCreateResponse) => {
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

      setItems((prev) => [result.item, ...prev.filter((entry) => entry.id !== result.item.id)]);
      if (detailMatches.length > 0) {
        const newMatchIds = new Set(detailMatches.map((m) => m.id));
        setMatches((prev) => [
          ...detailMatches,
          ...prev.filter((entry) => !newMatchIds.has(entry.id)),
        ]);
      }

      const piiSuffix = result.item.pii_redacted ? ' Sensitive PII was automatically redacted.' : '';
      const matchSuffix =
        result.matches.length > 0
          ? ` ${result.matches.length} detective match(es) discovered immediately.`
          : '';
      announce(
        `VisionProfilerAgent profiled ${result.item.title} in ${formatCampusZone(result.item.campus_zone)}.${piiSuffix}${matchSuffix}`
      );
      void fetchAllData(false);
    },
    [announce, fetchAllData]
  );

  const handleVerificationResult = useCallback(
    async (result: VerificationSubmitResponse) => {
      await fetchAllData(false);
      if (result.passed && result.recovery) {
        announce(
          `Ownership verified (${formatScorePercent(result.overall_confidence)}). Assigned ${result.recovery.desk_name} with 6-digit Recovery PIN ${result.recovery.pickup_pin}.`
        );
      } else {
        announce(
          `Verification attempt ${result.attempts} of 3 scored ${formatScorePercent(result.overall_confidence)}. ${result.feedback}`
        );
      }
    },
    [announce, fetchAllData]
  );

  const handleRecoveryCompleted = useCallback(
    async (response: RecoveryCompleteResponse) => {
      await fetchAllData(false);
      announce(
        `Recovery PIN ${response.recovery.pickup_pin} confirmed at ${response.recovery.desk_name}. Case marked recovered.`
      );
    },
    [announce, fetchAllData]
  );

  return {
    health,
    zones,
    desks,
    items,
    matches,
    recoveries,
    headerStats,
    isInitialLoading,
    isRefreshing,
    isSeeding,
    matchingItemId,
    globalError,
    setGlobalError,
    announcement,
    setAnnouncement,
    announce,
    fetchAllData,
    handleSeedDemo,
    handleRunMatch,
    registerCreatedItem,
    handleVerificationResult,
    handleRecoveryCompleted,
  };
}
