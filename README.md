# CampusTrace AI — The Lost & Found Detective

**CampusTrace AI** is an AI-powered Campus Life lost-and-found platform that turns lost/found reports and item photos into privacy-preserving matches, ownership verifications, and staffed safe-handoff recoveries across campus.

## Autonomous 4-Agent Pipeline

1. **`VisionProfilerAgent`** (`backend/app/agents/vision_profiler.py`) — Extracts structured attributes (`category`, `brand`, colors, distinguishing features) from photos and descriptions, normalizes free-text locations into 9 canonical Campus Zones, redacts PII (emails, phone numbers, student IDs, card numbers), and isolates private `hidden_details` on found items.
2. **`DetectiveMatcherAgent`** (`backend/app/agents/detective_matcher.py`) — Evaluates opposite-type open items using weighted scoring (**35%** spatial-temporal proximity, **35%** visual traits, **30%** semantic overlap) and surfaces candidate matches at `>= 70%`.
3. **`VerificationGatekeeperAgent`** (`backend/app/agents/verification_gatekeeper.py`) — Generates 3 hidden-detail challenge questions without revealing answers and evaluates claimant responses (`>= 70%` confidence and `>= 2/3` clues matched, max 3 attempts).
4. **`RecoveryCoordinatorAgent`** (`backend/app/agents/recovery_coordinator.py`) — Assigns the nearest staffed Campus Safe-Handoff Desk, issues a cryptographic 6-digit recovery PIN, and closes cases upon desk PIN confirmation with full `AgentTrace` audit logs.

## Dual-Mode AI (Zero-Config + Optional Gemini)

- **Zero-Config Deterministic Fallback (Default):** When `GEMINI_API_KEY` is unset or blank, `DualModeAIClient` runs 100% locally with zero network calls—combining Pillow image inspection (dimensions, aspect ratio, EXIF check, dominant RGB color mapping), regex PII redaction, and deterministic token/feature overlap scoring.
- **Live Gemini Mode (Optional):** Set `GEMINI_API_KEY` in `.env` to enable multimodal structured JSON outputs via the `google-genai` SDK (`GEMINI_MODEL=gemini-4-hydrogen` by default).

## Local Setup & Running

### 1. Environment Variables
```bash
cp .env.example .env
# Leave GEMINI_API_KEY blank for zero-config fallback mode, or set a key for live Gemini mode.
```

### 2. Start Backend (FastAPI + Async SQLite)
```bash
cd backend
python -m venv .venv
# Linux/macOS: source .venv/bin/activate
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000
```
On first startup (`AUTO_SEED=True`), CampusTrace AI populates realistic campus demo pairs and matches automatically. Interactive API docs are available at `http://127.0.0.1:8000/docs`.

### 3. Start Frontend (React 18 + TypeScript + Vite + Tailwind CSS)
```bash
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```
Open `http://127.0.0.1:5173` (or `http://localhost:5173`). Vite proxies `/api/*` requests directly to FastAPI on port `8000`.

## Demo Walkthrough
1. **Browse & Filter:** Inspect auto-seeded Campus Life cases on the **Case Board** (`GET /api/items` omits private `hidden_details` and masks contact info).
2. **Report & Redact:** Click **Report Lost / Found Item**, include a sample email/phone and a free-text campus location (for example, `SciLib 2nd floor`), and submit to see automatic PII redaction and Campus Zone normalization.
3. **Inspect Detective Match:** Open **Detective Matches** to review the 35% / 35% / 30% score breakdown and detective rationale.
4. **Verify Ownership & Recover:** Complete the 3-question **Verification Gatekeeper** challenge to receive a nearest Safe-Handoff Desk assignment and 6-digit Recovery PIN, then confirm the PIN in **Safe-Handoff Desks & PINs** to mark the case `recovered`.

## Running Tests & Build Checks

```bash
# Backend unit & integration tests (zero-config mode, GEMINI_API_KEY unset)
cd backend
pytest -v

# Frontend TypeScript check & production build
cd frontend
npx tsc --noEmit
npm run build
```
