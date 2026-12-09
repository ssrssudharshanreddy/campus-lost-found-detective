"""Health, campus topology, and demo seeding endpoints."""

from __future__ import annotations

import logging
import time
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.campus_data import CAMPUS_ZONES, SAFE_HANDOFF_DESKS
from app.config import get_settings
from app.database import get_db
from app.models import Item
from app.schemas import CampusZoneResponse, HealthResponse, SafeHandoffDeskResponse
from app.seed import seed_demo_data
from app.services.ai_client import DualModeAIClient

router = APIRouter(tags=["health-and-campus"])
logger = logging.getLogger(__name__)


@router.get("/health", response_model=HealthResponse)
async def get_health(db: Annotated[AsyncSession, Depends(get_db)]) -> HealthResponse:
    """Return service health, active AI execution mode, and database connectivity."""
    t0 = time.perf_counter()
    settings = get_settings()
    ai_client = DualModeAIClient(settings)

    db_ok = True
    try:
        await db.scalar(select(func.count(Item.id)))
    except Exception:
        db_ok = False

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    logger.info("GET /api/health completed in %sms (db_ok=%s)", elapsed_ms, db_ok)

    return HealthResponse(
        status="ok" if db_ok else "degraded",
        app_name="CampusTrace AI",
        execution_mode=ai_client.execution_mode,
        gemini_configured=ai_client.is_live_gemini,
        gemini_model=settings.gemini_model,
        database_ok=db_ok,
    )


@router.get("/campus/zones")
async def get_campus_zones() -> dict[str, Any]:
    """Return canonical campus zones and staffed Safe-Handoff Desks."""
    return {
        "zones": [CampusZoneResponse(**zone) for zone in CAMPUS_ZONES],
        "desks": [SafeHandoffDeskResponse(**desk) for desk in SAFE_HANDOFF_DESKS],
    }


@router.post("/demo/seed")
async def trigger_demo_seed(
    db: Annotated[AsyncSession, Depends(get_db)],
    force: Annotated[bool, Query()] = False,
) -> dict[str, Any]:
    """Populate realistic Campus Life demo items and matches (idempotent unless force=true)."""
    return await seed_demo_data(db, force=force)
