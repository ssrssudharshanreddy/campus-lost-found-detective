"""Item intake, search, detail, and re-matching API routes."""

from __future__ import annotations

import json
import logging
import time
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.agents import DetectiveMatcherAgent, VisionProfilerAgent
from app.campus_data import get_zone, normalize_campus_zone
from app.config import get_settings
from app.database import get_db
from app.models import AgentTrace, Item, Match, utcnow
from app.routers import resolve_upload_dir, to_trace_response
from app.schemas import ItemResponse, MatchResponse
from app.services.ai_client import DualModeAIClient

router = APIRouter(prefix="/items", tags=["items"])
logger = logging.getLogger(__name__)

ALLOWED_IMAGE_EXTENSIONS = frozenset({"png", "jpg", "jpeg", "webp"})


def _parse_event_time(raw_value: str | None) -> datetime:
    if not raw_value or not raw_value.strip():
        return utcnow()
    normalized = raw_value.strip()
    if normalized.endswith("Z"):
        normalized = normalized[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(normalized)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid event_time; expected ISO-8601 datetime string.",
        ) from exc
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed


def _parse_hidden_details(raw_value: str | None) -> list[str] | None:
    if not raw_value or not raw_value.strip():
        return None
    cleaned = raw_value.strip()
    if cleaned.startswith("["):
        try:
            loaded = json.loads(cleaned)
        except json.JSONDecodeError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="hidden_details JSON array could not be parsed.",
            ) from exc
        if not isinstance(loaded, list):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="hidden_details JSON must be a list of strings.",
            )
        items = [str(entry).strip() for entry in loaded if str(entry).strip()]
        return items or None

    parts = [part.strip() for part in cleaned.replace("\n", ",").split(",")]
    items = [part for part in parts if part]
    return items or None


def _combine_location_detail(campus_zone: str, location_detail: str) -> str:
    zone_input = campus_zone.strip()
    detail_input = location_detail.strip()
    if not zone_input:
        return detail_input
    zone_info = get_zone(zone_input)
    if not detail_input:
        return zone_info["name"]
    if normalize_campus_zone(detail_input) == zone_info["id"]:
        return detail_input
    return f"{zone_info['name']} - {detail_input}"


async def _load_matches_with_items(
    db: AsyncSession,
    match_ids: list[str],
) -> list[Match]:
    if not match_ids:
        return []
    result = await db.execute(
        select(Match)
        .options(selectinload(Match.lost_item), selectinload(Match.found_item))
        .where(Match.id.in_(match_ids))
        .order_by(Match.overall_score.desc(), Match.created_at.desc())
    )
    return list(result.scalars().all())


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_item(
    db: Annotated[AsyncSession, Depends(get_db)],
    item_type: Annotated[Literal["lost", "found"], Form()],
    description: Annotated[str, Form(min_length=3)],
    title: Annotated[str, Form()] = "",
    location_detail: Annotated[str, Form()] = "",
    campus_zone: Annotated[str, Form()] = "",
    event_time: Annotated[str | None, Form()] = None,
    reporter_name: Annotated[str, Form()] = "Anonymous",
    reporter_contact: Annotated[str, Form()] = "",
    category_hint: Annotated[str | None, Form()] = None,
    hidden_details: Annotated[str | None, Form()] = None,
    image: Annotated[UploadFile | None, File()] = None,
) -> dict[str, Any]:
    """Ingest a lost/found report via VisionProfilerAgent and run DetectiveMatcherAgent."""
    settings = get_settings()
    ai_client = DualModeAIClient(settings)

    parsed_event_time = _parse_event_time(event_time)
    parsed_hidden = _parse_hidden_details(hidden_details)
    effective_location = _combine_location_detail(campus_zone, location_detail)

    saved_filename: str | None = None
    image_bytes: bytes | None = None
    if image is not None and image.filename:
        ext = Path(image.filename).suffix.lower().lstrip(".")
        if ext not in ALLOWED_IMAGE_EXTENSIONS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unsupported image extension. Allowed: png, jpg, jpeg, webp.",
            )
        image_bytes = await image.read()
        if len(image_bytes) == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded image file is empty.",
            )
        if len(image_bytes) > settings.max_upload_bytes:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Image exceeds max upload size of {settings.max_upload_bytes} bytes.",
            )
        upload_dir = resolve_upload_dir(settings)
        saved_filename = f"{uuid.uuid4()}.{ext}"
        (upload_dir / saved_filename).write_bytes(image_bytes)

    t_start = time.perf_counter()
    profiler = VisionProfilerAgent(ai_client)
    matcher = DetectiveMatcherAgent(ai_client)

    t_vision = time.perf_counter()
    item, vision_trace = await profiler.profile_and_create_item(
        db,
        item_type=item_type,
        title=title.strip(),
        raw_description=description.strip(),
        location_detail=effective_location,
        event_time=parsed_event_time,
        reporter_name=reporter_name.strip() or "Anonymous",
        reporter_contact=reporter_contact.strip(),
        image_filename=saved_filename,
        image_bytes=image_bytes,
        category_hint=category_hint.strip() if category_hint and category_hint.strip() else None,
        hidden_details_input=parsed_hidden,
    )
    vision_ms = round((time.perf_counter() - t_vision) * 1000.0, 2)

    t_match = time.perf_counter()
    matches, match_trace = await matcher.find_matches_for_item(db, item)
    match_ms = round((time.perf_counter() - t_match) * 1000.0, 2)

    await db.commit()
    await db.refresh(item)
    refreshed_item = await db.scalar(select(Item).where(Item.id == item.id))
    loaded_matches = await _load_matches_with_items(db, [m.id for m in matches])
    total_ms = round((time.perf_counter() - t_start) * 1000.0, 2)
    logger.info(
        "POST /api/items completed in %sms (vision=%sms, match=%sms, matches=%s)",
        total_ms,
        vision_ms,
        match_ms,
        len(loaded_matches),
    )

    return {
        "item": ItemResponse.model_validate(refreshed_item or item),
        "matches": [MatchResponse.model_validate(m) for m in loaded_matches],
        "traces": [to_trace_response(vision_trace), to_trace_response(match_trace)],
        "timing_ms": {"vision_ms": vision_ms, "match_ms": match_ms, "total_ms": total_ms},
    }


@router.get("", response_model=list[ItemResponse])
async def list_items(
    db: Annotated[AsyncSession, Depends(get_db)],
    item_type: Annotated[str | None, Query()] = None,
    campus_zone: Annotated[str | None, Query()] = None,
    category: Annotated[str | None, Query()] = None,
    item_status: Annotated[str | None, Query(alias="status")] = None,
    q: Annotated[str | None, Query()] = None,
) -> list[ItemResponse]:
    """List public-safe lost/found items with optional filters."""
    stmt = select(Item)
    if item_type:
        stmt = stmt.where(Item.item_type == item_type.strip().lower())
    if campus_zone:
        stmt = stmt.where(Item.campus_zone == campus_zone.strip().lower())
    if category:
        stmt = stmt.where(Item.category == category.strip().lower())
    if item_status:
        stmt = stmt.where(Item.status == item_status.strip().lower())
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Item.title.ilike(pattern),
                Item.description.ilike(pattern),
                Item.brand.ilike(pattern),
                Item.category.ilike(pattern),
                Item.primary_color.ilike(pattern),
                Item.location_detail.ilike(pattern),
            )
        )

    stmt = stmt.order_by(Item.created_at.desc())
    result = await db.execute(stmt)
    return [ItemResponse.model_validate(row) for row in result.scalars().all()]


@router.get("/{item_id}")
async def get_item_detail(
    item_id: str,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, Any]:
    """Fetch public-safe item details, associated matches, and sanitized agent traces."""
    item = await db.scalar(select(Item).where(Item.id == item_id))
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item not found.")

    match_stmt = (
        select(Match)
        .options(selectinload(Match.lost_item), selectinload(Match.found_item))
        .where(or_(Match.lost_item_id == item_id, Match.found_item_id == item_id))
        .order_by(Match.overall_score.desc(), Match.created_at.desc())
    )
    matches = list((await db.execute(match_stmt)).scalars().all())
    match_ids = [m.id for m in matches]

    if match_ids:
        trace_filter = or_(AgentTrace.item_id == item_id, AgentTrace.match_id.in_(match_ids))
    else:
        trace_filter = AgentTrace.item_id == item_id

    trace_stmt = select(AgentTrace).where(trace_filter).order_by(AgentTrace.created_at.asc())
    traces = list((await db.execute(trace_stmt)).scalars().all())

    return {
        "item": ItemResponse.model_validate(item),
        "matches": [MatchResponse.model_validate(m) for m in matches],
        "traces": [to_trace_response(t) for t in traces],
    }


@router.post("/{item_id}/match")
async def rerun_item_matching(
    item_id: str,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, Any]:
    """Re-run DetectiveMatcherAgent for an existing item and return updated matches."""
    item = await db.scalar(select(Item).where(Item.id == item_id))
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item not found.")

    ai_client = DualModeAIClient(get_settings())
    matcher = DetectiveMatcherAgent(ai_client)
    matches, trace = await matcher.find_matches_for_item(db, item)
    await db.commit()

    refreshed_item = await db.scalar(select(Item).where(Item.id == item.id))
    loaded_matches = await _load_matches_with_items(db, [m.id for m in matches])

    return {
        "item": ItemResponse.model_validate(refreshed_item or item),
        "matches": [MatchResponse.model_validate(m) for m in loaded_matches],
        "trace": to_trace_response(trace),
    }
