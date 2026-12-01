# Act 2 — The Lies

Thirteen stills. This is the game's own act: the script, the laps, the grey suits, the law, the warm notes, the earpiece, the bear, the robe, and the skim. Every boss here is paid from upstairs and tells someone to stay. None of them is the maker. The near ground is empty in every picture. The President is not in this file.

---

## CS-07 — The Script

**ID:** CS-07  
**Title:** The Script  
**Act:** 2, the lies  
**Priority:** must  
**Story beat:** The Wrong-Namer Chief reads a Bureau script through a megaphone. The crowd is not the crowd.  
**Plan source:** Quest map branch B, Name Calling. Live `enemy_wrongnamer_chief` and `obj_lore_megaphone_script`.

### Where it is implemented

- **Point.** The Trenches, (20, 49), while `quest_name_calling` is on step `chief`. A barricade south of him opens when `boss:enemy_wrongnamer_chief` is set.
- **Trigger.** `barkOnAggro` in `src/sim/barks.ts` the first time he has a target. Once.
- **Hook.** Same client message path as the other boss stills (`handleEvents` in `src/main.ts`). His aggro barks stay and play after the still. They are shouts about the wrong name. They are not drawn on the card he holds.
- **Before.** Duckboards, hecklers behind. **After.** The fight. His defeat is CS-08.
- **Presentation.** Full-viewport still, HUD hidden, skip to dismiss, once. Caption in the bottom 140px later. **New hook.** This is the "before" half of the only before-and-after pair.

### Image spec

`cs-07-the-script.png` → `src/assets/cutscenes/cs-07-the-script.png`. 16:9, 1280×720.

### Shot

The Chief, scale a little over a person: red coat `#c8261e`, white shirt, white pants, gold belt `#e0b43a` with a plain buckle, officer hat, mustache `#3a2a1c`, skin `#e8b890`. One hand holds a megaphone. The other holds a cardboard shield and a small card. The card is blank. His mouth is the usual tiny slit, open as if mid-shout, but no letters leave it. Two hecklers in red hoods stand further up the trench, smaller, also holding megaphones, mouths the same slit. A ripple sits in the air in front of the megaphones, no face. The near boards are empty.

### Motif

The lie is a script. The Voice is the ripple in front of the horns. The card is knowledge with nothing written, so the picture cannot spoil the words.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. Sky and fog #8cc4e8. A mud trench. In the upper two-thirds, a blocky officer in a red coat #c8261e, white shirt, white pants, plain gold belt #e0b43a, red officer hat, brown mustache, skin #e8b890, flat mask face, tiny slit mouth. He holds a megaphone and a blank card. A plain cardboard shield on his other arm. Two smaller figures in red hoods behind him, also with megaphones. A ripple in the air in front of the horns, no face, no body. The near duckboards are empty.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, speech bubbles, or marks on the card, belt, hat, or shield. No player, no president, no navy suit, no hand from the camera, no shadow, silhouette, reflection, or over-the-shoulder view. No creator. No robots and no blue creatures.

### Continuity

Same man, same coat, in CS-08, after the fight. Do not reuse him anywhere else.

### Later text

Shipped aggro bark, unchanged, in the band.

---

## CS-08 — The Card Falls

**ID:** CS-08  
**Title:** The Card Falls  
**Act:** 2, the lies  
**Priority:** must  
**Story beat:** The same fight, after. The card is on the mud. His eyes are just eyes. The ripple is gone.  
**Plan source:** Same fight as CS-07. Live defeat barks on `enemy_wrongnamer_chief`.

### Where it is implemented

- **Point.** Same tile, (20, 49), the moment combat calls the defeat bark (`bark` with kind `defeat` from `src/sim/barks.ts`, invoked when the enemy dies in `src/sim/combat.ts`).
- **Trigger.** First defeat of this boss in the save. A respawn does not replay it.
- **Hook.** The defeat message event. Then the barricade can open because `boss:enemy_wrongnamer_chief` is set. The still shows him fallen, not the player who swung.
- **Before.** The fight. **After.** His defeat line in chat, the barricade unlocked.
- **Presentation.** Full-viewport still, skip, once. **New hook.** Pair with CS-07 only.

### Image spec

`cs-08-the-card-falls.png` → `src/assets/cutscenes/cs-08-the-card-falls.png`. 16:9, 1280×720.

### Shot

The same officer on one knee in the mud, hat off, megaphone dropped, the blank card face-down beside a boot. The gold belt is scuffed. The ripple is gone. The two hecklers are small shapes further off, sitting, megaphones lowered. His eyes are the same small black almonds, no glow and no script. The near mud is empty. No weapon lying that could be the player's gavel.

### Motif

A mind let go of a script. Not a recruitment. He is not a sproto. He is a man who was reading.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. Sky and fog #8cc4e8. The same red-coated officer #c8261e, white pants, plain gold belt, now on one knee in trench mud, hat off, megaphone on the ground, a blank card face-down by his boot. Small black eyes, no glow. Two distant red-hooded figures sitting with megaphones down. No ripple in the air. The near mud is empty. He is in the upper two-thirds.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, speech bubbles, or marks on the card. No player, no president, no dropped gun, no gavel, no hand, shadow, silhouette, or reflection. No creator. No robots and no blue creatures.

### Continuity

Before-and-after with CS-07 only. The card is still blank.

### Later text

Shipped defeat bark, unchanged.

---

## CS-09 — No Finish Line

**ID:** CS-09  
**Title:** No Finish Line  
**Act:** 2, the lies  
**Priority:** must  
**Story beat:** Captain Motion runs laps because grey orders told him not to stop and not to look. The mud is worn into a ring. His laps are a loop timer.  
**Plan source:** Quest map branch B, Motion Denied. Live `enemy_captain_motion`, barricade locked message about a perfect loop of mud, `obj_lore_captains_orders`.

### Where it is implemented

- **Point.** North Trenches, (20, 15), `quest_motion_denied` step `captain`. The barricade at (20, 11) says the mud in front of it is worn into a perfect loop.
- **Trigger.** First `barkOnAggro`. Once.
- **Hook.** Aggro message, then the fight. He is not the seated academy NPC (`npc_captain_seated` reuses his mesh later). This still is the running boss only, so he leads one picture.
- **Before.** The trench north of the Chief's gate. **After.** The fight.
- **Presentation.** Full-viewport still, skip, once. **New hook.**

### Image spec

`cs-09-no-finish-line.png` → `src/assets/cutscenes/cs-09-no-finish-line.png`. 16:9, 1280×720.

### Shot

A ring worn into the mud, deep and smooth. Captain Motion is caught mid-stride on that ring: blue tracksuit `#2f4fd8`, white stripes `#f2f2f2`, white shoes, spiky blue hair, skin `#e8b890`, no hat. He is not looking at a finish. There is no tape and no banner. Two grey-suited men are tiny and out of focus far up the duckboards, not the lead, faces hidden by the fog, so they do not steal the still from Mr. Grey's own picture. The near boards are empty.

### Motif

The loop as exercise. The lie is momentum. The greys are a rumor in the fog, not a reveal.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. Sky and fog #8cc4e8. A trench where the mud is worn into a smooth ring. One runner in a blue tracksuit #2f4fd8 with white stripes #f2f2f2, white shoes, spiky blue hair, skin #e8b890, flat mask face, caught mid-stride on the ring, no finish line and no banner. Far up the trench, two tiny grey-suited shapes lost in fog, faces not readable. The near boards are empty. The runner is in the upper two-thirds.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, speech bubbles, or numbers on the clothes. No player, no president, no hand, shadow, silhouette, or reflection. No creator. No robots and no blue creatures.

### Continuity

Do not draw him seated. The Two Greys get their own still in CS-10, close up, in the Treasury, not here.

### Later text

Shipped aggro bark, unchanged.

---

## CS-10 — Filing Upstairs

**ID:** CS-10  
**Title:** Filing Upstairs  
**Act:** 2, the lies  
**Priority:** must  
**Story beat:** Mr. Grey and Mr. Grey (+1) are the Bureau's field agents. They do not fight. The line "You shouldn't be awake" is the Voice in a grey suit. They file upstairs. There is no top floor.  
**Plan source:** Quest map, the Two Greys. Dialogue doc. Live `npc_mr_grey` and `npc_mr_grey_plus_one`.

### Where it is implemented

- **Point.** Treasury gala edge. Mr. Grey at (6, 20), partner at (9, 20), wander radius 0. Seating chart at (8, 19).
- **Trigger.** The first Talk-to on `npc_mr_grey`, when `src/sim/tick.ts` sets `player.dialogue` from his `lines`. Once. Talking to the partner later does not replay it.
- **Hook.** Dialogue open. The overlay plays, then his shipped lines, including "You shouldn't be awake." The picture does not show a mouth speaking words.
- **Before.** The lawn, Madame Flurry's tables nearby but not the subject. **After.** The dialogue box.
- **Presentation.** Full-viewport still, skip, once. **New hook.**

### Image spec

`cs-10-filing-upstairs.png` → `src/assets/cutscenes/cs-10-filing-upstairs.png`. 16:9, 1280×720.

### Shot

Two bald men in grey suits stand on carpet `#8a1d2a` with a gold thread `#d2a63a`. Mr. Grey: skin `#c8c8c8`, suit `#6a6e74`, pale shirt, dark tie, dark shades. His partner is a little taller, coat `#7a7e84`, aviators, suit `#5a5e64`. Neither has food. A thin ripple crosses the air at mouth height and neither man is the source; a small speaker grille is set into the wall behind them, no mouth. Behind them a stair goes up and the top steps fade into fog, with no landing. The near carpet is empty. No ears are detailed past the shades. The seating chart's warning stays in text.

### Motif

The Voice as a wall speaker. "Upstairs" as a stair with no top. They are office, not creators.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. A carpet #8a1d2a with a gold thread #d2a63a. Two bald grey-skinned men in grey suits stand in the upper two-thirds. The shorter wears suit #6a6e74, pale shirt, dark tie, dark shades, skin #c8c8c8. The taller wears a coat #7a7e84, suit #5a5e64, aviator shades. A plain speaker grille in the wall behind them, no mouth. A soft ripple in the air. A stair behind them rises into fog #8cc4e8 with no top landing. The near carpet is empty.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, speech bubbles, or writing on the suits or the wall. No player, no president, no hand, shadow, silhouette, or reflection. No creator, no face in the fog, no one at the top of the stair. No robots and no blue creatures.

### Continuity

They do not appear as leads again. CS-27's hill does not feature them. CS-09's distant greys are fog shapes only.

### Later text

Shipped first line, unchanged: "You shouldn't be awake. Not at this hour. Not at this table."

---

## CS-11 — Not Up To Code

**ID:** CS-11  
**Title:** Not Up To Code  
**Act:** 2, the lies  
**Priority:** should  
**Story beat:** Inspector Greysuit is the Bureau in the hall. His supervisor's suit is even greyer. He does not swing first.  
**Plan source:** Branch A, Bunker Down. Live `enemy_building_inspector`.

### Where it is implemented

- **Point.** Treasury, (31, 17), `quest_bunker` step `inspector`. `aggressive: false`. He barks when the player attacks him.
- **Trigger.** First `barkOnAggro`. Once.
- **Hook.** Aggro message. Mesh is `lobbyist_veteran` plus a clipboard (`look.left`). Draw the clipboard. The veteran hair is grey and slick; do not let him read as the President. His suit is `#2b2b3a`, not navy `#1f2a44`, and he has a briefcase.
- **Before.** The hall, Foreman's bunker talk already done or in progress. **After.** A short fight.
- **Presentation.** Full-viewport still, skip, once. **New hook.**

### Image spec

`cs-11-not-up-to-code.png` → `src/assets/cutscenes/cs-11-not-up-to-code.png`. 16:9, 1280×720.

### Shot

One inspector in a charcoal suit `#2b2b3a`, white shirt, red tie `#b3262e`, grey slick hair, skin `#e0b08a`, briefcase in one hand, clipboard in the other. The clipboard page is blank. A plain round badge on the lapel with no letters. He looks down at a marble floor that has a crack, as if the floor itself were the violation. Pillars `#e8e2d4`. The near floor is empty.

### Motif

The lie that the old floor is "not up to code." The blank clipboard is the Bureau's paper. No Voice body; the badge is mute.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. A marble hall, floor #d3cab7, pillars #e8e2d4. One blocky inspector in a charcoal suit #2b2b3a, white shirt, red tie #b3262e, grey slick hair, skin #e0b08a, briefcase and a clipboard with a blank page, a plain round badge with no mark. He looks down at a crack in the marble. He stands in the upper two-thirds. The near floor is empty.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, speech bubbles, or writing on the badge, clipboard, or briefcase. No player, no second suited man, no navy #1f2a44 suit, no hand, shadow, silhouette, or reflection. No creator. No robots and no blue creatures.

### Continuity

His grey hair is close to the President's. The charcoal suit, briefcase, and clipboard keep them apart. He leads only this still.

### Later text

Shipped aggro line, unchanged: "This dig is NOT up to code!"

---

## CS-12 — Stay Tuned

**ID:** CS-12  
**Title:** Stay Tuned  
**Act:** 2, the lies  
**Priority:** must  
**Story beat:** The Pundit's earpiece says stay. Nobody has identified the voice in it.  
**Plan source:** Branch B, Press Conference. Live `enemy_pundit` examine and hurt bark.

### Where it is implemented

- **Point.** Treasury lawn, (10, 32), `quest_press_conference` step `pundit`. Lorna Coinlore stands at (14, 31) and is not in the picture.
- **Trigger.** First `barkOnAggro`. Once.
- **Hook.** Aggro message. His model is the heckler mesh at scale 1.15 with a microphone instead of a megaphone. Add an earpiece with no face inside it.
- **Before.** The press podium nearby. **After.** The fight.
- **Presentation.** Full-viewport still, skip, once. **New hook.**

### Image spec

`cs-12-stay-tuned.png` → `src/assets/cutscenes/cs-12-stay-tuned.png`. 16:9, 1280×720.

### Shot

A man in a red hood `#c8261e`, dark pants, skin `#e8b890`, brown hair, holding a microphone. A small dark earpiece sits in one ear. From the earpiece a thin ripple runs out and stops in empty air. No face at the end of it. The podium behind him is plain wood, no seal. The near grass is empty.

### Motif

The Voice as an earpiece. The lie is the press. The ripple has no owner.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. Sky and fog #8cc4e8, grass #4e7a31. One blocky man in a red hood #c8261e, dark pants, skin #e8b890, holding a microphone, a small dark earpiece in one ear. A thin ripple leaves the earpiece and fades in empty air, with no face and no body at the end. A plain wooden podium behind him, no seal and no marks. He is in the upper two-thirds. The near grass is empty.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, speech bubbles, or writing on the podium or microphone. No player, no president, no hand, shadow, silhouette, or reflection. No creator. No robots and no blue creatures.

### Continuity

The Chief also has a megaphone. This lead is the hood and the earpiece, not the officer hat. Lorna is not drawn, so the reporter does not pick up an extra lead.

### Later text

Shipped hurt line may follow in chat, unchanged: "The earpiece says stay on message. The earpiece says stay."

---

## CS-13 — The Act Stands

**ID:** CS-13  
**Title:** The Act Stands  
**Act:** 2, the lies  
**Priority:** must  
**Story beat:** The Lockdown Warden is the Act given legs, carved from Tartarian gate stone. Bullets bounce off a law. He is not a sproto.  
**Plan source:** Branch A and F, The Way Out. Live `enemy_lockdown_warden` examine.

### Where it is implemented

- **Point.** North Trenches, (21, 6), in front of the Teleport Chamber at (19, 3). `quest_way_out` step `warden`.
- **Trigger.** First `barkOnAggro`. Once.
- **Hook.** Aggro message. His mesh is the dump-golem body at scale 1.2 with a stone shield. Draw that, not a man in armor.
- **Before.** The chamber, still dark (CS-26 is after he falls). **After.** The fight. The kill sets unlock `chamber_ready`.
- **Presentation.** Full-viewport still, skip, once. **New hook.**

### Image spec

`cs-13-the-act-stands.png` → `src/assets/cutscenes/cs-13-the-act-stands.png`. 16:9, 1280×720.

### Shot

A stone golem, rock skin `#6a6a70`, red eyes `#ff3b2f`, red stripes `#d62828`, a slab shield, standing in a gate of old unbolted stone. The gate slabs are blank. A horn shape is part of the wall beside him, a speaker grown out of masonry, no mouth. The chamber behind him is a dark arch, metal `#5c636c`, no cyan glow yet. The near mud is empty.

### Motif

The law as a body. The Voice as a stone horn. The door is still shut. He is masonry, not a mind and not a creator.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. Sky and fog #8cc4e8. A stone gate of unbolted blocks. In the gate, a rock golem #6a6a70 with red eyes #ff3b2f, red stripes #d62828, and a stone slab shield, scale larger than a person. A horn shape grown out of the wall, a speaker with no mouth. Behind him a dark metal arch #5c636c with no glow. The slabs are blank. He is in the upper two-thirds. The near mud is empty.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, speech bubbles, or inscriptions on the stone. No player, no president, no hand, shadow, silhouette, or reflection. No creator and no face in the arch. No blue creatures. The golem is stone, not a robot with a screen.

### Continuity

CS-26 shows the same arch later, empty and humming, with no golem.

### Later text

Shipped aggro line, unchanged: "NOBODY LEAVES."

---

## CS-14 — Still Warm

**ID:** CS-14  
**Title:** Still Warm  
**Act:** 2, the lies  
**Priority:** should  
**Story beat:** The Corporate Raider buys the building in notes that are still warm. Seven fingers a hand, because the examine says so. His principals are upstairs.  
**Plan source:** Branch C, Hostile Takeover. Live examine: "Seven fingers per hand."

### Where it is implemented

- **Point.** Treasury east, (46, 30), `quest_hostile_takeover` step `raider`. `aggressive: false`. The receipt is at (47, 36).
- **Trigger.** First `barkOnAggro`, which happens when the player hits him. Once.
- **Hook.** Aggro message. Mesh is the junior lobbyist at scale 1.12. The GLB has ordinary hands. The still follows the examine and shows seven fingers. Note that in continuity so no one "fixes" it back to mittens.
- **Before.** Lobbyist lawn. **After.** The fight.
- **Presentation.** Full-viewport still, skip, once. **New hook.**

### Image spec

`cs-14-still-warm.png` → `src/assets/cutscenes/cs-14-still-warm.png`. 16:9, 1280×720.

### Shot

A large low-poly man in a navy suit `#1f2a6a` (darker and bluer than the President's `#1f2a44`), white shirt, red tie, brown hair, skin `#e8b890`, briefcase open. Inside, a stack of blank notes with a faint heat shimmer, no printing. Each hand has seven short blocky fingers. He is looking at the notes, not at a buyer. The near grass is empty. No second figure.

### Motif

The Printer as fresh notes. Upstairs is only the shimmer, not a person. The extra fingers mark him as not the player, whose hands are ordinary mittens and who is not in frame anyway.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. Grass #4e7a31 under sky #8cc4e8. One large blocky man in a deep navy suit #1f2a6a, white shirt, red tie, brown hair, skin #e8b890. Each hand has seven short blocky fingers. He holds an open briefcase full of blank paper with a faint heat shimmer and no printing. He looks down at the paper. He is in the upper two-thirds. The near grass is empty.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, speech bubbles, or printing on the notes. No player, no second person, no hand entering the frame, no shadow, silhouette, or reflection of a watcher. No creator. No robots and no blue creatures.

### Continuity

Seven fingers is the shipped examine. The in-world GLB does not have them yet. The still follows the examine.

### Later text

Shipped aggro line, unchanged.

---

## CS-15 — Bureau Letterhead

**ID:** CS-15  
**Title:** Bureau Letterhead  
**Act:** 2, the lies  
**Priority:** should  
**Story beat:** The Plus-One crashes a sealed party. His invitation is Bureau paper. He is saving a seat for Mr. Grey.  
**Plan source:** Branch B, Gala Night. Live `enemy_gatecrasher`.

### Where it is implemented

- **Point.** Treasury gala, (4, 25), `quest_gala_night` step `gatecrasher`. Madame Flurry is at (7, 21) and is not drawn.
- **Trigger.** First `barkOnAggro`. Once.
- **Hook.** Aggro message. Mesh is the party-crasher model at scale 1.25: gold suit, pink cap, shades.
- **Before.** Gala tables. **After.** The fight, with party-crasher adds.
- **Presentation.** Full-viewport still, skip, once. **New hook.**

### Image spec

`cs-15-bureau-letterhead.png` → `src/assets/cutscenes/cs-15-bureau-letterhead.png`. 16:9, 1280×720.

### Shot

One oversized guest in a gold suit `#d9b44a`, pink cap `#ff5ad1`, shades, white shoes, skin `#c98e62`, stepping through a shut gate that has bent around him. He holds a blank folded card, cream paper, no letterhead marks. An empty chair beside a gala table has a place set with nothing on the plate. The near lawn is empty.

### Motif

The lie of an invitation. The empty chair is for the greys, who have their own still. The card stays blank so no Bureau name is painted.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. Sky #8cc4e8. One oversized blocky guest in a gold suit #d9b44a, pink cap #ff5ad1, dark shades, white shoes, skin #c98e62, pushing through a bent shut gate. He holds a blank folded cream card. Beside him a gala table and one empty chair with an empty plate. He is in the upper two-thirds. The near lawn is empty.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, speech bubbles, or marks on the card, cap, or gate. No player, no president, no hand, shadow, silhouette, or reflection. No creator. No robots and no blue creatures. No grey-suited men in this picture.

### Continuity

Mr. Grey is not in frame. The empty chair is the link.

### Later text

Shipped defeat line can stay in chat later: "Tell Mr. Grey... I tried to save him a seat..."

---

## CS-16 — Escalating

**ID:** CS-16  
**Title:** Escalating  
**Act:** 2, the lies  
**Priority:** should  
**Story beat:** The Rogue Process is a machine at the racks, escalating upward at the print hour. It is not a sproto. Its screen stays blank in the still, even though the code texture paints letters.  
**Plan source:** Branch C, Server Meltdown. Live `enemy_rogue_process`, robot head, and `obj_lore_printer_log_1` beside the racks.

### Where it is implemented

- **Point.** Treasury racks, (18, 11), `quest_server_meltdown` step `rogue`. The first printer log is at (17, 8).
- **Trigger.** First `barkOnAggro`. Once.
- **Hook.** Aggro message. Head type `robot` in `src/render/actors.ts` draws a screen. The still uses a blank dark pane.
- **Before.** Humming racks. **After.** The fight.
- **Presentation.** Full-viewport still, skip, once. **New hook.**

### Image spec

`cs-16-escalating.png` → `src/assets/cutscenes/cs-16-escalating.png`. 16:9, 1280×720.

### Shot

A black-suited machine man, casing and suit `#1b1b1f`, red chest plate `#c8261e`, red eyes `#ff3b2f`, robot head with a dark green screen that is empty. One arm points up along a rack whose LEDs are `#ffd23f`. A curl of blank paper spills from the rack. No antenna that could be read as a sproto quill. The near floor is empty.

### Motif

The Printer as a log that only goes up. A machine enemy, on purpose, so the blue minds elsewhere read as minds.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. An indoor server row, racks with small yellow lamps #ffd23f. One mechanical humanoid in a black suit #1b1b1f, red chest plate #c8261e, red eyes #ff3b2f, a box head with a blank dark-green screen and no glyphs, one arm pointing up. A curl of blank paper spills from a rack. The figure is in the upper two-thirds. The near floor is empty.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, speech bubbles, or glyphs on the screen or the paper. No player, no president, no hand, shadow, silhouette, or reflection. No creator. This figure is a machine. Do not draw him as a blue creature with a yellow muzzle.

### Continuity

Spam Bot is the same family and is not given a still, so the robot head leads only here.

### Later text

Shipped aggro bark, unchanged.

---

## CS-17 — Normal Bear

**ID:** CS-17  
**Title:** Normal Bear  
**Act:** 2, the lies  
**Priority:** must  
**Story beat:** The Grizz is a bear suit sent to end the Sunday broadcast. The zip is the tell. The headline was written first.  
**Plan source:** Branch B and E, the Ranch. Live `enemy_grizz` examine and barks. File `obj_lore_operation_grizz`.

### Where it is implemented

- **Point.** Ranch, (17, 5), `quest_sproto_ranch` step `grizz`. The corral stone is the other ranch still and is not in this frame.
- **Trigger.** First `barkOnAggro`. Once.
- **Hook.** Aggro message. Model `enemy_bear_raider`: bear head, club.
- **Before.** The camera with the taped lamp. **After.** The fight.
- **Presentation.** Full-viewport still, skip, once. **New hook.**

### Image spec

`cs-17-normal-bear.png` → `src/assets/cutscenes/cs-17-normal-bear.png`. 16:9, 1280×720.

### Shot

A blocky bear, fur `#6b4a2b`, paler snout, black nose, small black eyes, a club in one paw. A metal zip runs down the spine of the fur, half open, showing dark cloth underneath, not skin and not a person we know. The ranch camera watches, red lamp taped. No headline paper. The near dirt is empty.

### Motif

The lie of a natural animal. The zip is the Bureau's costume. Not a sproto, not Nobu, not a creator.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. Sky #8cc4e8. A ranch yard. One blocky bear, fur #6b4a2b, lighter snout, black nose, small black eyes, holding a simple club. A metal zipper runs down the back of the fur and is half open over dark cloth. A tripod camera with a taped red lamp watches from the side. The bear is in the upper two-thirds. The near dirt is empty.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, speech bubbles, or a headline. No player, no president, no human face in the zip, no hand, shadow, silhouette, or reflection. No creator. No robots and no blue creatures.

### Continuity

CS-04 is the same ranch without the bear. Do not combine them.

### Later text

Shipped aggro line, unchanged: "RAWR. I am a normal bear."

---

## CS-18 — Altitude Yes

**ID:** CS-18  
**Title:** Altitude Yes  
**Act:** 2, the lies  
**Priority:** must  
**Story beat:** The Rugmancer pulled the academy's gold and invoiced a point in the sky: no degrees, just "yes." Grey robes, grey skin, a green light.  
**Plan source:** Branch C and D, Moonward. Live `enemy_rugmancer` and `obj_lore_bursar_ledger`.

### Where it is implemented

- **Point.** Moonward Academy, (29, 6), `quest_moonward` step `rugmancer`. The torn ledger is in the same zone.
- **Trigger.** First `barkOnAggro`. Once.
- **Hook.** Aggro message. Look: red hood `#8a1d2a`, grey skin `#9aa0a6`, staff with green orb `#6bff8a`.
- **Before.** The star-fort halls. **After.** The fight.
- **Presentation.** Full-viewport still, skip, once. **New hook.**

### Image spec

`cs-18-altitude-yes.png` → `src/assets/cutscenes/cs-18-altitude-yes.png`. 16:9, 1280×720.

### Shot

A hooded figure in red `#8a1d2a`, grey skin, face mostly shadow, holding a staff topped with a green orb. He stands on a tower roof among pointed spires. He looks straight up. The sky `#8cc4e8` has one pale seam, like a fold, and nothing beyond it looks back. A torn blank page is pinned under his foot, no writing. The near roof is empty.

### Motif

Upstairs as altitude. The seam is a hint of a larger room, not a person. The robe is a bursar, not a maker.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. Sky #8cc4e8 with one pale fold like a seam and no face in it. A star-fort tower roof and pointed spires. One hooded figure in a red robe #8a1d2a, grey skin #9aa0a6, face in hood shadow, holding a staff with a green orb #6bff8a, looking straight up. A torn blank page under one foot. The figure is in the upper two-thirds. The near roof is empty.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, speech bubbles, or writing on the page or the robe. No player, no president, no hand, shadow, silhouette, or reflection. No creator and no being in the sky. No robots and no blue creatures.

### Continuity

The seam returns, closer, in CS-23, with the goggles and without this man.

### Later text

Shipped aggro bark, unchanged.

---

## CS-19 — Platform Cost

**ID:** CS-19  
**Title:** Platform Cost  
**Act:** 2, the lies  
**Priority:** must  
**Story beat:** The Extractor skims fees to a platform that is very high up. Grey suit, grey face, very large eyes. He is not a sproto and not the Two Greys.  
**Plan source:** Branch C, the Hatchery. Live `enemy_extractor` examine and look.

### Where it is implemented

- **Point.** The Hatchery, (12, 4), `quest_hatchery` step `extractor`. Incubators are the next still, not this one.
- **Trigger.** First `barkOnAggro`. Once.
- **Hook.** Aggro message. Look: skin `#9aa3a8`, bald, large head (`headSize` 1.25), eyes `#111418`, suit `#5c636c`, white shirt, dark tie, briefcase.
- **Before.** The launchpad. **After.** The fight.
- **Presentation.** Full-viewport still, skip, once. **New hook.**

### Image spec

`cs-19-platform-cost.png` → `src/assets/cutscenes/cs-19-platform-cost.png`. 16:9, 1280×720.

### Shot

A bald grey man with a large head and large solid black eyes, suit `#5c636c`, white shirt, dark tie, black shoes, briefcase. He stands on a paved pad among stone egg-cradles that are only background. He holds the briefcase up, as if offering it to the sky. The sky is empty `#8cc4e8`. No ship, no face, no beam with a person in it. The near pad is empty.

### Motif

The Printer's skim, aimed up. Large eyes are his shipped face, not a creator's. The cradles hint at the Hatchery without telling CS-24's cold shell.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. Sky #8cc4e8, empty. A paved pad and a few stone egg-cradles in the background. One bald blocky man, large head, grey skin #9aa3a8, large solid black eyes #111418, grey suit #5c636c, white shirt, dark tie, holding a briefcase up toward the empty sky. He is in the upper two-thirds. The near pad is empty.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, speech bubbles, or marks on the briefcase. No player, no president, no hand, shadow, silhouette, or reflection. No creator, no ship, no face in the sky. No robots with screens and no blue creatures. He is a grey-suited skimmer, not a sproto.

### Continuity

Do not dress him like Mr. Grey. The large head and black eyes are the difference. The cold cradle is CS-24, without him.

### Later text

Shipped aggro line, unchanged: "A platform cost. The platform is very high up."
