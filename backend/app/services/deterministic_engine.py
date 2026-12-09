"""Deterministic Pillow image inspection, NLP taxonomy, matching, and grading engine."""

from __future__ import annotations

import io
import logging
import math
import re
from collections import Counter
from difflib import SequenceMatcher
from typing import Any

from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel

from app.campus_data import normalize_campus_zone
from app.schemas import (
    AnswerEvaluationAIOutput,
    ChallengeQuestionAIItem,
    ChallengeQuestionsAIOutput,
    QuestionEvaluationItem,
    SemanticMatchAIOutput,
    VisionProfileAIOutput,
)

logger = logging.getLogger(__name__)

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


def as_dict(obj: Any) -> dict[str, Any]:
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


def normalize_token(token: str) -> str:
    """Normalize plurals and map known campus item synonyms to a canonical token."""
    t = token.lower().strip(".,;:!?\"'()[]{}")
    if len(t) > 4 and t.endswith("es") and not t.endswith("ses"):
        t = t[:-2]
    elif len(t) > 3 and t.endswith("s") and not t.endswith("ss"):
        t = t[:-1]
    return _SYNONYM_CANONICAL.get(t, t)


def tokenize(text: str, drop_stopwords: bool = True) -> set[str]:
    """Tokenize text into normalized lowercase keywords."""
    raw_tokens = re.findall(r"[a-z0-9]+", text.lower())
    tokens: set[str] = set()
    for tok in raw_tokens:
        norm = normalize_token(tok)
        if not norm:
            continue
        if drop_stopwords and norm in STOPWORDS:
            continue
        tokens.add(norm)
    return tokens


def map_rgb_to_color_name(rgb: tuple[int, int, int]) -> str:
    """Map an RGB triplet to the nearest canonical color label."""
    r, g, b = rgb
    best_name = "gray"
    best_dist = float("inf")
    for name, (cr, cg, cb) in CANONICAL_COLOR_RGB.items():
        dist = math.sqrt((r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2)
        if dist < best_dist:
            best_dist = dist
            best_name = name
    return best_name


def inspect_image(image_bytes: bytes | None) -> dict[str, Any]:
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
            raw_pixels = (
                rgb_img.get_flattened_data()
                if hasattr(rgb_img, "get_flattened_data")
                else rgb_img.getdata()
            )
            pixels = list(raw_pixels)

            if pixels:
                quantized = [
                    ((px[0] // 16) * 16, (px[1] // 16) * 16, (px[2] // 16) * 16)
                    for px in pixels
                ]
                dominant_rgb = Counter(quantized).most_common(1)[0][0]
            else:
                dominant_rgb = (128, 128, 128)

            dominant_color = map_rgb_to_color_name(dominant_rgb)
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


def _extract_category(lower_text: str, hint: str) -> str:
    if hint.strip():
        return hint.strip().lower()
    for cat_name, keywords in CATEGORY_KEYWORDS.items():
        if any(re.search(rf"\b{re.escape(kw)}\b", lower_text) for kw in keywords):
            return cat_name
    return "other"


def _extract_brand(lower_text: str, hint: str) -> str:
    if hint.strip():
        return hint.strip()
    for candidate in KNOWN_BRANDS:
        if re.search(rf"\b{re.escape(candidate.lower())}\b", lower_text):
            return candidate
    return ""


def _extract_colors(
    lower_text: str,
    primary_hint: str,
    secondary_hint: str,
    image_meta: dict[str, Any],
) -> tuple[str, str]:
    found_colors: list[str] = []
    for phrase in sorted(COLOR_KEYWORDS.keys(), key=len, reverse=True):
        if re.search(rf"\b{re.escape(phrase)}\b", lower_text):
            canon_color = COLOR_KEYWORDS[phrase]
            if canon_color not in found_colors:
                found_colors.append(canon_color)

    dom_color = str(image_meta.get("dominant_color") or "")
    primary = primary_hint.strip().lower() or (
        found_colors[0] if found_colors else (dom_color or "unknown")
    )
    if secondary_hint.strip():
        secondary = secondary_hint.strip().lower()
    elif len(found_colors) > 1:
        secondary = found_colors[1]
    elif dom_color and dom_color != primary:
        secondary = dom_color
    else:
        secondary = ""
    return primary, secondary


def _extract_features_and_hidden(
    lower_text: str,
    redacted_desc: str,
    image_meta: dict[str, Any],
    explicit_hidden_details: list[str] | None,
) -> tuple[list[str], list[str]]:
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

    return features[:8], hidden[:6]


def deterministic_profile_item(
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
    explicit_hidden_details: list[str] | None,
) -> VisionProfileAIOutput:
    """Extract structured attributes, colors, clues, and zone deterministically."""
    lower_text = f"{redacted_title} {redacted_desc}".strip().lower()
    resolved_category = _extract_category(lower_text, category)
    resolved_brand = _extract_brand(lower_text, brand)
    resolved_primary, resolved_secondary = _extract_colors(
        lower_text, primary_color, secondary_color, image_meta
    )
    features, hidden = _extract_features_and_hidden(
        lower_text, redacted_desc, image_meta, explicit_hidden_details
    )

    zone_source = campus_zone.strip() or location_detail.strip() or redacted_desc
    normalized_zone = normalize_campus_zone(zone_source)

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
        distinguishing_features=features,
        hidden_details=hidden,
        redacted_description=redacted_desc,
        pii_redacted=pii_flag,
        redaction_notes=redaction_notes,
        normalized_campus_zone=normalized_zone,
    )


def deterministic_score_semantic_match(
    *,
    lost: dict[str, Any],
    found: dict[str, Any],
) -> SemanticMatchAIOutput:
    """Score semantic overlap across category, brand, colors, keywords, and features."""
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

    lost_color = normalize_token(lost.get("primary_color") or "")
    found_color = normalize_token(found.get("primary_color") or "")
    if (
        lost_color
        and found_color
        and lost_color != "unknown"
        and found_color != "unknown"
        and lost_color == found_color
    ):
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

    lost_tokens = tokenize(lost_text)
    found_tokens = tokenize(found_text)
    shared_tokens = sorted(lost_tokens & found_tokens)
    union_tokens = lost_tokens | found_tokens
    jaccard = (len(shared_tokens) / len(union_tokens)) if union_tokens else 0.0

    lost_feat_tokens = tokenize(" ".join(lost.get("distinguishing_features") or []))
    found_feat_tokens = tokenize(" ".join(found.get("distinguishing_features") or []))
    shared_feats = sorted(lost_feat_tokens & found_feat_tokens)

    token_points = min(
        35.0, jaccard * 75.0 + len(shared_tokens) * 2.5 + len(shared_feats) * 4.0
    )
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


def _clue_to_nonleaking_prompt(clue: str, index: int, category: str) -> str:
    low = clue.lower()
    keyword_prompts: tuple[tuple[tuple[str, ...], str], ...] = (
        (
            ("sticker", "decal", "patch", "logo", "emblem"),
            "Can you describe any stickers, decals, or patches on the item and where they are placed?",
        ),
        (
            ("engrav", "initial", "monogram", "name", "written", "label"),
            "Are there any engraved initials, written names, or custom labels on the item, and what do they say?",
        ),
        (
            ("dent", "scratch", "scuff", "crack", "chip", "stain", "tear"),
            "Can you describe any distinctive wear marks, dents, scratches, or damage on the item?",
        ),
        (
            (
                "inside",
                "contain",
                "pocket",
                "compartment",
                "pen",
                "card",
                "cash",
                "receipt",
                "note",
                "flashcard",
                "cable",
            ),
            "What specific contents or personal items were inside the item or its compartments?",
        ),
        (
            (
                "wallpaper",
                "lockscreen",
                "screen",
                "case",
                "strap",
                "keychain",
                "lanyard",
                "fob",
                "charm",
                "carabiner",
            ),
            "Can you describe the case, strap, keychain, attachment, or screen/wallpaper associated with this item?",
        ),
        (
            ("bottom", "underside", "lid", "cap", "back", "zipper", "serial"),
            "What distinctive detail or marking appears on the underside, lid, back, or closure?",
        ),
    )
    for keywords, prompt_text in keyword_prompts:
        if any(w in low for w in keywords):
            return prompt_text

    fallback_by_idx = (
        f"What unique personal detail on this {category.replace('_', ' ')} sets it apart from others of the same model?",
        "Can you identify a secondary color, interior lining, or hidden compartment detail on the item?",
        "What specific landmark or spot within the area did you most likely leave or lose the item?",
    )
    return fallback_by_idx[index % len(fallback_by_idx)]


def deterministic_generate_questions(*, found: dict[str, Any]) -> ChallengeQuestionsAIOutput:
    """Generate 3 non-leaking challenge questions from private/secondary found-item clues."""
    hidden_details: list[str] = [
        str(d).strip() for d in (found.get("hidden_details") or []) if str(d).strip()
    ]
    category = str(found.get("category") or "item")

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

    used_prompts: set[str] = set()
    questions: list[ChallengeQuestionAIItem] = []
    alternate_prompts = (
        "What specific contents, accessories, or attachments belong with this item?",
        "Can you describe any unique markings, wear, or stickers on the exterior or underside?",
        "Where specifically in the building or area was the item left, and what secondary detail confirms ownership?",
    )

    for idx, clue in enumerate(candidate_clues[:3]):
        prompt = _clue_to_nonleaking_prompt(clue, idx, category)
        if prompt in used_prompts:
            prompt = next((alt for alt in alternate_prompts if alt not in used_prompts), prompt)
        used_prompts.add(prompt)
        questions.append(
            ChallengeQuestionAIItem(
                id=f"q{idx + 1}",
                prompt=prompt,
                expected_clue=clue,
            )
        )

    return ChallengeQuestionsAIOutput(questions=questions)


def _score_single_answer(qid: str, expected: str, answer_text: str) -> QuestionEvaluationItem:
    if not answer_text or len(answer_text) < 2:
        return QuestionEvaluationItem(
            question_id=qid,
            score=0.0,
            matched=False,
            reason="No answer provided.",
        )

    low_ans = answer_text.lower()
    uncertainty_phrases = ("don't know", "dont know", "no idea", "not sure", "unsure", "n/a")
    if any(phrase in low_ans for phrase in uncertainty_phrases):
        return QuestionEvaluationItem(
            question_id=qid,
            score=10.0,
            matched=False,
            reason="Claimant indicated uncertainty.",
        )

    exp_tokens = tokenize(expected)
    ans_tokens = tokenize(answer_text)
    exp_nums = set(re.findall(r"\d+", expected))
    ans_nums = set(re.findall(r"\d+", answer_text))

    compact_exp = re.sub(r"[^a-z0-9]", "", expected.lower())
    compact_ans = re.sub(r"[^a-z0-9]", "", answer_text.lower())

    token_recall = (len(exp_tokens & ans_tokens) / len(exp_tokens)) if exp_tokens else 0.0
    num_bonus = 0.25 if (exp_nums and exp_nums & ans_nums) else 0.0
    seq_ratio = SequenceMatcher(None, compact_ans, compact_exp).ratio() if compact_exp else 0.0

    initial_groups = re.findall(r"\b(?:[A-Za-z]\.){2,}[A-Za-z]?|\b[A-Z]{2,4}\b", expected)
    initial_hit = any(
        (clean := re.sub(r"[^a-z0-9]", "", grp.lower())) and clean in compact_ans
        for grp in initial_groups
    )

    raw_score = (token_recall * 85.0) + (seq_ratio * 20.0) + (num_bonus * 100.0)
    if initial_hit:
        raw_score = max(raw_score, 90.0)
    if token_recall >= 0.65:
        raw_score = max(raw_score, 80.0 + token_recall * 18.0)

    bounded = round(max(0.0, min(100.0, raw_score)), 1)
    matched = bounded >= 60.0
    shared_preview = sorted(exp_tokens & ans_tokens)
    if matched and shared_preview:
        reason = f"Matched key ownership details ({', '.join(shared_preview[:4])})."
    elif matched:
        reason = "Matched unique identifier."
    else:
        reason = "Answer did not sufficiently match private item details."

    return QuestionEvaluationItem(
        question_id=qid,
        score=bounded,
        matched=matched,
        reason=reason,
    )


def deterministic_evaluate_answers(
    *,
    questions: list[dict[str, Any]],
    answers: list[dict[str, Any]],
) -> AnswerEvaluationAIOutput:
    """Grade 3 claimant answers deterministically against hidden clues."""
    answer_map: dict[str, str] = {
        str(ans.get("question_id") or f"q{idx + 1}"): str(ans.get("answer") or "").strip()
        for idx, ans in enumerate(answers)
    }
    scores = [
        _score_single_answer(
            str(q.get("id") or f"q{idx + 1}"),
            str(q.get("expected_clue") or "").strip(),
            answer_map.get(str(q.get("id") or f"q{idx + 1}"), ""),
        )
        for idx, q in enumerate(questions)
    ]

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
