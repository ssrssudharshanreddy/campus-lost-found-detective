"""API router package and shared sanitization/storage helpers."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from app.config import Settings
from app.models import AgentTrace
from app.schemas import AgentTraceResponse

BACKEND_ROOT = Path(__file__).resolve().parents[2]

_SENSITIVE_TRACE_KEYS = frozenset(
    {
        "hidden_details",
        "expected_clue",
        "raw_description",
        "reporter_contact",
        "claimant_email",
        "pickup_pin",
    }
)


def resolve_upload_dir(settings: Settings) -> Path:
    """Resolve and ensure the configured upload directory exists safely on read-only FS."""
    raw = Path(settings.upload_dir)
    is_rooted = raw.is_absolute() or str(settings.upload_dir).startswith("/")
    target = raw if is_rooted else (BACKEND_ROOT / raw)
    try:
        target.mkdir(parents=True, exist_ok=True)
        return target
    except OSError:
        fallback = Path("/tmp/campustrace_uploads")
        fallback.mkdir(parents=True, exist_ok=True)
        return fallback


def sanitize_trace_payload(value: Any) -> Any:
    """Recursively strip sensitive or private keys from AgentTrace payloads."""
    if isinstance(value, dict):
        return {
            k: sanitize_trace_payload(v)
            for k, v in value.items()
            if k not in _SENSITIVE_TRACE_KEYS
        }
    if isinstance(value, list):
        return [sanitize_trace_payload(item) for item in value]
    return value


def to_trace_response(trace: AgentTrace) -> AgentTraceResponse:
    """Convert an AgentTrace ORM object into a sanitized public schema."""
    return AgentTraceResponse(
        id=trace.id,
        item_id=trace.item_id,
        match_id=trace.match_id,
        agent_name=trace.agent_name,
        execution_mode=trace.execution_mode,
        summary=trace.summary,
        payload=sanitize_trace_payload(trace.payload or {}),
        created_at=trace.created_at,
    )
