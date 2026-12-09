"""Pydantic v2 API and structured AI output schemas for CampusTrace AI."""

from datetime import datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


# ---------------------------------------------------------------------------
# Structured AI Output Schemas (used by DualModeAIClient & google-genai)
# ---------------------------------------------------------------------------


class VisionProfileAIOutput(BaseModel):
    """Structured item profiling output from VisionProfiler / DualModeAIClient."""

    title: str
    category: str
    brand: str = ""
    primary_color: str
    secondary_color: str = ""
    distinguishing_features: list[str] = Field(default_factory=list)
    hidden_details: list[str] = Field(default_factory=list)
    redacted_description: str
    pii_redacted: bool = False
    redaction_notes: list[str] = Field(default_factory=list)
    normalized_campus_zone: str


class SemanticMatchAIOutput(BaseModel):
    """Structured semantic comparison output between a lost and found item."""

    semantic_score: float = Field(ge=0.0, le=100.0)
    matching_signals: list[str] = Field(default_factory=list)
    rationale: str


class ChallengeQuestionAIItem(BaseModel):
    """Internal ownership challenge question containing private expected_clue."""

    id: str
    prompt: str
    expected_clue: str


class ChallengeQuestionsAIOutput(BaseModel):
    """Structured list of 3 targeted ownership verification questions."""

    questions: list[ChallengeQuestionAIItem]


class QuestionEvaluationItem(BaseModel):
    """Per-question evaluation score and explanation."""

    question_id: str
    score: float = Field(ge=0.0, le=100.0)
    matched: bool
    reason: str


class AnswerEvaluationAIOutput(BaseModel):
    """Structured ownership answer grading result."""

    question_scores: list[QuestionEvaluationItem]
    overall_confidence: float = Field(ge=0.0, le=100.0)
    passed: bool
    feedback: str


# ---------------------------------------------------------------------------
# Public API Schemas (Privacy-safe: strip hidden_details, raw_description, expected_clue)
# ---------------------------------------------------------------------------


class ItemCreate(BaseModel):
    """Optional JSON payload schema for item creation."""

    item_type: Literal["lost", "found"]
    title: str = ""
    description: str = Field(..., min_length=3)
    category: str = ""
    brand: str = ""
    primary_color: str = ""
    secondary_color: str = ""
    campus_zone: str = ""
    location_detail: str = ""
    event_time: Optional[datetime] = None
    reporter_name: str = "Anonymous"
    reporter_contact: str = ""
    hidden_details: list[str] = Field(default_factory=list)


class ItemResponse(BaseModel):
    """Public-safe item representation. Strictly omits hidden_details and raw_description."""

    model_config = ConfigDict(from_attributes=True, extra="ignore")

    id: str
    item_type: str
    title: str
    description: str
    category: str
    brand: str = ""
    primary_color: str
    secondary_color: str = ""
    distinguishing_features: list[str] = Field(default_factory=list)
    campus_zone: str
    location_detail: str = ""
    event_time: datetime
    reporter_name: str
    reporter_contact_masked: str = ""
    image_filename: Optional[str] = None
    image_metadata: dict[str, Any] = Field(default_factory=dict)
    pii_redacted: bool
    redaction_notes: list[str] = Field(default_factory=list)
    status: str
    created_at: datetime


class MatchResponse(BaseModel):
    """Candidate or verified match response."""

    model_config = ConfigDict(from_attributes=True, extra="ignore")

    id: str
    lost_item_id: str
    found_item_id: str
    overall_score: float
    spatial_temporal_score: float
    visual_score: float
    semantic_score: float
    rationale: str
    matching_signals: list[str] = Field(default_factory=list)
    status: str
    created_at: datetime
    lost_item: Optional[ItemResponse] = None
    found_item: Optional[ItemResponse] = None


class VerificationQuestionPublic(BaseModel):
    """Public challenge question shown to claimants. Strictly omits expected_clue."""

    model_config = ConfigDict(extra="ignore")

    id: str
    prompt: str


class VerificationAnswerInput(BaseModel):
    """Single answer submitted by a claimant."""

    question_id: str
    answer: str = ""


class VerificationStartRequest(BaseModel):
    """Request payload to start ownership verification for a match."""

    match_id: str
    claimant_name: str = Field(..., min_length=1, max_length=120)
    claimant_email: str = Field(..., min_length=3, max_length=200)


class VerificationStartResponse(BaseModel):
    """Response payload returning public verification questions."""

    model_config = ConfigDict(from_attributes=True, extra="ignore")

    id: str
    match_id: str
    claimant_name: str
    questions: list[VerificationQuestionPublic]
    attempts: int
    status: str = "verifying"
    created_at: datetime


class VerificationSubmitRequest(BaseModel):
    """Request payload submitting answers for a verification session."""

    answers: list[VerificationAnswerInput]


class RecoveryResponse(BaseModel):
    """Safe-Handoff Desk assignment and pickup PIN response."""

    model_config = ConfigDict(from_attributes=True, extra="ignore")

    id: str
    match_id: str
    verification_id: str
    desk_id: str
    desk_name: str
    desk_building: str
    desk_hours: str
    walk_minutes: int
    pickup_pin: str
    status: str
    issued_at: datetime
    completed_at: Optional[datetime] = None


class VerificationSubmitResponse(BaseModel):
    """Response payload after grading verification answers."""

    id: str
    match_id: str
    passed: bool
    overall_confidence: float
    evaluation_scores: list[QuestionEvaluationItem] = Field(default_factory=list)
    feedback: str
    attempts: int
    recovery_id: Optional[str] = None
    recovery: Optional[RecoveryResponse] = None


class VerificationResponse(BaseModel):
    """Public-safe verification status view (omits expected_clue and claimant_email)."""

    model_config = ConfigDict(from_attributes=True, extra="ignore")

    id: str
    match_id: str
    claimant_name: str
    questions: list[VerificationQuestionPublic] = Field(default_factory=list)
    evaluation_scores: list[QuestionEvaluationItem] = Field(default_factory=list)
    overall_confidence: float
    passed: bool
    feedback: str
    attempts: int
    created_at: datetime


class RecoveryCompleteRequest(BaseModel):
    """Request payload to complete a recovery handoff with the 6-digit PIN."""

    pickup_pin: str = Field(..., min_length=4, max_length=12)


class AgentTraceResponse(BaseModel):
    """Public audit trail entry for an autonomous agent run."""

    model_config = ConfigDict(from_attributes=True, extra="ignore")

    id: str
    item_id: Optional[str] = None
    match_id: Optional[str] = None
    agent_name: str
    execution_mode: str
    summary: str
    payload: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime


class HealthResponse(BaseModel):
    """Service health and AI mode status."""

    status: str
    app_name: str = "CampusTrace AI"
    execution_mode: str
    gemini_configured: bool
    gemini_model: str
    database_ok: bool = True


class CampusZoneResponse(BaseModel):
    """Canonical campus zone metadata for map & selection UI."""

    id: str
    name: str
    x: float
    y: float
    aliases: list[str] = Field(default_factory=list)
    description: str


class SafeHandoffDeskResponse(BaseModel):
    """Staffed campus Safe-Handoff Desk metadata."""

    id: str
    name: str
    building: str
    room: str
    zone: str
    x: float
    y: float
    hours: str
    walk_minutes: Optional[int] = None
