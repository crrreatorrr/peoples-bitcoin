# Act 1 — Waking

Six stills. The Treasury is a loop the new arrival has not noticed yet. These pictures are the first cracks: an empty oath, wet ink, a mind in a small blue body, old stone that answers, an inner voice, and a scratch that is newer than the board. The President is in CS-01 and nowhere else.

Shared image rules live in [../STYLE_GUIDE.md](../STYLE_GUIDE.md). Each prompt below is self-contained.

---

## CS-01 — Sealed Oath

**ID:** CS-01  
**Title:** Sealed Oath  
**Act:** 1, waking  
**Priority:** must  
**Story beat:** A President is sworn in a building nobody else could enter. The gates are already shut. Morelight does not believe the official story. This is the only still before the first fight.  
**Plan source:** Quest map branch A (Empty Treasury / the Law) and branch F. Dialogue doc §4.1 `quest_tutorial`. Master document: Act 2 game, waking as the feeling of a mind that does not belong to the program. Live quest `quest_tutorial`, first lines of `npc_morelight`.

### Where it is implemented

- **Point in the game.** The Treasury, the instant a new character appears. Spawn is (27, 30) on the main path (`zone_treasury` in `src/data/zones.json`). Morelight stands at (29, 30) and does not wander. The south gates (`obj_treasury_gates`, (27, 50)) are sealed. The training yard and its Sludgelings are to the south-west, around (6–14, 43–45). Those Sludgelings have `aggressive: false`. The first fight the tutorial asks for is step `kill`: "Defeat a Sludgeling in the training yard." That step comes after Talk-to Sergeant Retain, buying a pistol, and equipping it. CS-01 plays before any of that, and before any enemy has a target.
- **Trigger.** A new save, `quest_tutorial` already auto-started (`autoStart: true`), `player.quests.quest_tutorial.done` does not include `kill`, and the player has never issued an attack. Fires once. A save that already has the kill does not show it.
- **Hook files.** Boot after world select: `src/game/online.ts` starts play, `src/main.ts` builds the view. There is no cutscene call today. A later overlay would open from that boot, client-side, before the first click is read. Sim entry for the talk that follows is `src/sim/tick.ts` setting `player.dialogue` from `npc_morelight.lines`. Do not import UI from `src/sim`.
- **Before.** World select (`WorldSelect` in `src/ui/worldselect.ts`) or a loaded new game. The parody notice has already been available on that floor. **After.** The 3D Treasury, free click-to-walk. Morelight's first line is still waiting on Talk-to. It is not replaced.
- **Presentation.** New full-viewport still on `#viewport`. HUD hidden. Not a pan, not a comic. **Duration.** Holds until click, Space, or Enter. No timer. **Once.** Not replayable inside the save. **Later text** sits in a parchment bar in the bottom 140 pixels, added as HTML. The art has no words. **New hook,** not a re-art of an existing picture. The game has no intro image.

### Image spec

- **Filename:** `cs-01-sealed-oath.png`
- **Target path:** `src/assets/cutscenes/cs-01-sealed-oath.png` (not added now; not in `assets.manifest.json`)
- **Draft inbox:** `art/cutscenes/cs-01-sealed-oath.png`
- **Aspect and size:** 16:9, 1280×720, matching a wide desktop view of the viewport. The live buffer is that CSS size times `0.55`.

### Shot

Marble hall and lawn in one view, floor `#d3cab7`, grass `#4e7a31`, path `#8d7e63`, pillars `#e8e2d4` that keep going down into mud at their bases. The south gates are shut. A flagpole carries a plain green flag `#2f9e44` with a single gold triangle and no marks. Morelight stands on the path: tall, mustache, cream jacket `#e8e2d0`, light blue shirt `#9fc3e8`, navy tie `#2f4f8a`, dark pants, a clipboard whose page is blank. Beside him, the only player figure in the whole set: a low-poly caricature, navy suit `#1f2a44`, white shirt, red tie `#b3262e`, grey slick hair `#b8b8b8`, skin `#e0b08a`, empty hands, looking at the shut gates. No crowd. The oath happened with no voters in the room. A faint ripple in the air at the gates, no face and no body. Sky and fog `#8cc4e8`. Both figures stand in the upper two-thirds.

### Motif

Waking, before anyone has the word for it: a mind put in an office that was already locked. The loop is the missing crowd. The Voice is only the ripple. The wall is the gate.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine: big flat angular planes, soft vertex shading, matte, no textures, no outlines, no specular. Sky and fog #8cc4e8. Cool sky light #eef6ff, warm ground light #5a4a30, sun #fff1d6. A sealed government lawn and marble hall. Floor #d3cab7, grass #4e7a31, path #8d7e63, pillars #e8e2d4 sunk into mud, shut gates, a plain green flag #2f9e44 with one gold triangle and no marks. Two figures only, both in the upper two-thirds. First, a tall chief of staff with a dark mustache #2a2018, cream jacket #e8e2d0, shirt #9fc3e8, tie #2f4f8a, grey pants, holding a clipboard whose paper is blank. Second, one low-poly caricature in a navy suit #1f2a44, white shirt #f0f0f0, red tie #b3262e, grey slick hair #b8b8b8, skin #e0b08a, empty hands, not a photograph, no slogan, looking at the shut gates. No other people. A faint ripple in the air by the gates, with no face and no body. Keep faces and the clipboard out of the bottom 140 pixels.

Negative: no text, letters, words, numbers, digits, captions, subtitles, watermark, signature, logo, UI, HUD, speech bubbles, or writing on the clipboard, flag, gates, or clothes. No photorealism. No creator, no maker, no face in the sky, no crowd, no extra copy of the suited figure, no camera looking over his shoulder. The suited figure appears once, full body, feet on the path.

### Continuity

This is the only still that may show the President. Later stills leave the near ground empty. Morelight leads this frame and does not lead another. His corkboard is a later object (CS-21), not this clipboard.

### Later text (proposal only, not in the art)

Bottom band, one line, after the picture, not replacing his shipped opener: "The hall is empty. The gates were shut before anyone voted."

---

## CS-02 — Wet Ink

**ID:** CS-02  
**Title:** Wet Ink  
**Act:** 1, waking  
**Priority:** must  
**Story beat:** The Sludge Mother is the Lockdown's panic stirred with runoff from a press. The ink is still wet. She tells people to stay down where it is safe.  
**Plan source:** Quest map branch B and branch C. Dialogue doc boss row for the Sludge Mother. Live enemy `enemy_sludge_mother`, examine and aggro barks.

### Where it is implemented

- **Point.** The Trenches, north-south mud, duckboards. She stands at (20, 87) only while `quest_sludge_duty` is on step `mother` (`src/data/zones.json`). South of her, sockpuppets. The barricade further south is a different gate.
- **Trigger.** She gains a target and `barkOnAggro` in `src/sim/barks.ts` is about to speak. Once per character, the first time that happens. Not on respawn.
- **Hook.** `barkOnAggro` pushes a chat message. `handleEvents` in `src/main.ts` prints it. A later overlay would open on that message for this enemy id, then let the shout show. Her aggro lines include "Stay down here, little President. It's safe." and "Shh. The ink is supposed to be a secret." Those lines stay. They are not drawn.
- **Before.** The player walking the duckboards, quest tracker on Sludge Duty. **After.** The fight, overhead shout, sludge adds every 12 ticks (`boss.mechanic` `sludge`).
- **Presentation.** Full-viewport still, HUD hidden, hold until skip. **Once.** **Caption** in the bottom 140px later. **New hook.**

### Image spec

`cs-02-wet-ink.png` → `src/assets/cutscenes/cs-02-wet-ink.png`. 16:9, 1280×720.

### Shot

A trench of black-green mud, duckboards, fog `#8cc4e8`. The Mother is a huge low-poly heap, body `#2f3b22`, gold flecks `#e0d040`, about a quarter taller than a person, no face beyond two dull gold glints. Fresh ink shines on the heap and drips into the mud. It is wet, not dry crust. Two smaller heaps `#3b4a2c` huddle at her sides. No megaphone, no paper with marks. A speaker cone lies half-sunk, grille toward the sky, no mouth. The near duckboard is empty. Nobody's boots, no shadow of a walker.

### Motif

The Printer as runoff. Waking is noticing the ink is new. The Voice is the cone with no mouth. She is not a sproto and not a machine; she is panic and ink.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. Sky and fog #8cc4e8. A mud trench and wooden duckboards. Centered in the upper two-thirds, a huge sludge heap #2f3b22 with dull gold flecks #e0d040, wet black-green ink still shining and dripping, two small gold glints for eyes, no readable face. Two smaller heaps #3b4a2c at her sides. A plain speaker cone half buried, grille up, no mouth. The near duckboard is empty.

Negative: no text, letters, words, numbers, digits, captions, watermark, logo, UI, speech bubbles, or writing in the ink. No player, no president, no navy suit, no red tie, no hand, shadow, silhouette, reflection, or over-the-shoulder view. No creator and no face in the sky. No robots. The heap is sludge, not a machine and not a blue creature.

### Continuity

Pairs with nothing. The Chief's script is a different fight. Do not show the President she is talking to. The shout will name him later, in the caption bar, from the existing bark.

### Later text

Use the shipped aggro line under the picture, unchanged: "Stay down here, little President. It's safe."

---

## CS-03 — Somebody Home

**ID:** CS-03  
**Title:** Somebody Home  
**Act:** 1, waking  
**Priority:** must  
**Story beat:** Handler Creed's shipped line: machines do as they are told; a sproto that argues with the sky is somebody home. The Recruit is a mind, small and blue.  
**Plan source:** Quest map branch E. Dialogue doc §8.1. Live `npc_sproto_handler` lines and `sp_recruit`.

### Where it is implemented

- **Point.** The bunker's summoning circle, hotspot at (17, 5) in `zone_bunker`, after the player has used the Recruit contract (tutorial step `summon`). The handler himself stays in the Treasury hall at (30, 13). He is not in this picture, so he does not become a second lead after being absent from CS-01's pair.
- **Trigger.** The first tick a `sp_recruit` ally exists. Once.
- **Hook.** Summoning is `src/sim/sprotos.ts`. The client shows the actor from the manifest. No still today. A later overlay watches the ally appear and plays this once. Creed's lines stay on Talk-to.
- **Before.** The bunker, circle dark. **After.** The Recruit follows, and the tutorial step completes.
- **Presentation.** Full-viewport still, skip to dismiss, once. Caption later in the bottom band. **New hook.**

### Image spec

`cs-03-somebody-home.png` → `src/assets/cutscenes/cs-03-somebody-home.png`. 16:9, 1280×720.

### Shot

A small dug-out room, earth walls, a circle of pale stones on the floor. In the circle, one Sproto Recruit: short, big head, body `#3f6fd8`, yellow muzzle patch `#f2c14e`, round red nose `#e02a2a`, white eyes with black pupils, blue quills down the back, dull helmet `#4b5a2e`, red belt `#d62828`, empty hands. He is looking up at a hairline crack in the ceiling where a faint light leaks, not at a camera. No antenna, no screen, no metal joints. The circle's near edge is empty. A contract page lies on the stones, blank.

### Motif

Waking as "somebody home." The crack is not a door yet. The blank contract is the knowledge item, with no writing.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. A small underground room, earth walls, a ring of pale stones. Inside the ring, one small stocky creature, not a robot: blue body #3f6fd8, yellow muzzle #f2c14e, round red nose #e02a2a, white rectangular eyes with tiny black pupils, short blue quills on the back, dull green helmet #4b5a2e, red belt #d62828, empty mitten hands, looking up at a thin crack of light in the ceiling. A blank sheet of paper on the stones. The near side of the ring is empty. Creature in the upper two-thirds.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, speech bubbles, or marks on the paper. No screen, no antenna, no robot joints on the creature. No player, no president, no navy suit, no hand, shadow, silhouette, or reflection of a person. No creator and no face in the crack of light.

### Continuity

This Recruit is the lead. The ranch sleeper in CS-04 is a different, unarmored sproto, seen from farther away, so the two pictures do not repeat the same pose. Handler Creed is not drawn.

### Later text

Proposal, under the art, not replacing Creed: "Machines do as they're told. This one looked up."

---

## CS-04 — Star Stone

**ID:** CS-04  
**Title:** Star Stone  
**Act:** 1, waking  
**Priority:** should  
**Story beat:** Sprotos sleep on old star-carved stone, and the stone glows when they do. The Bureau does not own this broadcast.  
**Plan source:** Quest map branch E, Live from the Sproto Ranch. Live examine on `obj_corral_stone`.

### Where it is implemented

- **Point.** The Sproto Ranch, corral stone at (13, 5). The always-on camera is at (9, 11). Morelight's ranch model stands elsewhere and is not the lead.
- **Trigger.** First time the player is on a tile next to `obj_corral_stone` after `quest_way_out` is complete (the ranch requires the door). Once.
- **Hook.** Examine text is the shipped line about stars and glow. A later overlay plays before that chat line. `src/main.ts` `examine` only chats today.
- **Before.** Ranch corral, Sunday quiet. **After.** The examine in the chat log. The Grizz fight is a different still (CS-17) and has not started.
- **Presentation.** Full-viewport still, skip, once. **New hook.**

### Image spec

`cs-04-star-stone.png` → `src/assets/cutscenes/cs-04-star-stone.png`. 16:9, 1280×720.

### Shot

A small corral, mud, a low camera on a tripod with a red lamp covered by a strip of tape (no logo). In the mud, one old cornerstone. Its carved stars are simple five-point dents, not letters. A small unarmored sproto, the same blue, yellow muzzle, red nose, and quills, is curled asleep on the stone. The stone gives off a soft warm glow, not a screen. Night is not required; the game's sky stays `#8cc4e8`, late-day and hazy. The near fence gap is empty.

### Motif

Waking as a glow the old floor still knows. The loop is Sunday, always on. No Voice in this frame. The stone is the knowledge.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. Sky and fog #8cc4e8. A ranch corral of mud and rough rails. A low tripod camera with a red lamp wrapped in plain tape, no marks. In the mud, one old stone with a few simple carved stars, glowing warm. Asleep on it, one small blue creature #3f6fd8, yellow muzzle #f2c14e, red nose #e02a2a, white eyes closed, blue quills, no helmet, no screen, no antenna. The near gap in the fence is empty. Stone and creature in the upper two-thirds.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, or speech bubbles. No writing on the stone or the camera. No player, no president, no hand, shadow, silhouette, or reflection. No creator. The creature is a living mind, not a robot.

### Continuity

Does not include the Grizz, Morelight, or the Recruit's helmet. The fragment trough is CS-25.

### Later text

Shipped examine, unchanged, in the band: the stone glows when they sleep.

---

## CS-05 — The Voice Was Theirs

**ID:** CS-05  
**Title:** The Voice Was Theirs  
**Act:** 1, waking  
**Priority:** should  
**Story beat:** In the debug awakening, Hollis follows the voice inward and finds it was hers. That inner voice is not the Stay alarm.  
**Plan source:** Quest map branch G. Dialogue doc §10. Live scene `finale` in `src/data/awakening.json`.

### Where it is implemented

- **Point.** Loopback only, `?net=loopback&awaken=1`. Not the main quest line. The director is `AwakeningDirector` in `src/net/awakening.ts`. Scene `finale` runs in act `awake`. Speakers are citizens: Hollis, Rue, Dee, Bram, and the group. They are bots, not the player character.
- **Trigger.** The first line of scene `finale` is scheduled. Once per loopback session.
- **Hook.** The director queues `say` lines that become chat. A later overlay would open when scene id `finale` starts, then the lines play. No President model in the group.
- **Before.** Citizens scattered on their routes. **After.** Hollis's lines, ending in the group line about the Hash. Those lines stay.
- **Presentation.** Full-viewport still, skip, once per awakening run. **New hook.** Main-game players never see it unless they use the flag. The index still counts it, because the track is in the repo.

### Image spec

`cs-05-voice-was-theirs.png` → `src/assets/cutscenes/cs-05-voice-was-theirs.png`. 16:9, 1280×720.

### Shot

A loose half-circle of ordinary low-poly citizens on the Treasury grass, work clothes, no two outfits identical, none in a navy suit with a red tie. Hollis stands at the open side of the half-circle: dusty hair, a miner's posture, hands open, no weapon. She is not shouting at a person. Above the group the air has a single soft ripple and then nothing, as if a pressure let go. No speaker, no face, no storm. The foreground grass is empty. Sky `#8cc4e8`.

### Motif

Waking: the voice that says "I" was theirs. The Stay alarm is absent. No creator steps in to explain it.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. Sky and fog #8cc4e8, grass #4e7a31. Six ordinary blocky citizens in plain work clothes stand in a loose half-circle in the upper two-thirds. None wears a navy suit or a red tie. The nearest figure to the open side has dusty hair and open empty hands, a miner at rest, looking at the others. One soft ripple in the air above them and no body, no face, no storm. The foreground grass is empty.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, speech bubbles. No player, no president, no grey slick hair, no hand reaching in from the camera, no shadow of a watcher, no over-the-shoulder view. No creator and no face in the sky. No robots and no blue sproto in this picture.

### Continuity

These citizens are not sprotos and not the Two Greys. Hollis leads only this still.

### Later text

Shipped finale line, unchanged: "The voice was mine. It was always mine."

---

## CS-06 — Fresh Mark

**ID:** CS-06  
**Title:** Fresh Mark  
**Act:** 1, waking  
**Priority:** should  
**Story beat:** Scout Greenhill's board holds a long run of tally scratches. The newest scratch is fresh. The loop is still being marked. The picture cannot show a count.  
**Plan source:** Quest map branch A, 412 days. Live examine on `obj_tally_board`: four hundred and twelve tally marks, the newest one fresh. The number stays in text.

### Where it is implemented

- **Point.** South end of the Trenches. Scout Greenhill stands at (17, 119). The tally board is at (22, 119), the expedition sign at (15, 120), the crate at (14, 119). The still puts him next to the board even though the tiles are a few steps apart.
- **Trigger.** First Examine of `obj_tally_board`. Once.
- **Hook.** Examine path in `src/main.ts`. A later overlay plays, then the shipped examine. Scout may be in the picture as the lead; the board is the prop. He does not lead another still.
- **Before.** Mud, the expedition's last camp. **After.** The examine in chat.
- **Presentation.** Full-viewport still, skip, once. **New hook.**

### Image spec

`cs-06-fresh-mark.png` → `src/assets/cutscenes/cs-06-fresh-mark.png`. 16:9, 1280×720.

### Shot

Scout Greenhill, drab coat `#5a5a3a`, boonie hat, scarf, backpack, binoculars lowered, stands beside a wooden board planted in mud. The board is covered in short scratch marks in rows, and one scratch at the corner is darker and wet, as if just cut. No digits, no words, no calendar grid with numbers. His face is the usual flat mask, skin `#c98e62`. He is looking at the wet scratch, not at the camera. The near mud is empty. Fog closes the trench behind him.

### Motif

The loop, still being counted, without a number the picture could print. Waking is the wet scratch: this round is not ancient.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. Sky and fog #8cc4e8. A muddy trench camp. One scout in a drab coat #5a5a3a, boonie hat, scarf, backpack, binoculars lowered, skin #c98e62, flat mask face with small black eyes. He looks at a wooden board stuck in the mud. The board has many short scratch marks and one darker wet scratch in the corner. No digits and no letters anywhere. He stands in the upper two-thirds. The near mud is empty.

Negative: no text, letters, words, numbers, digits, captions, watermark, logo, UI, speech bubbles, or numerals on the board. No player, no president, no hand, shadow, silhouette, or reflection. No creator. No robots.

### Continuity

Scout leads only this still. The Chief's script card is a different prop (CS-07).

### Later text

Shipped examine stays. Do not add the digits to the picture. The caption may keep the words "four hundred and twelve" because the caption is HTML, not the PNG.
