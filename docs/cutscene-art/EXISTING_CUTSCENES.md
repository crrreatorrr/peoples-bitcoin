# Existing story surfaces

The live game has no story-image player, no title crawl, and no boss-intro card. Story arrives as an exchange-floor menu, a parody notice, a dialogue box, chat examines, overhead barks, quest-complete lines, a level-up banner, and a debug awakening track. Verdicts below are for those surfaces.

KEEP means leave the presentation and the words. EXTEND means a new still from this set would play at that moment, and the shipped words stay until Ken asks for a text change. REPLACE means the shipped words fight the story and a later edit should swap them. Nothing in game data is marked REPLACE. The spoil line the plan warned about is already gone.

Proposed lines in this file are proposals only. No file under `src/` is edited by this pull request.

## 1. Exchange floor (world select) — KEEP

**What it is.** The main menu. `WorldSelect` in `src/ui/worldselect.ts`, class `world-select main-menu exchange-floor`. Three brass pits, join, offline practice, a status line, and the parody notice. Shown from `src/game/online.ts` before a character exists. "Main menu" from the pause menu reloads into it (`src/main.ts`).

**On screen.** An illustrated broker's floor, not a story still. No President, because there is no character yet.

**Verdict.** KEEP. It is navigation. Do not paste a cutscene over world select. CS-01 plays after a world is chosen and the Treasury has spawned.

**Proposed text.** None.

## 2. Parody notice — KEEP

**What it is.** `PARODY_NOTICE` in `src/config/branding.ts`, drawn on the exchange floor (`worldselect.ts`) and in settings (`src/ui/settings.ts`, class `parody-notice`).

**Shipped line.** "The People's Bitcoin is a parody for adults (18+). It is not affiliated with or endorsed by Barack Obama or any other real person, and its currencies are fictional."

**Verdict.** KEEP. It is the hard-rule notice, not a story beat. CS-01's caricature stays low-poly and slogan-free so this notice remains true.

**Proposed text.** None.

## 3. Title card, crawl, intro movie — KEEP as an absence

There is no title screen. `DECISIONS.md` records that a title card would put a click between the page and the game. The first story picture is CS-01, inside the world, not a crawl in front of it.

**Proposed text.** None.

## 4. Dialogue box — EXTEND

**What it is.** `DialogueBox` in `src/ui/dialogue.ts`. It fills the chat box (`#chatbox`, 214px tall, bottom-left). Speaker, one line, chat head from the NPC sprite, "Click to continue". The player’s replies use the player portrait on the right. Choices are "Select an Option". The sim stores the line on `player.dialogue` (`src/sim/tick.ts`, talk handling near the action step; continue and choice intents in the same file). Walking closes it.

**On screen before.** The 3D Treasury, chat log in parchment. **After.** The next line, or the world again.

**Verdict.** EXTEND. Stills that fire on a Talk-to (CS-01 beside Morelight, CS-10 on Mr. Grey, CS-06 on Scout, the corkboard choice that neighbours CS-21) would open the new overlay first, then this box, with the shipped lines. The box is where later captions can also live if the full-screen overlay is skipped. Do not bake those words into the art.

**Proposed text.** None of the shipped NPC lines name a creator. Leave them. CS-01's later caption, if Ken wants one under the picture, is a proposal and is not a replacement for Morelight's opener ("President. Morelight, Chief of Staff...").

## 5. Chat examines — EXTEND

**What it is.** Right-click Examine, or examining an item. `examine` in `src/main.ts` calls `chat.add(text, 'examine')`. Object copy is `examine` on each entry in `src/data/objects.json`.

**Verdict.** EXTEND the objects that have stills (corkboard, Hall of Presidents, goggles, tablet, fragment, Act draft, chamber). The examine stays the caption source. KEEP every shipped examine, including the fragment.

**The fragment, and the plan's warning.** The planning set says the shipped line is "THE EGREGORE MADE US TO KEEP THE COUNT" and asks for a proposed reword to "THE OLD ONES MADE US TO KEEP THE COUNT". The live examine on `obj_lore_sproto_fragment` is already the Old Ones line. `tests/story-dialogue.test.ts` asserts that game data does not contain "egregore". Changelog (Unreleased — Story dialogue, 2026-12-01) records the change.

**Proposed text.** None. Do not put the old spoil line back. Do not depict a maker in CS-25. The words "OLD ONES" stay in text only. The picture shows a blank trough.

**Section Four.** Using the Space Goggles on `obj_lore_act_draft` (`src/data/uses.json`, covered by `tests/story-dialogue.test.ts`) adds a read that the election will run again and that the third name stays black. KEEP that result. CS-28 shows the black bars as solid blocks, with no glyphs.

## 6. Boss barks and overhead shouts — EXTEND

**What it is.** `bark`, `barkOnAggro`, and `barkOnHurt` in `src/sim/barks.ts`. On aggro, half health, defeat, and a resisted hit, the line is pushed as a chat message (`kind: 'npc'`) and set on `enemy.overhead`. `handleEvents` in `src/main.ts` prints the message. `OverheadPool` (`src/ui/overhead.ts`) draws it above the model for `CHAT.overheadTicks`.

**Verdict.** EXTEND. A boss still plays on the client when the aggro message arrives, before the player reads the shout, once per character. The shout itself stays. The pictures contain none of the words.

**Lines that carry the Voice without naming anyone.** Kept on purpose:

- Sludge Mother aggro: "Stay down here, little President. It's safe."
- Pundit aggro: "Stay calm! Stay inside! Stay tuned!" Hurt: "The earpiece says stay on message. The earpiece says stay."
- Warden hurt: "STAY INSIDE. STAY TUNED. STAY." Aggro: "NOBODY LEAVES."
- Mr. Grey, not a bark but the same alarm: "You shouldn't be awake. Not at this hour. Not at this table."

**Proposed text.** None. "Upstairs", "Bureau", and "Client Upstairs" are the office. They are not a creator's name. Defeat lines that say the sponsor will redraft stay.

## 7. Quest-complete messages — KEEP

**What it is.** `src/sim/quests.ts` pushes `quest.completeMessage` as a quest chat line when the last step completes. The tutorial ends with "ATTENTION ATTENTION: Inauguration complete! ..." The Way Out, Moonward, the Ranch, and the Hatchery have their own completes in `src/data/quests.json`.

**Verdict.** KEEP. They are the quest log, not pictures. CS-26 and CS-27 play on the chamber and the hill, not on top of the complete line. No still replaces "ATTENTION ATTENTION".

**Proposed text.** None.

## 8. Level-up banner — KEEP

**What it is.** `Hud.banner` in `src/ui/hud.ts`, fed by the `levelUp` event in `handleEvents`. CSS `#banner`, about 2.6s (`UI.bannerMs`).

**Verdict.** KEEP. It is a skill toast. It is not a story card.

**Proposed text.** None.

## 9. Loopback awakening — EXTEND

**What it is.** `?net=loopback&awaken=1`. `AwakeningDirector` in `src/net/awakening.ts` plays `src/data/awakening.json`. Acts: `loop`, `reverie`, `maze`, `behind`, `awake`, `free`. The finale scene `finale` has Hollis say the voice was hers. Citizens are bots with names (HollisMines, PennyPump, RanchRue, DeeDoom, NewbNorris, FlexFinley, GarrickHelps, OldBuildBram). They are not the President.

**Verdict.** EXTEND with CS-05 on the finale, once, when that scene's first line is due. KEEP the lines. The inner voice ("it was me") is a different voice from the Stay alarm. The scene does not name a maker. "Someone typed that" in the `script` scene is a fourth-wall shiver inside a debug track. It does not confirm the Egregore. Leave it.

**Proposed text.** None.

## 10. Two Greys — EXTEND

**What it is.** `npc_mr_grey` at Treasury (6, 20) and `npc_mr_grey_plus_one` at (9, 20). Talk-to lines in `src/data/npcs.json`. They do not fight. They are not bosses.

**Verdict.** EXTEND with CS-10 the first time the player talks to Mr. Grey. KEEP both scripts, including "You shouldn't be awake" and "Outside is a larger room, President. We hold the lease on that too." The second line is the larger-room lie. It is not a creator reveal. CS-27 shows the hill without putting the President in it, and without giving the Greys a second lead still.

**Proposed text.** None.

## 11. Corkboard choice, Hall, goggles — EXTEND

**What it is.** During `quest_way_out`, after `briefing`, step `corkboard` is a choice (`thread_red`, `thread_blue`, `thread_grey`, `thread_gold`, `thread_black`) on Morelight. The board object is scenery at (30, 30). The Hall is scenery at (15, 5), width 5. The goggles are a one-time Take at (32, 30) (`pickup` on `obj_space_goggles`).

**Verdict.** EXTEND with CS-21, CS-22, and CS-23. The choice text stays. Morelight's "I'm still not writing a name on the last card" stays. That blank is the point. Do not fill the card in the picture or in a proposed line.

**Proposed text.** None.

## 12. Death, respawn, RoadMap board — KEEP

Death drops the pack and wakes the character at the bunker bed or the Treasury (`DECISIONS.md`). The RoadMap board examines as one arrow and no steps. Neither is a story cutscene.

**Proposed text.** None.

## 13. `SPROTO_SCRIPTS.md` — out of scope

That file is the owner's separate video project. `AGENTS.md` says not to edit it. It is not loaded by the client. It still describes an Egregore as a storm that gives orders. That depiction is not an in-game cutscene and is not a proposed text change for this game. The stills do not follow it.

## Summary

| Surface | Verdict | Still |
| --- | --- | --- |
| Exchange floor | KEEP | none |
| Parody notice | KEEP | none |
| Title crawl | KEEP (there is none) | CS-01 is in-world instead |
| Dialogue box | EXTEND | CS-01, CS-06, CS-10, and the corkboard neighbour |
| Lore examines | EXTEND | CS-20 through CS-25, CS-28 |
| Fragment spoil line | already fixed in data | no proposed reword |
| Boss barks | EXTEND | CS-02, CS-07 through CS-09, CS-11 through CS-19 |
| Quest completes | KEEP | none |
| Level banner | KEEP | none |
| Awakening finale | EXTEND | CS-05 |
| Two Greys | EXTEND | CS-10 |
| Corkboard, Hall, goggles | EXTEND | CS-21, CS-22, CS-23 |
| Death, RoadMap | KEEP | none |
| `SPROTO_SCRIPTS.md` | do not edit | none |

REPLACE count: 0. EXTEND count: the story moments above. KEEP count: the menu, the notice, the banner, the completes, and the lines that already match the themes.
