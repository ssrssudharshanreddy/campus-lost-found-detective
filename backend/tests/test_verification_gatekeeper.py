"""Unit tests for VerificationGatekeeperAgent challenge generation, grading, and attempt caps."""

from __future__ import annotations

from datetime import datetime, timezone

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.verification_gatekeeper import (
    VerificationGatekeeperAgent,
    _sanitize_question_prompt,
)
from app.agents.vision_profiler import VisionProfilerAgent
from app.config import Settings
from app.models import Match
from app.services.ai_client import DualModeAIClient


async def _create_candidate_match(
    db_session: AsyncSession,
    ai_client: DualModeAIClient,
) -> Match:
    profiler = VisionProfilerAgent(ai_client)
    now = datetime(2026, 12, 9, 12, 0, tzinfo=timezone.utc)

    lost_item, _ = await profiler.profile_and_create_item(
        db_session,
        item_type="lost",
        title="Space Gray Apple MacBook Pro",
        raw_description="Lost my space gray Apple MacBook Pro at Science Library.",
        location_detail="Science Library 2nd floor",
        event_time=now,
        reporter_name="Jordan Kim",
        reporter_contact="jkim@campus.edu",
        category_hint="electronics",
    )
    found_item, _ = await profiler.profile_and_create_item(
        db_session,
        item_type="found",
        title="Apple MacBook Pro Laptop",
        raw_description="Found a space gray Apple MacBook Pro at Science Library.",
        location_detail="Science Library 2nd floor",
        event_time=now,
        reporter_name="Library Staff",
        reporter_contact="555-310-4400",
        category_hint="electronics",
        hidden_details_input=[
            "Holographic NASA sticker on top lid",
            "Engraved initials J.K. on bottom case",
            "Small dent on front-left corner",
        ],
    )

    match = Match(
        lost_item_id=lost_item.id,
        found_item_id=found_item.id,
        overall_score=91.5,
        spatial_temporal_score=95.0,
        visual_score=90.0,
        semantic_score=89.0,
        rationale="High spatial, visual, and semantic alignment.",
        matching_signals=["Same campus zone: science_library", "Brand match: Apple"],
        status="candidate",
    )
    db_session.add(match)
    await db_session.commit()
    await db_session.refresh(match)
    return match


def test_sanitize_question_prompt_blocks_clue_leakage() -> None:
    """Verify prompt sanitizer replaces prompts that leak expected_clue tokens."""
    sanitized = _sanitize_question_prompt(
        "Does it have a holographic NASA sticker on top lid?",
        "Holographic NASA sticker on top lid",
        0,
        "electronics",
    )
    assert "nasa" not in sanitized.lower()
    assert "holographic" not in sanitized.lower()


async def test_challenge_generation_and_passing_evaluation(
    db_session: AsyncSession,
    test_settings: Settings,
) -> None:
    """Gatekeeper generates 3 non-leaking questions and passes answers >= 70% with >= 2/3 matches."""
    ai_client = DualModeAIClient(test_settings)
    match = await _create_candidate_match(db_session, ai_client)
    gatekeeper = VerificationGatekeeperAgent(ai_client)

    verification, start_trace = await gatekeeper.start_verification(
        db_session,
        match,
        claimant_name="Jordan Kim",
        claimant_email="jkim@campus.edu",
    )

    assert len(verification.questions) == 3
    assert match.status == "verifying"
    assert start_trace.agent_name == "VerificationGatekeeperAgent"
    assert start_trace.execution_mode == "deterministic_fallback"

    forbidden_tokens = ("nasa", "holographic", "j.k.", "front-left")
    for q in verification.questions:
        prompt_low = q["prompt"].lower()
        clue_low = q["expected_clue"].lower()
        assert clue_low
        assert clue_low not in prompt_low
        for tok in forbidden_tokens:
            assert tok not in prompt_low

    graded, grade_trace = await gatekeeper.submit_answers(
        db_session,
        verification,
        [
            "Holographic NASA sticker on top lid",
            "Engraved initials J.K. on bottom case",
            "Small dent on front-left corner",
        ],
    )

    assert graded.passed is True
    assert graded.overall_confidence >= 70.0
    assert sum(1 for item in graded.evaluation_scores if item["matched"]) >= 2
    assert graded.attempts == 1
    assert match.status == "verified"
    assert grade_trace.execution_mode == "deterministic_fallback"


async def test_challenge_fail_and_max_attempts_enforcement(
    db_session: AsyncSession,
    test_settings: Settings,
) -> None:
    """Gatekeeper rejects wrong answers and enforces MAX_ATTEMPTS = 3."""
    ai_client = DualModeAIClient(test_settings)
    match = await _create_candidate_match(db_session, ai_client)
    gatekeeper = VerificationGatekeeperAgent(ai_client)

    assert gatekeeper.MAX_ATTEMPTS == 3

    verification, _ = await gatekeeper.start_verification(
        db_session,
        match,
        claimant_name="Wrong Claimant",
        claimant_email="other@campus.edu",
    )

    wrong_answers = ["I don't know", "No engravings or labels", "No damage at all"]
    for attempt_num in range(1, 4):
        verification, _ = await gatekeeper.submit_answers(
            db_session,
            verification,
            wrong_answers,
        )
        assert verification.passed is False
        assert verification.overall_confidence < 70.0
        assert verification.attempts == attempt_num
        assert match.status == "verifying"

    with pytest.raises(ValueError, match="Maximum verification attempts"):
        await gatekeeper.submit_answers(db_session, verification, wrong_answers)

    with pytest.raises(ValueError, match="Maximum verification attempts"):
        await gatekeeper.start_verification(
            db_session,
            match,
            claimant_name="Wrong Claimant",
            claimant_email="other@campus.edu",
        )
