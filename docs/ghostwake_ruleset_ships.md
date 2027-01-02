# Ghostwake Ruleset: Ships (`ships.md`)

> **Target:** `packages/sim-core/`  
> **Scope:** Ship roster, Mk1 baselines, movement/cooldowns, passive scanning, combat, and Carrier nesting.  
> **Determinism:** 100% deterministic. Zero RNG, zero fractional ticks, zero fractional speeds.

---

## 1. Roster Architecture (2×4 Combat / Utility Grid)

Every hull belongs to a discrete **Signature Size (`1`–`4`)** and a **Role (`COMBAT` | `UTILITY`)**.  
Base build time at an **In-Space Shipyard** equals the hull's Signature Size (`1`–`4` ticks). **On-World Shipyards** add `+1` tick to build time.

### Mk1 Ship Baseline Table

| Size | Hull ID | Role | Build Ticks (Space) | Raw Mat | People (Crew) | Space Atk | Plan Atk | HP (Def) | Armor | Base Cooldown | Init | Fuel Range | Utility / Special Trait |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **1** | `INTERCEPTOR` | Combat | 1 | 2 | 1 | 2 | 0 | 2 | 0 | 0 | 4 | 3 | Fast Scout-killer; slips under Size 2+ ceilings |
| **1** | `SCOUT` | Utility | 1 | 1 | 1 | 0 | 0 | 1 | 0 | 0 | 4 | 4 | Cheapest wake-layer & deep recon |
| **2** | `DESTROYER` | Combat | 2 | 5 | 2 | 5 | 1 | 6 | 1 | 0 | 3 | 2 | Border picket & hunter-killer |
| **2** | `SCANNER` | Utility | 2 | 4 | 2 | 1 | 0 | 4 | 0 | 0 | 3 | 3 | Passive scan efficiency: `-1` dwell tick (min 1) |
| **3** | `CRUISER` | Combat | 3 | 9 | 3 | 10 | 4 | 14 | 2 | 1 | 2 | 3 | Frontline brawler & planetary raider |
| **3** | `TENDER` | Utility | 3 | 8 | 3 | 3 | 0 | 10 | 1 | 1 | 2 | 4 | Mobile Refuel Node; consumed to found a colony or restore its Habitat |
| **4** | `DREADNOUGHT` | Combat | 4 | 15 | 4 | 18 | 10 | 28 | 4 | 2 | 1 | 3 | Heavy siege hammer; cracks On-World Bastions |
| **4** | `CARRIER` | Utility | 4 | 14 | 4 | 6 | 0 | 20 | 2 | 2 | 1 | 4 | Bay: holds up to 3 Size 1–2 hulls; 1-hop Ansible |

### Mk Build Cost Scaling
- **Build Time:** Remains flat across all Marks (`Mk1`–`MkN`).
- **People (Crew):** Remains flat across all Marks (`1 / 2 / 3 / 4`). Crew is **permanently consumed** on build and dies with the ship.
- **Raw Material Surcharge:**
  - Sizes 1–2: `+1` Raw Material per Mark above Mk1.
  - Sizes 3–4: `+2` Raw Materials per Mark above Mk1.

---

## 2. Movement, Drive Cooldowns & Fuel Range

### Drive Cooldown & Cadence
- Every physical jump between adjacent star systems takes **1 tick**.
- After arriving in a system, a ship must wait `cooldown` ticks in-system to recharge before jumping again:
  - **Cooldown 2:** Jump (1 tick) $\rightarrow$ Recharge in system (2 ticks) $\rightarrow$ Jump.
  - **Cooldown 1:** Jump (1 tick) $\rightarrow$ Recharge in system (1 tick) $\rightarrow$ Jump.
  - **Cooldown 0:** Jump every tick with no pause.
  - **Overdrive (`Double-Hop`):** Unlocked by upgrading `Speed` on a Cooldown 0 hull (Sizes 1–2). Allows chaining **2 hops in 1 tick**. The ship spends **0 dwell ticks** in the pass-through system (neither scanning nor being scanned there).

### Intra-Tick Initiative
- When opposing ships occupy or enter the same system on the same tick, higher `Init` resolves its action (e.g., `Transmit` vs. `Engage`) first.
- Every `Speed` upgrade grants `+1 Init` in addition to shaving `-1` cooldown tick (or unlocking `Double-Hop`).

### Operational Fuel Range
- Integer max hops (`Fuel Range`) a ship can travel away from a friendly **Refuel Node** (Homeworld, Extractor, or `TENDER` hull) before it must return or be stranded.
- Each `Range` Lab upgrade adds `+1` max hop.

### Tender colony operations

The Tender is a Size-3 Utility hull with three Workforce. [Founding or restoring a colony](ghostwake_ruleset_buildings.md) takes one tick, consumes the Tender, and transfers that crew to the colony.

---

## 3. Passive Scanning & Explicit `Transmit`

### Passive Scanning (Continuous Dwell)
- Ships **automatically scan** the system they occupy every tick—no manual Scan command is required.
- Dwell ticks accumulate per continuous stay in a system and reset to `0` upon leaving.
- **Base Detection Thresholds (Standard Efficiency):**
  - Size 4: `1` dwell tick
  - Size 3: `2` dwell ticks
  - Size 2: `3` dwell ticks
  - Size 1: `4` dwell ticks
- **Modifiers:**
  - **On-World Buildings:** `+1` extra dwell tick required.
  - **High Scan Efficiency** (`SCANNER` hull or `Sensors` Lab upgrade): `-1` dwell tick required (minimum `1`).
- **Blind-Buffer Rule:** All passive detections are stored in the ship's onboard buffer and remain **hidden from the player** until a `Transmit` action succeeds.

### Explicit `Transmit` Action
- Queued manually during Plan mode when a ship shares a system with a friendly **Ansible Hub**, or is within the reception radius of a friendly `CARRIER`.
- **Cost:** Consumes the ship's action for `1` tick (cannot jump) and spikes the ship's Signature by `+1` during that tick.
- **Effect on Resolve:**
  1. Crystallizes all buffered sightings (enemy units, buildings, blueprints).
  2. Stamps **Signature Ceilings** (negative locks) onto every empty system along the ship's dwell history.
  3. **Corridor Lock:** Permanently locks the ship's entire outbound and return flight path up to the transmit tick (prevents grandfather paradoxes).

---

## 4. Combat & Option-B Locking

- **Target Layer Choice:** When attacking a system with both orbital and planetary targets, the attacking fleet must commit to either **Space** or **Planet** for that tick.
- **Deterministic Damage Formula:**
  $$\text{Damage per Volley} = \max(1,\; \text{Attack}_{\text{domain}} - \text{Target Armor})$$
  *(Uses `Space Atk` against ships and In-Space buildings; `Plan Atk` against On-World buildings.)*
- **Passive Sighting vs. Engagement:** Detecting an enemy does not force combat; ships only fire when ordered to `Engage` (or on standing patrol orders).
- **Option-B Hard Collision Lock:** If a ship destroys an enemy unit before it transmits:
  - The dead unit's buffered intel is **lost** (unseen backline assets remain in superposition).
  - The **exact killer unit** (its hull class, Mark, and position at that tick) locks permanently.

---

## 5. Carrier Rules (`CARRIER`)

- **Bay Capacity:** Up to `3` embarked hulls of **Size 1 or 2** (must be already built hulls; no mid-space manufacturing).
- **Single Signature:** Embarked ships remain hidden inside the Carrier's single `Size 4` signature until they launch.
- **Destruction:** If the Carrier is destroyed before launching its payload, all embarked ships are destroyed with it.
- **Mobile Ansible:** Provides a `1`-hop reception radius; receiving a `Transmit` forces the Carrier to remain stationary for that tick and spikes its signature.

---

## 6. Reference Data Schema (TypeScript)

```ts
export type HullSize = 1 | 2 | 3 | 4;
export type HullRole = 'COMBAT' | 'UTILITY';
export type HullId =
  | 'INTERCEPTOR' | 'SCOUT'
  | 'DESTROYER'   | 'SCANNER'
  | 'CRUISER'     | 'TENDER'
  | 'DREADNOUGHT' | 'CARRIER';

export interface ShipBlueprint {
  id: string;
  hullId: HullId;
  mark: number; // >= 1
  factors: DevelopmentFactor[]; // Applied in order; no consecutive duplicates
  stats: {
    size: HullSize;
    buildTicksSpace: number;
    rawMatCost: number;
    peopleCost: number;
    spaceAttack: number;
    planetaryAttack: number;
    hp: number;
    armor: number;
    cooldown: number; // 0 = 1 hop/tick, -1 = Double-Hop
    initiative: number;
    fuelRange: number;
    scanEfficiencyBonus: number; // 0 or 1
  };
}
```