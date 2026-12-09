"""Dual-mode AI orchestration facade delegating to Gemini and local deterministic modules."""

from __future__ import annotations

from typing import Any

from app.campus_data import normalize_campus_zone
from app.config import Settings, get_settings
from app.schemas import (
    AnswerEvaluationAIOutput,
    ChallengeQuestionsAIOutput,
    SemanticMatchAIOutput,
    VisionProfileAIOutput,
)
from app.services.deterministic_engine import (
    as_dict,
    deterministic_evaluate_answers,
    deterministic_generate_questions,
    deterministic_profile_item,
    deterministic_score_semantic_match,
    inspect_image,
    tokenize,
)
from app.services.gemini_client import (
    GeminiStructuredClient,
    build_answer_evaluation_prompt,
    build_challenge_questions_prompt,
    build_profile_prompt,
    build_semantic_match_prompt,
)
from app.services.pii_redactor import mask_contact, redact_pii, wrap_untrusted_input

# Preserve backwards-compatible internal symbol exports for existing callers/tests.
_as_dict = as_dict
_tokenize = tokenize

__all__ = [
    "DualModeAIClient",
    "_as_dict",
    "_tokenize",
    "mask_contact",
    "redact_pii",
    "wrap_untrusted_input",
]


class DualModeAIClient:
    """Zero-config AI facade with live google-genai mode and 100% local deterministic fallback."""

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self._gemini = GeminiStructuredClient(self.settings)

    @property
    def is_live_gemini(self) -> bool:
        """True when a non-empty GEMINI_API_KEY is configured."""
        return bool(self.settings.gemini_api_key and self.settings.gemini_api_key.strip())

    @property
    def execution_mode(self) -> str:
        """Return active execution mode identifier ('gemini' or 'deterministic_fallback')."""
        return "gemini" if self.is_live_gemini else "deterministic_fallback"

    def inspect_image(self, image_bytes: bytes | None) -> dict[str, Any]:
        """Inspect uploaded image locally via Pillow for dimensions, EXIF, and dominant color."""
        return inspect_image(image_bytes)

    def redact_pii(self, text: str) -> tuple[str, bool, list[str]]:
        """Redact emails, phone numbers, card numbers, and student IDs from text."""
        return redact_pii(text)

    def mask_contact(self, contact: str) -> str:
        """Mask a reporter's email or phone number for safe public display."""
        return mask_contact(contact)

    async def profile_item(
        self,
        *,
        description: str,
        title: str = "",
        category: str = "",
        brand: str = "",
        primary_color: str = "",
        secondary_color: str = "",
        campus_zone: str = "",
        location_detail: str = "",
        image_bytes: bytes | None = None,
        explicit_hidden_details: list[str] | None = None,
    ) -> VisionProfileAIOutput:
        """Profile a lost/found item, normalize campus zone, inspect image, and redact PII."""
        image_meta = self.inspect_image(image_bytes)
        redacted_desc, pii_flag, redaction_notes = self.redact_pii(description)
        redacted_title, title_pii, title_notes = self.redact_pii(title)
        if title_pii:
            pii_flag = True
            for note in title_notes:
                if note not in redaction_notes:
                    redaction_notes.append(note)

        if self.is_live_gemini:
            prompt = build_profile_prompt(
                redacted_title=redacted_title,
                redacted_desc=redacted_desc,
                category=category,
                brand=brand,
                primary_color=primary_color,
                secondary_color=secondary_color,
                campus_zone=campus_zone,
                location_detail=location_detail,
                explicit_hidden_details=explicit_hidden_details,
            )
            live_result = await self._gemini.generate_structured(
                prompt=prompt,
                schema=VisionProfileAIOutput,
                image_bytes=image_bytes,
            )
            if live_result is not None:
                safe_desc, extra_pii, extra_notes = self.redact_pii(live_result.redacted_description)
                merged_notes = list(
                    dict.fromkeys(redaction_notes + live_result.redaction_notes + extra_notes)
                )
                merged_hidden = list(
                    dict.fromkeys(
                        [h.strip() for h in (explicit_hidden_details or []) if h.strip()]
                        + live_result.hidden_details
                    )
                )
                return VisionProfileAIOutput(
                    title=live_result.title or redacted_title or "Campus Item",
                    category=live_result.category or category or "other",
                    brand=live_result.brand or brand,
                    primary_color=(
                        live_result.primary_color
                        or primary_color
                        or image_meta.get("dominant_color", "unknown")
                    ),
                    secondary_color=live_result.secondary_color or secondary_color,
                    distinguishing_features=live_result.distinguishing_features,
                    hidden_details=merged_hidden,
                    redacted_description=safe_desc,
                    pii_redacted=pii_flag or live_result.pii_redacted or extra_pii,
                    redaction_notes=merged_notes,
                    normalized_campus_zone=normalize_campus_zone(
                        live_result.normalized_campus_zone or campus_zone or location_detail
                    ),
                )

        return deterministic_profile_item(
            redacted_desc=redacted_desc,
            redacted_title=redacted_title,
            pii_flag=pii_flag,
            redaction_notes=redaction_notes,
            category=category,
            brand=brand,
            primary_color=primary_color,
            secondary_color=secondary_color,
            campus_zone=campus_zone,
            location_detail=location_detail,
            image_meta=image_meta,
            explicit_hidden_details=explicit_hidden_details,
        )

    async def score_semantic_match(
        self,
        *,
        lost_item: Any,
        found_item: Any,
    ) -> SemanticMatchAIOutput:
        """Compute semantic similarity score, signals, and rationale for a lost/found pair."""
        lost = as_dict(lost_item)
        found = as_dict(found_item)

        if self.is_live_gemini:
            prompt = build_semantic_match_prompt(lost=lost, found=found)
            live_result = await self._gemini.generate_structured(
                prompt=prompt,
                schema=SemanticMatchAIOutput,
            )
            if live_result is not None:
                return live_result

        return self._deterministic_score_semantic_match(lost=lost, found=found)

    def _deterministic_score_semantic_match(
        self,
        *,
        lost: dict[str, Any],
        found: dict[str, Any],
    ) -> SemanticMatchAIOutput:
        return deterministic_score_semantic_match(lost=lost, found=found)

    async def generate_challenge_questions(
        self,
        *,
        found_item: Any,
        lost_item: Any = None,
    ) -> ChallengeQuestionsAIOutput:
        """Generate 3 targeted ownership challenge questions without leaking expected clues."""
        found = as_dict(found_item)
        lost = as_dict(lost_item) if lost_item is not None else None

        if self.is_live_gemini:
            prompt = build_challenge_questions_prompt(found=found, lost=lost)
            live_result = await self._gemini.generate_structured(
                prompt=prompt,
                schema=ChallengeQuestionsAIOutput,
            )
            if live_result is not None and len(live_result.questions) >= 3:
                return ChallengeQuestionsAIOutput(questions=live_result.questions[:3])

        return deterministic_generate_questions(found=found)

    async def evaluate_challenge_answers(
        self,
        *,
        questions: list[dict[str, Any]],
        answers: list[dict[str, Any]],
        found_item: Any = None,
    ) -> AnswerEvaluationAIOutput:
        """Grade claimant answers against expected hidden clues (>= 70.0% & >= 2/3 pass)."""
        del found_item
        if self.is_live_gemini:
            prompt = build_answer_evaluation_prompt(questions=questions, answers=answers)
            live_result = await self._gemini.generate_structured(
                prompt=prompt,
                schema=AnswerEvaluationAIOutput,
            )
            if live_result is not None and live_result.question_scores:
                return live_result

        return deterministic_evaluate_answers(questions=questions, answers=answers)
