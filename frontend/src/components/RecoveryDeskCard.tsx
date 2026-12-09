import { useId, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  Loader2,
  Navigation,
  ShieldCheck,
} from 'lucide-react';
import { ApiError, completeRecovery } from '../api/client';
import type {
  RecoveryCompleteResponse,
  RecoveryDetailResponse,
  RecoveryResponse,
  SafeHandoffDeskResponse,
} from '../types';
import { formatTimestamp, getRecoveryStatusMeta } from '../utils/formatters';
import { StatusBadge } from './StatusBadge';

interface RecoveryDeskCardProps {
  recovery: RecoveryResponse | RecoveryDetailResponse;
  desks?: SafeHandoffDeskResponse[];
  onCompleted?: (response: RecoveryCompleteResponse) => void;
  highlighted?: boolean;
}

function hasMatchSummary(
  recovery: RecoveryResponse | RecoveryDetailResponse
): recovery is RecoveryDetailResponse {
  return 'match' in recovery && Boolean(recovery.match);
}

/**
 * Displays an assigned staffed Campus Safe-Handoff Desk, 6-digit Recovery PIN
 * with accessible copy feedback, and a Staff Desk PIN confirmation form.
 */
export function RecoveryDeskCard({
  recovery,
  desks = [],
  onCompleted,
  highlighted = false,
}: RecoveryDeskCardProps) {
  const pinInputId = useId();
  const pinHintId = useId();
  const pinErrorId = useId();

  const [copied, setCopied] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [isCompleting, setIsCompleting] = useState(false);

  const statusMeta = getRecoveryStatusMeta(recovery.status);
  const isCompleted = recovery.status === 'completed';
  const deskInfo = desks.find((d) => d.id === recovery.desk_id);
  const matchSummary = hasMatchSummary(recovery) ? recovery.match : null;

  const handleCopyPin = async () => {
    try {
      await navigator.clipboard.writeText(recovery.pickup_pin);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleCompleteSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPinError('');

    const cleaned = pinInput.trim();
    if (!/^\d{6}$/.test(cleaned)) {
      setPinError('Enter the exact 6-digit numeric Recovery PIN to complete handoff.');
      return;
    }

    setIsCompleting(true);
    try {
      const response = await completeRecovery(recovery.id, cleaned);
      setPinInput('');
      onCompleted?.(response);
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.detail
          : 'Could not verify the 6-digit Recovery PIN. Please try again.';
      setPinError(message);
    } finally {
      setIsCompleting(false);
    }
  };

  return (
    <article
      aria-labelledby={`recovery-heading-${recovery.id}`}
      className={`rounded-2xl border bg-white p-5 shadow-sm transition-shadow ${
        highlighted ? 'border-indigo-600 ring-2 ring-indigo-600/20' : 'border-slate-200'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge meta={statusMeta} />
            <span className="text-xs font-medium tabular-nums text-slate-600">
              Issued {formatTimestamp(recovery.issued_at)}
            </span>
          </div>
          <h3 id={`recovery-heading-${recovery.id}`} className="mt-2 text-base font-bold text-slate-900">
            {matchSummary?.lost_item?.title ||
              matchSummary?.found_item?.title ||
              'Verified Ownership Recovery'}
          </h3>
          {matchSummary ? (
            <p className="mt-0.5 text-xs text-slate-700">
              Lost report: <span className="font-medium">{matchSummary.lost_item?.title ?? '—'}</span>{' '}
              · Found report:{' '}
              <span className="font-medium">{matchSummary.found_item?.title ?? '—'}</span>
            </p>
          ) : null}
        </div>

        <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-right">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-900">
            6-Digit Recovery PIN
          </p>
          <div className="mt-1 flex items-center justify-end gap-2">
            <span
              aria-label={`6-digit Recovery PIN: ${recovery.pickup_pin.split('').join(' ')}`}
              className="font-mono text-2xl font-extrabold tracking-widest tabular-nums text-indigo-950"
            >
              {recovery.pickup_pin}
            </span>
            <button
              type="button"
              onClick={handleCopyPin}
              aria-label={copied ? 'Recovery PIN copied to clipboard' : 'Copy 6-digit Recovery PIN'}
              className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-xs font-semibold text-indigo-900 hover:bg-indigo-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <h4 className="text-sm font-bold text-slate-900">
              Assigned Safe-Handoff Desk: {recovery.desk_name}
            </h4>
          </div>

          <dl className="mt-3 space-y-1.5 text-xs text-slate-700">
            <div className="flex items-start gap-2">
              <dt className="sr-only">Building and Room</dt>
              <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-600" aria-hidden="true" />
              <dd>
                <span className="font-semibold text-slate-900">{recovery.desk_building}</span>
                {deskInfo?.room ? <span> · {deskInfo.room}</span> : null}
              </dd>
            </div>
            <div className="flex items-center gap-2">
              <dt className="sr-only">Desk Hours</dt>
              <Clock className="h-3.5 w-3.5 shrink-0 text-slate-600" aria-hidden="true" />
              <dd>{recovery.desk_hours}</dd>
            </div>
            <div className="flex items-center gap-2">
              <dt className="sr-only">Estimated Walk Time</dt>
              <Navigation className="h-3.5 w-3.5 shrink-0 text-indigo-700" aria-hidden="true" />
              <dd className="tabular-nums">
                Estimated walk: <span className="font-semibold text-slate-900">{recovery.walk_minutes} min</span>
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          {isCompleted ? (
            <div className="flex h-full flex-col justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-emerald-950">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
                <p className="text-sm font-bold">Item Handed Off &amp; Recovered</p>
              </div>
              <p className="text-xs tabular-nums text-emerald-900">
                Desk handoff confirmed on {formatTimestamp(recovery.completed_at)}.
              </p>
            </div>
          ) : (
            <form onSubmit={handleCompleteSubmit} noValidate className="space-y-3">
              <div>
                <label
                  htmlFor={pinInputId}
                  className="flex items-center gap-1.5 text-sm font-semibold text-slate-900"
                >
                  <KeyRound className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                  <span>Staff Desk PIN Confirmation</span>
                </label>
                <p id={pinHintId} className="mt-0.5 text-xs text-slate-600">
                  Desk staff enters the claimant&apos;s 6-digit PIN to mark the case recovered.
                </p>
              </div>

              <div className="flex flex-wrap items-start gap-2">
                <div className="min-w-[160px] flex-1">
                  <input
                    id={pinInputId}
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={pinInput}
                    onChange={(e) => {
                      setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6));
                      if (pinError) setPinError('');
                    }}
                    placeholder="Enter 6-digit PIN"
                    aria-describedby={pinError ? `${pinHintId} ${pinErrorId}` : pinHintId}
                    aria-invalid={Boolean(pinError)}
                    className={`block w-full rounded-lg border bg-white px-3 py-2 font-mono text-sm tracking-widest tabular-nums text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 ${
                      pinError ? 'border-rose-500' : 'border-slate-300'
                    }`}
                  />
                </div>
                <button
                  type="submit"
                  disabled={isCompleting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:cursor-not-allowed disabled:bg-indigo-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                >
                  {isCompleting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Confirming…</span>
                    </>
                  ) : (
                    <span>Confirm Handoff</span>
                  )}
                </button>
              </div>

              {pinError ? (
                <p
                  id={pinErrorId}
                  role="alert"
                  className="flex items-center gap-1.5 text-xs font-semibold text-rose-700"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{pinError}</span>
                </p>
              ) : null}
            </form>
          )}
        </div>
      </div>
    </article>
  );
}
