"""VisionProfilerAgent: multimodal attribute extraction, zone normalization, and PII redaction."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy.ext.asyncio import AsyncSession

from app.campus_data import normalize_campus_zone
from app.models import AgentTrace, Item, utcnow
from app.services.ai_client import DualModeAIClient


def _dedupe_preserve_order(values: list[str]) -> list[str]:
    """Deduplicate non-empty strings case-insensitively while preserving order."""
    seen: set[str] = set()
    result: list[str] = []
    for raw in values:
        cleaned = str(raw).strip()
        if not cleaned:
            continue
        key = cleaned.lower()
        if key not in seen:
            seen.add(key)
            result.append(cleaned)
    return result


class VisionProfilerAgent:
    """Profiles lost/found campus item reports, inspects images, and enforces PII redaction."""

    def __init__(self, ai_client: Optional[DualModeAIClient] = None) -> None:
        self.ai_client = ai_client or DualModeAIClient()

    async def profile_and_create_item(
        self,
        db: AsyncSession,
        *,
        item_type: str,
        title: str,
        raw_description: str,
        location_detail: str,
        event_time: datetime,
        reporter_name: str,
        reporter_contact: str,
        image_filename: Optional[str] = None,
        image_bytes: Optional[bytes] = None,
        category_hint: Optional[str] = None,
        hidden_details_input: Optional[list[str]] = None,
    ) -> tuple[Item, AgentTrace]:
        """Analyze an item submission, persist the redacted Item, and record an AgentTrace."""
        normalized_type = (item_type or "").strip().lower()
        if normalized_type not in ("lost", "found"):
            raise ValueError("item_type must be 'lost' or 'found'.")

        clean_location = (location_detail or "").strip()
        normalized_event_time = event_time or utcnow()
        if normalized_event_time.tzinfo is None:
            normalized_event_time = normalized_event_time.replace(tzinfo=timezone.utc)

        image_metadata = self.ai_client.inspect_image(image_bytes) if image_bytes else {}
        masked_contact = self.ai_client.mask_contact(reporter_contact)

        redacted_raw_desc, desc_pii, desc_notes = self.ai_client.redact_pii(raw_description or "")
        redacted_raw_title, title_pii, title_notes = self.ai_client.redact_pii(title or "")

        explicit_hidden = _dedupe_preserve_order(list(hidden_details_input or []))

        profile = await self.ai_client.profile_item(
            description=raw_description or "",
            title=title or "",
            category=category_hint or "",
            campus_zone=clean_location,
            location_detail=clean_location,
            image_bytes=image_bytes,
            explicit_hidden_details=explicit_hidden,
        )

        # Defense-in-depth: guarantee public description & title are free of raw PII.
        safe_description, extra_desc_pii, extra_desc_notes = self.ai_client.redact_pii(
            profile.redacted_description or redacted_raw_desc
        )
        safe_title, extra_title_pii, extra_title_notes = self.ai_client.redact_pii(
            profile.title or redacted_raw_title or "Campus Item"
        )

        pii_redacted = bool(
            desc_pii
            or title_pii
            or profile.pii_redacted
            or extra_desc_pii
            or extra_title_pii
        )
        redaction_notes = _dedupe_preserve_order(
            list(desc_notes)
            + list(title_notes)
            + list(profile.redaction_notes or [])
            + list(extra_desc_notes)
            + list(extra_title_notes)
        )

        canonical_zone = normalize_campus_zone(profile.normalized_campus_zone or clean_location)
        merged_hidden_details = _dedupe_preserve_order(
            explicit_hidden + list(profile.hidden_details or [])
        )
        distinguishing_features = _dedupe_preserve_order(list(profile.distinguishing_features or []))

        item = Item(
            item_type=normalized_type,
            title=safe_title or "Campus Item",
            description=safe_description,
            raw_description=raw_description or "",
            category=(profile.category or category_hint or "other").strip().lower(),
            brand=(profile.brand or "").strip(),
            primary_color=(profile.primary_color or image_metadata.get("dominant_color") or "unknown").strip().lower(),
            secondary_color=(profile.secondary_color or "").strip().lower(),
            distinguishing_features=distinguishing_features,
            hidden_details=merged_hidden_details,
            campus_zone=canonical_zone,
            location_detail=clean_location,
            event_time=normalized_event_time,
            reporter_name=(reporter_name or "").strip() or "Anonymous",
            reporter_contact_masked=masked_contact,
            image_filename=image_filename,
            image_metadata=image_metadata,
            pii_redacted=pii_redacted,
            redaction_notes=redaction_notes,
            status="open",
        )
        db.add(item)
        await db.flush()

        trace = AgentTrace(
            item_id=item.id,
            match_id=None,
            agent_name="VisionProfilerAgent",
            execution_mode=self.ai_client.execution_mode,
            summary=(
                f"Profiled {item.item_type} item '{item.title}' in zone '{item.campus_zone}' "
                f"(category={item.category}, color={item.primary_color}, pii_redacted={item.pii_redacted})."
            ),
            payload={
                "item_id": item.id,
                "item_type": item.item_type,
                "category": item.category,
                "brand": item.brand,
                "primary_color": item.primary_color,
                "secondary_color": item.secondary_color,
                "campus_zone": item.campus_zone,
                "distinguishing_features": item.distinguishing_features,
                "hidden_details_count": len(item.hidden_details),
                "pii_redacted": item.pii_redacted,
                "redaction_notes": item.redaction_notes,
                "has_image": bool(image_metadata.get("has_image")),
            },
        )
        db.add(trace)
        await db.commit()
        await db.refresh(item)
        await db.refresh(trace)

        return item, trace
