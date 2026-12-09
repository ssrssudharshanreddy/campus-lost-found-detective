"""VerificationGatekeeperAgent: hidden-clue challenge generation and answer grading."""

from __future__ import annotations

import re
from collections.abc import Sequence
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AgentTrace, Item, Match, Verification
from app.services.ai_client import DualModeAIClient

_GENERIC_QUESTION_WORDS: frozenset[str] = frozenset(
    {
        "sticker",
        "stickers",
        "decal",
        "decals",
        "patch",
        "patches",
        "engraved",
        "engraving",
        "initials",
        "monogram",
        "written",
        "label",
        "dent",
        "dents",
        "scratch",
        "scratches",
        "scuff",
        "scuffs",
        "crack",
        "chip",
        "inside",
        "contains",
        "pocket",
        "compartment",
        "case",
        "strap",
        "keychain",
        "lanyard",
        "wallpaper",
        "lockscreen",
        "screen",
        "bottom",
        "underside",
        "lid",
        "cap",
        "back",
        "zipper",
        "brand",
        "color",
        "secondary",
        "item",
        "with",
        "near",
        "from",
        "this",
        "that",
        "have",
        "there",
    }
)

_SAFE_FALLBACK_PROMPTS: tuple[str, ...] = (
    "What unique personal detail, marking, or sticker on this item confirms it is yours?",
    "What specific contents, attachments, or secondary surface details belong with this item?",
    "Can you describe a distinguishing flaw, inscription, or hidden detail only the owner would know?",
)


def _sanitize_question_prompt(prompt: str, expected_clue: str, index: int, category: str) -> str:
    """Ensure the challenge prompt never leaks expected_clue verbatim or its identifying tokens."""
    clean_prompt = (prompt or "").strip()
    clean_clue = (expected_clue or "").strip()
    if not clean_prompt:
        return _SAFE_FALLBACK_PROMPTS[index % len(_SAFE_FALLBACK_PROMPTS)]

    if not clean_clue:
        return clean_prompt

    low_prompt = clean_prompt.lower()
    low_clue = clean_clue.lower()

    if len(low_clue) >= 4 and low_clue in low_prompt:
        return _SAFE_FALLBACK_PROMPTS[index % len(_SAFE_FALLBACK_PROMPTS)]

    clue_tokens = [
        tok
        for tok in re.findall(r"[a-z0-9]{3,}", low_clue)
        if tok not in _GENERIC_QUESTION_WORDS and tok not in category.lower().split("_")
    ]
    if clue_tokens:
        leaked = [tok for tok in clue_tokens if re.search(rf"\b{re.escape(tok)}\b", low_prompt)]
        if len(leaked) / len(clue_tokens) >= 0.5:
            return _SAFE_FALLBACK_PROMPTS[index % len(_SAFE_FALLBACK_PROMPTS)]

    return clean_prompt


class VerificationGatekeeperAgent:
    """Manages 3-question ownership challenges and graded attempt limits."""

    MAX_ATTEMPTS: int = 3

    def __init__(self, ai_client: DualModeAIClient | None = None) -> None:
        self.ai_client = ai_client or DualModeAIClient()

    async def start_verification(
        self,
        db: AsyncSession,
        match: Match,
        claimant_name: str,
        claimant_email: str,
    ) -> tuple[Verification, AgentTrace]:
        """Generate 3 non-leaking challenge questions for a match and persist the Verification."""
        lost_item = (
            await db.execute(select(Item).where(Item.id == match.lost_item_id))
        ).scalar_one_or_none()
        found_item = (
            await db.execute(select(Item).where(Item.id == match.found_item_id))
        ).scalar_one_or_none()

        if lost_item is None or found_item is None:
            raise ValueError("Match is missing associated lost or found item records.")

        existing = (
            await db.execute(
                select(Verification)
                .where(Verification.match_id == match.id)
                .order_by(Verification.created_at.desc())
            )
        ).scalar_one_or_none()

        if existing is not None:
            if existing.passed or match.status in ("verified", "ready_for_pickup", "recovered"):
                raise ValueError("Ownership verification has already passed for this match.")
            if existing.attempts >= self.MAX_ATTEMPTS:
                raise ValueError(
                    f"Maximum verification attempts ({self.MAX_ATTEMPTS}) reached for this match."
                )

        challenge = await self.ai_client.generate_challenge_questions(
            found_item=found_item,
            lost_item=lost_item,
        )

        questions_payload: list[dict[str, Any]] = []
        used_prompts: set[str] = set()
        for idx, q in enumerate(challenge.questions[:3]):
            safe_prompt = _sanitize_question_prompt(
                q.prompt, q.expected_clue, idx, found_item.category or "item"
            )
            if safe_prompt in used_prompts:
                for fallback in _SAFE_FALLBACK_PROMPTS:
                    if fallback not in used_prompts:
                        safe_prompt = fallback
                        break
            used_prompts.add(safe_prompt)
            questions_payload.append(
                {
                    "id": q.id or f"q{idx + 1}",
                    "prompt": safe_prompt,
                    "expected_clue": q.expected_clue,
                }
            )

        clean_name = (claimant_name or "").strip() or "Claimant"
        clean_email = (claimant_email or "").strip()

        if existing is not None:
            existing.claimant_name = clean_name
            existing.claimant_email = clean_email
            existing.questions = questions_payload
            existing.answers = []
            existing.evaluation_scores = []
            existing.overall_confidence = 0.0
            existing.feedback = ""
            verification = existing
            session_action = "restarted"
        else:
            verification = Verification(
                match_id=match.id,
                claimant_name=clean_name,
                claimant_email=clean_email,
                questions=questions_payload,
                answers=[],
                evaluation_scores=[],
                overall_confidence=0.0,
                passed=False,
                feedback="",
                attempts=0,
            )
            db.add(verification)
            session_action = "started"

        match.status = "verifying"
        await db.flush()

        trace = AgentTrace(
            item_id=found_item.id,
            match_id=match.id,
            agent_name="VerificationGatekeeperAgent",
            execution_mode=self.ai_client.execution_mode,
            summary=(
                f"Ownership verification {session_action} for match {match.id} "
                f"with {len(questions_payload)} challenge questions (attempt {verification.attempts}/{self.MAX_ATTEMPTS})."
            ),
            payload={
                "verification_id": verification.id,
                "match_id": match.id,
                "action": session_action,
                "question_count": len(questions_payload),
                "attempts": verification.attempts,
                "max_attempts": self.MAX_ATTEMPTS,
            },
        )
        db.add(trace)
        await db.commit()
        await db.refresh(verification)
        await db.refresh(trace)

        return verification, trace

    async def submit_answers(
        self,
        db: AsyncSession,
        verification: Verification,
        answers: Sequence[str | dict[str, Any]],
    ) -> tuple[Verification, AgentTrace]:
        """Grade 3 claimant answers against hidden clues and update Verification/Match status."""
        if verification.passed:
            raise ValueError("Ownership verification has already passed.")
        if verification.attempts >= self.MAX_ATTEMPTS:
            raise ValueError(
                f"Maximum verification attempts ({self.MAX_ATTEMPTS}) exceeded."
            )
        if len(answers) != 3:
            raise ValueError("Exactly 3 answers must be submitted.")

        match = (
            await db.execute(select(Match).where(Match.id == verification.match_id))
        ).scalar_one_or_none()
        if match is None:
            raise ValueError("Associated match record not found.")

        found_item = (
            await db.execute(select(Item).where(Item.id == match.found_item_id))
        ).scalar_one_or_none()

        verification.attempts += 1

        answer_dicts: list[dict[str, str]] = []
        for idx, raw_answer in enumerate(answers):
            qid = (
                str(verification.questions[idx].get("id") or f"q{idx + 1}")
                if idx < len(verification.questions)
                else f"q{idx + 1}"
            )
            if isinstance(raw_answer, dict):
                ans_text = str(raw_answer.get("answer") or "").strip()
            else:
                ans_text = str(raw_answer or "").strip()
            answer_dicts.append({"question_id": qid, "answer": ans_text})

        eval_result = await self.ai_client.evaluate_challenge_answers(
            questions=verification.questions,
            answers=answer_dicts,
            found_item=found_item,
        )

        verification.answers = answer_dicts
        verification.evaluation_scores = [item.model_dump() for item in eval_result.question_scores]
        verification.overall_confidence = float(eval_result.overall_confidence)
        verification.passed = bool(eval_result.passed)
        verification.feedback = eval_result.feedback

        if verification.passed:
            match.status = "verified"

        matched_count = sum(1 for item in eval_result.question_scores if item.matched)
        trace = AgentTrace(
            item_id=found_item.id if found_item else None,
            match_id=match.id,
            agent_name="VerificationGatekeeperAgent",
            execution_mode=self.ai_client.execution_mode,
            summary=(
                f"Graded attempt {verification.attempts}/{self.MAX_ATTEMPTS} for match {match.id}: "
                f"confidence={verification.overall_confidence:.1f}%, passed={verification.passed}."
            ),
            payload={
                "verification_id": verification.id,
                "match_id": match.id,
                "attempt": verification.attempts,
                "max_attempts": self.MAX_ATTEMPTS,
                "overall_confidence": verification.overall_confidence,
                "matched_count": matched_count,
                "passed": verification.passed,
            },
        )
        db.add(trace)
        await db.commit()
        await db.refresh(verification)
        await db.refresh(trace)

        return verification, trace
