---
name: hackathon-repo-guardrails
description: Enforces the < 2 MB repository size budget, single main branch policy, zero-secret configuration, and .gitignore hygiene. Use before committing, creating files, or running CI checks.
---

# Hackathon Repository Guardrails

Follow these strict repository hygiene and hackathon rules for **CampusTrace AI — The Lost & Found Detective** before creating files, committing, or running CI checks:

## Rules

1. **Single Branch (`main` only)**
   - Stay on `main` only; never create feature, dev, or release branches.
   - Verify branch status with `git branch --show-current` when needed.

2. **Strict `< 2 MB` Repository Size Budget**
   - Keep total tracked git size strictly under `2,097,152` bytes (`< 2 MB`).
   - Never commit binary assets, sample photos/images, videos, ML weights, datasets, `.db` / `.sqlite*` files, `node_modules/`, `.venv/`, or `venv/`.
   - Use `lucide-react` tree-shaken SVG icons for UI icons rather than image assets.
   - Keep `backend/uploads/*` ignored while preserving `backend/uploads/.gitkeep`.

3. **Zero-Secret Configuration & `.gitignore` Hygiene**
   - Never commit `.env`, `.env.local`, or hardcoded API keys/credentials; only commit `.env.example`.
   - Ensure root `.gitignore` ignores `node_modules/`, `.venv/`, `venv/`, `__pycache__/`, `*.pyc`, `*.db`, `*.sqlite*`, `.env`, `dist/`, `build/`, and `backend/uploads/*` (with `!backend/uploads/.gitkeep`).
   - Keep all tests passing (`pytest` and `npm run build`) before finalizing any changes.
