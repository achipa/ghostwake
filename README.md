# ghostwake

- [Mechanics reference](docs/MECHANICS.md)
- [Vertical Slice 0 playtest plan](docs/PLAYTEST_PLAN.md)
- [Building ruleset](docs/ghostwake_ruleset_buildings.md)
- [Ship ruleset](docs/ghostwake_ruleset_ships.md)
- [Technology and economy ruleset](docs/ghostwake_ruleset_tech_economy.md)
- [Names and map art guide](docs/NAMES_AND_ART.md)

Ruleset 2 is authoritative for new simulations. The legacy Hidden Strike fixture retains its authored movement and scanning conventions; the playable campaign uses passive scanning.

On the star map, a radar badge shows the smallest signature a friendly sensor can detect at that timeline position: S, M, L, or XL. Ansible hubs cover all sizes immediately. Ships scan automatically while stationary; choosing a target size from a ship's on-map menu jumps the timeline without adding an order. Moving breaks a ship's coverage until its first stationary round at the destination.

All missions share the same star map presentation. Dawn's wormhole deadline, sample retrieval progress, and locked mission guidance appear in the mission briefing rather than on the chart.

The intro covers the Star chart, Timeline, and Mission in that order. Commands are plans until you press **Resolve**. To change missions, open **Mission & log** and use the picker in the briefing.

The timeline is a vertical rail on the left of the star map. Select a number or use Up/Down to scrub, or drag a command to another row to reschedule it. Hover over, focus, or select a ship or building to bring its commands into focus. Unlocked commands have the same ghost effect as unlocked map pieces. Select **Ships** or **Buildings** in the bottom legend to compare the base specifications for each class. Use **Mission & log** to hide or reopen the briefing and **Finalized events log**. The log lists newly locked disclosures as they appear during the latest resolution run. Rewinding preserves those locks on the map, but starting another resolution clears the log for the new run.