# Act 4 — Breakthrough

Three stills. In this game the breakthrough is a door into a larger room, and the news that the election will run again. It is not the Coop-Battle portal, and it does not show who holds the minds. The near ground is empty. The President does not step through.

---

## CS-26 — It Hums

**ID:** CS-26  
**Title:** It Hums  
**Act:** 4, breakthrough  
**Priority:** must  
**Story beat:** The Teleport Chamber was declared dead. After the Warden falls it hums, the way the examine always said it did, very quietly. Nobody is in the arch.  
**Plan source:** Branch F, The Way Out, step `enter`. Live `obj_teleport_chamber` at (19, 3), `requires` `chamber_ready`.

### Where it is implemented

- **Point.** North end of the Trenches. The chamber links to `zone_outside` (12, 11) only when `chamber_ready` is set. That unlock is the reward on the Warden kill (`quest_way_out` step `warden`).
- **Trigger.** The first time step `enter` is the current step and the player is next to the chamber, before the portal moves them. Once.
- **Hook.** `usePortal` in `src/sim/zones.ts` moves the player when the chamber's `requires` unlock is set. The client hears `zoneChanged` in `handleEvents` (`src/main.ts`). The still must play before that move, or the player would already be outside. A later client checks the quest step and the target id `obj_teleport_chamber`, opens the overlay, and only then lets the interact through. Not built now.
- **Before.** The dark arch, the Warden gone (his still was CS-13). **After.** The World Out There, and then CS-27.
- **Presentation.** Full-viewport still, skip, once. The skip dismisses into the travel, it does not cancel the quest. **New hook.**

### Image spec

`cs-26-it-hums.png` → `src/assets/cutscenes/cs-26-it-hums.png`. 16:9, 1280×720.

### Shot

The chamber alone: a low metal arch `#5c636c`, no bolts, a thin cyan glow `#3fd8ff` in the seam of the ring, not a portal full of a landscape yet. Mud and duckboards around it. The gate stones are cracked where a golem used to stand, and the golem is not here. The glow does not contain a person, a face, or a room. The near boards are empty. Fog `#8cc4e8`.

### Motif

An old door remembering itself. The wall has a hole and the hole is not yet the real world. No Voice, because the law that shouted "stay" is rubble. No creator on the other side of the glow.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. Sky and fog #8cc4e8. A mud trench and duckboards. A low metal arch #5c636c with no bolts, a thin cyan glow #3fd8ff in the ring, the glow empty of any landscape or person. Cracked gate stones beside it, no golem. The arch is in the upper two-thirds. The near boards are empty.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, or speech bubbles. No player, no president, no one walking into the arch, no hand, shadow, silhouette, reflection, or over-the-shoulder view. No creator and no face inside the glow. No robots and no blue creatures.

### Continuity

CS-13 had this arch dark, with the Warden in it. He is gone. CS-27 is the hill after the trip, not the inside of the glow.

### Later text

Proposal, under the art, not a quest-text edit: "It was never dead. It was quiet."

---

## CS-27 — Larger Room

**ID:** CS-27  
**Title:** Larger Room  
**Act:** 4, breakthrough  
**Priority:** must  
**Story beat:** Outside is a larger room. The Two Greys already said they hold the lease. The picture shows the hill, the roads, and a ceiling that is still there, without showing the Greys again and without showing the player.  
**Plan source:** Branch F, post-wall. Live `zone_outside`, signpost examine, weather report. The Greys' lease line stays on their NPC, not in this frame.

### Where it is implemented

- **Point.** First arrival in `zone_outside`. The chamber drops the player at (12, 11). The signpost, the return chamber, the west trail, and the east road are the zone's landmarks.
- **Trigger.** The first `zoneChanged` event into `zone_outside`. Once. Later returns through the return chamber do not replay it.
- **Hook.** `handleEvents` already sees `zoneChanged` (`src/main.ts`). A later branch on destination `zone_outside` opens the overlay. Morelight's "I commute now" lines stay on his outside NPC and are not this picture.
- **Before.** The trench chamber. **After.** Free walk on the hill. Moonward, the Ranch, and the Hatchery are still ahead.
- **Presentation.** Full-viewport still, skip, once. **New hook.**

### Image spec

`cs-27-larger-room.png` → `src/assets/cutscenes/cs-27-larger-room.png`. 16:9, 1280×720.

### Shot

A small hill, grass `#4e7a31`, a dirt trail west, a paved road east, a lake edge, a wooden signpost with a blank board (the welcome words stay in the examine). Far off, star-fort walls and domes sit under the same sky, clearly buildings, while a few pale balloon shapes hang nearby as the official story. The sky `#8cc4e8` is a ceiling: a faint horizontal seam runs across it, the same fold as the goggles, and the land does not pass it. No people. The near slope is empty.

### Motif

Escape into a bigger loop. The wall moved. The real world is not this hill. Domes against balloons are the Tartaria lie, drawn as shapes, not as a caption.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. Sky #8cc4e8 with one faint straight seam across it like a ceiling, and nothing beyond the seam. A grassy hill #4e7a31, a dirt trail to the left, a paved road to the right, a bit of lake #2f6f9e, a wooden signpost whose board is blank. Far away, star-shaped stone forts and domes, and a few pale round balloons that are obviously balloons. No people anywhere. The near slope is empty. Landmarks sit in the upper two-thirds.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, speech bubbles, or writing on the sign. No player, no president, no grey suits, no hand, shadow, silhouette, or reflection. No creator and no face above the seam. No robots and no blue creatures in this wide shot.

### Continuity

The Greys said the lease line in CS-10. They are not repeated here. The seam matches CS-23's lens, now big enough to see without the goggles, and still empty.

### Later text

Shipped signpost examine can follow in chat. Do not shorten it in this pull request. A caption proposal, if the sign is too long for the band: "Outside is a larger room."

---

## CS-28 — Runs Again

**ID:** CS-28  
**Title:** Runs Again  
**Act:** 4, breakthrough  
**Priority:** must  
**Story beat:** With the goggles, Section Four of the Lockdown Act can be read: the election will run again. The third name stays black. The picture shows the file and the bars, not the words, and not a person who could fill the name in.  
**Plan source:** The loop is not broken by the door. Live use of `item_space_goggles` on `obj_lore_act_draft`, asserted in `tests/story-dialogue.test.ts`.

### Where it is implemented

- **Point.** The Act draft lies by the Treasury gates at (23, 48). The player uses the goggles on it after the Take in CS-23. The test expects the read to mention that the election will run again and that the third name stays black, and expects the string not to contain "egregore".
- **Trigger.** The first successful `useItem` of `item_space_goggles` on `obj_lore_act_draft`. Once. A second use does not replay the still.
- **Hook.** Item use is an intent handled in the sim; the result is a message event. `handleEvents` would open the overlay on that message, then show the shipped text. The third redaction stays black in the data and in the picture.
- **Before.** The gates, the file on the ground, goggles in the pack. **After.** The Section Four lines in chat.
- **Presentation.** Full-viewport still, skip, once. **New hook.** This is the last still in the set.

### Image spec

`cs-28-runs-again.png` → `src/assets/cutscenes/cs-28-runs-again.png`. 16:9, 1280×720.

### Shot

A thick file, cover `#c9a25a`, lying on marble by a shut gate. The file is open to a page that is almost blank. Three solid black rectangles sit where lines would be. They contain no glyphs. The goggles from CS-23 rest on the page, lenses catching the same sky seam, still unworn. No hands. The near floor is empty. The gate behind is the same sealed gate as CS-01, without the two figures who stood there.

### Motif

The loop, promised again, with the name still missing. Breakthrough here means seeing that the door did not end the election. It does not mean meeting anyone.

### ChatGPT image prompt

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine, big flat planes, soft vertex shading, matte, no textures, no outlines, no specular. Marble floor #d3cab7 beside a shut stone gate, sky #8cc4e8. An open file with a gold-brown cover #c9a25a. The page is blank except for three solid black rectangles, empty inside, no glyphs. A pair of chunky goggles with lenses #7eb6d6 lies on the page, not worn. In the lenses only, a straight seam in the sky. No hands and no people. The file is in the upper two-thirds. The near floor is empty.

Negative: no text, letters, words, numbers, captions, watermark, logo, UI, speech bubbles, or anything inside the black rectangles. No player, no president, no hand, shadow, silhouette, reflection, or over-the-shoulder view. No creator, no face, no one arriving to fill in a name.

### Continuity

Same goggles as CS-23. Same gates as CS-01, now without Morelight and without the President. The black bars are the third redaction. They are not a portrait of the Egregore and not a face.

### Later text

Keep the shipped Section Four read. Do not fill the third name. No proposed replacement.
