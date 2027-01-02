# Ghostwake ship rules

## Mk1 Tender

- Size 3, Utility role.
- Refuels friendly ships in the same system. Under the [colony ruleset](ghostwake_ruleset_buildings.md), a Tender can found an In-Space or On-World colony or restore a destroyed Habitat, transferring its three Workforce when consumed.
- Existing missions keep `DEPLOY_COLONY` at uncolonized non-Home systems. It consumes the Tender and creates an On-World Mk1 Habitat with the Tender's carried Workforce (default 3).
- Deployment remains Ghost and editable until a delivered observation, collision, destruction, or causally required locked action observes it.

## Monster unit baseline

The `monsters` faction uses persistent entity IDs (`monster-1`, `monster-2`, `monster-3`) and standard Mk1 Cruiser stats:

| Signature | Drive Cooldown | Space Attack | Planetary Attack | HP | Armor | Initiative |
| --- | --- | --- | --- | --- | --- | --- |
| 3 | 1 | 10 | 4 | 14 | 2 | 2 |
