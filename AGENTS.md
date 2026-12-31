# Repository instructions

## User-facing copy

- Do not paraphrase strings unless explicitly directed. Only typo and punctuation fixes are allowed without explicit direction.

## Shared map rendering

- Use the same state-driven rendering rules on every mission and map. Missions may supply gameplay data and state, but must not customize or replace map presentation or suppress shared feedback based on mission identity.
- Render ships, buildings, animations, labels, overlays, and scan-size feedback through shared map logic. Show or hide these elements based on gameplay state, not on which mission is active.
- For example, Dawn of Wormhole Travel may supply scan and retrieval progress and a critical wormhole state. Render the corresponding labels and overlays through shared rules wherever those states occur, and keep the standard scan-size feedback visible whenever those rules call for it.
