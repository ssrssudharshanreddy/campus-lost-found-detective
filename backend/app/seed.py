"""Realistic Campus Life demo data seeder running through the autonomous agents."""

from __future__ import annotations

import logging
import time
from datetime import timedelta
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents import DetectiveMatcherAgent, VisionProfilerAgent
from app.config import get_settings
from app.models import AgentTrace, Item, Match, Recovery, Verification, utcnow
from app.services.ai_client import DualModeAIClient

logger = logging.getLogger(__name__)


def _build_demo_items() -> list[dict[str, Any]]:
    now = utcnow()
    return [
        # Pair 1: Science Library — Space Gray Apple MacBook Pro 14" (includes PII redaction demo)
        {
            "item_type": "lost",
            "title": "Space Gray Apple MacBook Pro 14-inch",
            "raw_description": (
                "Left my space gray Apple MacBook Pro 14-inch on a Science Library 2nd floor "
                "study table near the bioinformatics stacks. Has a holographic NASA sticker on the "
                "lid, engraved initials J.K. on the bottom case, and a small dent on the front-left "
                "corner. Contact me at jkim@campus.edu or 555-234-8891."
            ),
            "location_detail": "Science Library, 2nd floor bioinformatics stacks table",
            "event_time": now - timedelta(hours=3),
            "reporter_name": "Jordan Kim",
            "reporter_contact": "jkim@campus.edu",
            "category_hint": "electronics",
            "hidden_details_input": None,
        },
        {
            "item_type": "found",
            "title": "Apple MacBook Pro Laptop",
            "raw_description": (
                "Found a space gray Apple MacBook Pro laptop on a 2nd floor study table at "
                "Science Library near the stacks. Turned in to front circulation desk."
            ),
            "location_detail": "Science Library, 2nd floor study table",
            "event_time": now - timedelta(hours=2),
            "reporter_name": "Library Staff",
            "reporter_contact": "555-310-4400",
            "category_hint": "electronics",
            "hidden_details_input": [
                "Holographic NASA sticker on top lid",
                "Engraved initials J.K. on bottom case",
                "Small dent on front-left corner",
            ],
        },
        # Pair 2: Student Union — Apple AirPods Pro in Navy Silicone Case
        {
            "item_type": "lost",
            "title": "Apple AirPods Pro in Navy Silicone Case",
            "raw_description": (
                "Lost my white Apple AirPods Pro earbuds inside a dark navy silicone case clipped "
                "to a silver carabiner near the Student Union food court espresso bar. Inside the "
                "lid is a tiny yellow star sticker and a light scratch on the hinge."
            ),
            "location_detail": "Student Union food court espresso bar",
            "event_time": now - timedelta(hours=5),
            "reporter_name": "Maya Lin",
            "reporter_contact": "mlin24@campus.edu",
            "category_hint": "electronics",
            "hidden_details_input": None,
        },
        {
            "item_type": "found",
            "title": "Apple AirPods Pro Earbuds in Navy Case",
            "raw_description": (
                "Found Apple AirPods Pro wireless earbuds in a navy silicone case at the "
                "Student Union dining commons espresso counter."
            ),
            "location_detail": "Student Union dining commons espresso counter",
            "event_time": now - timedelta(hours=4),
            "reporter_name": "Union Barista",
            "reporter_contact": "union-desk@campus.edu",
            "category_hint": "electronics",
            "hidden_details_input": [
                "Tiny yellow star sticker inside lid",
                "Light scratch across back hinge",
                "Silver carabiner clipped to side loop",
            ],
        },
        # Pair 3: Athletics & Rec — Teal Hydro Flask 32oz Water Bottle
        {
            "item_type": "lost",
            "title": "Teal Hydro Flask 32oz Water Bottle",
            "raw_description": (
                "Misplaced my teal Hydro Flask 32oz wide-mouth water bottle by the Athletics & Rec "
                "basketball courts fountain. Has a mountain range vinyl decal, black chug lid, and "
                "name M. Patel written in silver sharpie on the base."
            ),
            "location_detail": "Athletics & Rec basketball courts water fountain",
            "event_time": now - timedelta(hours=7),
            "reporter_name": "Meera Patel",
            "reporter_contact": "555-642-1190",
            "category_hint": "bottle_flask",
            "hidden_details_input": None,
        },
        {
            "item_type": "found",
            "title": "Teal Hydro Flask Water Bottle",
            "raw_description": (
                "Found a teal Hydro Flask 32oz insulated bottle next to the Varsity Recreation "
                "Pavilion basketball court bleachers."
            ),
            "location_detail": "Athletics & Rec basketball court bleachers",
            "event_time": now - timedelta(hours=6),
            "reporter_name": "Rec Attendant",
            "reporter_contact": "rec-staff@campus.edu",
            "category_hint": "bottle_flask",
            "hidden_details_input": [
                "Mountain range vinyl decal on side",
                "Name M. Patel written in silver sharpie on bottom",
                "Black wide-mouth chug cap",
            ],
        },
        # Pair 4: Engineering Quad — Black North Face Backpack with Lab Notebook
        {
            "item_type": "lost",
            "title": "Black North Face Backpack with Lab Notebook",
            "raw_description": (
                "Left my black North Face Borealis backpack in Turing Hall CS room 204 in the "
                "Engineering Quad. Inside is a green Moleskine lab notebook, TI-84 calculator, "
                "and a brass locker key on an orange lanyard."
            ),
            "location_detail": "Engineering Quad, Turing Hall room 204",
            "event_time": now - timedelta(hours=10),
            "reporter_name": "Devon Brooks",
            "reporter_contact": "dbrooks@campus.edu",
            "category_hint": "bag_backpack",
            "hidden_details_input": None,
        },
        {
            "item_type": "found",
            "title": "Black North Face Backpack",
            "raw_description": (
                "Found a black North Face backpack left under a seat in Turing Engineering Center "
                "room 204 in the Engineering Quad."
            ),
            "location_detail": "Engineering Quad, Turing Engineering Center room 204",
            "event_time": now - timedelta(hours=9),
            "reporter_name": "TA Office",
            "reporter_contact": "cs-office@campus.edu",
            "category_hint": "bag_backpack",
            "hidden_details_input": [
                "Green Moleskine lab notebook in main compartment",
                "TI-84 graphing calculator in front pocket",
                "Brass locker key on orange lanyard inside side pouch",
            ],
        },
        # Open Standalone Items across Main Library and Transit Hub
        {
            "item_type": "found",
            "title": "Brown Leather Bellroy Slim Wallet",
            "raw_description": (
                "Found a brown leather Bellroy slim wallet on a 3rd floor reading room table in "
                "Main Library. Turned in with campus safety."
            ),
            "location_detail": "Main Library 3rd floor reading room",
            "event_time": now - timedelta(hours=12),
            "reporter_name": "Night Librarian",
            "reporter_contact": "library-lostfound@campus.edu",
            "category_hint": "wallet_id",
            "hidden_details_input": [
                "Embossed initials A.R. inside inner fold",
                "Blue Sterling Library print receipt",
                "Campus shuttle transit pass in clear slot",
            ],
        },
        {
            "item_type": "lost",
            "title": "Crimson Fjallraven Mini Pouch",
            "raw_description": (
                "Lost a crimson Fjallraven zip pouch near the Transit Hub Bay 2 shuttle bench "
                "containing a silver USB-C flash drive and bike lock key. Student ID 904812345."
            ),
            "location_detail": "Transit Hub Bay 2 shuttle bench",
            "event_time": now - timedelta(hours=14),
            "reporter_name": "Samira Noor",
            "reporter_contact": "snoor@campus.edu",
            "category_hint": "bag_backpack",
            "hidden_details_input": None,
        },
    ]


async def seed_demo_data(db: AsyncSession, force: bool = False) -> dict[str, Any]:
    """Seed realistic Campus Life lost & found items through the autonomous agent pipeline."""
    existing_count = (await db.scalar(select(func.count(Item.id)))) or 0
    if existing_count > 0 and not force:
        return {
            "seeded": False,
            "skipped": True,
            "existing_items": existing_count,
            "items_created": 0,
            "matches_created": 0,
        }

    if force and existing_count > 0:
        await db.execute(delete(AgentTrace))
        await db.execute(delete(Recovery))
        await db.execute(delete(Verification))
        await db.execute(delete(Match))
        await db.execute(delete(Item))
        await db.flush()

    started = time.perf_counter()
    # Always force deterministic local mode during seeding so cold starts never make external Gemini calls.
    seed_settings = get_settings().model_copy(update={"gemini_api_key": ""})
    ai_client = DualModeAIClient(seed_settings)
    profiler = VisionProfilerAgent(ai_client)
    matcher = DetectiveMatcherAgent(ai_client)

    created_items: list[Item] = []
    match_ids: set[str] = set()

    for spec in _build_demo_items():
        item, _ = await profiler.profile_and_create_item(
            db,
            item_type=spec["item_type"],
            title=spec["title"],
            raw_description=spec["raw_description"],
            location_detail=spec["location_detail"],
            event_time=spec["event_time"],
            reporter_name=spec["reporter_name"],
            reporter_contact=spec["reporter_contact"],
            category_hint=spec["category_hint"],
            hidden_details_input=spec["hidden_details_input"],
        )
        created_items.append(item)

        matches, _ = await matcher.find_matches_for_item(db, item)
        for match in matches:
            match_ids.add(match.id)

    await db.commit()
    elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
    logger.info(
        "seed_demo_data completed in %sms (items=%s, matches=%s)",
        elapsed_ms,
        len(created_items),
        len(match_ids),
    )
    return {
        "seeded": True,
        "skipped": False,
        "items_created": len(created_items),
        "matches_created": len(match_ids),
        "execution_mode": ai_client.execution_mode,
        "elapsed_ms": elapsed_ms,
    }
