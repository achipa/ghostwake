# Ghostwake Ruleset: Buildings (`buildings.md`)

> **Target:** `packages/sim-core/`  
> **Scope:** Shared mechanics for future colony scenarios. Existing missions keep their authored deployment, production, and victory rules.

---

## 1. Founding and restoring colonies

- Each system can hold one colony. Its domain is set at founding and cannot change while any of its buildings survive. Every building inherits that domain. Each building type can appear at most once per colony.
- A Size-3 Utility `TENDER` in an empty system can use `FOUND_COLONY_SPACE` or `FOUND_COLONY_WORLD`; `spaceOnly` systems allow only the first. A hostile unit or building in the same system with positive Space or Planetary Attack blocks both commands. Unarmed hostile occupants do not block them.
- Founding takes one tick and consumes the Tender. The new colony starts with a Mk1 Habitat, zero Materials, and the Tender's three Workforce. Founding is unavailable in an occupied colony, even if its Habitat is gone.
- A Tender in a friendly colony without a Habitat can use `RESTORE_HABITAT` under the same contest rule. It takes one tick, consumes the Tender, adds three Workforce, and restores a Mk1 Habitat in the existing domain without replacing stockpiles or surviving buildings.
- Destroying the Habitat stops Workforce generation and Mk1 construction, but leaves other buildings operating. Destruction cancels the destroyed building's work without a refund. Losing the last building removes the colony and its stockpiles; a later Tender can choose either permitted domain.

---

## 2. Construction and upgrades

Materials and Workforce are local to the colony. Neither can transfer across systems. Completed blueprints are shared by the owning faction.

- `BUILD_STRUCTURE` runs on the Habitat and builds one new Mk1 structure at a time. `UPGRADE_STRUCTURE` runs on the target building, increments its Mk in place, and preserves existing damage. Different buildings can upgrade in parallel.
- A building has one task slot. During an upgrade it does not perform its normal function: Habitats and Extractors do not generate resources, and Shipyards and Labs cannot take other jobs. An intact Habitat still generates Workforce while constructing another building.
- Orders spend Materials and Workforce before that tick's production. Construction, upgrades, and shipbuilding consume Workforce permanently. Only Lab research borrows Workforce, returning it on completion. A completed task's output is available to orders on the next tick.
- Income cannot raise a stockpile above its storage cap. A temporary loss of capacity does not erase existing stock, and returning or transferred crew is not capped. Every order must leave both local balances nonnegative, even when several orders start together.

### Build and upgrade costs

Each entry is **Workforce / Materials / In-Space ticks**. On-World construction and upgrades add one tick except for Extractor Mk1, with no change in resource cost.

| Building | Mk1 | Mk1 to Mk2 | Mk2 to Mk3 | Mk3 to Mk4 |
| --- | --- | --- | --- | --- |
| Habitat | From Tender | 2 / 4 / 2 | 3 / 8 / 2 | 4 / 14 / 3 |
| Extractor | 1 / 0 / 1 | 1 / 4 / 2 | 2 / 8 / 2 | 2 / 14 / 3 |
| Shipyard | 2 / 6 / 2 | 2 / 10 / 2 | 3 / 16 / 3 | 4 / 24 / 3 (In-Space only) |
| Lab | 2 / 6 / 2 | 2 / 10 / 2 | 3 / 16 / 3 | 3 / 22 / 3 |
| Ansible Hub | 1 / 8 / 2 | 2 / 18 / 3 | 2 / 32 / 3 | 3 / 50 / 4 |
| Bastion | 1 / 10 / 2 | 2 / 18 / 2 | 2 / 28 / 3 | 3 / 40 / 3 |

---

## 3. Building outputs and domain modifiers

| Mk or effective Mk | Habitat (Workforce/tick / cap) | Extractor (Materials/tick / storage) | Bastion (Attack / HP / Armor) |
| --- | --- | --- | --- |
| 1 | 1 / 5 | 2 / 10 | 4 / 12 / 1 |
| 2 | 2 / 10 | 4 / 20 | 8 / 20 / 2 |
| 3 | 3 / 16 | 6 / 35 | 13 / 30 / 3 |
| 4 | 4 / 24 | 9 / 50 | 19 / 42 / 4 |
| 5 | — | 12 / 70 | 26 / 56 / 5 |

- **Extractor:** A refuel node when operational. On-World increases effective Mk by one for both production and storage.
- **Shipyard:** Builds hulls up to its own Mk in size, using completed blueprints and the existing [ship build costs and timing](ghostwake_ruleset_ships.md). On-World Shipyards are capped at Mk3 and cannot build Size-4 hulls.
- **Lab:** The maximum researchable ship Mk is `effective Lab Mk - hull size + 2`; In-Space adds one effective Mk. See [tech and economy](ghostwake_ruleset_tech_economy.md) for research.
- **Ansible Hub:** Reception is same-system only (`receptionRadius: 0`), regardless of Mk or domain.
- **Bastion:** Provides local deterministic defense. On-World adds one effective Mk before applying the standard On-World HP and Armor modifiers.
- **Survivability and detection:** Non-Bastions have `HP = 6 + 4 * Mk` and `Armor = floor(Mk / 2)`. All buildings have `Signature = min(4, Mk + 1)`. On-World buildings get `ceil(base HP * 1.5)`, `+1` Armor, and require one additional scan dwell tick. Space Attack targets In-Space buildings; Planetary Attack targets On-World buildings.

---

## 4. Superposition & Causal Lock Rules

1. **Causal Floor, Not Hard Pin:** Observing a building (or a ship/blueprint it produced) locks **at least** the `Mk` tier and active window required to explain the observation. Unrevealed higher `Mk` upgrades or post-deadline ticks remain in superposition.
2. **Partial Layer Observation:** Scanning or raiding `In-Space` only locks orbital assets; `On-World` buildings in the same system remain ghosted until scanned at `+1` dwell or bombarded.
3. **Ansible $t+1$ Raid Window:** Completing a `Transmit` through an `ANSIBLE_HUB` at tick $t$ permanently locks the Hub through tick $t$. The opponent cannot rewind to $t-1$ to erase the transmission, but can schedule a strike at $t+1$ to destroy the Hub for the remainder of the epoch.
4. **Mid-Cycle Lab Loss:** Destroying a Lab cancels its research. Borrowed Workforce is not returned.

---

## 5. Using the colony rules in a scenario

`sim-core` exports `advanceColonyTick`, `damageColonyBuilding`, and the building cost and stat lookups. A scenario opting in supplies its initial systems and faction blueprints (including available Mk1 hulls), the live system occupants after movement and combat, and numeric research Material costs by hull size. It applies reported Tender consumption and ship completions to its fleet and uses the same tick function for timeline validation and resolution. Use `isColonyBuildingOperational` before applying a building's normal function (for example, refueling, receiving transmissions, or firing). Movement, combat targeting, orders and history locks remain the responsibility of the surrounding scenario runner; this module does not replace the existing mission resolver.