import type {
  CampusZonesPayload,
  DemoSeedResponse,
  HealthResponse,
  ItemCreateResponse,
  ItemDetailResponse,
  ItemListFilters,
  ItemRematchResponse,
  ItemResponse,
  MatchDetailResponse,
  MatchListFilters,
  RecoveryCompleteResponse,
  RecoveryDetailResponse,
  VerificationStartRequest,
  VerificationStartResponse,
  VerificationSubmitRequest,
  VerificationSubmitResponse,
} from '../types';

const rawApiBase = import.meta.env.VITE_API_BASE_URL?.trim();
const API_BASE = rawApiBase ? rawApiBase.replace(/\/+$/, '') : '/api';

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

function formatErrorDetail(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== 'object') {
    return fallback;
  }

  const record = payload as Record<string, unknown>;
  const detail = record.detail;

  if (typeof detail === 'string' && detail.trim()) {
    return detail.trim();
  }

  if (Array.isArray(detail) && detail.length > 0) {
    const messages = detail
      .map((entry) => {
        if (typeof entry === 'string') return entry;
        if (entry && typeof entry === 'object' && 'msg' in entry) {
          const msg = String((entry as { msg?: unknown }).msg ?? '');
          const loc = Array.isArray((entry as { loc?: unknown }).loc)
            ? (entry as { loc: unknown[] }).loc.slice(1).join('.')
            : '';
          return loc ? `${loc}: ${msg}` : msg;
        }
        return '';
      })
      .filter(Boolean);
    if (messages.length > 0) {
      return messages.join('; ');
    }
  }

  return fallback;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    cache: 'no-store',
  });

  if (!response.ok) {
    let detail = `Request failed (${response.status} ${response.statusText || 'Error'})`;
    try {
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const body: unknown = await response.json();
        detail = formatErrorDetail(body, detail);
      } else {
        const text = (await response.text()).trim();
        if (text) detail = text;
      }
    } catch {
      // Keep fallback detail if error body cannot be parsed.
    }
    throw new ApiError(response.status, detail);
  }

  return (await response.json()) as T;
}

function buildQueryString(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue;
    search.set(key, String(value));
  }
  const serialized = search.toString();
  return serialized ? `?${serialized}` : '';
}

export function getHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>('/health');
}

export function getCampusZones(): Promise<CampusZonesPayload> {
  return requestJson<CampusZonesPayload>('/campus/zones');
}

export function seedDemoData(force = false): Promise<DemoSeedResponse> {
  const query = buildQueryString({ force });
  return requestJson<DemoSeedResponse>(`/demo/seed${query}`, {
    method: 'POST',
  });
}

export function listItems(filters?: ItemListFilters): Promise<ItemResponse[]> {
  const query = buildQueryString({
    item_type: filters?.item_type,
    campus_zone: filters?.campus_zone,
    category: filters?.category,
    status: filters?.status,
    q: filters?.q?.trim(),
  });
  return requestJson<ItemResponse[]>(`/items${query}`);
}

export function getItemDetail(itemId: string): Promise<ItemDetailResponse> {
  return requestJson<ItemDetailResponse>(`/items/${encodeURIComponent(itemId)}`);
}

export function createItem(formData: FormData): Promise<ItemCreateResponse> {
  return requestJson<ItemCreateResponse>('/items', {
    method: 'POST',
    body: formData,
  });
}

export function rematchItem(itemId: string): Promise<ItemRematchResponse> {
  return requestJson<ItemRematchResponse>(`/items/${encodeURIComponent(itemId)}/match`, {
    method: 'POST',
  });
}

export function listMatches(filters?: MatchListFilters): Promise<MatchDetailResponse[]> {
  const query = buildQueryString({
    min_score: filters?.min_score,
    status: filters?.status,
  });
  return requestJson<MatchDetailResponse[]>(`/matches${query}`);
}

export function startVerification(
  matchId: string,
  payload: VerificationStartRequest
): Promise<VerificationStartResponse> {
  return requestJson<VerificationStartResponse>(
    `/matches/${encodeURIComponent(matchId)}/verify/start`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
}

export function submitVerification(
  matchId: string,
  payload: VerificationSubmitRequest
): Promise<VerificationSubmitResponse> {
  return requestJson<VerificationSubmitResponse>(
    `/matches/${encodeURIComponent(matchId)}/verify/submit`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
}

export function listRecoveries(): Promise<RecoveryDetailResponse[]> {
  return requestJson<RecoveryDetailResponse[]>('/recoveries');
}

export function completeRecovery(
  recoveryId: string,
  pickupPin: string
): Promise<RecoveryCompleteResponse> {
  return requestJson<RecoveryCompleteResponse>(
    `/recoveries/${encodeURIComponent(recoveryId)}/complete`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pickup_pin: pickupPin }),
    }
  );
}

export function getUploadUrl(filename: string): string {
  if (!filename) return '';
  return `${API_BASE}/uploads/${encodeURIComponent(filename)}`;
}
