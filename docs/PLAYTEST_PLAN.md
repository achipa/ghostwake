# Vertical Slice 0: First Contact

**Playable tutorial:** Mission 1, **Survey Run**, takes Recon to Fork for a stationary scan round and back to Home to deliver the survey. The return chart reveals both Glass and Reed. Mission 2, **The Second Signal**, keeps the completed Fork report on the timeline and sends Recon to Glass for another survey. Mission 3, **First Contact**, requires size-1 scan coverage for detailed surveys and keeps the existing Home defense objective. It is also directly accessible at `/?mission=3` for focused playtests.

**Player-facing opening:** show **Control of Home** throughout the mission. Request a detailed **Scan System** at Fork, followed by delivery at the Home Hub. The assignment is useful work before first contact; it neither replaces the hidden strike nor ends the level. The opening loss below is the undefended baseline, not a forced cutscene. On the growing timeline, numbers select map states and orders sit on the grooves between them. Selecting an order does not move the map. Use map-based commands and pausable, disclosure-gated replay.

**Chart checkpoints:** The opening map only shows Home and Fork. Resolve a surviving return from Fork to chart Glass and Reed, then return to Plan to plot those jumps from the report map onward. Rewinding before the return must hide both systems and their links again. These chart reports are separate from the detailed surveys and do not change the victory or loss conditions.

**Campaign continuity:** Next Mission continues from the completed map. Earlier orders, charts and evidence remain on the timeline and cannot be changed. A retry restarts the current mission from that checkpoint. A starting Interceptor is stationed at Home; First Contact's strike clock starts when that mission begins.

**Playtest question:** can a first-time player use a delivered shipyard sighting to prevent a launch in the *same attempt*, and explain why rewinding did not erase the sighting? Winning by remembering a location across deaths is possible, but does not answer that question.

Read [the mechanics reference](MECHANICS.md) before taking a workload. It owns the rules; this plan owns scope, assignments, fixtures and gates. This is a plan for a fresh npm workspace at the repository root, not a description of code already present. No campaign, research, multiplayer, desktop wrapper, general planner or backend in this slice.

## The level to prove

Start with six systems: `Home-Fork`, `Fork-Glass`, `Fork-Reed`, `Glass-Anvil`, `Reed-Loom`. Both ends are plausible launch sites. Give the player a home Hub, Shipyard and recon ship; allow Interceptor and forward Hub construction. Start with three AI variants: a launch from each far site, plus a different escort or scout route. Use tick 0 for setup and **18 playable ticks** as an initial horizon. All numbers below are targets for fixture design, not validated balance.

| Trace | Player-visible result | Why it matters |
| --- | --- | --- |
| Opening Resolve and reset | An unopposed strike takes Home. The echo remembers the attacker, place and tick; it does not mark the yard on the map. | Teaches the threat without handing out coordinates or a mechanical lock. |
| Retry, first Resolve | Observe the yard around tick 8, upload around 10, survive at Home around 18. No delivered observation or credited kill requires the finished Dreadnought. | Produces a nonterminal timeline with actionable intel. Do not show the hidden ship in a siege animation just to explain the hold. |
| Retry, second Resolve | Keep the observation and delivery. Move the raid to around tick 12, before launch around 15. The actual yard dies; the strike never launches. | The central playtest: the player changed history while keeping the evidence true. |
| Counterexamples | Raid before the sighting: rejected. Destroy a decoy: no victory. Lock the finished ship: cannot erase its necessary launch. Destroy it directly: victory. | Separates the actual rules from a scripted victory button. |

**Across attempts: remember the strategy, recheck the site.** On reset, keep the map, travel times and Dreadnought build duration unchanged. The opponent's new starting plan may use either launch site, including the old one. Do not alternate sites by rule: with two sites, a guaranteed switch gives away the answer. This is a reset choice, not a reroll on scrub or Resolve. Once a sighting is delivered in the current attempt, later Resolves must preserve the yard at the observed site and tick; it can still be destroyed afterward.

For W1, branch a separate fixture from an attempt where the player **delivered** an Anvil sighting at tick 8, then lost Home. Keep the opening defeat and the main hold-and-raid trace above unchanged.

| Retry fixture | Hidden starting yard | What the player sees before fresh intel |
| --- | --- | --- |
| Same site | Anvil | A faint marker at Anvil: “Last cycle: yard sighted here, tick 8.” No current yard lock. |
| Changed site | Loom | Exactly the same marker at Anvil. Nothing marks Loom or announces a move. |

The opening defeat has no yard marker because the player never confirmed a site. A sample lost before upload cannot create one either. In both retry fixtures, only fresh evidence can confirm this cycle's location; the echo itself neither rules out a site nor blocks an order.

## Dispatch and ownership

Give each row to **one agent** with this plan, the mechanics reference, and the named upstream artifacts. Start only when the listed inputs are available. An owner writes its own tests and stays in its paths. If a rule or shared interface has to change, send the failing trace to its owner instead of inventing a local exception. A playtest owner approves changes to settled mechanics in the reference before dependent work proceeds.

| ID / agent | Depends on | Owned output | Handoff gate |
| --- | --- | --- | --- |
| W1 / Level designer | None | Tabletop scenario and expected replay fixtures under `fixtures/hidden-strike/` | A tick-by-tick, affordable death, hold and raid trace; specify exactly what each side learned. |
| W2 / Core contracts | W1 | Root npm workspace, package manifests, TypeScript/Vite/Vitest config, `packages/sim-core/src/model.ts`, public interfaces and redacted client fixture | Core and shell typecheck against separate truth and view types; fixture imports no hidden variant. Publish types and commands once. |
| W3 / Tick engine | W2 | `packages/sim-core/src/engine/` and its tests | One replay produces ordered snapshots and private events. Combat, scan timing and capacity pass boundary tests without UI or AI imports. |
| W4 / History and knowledge | W2 | `packages/sim-core/src/history/` and its tests | Synthetic event traces become deduplicated locks and faction views; two hidden worlds with the same evidence have identical previews. |
| W5 / Scenario and opponent | W2 | `packages/sim-core/src/levels/hidden-strike/` and its tests | Encode W1 data, AI variants, decision windows and terminal predicates; demonstrate pruning, decoy, contested home and joint-choice lockout on fixtures. |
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

Encode W1's variants as data; select deterministically against the AI's previously disclosed knowledge. An unfavorable battle is not grounds for pruning a variant. Enumerate the authored recon, deployment and build alternatives, including coupled rescheduling. Show a case where every ship was seen but a later deployment is still legal, and a genuinely locked case where only no-op edits remain. Score objectives at the settled tick, never from a preview or by counting destroyed yards indiscriminately.

Make the starting variant a reproducible attempt input. Test both retry fixtures from the same prior sighting without giving the selector the player's next orders. Within an attempt, keep the existing lock-compatible AI selection rule; do not call the reset selector again.

### W6. Make the edit understandable on screen

Build a single playable SVG map, timeline scrubber, per-unit route/stance/Transmit orders, production queue, resource readout, Resolve and reset. Use shape or line style as well as color for ghosts, locks, wake ceilings and echoes. Clicking a fact should select its tick and explain why an edit is blocked. Support mouse and keyboard. After the first loss, one hint suffices: **“That ship took longer to build than to fly here.”** Do not render enemy plans, untransmitted scans or hidden IDs in overlays, tooltips or accessible labels.

### W7. Run the same attempt twice

Connect replay, knowledge, AI selection, objective evaluation and shell through the session interface. On Resolve, select from lock-compatible variants, simulate, check existing facts, crystallize new ones, then project. Commit the result atomically. Check that a legal visible edit cannot reveal hidden state through different rejection messages or disabled controls; an impossible authored state is a fixture failure, not player intel. Record golden replays for both launch sites and the escort variant, including a held home, a pre-launch win and a direct-kill win. Repeating identical complete inputs must reproduce the same result.

### W8. Decide whether the mechanic works

Run `npm test`, `npm run typecheck`, `npm run build` and `npm run test:e2e`. In Playwright, drive the opening loss, clean retry, yard discovery, successful upload, hold, rewind, earlier raid and victory through visible controls. Verify that an unsuccessful upload reveals nothing beyond an independently disclosed kill. Also try scrubbing and authoring the same orders against indistinguishable hidden variants.

Run the paired retry fixtures through the same controls. Before fresh evidence, assert identical echoes, previews and available orders despite different hidden yards. After a successful scan and upload at Anvil, expect a current yard sighting in the same-site case and no yard in that sample in the changed-site case. The latter must not reveal Loom directly. In the human playtest, separately note whether a player who retries after discovering a yard rechecks the remembered site or raids it on faith, and ask why. Do not require an extra death for the main pass gate.

Observe five first-time players without coaching. Record time, attempts, Resolves, first delivered yard sighting, whether the decisive raid was a same-attempt edit, and the player's explanation of what could not change. **Proposed pass gate:** at least three of five execute the same-attempt raid within 15 minutes and distinguish the memory echo from the binding sighting. If they win by memorizing the yard or cannot explain a rejected edit, report that separately and revise the fixture or feedback before adding content.