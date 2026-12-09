"""Match listing and ownership verification gatekeeper API routes."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.agents import RecoveryCoordinatorAgent, VerificationGatekeeperAgent
from app.config import get_settings
from app.database import get_db
from app.models import Match, Recovery, Verification
from app.schemas import (
    MatchResponse,
    QuestionEvaluationItem,
    RecoveryResponse,
    VerificationAnswerInput,
    VerificationQuestionPublic,
    VerificationResponse,
    VerificationStartResponse,
    VerificationSubmitRequest,
    VerificationSubmitResponse,
)
from app.services.ai_client import DualModeAIClient

router = APIRouter(prefix="/matches", tags=["matches"])


class MatchDetailResponse(MatchResponse):
    """Match response enriched with latest public verification and recovery summaries."""

    verification: VerificationResponse | None = None
    recovery: RecoveryResponse | None = None


class VerifyStartBody(BaseModel):
    """Accept claimant details with optional redundant match_id."""

    match_id: str | None = None
    claimant_name: str = Field(..., min_length=1, max_length=120)
    claimant_email: str = Field(..., min_length=3, max_length=200)


def _to_public_verification(verification: Verification) -> VerificationResponse:
    public_questions = [
        VerificationQuestionPublic(id=str(q.get("id", "")), prompt=str(q.get("prompt", "")))
        for q in (verification.questions or [])
    ]
    eval_scores = [
        QuestionEvaluationItem(**item)
        for item in (verification.evaluation_scores or [])
    ]
    return VerificationResponse(
        id=verification.id,
        match_id=verification.match_id,
        claimant_name=verification.claimant_name,
        questions=public_questions,
        evaluation_scores=eval_scores,
        overall_confidence=verification.overall_confidence,
        passed=verification.passed,
        feedback=verification.feedback,
        attempts=verification.attempts,
        created_at=verification.created_at,
    )


def _align_submitted_answers(
    questions: list[dict],
    submitted: list[VerificationAnswerInput],
) -> list[str]:
    question_ids = [str(q.get("id", "")) for q in questions]
    if (
        question_ids
        and len(submitted) == len(question_ids)
        and all(ans.question_id for ans in submitted)
    ):
        answer_by_id = {ans.question_id: ans.answer for ans in submitted}
        if all(qid in answer_by_id for qid in question_ids):
            return [answer_by_id[qid] for qid in question_ids]
        raise ValueError("Submitted question_id values do not match active verification questions.")
    return [ans.answer for ans in submitted]


@router.get("", response_model=list[MatchDetailResponse])
async def list_matches(
    db: Annotated[AsyncSession, Depends(get_db)],
    min_score: Annotated[float | None, Query()] = None,
    match_status: Annotated[str | None, Query(alias="status")] = None,
) -> list[MatchDetailResponse]:
    """List persisted lost/found matches with public item, verification, and recovery details."""
    stmt = select(Match).options(
        selectinload(Match.lost_item),
        selectinload(Match.found_item),
    )
    if min_score is not None:
        stmt = stmt.where(Match.overall_score >= min_score)
    if match_status:
        stmt = stmt.where(Match.status == match_status.strip().lower())
    stmt = stmt.order_by(Match.overall_score.desc(), Match.created_at.desc())

    matches = list((await db.execute(stmt)).scalars().all())
    match_ids = [m.id for m in matches]

    latest_verifications: dict[str, Verification] = {}
    latest_recoveries: dict[str, Recovery] = {}

    if match_ids:
        ver_rows = (
            await db.execute(
                select(Verification)
                .where(Verification.match_id.in_(match_ids))
                .order_by(Verification.created_at.desc())
            )
        ).scalars().all()
        for ver in ver_rows:
            latest_verifications.setdefault(ver.match_id, ver)

        rec_rows = (
            await db.execute(
                select(Recovery)
                .where(Recovery.match_id.in_(match_ids))
                .order_by(Recovery.issued_at.desc())
            )
        ).scalars().all()
        for rec in rec_rows:
            latest_recoveries.setdefault(rec.match_id, rec)

    results: list[MatchDetailResponse] = []
    for match in matches:
        base = MatchResponse.model_validate(match)
        ver = latest_verifications.get(match.id)
        rec = latest_recoveries.get(match.id)
        results.append(
            MatchDetailResponse(
                **base.model_dump(),
                verification=_to_public_verification(ver) if ver else None,
                recovery=RecoveryResponse.model_validate(rec) if rec else None,
            )
        )
    return results


@router.post("/{match_id}/verify/start", response_model=VerificationStartResponse)
async def start_verification(
    match_id: str,
    body: VerifyStartBody,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> VerificationStartResponse:
    """Start an ownership challenge session and return 3 non-leaking questions."""
    if body.match_id and body.match_id != match_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Path match_id does not match request body match_id.",
        )

    match = await db.scalar(select(Match).where(Match.id == match_id))
    if match is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Match not found.")

    ai_client = DualModeAIClient(get_settings())
    gatekeeper = VerificationGatekeeperAgent(ai_client)

    try:
        verification, _ = await gatekeeper.start_verification(
            db,
            match,
            body.claimant_name.strip(),
            body.claimant_email.strip(),
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    await db.commit()

    public_questions = [
        VerificationQuestionPublic(id=str(q.get("id", "")), prompt=str(q.get("prompt", "")))
        for q in (verification.questions or [])
    ]
    return VerificationStartResponse(
        id=verification.id,
        match_id=verification.match_id,
        claimant_name=verification.claimant_name,
        questions=public_questions,
        attempts=verification.attempts,
        status=match.status,
        created_at=verification.created_at,
    )


@router.post("/{match_id}/verify/submit", response_model=VerificationSubmitResponse)
async def submit_verification_answers(
    match_id: str,
    body: VerificationSubmitRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> VerificationSubmitResponse:
    """Grade ownership answers and auto-issue Safe-Handoff Desk recovery on pass."""
    match = await db.scalar(select(Match).where(Match.id == match_id))
    if match is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Match not found.")

    verification = await db.scalar(
        select(Verification)
        .where(Verification.match_id == match_id)
        .order_by(Verification.created_at.desc())
    )
    if verification is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active verification session found for this match.",
        )

    ai_client = DualModeAIClient(get_settings())
    gatekeeper = VerificationGatekeeperAgent(ai_client)

    try:
        ordered_answers = _align_submitted_answers(verification.questions or [], body.answers)
        verification, _ = await gatekeeper.submit_answers(db, verification, ordered_answers)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    recovery: Recovery | None = None
    if verification.passed:
        recovery = await db.scalar(
            select(Recovery)
            .where(Recovery.match_id == match.id)
            .order_by(Recovery.issued_at.desc())
        )
        if recovery is None:
            coordinator = RecoveryCoordinatorAgent()
            try:
                recovery, _ = await coordinator.issue_recovery(db, match, verification)
            except ValueError as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
                ) from exc

    await db.commit()

    return VerificationSubmitResponse(
        id=verification.id,
        match_id=verification.match_id,
        passed=verification.passed,
        overall_confidence=verification.overall_confidence,
        evaluation_scores=[
            QuestionEvaluationItem(**item)
            for item in (verification.evaluation_scores or [])
        ],
        feedback=verification.feedback,
        attempts=verification.attempts,
        recovery_id=recovery.id if recovery else None,
        recovery=RecoveryResponse.model_validate(recovery) if recovery else None,
    )
