---
name: fastapi-dual-mode-ai
description: Implements the FastAPI async SQLite backend, DualModeAIClient (google-genai + Pillow deterministic fallback), and the 4 autonomous agents for CampusTrace AI. Use when building or testing backend modules.
---

# FastAPI & Dual-Mode AI Architecture

Follow these rules when building, modifying, or testing backend modules (`backend/app/`) and tests (`backend/tests/`) for **CampusTrace AI**:

## 1. Zero-Config Dual-Mode AI (`DualModeAIClient`)
- **Live Gemini Mode (`GEMINI_API_KEY` is non-empty):**
  - Use the official `google-genai` SDK (`google.genai.Client`).
  - Use `GEMINI_MODEL` from `.env`/settings (default `gemini-4-hydrogen`).
  - Require structured JSON output via `GenerateContentConfig(response_mime_type="application/json", response_schema=<PydanticModel>)`.
  - Support multimodal image + text inputs via Pillow-loaded/validated image data.
- **Deterministic Fallback Mode (`GEMINI_API_KEY` is empty or unset):**
  - Run **100% locally with zero network calls** so automated evaluators and `pytest` pass without external credentials.
  - Use **Pillow** for image metadata & visual heuristics (resolution, aspect ratio, EXIF presence check, dominant RGB color mapping).
  - Use regex PII redaction (university/personal emails, phone numbers, 8–10 digit student IDs, card numbers).
  - Use deterministic Jaccard/token overlap and feature matching for semantic similarity and ownership answer grading.

## 2. Privacy & Security Invariants
- Never expose `hidden_details` or unredacted PII (`reporter_contact`, raw student IDs, emails, phone numbers) in public `GET /api/items` or `GET /api/items/{item_id}` responses.
- Mask reporter contact details and strip private ownership clues from public Found item payloads.

## 3. Agent Traceability & Pipeline
- Implement the 4 modular autonomous agents under `backend/app/agents/`:
  1. `VisionProfilerAgent` (`vision_profiler.py`)
  2. `DetectiveMatcherAgent` (`detective_matcher.py`, `>= 70%` match threshold)
  3. `VerificationGatekeeperAgent` (`verification_gatekeeper.py`, 3 hidden-detail questions + semantic grading)
  4. `RecoveryCoordinatorAgent` (`recovery_coordinator.py`, nearest Campus Safe-Handoff Desk + 6-digit recovery PIN + case closure)
- Persist an `AgentTrace` record with `execution_mode` (`"gemini"` or `"deterministic_fallback"`) for every agent run.
