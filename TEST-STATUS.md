# Test status

"Written" = the test exists in the repo. "Executed" = it was actually run, and where. Updated at the end of the build.

## Executed in the Claude sandbox (no npm registry access)

The sandbox has Node 22, TypeScript 6.0.3, Zod 3.25.76, React and ReactDOM 19.2, tsx and esbuild. It does **not** have Vitest, Vite,
React Testing Library, jsdom, Playwright, react-router, Recharts, lucide-react or @types/react. What that means for each result:

| Check | Result | Caveat |
|---|---|---|
| `tsc --noEmit` (strict) over `src/` and `tests/` | clean | Domain, storage and state code is checked against real types. UI code is checked against **loose stand-in type stubs** for React/router/charts/icons, so it proves internal consistency, not agreement with the real library types. |
| Unit tests: 10 files, 155 tests | **155 passed, 0 failed** | Run through a small stand-in for Vitest's `describe/it/expect`, not Vitest itself. |
| Server-render smoke test, 106 checks | **106 passed** | Real React renders every page, gate screen and dialog against realistic data (all four sections, archived/deleted/orphan items, a failing store). Router, charts and icons were stubs. It cannot test clicks, effects, focus, CSS or layout. |
| `python3 scripts/verify-syllabus.py` | all checks passed | 4 sections / 48 topics / 722 subtopics, re-extracted from the docx. |

Unit tests per file: syllabus 11, dates 4, format 6, viz 2, progress 15, tree 15, actions 25, selectors 26, backup 27, storage 24.

Mutation checks (deliberately broken code was caught, then reverted): zero points accepted, entries on archived items, sum instead of mean
for aggregate bars, skipped storage read-back, archived topics shown in a section, impossible dates accepted.

## Written but NOT executed anywhere

| Tests | Count | Needs |
|---|---|---|
| `src/components/app.test.tsx`, `ProgressBar.test.tsx` (React Testing Library, jsdom) | 18 | `npm ci && npm test` |
| `e2e/tracker.spec.ts` (Playwright; desktop and mobile Chrome, run against the production build) | 8 tests x 2 projects | `npx playwright install chromium && npm run test:e2e` |
| `.github/workflows/deploy.yml` | n/a | push to GitHub |

## Not verified at all

* `package.json` dependency versions are estimates (could not be resolved offline). Expect to adjust one or two.
* Real-browser behaviour: localStorage quota, Safari clearing site data, focus handling in dialogs, mobile layout, the CSS itself, chart rendering.
* Actual GitHub Pages deployment.

Hand-testing steps for all 12 acceptance criteria are in `docs/MANUAL-CHECKLIST.md`.
