"""Unit tests for RecoveryCoordinatorAgent Safe-Handoff Desk assignment, PINs, and closure."""

from __future__ import annotations

from datetime import datetime, timezone

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.recovery_coordinator import RecoveryCoordinatorAgent
from app.agents.vision_profiler import VisionProfilerAgent
from app.campus_data import find_nearest_desk
from app.config import Settings
from app.models import Match, Verification
from app.services.ai_client import DualModeAIClient


async def _create_verified_match(
    db_session: AsyncSession,
    ai_client: DualModeAIClient,
    *,
    found_location: str,
) -> tuple[Match, Verification]:
    profiler = VisionProfilerAgent(ai_client)
    now = datetime(2026, 12, 9, 12, 0, tzinfo=timezone.utc)

    lost_item, _ = await profiler.profile_and_create_item(
        db_session,
        item_type="lost",
        title="Teal Hydro Flask",
        raw_description="Lost my teal Hydro Flask bottle on campus.",
        location_detail=found_location,
        event_time=now,
        reporter_name="Meera Patel",
        reporter_contact="mpatel@campus.edu",
        category_hint="bottle_flask",
    )
    found_item, _ = await profiler.profile_and_create_item(
        db_session,
        item_type="found",
        title="Teal Hydro Flask",
        raw_description="Found a teal Hydro Flask bottle on campus.",
        location_detail=found_location,
        event_time=now,
        reporter_name="Staff",
        reporter_contact="staff@campus.edu",
        category_hint="bottle_flask",
    )

    match = Match(
        lost_item_id=lost_item.id,
        found_item_id=found_item.id,
        overall_score=93.0,
        spatial_temporal_score=98.0,
        visual_score=92.0,
        semantic_score=89.0,
        rationale="Strong match across zone and attributes.",
        matching_signals=["Same campus zone"],
        status="verified",
    )
    db_session.add(match)
    await db_session.flush()

    verification = Verification(
        match_id=match.id,
        claimant_name="Meera Patel",
        claimant_email="mpatel@campus.edu",
        questions=[{"id": "q1", "prompt": "Describe sticker", "expected_clue": "Mountain decal"}],
        answers=[{"question_id": "q1", "answer": "Mountain decal"}],
        evaluation_scores=[{"question_id": "q1", "score": 95.0, "matched": True, "reason": "Matched"}],
        overall_confidence=95.0,
        passed=True,
        feedback="Verified",
        attempts=1,
    )
    db_session.add(verification)
    await db_session.commit()
    await db_session.refresh(match)
    await db_session.refresh(verification)
    return match, verification


@pytest.mark.parametrize(
    ("location_text", "expected_zone", "expected_desk_id"),
    [
        ("Main Library 3rd floor", "main_library", "desk_main_library"),
        ("Science Library 2nd floor", "science_library", "desk_engineering_security"),
        ("Student Union espresso bar", "student_union", "desk_student_union"),
        ("Athletics & Rec basketball court", "athletics_rec", "desk_athletics_checkin"),
        ("Transit Hub Bay 2", "transit_hub", "desk_transit_safety"),
    ],
)
async def test_nearest_desk_assignment_per_zone(
    db_session: AsyncSession,
    test_settings: Settings,
    location_text: str,
    expected_zone: str,
    expected_desk_id: str,
) -> None:
    """Issue recovery assigns the nearest Safe-Handoff Desk for the found item's Campus Zone."""
    ai_client = DualModeAIClient(test_settings)
    match, verification = await _create_verified_match(
        db_session,
        ai_client,
        found_location=location_text,
    )
    coordinator = RecoveryCoordinatorAgent()

    recovery, trace = await coordinator.issue_recovery(db_session, match, verification)

    expected_desk = find_nearest_desk(expected_zone)
    assert expected_desk["id"] == expected_desk_id
    assert recovery.desk_id == expected_desk_id
    assert recovery.walk_minutes == expected_desk["walk_minutes"]
    assert len(recovery.pickup_pin) == 6
    assert recovery.pickup_pin.isdigit()
    assert 100000 <= int(recovery.pickup_pin) <= 999999
    assert recovery.status == "pending_handoff"

    await db_session.refresh(match)
    await db_session.refresh(match.lost_item)
    await db_session.refresh(match.found_item)
    assert match.status == "ready_for_pickup"
    assert match.lost_item.status == "ready_for_pickup"
    assert match.found_item.status == "ready_for_pickup"
    assert trace.agent_name == "RecoveryCoordinatorAgent"


async def test_wrong_pin_rejected_and_complete_handoff_recovers_all(
    db_session: AsyncSession,
    test_settings: Settings,
) -> None:
    """Wrong pickup PIN raises ValueError; valid PIN transitions recovery, match, and items to 'recovered'."""
    ai_client = DualModeAIClient(test_settings)
    match, verification = await _create_verified_match(
        db_session,
        ai_client,
        found_location="Student Union lobby",
    )
    coordinator = RecoveryCoordinatorAgent()

    recovery, _ = await coordinator.issue_recovery(db_session, match, verification)
    wrong_pin = "000000" if recovery.pickup_pin != "000000" else "999999"

    with pytest.raises(ValueError, match="Invalid pickup PIN"):
        await coordinator.complete_handoff(db_session, recovery, wrong_pin)

    await db_session.refresh(recovery)
    assert recovery.status == "pending_handoff"

    completed, close_trace = await coordinator.complete_handoff(
        db_session,
        recovery,
        recovery.pickup_pin,
    )

    assert completed.status == "completed"
    assert completed.completed_at is not None

    await db_session.refresh(match)
    await db_session.refresh(match.lost_item)
    await db_session.refresh(match.found_item)
    assert match.status == "recovered"
    assert match.lost_item.status == "recovered"
    assert match.found_item.status == "recovered"
    assert close_trace.agent_name == "RecoveryCoordinatorAgent"
    assert close_trace.payload["status"] == "completed"
