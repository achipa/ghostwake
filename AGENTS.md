# Repository instructions

## User-facing copy

- Do not paraphrase strings unless explicitly directed. Only typo and punctuation fixes are allowed without explicit direction.

## Names and map art

- Before adding or renaming planets, ships or buildings, or making their map art, read and follow [docs/NAMES_AND_ART.md](docs/NAMES_AND_ART.md).
- Planets use real exoplanet names. Ships use unique historic navy ship names with the `ESS` prefix, shown as `ESS <Name> (<Class> Mk <n>)`. Spread the stash across navies and historical eras rather than concentrating on the British/U.S. navies or World War II. Exclude specific WWI Central Powers and WWII Axis ships, not entire nationalities. Use the pregenerated stash in `art/names/ship-names.json`; alien ships and creatures remain unnamed.
- Make map art with the documented image prompts and `art/starmap/build-atlas.py`. Do not hand-draw SVG planets or invent another method.
- If a file, tool or decision is missing, ask instead of assuming.

## Shared unit mechanics

- Never add mission-specific rules that override which commands units can use. Every ship must be able to use the commands allowed by the shared game mechanics for its class and current state.
- Before adding any per-unit override, ask for and receive separate explicit confirmation, even if the request already explicitly asks for the override.

## Shared map rendering

- Use the same state-driven rendering rules on every mission and map. Missions may supply gameplay data and state, but must not customize or replace map presentation or suppress shared feedback based on mission identity.
- Render ships, buildings, animations, labels, overlays, and scan-size feedback through shared map logic. Show or hide these elements based on gameplay state, not on which mission is active.
- For example, Dawn of Wormhole Travel may supply scan and retrieval progress and a critical wormhole state. Render the corresponding labels and overlays through shared rules wherever those states occur, and keep the standard scan-size feedback visible whenever those rules call for it.

## Shared scenario graph

- Every map system has a hard maximum degree of 4. Reject scenarios that exceed it in shared `sim-core` validation before resolving gameplay.
- Derive starmap planet positions from the shared graph layout, keep Earth centered, and never allow more than one visible wormhole-lane crossing.
- Route wormholes around nearby planets, keep chart chrome static, and apply planet/ship scale changes through shared renderer rules rather than mission presentation overrides.
- Mk1 Ansible Hubs always have `receptionRadius: 0`. Transmissions require same-system co-occupancy regardless of mission data.
