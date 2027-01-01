# Vertical Slice 0: First Contact

**Mission 1 — Dawn of Wormhole Travel.** Earth links directly to Proxima b, Barnard b, and Ross 128 b. At Tick 0 send ESS Beagle (Scanner Mk 1) to Proxima b and ESS Acadia (Scout Mk 1) to Barnard b. ESS Beagle sweeps passively on Tick 1, jumps back to Earth on Tick 2, and transmits locally on Tick 3. Before ESS Acadia's third stationary scan resolves on that same tick, the report locks the Scanner's path, pins the volatile vein to Barnard b, and identifies the unvisited Ross 128 b as the only crystal source. Proxima b is neutral. If ESS Acadia stays at Barnard b, its scan triggers a breach. Scrub back to Tick 0, redirect only ESS Acadia to Ross 128 b, let it scan and retrieve size L crystals on Ticks 1–2, then move it to Earth on Tick 3 and transmit locally on Tick 4. The upload completes at the Tick 5 cutoff. Reset clears the lock and lets the vein shift again.

**Mission 2 — First Contact.** Select it in the mission picker or use **Next mission** after stabilizing the wormhole. First Contact starts from its own map at Tick 0 with no carried fleet, orders, facts, or locks. Show **Control of Earth** and assign a survey of Barnard b or Ross 128 b; a one-round Scanner reading reaches size L, enough to see a Shipyard. Use `/?mission=first-contact` or `/?mission=dawn-of-wormhole-travel` to open either mission directly (`2` and `3` remain First Contact aliases).

**Intended first flight:** Brief the player to keep the Destroyer at Earth and send the Scanner away alone. At the ambush pause, rewind and try a rescue to learn why the recorded loss cannot be changed. Continue the flight to see the Dreadnought destroy the defender and take Earth. Reset before planning an escort.

**Using the timeline:** Numbers are map states; the grooves hold the orders between them. Ctrl-click ships (Command-click on Mac) or drag a selection box from empty space, then choose a common destination to queue their jumps together. Dropping a ship or fleet onto a valid destination queues the jumps and advances past the longest jump cooldown, if enabled. Resolve always plays the timeline visually from the start, showing ships moving, scans progressing, and ships crystallizing as evidence locks. In every mission, expect a pause on each frame with a new lock, even on the final frame. Press **Continue**, or rewind where allowed to plan while retaining the locks already shown. Previously locked evidence and events that create no lock replay without pausing.

**Playtest question:** can a first-time player use a delivered shipyard sighting to prevent a launch in the *same attempt*, and explain why rewinding did not erase the sighting? Winning by remembering a location across deaths is possible, but does not answer that question.

Read [the mechanics reference](MECHANICS.md) for the general rules. This plan describes the onboarding scenario, replay fixtures and gates. No research, multiplayer, desktop wrapper, general planner or backend is needed for this slice.

## The level to prove

The Y-map has four systems and three links: `Earth–Proxima b`, `Proxima b–Barnard b`, `Proxima b–Ross 128 b`. First Contact has **15 playable ticks** after setup at tick 0. Earth starts with a Scanner Mk 1, Destroyer Mk 1 and Ansible Hub. Neither mission gives the player a Shipyard or construction orders. In First Contact, Ansible range is zero hops: the Scanner must return to Earth to transmit.

All three AI variants begin with identical Interceptor pickets at both branches. The real Shipyard is at Barnard b in two variants (different transit timing) and Ross 128 b in the third. Contact combat resolves on arrival. A lone Scanner is destroyed before it can finish a scan or return. A Destroyer screens the Scanner and defeats the picket; ordinary combat does not attack a Shipyard. An explicit Raid is required to destroy the yard. The Dreadnought engages as soon as it launches, including at Proxima b on its way to Earth.

| Trace | Player-visible result | Why it matters |
| --- | --- | --- |
| Opening Resolve and reset | The solo Scanner dies at tick 2. If playback reaches tick 15, the strike destroys the Destroyer and takes Earth. The echo records the capture but no yard. | Teaches the threat without handing out coordinates. |
| Retry, first Resolve | Jump both ships to Proxima b at tick 1 and the same branch at tick 2. The Destroyer clears the picket. The Scanner surveys at tick 3, returns via Proxima b at 4 and Earth at 5, then uploads at 6. The Destroyer can return to Earth at 4 to stage the raid. | Rewind at the upload pause before the strike is shown; the upload stays locked. |
| Retry, second Resolve | Rewind within the same attempt. Preserve the escort, scan and upload, then take the Destroyer through Proxima b at tick 6 and to the sighted yard at 7. Raid at 8, before the tick-13 launch. | Destroying the real yard cancels construction and wins without erasing the evidence. |
| Unescorted counterexample | The picket kills the Scanner on arrival. Its route and death and the picket's presence at the collision are locked; entering one tick earlier or simultaneously to save it is rejected. | No branch-specific yard clue leaks from the kill. Reset to get the starting Scanner back; building a replacement is not possible. |
| Premature raid counterexample | After an upload is locked, trying to win before that upload completes is rejected. | A successful edit must preserve the entire report, not just reach the launch site. |

If the first branch is empty, there is time to scan the other branch and return for a second upload at tick 12. Rewind at that upload and raid on the same tick the Scanner transmits, just ahead of launch.

**Across attempts: remember the strategy, recheck the site.** On reset, keep the map, travel times and Dreadnought build duration unchanged. The opponent's new starting plan may use either launch site, including the old one. Do not alternate sites by rule: with two sites, a guaranteed switch gives away the answer. This is a reset choice, not a reroll on scrub or Resolve. Once a sighting is delivered in the current attempt, later Resolves must preserve the yard at the observed site and tick; it can still be destroyed afterward.

The paired retry fixtures branch from an attempt where the player observed Barnard b at tick 3, uploaded at Earth on tick 6, then lost Earth.

| Retry fixture | Hidden starting yard | What the player sees before fresh intel |
| --- | --- | --- |
| Same site | Barnard b | A faint marker at Barnard b: “Last cycle: yard sighted here, map 4.” No current yard lock. |
| Changed site | Ross 128 b | Exactly the same marker at Barnard b. Nothing marks Ross 128 b or announces a move. |

The opening defeat has no yard marker because the player never confirmed a site. A sample lost before upload cannot create one either. In both retry fixtures, only fresh evidence can confirm this cycle's location; the echo itself neither rules out a site nor blocks an order.

## Dispatch and ownership

Give each row to **one agent** with this plan, the mechanics reference, and the named upstream artifacts. Start only when the listed inputs are available. An owner writes its own tests and stays in its paths. If a rule or shared interface has to change, send the failing trace to its owner instead of inventing a local exception. A playtest owner approves changes to settled mechanics in the reference before dependent work proceeds.

| ID / agent | Depends on | Owned output | Handoff gate |
| --- | --- | --- | --- |
| W1 / Level designer | None | Tabletop scenario and expected replay fixtures under `fixtures/hidden-strike/` | A tick-by-tick, affordable death, hold and raid trace; specify exactly what each side learned. |
| W2 / Core contracts | W1 | Root npm workspace, package manifests, TypeScript/Vite/Vitest config, `packages/sim-core/src/model.ts`, public interfaces and redacted client fixture | Core and shell typecheck against separate truth and view types; fixture imports no hidden variant. Publish types and commands once. |
| W3 / Tick engine | W2 | `packages/sim-core/src/engine/` and its tests | One replay produces ordered snapshots and private events. Combat, scan timing and capacity pass boundary tests without UI or AI imports. |
| W4 / History and knowledge | W2 | `packages/sim-core/src/history/` and its tests | Synthetic event traces become deduplicated locks and faction views; two hidden worlds with the same evidence have identical previews. |
| W5 / Scenario and opponent | W2 | `packages/sim-core/src/levels/hidden-strike/` and its tests | Encode W1 data, symmetric pickets, AI variants, decision windows and terminal predicates; demonstrate pruning, a held Earth and a pre-launch victory. |
| W6 / Playable client | W2 | `packages/web-client/src/`, static assets and component checks | Playable map and orders driven entirely by the redacted fixture and a session interface; no engine reimplementation or authoritative snapshot access. |
| W7 / Session integration | W3, W4, W5, W6 | `packages/sim-core/src/session/`, `packages/web-client/src/main.tsx` (reserved), end-to-end replay fixtures | Wire Plan, Resolve and reset to real data. Reproduce W1's trace for each launch site, including two Resolves without resetting. |
| W8 / Verification and playtest | W7 | Browser tests under `tests/playtest/`, Playwright config, facilitated playtest record | Pass automated gates and report uncoached human results separately. A passing replay is not a successful human playtest. |

**Parallel work:** W1 then W2 are the contract gates. W3, W4, W5 and W6 can then run concurrently against the same fixtures and interfaces. W7 assembles their outputs; W8 evaluates the assembled game. W2 owns shared manifests/scripts even if a downstream agent requests a tooling change. W6 leaves the production entry point to W7. Deliver a focused change, the check run, its result, and any unresolved dependency at every handoff.

## Execution briefs

### W1. Prove the level before building it

Specify initial units and stable IDs, stat and price tables, Hub radius, scan and movement schedule, job durations, workforce per tick, and both yard sites. Decide fixture-level conventions once: range overlap, dwell on action ticks and raid target priority. Show both an intercepted upload and a successful one. For the hold, show the defender survives **and** that no scan or kill accidentally pins the later Dreadnought. If the trace fails on distance, budget, detection or time, retune data or extend the horizon; do not waive a lock. Hand off expected authoritative events separately from expected faction views.

### W2. Freeze the interfaces, not the implementations

Use pure TypeScript `sim-core` plus Vite/React/SVG `web-client`. Publish contracts for scenario, orders, tick events, faction knowledge, locks, echoes and session state. Agree on `resolveEpoch`, `projectForFaction`, `previewKnown`, `replaySatisfiesLocks` and the Plan/Resolve/reset session commands. Specify stable ordering, tick interval conventions and who consumes each result. The preview takes a faction view and draft, not a secret enemy plan. Set up root `dev`, `test`, `typecheck`, `build` and `test:e2e` commands; mocked client data must be explicitly redacted.

### W3. Resolve one epoch

Implement M2, M4, M5 and M6 as ordered, pure steps. Include materials and yard occupancy on every tick, progressive stationary dwell, one action per unit per tick plus stance, simultaneous fleet damage, yard destruction, and surviving uploads. Emit events, not UI explanations or directly updated player knowledge. Exercise armor cancellation, insufficient damage, equal and unequal surplus, stable tied IDs, a dead killer, destroyed yard just before completion, and carrier killed exactly on upload.

### W4. Preserve evidence without leaking truth

Implement M1-M3 over W2's event types. Distinguish direct facts from necessary deadlines and from disclosure. Validate proposed replays against the old ledger before accepting new facts. Return explanations based only on facts available to that viewer. Test harmless corridor crossings versus retroactive interruption, mixed positive and negative scan results, undisclosed buffers, a rescheduled affordable prerequisite, and a lost Hub after successful delivery. Reset keeps an echo outside the mechanical ledger.

### W5. Make the enemy fair and the objective decidable

Encode W1's variants as data; select deterministically from the attempt seed and the variants compatible with established evidence. An unfavorable battle is not grounds for pruning a variant. Verify that the authored hold trace has a legal raid alternative. Do not treat the authored search as exhaustive for freeform First Contact. Evaluate objectives on settled ticks, never from a preview.

Make the starting variant a reproducible attempt input. Test both retry fixtures from the same prior sighting without giving the selector the player's next orders. Within an attempt, keep the existing lock-compatible AI selection rule; do not call the reset selector again.

### W6. Make the edit understandable on screen

Build a single playable SVG map, timeline scrubber, per-unit route/stance/Transmit orders, production queue, resource readout, Resolve and reset. Use shape or line style as well as color for ghosts, locks, wake ceilings and echoes. Clicking a fact should select its tick and explain why an edit is blocked. Support mouse and keyboard. Make Reset explicit after a locked Scanner loss. Do not render enemy plans, untransmitted scans or hidden IDs in overlays, tooltips or accessible labels.

### W7. Run the same attempt twice

Connect replay, knowledge, AI selection, objective evaluation and shell through the session interface. On Resolve, select from lock-compatible variants, simulate, check existing facts, crystallize new ones, then project. Commit the result atomically. Check that a legal visible edit cannot reveal hidden state through different rejection messages or disabled controls. Cover both launch sites and the alternate transit timing, including the tutorial loss and a pre-launch win from the upload pause. The underlying scenario fixtures retain their production and hold cases. Repeating identical complete inputs must reproduce the same result.

### W8. Decide whether the mechanic works

Run `npm test`, `npm run typecheck`, `npm run build` and `npm run test:e2e`. In Playwright, drive the opening loss, clean retry, yard discovery, successful upload, hold, rewind, earlier raid and victory through visible controls. Verify that an unsuccessful upload reveals nothing beyond an independently disclosed kill. Also try scrubbing and authoring the same orders against indistinguishable hidden variants.

Run the paired retry fixtures through the same controls. Before fresh evidence, assert identical echoes, previews and available orders despite different hidden yards. After a successful scan and upload at Barnard b, expect a current yard sighting in the same-site case and no yard in that sample in the changed-site case. The latter must not reveal Ross 128 b directly. In the human playtest, separately note whether a player who retries after discovering a yard rechecks the remembered site or raids it on faith, and ask why. Do not require an extra death for the main pass gate.

Observe five first-time players without coaching. Record time, attempts, Resolves, first delivered yard sighting, whether the decisive raid was a same-attempt edit, and the player's explanation of what could not change. **Proposed pass gate:** at least three of five execute the same-attempt raid within 15 minutes and distinguish the memory echo from the binding sighting. If they win by memorizing the yard or cannot explain a rejected edit, report that separately and revise the fixture or feedback before adding content.