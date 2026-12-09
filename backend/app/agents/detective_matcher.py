"""DetectiveMatcherAgent: weighted spatial-temporal, visual, and semantic cross-matching."""

from __future__ import annotations

import asyncio
import re
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.campus_data import zone_distance
from app.config import get_settings
from app.models import AgentTrace, Item, Match
from app.services.ai_client import DualModeAIClient, _as_dict

_COLOR_EQUIVALENCE_GROUPS: tuple[frozenset[str], ...] = (
    frozenset({"gray", "grey", "silver", "charcoal"}),
    frozenset({"navy", "blue"}),
    frozenset({"brown", "beige"}),
    frozenset({"green", "olive", "teal"}),
    frozenset({"yellow", "gold"}),
    frozenset({"red", "orange", "pink"}),
)


def _to_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _colors_similar(color_a: str, color_b: str) -> bool:
    if not color_a or not color_b:
        return False
    if color_a == color_b:
        return True
    return any(color_a in group and color_b in group for group in _COLOR_EQUIVALENCE_GROUPS)


def _compute_spatial_temporal_score(lost_item: Item, found_item: Item) -> tuple[float, list[str]]:
    """Score spatial proximity (60%) and chronological plausibility (40%) on a 0..100 scale."""
    signals: list[str] = []
    dist = zone_distance(lost_item.campus_zone, found_item.campus_zone)
    if dist == 0.0:
        spatial_sub = 100.0
        signals.append(f"Same campus zone: {lost_item.campus_zone}")
    else:
        spatial_sub = max(15.0, 100.0 - dist * 1.35)
        if dist <= 22.0:
            signals.append(
                f"Nearby campus zones ({lost_item.campus_zone} <-> {found_item.campus_zone})"
            )

    lost_words = set(re.findall(r"[a-z0-9]{3,}", (lost_item.location_detail or "").lower()))
    found_words = set(re.findall(r"[a-z0-9]{3,}", (found_item.location_detail or "").lower()))
    if lost_words & found_words:
        spatial_sub = min(100.0, spatial_sub + 5.0)

    delta_hours = (_to_utc(found_item.event_time) - _to_utc(lost_item.event_time)).total_seconds() / 3600.0
    if delta_hours >= -2.0:
        abs_hours = abs(delta_hours)
        if abs_hours <= 6.0:
            temporal_sub = 100.0
        elif abs_hours <= 24.0:
            temporal_sub = 90.0
        elif abs_hours <= 72.0:
            temporal_sub = 78.0
        elif abs_hours <= 168.0:
            temporal_sub = 62.0
        else:
            temporal_sub = max(30.0, 62.0 - (abs_hours - 168.0) * 0.15)
        if abs_hours <= 48.0:
            signals.append("Plausible lost-to-found timeline")
    else:
        hours_before = abs(delta_hours)
        if hours_before <= 24.0:
            temporal_sub = 65.0
        elif hours_before <= 72.0:
            temporal_sub = 45.0
        else:
            temporal_sub = max(15.0, 45.0 - (hours_before - 72.0) * 0.2)

    score = round(0.60 * spatial_sub + 0.40 * temporal_sub, 2)
    return score, signals


def _score_category_and_brand(lost_item: Item, found_item: Item) -> float:
    lost_cat = (lost_item.category or "").strip().lower()
    found_cat = (found_item.category or "").strip().lower()
    if lost_cat and found_cat and lost_cat == found_cat:
        cat_pts = 40.0
    elif lost_cat in ("", "other") or found_cat in ("", "other"):
        cat_pts = 15.0
    else:
        cat_pts = 0.0

    lost_brand = (lost_item.brand or "").strip().lower()
    found_brand = (found_item.brand or "").strip().lower()
    if lost_brand and found_brand:
        if lost_brand == found_brand:
            brand_pts = 20.0
        elif lost_brand in found_brand or found_brand in lost_brand:
            brand_pts = 14.0
        else:
            brand_pts = 0.0
    elif not lost_brand and not found_brand:
        brand_pts = 12.0
    else:
        brand_pts = 8.0

    return cat_pts + brand_pts


def _score_primary_color(
    lost_primary: str,
    found_primary: str,
    signals: list[str],
) -> tuple[float, bool]:
    if lost_primary in ("", "unknown") or found_primary in ("", "unknown"):
        return 10.0, False
    if lost_primary == found_primary:
        return 25.0, True
    if _colors_similar(lost_primary, found_primary):
        signals.append(f"Similar color palette: {lost_primary} / {found_primary}")
        return 18.0, True
    return 0.0, False


def _score_photo_and_secondary(
    lost_item: Item,
    found_item: Item,
    lost_primary: str,
    found_primary: str,
    primary_matched: bool,
    signals: list[str],
) -> float:
    lost_dom = str((lost_item.image_metadata or {}).get("dominant_color") or "").strip().lower()
    found_dom = str((found_item.image_metadata or {}).get("dominant_color") or "").strip().lower()
    meta_pts = 0.0

    if lost_dom and found_dom and _colors_similar(lost_dom, found_dom):
        meta_pts += 10.0
        signals.append(f"Photo dominant color consistency ({found_dom})")
    elif lost_dom and found_primary and _colors_similar(lost_dom, found_primary):
        meta_pts += 10.0
        signals.append(f"Photo dominant color matches {found_primary}")
    elif found_dom and lost_primary and _colors_similar(found_dom, lost_primary):
        meta_pts += 10.0
        signals.append(f"Photo dominant color matches {lost_primary}")
    elif primary_matched:
        meta_pts += 7.0

    lost_secondary = (lost_item.secondary_color or "").strip().lower()
    found_secondary = (found_item.secondary_color or "").strip().lower()
    if lost_secondary and found_secondary and _colors_similar(lost_secondary, found_secondary):
        meta_pts += 5.0
        signals.append(f"Secondary color match: {found_secondary}")
    elif (lost_secondary and _colors_similar(lost_secondary, found_primary)) or (
        found_secondary and _colors_similar(found_secondary, lost_primary)
    ):
        meta_pts += 4.0
    elif primary_matched:
        meta_pts += 3.0

    return min(15.0, meta_pts)


def _compute_visual_score(lost_item: Item, found_item: Item) -> tuple[float, list[str]]:
    """Score category, brand, primary/secondary color, and Pillow dominant color metadata."""
    signals: list[str] = []
    base_pts = _score_category_and_brand(lost_item, found_item)
    lost_primary = (lost_item.primary_color or "").strip().lower()
    found_primary = (found_item.primary_color or "").strip().lower()
    color_pts, primary_matched = _score_primary_color(lost_primary, found_primary, signals)
    meta_pts = _score_photo_and_secondary(
        lost_item, found_item, lost_primary, found_primary, primary_matched, signals
    )
    total = round(min(100.0, base_pts + color_pts + meta_pts), 2)
    return total, signals


class DetectiveMatcherAgent:
    """Finds and scores candidate lost/found pairs across spatial, visual, and semantic dimensions."""

    def __init__(
        self,
        ai_client: DualModeAIClient | None = None,
        threshold: float | None = None,
    ) -> None:
        self.ai_client = ai_client or DualModeAIClient()
        self.threshold = (
            float(threshold) if threshold is not None else float(get_settings().match_threshold)
        )

    async def find_matches_for_item(
        self,
        db: AsyncSession,
        item: Item,
    ) -> tuple[list[Match], AgentTrace]:
        """Evaluate opposite-type open/matched items and persist candidate matches >= threshold."""
        opposite_type = "found" if item.item_type == "lost" else "lost"
        candidates: list[Item] = []

        if item.status != "recovered":
            stmt = select(Item).where(
                and_(
                    Item.item_type == opposite_type,
                    Item.status.in_(["open", "matched"]),
                    Item.id != item.id,
                )
            )
            candidates = list((await db.execute(stmt)).scalars().all())

        persisted_match_ids: list[str] = []
        created_count = 0
        updated_count = 0

        # Pre-filter candidates using deterministic spatial-temporal & visual scoring first.
        plausible: list[dict[str, Any]] = []
        for candidate in candidates:
            lost_item = item if item.item_type == "lost" else candidate
            found_item = candidate if item.item_type == "lost" else item
            st_score, st_signals = _compute_spatial_temporal_score(lost_item, found_item)
            vis_score, vis_signals = _compute_visual_score(lost_item, found_item)
            pre_score = 0.35 * st_score + 0.35 * vis_score
            if pre_score + 30.0 < self.threshold:
                continue
            plausible.append(
                {
                    "candidate": candidate,
                    "lost_item": lost_item,
                    "found_item": found_item,
                    "st_score": st_score,
                    "st_signals": st_signals,
                    "vis_score": vis_score,
                    "vis_signals": vis_signals,
                    "pre_score": pre_score,
                }
            )

        plausible.sort(key=lambda entry: entry["pre_score"], reverse=True)

        # Bound live Gemini semantic scoring to top 3 plausible candidates in parallel.
        top_gemini_limit = 3 if self.ai_client.is_live_gemini else len(plausible)
        top_entries = plausible[:top_gemini_limit]
        sem_outputs = (
            await asyncio.gather(
                *[
                    self.ai_client.score_semantic_match(
                        lost_item=entry["lost_item"],
                        found_item=entry["found_item"],
                    )
                    for entry in top_entries
                ]
            )
            if top_entries
            else []
        )
        for idx, entry in enumerate(plausible):
            if idx < len(sem_outputs):
                sem_output = sem_outputs[idx]
            else:
                sem_output = self.ai_client._deterministic_score_semantic_match(
                    lost=_as_dict(entry["lost_item"]),
                    found=_as_dict(entry["found_item"]),
                )

            candidate = entry["candidate"]
            lost_item = entry["lost_item"]
            found_item = entry["found_item"]
            st_score = entry["st_score"]
            st_signals = entry["st_signals"]
            vis_score = entry["vis_score"]
            vis_signals = entry["vis_signals"]

            sem_score = round(float(sem_output.semantic_score), 2)
            overall_score = round(0.35 * st_score + 0.35 * vis_score + 0.30 * sem_score, 2)
            if overall_score < self.threshold:
                continue

            combined_signals = list(
                dict.fromkeys(st_signals + vis_signals + list(sem_output.matching_signals or []))
            )
            rationale = (
                f"{sem_output.rationale} "
                f"[Weighted score {overall_score:.1f}% = 35% spatial-temporal ({st_score:.1f}%) "
                f"+ 35% visual ({vis_score:.1f}%) + 30% semantic ({sem_score:.1f}%).]"
            ).strip()

            existing_stmt = select(Match).where(
                and_(
                    Match.lost_item_id == lost_item.id,
                    Match.found_item_id == found_item.id,
                )
            )
            existing_match = (await db.execute(existing_stmt)).scalar_one_or_none()

            if existing_match is not None:
                existing_match.overall_score = overall_score
                existing_match.spatial_temporal_score = st_score
                existing_match.visual_score = vis_score
                existing_match.semantic_score = sem_score
                existing_match.rationale = rationale
                existing_match.matching_signals = combined_signals
                persisted_match_ids.append(existing_match.id)
                updated_count += 1
            else:
                new_match = Match(
                    lost_item_id=lost_item.id,
                    found_item_id=found_item.id,
                    overall_score=overall_score,
                    spatial_temporal_score=st_score,
                    visual_score=vis_score,
                    semantic_score=sem_score,
                    rationale=rationale,
                    matching_signals=combined_signals,
                    status="candidate",
                )
                db.add(new_match)
                await db.flush()
                persisted_match_ids.append(new_match.id)
                created_count += 1

                if item.status == "open":
                    item.status = "matched"
                if candidate.status == "open":
                    candidate.status = "matched"

        matches: list[Match] = []
        if persisted_match_ids:
            load_stmt = (
                select(Match)
                .options(selectinload(Match.lost_item), selectinload(Match.found_item))
                .where(Match.id.in_(persisted_match_ids))
                .order_by(Match.overall_score.desc())
            )
            matches = list((await db.execute(load_stmt)).scalars().all())

        top_match = matches[0] if matches else None
        trace = AgentTrace(
            item_id=item.id,
            match_id=top_match.id if top_match else None,
            agent_name="DetectiveMatcherAgent",
            execution_mode=self.ai_client.execution_mode,
            summary=(
                f"Evaluated {len(candidates)} opposite-type items for '{item.title}'; "
                f"found {len(matches)} match(es) >= {self.threshold:.1f}% "
                f"(created={created_count}, updated={updated_count})."
            ),
            payload={
                "item_id": item.id,
                "candidates_evaluated": len(candidates),
                "matches_found": len(matches),
                "created_count": created_count,
                "updated_count": updated_count,
                "threshold": self.threshold,
                "top_match_id": top_match.id if top_match else None,
                "top_score": top_match.overall_score if top_match else None,
            },
        )
        db.add(trace)
        await db.commit()
        await db.refresh(item)
        await db.refresh(trace)

        if persisted_match_ids:
            reload_stmt = (
                select(Match)
                .options(selectinload(Match.lost_item), selectinload(Match.found_item))
                .where(Match.id.in_(persisted_match_ids))
                .order_by(Match.overall_score.desc())
            )
            matches = list((await db.execute(reload_stmt)).scalars().all())

        return matches, trace
