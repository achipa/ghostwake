# Ghostwake Ruleset: Buildings (`buildings.md`)

> **Target:** `packages/sim-core/`  
> **Scope:** Building roster, Domain (`In-Space` vs. `On-World`) modifiers, Mk retro-leveling, and causal lock behavior.

---

## 1. Core Design Principles

- **Compact Roster:** 5 core buildings + 1 optional defensive building (`BASTION`).
- **Domain × Mk Matrix:** Every building can be built either **In-Space** (orbital station) or **On-World** (planetary surface) and upgraded via a single integer **Mk tier** (`Mk I`, `Mk II`, `Mk III`...).
- **Fast Retro-Leveling:** Upgrading a building's `Mk` tier within the same domain is an in-place timeline delta (freely draggable earlier/later during Plan mode, subject to causal deadlines).
- **Domain Swaps:** Moving a building between `In-Space` and `On-World` is **not** a free drag; it requires an explicit deconstruct + rebuild window.

---

## 2. Shared Parameters (All Buildings)

| Parameter | Type | Description |
| :--- | :--- | :--- |
| `domain` | `'IN_SPACE' \| 'ON_WORLD'` | Determines combat target layer, scan dwell, and output multipliers. |
| `mk` | `number` (`>= 1`) | Scales primary output/capacity without adding new building types. |
| `buildCostMat` | `number` | Raw Materials consumed to construct or upgrade `Mk`. |
| `buildTicks` | `number` | Whole ticks required before the building (or new `Mk`) comes online. |
| `signature` | `1 \| 2 \| 3 \| 4` | Base detectability size against passive scanner dwell ceilings. |
| `armor` | `number` | Flat damage reduction per volley (`max(1, Atk - Armor)`). |
| `hp` | `number` | Structural integrity (`Space Defense` if In-Space; `Planetary Defense` if On-World). |

### Domain Modifiers (Global)
- **In-Space:** Lower build cost, faster build/launch/research cadence, lower HP/Armor, **standard scan dwell**, targeted by `Space Atk`.
- **On-World:** Higher build cost, slower cadence, higher HP/Armor and resource yield, **`+1` extra scan dwell tick** to detect, targeted by `Plan Atk`.

---

## 3. Building-Specific Parameters

| Building ID | Inputs / Upkeep | Primary Output / Function | What `Mk` Scales | In-Space vs. On-World Split |
| :--- | :--- | :--- | :--- | :--- |
| **`EXTRACTOR`** | None | **Raw Materials / tick**; acts as a **Refuel Node** | Extraction rate; refuel capacity (ships/tick) | **In-Space:** Cheap forward fuel/mining rig; easy $t+1$ raid target. **On-World:** High-yield, durable core economy anchor. |
| **`HABITAT`** | None | **People / tick** (growth) + local stockpile cap | Growth rate + stockpile cap | **In-Space:** Compact forward crew buffer; fragile if locked. **On-World:** Bulk empire workforce; hardest to wipe out. |
| **`SHIPYARD`** | Raw Mat + People *(consumable)* | Builds **Ship Hulls** (`1` active hull per Yard) | Max hull size allowed and/or build-time shaver | **In-Space:** Base build time (`1/2/3/4` ticks); exposed to orbital raids. **On-World:** `+1` build tick (`2/3/4/5`), shielded by surface. |
| **`LAB`** | Raw Mat + People *(borrowed)* | Produces **Ship Blueprints** (`1` active project per Lab) | Highest Ship `Mk` ceiling unlockable (or `-1` tick shaver) | **In-Space:** `-1` research tick (min 1); **mid-cycle destruction kills borrowed People permanently**. **On-World:** Lower Raw Mat cost; shielded by `+1` scan tick. |
| **`ANSIBLE_HUB`** | None *(spokes Signature on use)* | **Reception Radius** (hops) enabling `Transmit` | Reception radius (hops), lower active signature spike | **In-Space:** Cheap forward relay; prime $t+1$ raid target. **On-World:** Durable home-sector wake anchor. |
| **`BASTION`** *(opt.)* | None *(or light People)* | Local deterministic defense + anti-scout picket | Domain Attack/Defense, Armor, local scan dwell bonus | **In-Space:** Orbital picket screen against scouts/raiders. **On-World:** Heavy bombardment soak protecting surface buildings. |

---

## 4. Superposition & Causal Lock Rules

1. **Causal Floor, Not Hard Pin:** Observing a building (or a ship/blueprint it produced) locks **at least** the `Mk` tier and active window required to explain the observation. Unrevealed higher `Mk` upgrades or post-deadline ticks remain in superposition.
2. **Partial Layer Observation:** Scanning or raiding `In-Space` only locks orbital assets; `On-World` buildings in the same system remain ghosted until scanned at `+1` dwell or bombarded.
3. **Ansible $t+1$ Raid Window:** Completing a `Transmit` through an `ANSIBLE_HUB` at tick $t$ permanently locks the Hub through tick $t$. The opponent cannot rewind to $t-1$ to erase the transmission, but can schedule a strike at $t+1$ to destroy the Hub for the remainder of the epoch.
4. **Mid-Cycle Lab Loss:** If an `IN_SPACE` Lab is destroyed at tick $t$ while actively researching a blueprint, the project fails and its borrowed People convert into a **permanent People loss** at tick $t$.

---

## 5. Reference Data Schema (TypeScript)

```ts
export type BuildingDomain = 'IN_SPACE' | 'ON_WORLD';
export type BuildingType =
  | 'EXTRACTOR'
  | 'HABITAT'
  | 'SHIPYARD'
  | 'LAB'
  | 'ANSIBLE_HUB'
  | 'BASTION';

export interface BuildingInstance {
  id: string;
  systemId: string;
  type: BuildingType;
  domain: BuildingDomain;
  mk: number; // >= 1
  signature: 1 | 2 | 3 | 4;
  hp: number;
  armor: number;
  lockedUntilTick: number | null;
  lockedMinMk: number | null;
}
```