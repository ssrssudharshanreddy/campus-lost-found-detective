import { useId, useState } from 'react';
import {
  AlertCircle,
  Clock,
  Loader2,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { getUploadUrl } from '../api/client';
import type {
  AgentTraceResponse,
  ItemDetailResponse,
  MatchResponse,
} from '../types';
import {
  formatCampusZone,
  formatCategory,
  formatScorePercent,
  formatTimestamp,
  getItemStatusMeta,
  getItemTypeMeta,
} from '../utils/formatters';
import { AccessibleDialog } from './AccessibleModal';
import { AgentIdentityBadge, ExecutionModeBadge, StatusBadge } from './StatusBadge';

interface AgentTraceLogProps {
  isOpen: boolean;
  onClose: () => void;
  detail: ItemDetailResponse | null;
  isLoading: boolean;
  error: string;
  onRunMatch: (itemId: string) => void;
  onVerifyMatch: (match: MatchResponse) => void;
  isMatching?: boolean;
}

function formatPayloadValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number' || typeof value === 'string') return String(value);
  if (Array.isArray(value)) {
    return value.length > 0 ? value.map((v) => String(v)).join(', ') : 'None';
  }
  return JSON.stringify(value);
}

function TraceEntryCard({ trace }: { trace: AgentTraceResponse }) {
  const payloadEntries = Object.entries(trace.payload ?? {}).filter(
    ([key]) => !key.toLowerCase().includes('hidden')
  );

  return (
    <li className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AgentIdentityBadge agentName={trace.agent_name} />
        <ExecutionModeBadge mode={trace.execution_mode} compact />
      </div>

      <p className="mt-2.5 text-sm font-medium text-slate-900">{trace.summary}</p>

      <p className="mt-1 flex items-center gap-1.5 text-xs tabular-nums text-slate-600">
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{formatTimestamp(trace.created_at)}</span>
      </p>

      {payloadEntries.length > 0 ? (
        <details className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-2">
          <summary className="cursor-pointer text-xs font-semibold text-indigo-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2">
            Inspect Sanitized Trace Payload ({payloadEntries.length} fields)
          </summary>
          <dl className="mt-2.5 space-y-1.5 border-t border-slate-100 pt-2 text-xs">
            {payloadEntries.map(([key, value]) => (
              <div key={key} className="grid grid-cols-[120px_1fr] gap-2">
                <dt className="truncate font-mono text-[11px] font-semibold text-slate-700">
                  {key}
                </dt>
                <dd className="break-words text-slate-900">{formatPayloadValue(value)}</dd>
              </div>
            ))}
          </dl>
        </details>
      ) : null}
    </li>
  );
}

/** Accessible slide-over drawer displaying item dossier, linked matches, and chronological AgentTrace logs. */
export function AgentTraceLog({
  isOpen,
  onClose,
  detail,
  isLoading,
  error,
  onRunMatch,
  onVerifyMatch,
  isMatching = false,
}: AgentTraceLogProps) {
  const headingId = useId();
  const [imageError, setImageError] = useState(false);

  const item = detail?.item ?? null;
  const traces = detail?.traces ?? [];
  const matches = detail?.matches ?? [];
  const chronologicalTraces = [...traces].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );

  return (
    <AccessibleDialog
      isOpen={isOpen}
      onClose={onClose}
      labelledBy={headingId}
      variant="drawer"
      maxWidthClass="max-w-xl"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <div>
          <h2 id={headingId} className="text-lg font-bold text-slate-900">
            Case Inspection &amp; Agent Trace Log
          </h2>
          <p className="text-xs text-slate-700">
            Autonomous multi-agent reasoning &amp; audit trail for this report.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close case inspection drawer"
          className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm font-medium text-slate-700">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-700" aria-hidden="true" />
            <span>Loading case details and agent traces…</span>
          </div>
        ) : error ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : item ? (
          <>
            <section aria-labelledby="drawer-item-summary-heading" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge meta={getItemTypeMeta(item.item_type)} />
                  <StatusBadge meta={getItemStatusMeta(item.status)} />
                </div>
                <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700">
                  {formatCategory(item.category)}
                </span>
              </div>

              <div className="flex gap-3.5">
                {item.image_filename && !imageError ? (
                  <img
                    src={getUploadUrl(item.image_filename)}
                    alt={`${item.item_type} item photo: ${item.title}`}
                    onError={() => setImageError(true)}
                    className="h-24 w-24 shrink-0 rounded-xl border border-slate-200 object-cover"
                  />
                ) : null}
                <div className="min-w-0 flex-1">
                  <h3 id="drawer-item-summary-heading" className="text-base font-bold text-slate-900">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-sm text-slate-700">{item.description}</p>
                </div>
              </div>

              {item.pii_redacted ? (
                <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" aria-hidden="true" />
                  <div>
                    <span className="font-semibold">PII Redacted: </span>
                    <span>{item.redaction_notes.join(' · ') || 'Personal data masked'}</span>
                  </div>
                </div>
              ) : null}

              <dl className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 sm:grid-cols-2">
                <div className="flex items-start gap-1.5">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-700" aria-hidden="true" />
                  <div>
                    <dt className="font-semibold text-slate-900">Campus Zone</dt>
                    <dd>
                      {formatCampusZone(item.campus_zone)}
                      {item.location_detail ? ` · ${item.location_detail}` : ''}
                    </dd>
                  </div>
                </div>
                <div className="flex items-start gap-1.5">
                  <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-600" aria-hidden="true" />
                  <div>
                    <dt className="font-semibold text-slate-900">Reported Event Time</dt>
                    <dd className="tabular-nums">{formatTimestamp(item.event_time)}</dd>
                  </div>
                </div>
              </dl>

              {item.status !== 'recovered' ? (
                <button
                  type="button"
                  disabled={isMatching}
                  onClick={() => onRunMatch(item.id)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:cursor-not-allowed disabled:bg-indigo-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                >
                  {isMatching ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Running DetectiveMatcherAgent…</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      <span>Re-Run DetectiveMatcherAgent</span>
                    </>
                  )}
                </button>
              ) : null}
            </section>

            <section aria-labelledby="drawer-matches-heading" className="space-y-2.5">
              <h3 id="drawer-matches-heading" className="text-sm font-bold text-slate-900">
                Linked Detective Matches ({matches.length})
              </h3>
              {matches.length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-700">
                  No persisted matches for this item yet.
                </p>
              ) : (
                <ul className="space-y-2">
                  {matches.map((match) => {
                    const other =
                      item.item_type === 'lost' ? match.found_item : match.lost_item;
                    return (
                      <li
                        key={match.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-slate-900">
                            {other?.title || 'Matched Item'} ·{' '}
                            <span className="tabular-nums text-indigo-800">
                              {formatScorePercent(match.overall_score)}
                            </span>
                          </p>
                          <p className="mt-0.5 text-slate-700">{match.rationale}</p>
                        </div>
                        {match.status !== 'recovered' && match.status !== 'rejected' ? (
                          <button
                            type="button"
                            onClick={() => onVerifyMatch(match)}
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Verify Ownership</span>
                          </button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section aria-labelledby="drawer-traces-heading" className="space-y-2.5">
              <h3 id="drawer-traces-heading" className="text-sm font-bold text-slate-900">
                Chronological Agent Execution Traces ({chronologicalTraces.length})
              </h3>
              {chronologicalTraces.length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-700">
                  No agent traces recorded yet.
                </p>
              ) : (
                <ol className="space-y-3">
                  {chronologicalTraces.map((trace) => (
                    <TraceEntryCard key={trace.id} trace={trace} />
                  ))}
                </ol>
              )}
            </section>
          </>
        ) : null}
      </div>
    </AccessibleDialog>
  );
}
