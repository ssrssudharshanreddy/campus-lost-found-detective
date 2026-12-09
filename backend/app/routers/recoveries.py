"""Safe-Handoff Desk recovery listing and PIN completion routes."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.agents import RecoveryCoordinatorAgent
from app.database import get_db
from app.models import Match, Recovery
from app.routers import to_trace_response
from app.schemas import MatchResponse, RecoveryCompleteRequest, RecoveryResponse

router = APIRouter(prefix="/recoveries", tags=["recoveries"])


class RecoveryDetailResponse(RecoveryResponse):
    """Recovery record enriched with public match and lost/found item summaries."""

    match: MatchResponse | None = None


@router.get("", response_model=list[RecoveryDetailResponse])
async def list_recoveries(
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[RecoveryDetailResponse]:
    """List Safe-Handoff Desk recoveries with public match and item summaries."""
    stmt = (
        select(Recovery)
        .options(
            selectinload(Recovery.match).selectinload(Match.lost_item),
            selectinload(Recovery.match).selectinload(Match.found_item),
        )
        .order_by(Recovery.issued_at.desc())
    )
    recoveries = list((await db.execute(stmt)).scalars().all())

    results: list[RecoveryDetailResponse] = []
    for rec in recoveries:
        base = RecoveryResponse.model_validate(rec)
        match_summary = MatchResponse.model_validate(rec.match) if rec.match else None
        results.append(RecoveryDetailResponse(**base.model_dump(), match=match_summary))
    return results


@router.post("/{recovery_id}/complete")
async def complete_recovery_handoff(
    recovery_id: str,
    body: RecoveryCompleteRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, Any]:
    """Verify the 6-digit pickup PIN and mark recovery, match, and items as recovered."""
    stmt = (
        select(Recovery)
        .options(
            selectinload(Recovery.match).selectinload(Match.lost_item),
            selectinload(Recovery.match).selectinload(Match.found_item),
        )
        .where(Recovery.id == recovery_id)
    )
    recovery = await db.scalar(stmt)
    if recovery is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Recovery record not found.",
        )

    coordinator = RecoveryCoordinatorAgent()
    try:
        recovery, trace = await coordinator.complete_handoff(db, recovery, body.pickup_pin)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    await db.commit()

    refreshed = await db.scalar(stmt)
    target = refreshed or recovery
    base = RecoveryResponse.model_validate(target)
    match_summary = MatchResponse.model_validate(target.match) if target.match else None

    return {
        "recovery": RecoveryDetailResponse(**base.model_dump(), match=match_summary),
        "trace": to_trace_response(trace),
    }
