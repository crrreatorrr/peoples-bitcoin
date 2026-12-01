# Act 3 — Pieces of the escape

Six stills. Objects, mostly. The count under the mud, the blank card, the scratched hall, the unworn goggles, one cold shell, and a trough that must not name a maker. No President. No creator. Sprotel is not in these rooms.

---

## CS-20 — The Count in the Floor

**ID:** CS-20  
**Title:** The Count in the Floor  
**Act:** 3, escape pieces  
**Priority:** must  
**Story beat:** Tartarian Tablet I is already in the bunker floor. It says the small blue keepers hold a count that no press can strike. The picture shows the tablet and one tiny carved figure, and none of the words.  
**Plan source:** Branch D and E. Live `obj_lore_tablet_count` examine.

### Where it is implemented

- **Point.** `zone_bunker`, tablet at (10, 8). The hatch opens after Bunker Down. The summoning circle is at (17, 5) and is not the subject.
- **Trigger.** First Examine of `obj_lore_tablet_count`. Once.
- **Hook.** `examine` in `src/main.ts` chats the string. A later overlay plays first. The carved sentence stays in the chat.
- **Before.** The dug-out, player-built spots around it. **After.** The examine.
- **Presentation.** Full-viewport still, skip, once. **New hook.**

### Image spec

`cs-20-count-in-the-floor.png` → `src/assets/cutscenes/cs-20-count-in-the-floor.png`. 16:9, 1280×720.

### Shot

A marble slab `#9a9488` set in a dirt floor, seen from a low three-quarter angle. The face of the slab is worn smooth, no glyphs. At the bottom edge, one tiny carved lump that reads as a small blue-and-yellow creature if you know the sprotos, chipped and old. A crack in the dirt shows the slab continues under the room. No hands holding a tool. The near dirt is empty.

### Motif

Knowledge in the floor. The count cannot be printed, so it is not printed here either. The tiny carving is a keeper, not a maker.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. An underground dirt room. A worn marble slab #9a9488 set in the floor, surface smooth with no writing. At the lower edge of the slab, one tiny chipped carving of a small creature with a blue body and a yellow face. The slab runs down into a crack under the dirt. The slab fills the upper two-thirds. The near dirt is empty.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, speech bubbles, or glyphs on the slab. No player, no hands, no tools, no shadow of a reader, no silhouette. No creator and no large figure. No robots.

### Continuity

The Recruit in CS-03 is alive and helmeted. This carving is a chip in stone, much smaller.

### Later text

Shipped examine, unchanged, in the band. It contains the words. The PNG does not.

---

## CS-21 — Blank Card

**ID:** CS-21  
**Title:** Blank Card  
**Act:** 3, escape pieces  
**Priority:** must  
**Story beat:** Morelight's corkboard has string in five colors and one card with nothing on it. Whoever fills it in should be sitting down. The name is not filled in.  
**Plan source:** Branch index, the corkboard. Live `obj_corkboard` examine and `quest_way_out` step `corkboard`.

### Where it is implemented

- **Point.** Treasury path, board at (30, 30), one tile from Morelight and from spawn. The still is the board, not Morelight. He already led CS-01.
- **Trigger.** When `quest_way_out` step `corkboard` becomes current (briefing done, the five earlier quests complete). Once, as the choice dialogue opens.
- **Hook.** Choice lines are on `npc_morelight` (`thread_red` through `thread_black`). `src/sim/quests.ts` picks the variant. The overlay plays before the choice menu. The menu text stays.
- **Before.** Morelight on the path. **After.** "Select an Option" with the five threads.
- **Presentation.** Full-viewport still of the board, skip, once. **New hook.**

### Image spec

`cs-21-blank-card.png` → `src/assets/cutscenes/cs-21-blank-card.png`. 16:9, 1280×720.

### Shot

A cork board `#8a5a32` on a stand, shot so the board fills the upper frame. Five strings: red, blue, grey, gold, black. They run to blank scraps. One scrap in the middle is larger, empty, and unpinned. No handwriting, no photos of faces, no portrait of the President. The stand's feet are on grass. The near grass is empty.

### Motif

Knowledge that stops one pin short. The blank card is the rule against naming the maker.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. Sky #8cc4e8, grass #4e7a31. A cork board #8a5a32 on a wooden stand, filling the upper two-thirds. Five strings, one red, one blue, one grey, one gold, one black, each ending at a blank scrap of paper. One larger blank card in the middle with no pin. No faces, no photos, no marks. The near grass is empty.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, speech bubbles, or writing on any scrap. No player, no president, no portrait, no hand, shadow, silhouette, or reflection. No creator and no face pinned to the board.

### Continuity

Morelight is not in the frame. His clipboard in CS-01 was a different blank page.

### Later text

Shipped line, unchanged: "I'm leaving the card blank. Whoever fills it in should be sitting down."

---

## CS-22 — Afterwards

**ID:** CS-22  
**Title:** Afterwards  
**Act:** 3, escape pieces  
**Priority:** must  
**Story beat:** The Hall of Presidents. Faces scratched out with something small and keen. The last frame is clean and the plate is not engraved yet. They engrave it afterwards.  
**Plan source:** The election loop. Live `obj_hall_presidents` examine, width 5, at (15, 5).

### Where it is implemented

- **Point.** Treasury hall, north wall, object (15, 5).
- **Trigger.** First Examine. Once.
- **Hook.** Examine chat. Overlay first. The "four hundred and twelve days" count stays in the sentence, not in the picture.
- **Before.** The hall. **After.** The examine.
- **Presentation.** Full-viewport still, skip, once. **New hook.**

### Image spec

`cs-22-afterwards.png` → `src/assets/cutscenes/cs-22-afterwards.png`. 16:9, 1280×720.

### Shot

A row of five heavy frames on marble, paint color `#c4b48a`. Four frames hold portraits whose faces are torn out in small sharp gouges, the way small teeth would scratch. No recognizable person remains, and none of the gouges form a letter. The fifth frame, at the end, is empty cream canvas. Its brass plate is a blank oval, polished, no digits. The near floor is empty. No one stands in front of the row.

### Motif

The loop of scapegoats. The clean frame is this round, not yet named. Not a creator's gallery. Not the President's face, even scratched.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. A marble wall #d3cab7. Five heavy frames in a row, wood #c4b48a. Four frames show formal shoulders in plain dark cloth with the faces gouged out by many small scratches, no features left and no letters formed by the scratches. The fifth frame is an empty cream canvas. Under it, a blank polished brass oval with no marks. The row sits in the upper two-thirds. The near floor is empty. No person stands in the room.

Negative: no text, letters, words, numbers, dates, captions, watermark, logo, UI, or speech bubbles. No readable face, no caricature, no navy suit, no player, no hand, shadow, silhouette, or reflection. No creator.

### Continuity

Do not use the President's hair or tie in any scratched portrait.

### Later text

Shipped examine, unchanged.

---

## CS-23 — The Seam

**ID:** CS-23  
**Title:** The Seam  
**Act:** 3, escape pieces  
**Priority:** must  
**Story beat:** The Space Goggles show a seam in weather the Bureau calls balloons. They are sitting on the grass, unworn. There is no wearer, so there is no player point of view.  
**Plan source:** The door is not freedom yet. Live `obj_space_goggles` examine and Take.

### Where it is implemented

- **Point.** Treasury, (32, 30), two tiles from the corkboard.
- **Trigger.** First Examine, including if the player then Takes them (`pickup` gives `item_space_goggles` once). Once.
- **Hook.** Examine, then the existing Take if they choose it. Using them on the Act is CS-28, later.
- **Before.** The lawn. **After.** The examine, and the Take message if they take them.
- **Presentation.** Full-viewport still, skip, once. **New hook.**

### Image spec

`cs-23-the-seam.png` → `src/assets/cutscenes/cs-23-the-seam.png`. 16:9, 1280×720.

### Shot

A pair of chunky goggles, glass tinted `#7eb6d6`, lying on grass `#4e7a31`. They are not on a face. Through the lenses, and only through the lenses, the same sky `#8cc4e8` shows a hard seam, a straight fold of lighter air, with no world and no person on the far side. Outside the lenses the sky is ordinary. No hands, no reflection of a face in the glass. The goggles sit in the upper half so the bottom band stays clear.

### Motif

A knowledge item. The seam is the exit that matters, not yet a door, and not a creator's eye.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. Grass #4e7a31, sky #8cc4e8. A pair of chunky goggles with pale blue lenses #7eb6d6 lying on the grass, not worn. Through the lenses only, the sky has one hard straight seam of lighter air, and nothing is beyond the seam. Outside the lenses the sky is plain. No face reflected in the glass. The goggles are in the upper two-thirds. No people.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, speech bubbles, or marks on the goggles. No player, no hands, no shadow of a head, no silhouette, no reflection of a person. No creator and no eye looking back through the seam.

### Continuity

CS-18's seam was in the open sky above the Rugmancer. This one exists only inside the glass.

### Later text

Shipped examine, unchanged: the official sky is weather; through these, the weather has a seam.

---

## CS-24 — Cold Shell

**ID:** CS-24  
**Title:** Cold Shell  
**Act:** 3, escape pieces  
**Priority:** must  
**Story beat:** The Hatchery seeds minds, and sometimes a cast is hollow. One cradle is cold and empty. The others are warm and shut. No face in the empty shell.  
**Plan source:** Master document, the Hatchery and hollow echoes. Live `obj_incubator` examine: a warm stone egg-cradle with no power cable. Tablet III is beside them.

### Where it is implemented

- **Point.** `zone_hatchery`, incubators at (8, 6), (15, 6), and (17, 4).
- **Trigger.** First Examine of any `obj_incubator`. Once.
- **Hook.** Examine chat. Dev Yolk (`npc_hatchery_dev`) is the quest NPC and is not in the picture, so the cradles lead.
- **Before.** The launchpad. **After.** The examine. The Extractor fight is CS-19 and is a different moment.
- **Presentation.** Full-viewport still, skip, once. **New hook.**

### Image spec

`cs-24-cold-shell.png` → `src/assets/cutscenes/cs-24-cold-shell.png`. 16:9, 1280×720.

### Shot

Three low stone cradles in a row on a paved pad. Two are closed, stone warm, a dull inner glow at the seam, no cable. The third is open. Inside is a smooth empty hollow, cold grey, no creature, no machine, no eyes. A little frost on that lip only. Sky `#8cc4e8`. The near pad is empty.

### Motif

A hollow echo: a cast with no mind that can wake. The Hatchery as a nest, not a robot factory. No Voice, because there is nothing here for it to grip.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. Sky #8cc4e8. A paved pad. Three low stone egg-cradles in a row, no cables. Two are closed and warm, with a dull glow in the seam. The third is open, the inside a smooth cold grey hollow, a little frost on the lip, and nothing inside: no face, no body, no machine. The cradles are in the upper two-thirds. The near pad is empty.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, or speech bubbles. No player, no hand, shadow, silhouette, or reflection. No creator. No robot and no blue creature in the open shell.

### Continuity

CS-19 may show cradles far behind the Extractor. This still is the open shell, and he is gone.

### Later text

Proposal under the art, not a replacement of the examine: "One of them never warmed."

---

## CS-25 — Grey Envelope

**ID:** CS-25  
**Title:** Grey Envelope  
**Act:** 3, escape pieces  
**Priority:** nice  
**Story beat:** The ranch trough says a sproto cannot be printed or faked, glows on old stone, and bites whoever carries a grey envelope. The live line credits the Old Ones with the count. The picture does not show the Old Ones, the Egregore, or any maker. The words stay in the examine.  
**Plan source:** Branch E. Live `obj_lore_sproto_fragment`. The planning set's spoil line is already replaced in data. See [../EXISTING_CUTSCENES.md](../EXISTING_CUTSCENES.md).

### Where it is implemented

- **Point.** The Ranch, `obj_lore_sproto_fragment` at (14, 6), one tile from the corral stone at (13, 5).
- **Trigger.** First Examine. Once.
- **Hook.** Examine chat. Overlay first. Priority is nice because the examine already does the work and CS-04 already showed the stone.
- **Before.** The corral. **After.** The examine, which must keep the Old Ones wording.
- **Presentation.** Full-viewport still, skip, once. **New hook.**

### Image spec

`cs-25-grey-envelope.png` → `src/assets/cutscenes/cs-25-grey-envelope.png`. 16:9, 1280×720.

### Shot

A wooden feeding trough in mud. One small unarmored sproto, blue, yellow muzzle, red nose, quills, stands with teeth on a plain grey envelope. The envelope is blank. The trough's side is scratched wood with no letters. No second figure, no grey suit in frame, no giant presence. The near mud is empty.

### Motif

A mind that refuses a forged thing. The envelope is the Bureau's grey, not a person. No creator is watching.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. Sky and fog #8cc4e8, ranch mud. A wooden feeding trough. One small blue creature #3f6fd8, yellow muzzle #f2c14e, red nose #e02a2a, white eyes, blue quills, no helmet and no screen, biting a plain grey envelope that has no writing. The trough wood is scratched but has no letters. The creature and trough are in the upper two-thirds. The near mud is empty.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, speech bubbles, or marks on the envelope or the wood. No player, no grey-suited man, no hand, shadow, silhouette, or reflection. No creator, no god, no face in the sky, no swirling storm. The creature is not a robot.

### Continuity

Different pose from the sleeper in CS-04: this one is awake and biting. Do not add a helmet, or it becomes the Recruit again.

### Later text

No new line. Keep the shipped examine, including "THE OLD ONES MADE US TO KEEP THE COUNT." Do not change it back. Do not add a picture of the Old Ones.
