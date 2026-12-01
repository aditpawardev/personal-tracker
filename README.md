# Placement Tracker

A personal tracker for placement preparation: **Aptitude**, **DSA / LeetCode**, **General Knowledge & Technical Knowledge**, and **Technical & Interview Prep**
(4 sections, 48 main topics, 722 subtopics, taken exactly from your documents).

* Every subtopic has a **+** button (custom points, optional note, editable date/time, optional Easy/Medium/Hard tag on DSA) and a **✓** button (one session, +1, with Undo).
* Points are **cumulative and unlimited**. Bars grow along a curve that never reaches the end; the real number is always shown. Points mean *study activity*, not mastery.
* Archive instead of delete (everything is kept and recoverable). Permanent deletion is a separate, confirmed action that shows what will be lost.
* Search, priority filter (your own High/Medium/Low, unset by default), sort by most/least studied, expand/collapse all, custom topics and subtopics, rename.
* Analytics: points by section (doughnut + bar), activity over time, most studied, least recently studied, recent activity.
* JSON export / import (replace or merge, with validation and a preview), safety snapshots, reset with confirmation.

## Privacy: where your data lives

Everything you record is stored in **your browser's localStorage on this device**. The site is static: there is no server, no account, no analytics and no network
request to any other site. Your progress is never part of the code you publish.

* It **does not sync between devices or browsers.** Use Export and Import to move or back it up.
* Browsers can clear site data (clearing browsing data, storage pressure, long inactivity in Safari). The app asks the browser to treat storage as persistent,
  but that is a request, **not a guarantee**. Export a backup regularly; the app reminds you after 14 days.
* Storage failures (full, blocked, private mode) are shown in a red banner. A change that could not be saved is never silently dropped.

## Run locally

```bash
npm ci
npm run dev          # http://localhost:5173
npm run typecheck
npm test             # unit + component tests (Vitest)
npm run test:e2e     # browser tests (Playwright; first run: npx playwright install chromium)
```

## Deploy to GitHub Pages

1. Create a GitHub repository (on a free account it must be **public** for Pages; your progress is not in it either way) and push this folder to the `main` branch.
2. In the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push to `main`. The workflow (`.github/workflows/deploy.yml`) type-checks, runs the tests, builds, and deploys. The site appears at
   `https://<your-username>.github.io/<repository-name>/`.
4. Open the site in each browser you use. Each browser keeps its own data. Updating the site never touches it.

Before you publish, read this once:

* `src/data/syllabus.json` (and `reports/syllabus-outline.md`) contain a note from your document that names two of your projects. Edit or delete it if you do not want that public.
* `.gitignore` already excludes `placement-tracker-backup-*.json`, `*.backup.json` and `sources/*.docx`. Never commit an exported backup.
* Your data belongs to the *origin* `<username>.github.io`. Renaming the repository does not affect it. Changing your GitHub username or adding a custom domain starts with empty storage, so export first.

## How the code is organised

```
src/data/       syllabus.json (frozen) and syllabus.ids.json (every id ever released; ids may be added, never removed or renamed)
src/domain/     pure logic: types, progress maths, tree, actions, selectors, schema (Zod), migrations, backup/import/merge
src/storage/    localStorage adapter: failures are returned, never swallowed; snapshots; backup reminder
src/state/      store (connects UI, domain and storage), UI preferences
src/components/ reusable pieces: progress bar, topic accordion, subtopic row, dialogs, menus
src/pages/      Home, Section (one page for all four sections), Analytics, Settings
scripts/        generate-syllabus.py and verify-syllabus.py (rebuild / re-check the syllabus from the source documents)
```

Changing stored data shapes? Bump `SCHEMA_VERSION`, add a function to `src/domain/migrations.ts`, and add a test with a fixture of the old shape.
