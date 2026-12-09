"""Dual-mode AI client supporting live google-genai and 100% local deterministic fallback."""

from __future__ import annotations

import asyncio
from collections import Counter
from difflib import SequenceMatcher
import io
import json
import logging
import math
import re
from typing import Any, Optional, Type, TypeVar

from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel

from app.campus_data import normalize_campus_zone
from app.config import Settings, get_settings
from app.schemas import (
    AnswerEvaluationAIOutput,
    ChallengeQuestionAIItem,
    ChallengeQuestionsAIOutput,
    QuestionEvaluationItem,
    SemanticMatchAIOutput,
    VisionProfileAIOutput,
)

logger = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)

# ---------------------------------------------------------------------------
# Color, Brand, and Category Taxonomies for Deterministic Local Vision/NLP
# ---------------------------------------------------------------------------

CANONICAL_COLOR_RGB: dict[str, tuple[int, int, int]] = {
    "black": (20, 20, 22),
    "white": (242, 242, 240),
    "gray": (128, 128, 132),
    "silver": (192, 196, 200),
    "navy": (24, 42, 86),
    "blue": (46, 108, 204),
    "teal": (32, 148, 148),
    "green": (46, 138, 72),
    "olive": (108, 122, 56),
    "red": (196, 44, 48),
    "orange": (228, 118, 36),
    "yellow": (232, 196, 48),
    "purple": (118, 62, 168),
    "pink": (222, 120, 158),
    "brown": (118, 76, 44),
    "beige": (212, 194, 160),
    "gold": (204, 168, 56),
}

COLOR_KEYWORDS: dict[str, str] = {
    "matte black": "black",
    "jet black": "black",
    "space gray": "gray",
    "space grey": "gray",
    "charcoal": "gray",
    "slate": "gray",
    "grey": "gray",
    "gray": "gray",
    "black": "black",
    "white": "white",
    "ivory": "white",
    "cream": "beige",
    "beige": "beige",
    "tan": "beige",
    "khaki": "beige",
    "silver": "silver",
    "chrome": "silver",
    "navy": "navy",
    "dark blue": "navy",
    "cobalt": "blue",
    "royal blue": "blue",
    "sky blue": "blue",
    "light blue": "blue",
    "blue": "blue",
    "teal": "teal",
    "turquoise": "teal",
    "cyan": "teal",
    "olive": "olive",
    "forest green": "green",
    "sage": "green",
    "green": "green",
    "crimson": "red",
    "maroon": "red",
    "burgundy": "red",
    "red": "red",
    "orange": "orange",
    "coral": "orange",
    "yellow": "yellow",
    "mustard": "yellow",
    "gold": "gold",
    "purple": "purple",
    "violet": "purple",
    "lavender": "purple",
    "pink": "pink",
    "rose": "pink",
    "brown": "brown",
    "leather": "brown",
    "espresso": "brown",
}

CATEGORY_KEYWORDS: dict[str, tuple[str, ...]] = {
    "electronics": (
        "laptop",
        "macbook",
        "ipad",
        "tablet",
        "iphone",
        "phone",
        "smartphone",
        "airpods",
        "earbuds",
        "headphones",
        "headset",
        "charger",
        "power bank",
        "powerbank",
        "usb",
        "flash drive",
        "calculator",
        "ti-84",
        "smartwatch",
        "watch",
        "mouse",
        "kindle",
        "switch",
        "camera",
    ),
    "bottle_flask": (
        "hydro flask",
        "hydroflask",
        "nalgene",
        "yeti",
        "stanley",
        "water bottle",
        "bottle",
        "flask",
        "tumbler",
        "thermos",
        "mug",
        "canteen",
    ),
    "bag_backpack": (
        "backpack",
        "rucksack",
        "tote",
        "duffel",
        "messenger bag",
        "satchel",
        "laptop sleeve",
        "pouch",
        "bag",
        "case",
    ),
    "wallet_id": (
        "wallet",
        "cardholder",
        "card holder",
        "student id",
        "campus card",
        "id card",
        "passport",
        "coin purse",
        "purse",
    ),
    "keys": (
        "keychain",
        "key ring",
        "keyring",
        "key fob",
        "fob",
        "lanyard",
        "car key",
        "keys",
        "key",
    ),
    "clothing": (
        "hoodie",
        "jacket",
        "coat",
        "sweatshirt",
        "sweater",
        "scarf",
        "beanie",
        "cap",
        "hat",
        "gloves",
        "umbrella",
    ),
    "books_notes": (
        "textbook",
        "notebook",
        "journal",
        "binder",
        "planner",
        "sketchbook",
        "folder",
        "book",
    ),
    "accessories": (
        "sunglasses",
        "eyeglasses",
        "glasses",
        "bracelet",
        "necklace",
        "ring",
        "watchband",
        "airtag",
    ),
}

KNOWN_BRANDS: tuple[str, ...] = (
    "Apple",
    "Sony",
    "Bose",
    "Samsung",
    "Dell",
    "HP",
    "Lenovo",
    "Asus",
    "Anker",
    "Logitech",
    "JBL",
    "Beats",
    "Nintendo",
    "Kindle",
    "Texas Instruments",
    "Casio",
    "Hydro Flask",
    "Yeti",
    "Nalgene",
    "Stanley",
    "Owala",
    "Contigo",
    "Fjallraven",
    "North Face",
    "Patagonia",
    "Herschel",
    "Jansport",
    "Nike",
    "Adidas",
    "Coach",
    "Ridge",
    "Bellroy",
    "Ray-Ban",
    "Oakley",
    "Tile",
    "AirTag",
    "Muji",
    "Moleskine",
)

FEATURE_PATTERNS: tuple[str, ...] = (
    r"\b(?:[a-z0-9-]+\s+){0,2}(?:sticker|stickers|decal|decals|patch|patches)\b",
    r"\b(?:small|minor|visible|light|deep)?\s*(?:dent|dents|scratch|scratches|scuff|scuffs|crack|cracks|chip)\b",
    r"\b(?:engraved|engraving|monogram|initials)\s+[a-z0-9.\-]{1,12}\b",
    r"\b(?:matte|glossy|brushed|metallic|clear|silicone|leather|canvas|nylon)\s+(?:finish|case|cover|strap|sleeve)\b",
    r"\b(?:carabiner|keychain|lanyard|charm|pin|tag|strap|zipper|buckle|cap|lid)\b",
)

STOPWORDS: frozenset[str] = frozenset(
    {
        "a",
        "an",
        "the",
        "and",
        "or",
        "but",
        "in",
        "on",
        "at",
        "to",
        "for",
        "of",
        "with",
        "by",
        "from",
        "is",
        "are",
        "was",
        "were",
        "be",
        "been",
        "it",
        "its",
        "this",
        "that",
        "my",
        "your",
        "i",
        "has",
        "have",
        "had",
        "inside",
        "near",
        "around",
        "about",
        "some",
        "very",
        "small",
        "little",
        "there",
        "item",
        "lost",
        "found",
        "campus",
        "contains",
        "contain",
    }
)

SYNONYM_GROUPS: tuple[frozenset[str], ...] = (
    frozenset({"gray", "grey", "silver", "charcoal"}),
    frozenset({"navy", "blue", "cobalt"}),
    frozenset({"sticker", "decal", "label"}),
    frozenset({"bottom", "underside", "base", "underneath"}),
    frozenset({"scratch", "scratched", "scuff", "scuffed", "scrape"}),
    frozenset({"dent", "dented", "ding", "bump"}),
    frozenset({"lid", "cap", "top", "cover"}),
    frozenset({"initials", "monogram", "letters", "engraved", "engraving"}),
    frozenset({"calc", "calculus", "math"}),
    frozenset({"earbuds", "airpods", "headphones"}),
    frozenset({"laptop", "macbook", "notebook", "computer"}),
    frozenset({"wallet", "cardholder", "billfold"}),
    frozenset({"keychain", "keyring", "lanyard", "fob"}),
    frozenset({"red", "crimson", "maroon", "burgundy"}),
    frozenset({"green", "olive", "sage", "emerald"}),
    frozenset({"bottle", "flask", "thermos", "tumbler"}),
)

_SYNONYM_CANONICAL: dict[str, str] = {}
for _group in SYNONYM_GROUPS:
    _canon = sorted(_group)[0]
    for _word in _group:
        _SYNONYM_CANONICAL[_word] = _canon


# Regex patterns for PII detection & redaction
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_PHONE_RE = re.compile(
    r"(?<!\w)(?:\+?1[-.\s]?)?(?:\(\d{3}\)\s*|\d{3}[-.\s])\d{3}[-.\s]?\d{4}(?!\w)"
)
_CARD_RE = re.compile(r"(?<!\d)(?:\d{4}[-\s]?){3}\d{1,7}(?!\d)")
_STUDENT_ID_RE = re.compile(r"\b(?:[Ss]\d{7,9}|\d{8,10})\b")


def _as_dict(obj: Any) -> dict[str, Any]:
    """Convert ORM model, Pydantic model, or dict into a plain dict."""
    if isinstance(obj, dict):
        return obj
    if isinstance(obj, BaseModel):
        return obj.model_dump()
    keys = (
        "id",
        "item_type",
        "title",
        "description",
        "raw_description",
        "category",
        "brand",
        "primary_color",
        "secondary_color",
        "distinguishing_features",
        "hidden_details",
        "campus_zone",
        "location_detail",
        "image_metadata",
    )
    return {k: getattr(obj, k, None) for k in keys if hasattr(obj, k)}


def _normalize_token(token: str) -> str:
    t = token.lower().strip(".,;:!?\"'()[]{}")
    if len(t) > 4 and t.endswith("es") and not t.endswith("ses"):
        t = t[:-2]
    elif len(t) > 3 and t.endswith("s") and not t.endswith("ss"):
        t = t[:-1]
    return _SYNONYM_CANONICAL.get(t, t)


def _tokenize(text: str, drop_stopwords: bool = True) -> set[str]:
    raw_tokens = re.findall(r"[a-z0-9]+", text.lower())
    tokens: set[str] = set()
    for tok in raw_tokens:
        norm = _normalize_token(tok)
        if not norm:
            continue
        if drop_stopwords and norm in STOPWORDS:
            continue
        tokens.add(norm)
    return tokens


def _map_rgb_to_color_name(rgb: tuple[int, int, int]) -> str:
    r, g, b = rgb
    best_name = "gray"
    best_dist = float("inf")
    for name, (cr, cg, cb) in CANONICAL_COLOR_RGB.items():
        dist = math.sqrt((r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2)
        if dist < best_dist:
            best_dist = dist
            best_name = name
    return best_name


class DualModeAIClient:
    """Zero-config AI client with live google-genai mode and 100% local deterministic fallback."""

    def __init__(self, settings: Optional[Settings] = None) -> None:
        self.settings = settings or get_settings()

    @property
    def is_live_gemini(self) -> bool:
        """True when a non-empty GEMINI_API_KEY is configured."""
        return bool(self.settings.gemini_api_key and self.settings.gemini_api_key.strip())

    @property
    def execution_mode(self) -> str:
        """Return active execution mode identifier ('gemini' or 'deterministic_fallback')."""
        return "gemini" if self.is_live_gemini else "deterministic_fallback"

    # -----------------------------------------------------------------------
    # Local Pillow & Regex Utilities (used in both modes for privacy & metadata)
    # -----------------------------------------------------------------------

    def inspect_image(self, image_bytes: Optional[bytes]) -> dict[str, Any]:
        """Inspect uploaded image locally via Pillow for dimensions, EXIF, and dominant color."""
        if not image_bytes:
            return {}

        try:
            with Image.open(io.BytesIO(image_bytes)) as img:
                img_format = (img.format or "UNKNOWN").upper()
                width, height = img.size
                aspect_ratio = round(width / height, 2) if height else 0.0
                exif = img.getexif()
                has_exif = bool(exif and len(exif) > 0)

                rgb_img = img.convert("RGB")
                rgb_img.thumbnail((64, 64))
                pixels = list(rgb_img.getdata())

                if pixels:
                    # Quantize slightly to find the dominant non-background/representative color.
                    quantized = [((r // 16) * 16, (g // 16) * 16, (b // 16) * 16) for r, g, b in pixels]
                    dominant_rgb = Counter(quantized).most_common(1)[0][0]
                else:
                    dominant_rgb = (128, 128, 128)

                dominant_color = _map_rgb_to_color_name(dominant_rgb)
                return {
                    "has_image": True,
                    "format": img_format,
                    "width": width,
                    "height": height,
                    "aspect_ratio": aspect_ratio,
                    "has_exif": has_exif,
                    "dominant_rgb": list(dominant_rgb),
                    "dominant_color": dominant_color,
                }
        except (UnidentifiedImageError, OSError, ValueError) as exc:
            logger.warning("Pillow failed to inspect image bytes: %s", exc)
            return {"has_image": False, "error": "invalid_image"}

    def redact_pii(self, text: str) -> tuple[str, bool, list[str]]:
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

    def mask_contact(self, contact: str) -> str:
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

    # -----------------------------------------------------------------------
    # Live Gemini Helper
    # -----------------------------------------------------------------------

    async def _generate_structured_gemini(
        self,
        *,
        prompt: str,
        schema: Type[T],
        image_bytes: Optional[bytes] = None,
    ) -> Optional[T]:
        """Call google-genai with bounded 12s HTTP / 14s async timeout; returns None on failure."""
        if not self.is_live_gemini:
            return None

        try:
            from google import genai
            from google.genai import types
        except ImportError as exc:
            logger.warning("google-genai SDK unavailable, falling back: %s", exc)
            return None

        contents: list[Any] = [prompt]
        if image_bytes:
            try:
                with Image.open(io.BytesIO(image_bytes)) as img:
                    buf = io.BytesIO()
                    img.convert("RGB").save(buf, format="PNG")
                    contents.append(
                        types.Part.from_bytes(data=buf.getvalue(), mime_type="image/png")
                    )
            except Exception as exc:
                logger.warning("Skipping invalid image in Gemini payload: %s", exc)

        def _parse_response(response: Any) -> Optional[T]:
            if getattr(response, "parsed", None) is not None:
                parsed = response.parsed
                if isinstance(parsed, schema):
                    return parsed
                return schema.model_validate(parsed)
            raw_text = getattr(response, "text", None) or ""
            if raw_text.strip():
                return schema.model_validate(json.loads(raw_text))
            return None

        async def _invoke_async() -> Optional[T]:
            http_opts = types.HttpOptions(timeout=12_000)
            client = genai.Client(
                api_key=self.settings.gemini_api_key.strip(),
                http_options=http_opts,
            )
            gen_config = types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=schema,
            )
            aio_models = getattr(getattr(client, "aio", None), "models", None)
            if aio_models is not None and hasattr(aio_models, "generate_content"):
                response = await aio_models.generate_content(
                    model=self.settings.gemini_model,
                    contents=contents,
                    config=gen_config,
                )
            else:
                response = await asyncio.to_thread(
                    client.models.generate_content,
                    model=self.settings.gemini_model,
                    contents=contents,
                    config=gen_config,
                )
            return _parse_response(response)

        try:
            return await asyncio.wait_for(_invoke_async(), timeout=14.0)
        except asyncio.TimeoutError:
            logger.warning(
                "Gemini API call timed out after 14s (model=%s), using deterministic fallback.",
                self.settings.gemini_model,
            )
            return None
        except Exception as exc:
            logger.warning("Gemini API call failed, using deterministic fallback: %s", exc)
            return None

    # -----------------------------------------------------------------------
    # 1. Item Profiling (VisionProfilerAgent)
    # -----------------------------------------------------------------------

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
        image_bytes: Optional[bytes] = None,
        explicit_hidden_details: Optional[list[str]] = None,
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
            prompt = (
                "You are VisionProfilerAgent for a university lost-and-found system.\n"
                "Analyze the item text and optional photo. Extract structured attributes, normalize "
                "campus_zone to one of: main_library, science_library, student_union, "
                "engineering_quad, arts_commons, athletics_rec, north_dorms, south_dorms, transit_hub.\n"
                "Redact any emails, phone numbers, card numbers, or student IDs in redacted_description.\n"
                f"Title hint: {redacted_title}\n"
                f"Description: {redacted_desc}\n"
                f"Category hint: {category}\n"
                f"Brand hint: {brand}\n"
                f"Color hints: {primary_color} / {secondary_color}\n"
                f"Location hint: {campus_zone} | {location_detail}\n"
                f"Explicit private clues: {explicit_hidden_details or []}"
            )
            live_result = await self._generate_structured_gemini(
                prompt=prompt,
                schema=VisionProfileAIOutput,
                image_bytes=image_bytes,
            )
            if live_result is not None:
                # Enforce local PII redaction & zone normalization invariants.
                safe_desc, extra_pii, extra_notes = self.redact_pii(live_result.redacted_description)
                merged_notes = list(dict.fromkeys(redaction_notes + live_result.redaction_notes + extra_notes))
                merged_hidden = list(
                    dict.fromkeys([h.strip() for h in (explicit_hidden_details or []) if h.strip()] + live_result.hidden_details)
                )
                return VisionProfileAIOutput(
                    title=live_result.title or redacted_title or "Campus Item",
                    category=live_result.category or category or "other",
                    brand=live_result.brand or brand,
                    primary_color=live_result.primary_color or primary_color or image_meta.get("dominant_color", "unknown"),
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

        return self._deterministic_profile_item(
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

    def _deterministic_profile_item(
        self,
        *,
        redacted_desc: str,
        redacted_title: str,
        pii_flag: bool,
        redaction_notes: list[str],
        category: str,
        brand: str,
        primary_color: str,
        secondary_color: str,
        campus_zone: str,
        location_detail: str,
        image_meta: dict[str, Any],
        explicit_hidden_details: Optional[list[str]],
    ) -> VisionProfileAIOutput:
        combined_text = f"{redacted_title} {redacted_desc}".strip()
        lower_text = combined_text.lower()

        # 1. Category classification
        resolved_category = category.strip().lower() if category.strip() else ""
        if not resolved_category:
            for cat_name, keywords in CATEGORY_KEYWORDS.items():
                if any(re.search(rf"\b{re.escape(kw)}\b", lower_text) for kw in keywords):
                    resolved_category = cat_name
                    break
        if not resolved_category:
            resolved_category = "other"

        # 2. Brand extraction
        resolved_brand = brand.strip()
        if not resolved_brand:
            for candidate in KNOWN_BRANDS:
                if re.search(rf"\b{re.escape(candidate.lower())}\b", lower_text):
                    resolved_brand = candidate
                    break

        # 3. Colors (text keywords first, then Pillow dominant color)
        found_colors: list[str] = []
        for phrase in sorted(COLOR_KEYWORDS.keys(), key=len, reverse=True):
            if re.search(rf"\b{re.escape(phrase)}\b", lower_text):
                canon_color = COLOR_KEYWORDS[phrase]
                if canon_color not in found_colors:
                    found_colors.append(canon_color)

        resolved_primary = primary_color.strip().lower() or (
            found_colors[0] if found_colors else image_meta.get("dominant_color", "unknown")
        )
        resolved_secondary = secondary_color.strip().lower() or (
            found_colors[1]
            if len(found_colors) > 1
            else (
                image_meta.get("dominant_color", "")
                if image_meta.get("dominant_color") and image_meta.get("dominant_color") != resolved_primary
                else ""
            )
        )

        # 4. Distinguishing features
        features: list[str] = []
        for pattern in FEATURE_PATTERNS:
            for match in re.finditer(pattern, lower_text):
                phrase = match.group(0).strip()
                if phrase and phrase not in features:
                    features.append(phrase)
        if image_meta.get("has_image"):
            dims = f"photo {image_meta.get('width', 0)}x{image_meta.get('height', 0)}"
            if dims not in features:
                features.append(dims)

        # 5. Hidden details (keep explicit clues + detect private inner/marking clues)
        hidden: list[str] = [h.strip() for h in (explicit_hidden_details or []) if h and h.strip()]
        private_clue_patterns = (
            r"(?:inside|contains|containing|has)\s+[^.;]+",
            r"(?:engraved|monogram|initials|sticker|decal|scratch|dent|wallpaper|lockscreen)[^.;]*",
        )
        for pat in private_clue_patterns:
            for m in re.finditer(pat, redacted_desc, flags=re.IGNORECASE):
                snippet = m.group(0).strip(" .,")
                if len(snippet) >= 6 and snippet not in hidden:
                    hidden.append(snippet)

        # 6. Normalize campus zone
        zone_source = campus_zone.strip() or location_detail.strip() or redacted_desc
        normalized_zone = normalize_campus_zone(zone_source)

        # 7. Title fallback construction
        resolved_title = redacted_title.strip()
        if not resolved_title:
            parts = [
                resolved_primary.title() if resolved_primary not in ("", "unknown") else "",
                resolved_brand,
                resolved_category.replace("_", " ").title(),
            ]
            resolved_title = " ".join(p for p in parts if p).strip() or "Campus Item"

        return VisionProfileAIOutput(
            title=resolved_title,
            category=resolved_category,
            brand=resolved_brand,
            primary_color=resolved_primary,
            secondary_color=resolved_secondary,
            distinguishing_features=features[:8],
            hidden_details=hidden[:6],
            redacted_description=redacted_desc,
            pii_redacted=pii_flag,
            redaction_notes=redaction_notes,
            normalized_campus_zone=normalized_zone,
        )

    # -----------------------------------------------------------------------
    # 2. Semantic Match Scoring (DetectiveMatcherAgent)
    # -----------------------------------------------------------------------

    async def score_semantic_match(
        self,
        *,
        lost_item: Any,
        found_item: Any,
    ) -> SemanticMatchAIOutput:
        """Compute semantic similarity score, signals, and rationale for a lost/found pair."""
        lost = _as_dict(lost_item)
        found = _as_dict(found_item)

        if self.is_live_gemini:
            prompt = (
                "You are DetectiveMatcherAgent comparing a lost campus item and a found campus item.\n"
                "Return semantic_score (0-100), matching_signals (concise list of reasons), and rationale.\n"
                "Do NOT reveal hidden_details directly in rationale.\n"
                f"LOST ITEM: {json.dumps({k: v for k, v in lost.items() if k != 'hidden_details'}, default=str)}\n"
                f"FOUND ITEM: {json.dumps({k: v for k, v in found.items() if k != 'hidden_details'}, default=str)}"
            )
            live_result = await self._generate_structured_gemini(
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
        signals: list[str] = []
        score = 0.0

        lost_cat = (lost.get("category") or "").lower().strip()
        found_cat = (found.get("category") or "").lower().strip()
        if lost_cat and found_cat:
            if lost_cat == found_cat:
                score += 28.0
                signals.append(f"Category match: {lost_cat}")
            elif lost_cat != "other" and found_cat != "other":
                score -= 10.0

        lost_brand = (lost.get("brand") or "").lower().strip()
        found_brand = (found.get("brand") or "").lower().strip()
        if lost_brand and found_brand:
            if lost_brand == found_brand:
                score += 22.0
                signals.append(f"Brand match: {found.get('brand')}")
            elif lost_brand in found_brand or found_brand in lost_brand:
                score += 15.0
                signals.append(f"Partial brand match: {lost_brand} / {found_brand}")

        lost_color = _normalize_token(lost.get("primary_color") or "")
        found_color = _normalize_token(found.get("primary_color") or "")
        if lost_color and found_color and lost_color != "unknown" and found_color != "unknown":
            if lost_color == found_color:
                score += 15.0
                signals.append(f"Primary color match: {found_color}")

        lost_text = " ".join(
            [
                str(lost.get("title") or ""),
                str(lost.get("description") or ""),
                " ".join(lost.get("distinguishing_features") or []),
                str(lost.get("location_detail") or ""),
            ]
        )
        found_text = " ".join(
            [
                str(found.get("title") or ""),
                str(found.get("description") or ""),
                " ".join(found.get("distinguishing_features") or []),
                str(found.get("location_detail") or ""),
            ]
        )

        lost_tokens = _tokenize(lost_text)
        found_tokens = _tokenize(found_text)
        shared_tokens = sorted(lost_tokens & found_tokens)
        union_tokens = lost_tokens | found_tokens
        jaccard = (len(shared_tokens) / len(union_tokens)) if union_tokens else 0.0

        # Feature overlap boost
        lost_feat_tokens = _tokenize(" ".join(lost.get("distinguishing_features") or []))
        found_feat_tokens = _tokenize(" ".join(found.get("distinguishing_features") or []))
        shared_feats = sorted(lost_feat_tokens & found_feat_tokens)

        token_points = min(35.0, jaccard * 75.0 + len(shared_tokens) * 2.5 + len(shared_feats) * 4.0)
        score += token_points

        if shared_tokens:
            signals.append(f"Shared keywords: {', '.join(shared_tokens[:6])}")
        if shared_feats:
            signals.append(f"Shared distinguishing features: {', '.join(shared_feats[:4])}")

        bounded_score = round(max(0.0, min(100.0, score)), 1)
        if not signals:
            signals.append("Minimal textual overlap")

        rationale = (
            f"Semantic comparison scored {bounded_score:.1f}% based on "
            + "; ".join(signals[:4])
            + "."
        )
        return SemanticMatchAIOutput(
            semantic_score=bounded_score,
            matching_signals=signals,
            rationale=rationale,
        )

    # -----------------------------------------------------------------------
    # 3. Challenge Question Generation (VerificationGatekeeperAgent)
    # -----------------------------------------------------------------------

    async def generate_challenge_questions(
        self,
        *,
        found_item: Any,
        lost_item: Any = None,
    ) -> ChallengeQuestionsAIOutput:
        """Generate 3 targeted ownership challenge questions without leaking expected clues."""
        found = _as_dict(found_item)
        lost = _as_dict(lost_item) if lost_item is not None else None

        if self.is_live_gemini:
            prompt = (
                "You are VerificationGatekeeperAgent. Generate exactly 3 targeted ownership verification "
                "questions (ids q1, q2, q3) for the claimant based on the found item's private hidden_details.\n"
                "CRITICAL: Never reveal or hint at the expected_clue inside the question prompt!\n"
                f"FOUND ITEM: {json.dumps(found, default=str)}\n"
                f"LOST ITEM: {json.dumps(lost, default=str) if lost else 'None'}"
            )
            live_result = await self._generate_structured_gemini(
                prompt=prompt,
                schema=ChallengeQuestionsAIOutput,
            )
            if live_result is not None and len(live_result.questions) >= 3:
                return ChallengeQuestionsAIOutput(questions=live_result.questions[:3])

        return self._deterministic_generate_questions(found=found)

    def _clue_to_nonleaking_prompt(self, clue: str, index: int, category: str) -> str:
        low = clue.lower()
        if any(w in low for w in ("sticker", "decal", "patch", "logo", "emblem")):
            return (
                "Can you describe any stickers, decals, or patches on the item "
                "and where they are placed?"
            )
        if any(w in low for w in ("engrav", "initial", "monogram", "name", "written", "label")):
            return (
                "Are there any engraved initials, written names, or custom labels on the item, "
                "and what do they say?"
            )
        if any(w in low for w in ("dent", "scratch", "scuff", "crack", "chip", "stain", "tear")):
            return (
                "Can you describe any distinctive wear marks, dents, scratches, or damage "
                "on the item?"
            )
        if any(
            w in low
            for w in ("inside", "contain", "pocket", "compartment", "pen", "card", "cash", "receipt", "note", "flashcard", "cable")
        ):
            return (
                "What specific contents or personal items were inside the item or its compartments?"
            )
        if any(w in low for w in ("wallpaper", "lockscreen", "screen", "case", "strap", "keychain", "lanyard", "fob", "charm", "carabiner")):
            return (
                "Can you describe the case, strap, keychain, attachment, or screen/wallpaper "
                "associated with this item?"
            )
        if any(w in low for w in ("bottom", "underside", "lid", "cap", "back", "zipper", "serial")):
            return (
                "What distinctive detail or marking appears on the underside, lid, back, or closure?"
            )

        fallback_by_idx = (
            f"What unique personal detail on this {category.replace('_', ' ')} sets it apart from others of the same model?",
            "Can you identify a secondary color, interior lining, or hidden compartment detail on the item?",
            "What specific landmark or spot within the area did you most likely leave or lose the item?",
        )
        return fallback_by_idx[index % len(fallback_by_idx)]

    def _deterministic_generate_questions(self, *, found: dict[str, Any]) -> ChallengeQuestionsAIOutput:
        hidden_details: list[str] = [
            str(d).strip() for d in (found.get("hidden_details") or []) if str(d).strip()
        ]
        category = str(found.get("category") or "item")

        # Pad clues from private/secondary metadata if fewer than 3 explicit hidden_details exist.
        candidate_clues: list[str] = list(hidden_details)
        for feat in found.get("distinguishing_features") or []:
            f_str = str(feat).strip()
            if f_str and not f_str.startswith("photo ") and f_str not in candidate_clues:
                candidate_clues.append(f_str)
        if found.get("location_detail"):
            candidate_clues.append(str(found["location_detail"]).strip())
        if found.get("secondary_color"):
            candidate_clues.append(f"Secondary color is {found['secondary_color']}")
        if found.get("brand"):
            candidate_clues.append(f"Brand is {found['brand']}")

        while len(candidate_clues) < 3:
            candidate_clues.append(
                f"{found.get('primary_color', 'unknown')} {category.replace('_', ' ')}"
            )

        selected_clues = candidate_clues[:3]
        used_prompts: set[str] = set()
        questions: list[ChallengeQuestionAIItem] = []

        alternate_prompts = [
            "What specific contents, accessories, or attachments belong with this item?",
            "Can you describe any unique markings, wear, or stickers on the exterior or underside?",
            "Where specifically in the building or area was the item left, and what secondary detail confirms ownership?",
        ]

        for idx, clue in enumerate(selected_clues):
            prompt = self._clue_to_nonleaking_prompt(clue, idx, category)
            if prompt in used_prompts:
                for alt in alternate_prompts:
                    if alt not in used_prompts:
                        prompt = alt
                        break
            used_prompts.add(prompt)
            questions.append(
                ChallengeQuestionAIItem(
                    id=f"q{idx + 1}",
                    prompt=prompt,
                    expected_clue=clue,
                )
            )

        return ChallengeQuestionsAIOutput(questions=questions)

    # -----------------------------------------------------------------------
    # 4. Ownership Answer Evaluation (VerificationGatekeeperAgent)
    # -----------------------------------------------------------------------

    async def evaluate_challenge_answers(
        self,
        *,
        questions: list[dict[str, Any]],
        answers: list[dict[str, Any]],
        found_item: Any = None,
    ) -> AnswerEvaluationAIOutput:
        """Grade claimant answers against expected hidden clues (>= 70.0% & >= 2/3 pass)."""
        if self.is_live_gemini:
            prompt = (
                "You are VerificationGatekeeperAgent grading ownership verification answers.\n"
                "Score each answer 0-100 against its expected_clue (matched=True if score >= 60).\n"
                "Mark passed=True only if overall_confidence >= 70.0 AND at least 2 of 3 questions match.\n"
                f"QUESTIONS WITH EXPECTED CLUES: {json.dumps(questions, default=str)}\n"
                f"CLAIMANT ANSWERS: {json.dumps(answers, default=str)}"
            )
            live_result = await self._generate_structured_gemini(
                prompt=prompt,
                schema=AnswerEvaluationAIOutput,
            )
            if live_result is not None and live_result.question_scores:
                return live_result

        return self._deterministic_evaluate_answers(questions=questions, answers=answers)

    def _deterministic_evaluate_answers(
        self,
        *,
        questions: list[dict[str, Any]],
        answers: list[dict[str, Any]],
    ) -> AnswerEvaluationAIOutput:
        answer_map: dict[str, str] = {}
        for idx, ans in enumerate(answers):
            qid = str(ans.get("question_id") or f"q{idx + 1}")
            answer_map[qid] = str(ans.get("answer") or "").strip()

        scores: list[QuestionEvaluationItem] = []

        for idx, q in enumerate(questions):
            qid = str(q.get("id") or f"q{idx + 1}")
            expected = str(q.get("expected_clue") or "").strip()
            answer_text = answer_map.get(qid, "")

            if not answer_text or len(answer_text) < 2:
                scores.append(
                    QuestionEvaluationItem(
                        question_id=qid,
                        score=0.0,
                        matched=False,
                        reason="No answer provided.",
                    )
                )
                continue

            low_ans = answer_text.lower()
            if any(phrase in low_ans for phrase in ("don't know", "dont know", "no idea", "not sure", "unsure", "n/a")):
                scores.append(
                    QuestionEvaluationItem(
                        question_id=qid,
                        score=10.0,
                        matched=False,
                        reason="Claimant indicated uncertainty.",
                    )
                )
                continue

            exp_tokens = _tokenize(expected)
            ans_tokens = _tokenize(answer_text)
            exp_nums = set(re.findall(r"\d+", expected))
            ans_nums = set(re.findall(r"\d+", answer_text))

            # Compact alphanumeric comparison for initials/codes like "J.K." vs "JK"
            compact_exp = re.sub(r"[^a-z0-9]", "", expected.lower())
            compact_ans = re.sub(r"[^a-z0-9]", "", answer_text.lower())

            token_recall = (
                len(exp_tokens & ans_tokens) / len(exp_tokens)
                if exp_tokens
                else 0.0
            )
            num_bonus = 0.25 if (exp_nums and exp_nums & ans_nums) else 0.0
            seq_ratio = SequenceMatcher(None, compact_ans, compact_exp).ratio() if compact_exp else 0.0

            # Check short uppercase/initial codes in expected clue (e.g., "J.K.", "M.R.")
            initial_groups = re.findall(r"\b(?:[A-Za-z]\.){2,}[A-Za-z]?|\b[A-Z]{2,4}\b", expected)
            initial_hit = False
            for grp in initial_groups:
                clean_grp = re.sub(r"[^a-z0-9]", "", grp.lower())
                if clean_grp and clean_grp in compact_ans:
                    initial_hit = True
                    break

            raw_score = (token_recall * 85.0) + (seq_ratio * 20.0) + (num_bonus * 100.0)
            if initial_hit:
                raw_score = max(raw_score, 90.0)
            if token_recall >= 0.65:
                raw_score = max(raw_score, 80.0 + token_recall * 18.0)

            bounded = round(max(0.0, min(100.0, raw_score)), 1)
            matched = bounded >= 60.0
            shared_preview = sorted(exp_tokens & ans_tokens)
            reason = (
                f"Matched key ownership details ({', '.join(shared_preview[:4])})."
                if matched and shared_preview
                else (
                    "Matched unique identifier."
                    if matched
                    else "Answer did not sufficiently match private item details."
                )
            )
            scores.append(
                QuestionEvaluationItem(
                    question_id=qid,
                    score=bounded,
                    matched=matched,
                    reason=reason,
                )
            )

        overall_confidence = (
            round(sum(item.score for item in scores) / len(scores), 1) if scores else 0.0
        )
        matched_count = sum(1 for item in scores if item.matched)
        passed = overall_confidence >= 70.0 and matched_count >= 2

        if passed:
            feedback = (
                f"Ownership verified ({overall_confidence:.1f}% confidence, "
                f"{matched_count}/{len(scores)} clues matched). Safe-Handoff Desk pickup authorized."
            )
        else:
            feedback = (
                f"Verification failed ({overall_confidence:.1f}% confidence, "
                f"{matched_count}/{len(scores)} clues matched; requires >= 70.0% and >= 2 matched clues)."
            )

        return AnswerEvaluationAIOutput(
            question_scores=scores,
            overall_confidence=overall_confidence,
            passed=passed,
            feedback=feedback,
        )
