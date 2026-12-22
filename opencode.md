# OpenCode change log

This file records every change made to the BookEase project by OpenCode sessions.
It is the running change context/history; see `context.md` for the broader project
handoff snapshot.

## Conventions

- One entry per change, newest last.
- Each entry includes: date, title, what changed, why, files touched, verification,
  and follow-ups/notes.
- Keep secrets and environment values out of this file.

---

## 2026-12-22 — Create OpenCode change log

- **What changed:** Added `opencode.md` at the project root to track every change
  made to the project going forward.
- **Why:** User requested a running context of all changes OpenCode makes.
- **Files touched:** `opencode.md` (new).
- **Verification:** File created and reviewed.
- **Follow-ups / notes:** Untracked in Git at creation. Append a new entry for each
  subsequent change. `context.md` remains the high-level handoff snapshot.

## 2026-12-22 — Replace Lovable favicon with BookEase flower logo

- **What changed:** Replaced `public/favicon.ico` (previously the Lovable gradient
  heart) with a multi-size ICO (16/32/48) generated from the existing BookEase
  flower artwork in `public/bookease-meta-icon.png`. Added
  `public/favicon-16x16.png`, `public/favicon-32x32.png`, and
  `public/apple-touch-icon.png` (180x180). Updated `src/routes/__root.tsx` icon
  links to reference the PNG sizes and apple-touch icon.
- **Why:** User asked to remove the Lovable logo and reuse the existing BookEase
  branding (option A).
- **Files touched:** `public/favicon.ico`, `public/favicon-16x16.png` (new),
  `public/favicon-32x32.png` (new), `public/apple-touch-icon.png` (new),
  `src/routes/__root.tsx`.
- **Verification:** `npm test` — 29/29 pass; `npm run build` — pass. Generated icon
  images visually checked.
- **Follow-ups / notes:** In-app brand mark still uses the Lucide `Flower2` icon;
  not changed in this pass. Browsers may cache the old favicon until a hard
  refresh.
