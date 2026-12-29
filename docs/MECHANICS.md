# Ghostwake: mechanics reference

**The promise:** a player can change what happened, but not what another faction can prove happened. A recorded sighting of a shipyard is a reason to attack it *after the sighting*, not a guarantee that it ever finishes its ship.

This is the rules reference for [Stop the Hidden Strike](PLAYTEST_PLAN.md). The [original analysis](../Ghostwake%204X%20Mechanics%20Analysis/Ghostwake4XMechanicsAnalysis.html) explains the design risks; [the discussion](../discussion.txt) records the alternatives. Use this reference when those sources differ. Rules below are settled unless marked **slice default** (a proposed implementation convention) or **later** (do not implement yet). Timing, costs, map layout and AI scripts belong to the level, not the general rules.

## Ruleset 2 migration

The [ship](ghostwake_ruleset_ships.md), [building](ghostwake_ruleset_buildings.md), and [technology/economy](ghostwake_ruleset_tech_economy.md) specifications replace the older slice defaults where they disagree. The engine now defaults to the complete 2-by-4 hull roster, permanent crew costs, drive cooldowns, overdrive, operational refuel range, passive dwell scanning, On-World scan penalties, domain-specific attacks, and minimum-one armed-volley damage. Authored Hidden Strike data explicitly opts back into its original one-hop cadence, action-only scanning, and pooled-combat convention so its acceptance traces remain reproducible.

### Tutorial behavior to review

- **Scanner movement is unchanged:** the Mk1 Scanner still has cooldown 0, so tutorial trips still allow one adjacent jump per tick.
- **Passive scanning changes how surveys are taught:** under Ruleset 2, dwell starts without a Scan order, and the Scan 1 control is no longer the only way to advance detection depth. The tutorial intentionally keeps action-only scanning while its walkthrough still asks the player to choose Scan 1.
- **Waiting can reveal more:** switching the tutorial to the new default would buffer Home-station and uncommanded Wait samples, and a Scanner's `SENSORS` efficiency can disclose the signature-1 Scout at Glass earlier.
- **Large-ship movement changes:** the Dreadnought's two recharge ticks affect authored strike paths, but the tutorial itself never moves one.
- **Economy labels change outside the legacy fixture:** ship crew is permanently consumed from People. Habitat workforce growth and per-tick job slots are retained only for the explicitly authored Hidden Strike slice.

The compatibility switches are scenario data (`passiveScanning`, `movementCooldowns`, and `minimumVolleyDamage`), not alternate random branches. Removing them exercises the new engine defaults; keeping them is the documented tutorial/fixture exception.

## M1. Three different ways to move through time

| Operation | What happens | What persists |
| --- | --- | --- |
| Plan and scrub | Inspect any tick, edit unlocked orders, preview own actions against known facts. Moving the slider is not taking a turn. | Existing facts; no new sightings, casualties, candidate pruning or locks. |
| Resolve and crystallize | Simulate the same bounded epoch from setup, with both factions' orders. Publish only eligible facts. Return to Plan unless terminal. | All earlier locks plus new ones. Unobserved events in the simulated future are not commitments. |
| Reset the attempt | After defeat, or on a voluntary restart, restore the level's initial state, orders and AI candidate pool. | Player knowledge only. A memory echo may show a previously disclosed fact, but never constrains the new attempt or discloses anything new. |

There is no advancing freeze line, real-time pressure or budget of Resolves. A repeated Resolve with the same complete inputs is deterministic; an uneventful Resolve is not defeat. Observation, combat and production rules apply equally to player and AI.

## M2. Scans, uploads and information

- **Exploration and fog of war:** Home starts explored. An explored system shows all its incident jump links and the neighboring systems at their ends. Those neighbors are visible and reachable but do not reveal their own onward links. In First Contact, the opening chart shows only Home, Fork, and the link between them.
- One sensor scan round (Scan 1 in the survey tutorials) charts a system's adjacent jump links. A flyby does not chart it. The chart remains aboard until the ship survives a jump back to Home, where it is reported automatically during Resolve. A known but uncharted system is dimmed and marked `?`. The first returned Fork chart reveals Glass and Reed but not their onward links. Rewinding shows only charts disclosed by the selected map. Sensor contacts still require an explicit upload, and First Contact's detailed survey still requires Scan System.
- Each asset has a signature from 1 (smallest) to 4. Detection depends on the observer's continuous dwell in one system. Smaller signatures take longer; dedicated Scanners scan faster. Leaving resets dwell. Detection is asymmetric and is not an order to attack.
- **Slice defaults:** Scout 1, Scanner and Interceptor 2, Shipyard and Ansible Hub 3, Dreadnought 4. On successive stationary scanning rounds a standard sensor detects signatures at least 4, 3, 2, then 1; Scouts and Scanners detect at least 3, 2, then 1. Scan Star looks for large structures (floor 3); Scan Planets includes medium-sized structures and ships (floor 2); Scan System is a detailed survey of everything present (floor 1). The command schedules enough consecutive rounds to reach that depth, counting uninterrupted dwell already accumulated. A further round at full depth takes another full-detail sample.
- **Passing contacts:** All ships move before sensors sample. Use the scanning ship's uninterrupted dwell, not the visiting ship's time in the system. A signature-1 Scout crossing another Scout's system on scanning round 1 or 2 is missed; crossing on round 3 or later is detected even if it leaves next round. Deeper scans never recover earlier missed traffic. Wait, Move and Transmit break dwell; a valid stationary Raid continues it.
- Samples go into the carrier's private buffer. The owning *player* does not see them by scrubbing, selection, route validation, combat animation or a conditional order. Within Resolve the ship can use its own detection to engage. No conditional Transmit in this slice.
- Transmit is a planned full-tick action within graph-hop range of a friendly independent Ansible Hub. A surviving carrier uploads its buffered samples through a functioning Hub; no docking or relay chain. A carrier destroyed first loses the buffer. Destroying a Hub later cannot recall a delivered message.
- The ship's map menu offers Transmit only to a friendly Hub already present in the ship's system on the selected map. A distant receiver or an unfinished local Hub does not appear. The simulation's range rule still applies to authored orders and replays.
- A delivered sample fixes the observed set at that system, tick and depth. If the minimum detectable size was 3, no **additional** size-3 or size-4 enemy can be inserted, even if the sample already contained a yard. A size-2 ship is still legal. An empty sample is not proof of emptiness on earlier or later ticks.

## M3. What a lock actually fixes

| Cause | What a later replay must reproduce | What it does not imply |
| --- | --- | --- |
| Returned route chart | The same ship's first scan at the charted system on that trip and its surviving return to Home, on the recorded rounds. | Only that system's adjacent links and destinations are revealed. The chart does not fix unrelated orders or reveal any forces, and resets with the attempt. |
| Delivered observation | Observed identities, classes and positions at the sampled ticks; their signature constraints; carrier's outbound and return path through the upload, including survival; the receiving Hub functioning at delivery. | The corridor is not an exclusion zone. Other ships may cross without invalidating the event. Opponent sees the wake and transmission endpoint, not the private buffer or the Hub's exact location just because it was used. The Hub may be *anywhere within* range from the opponent's perspective, not necessarily on the perimeter. |
| Destruction (Option B) | Exact credited killer, victim, place, tick and outcome, without needing a relay. Their existence and sufficient force to produce that kill must be possible. | No substitution of another killer. No disclosure or direct locking of unrelated fleet members, other sightings on the lost ship, or every participant's entire route. No kill means no destruction lock. |
| Physical prerequisite | A legal production and resource history by the required deadline. An identified asset still has to be the same asset. | No tracing each mineral back to a mine; no freezing a particular build schedule or unobserved factory location merely because it occurred in one replay. |

Separate **truth**, **evidence visible to each faction**, and **conditions needed for the evidence to remain true**. Do not render or persist the omniscient snapshot as player knowledge. Locks only grow *within* an attempt; deduplicate the same fact on successive Resolves. Plan validation must not act as a detector for hidden yards, routes or AI choices.

**Worked edit:** observe the yard at tick 8 and deliver at 10. A raid at 12 that prevents its tick-15 launch is legal if the timeline still satisfies all facts. A raid at 7 that erases the tick-8 yard is not. If a later delivered observation proves that its Dreadnought existed, the tick-12 raid is also illegal when that launch was necessary. A player can then fight the launched ship or reset; the engine must not silently erase the observation.

## M4. Production and resources

Raw Materials and People are separate. People are **Workforce Slots**, assigned per tick, not spent. Shipyards produce hulls; Hubs and Habitats are independent buildings. In First Contact, Home starts with four People. A Habitat costs 2 Materials and uses 1 Workforce for 2 rounds; from completion onward it adds 1 Workforce Slot each round, not one permanently accumulated per round. **Slice default:** charge materials once at job start, occupy workforce for the whole job, one job per yard, no permanent crew upkeep. A job starting at tick `s` with duration `n` occupies ticks `s` through `s+n-1` and completes at the start of `s+n` if its producer survived. Income, available workforce, initial assets, legal construction sites and build times are scenario data. No negative balance, double-booked yard or over-assigned workforce on any tick, including after a rewind.

## M5. Deterministic combat

1. Take one pre-casualty snapshot per system. An **Engage** ship contributes Attack if it detects a target; a **Passive** ship does not fire. In each direction, use the union of targets detected by contributing attackers. A detected passive ship can absorb hits; an undetected ship supplies neither Armor nor Defense to that target pool. Count each ship once per pool.
2. Compute `damage = max(0, total Attack - total target Armor)` independently in both directions. Spend it against targets from lowest Defense upward. A ship dies only if the remaining damage covers its full Defense. Leftover damage dissipates; no persistent HP. Example: 5 damage against Defenses 2, 2, 4 kills the first two; the third starts the next tick unharmed.
3. Apply both directions simultaneously. If both fleets would be wiped, compare each side's **outgoing surplus**: post-Armor damage minus the sum of target Defense. Restore the highest-Defense ship on the side with greater surplus. For equal surplus, both fleets die. **Slice default:** ascending stable entity ID breaks ties in casualty order, survivor selection and kill attribution, never faction or iteration order.
4. Credit each actual kill to that side's highest-Attack contributor, even if it also died that tick. One attacker can receive multiple credits. Recompute the pooled outcome on replay: pinning the credited killer does not make a physically impossible kill valid.

The launch yard is a stationary, detectable, destructible target, not an armed escort. **Slice default:** use a designated yard-raid order and specify escort-versus-yard target priority in the level fixture; never spend one attack pool twice. Homeworld capture is an objective check after combat, not a normal hull casualty.

In First Contact, Attack / Defense / Armor are Recon (Scanner) **0 / 2 / 0**, Interceptor **2 / 1 / 1**, and Dreadnought **10 / 10 / 10**. Unarmed ships always Observe and can still scan. Two Interceptors can destroy the unarmored, 4-Defense launch yard by detecting and raiding it together before launch.

## M6. Order within a tick

Use this **slice default** as the contract between simulation, test fixtures and UI. Tick 0 is setup. At each playable tick:

1. Finish due production, apply income and reserve resources for new legal work.
2. Execute movement (one graph edge per move in this slice).
3. Update dwell, determine detections and buffer eligible samples.
4. Resolve stance-based attacks and raids from the same snapshot; apply simultaneous casualties and cancel unfinished work at destroyed yards.
5. Process explicit transmissions from surviving carriers through surviving Hubs and automatic route charts from surviving ships returning to Home. An interception **on** the upload or return tick prevents the report; an interception **after** it does not.
6. Record eligible facts, evaluate siege and objectives, and snapshot the tick. Stop at the first terminal tick. **Slice default** for simultaneous terminal conditions: homeworld loss, then strike stopped, then player lockout. Evaluate freedom over the whole editable epoch, not just past orders at the slider position.

## M7. Opponent and level outcomes

**First Contact (player-facing mission):** Always list **Control of Home** as a victory requirement. Request a detailed system scan of Fork. Bring the results to Home and upload a signature-floor-1 sample, even if it contains no contacts. Shallow samples remain valid evidence but do not complete the assignment. The survey does not win the mission. Do not reveal the Dreadnought or its yard in the opening briefing. An unopposed arrival takes Home and loses the mission even if the survey was delivered. A surviving Interceptor can keep Home held without winning. Stopping the actual strike while retaining Home wins; the survey is not an additional gate on that victory.

Read the timeline as `1 | 2 | 3`: numbers select map states, and the grooves between them hold commands. Map 1 is setup (engine tick 0). A move on the first groove takes the ship from its location on map 1 to its destination on map 2. Selecting a command edits it without changing the selected map. Orders issued from a map start on its outgoing groove; consecutive scan rounds share a marker at the first groove. The timeline grows as needed. An undisturbed strike arrives during round 18, visible on map 19. Observe/Engage persists until changed. Resolve confirms before locking editing, then plays redacted maps, pausing at each newly disclosed event. Do not show final ownership, future contacts or undisclosed enemy movement early.

- The AI chooses deterministically among three or four authored plans. Only crystallized facts permanently eliminate incompatible variants. Score compatible variants using previously disclosed AI knowledge, never the player's current private draft. Do not expose the choice in Plan; do not switch plans mid-replay to escape an unfavorable result.
- **Win:** destroy the yard building the actual strike before launch, or destroy the Dreadnought. Hitting the wrong yard does not win. **Lose:** the unopposed Dreadnought takes home, or the player has no mission-relevant alternative left. A surviving defending Interceptor contests home; if neither terminal condition holds, the next Plan keeps this attempt's locks.
- Define lockout against a finite, authored set of recon, deployment and production decisions. At least one materially different, jointly affordable and lock-consistent choice means the player is **not** locked out. Count rescheduling that unlocks a different deployment; ignore syntactic no-ops. Neither a percentage of seen ships nor a lack of new information measures this.
- The undefended opening leads to defeat but the player can give orders immediately. Retrying gives no free observation of the yard. In First Contact, an engaging Dreadnought assaults Interceptors as it jumps into Home, without needing a separate scan or producing a buffered sample. This is a scenario-specific exception to move and scan being separate actions. The attack uses normal combat damage, and capture is checked after casualties. Playback discloses kills before capture. If the defense survives, the arrival report does not bind future replays.
- After Resolve, the survey reports whether each detailed scan ran and whether both results reached Home. Recon's own scan completion is visible, but the contents of undelivered scans remain private. Incomplete survey tasks fail for that run, not the mission itself.
- First Contact's enemy hulls are limited to unarmed Recon and the Dreadnought. The original armed patrol remains a Hidden Strike test fixture. Move orders cover one link per round; the map highlights reachable systems while issuing a move. Scheduling construction advances to the map just after the job starts. A selected yard offers the next legal start for a follow-up job, and the workforce panel links to a Habitat's completion map.
- The Home Yard offers one command per hull type. Interceptor 1 and Interceptor 2 are identical; their numbers distinguish instances, not roles. A new Recon costs 3 Materials, occupies 1 Workforce Slot for 2 rounds, and uses the same yard as Interceptors.
- The failure debrief appears after the capture is disclosed (or lockout is settled). It distinguishes undefended Home, a defense overwhelmed without a delivered launch-yard sighting, and a defense overwhelmed with that sighting. A decoy, a private scan, or a last-cycle echo is not a current sighting. Lockout has a separate debrief; holding Home is not a failure.

## M8. Later game, not slice requirements

Labs turn assigned People and time into a **class + improvement** blueprint, not a spendable science currency. An observed upgraded hull locks its full blueprint and prerequisite Marks by the necessary build deadline. Only new builds use a new blueprint; no instant refits. The producing Lab must have been feasible, but its exact slot or site need not be fixed absent other evidence.

The campaign has a second, larger reset loop: human defeat prompts a retry; enemy defeat can trigger a larger scenario and revised doctrine. Limited residuals (for example, one researched tech) can cross cycles. The intended finale is delivering the technology that ends superposition to a collapsed enemy. Residual balance, campaign progression and general empire-wide lockout are not prerequisites for this level.