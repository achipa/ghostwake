# Ghostwake building rules

## Mk1 Ansible Hub

All Mk1 Ansible Hubs have `receptionRadius: 0`. Plan validation and simulation reject `Transmit` unless the carrier occupies the Hub's system.

## Shared colony rules

See the [building ruleset](ghostwake_ruleset_buildings.md) for Tender founding and restoration, local resources, construction costs, and upgrades for future colony scenarios.

Existing missions retain `DEPLOY_COLONY`: deploying a Tender creates an On-World Mk1 Habitat with the Tender's exact Workforce (default 3). A system with an intact player On-World Habitat can build an On-World Mk1 Extractor where the mission's existing build rules permit it.

For Mission 3, an On-World Mk1 Extractor costs 6 Raw Materials, uses 3 Workforce, and takes 3 ticks to complete.
