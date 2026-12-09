import { AlertCircle, CheckCircle2, X } from 'lucide-react';

interface StatusBannersProps {
  announcement: string;
  globalError: string;
  onDismissAnnouncement: () => void;
  onDismissError: () => void;
}

/** Accessible polite status announcement region and dismissible error alert banner. */
export function StatusBanners({
  announcement,
  globalError,
  onDismissAnnouncement,
  onDismissError,
}: StatusBannersProps) {
  return (
    <>
      <div aria-live="polite" aria-atomic="true" className="mb-4">
        {announcement ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm text-indigo-950 shadow-sm">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-indigo-700" aria-hidden="true" />
              <span className="font-medium">{announcement}</span>
            </div>
            <button
              type="button"
              onClick={onDismissAnnouncement}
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
            onClick={onDismissError}
            aria-label="Dismiss error alert"
            className="rounded-md p-1 text-rose-800 hover:bg-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </>
  );
}
