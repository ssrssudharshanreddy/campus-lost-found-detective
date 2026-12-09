"""Canonical Campus Zones, Safe-Handoff Desks, and spatial normalization helpers."""

import math
import re
from typing import Any


CAMPUS_ZONES: list[dict[str, Any]] = [
    {
        "id": "main_library",
        "name": "Main Library",
        "x": 50.0,
        "y": 55.0,
        "aliases": [
            "main library",
            "sterling library",
            "central library",
            "library",
            "reading room",
            "study hall",
            "stacks",
        ],
        "description": "Central 24-hour humanities library, quiet study floors, and archive wing.",
    },
    {
        "id": "science_library",
        "name": "Science Library",
        "x": 68.0,
        "y": 64.0,
        "aliases": [
            "science library",
            "scilib",
            "sci lib",
            "stem library",
            "bio library",
            "chem library",
            "science hall",
            "lab wing",
        ],
        "description": "STEM research library adjacent to Chemistry and Life Sciences labs.",
    },
    {
        "id": "student_union",
        "name": "Student Union",
        "x": 52.0,
        "y": 42.0,
        "aliases": [
            "student union",
            "union",
            "memorial union",
            "commons",
            "food court",
            "dining hall",
            "student center",
            "cafe",
        ],
        "description": "Central student hub housing dining commons, bookstore, and club offices.",
    },
    {
        "id": "engineering_quad",
        "name": "Engineering Quad",
        "x": 76.0,
        "y": 48.0,
        "aliases": [
            "engineering quad",
            "engineering",
            "turing hall",
            "cs building",
            "computer science",
            "maker lab",
            "robotics lab",
            "e-quad",
        ],
        "description": "Turing Engineering Center, CS lecture halls, and robotics maker space.",
    },
    {
        "id": "arts_commons",
        "name": "Arts Commons",
        "x": 30.0,
        "y": 50.0,
        "aliases": [
            "arts commons",
            "fine arts",
            "music hall",
            "theater",
            "studio",
            "gallery",
            "humanities",
            "design building",
        ],
        "description": "Fine Arts studios, recital hall, and design critique galleries.",
    },
    {
        "id": "athletics_rec",
        "name": "Athletics & Rec",
        "x": 20.0,
        "y": 28.0,
        "aliases": [
            "athletics",
            "rec center",
            "recreation center",
            "gym",
            "fitness center",
            "locker room",
            "pool",
            "stadium",
            "track",
        ],
        "description": "Varsity Recreation Pavilion, fitness floors, aquatic center, and courts.",
    },
    {
        "id": "north_dorms",
        "name": "North Dorms",
        "x": 45.0,
        "y": 82.0,
        "aliases": [
            "north dorms",
            "north residence",
            "north hall",
            "oak hall",
            "pine hall",
            "north quad",
        ],
        "description": "Northern residential courtyard, Oak and Pine Halls, and late-night market.",
    },
    {
        "id": "south_dorms",
        "name": "South Dorms",
        "x": 42.0,
        "y": 16.0,
        "aliases": [
            "south dorms",
            "south residence",
            "south hall",
            "cedar hall",
            "maple hall",
            "south quad",
        ],
        "description": "Southern undergraduate residences, Cedar Hall, and courtyard bike racks.",
    },
    {
        "id": "transit_hub",
        "name": "Transit Hub",
        "x": 84.0,
        "y": 22.0,
        "aliases": [
            "transit hub",
            "bus stop",
            "shuttle",
            "train station",
            "parking",
            "bike hub",
            "campus gate",
            "transit",
        ],
        "description": "Main campus shuttle terminal, commuter rail stop, and bike locker bay.",
    },
]

CAMPUS_ZONES_BY_ID: dict[str, dict[str, Any]] = {
    zone["id"]: zone for zone in CAMPUS_ZONES
}

SAFE_HANDOFF_DESKS: list[dict[str, Any]] = [
    {
        "id": "desk_main_library",
        "name": "Main Library Circulation & Lost/Found Desk",
        "building": "Sterling Memorial Library",
        "room": "1F Rotunda Counter",
        "zone": "main_library",
        "x": 50.0,
        "y": 55.0,
        "hours": "Daily 7:00 AM - 11:00 PM",
    },
    {
        "id": "desk_student_union",
        "name": "Student Union Welcome & Safety Desk",
        "building": "Memorial Student Union",
        "room": "Lobby 102",
        "zone": "student_union",
        "x": 52.0,
        "y": 42.0,
        "hours": "Daily 6:30 AM - 12:00 AM",
    },
    {
        "id": "desk_engineering_security",
        "name": "Engineering Atrium Security Kiosk",
        "building": "Turing Engineering Center",
        "room": "Atrium Booth A",
        "zone": "engineering_quad",
        "x": 76.0,
        "y": 48.0,
        "hours": "Mon-Sat 7:30 AM - 9:30 PM",
    },
    {
        "id": "desk_athletics_checkin",
        "name": "Athletics & Rec Member Services Desk",
        "building": "Varsity Recreation Pavilion",
        "room": "Main Entrance Counter",
        "zone": "athletics_rec",
        "x": 20.0,
        "y": 28.0,
        "hours": "Daily 6:00 AM - 10:30 PM",
    },
    {
        "id": "desk_transit_safety",
        "name": "Campus Transit Safety Booth",
        "building": "Central Transit Pavilion",
        "room": "Bay 1 Dispatcher Window",
        "zone": "transit_hub",
        "x": 84.0,
        "y": 22.0,
        "hours": "24/7 Staffed Campus Safety",
    },
]

DEFAULT_ZONE_ID = "student_union"


def _clean_text(value: str) -> str:
    return re.sub(r"[^a-z0-9\s]+", " ", value.lower()).strip()


def normalize_campus_zone(text: str) -> str:
    """Map free-text location or zone alias to one of the 9 canonical campus zone IDs."""
    if not text or not text.strip():
        return DEFAULT_ZONE_ID

    raw_lower = text.strip().lower()
    if raw_lower in CAMPUS_ZONES_BY_ID:
        return raw_lower

    cleaned = _clean_text(text)
    cleaned_underscore = cleaned.replace(" ", "_")
    if cleaned_underscore in CAMPUS_ZONES_BY_ID:
        return cleaned_underscore

    # Match longest alias first to prefer specific zones like "science library" over "library".
    alias_pairs: list[tuple[str, str]] = []
    for zone in CAMPUS_ZONES:
        alias_pairs.append((_clean_text(zone["name"]), zone["id"]))
        for alias in zone["aliases"]:
            alias_pairs.append((_clean_text(alias), zone["id"]))

    alias_pairs.sort(key=lambda pair: len(pair[0]), reverse=True)
    for alias_text, zone_id in alias_pairs:
        if alias_text and re.search(rf"\b{re.escape(alias_text)}\b", cleaned):
            return zone_id

    for alias_text, zone_id in alias_pairs:
        if alias_text and alias_text in cleaned:
            return zone_id

    return DEFAULT_ZONE_ID


def get_zone(zone_id: str) -> dict[str, Any]:
    """Return canonical zone dict for a zone ID or free-text alias."""
    canonical = normalize_campus_zone(zone_id)
    return dict(CAMPUS_ZONES_BY_ID[canonical])


def zone_distance(zone_a: str, zone_b: str) -> float:
    """Compute Euclidean grid distance between two campus zones."""
    za = get_zone(zone_a)
    zb = get_zone(zone_b)
    return math.hypot(za["x"] - zb["x"], za["y"] - zb["y"])


def find_nearest_desk(zone_id: str) -> dict[str, Any]:
    """Return the nearest staffed Safe-Handoff Desk with estimated walk_minutes."""
    zone = get_zone(zone_id)
    best_desk: dict[str, Any] | None = None
    best_dist = float("inf")

    for desk in SAFE_HANDOFF_DESKS:
        dist = math.hypot(zone["x"] - desk["x"], zone["y"] - desk["y"])
        if dist < best_dist:
            best_dist = dist
            best_desk = desk

    assert best_desk is not None
    # Grid spans ~0..100 (~800m across campus); ~8 grid units per minute of walking.
    walk_minutes = max(1, int(round(best_dist / 8.0)))
    result = dict(best_desk)
    result["walk_minutes"] = walk_minutes
    return result
