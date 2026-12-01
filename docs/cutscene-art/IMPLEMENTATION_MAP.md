# Implementation map

No still is wired. There is no `src/ui/cutscene.ts`. Paths in the asset column are where a later change would put the PNG and the manifest id. The inbox for drafts is `art/cutscenes/`, which the manifest tests do not scan.

## Shared hook

A later client overlay, proposed and not built:

- Module: `src/ui/cutscene.ts` (new). Full-viewport layer on `#viewport`. HUD hidden while it is open. Parchment caption in the bottom 140px, HTML, not pixels in the PNG. Dismiss with click, Space, or Enter, the same keys as `DialogueBox.continue` in `src/ui/dialogue.ts`.
- Call site: `handleEvents` in `src/main.ts`, in the `message` branch, when the message is the one named below. The sim stays pure. `src/sim` must not import the overlay (ESLint blocks `ui` imports there).
- Once: a new save list, proposed name `cutscenesSeen`, absent from `src/sim/schemas.ts` today. Do not add it in this pull request. Until it exists, nothing plays.
- The world is not paused. Dialogue does not pause the tick either. CS-01 is the exception in timing: it opens when the Treasury first appears, before the first click, so a fight cannot start under it.
- Neighbours are the quest step or the examine already in data. Text changes are not part of the hook.

Boss stills key off `barkOnAggro` (`src/sim/barks.ts`), which runs when `enemy.target` is set and `enemy.said.aggro` is still false. The client would open the still when that npc-message arrives, once, then show the existing shout.

## Rows

| ID | Trigger | Hook today | Asset path (later) | Neighbour | New or re-art |
| --- | --- | --- | --- | --- | --- |
| CS-01 | New character, `zone_treasury` spawn (27, 30), `quest_tutorial` auto-started, step `kill` not done, no enemy has a target | Spawn is `create` / load in the client boot after world select (`src/game/online.ts` into `src/main.ts`). No still runs | `src/assets/cutscenes/cs-01-sealed-oath.png` | Morelight at (29, 30), first Talk-to, `npc_morelight` lines | new |
| CS-02 | `quest_sludge_duty` step `mother`, aggro on the mother at Trenches (20, 87) | `barkOnAggro` → chat message | `src/assets/cutscenes/cs-02-wet-ink.png` | Sludge Duty briefing, Scout, then this fight | new |
| CS-03 | First successful summon of `sp_recruit` (tutorial step `summon`) | Summoning resolves in `src/sim/sprotos.ts`; the client only shows the model | `src/assets/cutscenes/cs-03-somebody-home.png` | Handler Creed, `npc_sproto_handler`, hall (30, 13); circle hotspot bunker (17, 5) | new |
| CS-04 | First time the player stands beside `obj_corral_stone` at Ranch (13, 5) during or after `quest_sproto_ranch` | Examine goes to chat only | `src/assets/cutscenes/cs-04-star-stone.png` | Ranch quest, camera at (9, 11) | new |
| CS-05 | Awakening scene `finale` becomes due (`src/net/awakening.ts`, act `awake`) | Scene lines become bot chat. Loopback only | `src/assets/cutscenes/cs-05-voice-was-theirs.png` | `awakening.json` finale, Hollis | new |
| CS-06 | First Examine of `obj_tally_board` at Trenches (22, 119), or first Talk-to Scout while `quest_sludge_duty` is started | Examine / Talk-to | `src/assets/cutscenes/cs-06-fresh-mark.png` | Scout Greenhill, expedition sign (15, 120) | new |
| CS-07 | `quest_name_calling` step `chief`, aggro at (20, 49) | `barkOnAggro` | `src/assets/cutscenes/cs-07-the-script.png` | Name Calling, script examine `obj_lore_megaphone_script` | new |
| CS-08 | Same fight, defeat bark (`bark` kind `defeat` in `src/sim/barks.ts`, called from combat on death) | defeat message | `src/assets/cutscenes/cs-08-the-card-falls.png` | Same boss, barricade `requires` `boss:enemy_wrongnamer_chief` | new |
| CS-09 | `quest_motion_denied` step `captain`, aggro at (20, 15) | `barkOnAggro` | `src/assets/cutscenes/cs-09-no-finish-line.png` | Motion Denied, mud-loop barricade at (20, 11) | new |
| CS-10 | First Talk-to `npc_mr_grey` | `player.dialogue` set from `lines` in `src/sim/tick.ts` | `src/assets/cutscenes/cs-10-filing-upstairs.png` | Seating chart `obj_lore_seating_chart` at (8, 19); partner at (9, 20) | new |
| CS-11 | `quest_bunker` step `inspector`, aggro at (31, 17). He does not attack first (`aggressive: false`) | `barkOnAggro` when the player attacks | `src/assets/cutscenes/cs-11-not-up-to-code.png` | Bunker Down, Foreman Hallows | new |
| CS-12 | `quest_press_conference` step `pundit`, aggro at (10, 32) | `barkOnAggro` | `src/assets/cutscenes/cs-12-stay-tuned.png` | Press Conference, Lorna Coinlore at (14, 31) | new |
| CS-13 | `quest_way_out` step `warden`, aggro at (21, 6) | `barkOnAggro` | `src/assets/cutscenes/cs-13-the-act-stands.png` | Teleport Chamber (19, 3), unlock `chamber_ready` on the kill | new |
| CS-14 | `quest_hostile_takeover` step `raider`, aggro at (46, 30). He does not attack first | `barkOnAggro` when attacked | `src/assets/cutscenes/cs-14-still-warm.png` | Receipt `obj_lore_broker_receipt` at (47, 36) | new |
| CS-15 | `quest_gala_night` step `gatecrasher`, aggro at (4, 25) | `barkOnAggro` | `src/assets/cutscenes/cs-15-bureau-letterhead.png` | Madame Flurry at (7, 21), seating chart | new |
| CS-16 | `quest_server_meltdown` step `rogue`, aggro at (18, 11) | `barkOnAggro` | `src/assets/cutscenes/cs-16-escalating.png` | Printer log `obj_lore_printer_log_1` at (17, 8), Sysadmin Opal | new |
| CS-17 | `quest_sproto_ranch` step `grizz`, aggro at (17, 5) | `barkOnAggro` | `src/assets/cutscenes/cs-17-normal-bear.png` | Operation GRIZZ file, ranch camera | new |
| CS-18 | `quest_moonward` step `rugmancer`, aggro at (29, 6) | `barkOnAggro` | `src/assets/cutscenes/cs-18-altitude-yes.png` | Bursar ledger in the academy | new |
| CS-19 | `quest_hatchery` step `extractor`, aggro at (12, 4) | `barkOnAggro` | `src/assets/cutscenes/cs-19-platform-cost.png` | Extractor invoice, incubators | new |
| CS-20 | First Examine of `obj_lore_tablet_count` at bunker (10, 8), after Bunker Down has opened the hatch | Examine | `src/assets/cutscenes/cs-20-count-in-the-floor.png` | Bunker Down, summoning circle nearby | new |
| CS-21 | `quest_way_out` step `corkboard` opens (Morelight's choice), board at (30, 30) | choice dialogue | `src/assets/cutscenes/cs-21-blank-card.png` | Five thread options, pins as items | new |
| CS-22 | First Examine of `obj_hall_presidents` at (15, 5) | Examine | `src/assets/cutscenes/cs-22-afterwards.png` | Empty Treasury / Way Out lore | new |
| CS-23 | First Examine of `obj_space_goggles` at (32, 30), before or after the Take | Examine | `src/assets/cutscenes/cs-23-the-seam.png` | Take once, then use on the Act draft | new |
| CS-24 | First Examine of an `obj_incubator` in `zone_hatchery` (8, 6), (15, 6), or (17, 4) | Examine | `src/assets/cutscenes/cs-24-cold-shell.png` | Hatchery quest, Dev Yolk | new |
| CS-25 | First Examine of `obj_lore_sproto_fragment` on the ranch | Examine | `src/assets/cutscenes/cs-25-grey-envelope.png` | Ranch, corral stone | new |
| CS-26 | `quest_way_out` step `enter` becomes the current step (Warden dead, `chamber_ready` set), player adjacent to the chamber, before the portal fires | step check in `src/sim/quests.ts` / portal in `src/sim/zones.ts` | `src/assets/cutscenes/cs-26-it-hums.png` | Chamber at (19, 3), `requires` `chamber_ready` | new |
| CS-27 | First arrival in `zone_outside` (spawn side of the link is (12, 11)) | zone-changed event, already emitted (`handleEvents` watches `zoneChanged`) | `src/assets/cutscenes/cs-27-larger-room.png` | Signpost, return chamber, east and west roads | new |
| CS-28 | First time the goggles are used on `obj_lore_act_draft` (gates, (23, 48)) | `useItem` result message | `src/assets/cutscenes/cs-28-runs-again.png` | Section Four read, third name still black | new |

## Not hooked

Sprotel, a white rabbit, a V Coin, eight dark stars, and an Observatory Pocket are in the older saga notes and are not in this repo's data. They have no rows. The Printer is the log, the ink, and the upward destination already in CS-02, CS-14, CS-16, and CS-19. A hollow echo is CS-24 only.
