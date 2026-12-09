"""End-to-end API integration tests for CampusTrace AI via httpx.AsyncClient."""

from __future__ import annotations

import io
import json

from httpx import AsyncClient
from PIL import Image


def _make_test_png(color: tuple[int, int, int] = (32, 148, 148)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (128, 96), color=color).save(buf, format="PNG")
    return buf.getvalue()


async def test_full_api_pipeline_and_privacy_invariants(async_client: AsyncClient) -> None:
    """Exercise health, zones, multipart item intake, privacy redaction, matching, verification, and recovery."""
    # 1. Health & Campus topology
    health_resp = await async_client.get("/api/health")
    assert health_resp.status_code == 200
    health_data = health_resp.json()
    assert health_data["status"] == "ok"
    assert health_data["execution_mode"] == "deterministic_fallback"
    assert health_data["gemini_configured"] is False
    assert health_data["database_ok"] is True

    zones_resp = await async_client.get("/api/campus/zones")
    assert zones_resp.status_code == 200
    zones_data = zones_resp.json()
    assert len(zones_data["zones"]) == 9
    assert len(zones_data["desks"]) == 5

    # 2. Submit Lost item (with PII) and Found item (with multipart Pillow PNG + hidden_details)
    lost_resp = await async_client.post(
        "/api/items",
        data={
            "item_type": "lost",
            "title": "Teal Hydro Flask 32oz Water Bottle",
            "description": (
                "Lost my teal Hydro Flask 32oz bottle at Athletics & Rec basketball courts. "
                "Contact mpatel@campus.edu or 555-642-1190, ID S87654321."
            ),
            "campus_zone": "athletics_rec",
            "location_detail": "Basketball courts water fountain",
            "reporter_name": "Meera Patel",
            "reporter_contact": "mpatel@campus.edu",
            "category_hint": "bottle_flask",
        },
        files={"image": ("lost_bottle.png", _make_test_png(), "image/png")},
    )
    assert lost_resp.status_code == 201
    lost_payload = lost_resp.json()
    lost_item = lost_payload["item"]
    assert lost_item["pii_redacted"] is True
    assert lost_item["image_filename"]
    assert "mpatel@campus.edu" not in lost_item["description"]
    assert "S87654321" not in lost_item["description"]
    assert "555-642-1190" not in lost_item["description"]
    assert lost_item["reporter_contact_masked"] == "mp***@campus.edu"

    # Verify uploaded image is served via /api/uploads/{filename}
    upload_resp = await async_client.get(f"/api/uploads/{lost_item['image_filename']}")
    assert upload_resp.status_code == 200
    assert upload_resp.headers["content-type"].startswith("image/")

    found_resp = await async_client.post(
        "/api/items",
        data={
            "item_type": "found",
            "title": "Teal Hydro Flask Water Bottle",
            "description": (
                "Found a teal Hydro Flask 32oz bottle near the Athletics & Rec basketball courts."
            ),
            "campus_zone": "athletics_rec",
            "location_detail": "Basketball court bleachers",
            "reporter_name": "Rec Attendant",
            "reporter_contact": "555-700-9911",
            "category_hint": "bottle_flask",
            "hidden_details": json.dumps(
                [
                    "Mountain range vinyl decal on side",
                    "Name M. Patel written in silver sharpie on bottom",
                    "Black wide-mouth chug cap",
                ]
            ),
        },
        files={"image": ("found_bottle.png", _make_test_png(), "image/png")},
    )
    assert found_resp.status_code == 201
    found_payload = found_resp.json()
    found_item = found_payload["item"]
    assert len(found_payload["matches"]) >= 1

    # 3. Verify GET /api/items and GET /api/items/{id} NEVER expose private fields or raw PII
    list_resp = await async_client.get("/api/items")
    assert list_resp.status_code == 200
    listed_items = list_resp.json()
    assert len(listed_items) == 2
    for item_obj in listed_items:
        assert "hidden_details" not in item_obj
        assert "raw_description" not in item_obj
        assert "reporter_contact" not in item_obj
        assert "mpatel@campus.edu" not in json.dumps(item_obj)
        assert "555-700-9911" not in json.dumps(item_obj)

    detail_resp = await async_client.get(f"/api/items/{found_item['id']}")
    assert detail_resp.status_code == 200
    detail_data = detail_resp.json()
    assert "hidden_details" not in detail_data["item"]
    assert "raw_description" not in detail_data["item"]
    assert "reporter_contact" not in detail_data["item"]
    detail_serialized = json.dumps(detail_data)
    assert "Mountain range vinyl decal on side" not in detail_serialized
    assert "555-700-9911" not in detail_serialized

    # 4. List matches
    matches_resp = await async_client.get("/api/matches")
    assert matches_resp.status_code == 200
    matches_list = matches_resp.json()
    assert len(matches_list) >= 1
    match_id = matches_list[0]["id"]
    assert matches_list[0]["overall_score"] >= 70.0

    # 5. Start verification (must return 3 questions without expected_clue)
    start_resp = await async_client.post(
        f"/api/matches/{match_id}/verify/start",
        json={
            "claimant_name": "Meera Patel",
            "claimant_email": "mpatel@campus.edu",
        },
    )
    assert start_resp.status_code == 200
    start_data = start_resp.json()
    assert len(start_data["questions"]) == 3
    assert "expected_clue" not in json.dumps(start_data)

    # 6. Submit matching answers -> auto-issues Safe-Handoff Desk & 6-digit PIN
    answers_payload = [
        {
            "question_id": start_data["questions"][0]["id"],
            "answer": "Mountain range vinyl decal on side",
        },
        {
            "question_id": start_data["questions"][1]["id"],
            "answer": "Name M. Patel written in silver sharpie on bottom",
        },
        {
            "question_id": start_data["questions"][2]["id"],
            "answer": "Black wide-mouth chug cap",
        },
    ]
    submit_resp = await async_client.post(
        f"/api/matches/{match_id}/verify/submit",
        json={"answers": answers_payload},
    )
    assert submit_resp.status_code == 200
    submit_data = submit_resp.json()
    assert submit_data["passed"] is True
    assert submit_data["overall_confidence"] >= 70.0
    assert submit_data["recovery_id"]
    recovery = submit_data["recovery"]
    assert recovery is not None
    assert recovery["desk_id"] == "desk_athletics_checkin"
    assert len(recovery["pickup_pin"]) == 6
    assert recovery["pickup_pin"].isdigit()
    assert 100000 <= int(recovery["pickup_pin"]) <= 999999

    # 7. Complete recovery handoff (wrong PIN -> 400, right PIN -> 200 & 'recovered')
    wrong_pin = "000000" if recovery["pickup_pin"] != "000000" else "999999"
    bad_complete = await async_client.post(
        f"/api/recoveries/{recovery['id']}/complete",
        json={"pickup_pin": wrong_pin},
    )
    assert bad_complete.status_code == 400

    complete_resp = await async_client.post(
        f"/api/recoveries/{recovery['id']}/complete",
        json={"pickup_pin": recovery["pickup_pin"]},
    )
    assert complete_resp.status_code == 200
    complete_data = complete_resp.json()
    assert complete_data["recovery"]["status"] == "completed"
    assert complete_data["recovery"]["match"]["status"] == "recovered"
    assert complete_data["recovery"]["match"]["lost_item"]["status"] == "recovered"
    assert complete_data["recovery"]["match"]["found_item"]["status"] == "recovered"


async def test_demo_seed_endpoint_smoke(async_client: AsyncClient) -> None:
    """Verify POST /api/demo/seed populates demo items and candidate matches cleanly."""
    seed_resp = await async_client.post("/api/demo/seed")
    assert seed_resp.status_code == 200
    seed_data = seed_resp.json()
    assert seed_data["seeded"] is True
    assert seed_data["items_created"] == 10
    assert seed_data["matches_created"] >= 4
    assert seed_data["execution_mode"] == "deterministic_fallback"

    # Idempotent second call without force=true
    repeat_resp = await async_client.post("/api/demo/seed")
    assert repeat_resp.status_code == 200
    assert repeat_resp.json()["skipped"] is True


async def test_no_store_headers_and_gemini_timeout_fallback(
    async_client: AsyncClient,
    monkeypatch,
) -> None:
    """Verify Cache-Control: no-store headers and graceful fallback on Gemini timeout."""
    import asyncio

    from app.config import Settings
    from app.services.ai_client import DualModeAIClient

    health_resp = await async_client.get("/api/health")
    assert health_resp.status_code == 200
    assert "no-store" in health_resp.headers.get("cache-control", "")
    assert health_resp.headers.get("x-content-type-options") == "nosniff"
    assert health_resp.headers.get("x-frame-options") == "DENY"
    assert health_resp.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
    assert (
        health_resp.headers.get("permissions-policy")
        == "geolocation=(), microphone=(), camera=()"
    )
    assert (
        health_resp.headers.get("content-security-policy")
        == "default-src 'none'; frame-ancestors 'none'"
    )

    items_resp = await async_client.get("/api/items")
    assert items_resp.status_code == 200
    assert "no-store" in items_resp.headers.get("cache-control", "")

    # Simulate live Gemini SDK call timing out inside _generate_structured_gemini -> must fall back cleanly
    import types as py_types

    fake_live_settings = Settings(gemini_api_key="test-fake-key-timeout", gemini_model="gemini-4-hydrogen")
    client = DualModeAIClient(fake_live_settings)

    class _SlowAsyncModels:
        async def generate_content(self, **_kwargs):
            await asyncio.sleep(0.2)
            return None

    class _SlowClient:
        def __init__(self, **_kwargs):
            self.aio = py_types.SimpleNamespace(models=_SlowAsyncModels())

    import google.genai as google_genai

    monkeypatch.setattr(google_genai, "Client", _SlowClient)

    orig_wait_for = asyncio.wait_for

    async def _fast_timeout(coro, timeout=None):
        return await orig_wait_for(coro, timeout=0.05)

    monkeypatch.setattr(asyncio, "wait_for", _fast_timeout)

    profile = await client.profile_item(
        title="Black Sony Headphones",
        description="Lost black Sony headphones at SciLib 2nd floor. Email user@campus.edu",
        location_detail="SciLib 2nd floor",
    )
    assert profile.normalized_campus_zone == "science_library"
    assert profile.pii_redacted is True
    assert "user@campus.edu" not in profile.redacted_description


async def test_upload_limits_and_error_edge_cases(async_client: AsyncClient) -> None:
    """Verify 4 MB upload cap, invalid extension rejection, and 404/422 edge cases."""
    oversized_bytes = b"x" * (4 * 1024 * 1024 + 1)
    oversized_resp = await async_client.post(
        "/api/items",
        data={
            "item_type": "lost",
            "title": "Too Big Photo",
            "description": "Testing 4 MB payload guard on upload.",
        },
        files={"image": ("huge.png", oversized_bytes, "image/png")},
    )
    assert oversized_resp.status_code == 400
    assert "max upload size" in oversized_resp.json()["detail"].lower()

    bad_ext_resp = await async_client.post(
        "/api/items",
        data={
            "item_type": "lost",
            "title": "Bad Extension",
            "description": "Testing disallowed svg extension rejection.",
        },
        files={"image": ("evil.svg", b"<svg></svg>", "image/svg+xml")},
    )
    assert bad_ext_resp.status_code == 400
    assert "unsupported image extension" in bad_ext_resp.json()["detail"].lower()

    # 422 on missing required description
    missing_desc = await async_client.post(
        "/api/items",
        data={"item_type": "lost", "title": "No description", "description": "ab"},
    )
    assert missing_desc.status_code == 422

    # 404 on unknown item & recovery IDs
    missing_item = await async_client.get("/api/items/nonexistent-item-id")
    assert missing_item.status_code == 404

    missing_recovery = await async_client.post(
        "/api/recoveries/nonexistent-recovery-id/complete",
        json={"pickup_pin": "123456"},
    )
    assert missing_recovery.status_code == 404
