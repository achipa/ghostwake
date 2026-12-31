# W8 playtest record

**2026-12-22.** Automated verification passed. Human playtest pending (0 of 5 sessions run); no usability verdict yet.

## Automated results

| Gate | Result |
| --- | --- |
| `npm test` | Passed: 56 tests across 7 files on the final isolated run. |
| `npm run typecheck` | Passed. |
| `npm run build` | Passed: sim-core and production web bundle. |
| `npm run test:e2e` | Passed: 10 checks, Edge desktop (1280x900) and Edge touch emulation (390x844). |

- Opening loss at tick 18 leaves a capture echo but no current facts or orders after reset. In cycle 02, detour recon delivers the tick-8 Barnard b sighting at tick 11 and Hold Earth keeps planning open. Removing the upload is rejected. The same-cycle rewrite keeps the upload and stops the strike with a tick-12 raid; the timeline ends there.
- Failed short upload exposes only the tick-10 Scanner kill at Glass: no wake, sample, contact glyph or remembered yard on reset.
- The stay/move retries show the same Barnard b echo and the same inspected planning board, order availability and draft across ticks 0-18. A new upload shows a yard in the stay case and no contact at that depth in the move case; it does not disclose Ross 128 b.
- The unmodified app passes keyboard map selection and timeline scrubbing, pointer/touch map selection, SVG lane and glyph presence, map label size/containment/non-overlap, and horizontal overflow checks. Both screenshots are emitted as `production-board.png` under `test-results/`. These checks do not replace real-device or human legibility review.

**Observed issues:** The W6 Vitest browser fixture timed out during teardown in one run and missed the mobile signature-floor assertion during a Vite reload in another. A later isolated run passed; the W6 fixture was not changed. The board also showed several same-named “Inspect Upload” links for one lock at the delivery tick. The E2E test uses the link in Evidence; whether the repeated links confuse players is untested. No blocking gameplay defect reproduced in the W8 journeys.

## Reproduce

Use the existing [W7 dev app](http://127.0.0.1:5187/) and run `npm run test:e2e` from the workspace root. The config reuses port 5187 when it is serving and starts Vite only when needed. Edge is the default; for Playwright Chromium, run `npx playwright install chromium`, then set `$env:PLAYTEST_BROWSER = 'chromium'` in PowerShell. `PLAYTEST_URL` can point at another Vite dev server serving this working tree. Seeded tests substitute only the composition entry, mount the real app with a real session, and drive visible controls. The production smoke test and human protocol use the normal entry and reset entropy.

## Human protocol (pending)

1. Recruit five first-time players. Open the normal app in a fresh tab for each person. Say only: “Play this scenario on your own. You have 15 minutes. Please think aloud.” Do not show the automated route or suggest any controls, sites, or reset strategy.
2. Start the clock when the board appears. Record participant ID, device, elapsed time, attempts, Resolves per attempt, voluntary resets, first delivered yard sighting (time, cycle, site and sample tick), and the first meaningful pre-launch edit (time, cycle, order and result). Note rejected edits and what the player said the feedback meant. Stop at success, withdrawal or 15 minutes.
3. Ask afterward: “What changed between cycles? What could you no longer change, and why? What told you the strike had stopped?” For anyone who voluntarily reset after seeing a yard, note whether they rechecked it or raided it on faith, and ask why. Do not require an extra death or reset.
4. Count a pass only when the player holds, obtains delivered yard intel, and stops the strike with an earlier raid in that same attempt within 15 minutes, and can distinguish a nonbinding echo from current locked evidence. Proposed gate: at least 3 of 5. Report memorized-site wins and unexplained rejections separately; use those observations to decide whether to revise the fixture or feedback before adding content.