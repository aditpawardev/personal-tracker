# Manual acceptance checklist

Nothing below has been run by the author in a real browser. Work through it once on desktop and once on your phone, and tell me what fails.
"Automated" shows which written tests are meant to cover the same behaviour (they must pass first: `npm test` and `npm run test:e2e`).

| # | Acceptance criterion | How to check by hand | Automated coverage |
|---|---|---|---|
| 1 | Every supplied topic and subtopic is present | Home → each section. Counts shown in the top bar once you tick everything are not needed: run `npm test` (syllabus test checks 4 / 48 / 722 and every topic's count) | tests/syllabus.test.ts, `npm run syllabus:verify` |
| 2 | Every main topic expands and collapses | Open each section; click a topic name; try Expand all / Collapse all | app.test.tsx, e2e |
| 3 | Unlimited progress entries | On one subtopic press ✓ 30 times, then + with 5, 500 and 1000000 points. Totals keep increasing; the bar stops short of full width | actions.test.ts, tree.test.ts |
| 4 | Progress bars update immediately | Press ✓: the bar, points, entry count and top-bar total change at once | app.test.tsx |
| 5 | Progress remains after refreshing | Add entries, reload, close and reopen the tab | app.test.tsx, e2e |
| 6 | Charts reflect real progress | Progress page: values match what you recorded; add an entry and watch every chart change | selectors.test.ts, e2e |
| 7 | Edit and delete study entries | History button → edit points/date/note; delete (then Undo) | app.test.tsx, e2e |
| 8 | Add custom topics | Any section → Add topic; ⋮ → Add subtopic; track progress on it | actions.test.ts, app.test.tsx |
| 9 | JSON backup and restoration work | Settings → Export; make a change; Import with Replace, then with Merge; try a corrupted file | backup.test.ts, app.test.tsx, e2e |
| 10 | GitHub Pages deployment works | Follow README → Deploy; open the public URL; hard-refresh on /#/analytics | deploy.yml (CI) |
| 11 | Works on mobile and desktop | Phone: drawer menu, tap targets, no sideways scrolling, dialogs usable with the keyboard open | e2e (mobile project) |
| 12 | Personal progress is not in the public repo | Open the repository on GitHub: no progress or backup JSON files; `git log` shows none | .gitignore, e2e (no external requests) |

Also try by hand: dark mode; offline reload (the page loads from cache only if your browser cached it, otherwise it needs the network once);
filling the browser's storage (the red banner must appear); private-browsing window (the "storage unavailable" screen must appear);
two tabs open at once; changing the progress-bar settings; archiving then permanently deleting a topic and checking the confirmation numbers;
Reset (typing RESET required) and the "Export backup first" button in each destructive dialog.
