import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Clock,
  KeyRound,
  MapPin,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { getUploadUrl } from '../api/client';
import type { ItemResponse, MatchDetailResponse } from '../types';
import {
  formatCampusZone,
  formatScorePercent,
  formatTimestamp,
  getItemTypeMeta,
  getMatchStatusMeta,
  getScoreTier,
} from '../utils/formatters';
import { StatusBadge } from './StatusBadge';

interface MatchDetectivePanelProps {
  matches: MatchDetailResponse[];
  onStartVerification: (match: MatchDetailResponse) => void;
  onViewRecovery: (match: MatchDetailResponse) => void;
}

function ItemSummaryPane({
  item,
  fallbackLabel,
}: {
  item: ItemResponse | null;
  fallbackLabel: string;
}) {
  if (!item) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
        {fallbackLabel} summary unavailable.
      </div>
    );
  }

  const typeMeta = getItemTypeMeta(item.item_type);
  const zoneLabel = formatCampusZone(item.campus_zone);
  const imageUrl = item.image_filename ? getUploadUrl(item.image_filename) : '';

  return (
    <div className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-3.5">
      <div>
        <div className="flex items-center justify-between gap-2">
          <StatusBadge meta={typeMeta} />
          <span className="text-xs font-medium text-slate-700">{zoneLabel}</span>
        </div>

        <div className="mt-2.5 flex gap-3">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={`${typeMeta.label} item: ${item.title}`}
              className="h-14 w-14 shrink-0 rounded-lg border border-slate-200 object-cover"
              loading="lazy"
            />
          ) : null}
          <div className="min-w-0 flex-1">
            <h4 className="text-sm font-bold text-slate-900">{item.title}</h4>
            <p className="mt-0.5 line-clamp-2 text-xs text-slate-700">{item.description}</p>
          </div>
        </div>
      </div>

      <div className="mt-2.5 space-y-1 border-t border-slate-200/80 pt-2 text-[11px] text-slate-700">
        <div className="flex items-center gap-1.5">
          <MapPin className="h-3 w-3 shrink-0 text-indigo-700" aria-hidden="true" />
          <span className="truncate">{item.location_detail || zoneLabel}</span>
        </div>
        <div className="flex items-center gap-1.5 tabular-nums">
          <Clock className="h-3 w-3 shrink-0 text-slate-600" aria-hidden="true" />
          <span>{formatTimestamp(item.event_time)}</span>
        </div>
      </div>
    </div>
  );
}

function ScoreBreakdownBar({
  label,
  weightLabel,
  score,
  barClass,
}: {
  label: string;
  weightLabel: string;
  score: number;
  barClass: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  return (
    <div>
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-800">
          {label} <span className="text-slate-600">({weightLabel})</span>
        </span>
        <span className="font-bold tabular-nums text-slate-900">{clamped}%</span>
      </div>
      <div
        role="progressbar"
        aria-label={`${label} score`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
        className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-200"
      >
        <div
          className={`h-full rounded-full transition-all ${barClass}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}

/** Displays cross-modal DetectiveMatcherAgent pairs (>= 70% default) with weighted score breakdown and verification triggers. */
export function MatchDetectivePanel({
  matches,
  onStartVerification,
  onViewRecovery,
}: MatchDetectivePanelProps) {
  const [minThreshold, setMinThreshold] = useState<number>(70);
  const [statusFilter, setStatusFilter] = useState<string>('');

  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      if (m.overall_score < minThreshold) return false;
      if (statusFilter && m.status !== statusFilter) return false;
      return true;
    });
  }, [matches, minThreshold, statusFilter]);

  return (
    <section aria-labelledby="detective-matches-heading" className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="detective-matches-heading" className="text-lg font-bold text-slate-900">
            DetectiveMatcherAgent Cross-Modal Leads
          </h2>
          <p className="text-sm text-slate-700">
            Weighted scoring combines Spatial-Temporal proximity (35%), Visual color/photo traits (35%), and Semantic profile overlap (30%).
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label
              htmlFor="match-threshold-filter"
              className="block text-[11px] font-semibold text-slate-700"
            >
              Score Threshold
            </label>
            <select
              id="match-threshold-filter"
              aria-label="Score Threshold"
              value={minThreshold}
              onChange={(e) => setMinThreshold(Number(e.target.value))}
              className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
            >
              <option value={70}>Matches &ge; 70% (Detective Threshold)</option>
              <option value={85}>High Confidence &ge; 85%</option>
              <option value={0}>Show All Persisted Leads</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="match-status-filter"
              className="block text-[11px] font-semibold text-slate-700"
            >
              Match Status
            </label>
            <select
              id="match-status-filter"
              aria-label="Match Status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
            >
              <option value="">All Statuses</option>
              <option value="candidate">Candidate Match</option>
              <option value="verifying">Verifying Ownership</option>
              <option value="ready_for_pickup">Ready for Pickup</option>
              <option value="recovered">Recovered</option>
            </select>
          </div>
        </div>
      </div>

      {filteredMatches.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Sparkles className="mx-auto h-8 w-8 text-indigo-700" aria-hidden="true" />
          <h3 className="mt-3 text-base font-bold text-slate-900">
            No detective matches meet the current filter
          </h3>
          <p className="mt-1 text-sm text-slate-700">
            Try seeding demo cases or running &ldquo;Run Detective Match&rdquo; on an open case from the Case Board.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredMatches.map((match) => {
            const tier = getScoreTier(match.overall_score);
            const statusMeta = getMatchStatusMeta(match.status);
            const hasRecovery = Boolean(
              match.recovery ||
                match.status === 'ready_for_pickup' ||
                match.status === 'recovered'
            );

            return (
              <article
                key={match.id}
                aria-labelledby={`match-heading-${match.id}`}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-bold tabular-nums ${tier.badgeClass}`}
                    >
                      <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        {formatScorePercent(match.overall_score)} · {tier.label}
                      </span>
                    </span>
                    <StatusBadge meta={statusMeta} />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {hasRecovery ? (
                      <button
                        type="button"
                        onClick={() => onViewRecovery(match)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                      >
                        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>View Recovery PIN</span>
                      </button>
                    ) : match.status !== 'rejected' ? (
                      <button
                        type="button"
                        onClick={() => onStartVerification(match)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {match.verification && !match.verification.passed
                            ? `Resume Verification (${match.verification.attempts}/3)`
                            : 'Start Ownership Verification'}
                        </span>
                      </button>
                    ) : null}
                  </div>
                </div>

                <h3
                  id={`match-heading-${match.id}`}
                  className="mt-3 text-sm font-bold text-slate-900"
                >
                  {match.lost_item?.title ?? 'Lost Item'} ↔ {match.found_item?.title ?? 'Found Item'}
                </h3>

                <div className="mt-3 grid items-stretch gap-3 lg:grid-cols-[1fr_auto_1fr]">
                  <ItemSummaryPane item={match.lost_item} fallbackLabel="Lost item" />
                  <div
                    className="hidden items-center justify-center text-slate-500 lg:flex"
                    aria-hidden="true"
                  >
                    <ArrowLeftRight className="h-5 w-5" />
                  </div>
                  <ItemSummaryPane item={match.found_item} fallbackLabel="Found item" />
                </div>

                <div className="mt-4 grid gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 md:grid-cols-3">
                  <ScoreBreakdownBar
                    label="Spatial-Temporal"
                    weightLabel="35%"
                    score={match.spatial_temporal_score}
                    barClass={getScoreTier(match.spatial_temporal_score).barClass}
                  />
                  <ScoreBreakdownBar
                    label="Visual"
                    weightLabel="35%"
                    score={match.visual_score}
                    barClass={getScoreTier(match.visual_score).barClass}
                  />
                  <ScoreBreakdownBar
                    label="Semantic"
                    weightLabel="30%"
                    score={match.semantic_score}
                    barClass={getScoreTier(match.semantic_score).barClass}
                  />
                </div>

                <div className="mt-4 space-y-2.5">
                  <p className="text-sm text-slate-800">
                    <span className="font-semibold text-slate-900">Detective Rationale: </span>
                    {match.rationale}
                  </p>

                  {match.matching_signals.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5" aria-label="Matching signals">
                      {match.matching_signals.map((signal) => (
                        <span
                          key={signal}
                          className="rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-900"
                        >
                          {signal}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
