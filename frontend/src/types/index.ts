/** TypeScript API & domain contracts matching backend/app/schemas.py and routers. */

export type ItemType = 'lost' | 'found';

export type ItemStatus =
  | 'open'
  | 'matched'
  | 'verifying'
  | 'ready_for_pickup'
  | 'recovered'
  | (string & {});

export type MatchStatus =
  | 'candidate'
  | 'verifying'
  | 'verified'
  | 'ready_for_pickup'
  | 'recovered'
  | 'rejected'
  | (string & {});

export type RecoveryStatus = 'pending_handoff' | 'completed' | (string & {});

export type ExecutionMode = 'gemini' | 'deterministic_fallback' | (string & {});

export interface HealthResponse {
  status: string;
  app_name: string;
  execution_mode: ExecutionMode;
  gemini_configured: boolean;
  gemini_model: string;
  database_ok: boolean;
}

export interface CampusZoneResponse {
  id: string;
  name: string;
  x: number;
  y: number;
  aliases: string[];
  description: string;
}

export interface SafeHandoffDeskResponse {
  id: string;
  name: string;
  building: string;
  room: string;
  zone: string;
  x: number;
  y: number;
  hours: string;
  walk_minutes?: number | null;
}

export interface CampusZonesPayload {
  zones: CampusZoneResponse[];
  desks: SafeHandoffDeskResponse[];
}

export interface DemoSeedResponse {
  seeded: boolean;
  skipped: boolean;
  existing_items?: number;
  items_created: number;
  matches_created: number;
  execution_mode?: ExecutionMode;
}

export interface ImageMetadata {
  has_image?: boolean;
  format?: string;
  width?: number;
  height?: number;
  aspect_ratio?: number;
  has_exif?: boolean;
  dominant_rgb?: number[];
  dominant_color?: string;
  error?: string;
  [key: string]: unknown;
}

export interface ItemResponse {
  id: string;
  item_type: ItemType;
  title: string;
  description: string;
  category: string;
  brand: string;
  primary_color: string;
  secondary_color: string;
  distinguishing_features: string[];
  campus_zone: string;
  location_detail: string;
  event_time: string;
  reporter_name: string;
  reporter_contact_masked: string;
  image_filename: string | null;
  image_metadata: ImageMetadata;
  pii_redacted: boolean;
  redaction_notes: string[];
  status: ItemStatus;
  created_at: string;
}

export interface ItemListFilters {
  item_type?: ItemType | '';
  campus_zone?: string;
  category?: string;
  status?: string;
  q?: string;
}

export interface MatchListFilters {
  min_score?: number;
  status?: string;
}

export interface MatchResponse {
  id: string;
  lost_item_id: string;
  found_item_id: string;
  overall_score: number;
  spatial_temporal_score: number;
  visual_score: number;
  semantic_score: number;
  rationale: string;
  matching_signals: string[];
  status: MatchStatus;
  created_at: string;
  lost_item: ItemResponse | null;
  found_item: ItemResponse | null;
}

export interface VerificationQuestionPublic {
  id: string;
  prompt: string;
}

export interface VerificationAnswerInput {
  question_id: string;
  answer: string;
}

export interface VerificationStartRequest {
  match_id?: string;
  claimant_name: string;
  claimant_email: string;
}

export interface VerificationStartResponse {
  id: string;
  match_id: string;
  claimant_name: string;
  questions: VerificationQuestionPublic[];
  attempts: number;
  status: string;
  created_at: string;
}

export interface VerificationSubmitRequest {
  answers: VerificationAnswerInput[];
}

export interface QuestionEvaluationItem {
  question_id: string;
  score: number;
  matched: boolean;
  reason: string;
}

export interface RecoveryResponse {
  id: string;
  match_id: string;
  verification_id: string;
  desk_id: string;
  desk_name: string;
  desk_building: string;
  desk_hours: string;
  walk_minutes: number;
  pickup_pin: string;
  status: RecoveryStatus;
  issued_at: string;
  completed_at: string | null;
}

export interface VerificationSubmitResponse {
  id: string;
  match_id: string;
  passed: boolean;
  overall_confidence: number;
  evaluation_scores: QuestionEvaluationItem[];
  feedback: string;
  attempts: number;
  recovery_id: string | null;
  recovery: RecoveryResponse | null;
}

export interface VerificationResponse {
  id: string;
  match_id: string;
  claimant_name: string;
  questions: VerificationQuestionPublic[];
  evaluation_scores: QuestionEvaluationItem[];
  overall_confidence: number;
  passed: boolean;
  feedback: string;
  attempts: number;
  created_at: string;
}

export interface MatchDetailResponse extends MatchResponse {
  verification: VerificationResponse | null;
  recovery: RecoveryResponse | null;
}

export interface RecoveryCompleteRequest {
  pickup_pin: string;
}

export interface RecoveryDetailResponse extends RecoveryResponse {
  match: MatchResponse | null;
}

export interface RecoveryCompleteResponse {
  recovery: RecoveryDetailResponse;
  trace: AgentTraceResponse;
}

export interface AgentTraceResponse {
  id: string;
  item_id: string | null;
  match_id: string | null;
  agent_name: string;
  execution_mode: ExecutionMode;
  summary: string;
  payload: Record<string, unknown>;
  created_at: string;
}

export interface ItemCreateResponse {
  item: ItemResponse;
  matches: MatchResponse[];
  traces: AgentTraceResponse[];
  timing_ms?: {
    vision_ms: number;
    match_ms: number;
    total_ms: number;
  };
}

export interface ItemDetailResponse {
  item: ItemResponse;
  matches: MatchResponse[];
  traces: AgentTraceResponse[];
}

export interface ItemRematchResponse {
  item: ItemResponse;
  matches: MatchResponse[];
  trace: AgentTraceResponse;
}
