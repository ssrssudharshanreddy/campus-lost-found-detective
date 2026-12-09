/** Display, timestamp, zone, status, and score-tier formatters with WCAG 2.1 AA badge styles. */

export type BadgeTone = 'neutral' | 'info' | 'indigo' | 'warning' | 'success' | 'danger';

export interface StatusMeta {
  label: string;
  tone: BadgeTone;
  badgeClass: string;
  dotClass: string;
}

export interface ScoreTierMeta {
  label: string;
  shortLabel: string;
  tone: BadgeTone;
  badgeClass: string;
  barClass: string;
}

export const CAMPUS_ZONE_LABELS: Record<string, string> = {
  main_library: 'Main Library',
  science_library: 'Science Library',
  student_union: 'Student Union',
  engineering_quad: 'Engineering Quad',
  arts_commons: 'Arts Commons',
  athletics_rec: 'Athletics & Rec',
  north_dorms: 'North Dorms',
  south_dorms: 'South Dorms',
  transit_hub: 'Transit Hub',
};

export const CATEGORY_LABELS: Record<string, string> = {
  electronics: 'Electronics',
  bottle_flask: 'Bottle & Flask',
  bag_backpack: 'Bag & Backpack',
  wallet_id: 'Wallet & ID',
  keys: 'Keys',
  clothing: 'Clothing',
  books_notes: 'Books & Notes',
  accessories: 'Accessories',
  other: 'Other',
};

function toTitleWords(raw: string): string {
  return raw
    .trim()
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function formatTimestamp(isoString: string | null | undefined): string {
  if (!isoString) return 'Unknown time';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Unknown time';

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function formatRelativeTime(isoString: string | null | undefined): string {
  if (!isoString) return 'Unknown';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Unknown';

  const diffSeconds = Math.round((Date.now() - date.getTime()) / 1000);
  if (diffSeconds < 0) return 'Just now';
  if (diffSeconds < 45) return 'Just now';

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;

  return formatTimestamp(isoString);
}

export function formatCampusZone(zoneId: string | null | undefined): string {
  if (!zoneId) return 'Student Union';
  const normalized = zoneId.trim().toLowerCase();
  return CAMPUS_ZONE_LABELS[normalized] ?? toTitleWords(zoneId);
}

export function formatCategory(category: string | null | undefined): string {
  if (!category) return 'Other';
  const normalized = category.trim().toLowerCase();
  return CATEGORY_LABELS[normalized] ?? toTitleWords(category);
}

export function formatExecutionMode(mode: string | null | undefined): string {
  if (mode === 'gemini') return 'Live Gemini AI';
  if (mode === 'deterministic_fallback') return 'Local Deterministic AI';
  return mode ? toTitleWords(mode) : 'Unknown Mode';
}

const ITEM_TYPE_STYLES: Record<string, StatusMeta> = {
  lost: {
    label: 'Lost',
    tone: 'danger',
    badgeClass: 'bg-rose-100 text-rose-900 border-rose-300',
    dotClass: 'bg-rose-700',
  },
  found: {
    label: 'Found',
    tone: 'info',
    badgeClass: 'bg-teal-100 text-teal-900 border-teal-300',
    dotClass: 'bg-teal-700',
  },
};

const ITEM_STATUS_STYLES: Record<string, StatusMeta> = {
  open: {
    label: 'Open',
    tone: 'neutral',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    dotClass: 'bg-slate-600',
  },
  matched: {
    label: 'Matched',
    tone: 'indigo',
    badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-300',
    dotClass: 'bg-indigo-700',
  },
  verifying: {
    label: 'Verifying',
    tone: 'warning',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
    dotClass: 'bg-amber-700',
  },
  ready_for_pickup: {
    label: 'Ready for Pickup',
    tone: 'info',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-300',
    dotClass: 'bg-sky-700',
  },
  recovered: {
    label: 'Recovered',
    tone: 'success',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    dotClass: 'bg-emerald-700',
  },
};

const MATCH_STATUS_STYLES: Record<string, StatusMeta> = {
  candidate: {
    label: 'Candidate Match',
    tone: 'neutral',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    dotClass: 'bg-slate-600',
  },
  verifying: {
    label: 'Verifying Ownership',
    tone: 'warning',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
    dotClass: 'bg-amber-700',
  },
  verified: {
    label: 'Ownership Verified',
    tone: 'info',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-300',
    dotClass: 'bg-sky-700',
  },
  ready_for_pickup: {
    label: 'Ready for Pickup',
    tone: 'indigo',
    badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-300',
    dotClass: 'bg-indigo-700',
  },
  recovered: {
    label: 'Recovered',
    tone: 'success',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    dotClass: 'bg-emerald-700',
  },
  rejected: {
    label: 'Dismissed',
    tone: 'danger',
    badgeClass: 'bg-rose-100 text-rose-900 border-rose-300',
    dotClass: 'bg-rose-700',
  },
};

const RECOVERY_STATUS_STYLES: Record<string, StatusMeta> = {
  pending_handoff: {
    label: 'Pending Handoff',
    tone: 'indigo',
    badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-300',
    dotClass: 'bg-indigo-700',
  },
  completed: {
    label: 'Completed',
    tone: 'success',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    dotClass: 'bg-emerald-700',
  },
};

export function getItemTypeMeta(itemType: string): StatusMeta {
  const normalized = itemType.trim().toLowerCase();
  return (
    ITEM_TYPE_STYLES[normalized] ?? {
      label: toTitleWords(itemType || 'Item'),
      tone: 'neutral',
      badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
      dotClass: 'bg-slate-600',
    }
  );
}

export function getItemStatusMeta(status: string): StatusMeta {
  const normalized = status.trim().toLowerCase();
  return (
    ITEM_STATUS_STYLES[normalized] ?? {
      label: toTitleWords(status || 'Unknown'),
      tone: 'neutral',
      badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
      dotClass: 'bg-slate-600',
    }
  );
}

export function getMatchStatusMeta(status: string): StatusMeta {
  const normalized = status.trim().toLowerCase();
  return (
    MATCH_STATUS_STYLES[normalized] ?? {
      label: toTitleWords(status || 'Unknown'),
      tone: 'neutral',
      badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
      dotClass: 'bg-slate-600',
    }
  );
}

export function getRecoveryStatusMeta(status: string): StatusMeta {
  const normalized = status.trim().toLowerCase();
  return (
    RECOVERY_STATUS_STYLES[normalized] ?? {
      label: toTitleWords(status || 'Unknown'),
      tone: 'neutral',
      badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
      dotClass: 'bg-slate-600',
    }
  );
}

export function getScoreTier(score: number): ScoreTierMeta {
  if (score >= 85) {
    return {
      label: 'High Confidence',
      shortLabel: 'Strong',
      tone: 'success',
      badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
      barClass: 'bg-emerald-700',
    };
  }
  if (score >= 70) {
    return {
      label: 'Probable Match',
      shortLabel: 'Probable',
      tone: 'indigo',
      badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-300',
      barClass: 'bg-indigo-700',
    };
  }
  if (score >= 50) {
    return {
      label: 'Possible Lead',
      shortLabel: 'Lead',
      tone: 'warning',
      badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
      barClass: 'bg-amber-700',
    };
  }
  return {
    label: 'Low Signal',
    shortLabel: 'Weak',
    tone: 'neutral',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    barClass: 'bg-slate-600',
  };
}

export function formatScorePercent(score: number): string {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(score) ? score : 0));
  return `${Math.round(clamped)}%`;
}
