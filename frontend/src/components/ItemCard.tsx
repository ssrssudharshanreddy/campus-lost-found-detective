import { useState } from 'react';
import {
  Clock,
  FileSearch,
  Image as ImageIcon,
  Loader2,
  MapPin,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { getUploadUrl } from '../api/client';
import type { ItemResponse } from '../types';
import {
  formatCampusZone,
  formatCategory,
  formatRelativeTime,
  formatTimestamp,
  getItemStatusMeta,
  getItemTypeMeta,
} from '../utils/formatters';
import { StatusBadge } from './StatusBadge';

interface ItemCardProps {
  item: ItemResponse;
  onInspect: (item: ItemResponse) => void;
  onRunMatch: (item: ItemResponse) => void;
  isMatching?: boolean;
}

/** Accessible Lost/Found case card displaying structured profile, PII redaction notice, and actions. */
export function ItemCard({
  item,
  onInspect,
  onRunMatch,
  isMatching = false,
}: ItemCardProps) {
  const [imageFailed, setImageFailed] = useState(false);

  const typeMeta = getItemTypeMeta(item.item_type);
  const statusMeta = getItemStatusMeta(item.status);
  const zoneLabel = formatCampusZone(item.campus_zone);
  const categoryLabel = formatCategory(item.category);
  const imageUrl = item.image_filename ? getUploadUrl(item.image_filename) : '';
  const showImage = Boolean(imageUrl && !imageFailed);
  const titleId = `item-card-title-${item.id}`;
  const isRecovered = item.status === 'recovered';

  const colorChips = [item.primary_color, item.secondary_color]
    .map((c) => c?.trim())
    .filter((c): c is string => Boolean(c && c.toLowerCase() !== 'unknown'));

  return (
    <article
      aria-labelledby={titleId}
      className="flex h-full flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md"
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge meta={typeMeta} />
            <StatusBadge meta={statusMeta} />
          </div>
          <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700">
            {categoryLabel}
          </span>
        </div>

        <div className="mt-3 flex gap-3.5">
          {showImage ? (
            <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
              <img
                src={imageUrl}
                alt={`${typeMeta.label} item photo: ${item.title || categoryLabel} at ${zoneLabel}`}
                onError={() => setImageFailed(true)}
                className="h-full w-full object-cover"
                loading="lazy"
              />
            </div>
          ) : item.image_filename ? (
            <div
              className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-slate-600"
              aria-label="Uploaded photo unavailable"
            >
              <ImageIcon className="h-5 w-5" aria-hidden="true" />
              <span className="mt-1 text-[10px] font-medium">Photo</span>
            </div>
          ) : null}

          <div className="min-w-0 flex-1">
            <h3 id={titleId} className="text-base font-bold leading-snug text-slate-900">
              {item.title || `${typeMeta.label} ${categoryLabel}`}
            </h3>
            <p className="mt-1 line-clamp-3 text-sm leading-relaxed text-slate-700">
              {item.description}
            </p>
          </div>
        </div>

        {item.pii_redacted ? (
          <div
            role="note"
            className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950"
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" aria-hidden="true" />
            <div>
              <p className="font-semibold">Automatic PII Redaction Applied</p>
              {item.redaction_notes.length > 0 ? (
                <p className="mt-0.5 text-amber-900">
                  {item.redaction_notes.join(' · ')}
                </p>
              ) : null}
            </div>
          </div>
        ) : null}

        <dl className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-700">
          <div className="flex items-start gap-2">
            <dt className="sr-only">Campus Zone and Location</dt>
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-700" aria-hidden="true" />
            <dd className="min-w-0">
              <span className="font-semibold text-slate-900">{zoneLabel}</span>
              {item.location_detail ? (
                <span className="text-slate-700"> — {item.location_detail}</span>
              ) : null}
            </dd>
          </div>

          <div className="flex items-center gap-2">
            <dt className="sr-only">Event Time</dt>
            <Clock className="h-3.5 w-3.5 shrink-0 text-slate-600" aria-hidden="true" />
            <dd className="tabular-nums">
              <span className="font-medium text-slate-900">
                {formatTimestamp(item.event_time)}
              </span>{' '}
              <span className="text-slate-600">({formatRelativeTime(item.event_time)})</span>
            </dd>
          </div>

          <div className="flex items-center gap-2">
            <dt className="sr-only">Reported By</dt>
            <UserCheck className="h-3.5 w-3.5 shrink-0 text-slate-600" aria-hidden="true" />
            <dd className="truncate">
              <span className="font-medium text-slate-900">{item.reporter_name}</span>
              {item.reporter_contact_masked ? (
                <span className="text-slate-600"> · {item.reporter_contact_masked}</span>
              ) : null}
            </dd>
          </div>
        </dl>

        {item.brand || colorChips.length > 0 || item.distinguishing_features.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Item attributes">
            {item.brand && item.brand.toLowerCase() !== 'unknown' ? (
              <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-800">
                Brand: {item.brand}
              </span>
            ) : null}
            {colorChips.map((color) => (
              <span
                key={color}
                className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-800"
              >
                {color}
              </span>
            ))}
            {item.distinguishing_features.slice(0, 4).map((feature) => (
              <span
                key={feature}
                className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-900"
              >
                {feature}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
        <button
          type="button"
          onClick={() => onInspect(item)}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
        >
          <FileSearch className="h-3.5 w-3.5 shrink-0 text-slate-700" aria-hidden="true" />
          <span>Inspect Case &amp; Traces</span>
        </button>

        <button
          type="button"
          onClick={() => onRunMatch(item)}
          disabled={isMatching || isRecovered}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-700 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
        >
          {isMatching ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>
            {isMatching
              ? 'Matching…'
              : isRecovered
                ? 'Recovered'
                : 'Run Detective Match'}
          </span>
        </button>
      </div>
    </article>
  );
}
