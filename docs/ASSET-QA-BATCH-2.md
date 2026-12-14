# Asset QA, batch 2: The People's Bitcoin

Date: 2026-12-14. Branch `claude/missing-models-3d-assets-d04ad3` (not pushed).

This pass covers every row of [`docs/MISSING-MODELS.md`](MISSING-MODELS.md). That doc's 96 items are 8
characters (rows 1–8), 12 props drawn as boxes or reused models (rows 9–20), 53 code-built prop
keys (row 21) and 23 wearables (row 22).

- **73 keys PASS**, served by **62 new GLBs**. All 11 `sign_*` keys share `models/signpost.glb`,
  which has a blank board; the game paints each sign's label onto it.
- **23 wearables are parked.** They are code-drawn overlays with no GLB route (see "Parked" below).

## Pipeline

1. **Concept art.** Made on Higgsfield `generate_image` with model `auto` (GPT Image), 2K, one image
   per asset.
   - Settings: blank background, front view, subject at 70–90 % of the frame, humanoids in a
     T-pose.
   - The 62 concepts are in
     [`asset-pipeline/peoples-bitcoin/concepts/`](asset-pipeline/peoples-bitcoin/concepts/), at
     1024 px. Contact sheets are in [`qa/c18.jpg`](asset-pipeline/peoples-bitcoin/qa/c18.jpg),
     `c30`, `c42` and `c54`.
   - Two concepts failed QA and were re-rolled once each:
     - `sp_champion` copied the reference Sproto's helmet and scarf.
     - `enemy_extractor` came on a black background.
2. **3D.** Every model was made with Higgsfield 3D `tripo_h3_1_image_to_3d` at **standard**, with
   `face_limit` 1500. Characters went to the Tripo MCP first, as the brief says, but it refused:
   the Tripo account balance is 0.
   - `build_medbay`'s first job failed with "Something went wrong" and was refunded. Its one retry
     passed.
3. **Characters (8).** Each went through these steps:
   1. `tools/turn_glb.py` turns +X to +Z.
   2. Higgsfield `3d_rigging` (Meshy, 24 joints) rigs it at its in-game height.
   3. `tools/fix_foot_weights.py` fixes the foot weights.
   4. `tools/shrink_glb.py` makes the textures 512 px JPEG.
   - All of them carry the bones `src/render/rigged.ts` needs. The left hand is at +x and the toes
     point +Z.
   - The game poses them in code, like the rest of the cast.
4. **Props (54 GLBs).** All headless Blender 5.2:
   - `tools/blender/process_static.py`: welds, fits the footprint (`--fitw`, `--box`), grounds the
     origin at the feet facing +Z, keeps ≤2,000 tris and one material.
   - `tools/blender/prop_idle.py`: bakes a looping `idle` clip on 12 props.
   - `tools/blender/sign_anchor.py`: adds the `label_anchor` node on the blank signpost.
   - `tools/shrink_glb.py`: 512 px JPEG textures.
5. **Compression.** All 62 GLBs were meshopt-compressed (`@gltf-transform/cli@4 meshopt --level
high`), as the README asks. Total: 3.4 MB.
6. **Code.**
   - `src/render/loader.ts` keeps each GLB's clips. Any model with a clip named `idle` gets a mixer
     that starts at a random phase (`src/render/idle.ts`). `src/render/entities.ts` ticks it each
     frame and stops it when the model is swapped.
   - Signpost GLBs get their label painted on `label_anchor` (`labelSign` in
     `src/render/props.ts`).
   - New manifest keys `enemy_grizz` and `corral_stone`. `enemies.json` and `objects.json` now
     point at them instead of reusing `enemy_bear_raider` and `pillar_marble`.

## QA gates

| Gate      | How it was checked                                                                                                                                                                                                                                                 | Result                  |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------- |
| Concept   | Contact sheets checked against each row's description in MISSING-MODELS.md                                                                                                                                                                                         | 62/62 pass (2 re-rolls) |
| Model     | Blender renders of the front and side of every processed GLB ([`qa/p1`–`p5`](asset-pipeline/peoples-bitcoin/qa/p1.jpg), [`rawchars`](asset-pipeline/peoples-bitcoin/qa/rawchars.jpg)); silhouette, scale against the footprint, tris, one material, 512 px texture | 62/62 pass              |
| Rig       | Required Meshy bones present; left hand at +x; toes +Z; height matches the target                                                                                                                                                                                  | 8/8 pass                |
| Animation | Clip named `idle`, one clip per file, last key equal to the first; rendered strips of 4 frames ([`qa/anim2`](asset-pipeline/peoples-bitcoin/qa/anim2.jpg), [`qa/anim3`](asset-pipeline/peoples-bitcoin/qa/anim3.jpg)); `tests/prop-idle.test.ts`                   | 12/12 pass              |
| In game   | Dev build in the built-in browser. `/models.html` (new, dev only) draws each model through the game's own `AssetLoader`: flat shading, scale, sign labels, idle loops, rigged idle pose. One shot of the live start zone. No console errors                        | 62/62 pass              |
| Checks    | `npm run lint`, `npm run typecheck`, `npm test` (82 files, 700 tests), `npm run build`                                                                                                                                                                             | pass                    |

The in-game shots are in [`asset-pipeline/peoples-bitcoin/ingame/`](asset-pipeline/peoples-bitcoin/ingame/).
[`characters-vs-existing.jpg`](asset-pipeline/peoples-bitcoin/ingame/characters-vs-existing.jpg)
stands each new character next to the model it replaces or matches: Morelight, Junior Lobbyist,
Bear Raider and Mr. Grey.

## Status

Row numbers are MISSING-MODELS.md's. Tris and KB are for the shipped (compressed) GLB.

| Row | Key                             | Kind        | Tris | GLB KB | 3D source                                      | Animations                                                                       | In-game shot                                                                                 | Status |
| --- | ------------------------------- | ----------- | ---: | -----: | ---------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------ |
| 1   | `sp_champion`                   | Character   | 2980 |     90 | H3.1 standard + `3d_rigging` (Meshy 24 joints) | Rigged; posed by game code (idle, walk, run, attack, hit, death). No baked clip. | [characters](asset-pipeline/peoples-bitcoin/ingame/characters.jpg)                           | PASS   |
| 2   | `enemy_extractor`               | Character   | 2806 |     68 | H3.1 standard + `3d_rigging` (Meshy 24 joints) | Rigged; posed by game code (idle, walk, run, attack, hit, death). No baked clip. | [characters](asset-pipeline/peoples-bitcoin/ingame/characters.jpg)                           | PASS   |
| 3   | `npc_hatchery_dev`              | Character   | 2960 |     90 | H3.1 standard + `3d_rigging` (Meshy 24 joints) | Rigged; posed by game code (idle, walk, run, attack, hit, death). No baked clip. | [characters](asset-pipeline/peoples-bitcoin/ingame/characters.jpg)                           | PASS   |
| 4   | `npc_morelight_ranch`           | Character   | 2844 |     81 | H3.1 standard + `3d_rigging` (Meshy 24 joints) | Rigged; posed by game code (idle, walk, run, attack, hit, death). No baked clip. | [characters](asset-pipeline/peoples-bitcoin/ingame/characters.jpg)                           | PASS   |
| 5   | `npc_mr_grey`                   | Character   | 2898 |     70 | H3.1 standard + `3d_rigging` (Meshy 24 joints) | Rigged; posed by game code (idle, walk, run, attack, hit, death). No baked clip. | [characters](asset-pipeline/peoples-bitcoin/ingame/characters.jpg)                           | PASS   |
| 6   | `npc_mr_grey_plus_one`          | Character   | 2942 |     75 | H3.1 standard + `3d_rigging` (Meshy 24 joints) | Rigged; posed by game code (idle, walk, run, attack, hit, death). No baked clip. | [characters](asset-pipeline/peoples-bitcoin/ingame/characters.jpg)                           | PASS   |
| 7   | `enemy_grizz`                   | Character   | 2884 |     72 | H3.1 standard + `3d_rigging` (Meshy 24 joints) | Rigged; posed by game code (idle, walk, run, attack, hit, death). No baked clip. | [characters](asset-pipeline/peoples-bitcoin/ingame/characters.jpg)                           | PASS   |
| 8   | `lobbyist_busy`                 | Character   | 2882 |     71 | H3.1 standard + `3d_rigging` (Meshy 24 joints) | Rigged; posed by game code (idle, walk, run, attack, hit, death). No baked clip. | [characters](asset-pipeline/peoples-bitcoin/ingame/characters.jpg)                           | PASS   |
| 9   | `lore_portraits`                | Prop        | 1854 |     78 | H3.1 standard                                  | Static: framed wall; nothing in it moves                                         | [props-1-lore](asset-pipeline/peoples-bitcoin/ingame/props-1-lore.jpg)                       | PASS   |
| 10  | `ranch_camera`                  | Prop        | 1948 |     56 | H3.1 standard                                  | `idle` 7.0 s: head pans ±14°                                                     | [props-1-lore](asset-pipeline/peoples-bitcoin/ingame/props-1-lore.jpg)                       | PASS   |
| 11  | `prop_goggles`                  | Prop        | 1452 |     49 | H3.1 standard                                  | Static: a pickup lying on the ground                                             | [props-1-lore](asset-pipeline/peoples-bitcoin/ingame/props-1-lore.jpg)                       | PASS   |
| 12  | `lore_corkboard`                | Prop        | 1776 |     74 | H3.1 standard                                  | Static: pinned board                                                             | [props-1-lore](asset-pipeline/peoples-bitcoin/ingame/props-1-lore.jpg)                       | PASS   |
| 13  | `lore_tablet`                   | Prop        |  978 |     39 | H3.1 standard                                  | Static: stone                                                                    | [props-1-lore](asset-pipeline/peoples-bitcoin/ingame/props-1-lore.jpg)                       | PASS   |
| 14  | `lore_file`                     | Prop        |  898 |     65 | H3.1 standard                                  | Static: pickup                                                                   | [props-1-lore](asset-pipeline/peoples-bitcoin/ingame/props-1-lore.jpg)                       | PASS   |
| 15  | `lore_paper`                    | Prop        |  956 |     40 | H3.1 standard                                  | Static: pickup                                                                   | [props-1-lore](asset-pipeline/peoples-bitcoin/ingame/props-1-lore.jpg)                       | PASS   |
| 16  | `crate_pack`                    | Prop        | 1482 |     50 | H3.1 standard                                  | Static: pickup                                                                   | [props-1-lore](asset-pipeline/peoples-bitcoin/ingame/props-1-lore.jpg)                       | PASS   |
| 17  | `crate_expedition`              | Prop        | 1914 |     63 | H3.1 standard                                  | Static: crate                                                                    | [props-1-lore](asset-pipeline/peoples-bitcoin/ingame/props-1-lore.jpg)                       | PASS   |
| 18  | `incubator`                     | Prop        | 1406 |     58 | H3.1 standard                                  | `idle` 2.4 s: egg wobbles ±3°                                                    | [props-1-lore](asset-pipeline/peoples-bitcoin/ingame/props-1-lore.jpg)                       | PASS   |
| 19  | `stall_staffs`                  | Prop        | 1894 |     69 | H3.1 standard                                  | Static: shop stall; awning is part of the frame                                  | [props-2-exchange](asset-pipeline/peoples-bitcoin/ingame/props-2-exchange.jpg)               | PASS   |
| 21  | `rack_dusty`                    | Prop        | 1106 |     55 | H3.1 standard                                  | Static: a dead rack: stillness is the point                                      | [props-2-exchange](asset-pipeline/peoples-bitcoin/ingame/props-2-exchange.jpg)               | PASS   |
| 21  | `rack_humming`                  | Prop        | 1102 |     49 | H3.1 standard                                  | `idle` 0.8 s: whole rack hums (3 mm)                                             | [props-2-exchange](asset-pipeline/peoples-bitcoin/ingame/props-2-exchange.jpg)               | PASS   |
| 21  | `rack_liquid`                   | Prop        | 1164 |     57 | H3.1 standard                                  | Static: the coolant is painted into the texture, no separate part to move        | [props-2-exchange](asset-pipeline/peoples-bitcoin/ingame/props-2-exchange.jpg)               | PASS   |
| 21  | `rack_overheated`               | Prop        | 1152 |     47 | H3.1 standard                                  | `idle` 4.0 s: still, then rattles for 0.6 s                                      | [props-2-exchange](asset-pipeline/peoples-bitcoin/ingame/props-2-exchange.jpg)               | PASS   |
| 21  | `board_roadmap`                 | Prop        |  976 |     47 | H3.1 standard                                  | Static: board                                                                    | [props-2-exchange](asset-pipeline/peoples-bitcoin/ingame/props-2-exchange.jpg)               | PASS   |
| 21  | `bank_booth`                    | Prop        | 1344 |     58 | H3.1 standard                                  | Static: booth                                                                    | [props-2-exchange](asset-pipeline/peoples-bitcoin/ingame/props-2-exchange.jpg)               | PASS   |
| 21  | `pillar_marble`                 | Environment |  996 |     35 | H3.1 standard                                  | Static: stone                                                                    | [props-2-exchange](asset-pipeline/peoples-bitcoin/ingame/props-2-exchange.jpg)               | PASS   |
| 21  | `flagpole`                      | Environment |  976 |     46 | H3.1 standard                                  | `idle` 2.0 s: flag swings about the pole                                         | [props-2-exchange](asset-pipeline/peoples-bitcoin/ingame/props-2-exchange.jpg)               | PASS   |
| 21  | `bench_park`                    | Environment |  994 |     51 | H3.1 standard                                  | Static: furniture                                                                | [props-3-park-donors](asset-pipeline/peoples-bitcoin/ingame/props-3-park-donors.jpg)         | PASS   |
| 21  | `statue_gremlin`                | Environment | 1772 |     56 | H3.1 standard                                  | Static: stone statue; the water is one surface with the basin                    | [props-3-park-donors](asset-pipeline/peoples-bitcoin/ingame/props-3-park-donors.jpg)         | PASS   |
| 21  | `tree_oak`                      | Environment | 1456 |     43 | H3.1 standard                                  | `idle` 4.0 s: canopy sways ±1.2°                                                 | [props-3-park-donors](asset-pipeline/peoples-bitcoin/ingame/props-3-park-donors.jpg)         | PASS   |
| 21  | `donor_chicken`                 | Prop        | 1468 |     46 | H3.1 standard                                  | Static: table setting                                                            | [props-3-park-donors](asset-pipeline/peoples-bitcoin/ingame/props-3-park-donors.jpg)         | PASS   |
| 21  | `donor_empty`                   | Prop        | 1470 |     56 | H3.1 standard                                  | Static: empty table                                                              | [props-3-park-donors](asset-pipeline/peoples-bitcoin/ingame/props-3-park-donors.jpg)         | PASS   |
| 21  | `donor_gala`                    | Prop        | 1498 |     49 | H3.1 standard                                  | Static: table setting                                                            | [props-3-park-donors](asset-pipeline/peoples-bitcoin/ingame/props-3-park-donors.jpg)         | PASS   |
| 21  | `donor_yacht`                   | Prop        | 1428 |     73 | H3.1 standard                                  | `idle` 5.0 s: deck rocks ±1.5°                                                   | [props-3-park-donors](asset-pipeline/peoples-bitcoin/ingame/props-3-park-donors.jpg)         | PASS   |
| 21  | `press_podium`                  | Prop        |  938 |     39 | H3.1 standard                                  | Static: the mic is too small to read as moving at game zoom                      | [props-3-park-donors](asset-pipeline/peoples-bitcoin/ingame/props-3-park-donors.jpg)         | PASS   |
| 21  | `terminal`                      | Prop        | 1116 |     52 | H3.1 standard                                  | Static: screen is painted in the texture                                         | [props-3-park-donors](asset-pipeline/peoples-bitcoin/ingame/props-3-park-donors.jpg)         | PASS   |
| 21  | `bunker_hatch`                  | Environment |  984 |     42 | H3.1 standard                                  | Static: closed hatch                                                             | [props-4-bunker-builds](asset-pipeline/peoples-bitcoin/ingame/props-4-bunker-builds.jpg)     | PASS   |
| 21  | `ladder`                        | Environment |  990 |     36 | H3.1 standard                                  | Static: ladder                                                                   | [props-4-bunker-builds](asset-pipeline/peoples-bitcoin/ingame/props-4-bunker-builds.jpg)     | PASS   |
| 21  | `trench_entrance`               | Environment | 1468 |     59 | H3.1 standard                                  | Static: earthwork                                                                | [props-4-bunker-builds](asset-pipeline/peoples-bitcoin/ingame/props-4-bunker-builds.jpg)     | PASS   |
| 21  | `barricade`                     | Environment | 1158 |     51 | H3.1 standard                                  | Static: barricade                                                                | [props-4-bunker-builds](asset-pipeline/peoples-bitcoin/ingame/props-4-bunker-builds.jpg)     | PASS   |
| 21  | `hotspot`                       | Environment |  936 |     62 | H3.1 standard                                  | Static: floor pad; the game draws it as an empty build space                     | [props-4-bunker-builds](asset-pipeline/peoples-bitcoin/ingame/props-4-bunker-builds.jpg)     | PASS   |
| 21  | `build_locker`                  | Environment | 1048 |     41 | H3.1 standard                                  | Static: furniture                                                                | [props-4-bunker-builds](asset-pipeline/peoples-bitcoin/ingame/props-4-bunker-builds.jpg)     | PASS   |
| 21  | `build_medbay`                  | Environment | 1388 |     52 | H3.1 standard                                  | Static: furniture                                                                | [props-4-bunker-builds](asset-pipeline/peoples-bitcoin/ingame/props-4-bunker-builds.jpg)     | PASS   |
| 21  | `build_home_terminal`           | Environment | 1428 |     50 | H3.1 standard                                  | Static: desk; screen is texture                                                  | [props-4-bunker-builds](asset-pipeline/peoples-bitcoin/ingame/props-4-bunker-builds.jpg)     | PASS   |
| 21  | `build_bed`                     | Environment | 1354 |     52 | H3.1 standard                                  | Static: furniture                                                                | [props-4-bunker-builds](asset-pipeline/peoples-bitcoin/ingame/props-4-bunker-builds.jpg)     | PASS   |
| 21  | `build_farm_1`                  | Environment | 1018 |     45 | H3.1 standard                                  | Static: server lights are texture                                                | [props-5-builds-hatchery](asset-pipeline/peoples-bitcoin/ingame/props-5-builds-hatchery.jpg) | PASS   |
| 21  | `build_farm_2`                  | Environment | 1412 |     56 | H3.1 standard                                  | Static: server lights are texture                                                | [props-5-builds-hatchery](asset-pipeline/peoples-bitcoin/ingame/props-5-builds-hatchery.jpg) | PASS   |
| 21  | `build_farm_3`                  | Environment | 1722 |     67 | H3.1 standard                                  | Static: server lights are texture                                                | [props-5-builds-hatchery](asset-pipeline/peoples-bitcoin/ingame/props-5-builds-hatchery.jpg) | PASS   |
| 21  | `build_armory_1`                | Environment | 1464 |     54 | H3.1 standard                                  | Static: weapon rack                                                              | [props-5-builds-hatchery](asset-pipeline/peoples-bitcoin/ingame/props-5-builds-hatchery.jpg) | PASS   |
| 21  | `build_armory_2`                | Environment | 1738 |     58 | H3.1 standard                                  | Static: weapon cabinet                                                           | [props-5-builds-hatchery](asset-pipeline/peoples-bitcoin/ingame/props-5-builds-hatchery.jpg) | PASS   |
| 21  | `build_circle`                  | Environment |  902 |     55 | H3.1 standard                                  | `idle` 20 s: rune disc turns once                                                | [props-5-builds-hatchery](asset-pipeline/peoples-bitcoin/ingame/props-5-builds-hatchery.jpg) | PASS   |
| 21  | `teleport_chamber`              | Environment | 1144 |     47 | H3.1 standard                                  | `idle` 1.6 s: glowing top ring pulses                                            | [props-5-builds-hatchery](asset-pipeline/peoples-bitcoin/ingame/props-5-builds-hatchery.jpg) | PASS   |
| 21  | `signpost` (+ 11 `sign_*` keys) | Environment |  968 |     35 | H3.1 standard                                  | Static: sign; label painted by code                                              | [props-6-academy-signs](asset-pipeline/peoples-bitcoin/ingame/props-6-academy-signs.jpg)     | PASS   |
| 21  | `rowboat`                       | Prop        | 1162 |     52 | H3.1 standard                                  | `idle` 4.0 s: rocks ±3° and bobs                                                 | [props-5-builds-hatchery](asset-pipeline/peoples-bitcoin/ingame/props-5-builds-hatchery.jpg) | PASS   |
| 21  | `bookshelf`                     | Prop        | 1394 |     67 | H3.1 standard                                  | Static: furniture                                                                | [props-5-builds-hatchery](asset-pipeline/peoples-bitcoin/ingame/props-5-builds-hatchery.jpg) | PASS   |
| 21  | `cauldron`                      | Prop        | 1476 |     59 | H3.1 standard                                  | `idle` 1.2 s: brew swells                                                        | [props-6-academy-signs](asset-pipeline/peoples-bitcoin/ingame/props-6-academy-signs.jpg)     | PASS   |
| 21  | `crystal_ball`                  | Prop        | 1142 |     51 | H3.1 standard                                  | `idle` 6.0 s: orb hovers and turns                                               | [props-6-academy-signs](asset-pipeline/peoples-bitcoin/ingame/props-6-academy-signs.jpg)     | PASS   |
| 21  | `long_table`                    | Prop        |  934 |     44 | H3.1 standard                                  | Static: furniture                                                                | [props-6-academy-signs](asset-pipeline/peoples-bitcoin/ingame/props-6-academy-signs.jpg)     | PASS   |
| 21  | `turret`                        | Environment | 1474 |     46 | H3.1 standard                                  | Static: masonry                                                                  | [props-6-academy-signs](asset-pipeline/peoples-bitcoin/ingame/props-6-academy-signs.jpg)     | PASS   |
| 21  | `great_rug`                     | Environment |  966 |     79 | H3.1 standard                                  | Static: flat rug                                                                 | [props-6-academy-signs](asset-pipeline/peoples-bitcoin/ingame/props-6-academy-signs.jpg)     | PASS   |
| 21  | `treasury_gates`                | Environment | 1750 |     64 | H3.1 standard                                  | Static: closed iron gate                                                         | [props-6-academy-signs](asset-pipeline/peoples-bitcoin/ingame/props-6-academy-signs.jpg)     | PASS   |
| 20  | `corral_stone`                  | Prop        |  990 |     38 | H3.1 standard                                  | Static: stone                                                                    | [props-6-academy-signs](asset-pipeline/peoples-bitcoin/ingame/props-6-academy-signs.jpg)     | PASS   |

### Parked: 23 wearables (row 22)

These are not GLBs anywhere in the game. Worn gear is drawn as code-built overlays on the
President's bones (`src/render/rigged.ts`, `src/render/gear.ts`; `ART_GUIDE.md`). The gap is in
code, in two places:

- `dressKeyOf` passes on only the head, body and legs slots.
- `wear()` has no overlay shapes for `glasses`, `top`, `sleeves`, `tie`, `pants` or `pads`.

New meshes would have nowhere to load. Spending about 250 credits on 23 concepts and models would
buy nothing visible until that code exists. See "For the owner to decide".

## Credits

All Higgsfield, logged row by row in `~/games/.asset-ledger.csv`.

| Job                                                |                    Count | Each | Credits |
| -------------------------------------------------- | -----------------------: | ---: | ------: |
| Concept art (`generate_image`, auto/GPT Image, 2K) |          62 + 2 re-rolls |    2 |     128 |
| 3D (`tripo_h3_1_image_to_3d` standard)             | 62 (+1 failed, refunded) |    9 |     558 |
| Rigging (`3d_rigging`, Meshy)                      |                        8 |    5 |      40 |
| **Total**                                          |                          |      | **726** |

- Balance went from 2,664 to **1,938**. The batch cap was 1,300; the floor of 300 was never
  approached.
- Tripo: 0 spent. Its one attempt was refused for its 0 balance.

## For the owner to decide

1. **Wearables (row 22).** Fix the code first: pass the neck, hands and feet slots, and add
   overlay shapes for legs, torso and glasses. Then decide whether any piece needs a GLB.
2. **Prop budgets.** `ART_GUIDE.md` says props are "a few hundred" tris with 64×64 textures.
   This batch followed the brief instead: ≤3k tris (props came out at 900–1,950) and 512 px JPEG.
   Each prop is 35–80 KB. Either update ART_GUIDE.md or ask for a lighter pass.
3. **Signs.** All 12 signs share one blank-board GLB; code paints the two label lines. The
   alternative is a GLB per sign with the text in the mesh.
4. **Server Farm space.** The 2×1 Server Farm space shows the 1-tile `hotspot` pad in the middle
   of its footprint. A 2×1 pad would need its own key.
5. **Character choices.** Each was taken from the description, with no style sheet to follow:
   - The Greys have large pointed ears.
   - Morelight at the Ranch wears a brown cowboy hat.
   - The Grizz is a darker, larger bear (2.4 m) with a back zip.
   - The Busy Lobbyist has its own model. It no longer reuses the Junior Lobbyist.
   - Extractor and Grey +1 are rigged at their final height, so their 1.05 scale was removed.
6. **Footprint fits.** Props are fitted to their tile footprint, which makes some lower than the
   concept's proportions suggest:
   - The bunk bed and locker are about 1 m tall.
   - The tree, flagpole, pillar and fountain overhang their tile a little.
     Say if any should be bigger.
7. **Build circle.** It shows a glowing pentagram with rune-like glyphs. Keep it, or ask for a
   plainer circle?
