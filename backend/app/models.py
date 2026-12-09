"""SQLAlchemy 2.0 ORM models for CampusTrace AI."""

from datetime import datetime, timezone
from typing import Any, Optional
import uuid

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    """Return current UTC timestamp."""
    return datetime.now(timezone.utc)


def new_uuid() -> str:
    """Return a new UUID4 string."""
    return str(uuid.uuid4())


class Item(Base):
    """Lost or found campus item record with internal PII and private ground-truth clues."""

    __tablename__ = "items"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    item_type: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    raw_description: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    brand: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    primary_color: Mapped[str] = mapped_column(String(40), nullable=False, default="unknown")
    secondary_color: Mapped[str] = mapped_column(String(40), nullable=False, default="")
    distinguishing_features: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    hidden_details: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    campus_zone: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    location_detail: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    event_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    reporter_name: Mapped[str] = mapped_column(String(120), nullable=False, default="Anonymous")
    reporter_contact_masked: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    image_filename: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    image_metadata: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    pii_redacted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    redaction_notes: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="open", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class Match(Base):
    """Candidate or verified link between a lost item and a found item."""

    __tablename__ = "matches"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    lost_item_id: Mapped[str] = mapped_column(String(36), ForeignKey("items.id"), nullable=False, index=True)
    found_item_id: Mapped[str] = mapped_column(String(36), ForeignKey("items.id"), nullable=False, index=True)
    overall_score: Mapped[float] = mapped_column(Float, nullable=False)
    spatial_temporal_score: Mapped[float] = mapped_column(Float, nullable=False)
    visual_score: Mapped[float] = mapped_column(Float, nullable=False)
    semantic_score: Mapped[float] = mapped_column(Float, nullable=False)
    rationale: Mapped[str] = mapped_column(Text, nullable=False)
    matching_signals: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="candidate", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    lost_item: Mapped[Item] = relationship("Item", foreign_keys=[lost_item_id], lazy="selectin")
    found_item: Mapped[Item] = relationship("Item", foreign_keys=[found_item_id], lazy="selectin")


class Verification(Base):
    """Ownership challenge session for a candidate match."""

    __tablename__ = "verifications"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    match_id: Mapped[str] = mapped_column(String(36), ForeignKey("matches.id"), nullable=False, index=True)
    claimant_name: Mapped[str] = mapped_column(String(120), nullable=False)
    claimant_email: Mapped[str] = mapped_column(String(200), nullable=False)
    questions: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    answers: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    evaluation_scores: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    overall_confidence: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    passed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    feedback: Mapped[str] = mapped_column(Text, nullable=False, default="")
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    match: Mapped[Match] = relationship("Match", foreign_keys=[match_id], lazy="selectin")


class Recovery(Base):
    """Safe-Handoff Desk assignment and 6-digit pickup PIN record."""

    __tablename__ = "recoveries"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    match_id: Mapped[str] = mapped_column(String(36), ForeignKey("matches.id"), nullable=False, index=True)
    verification_id: Mapped[str] = mapped_column(String(36), ForeignKey("verifications.id"), nullable=False, index=True)
    desk_id: Mapped[str] = mapped_column(String(64), nullable=False)
    desk_name: Mapped[str] = mapped_column(String(120), nullable=False)
    desk_building: Mapped[str] = mapped_column(String(120), nullable=False)
    desk_hours: Mapped[str] = mapped_column(String(120), nullable=False)
    walk_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    pickup_pin: Mapped[str] = mapped_column(String(12), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending_handoff", index=True)
    issued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    match: Mapped[Match] = relationship("Match", foreign_keys=[match_id], lazy="selectin")
    verification: Mapped[Verification] = relationship("Verification", foreign_keys=[verification_id], lazy="selectin")


class AgentTrace(Base):
    """Audit trail record for each autonomous agent execution."""

    __tablename__ = "agent_traces"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    item_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("items.id"), nullable=True, index=True)
    match_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("matches.id"), nullable=True, index=True)
    agent_name: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    execution_mode: Mapped[str] = mapped_column(String(32), nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    payload: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
