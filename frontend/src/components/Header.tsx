import { CheckCircle2, PlusCircle, Radar, ShieldCheck, Sparkles } from 'lucide-react';
import type { HealthResponse } from '../types';
import { ExecutionModeBadge } from './StatusBadge';

export interface HeaderStats {
  totalCases: number;
  lostCases: number;
  foundCases: number;
  matchCount: number;
  readyRecoveries: number;
  completedRecoveries: number;
}

interface HeaderProps {
  health: HealthResponse | null;
  stats: HeaderStats;
  onOpenReportModal: () => void;
}

/** Semantic top header with brand identity, live AI mode badge, summary metrics, and primary CTA. */
export function Header({ health, stats, onOpenReportModal }: HeaderProps) {
  return (
    <header className="border-b border-slate-200 bg-white shadow-sm">
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3 sm:items-center">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-700 text-white shadow-sm"
              aria-hidden="true"
            >
              <Radar className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl font-bold tracking-tight text-slate-900">
                  CampusTrace AI
                </h1>
                <ExecutionModeBadge
                  mode={health?.execution_mode ?? 'deterministic_fallback'}
                  modelName={health?.gemini_configured ? health.gemini_model : undefined}
                />
              </div>
              <p className="mt-0.5 text-sm text-slate-700">
                The Lost &amp; Found Detective — Vision Profiling, Cross-Modal Matching &amp; Verified Safe-Handoff Desks
              </p>
            </div>
          </div>

          <nav aria-label="Primary actions" className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800">
              <div className="flex items-center gap-1.5 pr-2">
                <ShieldCheck className="h-4 w-4 text-slate-700" aria-hidden="true" />
                <span className="font-medium">Cases:</span>
                <span className="font-bold tabular-nums text-slate-900">{stats.totalCases}</span>
                <span className="text-slate-600 tabular-nums">
                  ({stats.lostCases}L / {stats.foundCases}F)
                </span>
              </div>
              <span className="text-slate-300" aria-hidden="true">
                |
              </span>
              <div className="flex items-center gap-1.5 px-1">
                <Sparkles className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                <span className="font-medium">Matches:</span>
                <span className="font-bold tabular-nums text-slate-900">{stats.matchCount}</span>
              </div>
              <span className="text-slate-300" aria-hidden="true">
                |
              </span>
              <div className="flex items-center gap-1.5 pl-1">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <span className="font-medium">Recoveries:</span>
                <span className="font-bold tabular-nums text-slate-900">
                  {stats.readyRecoveries + stats.completedRecoveries}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenReportModal}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
            >
              <PlusCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Report Lost / Found Item</span>
            </button>
          </nav>
        </div>
      </div>
    </header>
  );
}
