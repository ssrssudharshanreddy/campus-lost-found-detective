# AGENTS.md — CampusTrace AI Working Rules

This repository implements **CampusTrace AI — The Lost & Found Detective** (Campus Life vertical). All agents and contributors must follow these rules:

## Non-Negotiable Repository Guardrails
1. **Single Branch Policy (`main` only):** Work directly on `main`. Do not create feature, dev, or release branches.
2. **Strict `< 2 MB` Tracked Repo Budget:** Total tracked git size must remain strictly under `2,097,152` bytes (`2 MB`). Never commit binaries, images, videos, ML weights, `.db`/`.sqlite*` files, `node_modules/`, `.venv/`, or `venv/`. Keep `backend/uploads/*` ignored with only `backend/uploads/.gitkeep` tracked.
3. **Zero-Secret Configuration:** Never commit `.env`, `.env.local`, or hardcoded credentials/API keys. Document environment variables in `.env.example` only.
4. **`.gitignore` Hygiene:** Keep `.gitignore` intact so dependencies, caches, databases, uploads, `.env` files, and third-party `.agents/skills/*` remain untracked (only `hackathon-repo-guardrails`, `fastapi-dual-mode-ai`, and `wcag-react-frontend` are tracked under `.agents/skills/`).
5. **Pre-Completion Verification:** Ensure backend `pytest` (with `GEMINI_API_KEY` unset) and frontend `npx tsc --noEmit` + `npm run build` pass before finishing.

## Architecture & Quality Standards
- **Backend (`backend/app/`):** FastAPI + async SQLAlchemy/SQLite with `DualModeAIClient` (live `google-genai` when `GEMINI_API_KEY` is set; 100% local Pillow + regex + deterministic scoring fallback when unset). Never expose `hidden_details` or unredacted PII in public item endpoints.
- **Frontend (`frontend/src/`):** React 18, TypeScript, Vite, Tailwind CSS, and `lucide-react` icons meeting WCAG 2.1 AA accessibility (landmarks, skip link, keyboard focus rings, accessible dialogs/tabs, and `aria-live` announcements).
