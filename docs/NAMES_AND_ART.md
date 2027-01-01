# Names and map art: agent guide

Follow this when adding or renaming planets, ships or buildings, or when making their map art.

The art steps are the ones that produced the current atlas. If a step fails, a file or tool is missing, or the request needs something not covered here, stop and ask. Do not substitute another method, such as hand-drawn SVGs, procedural art or a different image tool.

## Ask first

Ask the user before proceeding if any of these apply:

- The request does not say which planets, hulls or buildings to add.
- A new hull or building has no agreed gameplay stats. Art and names do not define stats.
- You want to regenerate or restyle art that already ships.
- The `image_generation` tool is unavailable.
- A name falls under one of the open questions in this guide.

## Planet names

- Use the name of a real exoplanet near Earth. Candidate and disputed planets are allowed. Do not invent names.
- Check that the planet appears in a published catalogue or paper, and give the user the source. Do not rely on memory.
- Write the star name followed by a space and the lowercase planet letter: `Ross 128 b`, `Tau Ceti e`.
- The site ID is the same name in lowercase with hyphens: `ross-128-b`, `tau-ceti-e`.
- Do not reuse an existing name or ID.
- Add the ID and display name to `siteNames` in `packages/sim-core/src/model.ts`. Without an entry, the game shows the raw ID.

## Ship names

Human starting ships store their locked name in mission setup and display as `ESS <Name> (<Class> Mk <n>)`. Other human ships continue to show their class and mark until named. Alien ships and creatures remain unnamed.

The initial roster is fixed: `scanner-1` is `ESS Beagle`, `scout-1` is `ESS Acadia`, `recon` is `ESS Arctowski`, `earth-destroyer` is `ESS Formidable`, `tender-1` is `ESS Rhein`, `tender-2` is `ESS Yellowstone`, `cruiser-1` is `ESS Bahia`, and `destroyer-1` is `ESS Grom`.

- Use the name of a real historic navy ship.
- Draw from many navies. No single navy should dominate the stash. Keep each navy to at most 8 entries in a 140-name batch, or 6 percent, whichever is lower for other batch sizes.
- Spread names across history. Include pre-dreadnought, interwar, Cold War, post-Cold War and modern eras where the ship type fits; do not concentrate the batch in World War II.
- Include names from Europe, Asia, the Americas, Oceania and elsewhere rather than selecting mostly British and U.S. ships.
- Names must be easy for an English speaker to read and say.
- Every name must be unique. Compare names without the prefix and ignore capitalization.
- Reuse a name only after the current pool is exhausted, then add a sequence number after the name: `ESS Enterprise 2`. Destruction does not make a name available again in the same batch.
- Avoid names with negative connotations. Do not use a ship that served a Central Powers navy in World War I or an Axis navy in World War II.
- The exclusion applies to the ship and its service, not to the entire nationality. German, Japanese and other nations' ships from other periods are eligible, except where another prohibited ship makes the specific name ambiguous or inappropriate.
- Replace any historic prefix, such as USS or HMS, with `ESS` (Earth starship).
- Alien ships and creatures do not have names; keep class-and-mark labels.
- The historic ship type must match the game class: destroyers/fast patrol types for small combat, scout/survey/sloop types for small utility, cruisers for class 3 combat, tenders/repair auxiliaries for class 3 utility, battleships for class 4 combat, and carriers for class 4 utility.
- Show the name with its class and mark: `ESS <Name> (<Class> Mk <n>)`.
- For each proposed name, give the user the historic ship, its navy, its period of service and a source.

Any name tied to a specific Central Powers or WWII Axis ship is disallowed. Ask before using another ship that carries the same name when that could create ambiguity.

The pregenerated 140-name stash is in `art/names/ship-names.json`. It has 40 small-combat, 40 small-utility, 20 class-3-combat, 20 class-3-utility, 10 class-4-combat and 10 class-4-utility entries. Small pools are shared by INTERCEPTOR/DESTROYER or SCOUT/SCANNER.

## How the map art works

| Art | Frame key | Frame size | Color |
|---|---|---|---|
| Planet | `planet/<site-id>` | 256 px | Full color |
| Ship | `hull/<HULL_ID>` | 128 px | Neutral silver-white, tinted in game |
| Building | `structure/<BUILDING_ID>` | 128 px | Neutral silver-white, tinted in game |

- Source files are in `art/starmap/`: `build-atlas.py` and the original sheets in `source/`.
- Shipped files are in `packages/web-client/src/assets/starmap/`: `starmap-atlas.webp`, `starmap-atlas.json` and `starmap-nebula.webp`. Never edit these by hand.
- A planet without a frame uses `planet/default`. A ship or building without a frame breaks the map.
- Art belongs to a hull class, not an individual ship. A new ship name or mark needs no new art.

The pregenerated planet manifest is `art/starmap/planet-stash.json`. It contains 15 names and atlas images: six active replacements for the former SVG planets and nine reserved frames. A future planet can use a reserved frame and its model name without regenerating art.

## Making new art

### 1. Generate a new sheet

Keep the existing sheets. Running a prompt again gives different art, so generate only the new items, on a new sheet.

Call `image_generation` with:

- `size`: `1536x1024`
- `input_images`: the matching sheet from `art/starmap/source/` (`planets.png`, `ships.png` or `structures.png`), as the style reference
- `quality`: omit it
- `prompt`: the matching template below

The original sheets used an outside screenshot as their style reference. New art uses our own sheets instead, so check the first result closely for copied designs.

Replace only the parts in `<angle brackets>`, and keep the rest of the wording. Describe surface, colors and features for planets, and shape and function for ships and buildings. Each item must be easy to tell apart from the existing ones.

Always fill the whole grid, because the script expects two rows. If you need fewer items, put them first and describe extra ones in the remaining cells. The script ignores cells you do not name.

**Planets: 3 columns by 2 rows**

```text
Sprite sheet of six original planets for a strategy game star map, in the crisp, richly textured, painterly-3D style of the planets in the reference but with new surface designs. Exact grid of 3 columns by 2 rows, one planet centred in each equal square cell, all perfectly circular full spheres of identical diameter (about 70 percent of cell width), generous empty margin, nothing touching or crossing cell edges. Pure flat black #000000 background, no stars. Consistent key light from the upper left, dark terminator at lower right, thin subtle atmospheric rim. Top row left to right: (1) <description>; (2) <description>; (3) <description>; Bottom row left to right: (4) <description>; (5) <description>; (6) <description>. No rings, no outer glow, no icons, no text, no labels, no grid lines.
```

Descriptions used for the current planets:

- Proxima b: `warm sandy tan-orange rocky world with canyon bands`
- Barnard b: `rusty salmon-red frozen super-Earth with dark cracks and pale ice patches`
- Ross 128 b: `pale lavender-violet temperate world with soft swirling bands`

**Ships: 4 columns by 2 rows**

```text
Sprite sheet of eight original spaceship map tokens for a strategy game, sharing the crisp painterly-3D finish and dark outlines of the icons in the reference, but entirely new designs. Fully transparent background. Exact grid of 4 columns by 2 rows, one ship centred per equal cell, wide empty margins, nothing crossing cells. Strict top-down view, every ship's nose pointing straight UP, left-right symmetrical. Light neutral silver-white hull metal with dark grey panel lines and a dark outline, NO coloured lights, so sprites can be tinted in-engine. Bold chunky silhouettes that stay distinct at 28 pixels. Top row left to right: (1) <HULL description>; (2) <HULL description>; (3) <HULL description>; (4) <HULL description>. Bottom row left to right: (5) <HULL description>; (6) <HULL description>; (7) <HULL description>; (8) <HULL description>. No engine flames, no text, no labels, no grid lines, no shadows.
```

Descriptions used for current ships:

- `INTERCEPTOR small sharp swept-wing dart`
- `TENDER large hauler with four round fuel tanks along a spine`
- `DREADNOUGHT massive heavy wedge slab with many turrets`

**Buildings: 3 columns by 2 rows**

```text
Sprite sheet of six original space-colony structure map tokens for a strategy game, sharing the crisp painterly-3D finish and dark outlines of the icons in the reference, but entirely new designs. Fully transparent background. Exact grid of 3 columns by 2 rows, one structure centred per equal cell, similar visual size, wide empty margins, nothing crossing cells. Slight three-quarter top view. Light neutral silver-white metal with dark grey details and a dark outline, NO coloured lights, so sprites can be tinted in-engine. Bold simple silhouettes that stay distinct at 28 pixels. Top row left to right: (1) <BUILDING description>; (2) <BUILDING description>; (3) <BUILDING description>. Bottom row left to right: (4) <BUILDING description>; (5) <BUILDING description>; (6) <BUILDING description>. No ground, no text, no labels, no grid lines, no shadows.
```

Descriptions used for current buildings:

- `EXTRACTOR mining drill derrick`
- `HABITAT domed living module`
- `BASTION squat hexagonal fortress with cannon turrets`

### 2. Check the sheet

Look at the image and confirm:

- It is 1536x1024 with real transparency: the mode is `RGBA` and the lowest alpha value is 0. The planets prompt asks for black, but the original result was transparent, and the script needs transparency.
- Items are in the requested order, complete, and not touching each other. An item may slightly cross a grid line.
- Planets are full spheres lit from the upper left. Ships point straight up. Ships and buildings are neutral in color.
- There is no text, and nothing looks copied from an existing design.

If it fails, tell the user what is wrong and ask before generating again, since each attempt may use credits. Do not repair it by painting over it or removing the background.

Show the user the accepted sheet and get approval before adding it to the game.

### 3. Add the sheet to the script

First run the unchanged script as shown in [step 4](#4-build-the-atlas). Confirm that both WebP files are identical to the shipped ones and the JSON has the same content. If not, stop and ask.

Save the sheet as `art/starmap/source/<kind>-<number>.png`, for example `planets-2.png`. Then edit `art/starmap/build-atlas.py`:

1. Add an entry at the end of `SHEETS`: file name without `.png`, number of columns, frame keys in grid order, and frame size (256 for planets, 128 for the rest). Leave existing entries in place so their frames do not move.
2. Make room. The atlas has no free planet slots and two free 128 px slots. To add a row, append its positions to the end of the matching list in `slots`, and increase the atlas height in both places it appears: `Image.new` and `meta.size`. Keep the width at 1024.
3. For small or medium hulls, add a `SCALE` entry if the ship looks too large beside the others. Current values run from .78 to .9; large hulls have none.

For example, this adds two planets on a new 256 px row:

```python
# SHEETS, last entry
('planets-2', 3, ['planet/<site-id>', 'planet/<site-id>'], 256),
# slots[256], appended
+ [(c * 256, 640) for c in range(4)]
# atlas height, in both places
896
```

### 4. Build the atlas

Use a temporary Python environment outside the repository. These versions rebuild the current shipped images byte for byte:

```powershell
$venv = "$env:TEMP\gw-venv"
python -m venv $venv
& "$venv\Scripts\python.exe" -m pip install pillow==13.0.0 numpy==2.6.0 scipy==1.18.1
& "$venv\Scripts\python.exe" art\starmap\build-atlas.py
```

The script writes `starmap-atlas.webp`, `starmap-atlas.json` and `starmap-nebula.webp` to `art/starmap/`. After building with the new sheet:

1. Confirm the script lists every new frame with at least one piece.
2. Confirm every existing frame in the JSON has the same position and size as before.
3. Confirm no frames overlap and no art touches its frame edge.
4. Move the two atlas files into `packages/web-client/src/assets/starmap/`.
5. Delete the generated nebula file, which has not changed, and the temporary environment.

### 5. Connect it to the game

**Planet**

- Add the name as described in [Planet names](#planet-names). The atlas frame is found from the site ID, so `art.ts` needs no change.
- Add a matching `case` to `planet()` in `packages/web-client/src/StarMap.tsx`. This simple drawing is used only when WebGL is unavailable; without it, the planet is a plain circle.
- Add the site and its routes to the scenario the user chose. Follow "Shared scenario graph" in `AGENTS.md`. Do not set map positions by hand.

**Ship or building**

- The gameplay definition must use the same ID as the frame key. Hulls are defined in `packages/sim-core/src/rules.ts`.
- Add a fallback icon to `AssetGlyph` in `packages/web-client/src/StarMap.tsx`.
- Check that `displayClass` in `packages/web-client/src/presentation.ts` shows the right class name.
- Follow "Shared unit mechanics" in `AGENTS.md`.

The former six SVG planets are now atlas frames. Do not reintroduce `additionalPlanetAssets`, rasterized SVG textures, or mission-specific planet imports. Keep their simple shared SVG fallback cases in `StarMap.tsx` for WebGL fallback only.

### 6. Verify

- Add the new frame keys to the artwork test in `packages/web-client/fixtures/starmap.test.ts`.
- Run `npm test`, `npm run typecheck`, `npm run build` and `npm run build:offline`.
- Run `npm run test:e2e -- tests/playtest/starmap.spec.ts`.
- View the new art on the map in both the hosted and offline builds. Check that it is clear at map size and distinct from its neighbours. Check ships and buildings in the own, enemy and selected colors.
- Commit the new sheet, the script change and both atlas files together.
