import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Lock,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ApiError, createItem } from '../api/client';
import type {
  CampusZoneResponse,
  ItemCreateResponse,
  ItemType,
  MatchResponse,
} from '../types';
import {
  CATEGORY_LABELS,
  formatCampusZone,
  formatCategory,
  formatScorePercent,
  getItemTypeMeta,
} from '../utils/formatters';
import { AccessibleDialog } from './AccessibleModal';
import { StatusBadge } from './StatusBadge';

interface ReportItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  zones: CampusZoneResponse[];
  onCreated: (result: ItemCreateResponse) => void;
  onInspectMatches: (matches: MatchResponse[]) => void;
}

const ALLOWED_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp']);

/** Accessible modal for submitting Lost or Found reports with photo upload and instant AI profiling results. */
export function ReportItemModal({
  isOpen,
  onClose,
  zones,
  onCreated,
  onInspectMatches,
}: ReportItemModalProps) {
  const headingId = useId();
  const descHintId = useId();
  const descErrorId = useId();
  const locationHintId = useId();
  const hiddenHintId = useId();
  const photoHintId = useId();
  const photoErrorId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [itemType, setItemType] = useState<ItemType>('lost');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [campusZone, setCampusZone] = useState('');
  const [locationDetail, setLocationDetail] = useState('');
  const [categoryHint, setCategoryHint] = useState('');
  const [eventTimeLocal, setEventTimeLocal] = useState('');
  const [reporterName, setReporterName] = useState('');
  const [reporterContact, setReporterContact] = useState('');
  const [hiddenDetails, setHiddenDetails] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [descriptionError, setDescriptionError] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdResult, setCreatedResult] = useState<ItemCreateResponse | null>(null);

  useEffect(() => {
    if (!imageFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [imageFile]);

  const resetForm = () => {
    setItemType('lost');
    setTitle('');
    setDescription('');
    setCampusZone('');
    setLocationDetail('');
    setCategoryHint('');
    setEventTimeLocal('');
    setReporterName('');
    setReporterContact('');
    setHiddenDetails('');
    setImageFile(null);
    setDescriptionError('');
    setPhotoError('');
    setSubmitError('');
    setCreatedResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setPhotoError('');
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setImageFile(null);
      return;
    }
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      setPhotoError('Unsupported image format. Please choose a PNG, JPG, JPEG, or WEBP file.');
      setImageFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setPhotoError('Photo exceeds the 5 MB upload limit.');
      setImageFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setImageFile(file);
  };

  const handleClearPhoto = () => {
    setImageFile(null);
    setPhotoError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError('');
    setDescriptionError('');

    const trimmedDesc = description.trim();
    if (trimmedDesc.length < 3) {
      setDescriptionError('Please enter at least 3 characters describing the item.');
      return;
    }

    const formData = new FormData();
    formData.append('item_type', itemType);
    formData.append('title', title.trim());
    formData.append('description', trimmedDesc);
    formData.append('campus_zone', campusZone);
    formData.append('location_detail', locationDetail.trim());
    if (categoryHint) {
      formData.append('category_hint', categoryHint);
    }
    if (eventTimeLocal) {
      const parsed = new Date(eventTimeLocal);
      if (!Number.isNaN(parsed.getTime())) {
        formData.append('event_time', parsed.toISOString());
      }
    }
    formData.append('reporter_name', reporterName.trim() || 'Anonymous');
    formData.append('reporter_contact', reporterContact.trim());
    if (itemType === 'found' && hiddenDetails.trim()) {
      formData.append('hidden_details', hiddenDetails.trim());
    }
    if (imageFile) {
      formData.append('image', imageFile);
    }

    setIsSubmitting(true);
    try {
      const response = await createItem(formData);
      setCreatedResult(response);
      onCreated(response);
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.detail
          : 'Unable to submit the item report. Please try again.';
      setSubmitError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AccessibleDialog
      isOpen={isOpen}
      onClose={handleClose}
      labelledBy={headingId}
      maxWidthClass="max-w-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
        <div>
          <h2 id={headingId} className="text-lg font-bold text-slate-900">
            {createdResult ? 'VisionProfilerAgent & Detective Summary' : 'Report Lost or Found Item'}
          </h2>
          <p className="text-xs text-slate-700">
            {createdResult
              ? 'Item profiled, PII checked, and scanned against active campus reports.'
              : 'Submitted reports are automatically profiled, PII-redacted, and matched.'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close report dialog"
          className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {createdResult ? (
        <div className="space-y-5 px-6 py-5">
          <div className="flex items-start gap-3 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-emerald-950">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-bold">Case Created: {createdResult.item.title}</p>
                <StatusBadge meta={getItemTypeMeta(createdResult.item.item_type)} />
              </div>
              <p className="mt-1 text-xs text-emerald-900">
                Normalized Zone:{' '}
                <span className="font-semibold">
                  {formatCampusZone(createdResult.item.campus_zone)}
                </span>{' '}
                · Category:{' '}
                <span className="font-semibold">
                  {formatCategory(createdResult.item.category)}
                </span>{' '}
                · Primary Color:{' '}
                <span className="font-semibold">{createdResult.item.primary_color}</span>
              </p>
            </div>
          </div>

          {createdResult.item.pii_redacted ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" aria-hidden="true" />
              <div>
                <p className="font-bold">Sensitive PII Automatically Redacted</p>
                <p className="mt-0.5 text-amber-900">
                  {createdResult.item.redaction_notes.join(' · ') ||
                    'Personal identifiers were masked before public listing.'}
                </p>
              </div>
            </div>
          ) : null}

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Public Case Description
            </h3>
            <p className="mt-1 text-sm text-slate-900">{createdResult.item.description}</p>
            {createdResult.item.distinguishing_features.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {createdResult.item.distinguishing_features.map((feat) => (
                  <span
                    key={feat}
                    className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-900"
                  >
                    {feat}
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                <h3 className="text-sm font-bold text-slate-900">
                  Auto-Discovered Detective Matches ({createdResult.matches.length})
                </h3>
              </div>
            </div>
            {createdResult.matches.length === 0 ? (
              <p className="mt-2 text-xs text-slate-700">
                No &ge; 70% cross-modal matches found yet. DetectiveMatcherAgent will re-evaluate automatically when new opposite-type items arrive.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {createdResult.matches.map((match) => {
                  const counterpart =
                    createdResult.item.item_type === 'lost'
                      ? match.found_item
                      : match.lost_item;
                  return (
                    <li
                      key={match.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/60 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">
                          {counterpart?.title || 'Matched Campus Report'}
                        </p>
                        <p className="text-slate-700">{match.rationale}</p>
                      </div>
                      <span className="rounded-full bg-indigo-700 px-2.5 py-0.5 font-bold tabular-nums text-white">
                        {formatScorePercent(match.overall_score)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
            >
              Report Another Item
            </button>
            {createdResult.matches.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  const discovered = createdResult.matches;
                  handleClose();
                  onInspectMatches(discovered);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>View Detective Matches</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleClose}
                className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
              >
                Done
              </button>
            )}
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="max-h-[82vh] overflow-y-auto px-6 py-5">
          {submitError ? (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          ) : null}

          <div className="space-y-4">
            <fieldset>
              <legend className="text-sm font-semibold text-slate-900">Report Type</legend>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                {(['lost', 'found'] as const).map((typeOption) => {
                  const selected = itemType === typeOption;
                  return (
                    <button
                      key={typeOption}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setItemType(typeOption)}
                      className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 ${
                        selected
                          ? 'border-indigo-700 bg-indigo-700 text-white shadow-sm'
                          : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
                      }`}
                    >
                      <span>{typeOption === 'lost' ? 'I Lost an Item' : 'I Found an Item'}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="report-title" className="block text-sm font-semibold text-slate-900">
                  Item Title
                </label>
                <input
                  id="report-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Hydro Flask Bottle or MacBook Pro"
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                />
              </div>

              <div>
                <label
                  htmlFor="report-category"
                  className="block text-sm font-semibold text-slate-900"
                >
                  Category (Optional Hint)
                </label>
                <select
                  id="report-category"
                  value={categoryHint}
                  onChange={(e) => setCategoryHint(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                >
                  <option value="">Auto-detect via VisionProfilerAgent</option>
                  {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="report-description"
                className="block text-sm font-semibold text-slate-900"
              >
                Description <span className="text-rose-700">*</span>
              </label>
              <textarea
                id="report-description"
                rows={3}
                required
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  if (descriptionError) setDescriptionError('');
                }}
                aria-describedby={
                  descriptionError ? `${descHintId} ${descErrorId}` : descHintId
                }
                aria-invalid={Boolean(descriptionError)}
                placeholder="Describe color, brand, stickers, scratches, or where it was seen…"
                className={`mt-1 block w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 ${
                  descriptionError ? 'border-rose-500' : 'border-slate-300'
                }`}
              />
              <p id={descHintId} className="mt-1 text-xs text-slate-600">
                Automatic PII redaction masks emails, phone numbers, and student IDs before public display.
              </p>
              {descriptionError ? (
                <p id={descErrorId} role="alert" className="mt-1 text-xs font-semibold text-rose-700">
                  {descriptionError}
                </p>
              ) : null}
            </div>

            {itemType === 'found' ? (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5">
                <div className="flex items-center gap-1.5">
                  <Lock className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                  <label
                    htmlFor="report-hidden-details"
                    className="text-sm font-semibold text-slate-900"
                  >
                    Private Verification Clues (Optional, Hidden from Public)
                  </label>
                </div>
                <textarea
                  id="report-hidden-details"
                  rows={2}
                  value={hiddenDetails}
                  onChange={(e) => setHiddenDetails(e.target.value)}
                  aria-describedby={hiddenHintId}
                  placeholder="e.g., Lockscreen wallpaper shows a golden retriever, sticker inside lid, initials S.R."
                  className="mt-1.5 block w-full rounded-lg border border-indigo-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                />
                <p id={hiddenHintId} className="mt-1 text-xs text-slate-700">
                  Only used by VerificationGatekeeperAgent to challenge claimants — never exposed on the Case Board.
                </p>
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="report-zone" className="block text-sm font-semibold text-slate-900">
                  Campus Zone
                </label>
                <select
                  id="report-zone"
                  value={campusZone}
                  onChange={(e) => setCampusZone(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                >
                  <option value="">Auto-normalize from location detail</option>
                  {zones.map((zone) => (
                    <option key={zone.id} value={zone.id}>
                      {zone.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="report-location-detail"
                  className="block text-sm font-semibold text-slate-900"
                >
                  Location Detail
                </label>
                <input
                  id="report-location-detail"
                  type="text"
                  value={locationDetail}
                  onChange={(e) => setLocationDetail(e.target.value)}
                  aria-describedby={locationHintId}
                  placeholder="e.g., 2nd floor quiet study table near north window"
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                />
                <p id={locationHintId} className="mt-1 text-xs text-slate-600">
                  Auto-normalized to campus coordinates by VisionProfilerAgent.
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="report-event-time"
                  className="block text-sm font-semibold text-slate-900"
                >
                  Date &amp; Time (Optional)
                </label>
                <input
                  id="report-event-time"
                  type="datetime-local"
                  value={eventTimeLocal}
                  onChange={(e) => setEventTimeLocal(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                />
              </div>

              <div>
                <label
                  htmlFor="report-reporter-name"
                  className="block text-sm font-semibold text-slate-900"
                >
                  Your Name
                </label>
                <input
                  id="report-reporter-name"
                  type="text"
                  value={reporterName}
                  onChange={(e) => setReporterName(e.target.value)}
                  placeholder="Optional (defaults to Anonymous)"
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                />
              </div>

              <div>
                <label
                  htmlFor="report-reporter-contact"
                  className="block text-sm font-semibold text-slate-900"
                >
                  Contact (Masked Publicly)
                </label>
                <input
                  id="report-reporter-contact"
                  type="text"
                  value={reporterContact}
                  onChange={(e) => setReporterContact(e.target.value)}
                  placeholder="student@campus.edu"
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                />
              </div>
            </div>

            <div>
              <label htmlFor="report-photo" className="block text-sm font-semibold text-slate-900">
                Item Photo (Optional)
              </label>
              <div className="mt-1 flex flex-wrap items-center gap-3">
                <input
                  ref={fileInputRef}
                  id="report-photo"
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  aria-describedby={photoError ? `${photoHintId} ${photoErrorId}` : photoHintId}
                  aria-invalid={Boolean(photoError)}
                  className="block w-full max-w-sm cursor-pointer rounded-lg border border-slate-300 bg-white text-xs text-slate-800 file:mr-3 file:cursor-pointer file:rounded-l-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-indigo-900 hover:file:bg-indigo-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                />
                {imageFile ? (
                  <button
                    type="button"
                    onClick={handleClearPhoto}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                  >
                    <Trash2 className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
                    <span>Clear Photo</span>
                  </button>
                ) : null}
              </div>
              <p id={photoHintId} className="mt-1 text-xs text-slate-600">
                Accepted formats: PNG, JPG, JPEG, WEBP (up to 5 MB). Analyzed for color and visual cues.
              </p>
              {photoError ? (
                <p id={photoErrorId} role="alert" className="mt-1 text-xs font-semibold text-rose-700">
                  {photoError}
                </p>
              ) : null}

              {previewUrl && imageFile ? (
                <div className="mt-2.5 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                  <img
                    src={previewUrl}
                    alt={`Selected upload preview: ${imageFile.name}`}
                    className="h-16 w-16 rounded-lg border border-slate-200 object-cover"
                  />
                  <div className="min-w-0 text-xs">
                    <p className="truncate font-semibold text-slate-900">{imageFile.name}</p>
                    <p className="tabular-nums text-slate-600">
                      {(imageFile.size / 1024).toFixed(1)} KB
                    </p>
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={handleClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-800 disabled:cursor-not-allowed disabled:bg-indigo-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Profiling &amp; Matching…</span>
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>Submit &amp; Run AI Detective</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </AccessibleDialog>
  );
}
