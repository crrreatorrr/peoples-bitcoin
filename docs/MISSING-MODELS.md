# Missing 3D models

**Date:** 2026-12-10. **Checked against:** `main` at `d3f0cdc` (`d3f0cdcabb6a919968ad6decdf58163c7c401faa`,
"List the art tasks found in the gameplay QA pass (#66)").

This doc supersedes `docs/ART-TASKS.md` for models.

**How this was searched.** Everything below comes from the code and the files at that commit, not
from earlier notes. I parsed `src/config/assets.manifest.json` (298 entries) and checked every
`path`, `sprite` and `pixel` against `src/assets/` (374 file references), then grepped the whole
repo (outside `node_modules` and `.git`) for `.glb`, `.gltf`, `.fbx`, `.obj` and `.vrm` paths. I
followed every model id the game draws: `model` in `enemies.json`, `npcs.json`, `sprotos.json`
and `objects.json` (including `depleted` and `builds` swaps), terrain in `zones.json`, and the
call sites in `src/render/entities.ts`, `src/render/world.ts` and `src/render/chatheads.ts`. Each
id was traced through `src/render/loader.ts` to what it really draws: a GLB, a code-built
character (`src/render/actors.ts`), or a code-built prop (`src/render/placeholders.ts`,
`src/render/props.ts`). I read the JSON chunk of all 42 GLBs for skins, the bone names
`src/render/rigged.ts` needs, triangle counts, animation clips and texture sizes. I checked held
gear and worn armor in `src/render/gear.ts` against `items.json`. I placed every object, NPC and
enemy in its zone from `zones.json`. I then checked the claims in `ART_GUIDE.md`, `DESIGN.md`,
`DECISIONS.md`, `TODO.md`, `README.md`, `CHANGELOG.md`, the handoff files and `docs/` (including
`docs/ART-TASKS.md`). Owner decisions in `DECISIONS.md` that pick a reused model on purpose are
listed under "Checked and fine", not as gaps. The six code-built characters were also looked at on
the dev gait page (`gait.html`, Vite on port 5391, not the owner's stack).

## Summary

Counts: **1 file missing, 19 placeholders (items 2–20: five code-built characters, three reused
models, nine generic boxes, two props drawn with another object's builder), 33 code-built prop
builders covering 53 manifest keys with no GLB (item 21), and 1 partial (item 22).**

"Where" names the zone and tile (x, y) from `src/data/zones.json`.

| #   | Model (manifest key)                                                                           | Kind                                | Status                                                                           | Where it appears                                   |
| --- | ---------------------------------------------------------------------------------------------- | ----------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------- |
| 1   | `sp_champion` (Champion Sproto)                                                                | Sproto (relic summon)               | **File missing** (`models/sp_champion.glb`)                                      | Summoned beside the player, any zone               |
| 2   | `enemy_extractor` (The Extractor)                                                              | Boss                                | Placeholder: code-built humanoid                                                 | Hatchery (12, 4), quest "The Hatchery"             |
| 3   | `npc_hatchery_dev` (Dev Yolk)                                                                  | NPC                                 | Placeholder: code-built humanoid                                                 | Hatchery (14, 10)                                  |
| 4   | `npc_morelight_ranch` (Morelight at the Ranch)                                                 | NPC                                 | Placeholder: code-built humanoid (his GLB exists but this entry does not use it) | Ranch (10, 10)                                     |
| 5   | `npc_mr_grey` (Mr. Grey)                                                                       | NPC                                 | Placeholder: code-built humanoid                                                 | Treasury west garden (6, 20)                       |
| 6   | `npc_mr_grey_plus_one` (Mr. Grey (+1))                                                         | NPC                                 | Placeholder: code-built humanoid                                                 | Treasury west garden (9, 20)                       |
| 7   | none; `enemy_grizz` uses `enemy_bear_raider` (The Grizz)                                       | Boss                                | Placeholder: reused model (an ordinary Bear Raider)                              | Ranch (17, 5), quest "Live from the Sproto Ranch"  |
| 8   | `lobbyist_busy` (Busy Lobbyist)                                                                | NPC state (gather object)           | Placeholder: reused model (`lobbyist_junior.glb`)                                | Treasury lobby, (45–51, 24–34), after "Do a favor" |
| 9   | `lore_portraits` (Hall of Presidents)                                                          | Prop (5×1 wall)                     | Placeholder: generic box                                                         | Treasury (15, 5)                                   |
| 10  | `ranch_camera` (Broadcast Camera)                                                              | Prop                                | Placeholder: generic box                                                         | Ranch (9, 11)                                      |
| 11  | `prop_goggles` (Space Goggles)                                                                 | Prop / pickup (Take)                | Placeholder: generic box                                                         | Treasury (32, 30)                                  |
| 12  | `lore_corkboard` (Morelight's Corkboard)                                                       | Prop                                | Placeholder: generic box                                                         | Treasury (30, 30)                                  |
| 13  | `lore_tablet` (Tartarian Tablets I–III, Sproto Power Fragment)                                 | Prop                                | Placeholder: generic box                                                         | Bunker, Academy, Ranch, Hatchery                   |
| 14  | `lore_file` (5 lore files)                                                                     | Prop                                | Placeholder: generic box                                                         | Treasury, Trenches, Academy, Ranch, Hatchery       |
| 15  | `lore_paper` (9 lore papers)                                                                   | Prop                                | Placeholder: generic box                                                         | Treasury, Trenches, World Out There, Hatchery      |
| 16  | `crate_pack` (Abandoned Pack)                                                                  | Prop                                | Placeholder: generic box                                                         | Trenches (23, 52)                                  |
| 17  | `crate_expedition` (Expedition Crate)                                                          | Prop                                | Placeholder: generic box                                                         | Trenches (14, 119)                                 |
| 18  | `incubator` (Tartarian Incubator)                                                              | Prop                                | Placeholder: drawn with the teleport chamber builder                             | Hatchery (8, 6), (15, 6), (17, 4)                  |
| 19  | `stall_staffs` (Kundalina's Stall)                                                             | Prop (shop)                         | Placeholder: drawn with the bank booth builder                                   | Academy (22, 40)                                   |
| 20  | none; `obj_corral_stone` uses `pillar_marble` (Corral Stone)                                   | Prop                                | Placeholder: reused model (the Treasury's marble pillar)                         | Ranch (13, 5)                                      |
| 21  | 53 prop keys over 33 builders (racks, trees, signs, bunker builds, academy furniture and more) | Props, buildings, vehicle (rowboat) | Placeholder: purpose-built in code, no GLB                                       | Every zone; table in section 21                    |
| 22  | Worn gear on `player_president` (23 wearables)                                                 | Armor overlays                      | **Partial**: 23 of 40 wearables never show on the President                      | Player and other players, any zone                 |

## 1. `sp_champion`: Champion Sproto (file missing)

- **Expected asset:** `src/assets/models/sp_champion.glb`, manifest key `sp_champion`
  (`src/config/assets.manifest.json:1269`, `"path"` at line 1288).
- **Spec in the repo:**
  - Look and rules: `ART_GUIDE.md:132-140`. Stocky Sproto: blue at the back of the head, yellow
    face, blue quills with yellow stripes, droopy eyes, red clown nose, a gold championship belt
    with a round wave-emblem plate (the invented Tidebreaker title, no real belt or logo), red
    fighting wraps. Rig it at the Sprotos' height with scale 1 and empty hands. Keep `right: rock`
    in the `look`, because the held rock comes from `gear.ts` (`src/render/gear.ts:307`, `:476`).
  - Height: Sprotos are about 1.1 units (`ART_GUIDE.md:24`). Origin at the feet, facing +Z
    (`ART_GUIDE.md:25`).
  - Budget: characters about 3k triangles, one 512 px JPEG texture (`ART_GUIDE.md:19-20`). The
    five shipped Sproto GLBs measure 2,778 to 2,934 triangles, each with one 512×512 JPEG,
    meshopt-compressed (command below). `DESIGN.md:396` still says "Sprotos ≤ 1.5k tris"; none of
    the shipped Sprotos meets that. `docs/ART-TASKS.md:24` credits the 1.5k figure to
    `ART_GUIDE.md`, which does not contain it.
  - Rig: the Meshy skeleton. `isRigged` needs `Hips`, `Spine`, `Spine01`, `Spine02`, `Head`,
    `Left/RightArm`, `Left/RightForeArm`, `Left/RightHand`, `Left/RightUpLeg`, `Left/RightLeg`,
    `Left/RightFoot` and `Left/RightToeBase` (`src/render/rigged.ts:20-45`, `:91-95`). Without all
    of them the model is drawn as one hopping body (`ART_GUIDE.md:34`, `src/render/loader.ts:233`).
    Fix the foot weights with `tools/fix_foot_weights.py` (`ART_GUIDE.md:103-106`,
    `DECISIONS.md:658` "Foot rigs for the whole cast").
  - Animation clips: none needed. Clips in a GLB are ignored and every pose is procedural
    (`ART_GUIDE.md:31-33`). No manifest entry uses the `clips` field (`src/render/loader.ts:46`).
  - Pipeline: `ART_GUIDE.md:92-111`. Compress as in `README.md:229-231`.
- **Drawn today:** the code-built humanoid from the entry's `look`: `head: sproto`, blue skin and
  clothes, `back: spines`, `titleBelt`, red `hands`, `right: rock`, `headSize` 1.6, `legs` 0.55
  (`src/config/assets.manifest.json:1269-1289`, built by `buildActor` at
  `src/render/actors.ts:160`). The loader skips the missing GLB because the entry also has a
  `placeholder` (`src/render/loader.ts:124-132`), so there is no 404. The UI sprite
  `src/assets/sprites/sp_champion.png` (147×192) exists.
- **How to see it:**
  - In game: the player's hub account must own the Tidebreaker Belt (`tidebreaker_belt`) or the
    hub item `pb_summon_champion_sproto` (`src/sim/sprotos.ts:64-73`). With no Sproto out, open
    the Summoning tab and press Summon on Champion Sproto (`src/ui/tabs.ts:404-405`, `:489`).
    Standalone play has no relics.
  - Without the hub: start Vite on a free port (not 5173) and open
    `/play/peoples-bitcoin/gait.html?model=sp_champion&view=front`. The dev gait page draws
    the code-built character when no GLB exists (`src/dev/gait.ts:87-93`).
- **Evidence:**
  - `ls src/assets/models/sp_champion.glb` prints "No such file or directory".
  - The 374-file check: `python3 -c "import json,os;m=json.load(open('src/config/assets.manifest.json'));print([(k,f,v[f]) for k,v in m.items() for f in ('path','sprite','pixel') if f in v and not os.path.exists('src/assets/'+v[f])])"`
    prints only `('sp_champion', 'path', 'models/sp_champion.glb')`.
  - Data: `src/data/sprotos.json:133-136`.

## 2. `enemy_extractor`: The Extractor (placeholder, code-built boss)

- **Expected asset:** no file is registered. The manifest key is `enemy_extractor`
  (`src/config/assets.manifest.json:2143`). It has a `placeholder` and a `look` but no `path`. A
  GLB at, for example, `models/enemy_extractor.glb` would need a `"path"` added.
- **Spec in the repo:** a character GLB per `ART_GUIDE.md:19-20` (about 3k triangles, one 512 px
  JPEG) and `:24-33` (bosses up to about 2.5 units, Meshy skeleton, rigged at in-game height so
  the manifest needs no `scale`; today's entry has `scale` 1.05). `DESIGN.md:396` gives bosses
  ≤ 6k tris. The look the code draws: grey skin, dark glowing `eyes`, bald, grey suit, white
  shirt, dark tie, `right: briefcase`, `headSize` 1.25. The examine reads "Grey suit, grey face,
  very large eyes" (`src/data/enemies.json:881`). He is a gun-type boss that holds a briefcase,
  so keep `right: briefcase` in the `look` for a rigged GLB (`src/render/loader.ts:76-80`).
- **Drawn today:** a code-built humanoid in a grey suit with a briefcase (`buildActor`,
  `src/render/actors.ts:160`). Seen on the gait page.
- **How to see it:** finish "Live from the Sproto Ranch", then "The Hatchery" (`quest_hatchery`)
  until the step `extractor`. He spawns at Hatchery (12, 4) (`src/data/zones.json:2290`). To
  reach the Hatchery, take Hatchery Road at World Out There (21, 10)
  (`src/data/zones.json:1493`). Or open `gait.html?model=enemy_extractor`.
- **Evidence:** `src/config/assets.manifest.json:2143`; `src/data/enemies.json:881-891` (`boss`
  with Rug Puller adds); `src/data/zones.json:2290`; `src/render/loader.ts:228-236`.

## 3. `npc_hatchery_dev`: Dev Yolk (placeholder, code-built NPC)

- **Expected asset:** no file is registered. The manifest key is `npc_hatchery_dev`
  (`src/config/assets.manifest.json:2130`), with no `path`.
- **Spec in the repo:** a human character GLB per `ART_GUIDE.md:19-20` and `:24-33` (about 1.8
  units, Meshy skeleton). The look the code draws: yellow hoodie (`top` `#f2c11e`, `hood`), dark
  trousers, white shoes, brown hair, round glasses, a headset, `left: tablet`. Keep
  `left: tablet` for a rigged GLB.
- **Drawn today:** a code-built humanoid in a yellow hoodie holding a tablet. Seen on the gait
  page.
- **How to see it:** the Hatchery at (14, 10) (`src/data/zones.json:2265`), reached by Hatchery
  Road at World Out There (21, 10). Or open `gait.html?model=npc_hatchery_dev`.
- **Evidence:** `src/config/assets.manifest.json:2130-2142`; `src/data/npcs.json:1937`.

## 4. `npc_morelight_ranch`: Morelight at the Ranch (placeholder, code-built NPC)

- **Expected asset:** no file is registered for this key
  (`src/config/assets.manifest.json:2111`, no `path`). Morelight's own rigged GLB,
  `models/npc_morelight.glb`, exists and is used by `npc_morelight` (line 58) and by
  `npc_morelight_outside`.
- **Spec in the repo:** the same character as `npc_morelight`: the same `look` and `scale` 1.16,
  plus `hat: boonie` in `#8a5a2b`. For a rigged GLB the loader reads only `left`, `right` and
  `pose` from an entry's `look` (`src/render/loader.ts:76-80`; `ART_GUIDE.md:55`). Pointing this
  key at `npc_morelight.glb` would therefore drop the boonie hat. A ranch Morelight needs the hat
  in the mesh, or a code change.
- **Drawn today:** a code-built Morelight with a boonie hat and clipboard. Side by side on the
  gait page it is visibly a different body from his GLB in the Treasury.
- **How to see it:** the Sproto Ranch at (10, 10) (`src/data/zones.json:2140`). Reach it by the
  Dirt Trail at World Out There (2, 10) (`src/data/zones.json:1483`). Or compare
  `gait.html?model=npc_morelight_ranch` with `gait.html?model=npc_morelight`.
- **Evidence:** `src/config/assets.manifest.json:58-75` and `:2111-2129`;
  `src/data/npcs.json:1833`. `docs/cutscene-art/cutscenes/act-1-waking.md:158` also mentions
  "Morelight's ranch model".

## 5. `npc_mr_grey`: Mr. Grey (placeholder, code-built NPC)

- **Expected asset:** no file is registered. The manifest key is `npc_mr_grey`
  (`src/config/assets.manifest.json:2254`), with no `path`.
- **Spec in the repo:** a human character GLB per `ART_GUIDE.md:19-20` and `:24-33`. The look the
  code draws: grey skin and hair, bald, grey suit, light shirt, dark tie, dark trousers, black
  shoes, shades. He holds nothing.
- **Drawn today:** a code-built grey man in a grey suit and shades. Seen on the gait page.
- **How to see it:** the Treasury west garden at (6, 20), from the first day
  (`src/data/zones.json:584`; `DECISIONS.md:1371`). Or open `gait.html?model=npc_mr_grey`.
- **Evidence:** `src/config/assets.manifest.json:2254-2267`; `src/data/npcs.json:2034`. Added in
  `7092cb6` (#53, 2026-12-01).

## 6. `npc_mr_grey_plus_one`: Mr. Grey (+1) (placeholder, code-built NPC)

- **Expected asset:** no file is registered. The manifest key is `npc_mr_grey_plus_one`
  (`src/config/assets.manifest.json:2268`), with no `path`.
- **Spec in the repo:** as for Mr. Grey, with `scale` 1.05, aviators, and a grey `coat`.
- **Drawn today:** a code-built grey man with a coat and aviators. Seen on the gait page.
- **How to see it:** the Treasury west garden at (9, 20) (`src/data/zones.json:589`). Or open
  `gait.html?model=npc_mr_grey_plus_one`.
- **Evidence:** `src/config/assets.manifest.json:2268-2283`; `src/data/npcs.json:2048`.

## 7. The Grizz (placeholder, reused Bear Raider)

- **Expected asset:** none. `enemy_grizz` has no manifest key of its own: its `model` is
  `enemy_bear_raider` (`src/data/enemies.json:848`). A new model needs a new manifest key and a
  data edit, not only a file.
- **Spec in the repo:** a boss (`boss: {}`, level 62, 240 HP) that fears
  `gun_gremlin_blaster` and `staff_archmage`. The examine says the zip down its back is a normal
  bear feature, and that it was sent to make Morelight's disappearance look natural
  (`src/data/enemies.json:845`). The general budget is `ART_GUIDE.md:20`, `:24` (bosses up to
  about 2.5 units).
- **Drawn today:** exactly the Bear Raider GLB at scale 1 (`models/enemy_bear_raider.glb`,
  `src/config/assets.manifest.json:1056`). An ordinary Bear Raider also stands in the same zone,
  at Ranch (3, 15) (`src/data/zones.json:2156`), so the boss and the regular enemy look the same.
  The owner's reuse decision (`DECISIONS.md:322-324`) names six bosses; the Grizz is not one of
  them.
- **How to see it:** finish The Way Out, then start "Live from the Sproto Ranch"
  (`quest_sproto_ranch`) and reach the step `grizz`. He spawns at Ranch (17, 5), which the map
  marks with the boss icon (`src/data/zones.json:2147`, `:2156`).
- **Evidence:** `src/data/enemies.json:845-848`; `src/data/zones.json:2147`.

## 8. `lobbyist_busy`: Busy Lobbyist (placeholder, reused model)

- **Expected asset:** manifest key `lobbyist_busy` (`src/config/assets.manifest.json:688`). Its
  `path` is `models/lobbyist_junior.glb` (line 701), the Junior Lobbyist's mesh.
- **Spec in the repo:** the entry's `look` describes a different person: a grey suit
  (`top` `#5b5f66`) on the phone (`left: phone`, `pose: phone`). It has its own UI sprite,
  `sprites/lobbyist_busy.png`. For a rigged GLB only `left` and `pose` survive
  (`src/render/loader.ts:76-80`).
- **Drawn today:** when any lobbyist is used ("Do a favor"), it is swapped for `lobbyist_busy`
  until it recovers (`src/data/objects.json:97`, `:111`, `:125`;
  `src/render/entities.ts:295-297`). The K Street Veteran and the Shadow Broker therefore turn
  into the Junior Lobbyist's body, holding a phone, while busy. No decision explains this reuse.
- **How to see it:** in the Treasury, use "Do a favor" on the Shadow Broker (48, 34) or a K
  Street Veteran (46, 29) or (50, 29) and watch the model change.
- **Evidence:** `src/config/assets.manifest.json:688-702`; `src/data/objects.json:87-125`.

## 9–17. Props drawn as a generic box

All nine keys use `"placeholder": "prop"`. That builder is one 0.8 × `height` × 0.8 box in the
entry's colour with a lighter lid (`src/render/placeholders.ts:228-234`, reached from line 90).
None has a `path` or a sprite. Spec for each: props "a few hundred" triangles
(`ART_GUIDE.md:20`), 64×64 textures for code-built props (`ART_GUIDE.md:18`), 1 unit = 1 tile,
origin at the feet, centered on the footprint, facing +Z (`ART_GUIDE.md:24-26`). Adding
`"path": "models/<key>.glb"` to the entry swaps it with no code change (`ART_GUIDE.md:47`). An
object's footprint is centered at `x + width/2`, `y + height/2` (`src/render/entities.ts:115`).

### 9. `lore_portraits`: Hall of Presidents

- **Key:** `src/config/assets.manifest.json:2214` (`height` 1.4).
- **Object:** `obj_hall_presidents`, **5 tiles wide** (`src/data/objects.json:1013-1021`). The
  examine describes a row of official portraits with scratched-out faces, brass date plates and
  a last clean frame.
- **Drawn today:** one 0.8 × 1.4 × 0.8 tan box in the middle of a 5-tile footprint.
- **How to see it:** Treasury west hall at (15, 5) (`src/data/zones.json:522`;
  `DECISIONS.md:1370`).

### 10. `ranch_camera`: Broadcast Camera

- **Key:** `src/config/assets.manifest.json:2184` (`height` 1.4).
- **Object:** `obj_ranch_camera` (`src/data/objects.json:797`). "The Sproto Ranch Show camera.
  The red light is always on."
- **Drawn today:** a dark 1.4-unit box.
- **How to see it:** Ranch (9, 11) (`src/data/zones.json:2103`).

### 11. `prop_goggles`: Space Goggles

- **Key:** `src/config/assets.manifest.json:2219` (`height` 0.25).
- **Object:** `obj_space_goggles`, with a "Take" action (`src/data/objects.json:1023`;
  `DECISIONS.md:1372`).
- **Drawn today:** a small pale-blue box. As an inventory item the goggles use their icon.
- **How to see it:** Treasury south lawn (32, 30) (`src/data/zones.json:527`).

### 12. `lore_corkboard`: Morelight's Corkboard

- **Key:** `src/config/assets.manifest.json:2209` (`height` 1.1).
- **Object:** `obj_corkboard` (`src/data/objects.json:1004`), "String in five colors, and one
  card with nothing written on it."
- **Drawn today:** a brown 1.1-unit box.
- **How to see it:** Treasury, beside Morelight, at (30, 30) (`src/data/zones.json:517`).

### 13. `lore_tablet`: stone tablets

- **Key:** `src/config/assets.manifest.json:2204` (`height` 0.7).
- **Objects:** Tartarian Tablet I, II and III, and the Sproto Power Fragment
  (`src/data/objects.json:914`, `:932`, `:968`, `:950`).
- **Drawn today:** a grey 0.7-unit box.
- **How to see it:** Bunker (10, 8), Academy (25, 17), Ranch (14, 6), Hatchery (10, 6)
  (`src/data/zones.json:1392`, `:1912`, `:2128`, `:2243`).

### 14. `lore_file`: folders and ledgers

- **Key:** `src/config/assets.manifest.json:2199` (`height` 0.18).
- **Objects:** Lockdown Act Draft 3, Captain's Orders, Bursar's Ledger, Field Order: Operation
  GRIZZ, Extractor's Invoice (`src/data/objects.json:869`, `:905`, `:941`, `:959`, `:977`).
- **Drawn today:** a flat tan box.
- **How to see it:** Treasury (23, 48), Trenches (15, 10), Academy (33, 5), Ranch (4, 4),
  Hatchery (18, 4) (`src/data/zones.json:507`, `:1017`, `:1917`, `:2133`, `:2248`).

### 15. `lore_paper`: loose papers

- **Key:** `src/config/assets.manifest.json:2194` (`height` 0.12).
- **Objects:** nine papers, from the Grey Memo to the Printer Log Final Page
  (`src/data/objects.json:842-995`).
- **Drawn today:** a flat off-white box.
- **How to see it:** for example the Grey Memo at Treasury (26, 11) (`src/data/zones.json:492`).
  The other placements are at `src/data/zones.json:497`, `:502`, `:512`, `:1007`, `:1012`,
  `:1503`, `:2253`, `:2258`.

### 16. `crate_pack`: Abandoned Pack

- **Key:** `src/config/assets.manifest.json:1867` (`height` 0.35).
- **Object:** `obj_abandoned_pack` (`src/data/objects.json:640`).
- **Drawn today:** a green 0.35-unit box, not a pack.
- **How to see it:** Trenches (23, 52) (`src/data/zones.json:992`).

### 17. `crate_expedition`: Expedition Crate

- **Key:** `src/config/assets.manifest.json:1862` (`height` 0.6).
- **Object:** `obj_expedition_crate` (`src/data/objects.json:613`).
- **Drawn today:** a brown 0.6-unit box with a lid. It reads as a crate, but it is the same
  generic builder.
- **How to see it:** Trenches start camp (14, 119) (`src/data/zones.json:977`).

## 18. `incubator`: Tartarian Incubator (placeholder, another object's builder)

- **Expected asset:** manifest key `incubator` (`src/config/assets.manifest.json:2189`), with no
  `path`.
- **Spec in the repo:** a 1×1 scenery object (`src/data/objects.json:824-827`). The examine: "A
  warm stone egg-cradle with no power cable." General prop spec: `ART_GUIDE.md:18-26`.
- **Drawn today:** `"placeholder": "chamber"`, so it is built by `teleportChamber`
  (`src/render/props.ts:60-61`, `:494-512`): a steel booth with glowing doors and status lights,
  1.8 units square at the base and about 2.7 units tall, recoloured sand and gold. That is a 2×2
  teleport chamber on a 1×1 tile, and it has a power-and-lights look the examine contradicts.
- **How to see it:** Hatchery (8, 6), (15, 6) and (17, 4) (`src/data/zones.json:2228`, `:2233`,
  `:2238`).
- **Evidence:** compare with `teleport_chamber` (`src/config/assets.manifest.json:1407`), whose
  objects are 2×2 (`src/data/objects.json:573`, `:584`).

## 19. `stall_staffs`: Kundalina's Stall (placeholder, another object's builder)

- **Expected asset:** manifest key `stall_staffs` (`src/config/assets.manifest.json:2005`), with
  no `path`.
- **Spec in the repo:** a shop object ("Trade": "Staffs, hats, robes and crates of COOM",
  `src/data/objects.json:667-670`). General prop spec: `ART_GUIDE.md:18-26`.
- **Drawn today:** `"placeholder": "booth"`, the Treasury bank booth builder
  (`src/render/placeholders.ts:88-89`, `:236-250`) in purple and gold.
- **How to see it:** Moonward Academy (22, 40), beside the Staffwright (`src/data/zones.json:1602`).

## 20. Corral Stone (placeholder, reused pillar)

- **Expected asset:** none. `obj_corral_stone` has no manifest key of its own. Its `model` is
  `pillar_marble` (`src/data/objects.json:806-809`), the Treasury's marble pillar
  (`src/config/assets.manifest.json:127`). A new model needs a new key and a data edit.
- **Spec in the repo:** the examine: "An old cornerstone poking out of the corral mud, carved
  with stars. The Sprotos sleep on it." General prop spec: `ART_GUIDE.md:18-26`.
- **Drawn today:** the marble pillar (`src/render/placeholders.ts:136`).
- **How to see it:** Ranch (13, 5) (`src/data/zones.json:2108`). The pillar it borrows stands in
  the Treasury hall at (24, 7) and three other tiles.

## 21. Props and buildings purpose-built in code (placeholder, no GLB)

These props have their own builders and look like what they are. Per the repo they are still
placeholders: `DESIGN.md:33` (Hard Rule 5, every model is a placeholder until final art),
`DESIGN.md:392-396` (final art to come as GLBs), `DESIGN.md:360` (Treasury "placeholder buildings,
racks"), and the manifest field itself, `placeholder` = "Model built in code"
(`ART_GUIDE.md:44`). None has a `path`. Adding `"path": "models/<key>.glb"` replaces the builder
with no code change (`ART_GUIDE.md:22`, `:47`; `src/render/loader.ts:209-224`).

Shared spec: props "a few hundred" triangles (`ART_GUIDE.md:20`); 1 unit = 1 tile, origin at the
feet, centered on the whole footprint, facing +Z (`ART_GUIDE.md:24-26`). The 64×64 texture rule
(`ART_GUIDE.md:18`) is for code-built props; the guide gives no texture size for prop GLBs.
`DESIGN.md:396` asks for a 64×64 palette texture for final art. "UI sprite" means a 2D PNG for
menus that exists for every key; it is never drawn in the world (`ART_GUIDE.md:48`). Line numbers
in the keys column are in `src/config/assets.manifest.json`. One builder can serve several keys
(variants or labels), and an artist may treat it as one model.

How to see them: walk the zone. Swap keys appear in place of their object: `rack_overheated` when
a rack is mined out, `donor_empty` when a donor table is spent (`src/data/objects.json:3-73`).
The `build_*` keys appear on a Bunker Space once built (`src/render/entities.ts:298`).

| Builder (`placeholder`) | Manifest keys                                                                        | Objects (footprint if not 1×1)                                            | Where (placed count)                                     | Builder code                     | UI sprite |
| ----------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------- | --------- |
| `rack`                  | `rack_dusty` (90), `rack_humming` (96), `rack_liquid` (102), `rack_overheated` (108) | Dusty, Humming and Liquid-Cooled Server Racks; the Overheated swap        | Treasury (19)                                            | `src/render/placeholders.ts:97`  | yes       |
| `board`                 | `board_roadmap` (115)                                                                | RoadMap to $100bn 2×1                                                     | Treasury (1)                                             | `src/render/placeholders.ts:194` | yes       |
| `booth`                 | `bank_booth` (121)                                                                   | Bank Booth                                                                | Treasury (3)                                             | `src/render/placeholders.ts:236` | yes       |
| `pillar`                | `pillar_marble` (127)                                                                | Marble Pillar (and the Corral Stone, section 20)                          | Treasury (4), Ranch (1)                                  | `src/render/placeholders.ts:136` | yes       |
| `flagpole`              | `flagpole` (132)                                                                     | Flagpole                                                                  | Treasury, Academy (4)                                    | `src/render/placeholders.ts:158` | yes       |
| `bench`                 | `bench_park` (138)                                                                   | Park Bench                                                                | Treasury, World Out There, Academy, Ranch (6)            | `src/render/placeholders.ts:145` | yes       |
| `gremlin`               | `statue_gremlin` (143)                                                               | Gremlin Fountain                                                          | Treasury (1)                                             | `src/render/placeholders.ts:176` | yes       |
| `tree`                  | `tree_oak` (148)                                                                     | Swamp Oak                                                                 | Treasury, World Out There, Academy, Ranch (27)           | `src/render/placeholders.ts:126` | yes       |
| `donor`                 | `donor_chicken` (650), `donor_empty` (656), `donor_gala` (662), `donor_yacht` (668)  | Rubber Chicken Dinner, Gala Table, Yacht Party Deck; the Empty Table swap | Treasury (6)                                             | `src/render/props.ts:95`         | yes       |
| `podium`                | `press_podium` (734)                                                                 | Press Podium                                                              | Treasury (2)                                             | `src/render/props.ts:159`        | yes       |
| `terminal`              | `terminal` (739)                                                                     | Trading Terminal                                                          | Treasury, Hatchery (3)                                   | `src/render/props.ts:175`        | yes       |
| `hatch`                 | `bunker_hatch` (744)                                                                 | Bunker Hatch                                                              | Treasury (1)                                             | `src/render/props.ts:198`        | yes       |
| `ladder`                | `ladder` (749)                                                                       | Ladder, Supply Ladder                                                     | Bunker, Trenches (2)                                     | `src/render/props.ts:220`        | yes       |
| `trench`                | `trench_entrance` (754)                                                              | Trench Entrance                                                           | Treasury (1)                                             | `src/render/props.ts:233`        | yes       |
| `barricade`             | `barricade` (759)                                                                    | Barricade                                                                 | Trenches (3)                                             | `src/render/props.ts:252`        | yes       |
| `hotspot`               | `hotspot` (764)                                                                      | The seven empty Bunker Spaces (Server Farm Space 2×1)                     | Bunker (7)                                               | `src/render/props.ts:290`        | yes       |
| `locker`                | `build_locker` (769)                                                                 | Built Storage Space                                                       | Bunker                                                   | `src/render/props.ts:312`        | yes       |
| `medbay`                | `build_medbay` (774)                                                                 | Built Med Bay Space                                                       | Bunker                                                   | `src/render/props.ts:326`        | yes       |
| `desk`                  | `build_home_terminal` (779)                                                          | Built Terminal Space                                                      | Bunker                                                   | `src/render/props.ts:349`        | yes       |
| `bunkbed`               | `build_bed` (784)                                                                    | Built Bed Space                                                           | Bunker                                                   | `src/render/props.ts:372`        | yes       |
| `farm`                  | `build_farm_1` (789), `build_farm_2` (796), `build_farm_3` (803)                     | Built Server Farm Space 2×1, three tiers                                  | Bunker                                                   | `src/render/props.ts:401`        | yes       |
| `armory`                | `build_armory_1` (810), `build_armory_2` (816)                                       | Built Armory Space, two tiers                                             | Bunker                                                   | `src/render/props.ts:426`        | yes       |
| `circle`                | `build_circle` (822)                                                                 | Built Circle Space                                                        | Bunker                                                   | `src/render/props.ts:466`        | yes       |
| `chamber`               | `teleport_chamber` (1407)                                                            | Teleport Chamber 2×2, Return Chamber 2×2                                  | Trenches, World Out There (2)                            | `src/render/props.ts:494`        | no        |
| `signpost`              | `signpost` (1412) and 11 `sign_*` keys (1837–1857, 2032, 2159–2179)                  | Signpost and 11 labelled signs; the label text is drawn by the builder    | Trenches, World Out There, Academy, Ranch, Hatchery (13) | `src/render/props.ts:514`        | no        |
| `boat`                  | `rowboat` (2010)                                                                     | Rowboat (the ferry)                                                       | World Out There, Academy (2)                             | `src/render/props.ts:595`        | no        |
| `bookshelf`             | `bookshelf` (2014)                                                                   | Bookshelf                                                                 | Academy (9)                                              | `src/render/props.ts:535`        | no        |
| `cauldron`              | `cauldron` (2018)                                                                    | Cauldron                                                                  | Academy (5)                                              | `src/render/props.ts:564`        | no        |
| `orb`                   | `crystal_ball` (2023)                                                                | Crystal Ball                                                              | Academy (4)                                              | `src/render/props.ts:584`        | no        |
| `longtable`             | `long_table` (2028)                                                                  | Dining Table                                                              | Academy (16)                                             | `src/render/props.ts:608`        | no        |
| `turret`                | `turret` (2037)                                                                      | Turret                                                                    | Academy (14)                                             | `src/render/props.ts:621`        | no        |
| `rug`                   | `great_rug` (2042)                                                                   | The Great Rug 3×2                                                         | Academy (1)                                              | `src/render/props.ts:633`        | no        |
| `gates`                 | `treasury_gates` (2090)                                                              | Treasury Gates 2×1                                                        | Treasury (1)                                             | `src/render/props.ts:274`        | no        |

Evidence: for the "no `path`" column, run
`python3 -c "import json;m=json.load(open('src/config/assets.manifest.json'));print([k for k,v in m.items() if v.get('placeholder') not in ('icon','glyph','humanoid','sludge','wraith','sock','tile','wall','water','tilemark') and 'path' in v])"`.
It prints `[]`: no prop in the manifest has a GLB. Signposts need care. A GLB would replace the
builder that paints each sign's `label` (`src/render/props.ts:514`), so the text would have to
be in each sign's mesh.

## 22. Worn gear on the President (partial)

- **Expected asset:** no files. Worn armor is drawn as code-built overlays on the rigged
  President's bones (`ART_GUIDE.md:31-32`; `src/render/rigged.ts:320-372`), from `ARMOR_LOOKS`
  (`src/render/gear.ts:508-551`).
- **What is missing:** 23 of the 40 wearables in `ARMOR_LOOKS` never change the President's
  model:
  - Only the head, body and legs slots reach the model. `dressKeyOf` reads only those three
    (`src/render/entities.ts:584-588`); other players get the same first three parts
    (`src/render/entities.ts:256-257`). The neck, hands and feet items have looks
    (`src/render/gear.ts:528`, `:532`, `:536`, `:540-550`) but are never passed on. That is 13
    items: the Steel-Toe Boots, Patent Shoes, Power Loafers, Press Sneakers, Campaign Loafers,
    Combat Boots, Diamond Boots, Press Pass Lanyard, Gavel Pendant, Ticker Amulet, Grip Gloves,
    Trigger Gloves and Diamond Gauntlets.
  - `wear()` on a rigged model draws only `hat`, `vest`, `plate`, `neck`, `greaves`, `feet` and
    `hands` (`src/render/rigged.ts:336-371`). Looks that set only `glasses`, `top`, `sleeves`,
    `tie`, `pants` or `pads` change nothing on the President's GLB. That is 10 more items: the
    Aviators, Campaign Jacket, Kevlar Suit, Campaign Slacks, Flak Pants, Kevlar Trousers, Work
    Trousers, Gala Trousers, Power Suit Trousers and Press Slacks.
- **Drawn today:** the President as if nothing were worn in those slots. Code-built humanoids do
  draw `top`, `pants` and `glasses`, but the President is a rigged GLB
  (`src/config/assets.manifest.json:44-57`).
- **How to see it:** equip any of the items above (for example Campaign Slacks or Combat Boots)
  and nothing on the President changes. The 17 that do show are the hats and helmets, the vests
  and robes, the Diamond Hands Plate and the Diamond Hands Greaves.
- **Evidence:** `src/render/entities.ts:584-588`; `src/render/rigged.ts:336-371`;
  `src/render/gear.ts:508-551`. This is a gap in what the overlays cover; I found no decision
  saying it is deliberate. The fix may be code (pass all slots, add overlay shapes for legs and
  torso) rather than new GLBs.

## Checked and fine

- **The 42 GLBs that exist are complete for what the code uses.** The 38 humanoid GLBs
  carry every bone `isRigged` needs (`src/render/rigged.ts:20-45`, `:91-95`) and one skin each.
  The four unrigged ones, `enemy_sludgeling`, `enemy_sludge_mother`, `enemy_sockpuppet` and
  `enemy_fud_wraith` (`"motion": "float"`), are creatures meant to hop or float as one body
  (`ART_GUIDE.md:34`). Every GLB has 2,691 to 2,940 triangles and one JPEG texture. The ones I
  measured (the Sprotos, Morelight, the Bear Raider) are 512×512, within `ART_GUIDE.md:19-20`.
- **No GLB has animation clips, and none is needed.** Poses are procedural and clips are ignored
  (`ART_GUIDE.md:31-33`). The manifest's optional `clips` field (`src/render/loader.ts:46`) is
  unused, so nothing is "partial" for missing clips.
- **Every model id the data names is in the manifest**, so nothing falls back to the magenta
  "unknown id" box (`src/render/loader.ts:82-87`, `:194-202`). The only model paths in the repo
  are in the manifest. `src/dev/gait.ts:19` globs `src/assets/models/*.glb`, and
  `tests/zone-assets.test.ts:36` uses a fake `sp_x.glb` as a test double.
- **Owner-approved reuses** (`DECISIONS.md:322-324`): Sergeant Sandbag wears the Drill Sergeant
  (scale 0.95), Inspector Greysuit the veteran lobbyist, the Plus-One a Party Crasher at 1.25,
  the Corporate Raider the junior lobbyist at 1.12, the Pundit a Heckler at 1.15, and the
  Lockdown Warden the Dump Golem at 1.2 (`src/config/assets.manifest.json:2047-2089`). Moonward's
  students and Professor Ironguide reuse the Apprentice and Battlemage on purpose
  (`DECISIONS.md:296-298`). One note: the cutscene guide says the Corporate Raider has seven
  fingers per hand in his examine, while the reused GLB has ordinary mittens
  (`docs/cutscene-art/STYLE_GUIDE.md:60`, `docs/cutscene-art/cutscenes/act-2-the-lies.md:359`).
- **The same character in another place:** `npc_captain_seated` uses Captain Motion's GLB
  (`src/config/assets.manifest.json:2095`), and `npc_morelight_outside` uses `npc_morelight`
  (`src/data/npcs.json:1579`).
- **Dropped items lie flat as their icon** on a 0.5-unit quad, "like OSRS drops"
  (`src/render/entities.ts:319-335`; CHANGELOG 0.4.0, "dropped items lie flat"). This is a sprite
  in the world, but a deliberate one.
- **Held weapons, tools and NPC props are code-built by design.** Concepts leave hands empty and
  held items "come from `gear.ts`, so they can change with what the character wields"
  (`ART_GUIDE.md:129-130`, `src/render/gear.ts:1-8`). There is no manifest route for gear GLBs.
  All 21 weapons, every tool item and every `left`/`right` id in the manifest has a builder in
  `GEAR` (`src/render/gear.ts:394-495`), so nothing is held invisibly. Every hat kind used by
  `ARMOR_LOOKS` has a case in `hat()` (`src/render/actors.ts:636-751`).
- **Sprites are UI art only** (`ART_GUIDE.md:48`, `src/render/loader.ts:3-6`). No sprite stands
  in for a world model.
- **Terrain** (`tile_*`, 14 keys) is instanced boxes with pattern textures
  (`src/render/placeholders.ts:56-68`). `AssetLoader.terrainPart` never reads `path`
  (`src/render/loader.ts:249-258`), so terrain is not swappable by GLB and is not counted here.
  `fx_sludge_mark` is only a colour pair for the boss floor marks (`src/main.ts:1050`).
- **Pets are not drawn in this game.** The Sproto Pup is an inventory item
  (`src/data/items.json:1189`). The pets are hub rewards for quests (`DECISIONS.md:1455-1458`),
  with no follower model here.
- **Shots, spells and the thrown rock** are code-built effects (`src/render/effects.ts:14-18`),
  not models.

### Doc claims re-checked

- `docs/ART-TASKS.md` item 1 (Champion Sproto GLB missing): **still true**. Its file count (374)
  and its loader quote are right. Two corrections: the 1.5k-triangle figure comes from
  `DESIGN.md:396`, not `ART_GUIDE.md`, and the five shipped Sprotos are about 2.8–2.9k. It also
  does not mention items 2–22 here.
- `TODO.md:15-17` (Champion Sproto art): the GLB part is still true. The sprite part is stale:
  `src/assets/sprites/sp_champion.png` exists.
- `README.md:222-224` says the Champion's `.glb` and `.png` "are registered ahead of the art".
  The `.png` is now there; the `.glb` is not.
- `CLAUDE_HANDOFF_OPTIMIZATION.md:38` and `:44` (a 404 at boot for `sp_champion.glb`): stale. The
  loader never requests it (`src/render/loader.ts:130`; `CLAUDE_HANDOFF_STATUS.md:41-43`).
- `DESIGN.md:240` and `:260` ("All Sprotos are placeholders") and the Sproto art spec at
  `DESIGN.md:276-278` (about 0.6 tiles tall): stale. Five of six Sprotos have rigged GLBs, and
  `ART_GUIDE.md:24` sets Sprotos at about 1.1 units.
- `CHANGELOG.md:578-580` ("the whole cast ... is now low-poly 3D models"): true for 0.5.0. The
  cast added later (M8 Ranch and Hatchery in `bf8bd66`, the Greys in `7092cb6`) came in
  code-built: items 2–7.
- `docs/test-lab-plan.md:147` (`AGENTS.md` says "sprite sheet workflow", but world characters are
  rigged GLBs): true. `AGENTS.md` still says so.

## Not checked

- I did not open the game itself, so I did not see props in a scene or check that each GLB
  matches its `look` colours or its sprite. The six code-built characters (items 1–6) were seen
  on the dev gait page only. Items 7–22 come from code and data.
- I did not judge GLB quality: silhouettes, texture art, foot weights beyond the bone names.
- Content that is planned but not in the data has no model id to check: Sprotos 6–12
  (`TODO.md:14`) and the other three hub relic summons (`TODO.md:18-21`). If they are added, each
  needs a model.
- I did not check the hub (`metaverse-hub`) or any other repo for models this game's portal or
  plaza shows.
- For multi-tile props and the 1×1 incubator, I did not measure how far each builder spills over
  its footprint in the scene.
