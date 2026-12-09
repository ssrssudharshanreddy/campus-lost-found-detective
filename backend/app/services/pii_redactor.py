"""PII redaction, contact masking, and prompt-injection delimiter helpers."""

from __future__ import annotations

import re

_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_PHONE_RE = re.compile(
    r"(?<!\w)(?:\+?1[-.\s]?)?(?:\(\d{3}\)\s*|\d{3}[-.\s])\d{3}[-.\s]?\d{4}(?!\w)"
)
_CARD_RE = re.compile(r"(?<!\d)(?:\d{4}[-\s]?){3}\d{1,7}(?!\d)")
_STUDENT_ID_RE = re.compile(r"\b(?:[Ss]\d{7,9}|\d{8,10})\b")
_CLOSING_TAG_RE = re.compile(r"</\s*untrusted_user_input\s*>", re.IGNORECASE)


def redact_pii(text: str) -> tuple[str, bool, list[str]]:
    """Redact emails, phone numbers, card numbers, and student IDs from text."""
    if not text:
        return "", False, []

    redacted = text
    notes: list[str] = []

    if _EMAIL_RE.search(redacted):
        redacted = _EMAIL_RE.sub("[REDACTED_EMAIL]", redacted)
        notes.append("email")

    if _CARD_RE.search(redacted):
        redacted = _CARD_RE.sub("[REDACTED_CARD]", redacted)
        notes.append("card_number")

    if _PHONE_RE.search(redacted):
        redacted = _PHONE_RE.sub("[REDACTED_PHONE]", redacted)
        notes.append("phone_number")

    if _STUDENT_ID_RE.search(redacted):
        redacted = _STUDENT_ID_RE.sub("[REDACTED_ID]", redacted)
        notes.append("student_id")

    return redacted, bool(notes), notes


def mask_contact(contact: str) -> str:
    """Mask a reporter's email or phone number for safe public display."""
    cleaned = (contact or "").strip()
    if not cleaned:
        return ""
    if "@" in cleaned:
        local, _, domain = cleaned.partition("@")
        prefix = local[:2] if len(local) > 2 else local[:1]
        return f"{prefix}***@{domain}"
    digits = re.sub(r"\D", "", cleaned)
    if len(digits) >= 4:
        return f"***-***-{digits[-4:]}"
    return f"{cleaned[:1]}***"


def wrap_untrusted_input(field: str, value: str) -> str:
    """Wrap untrusted user-supplied text in XML delimiters neutralizing tag breakouts."""
    safe_field = re.sub(r"[^a-zA-Z0-9_-]", "_", field)
    neutralized = _CLOSING_TAG_RE.sub("[/untrusted_user_input]", value or "")
    return f'<untrusted_user_input field="{safe_field}">\n{neutralized}\n</untrusted_user_input>'
