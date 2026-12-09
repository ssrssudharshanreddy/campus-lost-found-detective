"""RecoveryCoordinatorAgent: Safe-Handoff Desk assignment, cryptographic PIN, and closure."""

from __future__ import annotations

import secrets

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.campus_data import find_nearest_desk
from app.models import AgentTrace, Item, Match, Recovery, Verification, utcnow


class RecoveryCoordinatorAgent:
    """Coordinates campus Safe-Handoff Desk pickup issuance and PIN-verified completion."""

    async def issue_recovery(
        self,
        db: AsyncSession,
        match: Match,
        verification: Verification,
    ) -> tuple[Recovery, AgentTrace]:
        """Assign the nearest Safe-Handoff Desk and a cryptographic 6-digit PIN after verification."""
        if not verification.passed:
            raise ValueError("Cannot issue recovery before ownership verification has passed.")
        if verification.match_id != match.id:
            raise ValueError("Verification session does not belong to the specified match.")

        lost_item = (
            await db.execute(select(Item).where(Item.id == match.lost_item_id))
        ).scalar_one_or_none()
        found_item = (
            await db.execute(select(Item).where(Item.id == match.found_item_id))
        ).scalar_one_or_none()

        if lost_item is None or found_item is None:
            raise ValueError("Match is missing associated lost or found item records.")

        existing = (
            await db.execute(select(Recovery).where(Recovery.match_id == match.id))
        ).scalar_one_or_none()

        if existing is not None:
            if existing.status == "completed":
                raise ValueError("Recovery for this match has already been completed.")
            trace = AgentTrace(
                item_id=found_item.id,
                match_id=match.id,
                agent_name="RecoveryCoordinatorAgent",
                execution_mode="deterministic",
                summary=(
                    f"Returned existing Safe-Handoff Desk assignment at '{existing.desk_name}' "
                    f"({existing.walk_minutes} min walk)."
                ),
                payload={
                    "recovery_id": existing.id,
                    "match_id": match.id,
                    "desk_id": existing.desk_id,
                    "desk_name": existing.desk_name,
                    "walk_minutes": existing.walk_minutes,
                    "status": existing.status,
                },
            )
            db.add(trace)
            await db.commit()
            await db.refresh(existing)
            await db.refresh(trace)
            return existing, trace

        desk = find_nearest_desk(found_item.campus_zone)
        pickup_pin = f"{100000 + secrets.randbelow(900000)}"

        recovery = Recovery(
            match_id=match.id,
            verification_id=verification.id,
            desk_id=desk["id"],
            desk_name=desk["name"],
            desk_building=desk["building"],
            desk_hours=desk["hours"],
            walk_minutes=int(desk["walk_minutes"]),
            pickup_pin=pickup_pin,
            status="pending_handoff",
        )
        db.add(recovery)

        match.status = "ready_for_pickup"
        lost_item.status = "ready_for_pickup"
        found_item.status = "ready_for_pickup"
        await db.flush()

        trace = AgentTrace(
            item_id=found_item.id,
            match_id=match.id,
            agent_name="RecoveryCoordinatorAgent",
            execution_mode="deterministic",
            summary=(
                f"Issued Safe-Handoff Desk pickup at '{recovery.desk_name}' "
                f"({recovery.walk_minutes} min walk from {found_item.campus_zone})."
            ),
            payload={
                "recovery_id": recovery.id,
                "match_id": match.id,
                "desk_id": recovery.desk_id,
                "desk_name": recovery.desk_name,
                "desk_building": recovery.desk_building,
                "walk_minutes": recovery.walk_minutes,
                "status": recovery.status,
            },
        )
        db.add(trace)
        await db.commit()
        await db.refresh(recovery)
        await db.refresh(trace)

        return recovery, trace

    async def complete_handoff(
        self,
        db: AsyncSession,
        recovery: Recovery,
        submitted_pin: str,
    ) -> tuple[Recovery, AgentTrace]:
        """Validate the 6-digit pickup PIN in constant time and close out the recovery case."""
        if recovery.status != "pending_handoff":
            raise ValueError(
                f"Recovery cannot be completed because current status is '{recovery.status}'."
            )

        candidate_pin = (submitted_pin or "").strip()
        if not candidate_pin or not secrets.compare_digest(recovery.pickup_pin, candidate_pin):
            raise ValueError("Invalid pickup PIN.")

        recovery.status = "completed"
        recovery.completed_at = utcnow()

        match = (
            await db.execute(select(Match).where(Match.id == recovery.match_id))
        ).scalar_one_or_none()

        found_item_id: str | None = None
        if match is not None:
            match.status = "recovered"
            lost_item = (
                await db.execute(select(Item).where(Item.id == match.lost_item_id))
            ).scalar_one_or_none()
            found_item = (
                await db.execute(select(Item).where(Item.id == match.found_item_id))
            ).scalar_one_or_none()
            if lost_item is not None:
                lost_item.status = "recovered"
            if found_item is not None:
                found_item.status = "recovered"
                found_item_id = found_item.id

        trace = AgentTrace(
            item_id=found_item_id,
            match_id=recovery.match_id,
            agent_name="RecoveryCoordinatorAgent",
            execution_mode="deterministic",
            summary=(
                f"Completed Safe-Handoff pickup at '{recovery.desk_name}'; "
                "match and both items marked as recovered."
            ),
            payload={
                "recovery_id": recovery.id,
                "match_id": recovery.match_id,
                "desk_id": recovery.desk_id,
                "status": recovery.status,
            },
        )
        db.add(trace)
        await db.commit()
        await db.refresh(recovery)
        await db.refresh(trace)

        return recovery, trace
