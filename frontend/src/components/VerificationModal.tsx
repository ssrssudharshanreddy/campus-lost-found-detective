import { useEffect, useId, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, KeyRound, ShieldCheck, X } from 'lucide-react';
import { ApiError, startVerification, submitVerification } from '../api/client';
import type {
  MatchDetailResponse,
  RecoveryCompleteResponse,
  SafeHandoffDeskResponse,
  VerificationQuestionPublic,
  VerificationSubmitResponse,
} from '../types';
import { formatCampusZone, formatScorePercent } from '../utils/formatters';
import { validateClaimantIdentity } from '../utils/validation';
import { AccessibleDialog } from './AccessibleModal';
import { RecoveryDeskCard } from './RecoveryDeskCard';
import { ChallengeQuestionsForm, ClaimantIdentityForm } from './VerificationSteps';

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
 * Accessible 2-step VerificationGatekeeperAgent modal delegating form steps to VerificationSteps
 * and transitioning directly to RecoveryDeskCard on pass.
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
    const validation = validateClaimantIdentity(claimantName, claimantEmail);
    setNameError(validation.nameError);
    setEmailError(validation.emailError);
    if (validation.nameError || validation.emailError) return;

    setIsLoading(true);
    try {
      const response = await startVerification(match.id, {
        match_id: match.id,
        claimant_name: claimantName.trim(),
        claimant_email: claimantEmail.trim(),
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
      setErrorBanner(
        err instanceof ApiError
          ? err.detail
          : 'Unable to start ownership verification. Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmitAnswers = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorBanner('');

    if (questions.some((q) => !(answers[q.id] || '').trim())) {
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
      setErrorBanner(
        err instanceof ApiError
          ? err.detail
          : 'Unable to evaluate verification answers. Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const scoreByQuestion = new Map(
    (submitResult?.evaluation_scores ?? []).map((item) => [item.question_id, item])
  );

  return (
    <AccessibleDialog isOpen={Boolean(match)} onClose={onClose} labelledBy={headingId}>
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
          <ClaimantIdentityForm
            claimantName={claimantName}
            claimantEmail={claimantEmail}
            nameError={nameError}
            emailError={emailError}
            isLoading={isLoading}
            onNameChange={(val) => {
              setClaimantName(val);
              if (nameError) setNameError('');
            }}
            onEmailChange={(val) => {
              setClaimantEmail(val);
              if (emailError) setEmailError('');
            }}
            onSubmit={handleStart}
            onCancel={onClose}
          />
        ) : (
          <ChallengeQuestionsForm
            claimantName={claimantName}
            questions={questions}
            answers={answers}
            attemptsRemaining={attemptsRemaining}
            maxAttempts={MAX_ATTEMPTS}
            submitResult={submitResult}
            scoreByQuestion={scoreByQuestion}
            isLoading={isLoading}
            onAnswerChange={(qid, val) => setAnswers((prev) => ({ ...prev, [qid]: val }))}
            onSubmit={handleSubmitAnswers}
            onClose={onClose}
          />
        )}
      </div>
    </AccessibleDialog>
  );
}
