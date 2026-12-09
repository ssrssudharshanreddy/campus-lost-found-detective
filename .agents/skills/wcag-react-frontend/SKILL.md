---
name: wcag-react-frontend
description: Builds WCAG 2.1 AA compliant React 18, TypeScript, Vite, and Tailwind CSS interfaces with accessible modals, keyboard navigation, and aria-live announcements. Use when creating or editing frontend components.
---

# WCAG 2.1 AA React & Tailwind Frontend

Follow these rules whenever creating or editing frontend components in `frontend/src/` for **CampusTrace AI**:

## 1. Landmarks & Skip Navigation
- Include a visible-on-focus skip-to-content link targeting `#main-content`.
- Use semantic `<header>`, `<nav>`, and `<main id="main-content">` landmarks with clear heading hierarchy (`h1` -> `h2` -> `h3`).

## 2. Contrast, Color & Focus Indicators
- Maintain WCAG 2.1 AA contrast (`>= 4.5:1` for normal text, `>= 3:1` for UI components): use high-contrast `slate-900` on `slate-50`/`white` surfaces and `indigo-700` (with white text) for primary actions.
- Render icon + text on all status badges (never rely on color alone to convey status or meaning).
- Apply explicit keyboard focus indicators (`focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2`) on every interactive element.

## 3. Accessible Modals, Tabs & Live Regions
- Modals and drawers must use `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, Escape-key dismissal, and clean focus management.
- View switchers must use `role="tablist"`, `role="tab"` (with `aria-selected`), and `role="tabpanel"`.
- Form inputs must have explicit `<label htmlFor>`, `aria-describedby` hints/errors, and `aria-invalid` on validation errors.
- Use an `aria-live="polite"` region to announce AI profiling completions, detective matches, verification results, and 6-digit PIN recovery updates.
