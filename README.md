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

## Deploy to Vercel (Full-Stack Monorepo)

CampusTrace AI deploys as a single Vercel project (Vite static frontend in `frontend/dist` + FastAPI serverless function via `api/index.py` and `vercel.json`):

1. **Import Repository:** Connect this GitHub repo in the Vercel Dashboard (`Framework Preset: Other` — `vercel.json` handles `buildCommand`, `outputDirectory`, and `/api/*` + SPA rewrites automatically).
2. **Environment Variables (Optional):**
   - Leave `GEMINI_API_KEY` unset for zero-config deterministic fallback mode out of the box, or set `GEMINI_API_KEY` (and optional `GEMINI_MODEL=gemini-4-hydrogen`) in **Project Settings → Environment Variables** to enable live Gemini inference.
3. **Serverless Storage & Payload Limits:**
   - When `VERCEL=1` and `DATABASE_URL` is not overridden, SQLite and uploaded images automatically route to `/tmp/campustrace.db` and `/tmp/campustrace_uploads` (ephemeral across cold starts; set an external async `DATABASE_URL` for persistent storage).
   - Photo uploads are capped at **4 MB** (`4,194,304` bytes) to stay safely under Vercel's `4.5 MB` serverless payload limit.

## Engineering Quality & Verification Summary

- **Backend Quality & Tests (`25 passed, 0 warnings`):** Modular `backend/app/services/` (`pii_redactor.py`, `deterministic_engine.py`, `gemini_client.py`, `ai_client.py` facade), `NullPool` SQLite lifecycle, `pytest` with `asyncio_default_fixture_loop_scope = function`, and **Ruff** (`ruff.toml`, `C901` max-complexity `12`) passing with `0` errors.
- **Frontend Quality & Tests (`8 passed` across `5` Vitest files):** Modular hooks/components (`App.tsx` at `234` lines), **ESLint 9** (`typescript-eslint`, `react-hooks`, `jsx-a11y`) passing with `0` errors/warnings, `npx tsc --noEmit` (`0` errors), `vite build` (`0` errors), and `npm audit --omit=dev` (`0` vulnerabilities).
- **Security Hardening:** Pure ASGI `SecurityHeadersMiddleware` + Vercel `vercel.json` headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, scoped API vs SPA `Content-Security-Policy`, `Cache-Control: no-store, max-age=0`), `4 MB` upload cap, and `<untrusted_user_input>` prompt-injection delimiters.
- **WCAG 2.1 AA Accessibility:** Skip-to-content link (`#main-content`), visible `<h1>` hierarchy, `role="tablist"`/`role="tab"` keyboard navigation, modal `Tab`/`Shift+Tab` focus trap and focus restoration, `aria-invalid`/`aria-describedby` `role="alert"` errors, `aria-live="polite"` announcements, and `@media (prefers-reduced-motion: reduce)`.

## Running Tests & Build Checks

```bash
# Backend lint + unit & integration tests (zero-config mode, GEMINI_API_KEY unset)
ruff check backend/app backend/tests api
cd backend && pytest -v

# Frontend lint, typecheck, Vitest suite & production build
cd frontend
npm run lint
npx tsc --noEmit
npm run test
npm run build
```
