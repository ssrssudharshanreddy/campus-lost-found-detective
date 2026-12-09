"""Unit tests for DetectiveMatcherAgent weighted scoring and threshold persistence."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import io

from PIL import Image
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.detective_matcher import DetectiveMatcherAgent
from app.agents.vision_profiler import VisionProfilerAgent
from app.config import Settings
from app.models import Match
from app.services.ai_client import DualModeAIClient


def _solid_png(rgb: tuple[int, int, int]) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (96, 96), color=rgb).save(buf, format="PNG")
    return buf.getvalue()


async def test_weighted_scoring_and_match_persistence(
    db_session: AsyncSession,
    test_settings: Settings,
) -> None:
    """Matching lost/found items >= 70% persist a Match with weighted score and transition items to 'matched'."""
    ai_client = DualModeAIClient(test_settings)
    profiler = VisionProfilerAgent(ai_client)
    matcher = DetectiveMatcherAgent(ai_client, threshold=70.0)
    now = datetime(2026, 12, 9, 12, 0, tzinfo=timezone.utc)
    gray_png = _solid_png((128, 128, 132))

    lost_item, _ = await profiler.profile_and_create_item(
        db_session,
        item_type="lost",
        title="Space Gray Apple MacBook Pro 14-inch",
        raw_description=(
            "Left my space gray Apple MacBook Pro 14-inch at Science Library 2nd floor "
            "study table near stacks with a NASA sticker and small dent."
        ),
        location_detail="Science Library 2nd floor study table",
        event_time=now - timedelta(hours=2),
        reporter_name="Jordan Kim",
        reporter_contact="jkim@campus.edu",
        image_filename="lost_macbook.png",
        image_bytes=gray_png,
        category_hint="electronics",
        hidden_details_input=["Holographic NASA sticker on lid"],
    )

    found_item, _ = await profiler.profile_and_create_item(
        db_session,
        item_type="found",
        title="Apple MacBook Pro Laptop",
        raw_description=(
            "Found a space gray Apple MacBook Pro laptop on a 2nd floor study table at "
            "Science Library near the stacks."
        ),
        location_detail="Science Library 2nd floor study table",
        event_time=now - timedelta(hours=1),
        reporter_name="Library Staff",
        reporter_contact="555-310-4400",
        image_filename="found_macbook.png",
        image_bytes=gray_png,
        category_hint="electronics",
        hidden_details_input=["Holographic NASA sticker on lid"],
    )

    matches, trace = await matcher.find_matches_for_item(db_session, found_item)

    assert len(matches) == 1
    match = matches[0]
    assert match.lost_item_id == lost_item.id
    assert match.found_item_id == found_item.id
    assert match.overall_score >= 70.0
    assert match.status == "candidate"

    expected_weighted = round(
        0.35 * match.spatial_temporal_score
        + 0.35 * match.visual_score
        + 0.30 * match.semantic_score,
        2,
    )
    assert match.overall_score == pytest.approx(expected_weighted, abs=0.02)

    await db_session.refresh(lost_item)
    await db_session.refresh(found_item)
    assert lost_item.status == "matched"
    assert found_item.status == "matched"

    assert trace.agent_name == "DetectiveMatcherAgent"
    assert trace.execution_mode == "deterministic_fallback"
    assert trace.match_id == match.id
    assert trace.payload["matches_found"] == 1


async def test_rejects_unrelated_below_threshold_items(
    db_session: AsyncSession,
    test_settings: Settings,
) -> None:
    """Unrelated items in distant zones and different categories score < 70% and stay 'open'."""
    ai_client = DualModeAIClient(test_settings)
    profiler = VisionProfilerAgent(ai_client)
    matcher = DetectiveMatcherAgent(ai_client, threshold=70.0)
    now = datetime(2026, 12, 9, 12, 0, tzinfo=timezone.utc)

    lost_item, _ = await profiler.profile_and_create_item(
        db_session,
        item_type="lost",
        title="Crimson Fjallraven Backpack",
        raw_description="Lost a crimson Fjallraven backpack near the Transit Hub bus stop.",
        location_detail="Transit Hub bus stop",
        event_time=now - timedelta(days=6),
        reporter_name="Samira Noor",
        reporter_contact="snoor@campus.edu",
        category_hint="bag_backpack",
    )

    found_item, _ = await profiler.profile_and_create_item(
        db_session,
        item_type="found",
        title="Silver Casio Graphing Calculator",
        raw_description="Found a silver Casio calculator on the Athletics & Rec pool bleachers.",
        location_detail="Athletics & Rec pool bleachers",
        event_time=now,
        reporter_name="Rec Staff",
        reporter_contact="rec@campus.edu",
        category_hint="electronics",
    )

    matches, trace = await matcher.find_matches_for_item(db_session, found_item)
    assert matches == []

    persisted_matches = (await db_session.execute(select(Match))).scalars().all()
    assert persisted_matches == []

    await db_session.refresh(lost_item)
    await db_session.refresh(found_item)
    assert lost_item.status == "open"
    assert found_item.status == "open"

    assert trace.agent_name == "DetectiveMatcherAgent"
    assert trace.execution_mode == "deterministic_fallback"
    assert trace.payload["candidates_evaluated"] == 1
    assert trace.payload["matches_found"] == 0
