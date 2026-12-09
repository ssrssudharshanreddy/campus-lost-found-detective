import { useId, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Loader2, XCircle } from 'lucide-react';
import type {
  QuestionEvaluationItem,
  VerificationQuestionPublic,
  VerificationSubmitResponse,
} from '../types';
import { formatScorePercent } from '../utils/formatters';

interface ClaimantIdentityFormProps {
  claimantName: string;
  claimantEmail: string;
  nameError: string;
  emailError: string;
  isLoading: boolean;
  onNameChange: (value: string) => void;
  onEmailChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}

/** Step 1 of VerificationModal: collects claimant identity before requesting 3 questions. */
export function ClaimantIdentityForm({
  claimantName,
  claimantEmail,
  nameError,
  emailError,
  isLoading,
  onNameChange,
  onEmailChange,
  onSubmit,
  onCancel,
}: ClaimantIdentityFormProps) {
  const nameErrorId = useId();
  const emailErrorId = useId();
  const emailHintId = useId();

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs text-slate-800">
        <p className="font-bold text-slate-900">Step 1 of 2 — Claimant Identity</p>
        <p className="mt-1">
          VerificationGatekeeperAgent generates 3 non-leaking questions from private hidden clues on
          the found item. You have up to 3 attempts.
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
          onChange={(e) => onNameChange(e.target.value)}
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
          onChange={(e) => onEmailChange(e.target.value)}
          aria-describedby={emailError ? `${emailHintId} ${emailErrorId}` : emailHintId}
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
          onClick={onCancel}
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
  );
}

interface ChallengeQuestionsFormProps {
  claimantName: string;
  questions: VerificationQuestionPublic[];
  answers: Record<string, string>;
  attemptsRemaining: number;
  maxAttempts: number;
  submitResult: VerificationSubmitResponse | null;
  scoreByQuestion: Map<string, QuestionEvaluationItem>;
  isLoading: boolean;
  onAnswerChange: (questionId: string, value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
}

/** Step 2 of VerificationModal: renders the 3 private ownership challenge prompts and grading feedback. */
export function ChallengeQuestionsForm({
  claimantName,
  questions,
  answers,
  attemptsRemaining,
  maxAttempts,
  submitResult,
  scoreByQuestion,
  isLoading,
  onAnswerChange,
  onSubmit,
  onClose,
}: ChallengeQuestionsFormProps) {
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
        <span className="font-bold text-slate-900">
          Step 2 of 2 — Answer Private Ownership Questions ({claimantName})
        </span>
        <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 font-semibold tabular-nums text-indigo-900">
          {attemptsRemaining} of {maxAttempts} attempts remaining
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
            <div key={question.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <label htmlFor={inputId} className="block text-sm font-semibold text-slate-900">
                Question {index + 1}: {question.prompt}
              </label>
              <textarea
                id={inputId}
                rows={2}
                required
                disabled={attemptsRemaining === 0}
                value={answers[question.id] ?? ''}
                onChange={(e) => onAnswerChange(question.id, e.target.value)}
                aria-invalid={Boolean(scoreItem && !scoreItem.matched)}
                placeholder="Provide specific details only the owner would know…"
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
                    <span>Question Confidence: {formatScorePercent(scoreItem.score)}</span>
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
  );
}
