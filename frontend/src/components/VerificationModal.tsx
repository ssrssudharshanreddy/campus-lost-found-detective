import { useEffect, useId, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { ApiError, startVerification, submitVerification } from '../api/client';
import type {
  MatchDetailResponse,
  RecoveryCompleteResponse,
  SafeHandoffDeskResponse,
  VerificationQuestionPublic,
  VerificationSubmitResponse,
} from '../types';
import { formatCampusZone, formatScorePercent } from '../utils/formatters';
import { AccessibleDialog } from './AccessibleModal';
import { RecoveryDeskCard } from './RecoveryDeskCard';

interface VerificationModalProps {
  match: MatchDetailResponse | null;
  desks: SafeHandoffDeskResponse[];
  onClose: () => void;
  onVerified: (result: VerificationSubmitResponse) => void;
  onRecoveryCompleted: (response: RecoveryCompleteResponse) => void;
  onOpenRecoveriesTab: () => void;
}

const MAX_ATTEMPTS = 3;

/**
 * Accessible 2-step VerificationGatekeeperAgent modal:
 * Step 1 collects claimant identity and requests 3 non-leaking questions;
 * Step 2 submits answers, renders per-question confidence scores, and transitions
 * directly to RecoveryDeskCard on pass.
 */
export function VerificationModal({
  match,
  desks,
  onClose,
  onVerified,
  onRecoveryCompleted,
  onOpenRecoveriesTab,
}: VerificationModalProps) {
  const headingId = useId();
  const nameErrorId = useId();
  const emailErrorId = useId();
  const emailHintId = useId();

  const [step, setStep] = useState<'claimant' | 'questions' | 'recovery'>('claimant');
  const [claimantName, setClaimantName] = useState('');
  const [claimantEmail, setClaimantEmail] = useState('');
  const [nameError, setNameError] = useState('');
  const [emailError, setEmailError] = useState('');

  const [questions, setQuestions] = useState<VerificationQuestionPublic[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [attempts, setAttempts] = useState(0);
  const [submitResult, setSubmitResult] = useState<VerificationSubmitResponse | null>(null);
  const [completedRecovery, setCompletedRecovery] = useState<RecoveryCompleteResponse | null>(null);

  const [errorBanner, setErrorBanner] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!match) return;
    setErrorBanner('');
    setNameError('');
    setEmailError('');
    setCompletedRecovery(null);

    if (match.recovery) {
      setStep('recovery');
      setSubmitResult(null);
      return;
    }

    if (match.verification && match.verification.questions.length > 0 && !match.verification.passed) {
      setQuestions(match.verification.questions);
      setClaimantName(match.verification.claimant_name || '');
      setAttempts(match.verification.attempts);
      const initialAnswers: Record<string, string> = {};
      for (const q of match.verification.questions) {
        initialAnswers[q.id] = '';
      }
      setAnswers(initialAnswers);
      setSubmitResult({
        id: match.verification.id,
        match_id: match.verification.match_id,
        passed: match.verification.passed,
        overall_confidence: match.verification.overall_confidence,
        evaluation_scores: match.verification.evaluation_scores,
        feedback: match.verification.feedback,
        attempts: match.verification.attempts,
        recovery_id: null,
        recovery: null,
      });
      setStep('questions');
      return;
    }

    setStep('claimant');
    setClaimantName('');
    setClaimantEmail('');
    setQuestions([]);
    setAnswers({});
    setAttempts(0);
    setSubmitResult(null);
  }, [match]);

  if (!match) return null;

  const activeRecovery =
    completedRecovery?.recovery ?? submitResult?.recovery ?? match.recovery ?? null;
  const attemptsRemaining = Math.max(0, MAX_ATTEMPTS - attempts);

  const handleStart = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorBanner('');
    setNameError('');
    setEmailError('');

    const trimmedName = claimantName.trim();
    const trimmedEmail = claimantEmail.trim();
    let hasError = false;
    if (!trimmedName) {
      setNameError('Enter your full name to start verification.');
      hasError = true;
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setEmailError('Enter a valid campus email address.');
      hasError = true;
    }
    if (hasError) return;

    setIsLoading(true);
    try {
      const response = await startVerification(match.id, {
        match_id: match.id,
        claimant_name: trimmedName,
        claimant_email: trimmedEmail,
      });
      setQuestions(response.questions);
      setAttempts(response.attempts);
      const nextAnswers: Record<string, string> = {};
      for (const q of response.questions) {
        nextAnswers[q.id] = '';
      }
      setAnswers(nextAnswers);
      setSubmitResult(null);
      setStep('questions');
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.detail
          : 'Unable to start ownership verification. Please try again.';
      setErrorBanner(message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmitAnswers = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorBanner('');

    const missing = questions.some((q) => !(answers[q.id] || '').trim());
    if (missing) {
      setErrorBanner('Please answer all 3 ownership questions before submitting.');
      return;
    }

    setIsLoading(true);
    try {
      const response = await submitVerification(match.id, {
        answers: questions.map((q) => ({
          question_id: q.id,
          answer: (answers[q.id] || '').trim(),
        })),
      });
      setSubmitResult(response);
      setAttempts(response.attempts);
      onVerified(response);
      if (response.passed && response.recovery) {
        setStep('recovery');
      }
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.detail
          : 'Unable to evaluate verification answers. Please try again.';
      setErrorBanner(message);
    } finally {
      setIsLoading(false);
    }
  };

  const scoreByQuestion = new Map(
    (submitResult?.evaluation_scores ?? []).map((item) => [item.question_id, item])
  );

  return (
    <AccessibleDialog
      isOpen={Boolean(match)}
      onClose={onClose}
      labelledBy={headingId}
      maxWidthClass="max-w-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-indigo-700" aria-hidden="true" />
            <h2 id={headingId} className="text-lg font-bold text-slate-900">
              {step === 'recovery'
                ? 'Ownership Verified — Safe-Handoff Desk Issued'
                : 'VerificationGatekeeperAgent Ownership Challenge'}
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-700">
            Match ({formatScorePercent(match.overall_score)}):{' '}
            <span className="font-semibold">{match.lost_item?.title ?? 'Lost Item'}</span> ↔{' '}
            <span className="font-semibold">{match.found_item?.title ?? 'Found Item'}</span> (
            {formatCampusZone(match.found_item?.campus_zone ?? match.lost_item?.campus_zone)})
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close verification dialog"
          className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="max-h-[80vh] overflow-y-auto px-6 py-5">
        {errorBanner ? (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-900"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
            <span>{errorBanner}</span>
          </div>
        ) : null}

        {step === 'recovery' && activeRecovery ? (
          <div className="space-y-4">
            {submitResult ? (
              <div className="flex items-start gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
                <div>
                  <p className="font-bold">
                    Ownership Confirmed ({formatScorePercent(submitResult.overall_confidence)} confidence)
                  </p>
                  <p className="mt-0.5 text-xs text-emerald-900">{submitResult.feedback}</p>
                </div>
              </div>
            ) : null}

            <RecoveryDeskCard
              recovery={activeRecovery}
              desks={desks}
              highlighted
              onCompleted={(resp) => {
                setCompletedRecovery(resp);
                onRecoveryCompleted(resp);
              }}
            />

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenRecoveriesTab();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                <span>View All Safe-Handoff Desks</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
              >
                Done
              </button>
            </div>
          </div>
        ) : step === 'claimant' ? (
          <form onSubmit={handleStart} noValidate className="space-y-4">
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs text-slate-800">
              <p className="font-bold text-slate-900">Step 1 of 2 — Claimant Identity</p>
              <p className="mt-1">
                VerificationGatekeeperAgent generates 3 non-leaking questions from private hidden clues on the found item. You have up to 3 attempts.
              </p>
            </div>

            <div>
              <label htmlFor="claimant-name" className="block text-sm font-semibold text-slate-900">
                Full Name <span className="text-rose-700">*</span>
              </label>
              <input
                id="claimant-name"
                type="text"
                required
                value={claimantName}
                onChange={(e) => {
                  setClaimantName(e.target.value);
                  if (nameError) setNameError('');
                }}
                aria-describedby={nameError ? nameErrorId : undefined}
                aria-invalid={Boolean(nameError)}
                placeholder="e.g., Maya Patel"
                className={`mt-1 block w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 ${
                  nameError ? 'border-rose-500' : 'border-slate-300'
                }`}
              />
              {nameError ? (
                <p id={nameErrorId} role="alert" className="mt-1 text-xs font-semibold text-rose-700">
                  {nameError}
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="claimant-email" className="block text-sm font-semibold text-slate-900">
                Campus Email <span className="text-rose-700">*</span>
              </label>
              <input
                id="claimant-email"
                type="email"
                required
                value={claimantEmail}
                onChange={(e) => {
                  setClaimantEmail(e.target.value);
                  if (emailError) setEmailError('');
                }}
                aria-describedby={
                  emailError ? `${emailHintId} ${emailErrorId}` : emailHintId
                }
                aria-invalid={Boolean(emailError)}
                placeholder="mpatel@campus.edu"
                className={`mt-1 block w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 ${
                  emailError ? 'border-rose-500' : 'border-slate-300'
                }`}
              />
              <p id={emailHintId} className="mt-1 text-xs text-slate-600">
                Used only to associate your verification attempt and Safe-Handoff Desk pickup.
              </p>
              {emailError ? (
                <p id={emailErrorId} role="alert" className="mt-1 text-xs font-semibold text-rose-700">
                  {emailError}
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isLoading}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:cursor-not-allowed disabled:bg-indigo-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Generating Challenge…</span>
                  </>
                ) : (
                  <span>Generate 3 Ownership Questions</span>
                )}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmitAnswers} noValidate className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
              <span className="font-bold text-slate-900">
                Step 2 of 2 — Answer Private Ownership Questions ({claimantName})
              </span>
              <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 font-semibold tabular-nums text-indigo-900">
                {attemptsRemaining} of {MAX_ATTEMPTS} attempts remaining
              </span>
            </div>

            {submitResult && !submitResult.passed ? (
              <div
                role="alert"
                className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950"
              >
                <div className="flex items-start gap-2">
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" aria-hidden="true" />
                  <div>
                    <p className="font-bold">
                      Verification Not Passed Yet — Overall Confidence:{' '}
                      <span className="tabular-nums">
                        {formatScorePercent(submitResult.overall_confidence)}
                      </span>
                    </p>
                    <p className="mt-0.5 text-amber-900">{submitResult.feedback}</p>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="space-y-4">
              {questions.map((question, index) => {
                const inputId = `verify-q-${question.id}`;
                const scoreItem = scoreByQuestion.get(question.id);
                return (
                  <div
                    key={question.id}
                    className="rounded-xl border border-slate-200 bg-white p-4"
                  >
                    <label
                      htmlFor={inputId}
                      className="block text-sm font-semibold text-slate-900"
                    >
                      Question {index + 1}: {question.prompt}
                    </label>
                    <textarea
                      id={inputId}
                      rows={2}
                      disabled={attemptsRemaining === 0}
                      value={answers[question.id] ?? ''}
                      onChange={(e) =>
                        setAnswers((prev) => ({ ...prev, [question.id]: e.target.value }))
                      }
                      placeholder="Provide specific details only the owner would know..."
                      className="mt-2 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 disabled:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                    />

                    {scoreItem ? (
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-xs">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            scoreItem.matched ? 'text-emerald-800' : 'text-amber-900'
                          }`}
                        >
                          {scoreItem.matched ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                          ) : (
                            <AlertCircle className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                          )}
                          <span>
                            Question Confidence: {formatScorePercent(scoreItem.score)}
                          </span>
                        </span>
                        <span className="text-slate-700">{scoreItem.reason}</span>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={isLoading || attemptsRemaining === 0}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Evaluating Answers…</span>
                  </>
                ) : attemptsRemaining === 0 ? (
                  <span>Maximum Attempts Reached (3/3)</span>
                ) : (
                  <span>Submit Answers</span>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </AccessibleDialog>
  );
}
