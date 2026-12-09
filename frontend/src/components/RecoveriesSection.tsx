import { KeyRound, Sparkles } from 'lucide-react';
import type {
  RecoveryCompleteResponse,
  RecoveryDetailResponse,
  SafeHandoffDeskResponse,
} from '../types';
import { RecoveryDeskCard } from './RecoveryDeskCard';

interface RecoveriesSectionProps {
  recoveries: RecoveryDetailResponse[];
  desks: SafeHandoffDeskResponse[];
  highlightedRecoveryId: string | null;
  onGoToMatches: () => void;
  onRecoveryCompleted: (response: RecoveryCompleteResponse) => void;
}

/** Tab panel listing active and completed Safe-Handoff Desk recoveries with 6-digit PINs. */
export function RecoveriesSection({
  recoveries,
  desks,
  highlightedRecoveryId,
  onGoToMatches,
  onRecoveryCompleted,
}: RecoveriesSectionProps) {
  return (
    <section aria-labelledby="recoveries-heading" className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 id="recoveries-heading" className="text-lg font-bold text-slate-900">
          Safe-Handoff Desks &amp; 6-Digit Recovery PINs
        </h2>
        <p className="text-sm text-slate-700">
          Verified claimants receive a 6-digit PIN and nearest staffed campus desk assignment. Desk
          staff enter the PIN below to finalize handoff.
        </p>
      </div>

      {recoveries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <KeyRound className="mx-auto h-8 w-8 text-indigo-700" aria-hidden="true" />
          <h3 className="mt-3 text-base font-bold text-slate-900">
            No Safe-Handoff Desk recoveries issued yet
          </h3>
          <p className="mt-1 text-sm text-slate-700">
            Complete ownership verification on a Detective Match to generate a staffed desk
            assignment and 6-digit Recovery PIN.
          </p>
          <button
            type="button"
            onClick={onGoToMatches}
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
              onCompleted={(resp) => onRecoveryCompleted(resp)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
