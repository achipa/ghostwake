# Ghostwake: mechanics reference

**The promise:** a player can change what happened, but not what another faction can prove happened. A recorded sighting of a shipyard is a reason to attack it *after the sighting*, not a guarantee that it ever finishes its ship.

This is the rules reference for [Stop the Hidden Strike](PLAYTEST_PLAN.md). The [original analysis](../Ghostwake%204X%20Mechanics%20Analysis/Ghostwake4XMechanicsAnalysis.html) explains the design risks; [the discussion](../discussion.txt) records the alternatives. Use this reference when those sources differ. Rules below are settled unless marked **slice default** (a proposed implementation convention) or **later** (do not implement yet). Timing, costs, map layout and AI scripts belong to the level, not the general rules.

## Ruleset 2 migration

## Permanent map and command invariants

- A scenario graph is invalid if any system has more than 4 neighbors. The `<= 4` degree cap is a map-authoring and validation rule, not a mission exception.
- Shared starmap layout keeps Earth at the map center and allows at most one straight wormhole-lane crossing. Layout is derived from graph data, not mission identity; scenario art does not choose planet positions.
- Wormhole lanes use smooth renderer-level quadratic routing around nearby planet disks. Planet art is 70% of the original visual size, while ship glyphs and sprites are 120%, for every mission and renderer.
- The star-chart edge frame and timeline label are fixed overlay chrome, unaffected by map zoom or pan.
- Map wheel input zooms the viewport and right-button drag pans it. Wheel input over the mission brief scrolls its content, while wheel input over the timeline changes the displayed time tick.
- Every Mk1 Ansible Hub has `receptionRadius: 0`. `Transmit` requires the carrier and Hub to occupy the same system during planning and resolution.
- Existing missions use `DEPLOY_COLONY`, a shared command available only to a Size-3 Utility Tender at an uncolonized non-Home system. It consumes the Tender and creates an On-World Mk1 Habitat carrying the Tender's exact Workforce, defaulting to 3. Future colony scenarios use the [shared colony ruleset](ghostwake_ruleset_buildings.md), including orbital founding and Habitat restoration.
- A Ghost deployment remains editable on scrub. Once a scan delivery, collision, destruction, or downstream locked action causally observes it, normal history-lock rules apply.

## Monster timing

- Predator AI resolves monsters in persistent ID order `monster-1` through `monster-3`. A monster moves only when its drive is ready and reacts only to a non-monster jump into or out of an adjacent system on the previous tick.
- Predator movement excludes adjacent non-Earth systems occupied by another monster, including one moved earlier in the same ordered pass. Equal choices use the alphabetically lowest system ID; no qualifying target means idle.
- From `convergenceTick` onward, ready monsters advance one shortest-path hop toward `earth`, again using the alphabetically lowest next system. Non-Earth systems remain exclusive; `earth` permits stacking.
- A monster arriving on tick `t` is available to a waiting scanner on `t`, but its attack begins on `t+1`. Higher-initiative escape orders on `t+1` execute before that attack.
- Monster combat damage persists against a target's HP in Missions 2 and 3; each volley deals `max(1, Attack - Armor)`.

The [ship](ghostwake_ruleset_ships.md), [building](ghostwake_ruleset_buildings.md), and [technology/economy](ghostwake_ruleset_tech_economy.md) specifications describe the full rules. The Vertical Slice 0 fixtures use one jump per tick, passive dwell scanning, and pooled combat without minimum-one damage so the onboarding traces stay reproducible.

### Tutorial behavior to review

- **Scanner movement is unchanged:** the Mk1 Scanner still has cooldown 0, so tutorial trips still allow one adjacent jump per tick.
- **Passive scanning changes how surveys are taught:** ships scan automatically on stationary rounds. The ship menu's target-size shortcuts move the timeline to the projected scan depth without adding any orders. A friendly Ansible hub provides local size-1 coverage immediately.
- **Waiting can reveal more:** an uncommanded stationary round still buffers a sample. The Scanner first reaches size L, which is enough to detect a Shipyard.
- **Large ships use the authored cadence:** the Dreadnought normally has drive recharge, but First Contact uses the scenario's one-jump-per-tick cadence.
- **The tutorial has no player production.** Its underlying Hidden Strike test scenario exercises per-tick workforce with Destroyer and forward Ansible Hub builds, without permanent crew costs.

The compatibility switches are scenario data (`passiveScanning`, `movementCooldowns`, and `minimumVolleyDamage`), not alternate random branches. Removing them exercises the new engine defaults; keeping them is the documented tutorial/fixture exception.

## M1. Three different ways to move through time

| Operation | What happens | What persists |
| --- | --- | --- |
| Plan and scrub | Inspect any tick, edit unlocked orders, preview own actions against known facts. Moving the slider is not taking a turn. | Existing facts; no new sightings, casualties, candidate pruning or locks. |
| Resolve and crystallize | Simulate the same bounded epoch from setup, with both factions' orders. Publish only eligible facts. Return to Plan unless terminal. | All earlier locks plus new ones. Unobserved events in the simulated future are not commitments. |
| Reset the attempt | After defeat, or on a voluntary restart, restore the level's initial state, orders and AI candidate pool. | Player knowledge only. A memory echo may show a previously disclosed fact, but never constrains the new attempt or discloses anything new. |

There is no advancing freeze line, real-time pressure or budget of Resolves. A repeated Resolve with the same complete inputs is deterministic; an uneventful Resolve is not defeat. Observation, combat and production rules apply equally to player and AI.

Resolve always starts visual playback from the opening tick, even when resolving from a later planning position. Show moves, scan progress, and new evidence in order, with ships crystallizing when their history locks. In every mission, playback pauses on any frame that reveals a new lock, including the final frame. Locks revealed together share one pause. Press **Continue** to resume playback or finish the resolve. Replaying an existing lock or showing an event that creates no lock does not pause playback. Show the outcome after playback reaches it, rather than jumping directly to the final map.

## M2. Scans, uploads and information

- **Exploration and fog of war:** An explored system shows its incident jump links and neighboring destinations. Uncharted destinations appear as markers until charted or occupied by a friendly asset. Dawn of Wormhole Travel starts with only Earth charted. We Are Not Alone and Welcome to the Neighborhood start with Earth, Proxima b, Barnard b, and Ross 128 b charted. First Contact begins with Earth and Proxima b explored, so both branches appear on its opening chart. It does not import any charts or history from Dawn of Wormhole Travel.
- **Transmitted scans:** A successful transmission charts the systems in its delivered scan samples starting on the delivery tick. The chart uses the existing delivery disclosure and does not create a separate history lock.
- **Show all:** The title-bar toggle is off by default. It displays the full map without uncharted markers and shows live or projected opposing forces for debugging without granting access to uncharted routes, disclosing intel, or creating history locks.
- **Finalized events log:** Locked events stay in the log across resolves and rewinds within the same attempt. New entries appear only when playback discloses them; resetting or switching missions starts a fresh log.
- **Dawn of Wormhole Travel:** Earth and its three neighboring exoplanets are visible from the start. ESS Beagle (Scanner Mk 1)'s first transmitted sweep makes ESS Acadia (Scout Mk 1)'s destination volatile when it differs from the Scanner's surveyed world. The remaining world holds the stabilizing crystals. When the Scout has no destination or shares the Scanner's surveyed world, the attempt seed chooses which of the two remaining worlds is volatile. The Scanner's report leaves the Scout free to rewind. ESS Acadia collects crystals when its scan reaches size L at the safe site, jumps back to Earth on Tick 3, and transmits its scan locally on Tick 4. The upload completes at the Tick 5 cutoff. Leaving breaks dwell; resetting removes the pin.
- Each asset has a signature from 1 (smallest) to 4. Detection depends on the observer's continuous dwell in one system. Smaller signatures take longer; dedicated Scanners scan faster. Leaving resets dwell. Survey detections are not themselves attack orders.
- **Slice signatures:** Scout 1; Scanner, Interceptor and Destroyer 2; Shipyard and Ansible Hub 3; Dreadnought 4. A stationary Scanner detects size L (3) or greater in one round. The size shortcuts jump the timeline to the projected coverage without scheduling orders.
- **Passing contacts:** All ships move before sensors sample. Use the scanning ship's uninterrupted dwell, not the visiting ship's time in the system. Deeper scans never recover earlier missed traffic. Move and Transmit break dwell; stationary waiting continues passive dwell.
- Samples go into the carrier's private buffer. The owning *player* does not see them by scrubbing, selection, route validation, combat animation or a conditional order. Within Resolve the ship can use its own detection to engage. No conditional Transmit in this slice.
- Transmit is a planned full-tick action. A surviving ship uploads its buffered samples through a functioning Hub within range; no docking or relay chain. A ship destroyed first loses the buffer. Destroying a Hub later cannot recall a delivered message.
- Each ship can transmit once per tick, and each Ansible can receive one upload per tick. A delivered transmission locks both the transmitting ship and the receiving Ansible at that tick. Utility ships always show a highlighted Transmit button, disabled when no upload is available.
- Both missions use a zero-hop Earth Hub: the transmitting ship must return to Earth. In Dawn of Wormhole Travel, ESS Beagle (Scanner Mk 1) can transmit on Tick 3; that report takes effect before ESS Acadia (Scout Mk 1)'s third scan tick resolves.
- A delivered sample fixes the observed set at that system, tick and depth. If the minimum detectable size was 3, no **additional** size-3 or size-4 enemy can be inserted, even if the sample already contained a yard. A size-2 ship is still legal. An empty sample is not proof of emptiness on earlier or later ticks.

## M3. What a lock actually fixes

| Cause | What a later replay must reproduce | What it does not imply |
| --- | --- | --- |
| Returned route chart | The same ship's first scan at the charted system on that trip and its surviving return to Earth, on the recorded rounds. | Only that system's adjacent links and destinations are revealed. The chart does not fix unrelated orders or reveal any forces, and resets with the attempt. |
| Delivered observation | Observed identities, classes and positions at the sampled ticks; their signature constraints; carrier's outbound and return path through the upload, including survival; the receiving Hub functioning at delivery. | The corridor is not an exclusion zone. Other ships may cross without invalidating the event. Opponent sees the wake and transmission endpoint, not the private buffer or the Hub's exact location just because it was used. The Hub may be *anywhere within* range from the opponent's perspective, not necessarily on the perimeter. |
| Destruction (Option B) | Exact credited killer, victim, place, tick and outcome, without needing a relay. First Contact also preserves the player's Scanner route through its destruction. | No substitution of another killer. No disclosure of unrelated fleet members, other sightings on the lost ship, or the picket's earlier route. No kill means no destruction lock. |
| Physical prerequisite | A legal production and resource history by the required deadline. An identified asset still has to be the same asset. | No tracing each mineral back to a mine; no freezing a particular build schedule or unobserved factory location merely because it occurred in one replay. |

Separate **truth**, **evidence visible to each faction**, and **conditions needed for the evidence to remain true**. Do not render or persist the omniscient snapshot as player knowledge. Locks only grow *within* an attempt; deduplicate the same fact on successive Resolves. Plan validation must not act as a detector for hidden yards, routes or AI choices.

**Worked edit:** observe the yard at tick 3 and deliver at Earth at 6. A raid at 8 that prevents its tick-13 launch is legal if the timeline still satisfies all facts. A raid that ends the mission before the upload is not. A later delivered observation of the finished Dreadnought would also rule out pre-launch raids that erase it.

## M4. Production and resources

Raw Materials and Workforce Slots are separate. In the underlying Hidden Strike test scenario, the Earth Shipyard builds Destroyers, and a forward Ansible Hub can be built independently at a branch. **Scenario default:** charge materials once at job start, occupy workforce for the whole job, one job per yard, no permanent crew upkeep. A job starting at tick `s` with duration `n` occupies ticks `s` through `s+n-1` and completes at the start of `s+n` if its producer survived. Income, available workforce, initial assets, legal construction sites and build times are scenario data. No negative balance, double-booked yard or over-assigned workforce on any tick, including after a rewind.

## M5. Deterministic combat

1. Take one pre-casualty snapshot per system. An **Engage** ship contributes Attack if it detects a target; a **Passive** ship does not fire. In each direction, use the union of targets detected by contributing attackers. A detected passive ship can absorb hits; an undetected ship supplies neither Armor nor Defense to that target pool. Count each ship once per pool.
2. Compute `damage = max(0, total Attack - total target Armor)` independently in both directions. Spend it against targets from lowest Defense upward. A ship dies only if the remaining damage covers its full Defense. Leftover damage dissipates; no persistent HP. Example: 5 damage against Defenses 2, 2, 4 kills the first two; the third starts the next tick unharmed.
3. Apply both directions simultaneously. If both fleets would be wiped, compare each side's **outgoing surplus**: post-Armor damage minus the sum of target Defense. Restore the highest-Defense ship on the side with greater surplus. For equal surplus, both fleets die. **Slice default:** ascending stable entity ID breaks ties in casualty order, survivor selection and kill attribution, never faction or iteration order.
4. Credit each actual kill to that side's highest-Attack contributor, even if it also died that tick. One attacker can receive multiple credits. Recompute the pooled outcome on replay: pinning the credited killer does not make a physically impossible kill valid.

The launch yard is a stationary, detectable, destructible target, not an armed escort. **Slice default:** use a designated yard-raid order and specify escort-versus-yard target priority in the level fixture; never spend one attack pool twice. Homeworld capture is an objective check after combat, not a normal hull casualty.

In First Contact, Attack / Defense / Armor are Scanner **0 / 2 / 0**, Interceptor **2 / 2 / 1**, Destroyer **5 / 6 / 1** and Dreadnought **6 / 10 / 10**. Engaged hulls get combat-only contacts when ships jump into an occupied system. Destroyers take damage before other hulls, so a Destroyer can screen the Scanner and defeat the branch picket in one volley. A separate Raid can destroy the unarmored, 4-Defense yard using current detection or an earlier delivered sighting.

## M6. Order within a tick

Use this **slice default** as the contract between simulation, test fixtures and UI. Tick 0 is setup. At each playable tick:

1. Finish due production, apply income and reserve resources for new legal work.
2. Execute movement (one graph edge per move in this slice).
3. Update dwell, determine detections and buffer eligible samples.
4. Resolve stance-based attacks and raids from the same snapshot; apply simultaneous casualties and cancel unfinished work at destroyed yards.
5. Process explicit transmissions from surviving carriers through surviving Hubs and automatic route charts from surviving ships returning to Earth. An interception **on** the upload or return tick prevents the report; an interception **after** it does not.
6. Record eligible facts, evaluate siege and objectives, and snapshot the tick. Stop at the first terminal tick. **Slice default** for simultaneous terminal conditions: homeworld loss, then strike stopped, then player lockout. Evaluate freedom over the whole editable epoch, not just past orders at the slider position.

## M7. Opponent and level outcomes

**First Contact (player-facing mission):** List **Control of Earth** and request a survey of Barnard b or Ross 128 b. The Scanner must return to Earth to upload. Do not reveal the Dreadnought or its yard in the opening briefing. If the Dreadnought reaches Earth it overwhelms the starting fleet and takes Earth. Rewind at the upload pause to preserve the sighting without locking in the strike. Stopping the actual strike while retaining Earth wins; the survey is not an additional gate on that victory.

Read the timeline as `1 | 2 | 3`: numbers select map states, and the grooves between them hold commands. Map 1 is setup (engine tick 0). A move on the first groove takes the ship from its location on map 1 to its destination on map 2. Selecting a command edits it without changing the selected map. Orders issued from a map start on its outgoing groove; consecutive scan rounds share a marker at the first groove. The timeline grows as needed. An undisturbed strike arrives during round 18, visible on map 19. Observe/Engage persists until changed. Resolve confirms before locking editing, then plays redacted maps, pausing at each frame with newly locked evidence. Do not show final ownership, future contacts or undisclosed enemy movement early.

On the star map, pieces keep their faction color when locked. Unlocked pieces have two blurred echoes; locked pieces show a solid ring for ships or a square for buildings instead.

- The AI chooses deterministically among three or four authored plans. Only crystallized facts permanently eliminate incompatible variants. Score compatible variants using previously disclosed AI knowledge, never the player's current private draft. Do not expose the choice in Plan; do not switch plans mid-replay to escape an unfavorable result.
- **Win:** destroy the yard building the actual strike before launch, or destroy the Dreadnought. Hitting the wrong yard does not win. **Lose:** the Dreadnought takes Earth if no friendly Destroyer survives there. The authored fixture also recognizes lockout when no mission-relevant alternative remains. If neither terminal condition holds, the next Plan keeps this attempt's locks.
- Define lockout against a finite, authored set of recon, deployment and production decisions. At least one materially different, jointly affordable and lock-consistent choice means the player is **not** locked out. Count rescheduling that unlocks a different deployment; ignore syntactic no-ops. Neither a percentage of seen ships nor a lack of new information measures this.
- The undefended opening leads to defeat but the player can give orders immediately. Retrying gives no free observation of the yard. In First Contact, an engaging Dreadnought assaults Interceptors as it jumps into Earth, without needing a separate scan or producing a buffered sample. This is a scenario-specific exception to move and scan being separate actions. The attack uses normal combat damage, and capture is checked after casualties. Playback discloses kills before capture. If the defense survives, the arrival report does not bind future replays.
- After Resolve, the survey reports whether each detailed scan ran and whether both results reached Earth. Recon's own scan completion is visible, but the contents of undelivered scans remain private. Incomplete survey tasks fail for that run, not the mission itself.
- First Contact's enemy hulls are limited to unarmed Recon and the Dreadnought. The original armed patrol remains a Hidden Strike test fixture. Move orders cover one link per round; the map highlights reachable systems while issuing a move. Scheduling construction advances to the map just after the job starts. A selected yard offers the next legal start for a follow-up job, and the workforce panel links to a Habitat's completion map.
- The Earth Yard offers one command per hull type. Interceptor 1 and Interceptor 2 are identical; their numbers distinguish instances, not roles. A new Recon costs 3 Materials, occupies 1 Workforce Slot for 2 rounds, and uses the same yard as Interceptors.
- The failure debrief appears after the capture is disclosed (or lockout is settled). It distinguishes undefended Earth, a defense overwhelmed without a delivered launch-yard sighting, and a defense overwhelmed with that sighting. A decoy, a private scan, or a last-cycle echo is not a current sighting. Lockout has a separate debrief; holding Earth is not a failure.

## M8. Later game, not slice requirements

Labs turn assigned People and time into a **class + improvement** blueprint, not a spendable science currency. An observed upgraded hull locks its full blueprint and prerequisite Marks by the necessary build deadline. Only new builds use a new blueprint; no instant refits. The producing Lab must have been feasible, but its exact slot or site need not be fixed absent other evidence.

The campaign has a second, larger reset loop: human defeat prompts a retry; enemy defeat can trigger a larger scenario and revised doctrine. Limited residuals (for example, one researched tech) can cross cycles. The intended finale is delivering the technology that ends superposition to a collapsed enemy. Residual balance, campaign progression and general empire-wide lockout are not prerequisites for this level.