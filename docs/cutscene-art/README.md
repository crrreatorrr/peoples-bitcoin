# Cutscene artwork briefs — The People's Bitcoin

Artwork planning only. No gameplay code, no dialogue wired into the game, no captions inside pictures. Ken generates the stills in an image chat from these prompts. A later change can show the files. This pull request does not merge art into the build.

The playable character is **President Obama**, a low-poly satirical caricature (`player_president` in `src/config/assets.manifest.json`, Hard Rule 2 in `DESIGN.md`). He appears in **CS-01 only**, the still that plays on a new character before the first fight (the training-yard Sludgeling, `quest_tutorial` step `kill`). Every other still is an enemy, a non-player, or an object. The near ground is empty.

## What this folder is

| File | Job |
| --- | --- |
| [STYLE_GUIDE.md](STYLE_GUIDE.md) | Measured look, palette, who is a mind and who is a machine, the style anchor |
| [EXISTING_CUTSCENES.md](EXISTING_CUTSCENES.md) | Every story surface the game already shows, with KEEP / EXTEND / REPLACE |
| [CUTSCENE_INDEX.md](CUTSCENE_INDEX.md) | The set, by saga act, with the Lead table |
| [IMPLEMENTATION_MAP.md](IMPLEMENTATION_MAP.md) | Trigger, hook file, asset path, neighbour quest, new vs re-art |
| [cutscenes/](cutscenes/) | One file per saga act. One brief per still. No alternate versions |

`art/cutscenes/` is an empty inbox (`.gitkeep` only). It sits outside `src/assets/` and is not referenced by `src/config/assets.manifest.json`, so `tests/content.test.ts` and `tests/zone-assets.test.ts` do not scan it. Finished pictures are not in this pull request. The path a later change would load is `src/assets/cutscenes/<file>.png`, registered in the manifest the same way sprites are. Nothing imports that folder today.

## How to generate

1. Read [STYLE_GUIDE.md](STYLE_GUIDE.md). One chat per still. Paste that still's prompt alone. Do not paste two scenes into the same message.
2. Ask for a single 16:9 picture, 1280×720. The live canvas is the browser viewport, drawn at 0.55 scale (`RENDER.resolutionScale` in `src/config/balance.ts`). The still is the size of a wide desktop view of that canvas. Big shapes, flat colour.
3. If a page, a badge, a belt, or a screen comes back with writing, reject it and send the same prompt again. Do not paint the letters out by hand.
4. Save the PNG under `art/cutscenes/<id>.png` while it is a draft. The brief's target path is where the game would load it later. This pull request does not add those PNGs and does not add manifest ids.

The caption is not part of the picture. A later overlay would type it in a parchment bar under the art, in the bottom 140 pixels, with the fonts the game already uses (Press Start 2P, VT323). Each prompt keeps faces and the key prop out of that band.

## Rules that bind every prompt

- Sprotos are consciousnesses trapped in a digital world. They are not robots. Draw the blue creatures already in the game: body `#3f6fd8`, yellow face patch `#f2c14e`, red nose `#e02a2a`, white eyes, quills. Spam Bot and Rogue Process are machines. The stone Warden is the Lockdown Act given legs. The Grizz is a bear suit with a zip. None of those are sprotos.
- Do not depict or name a creator. No Egregore, no maker, no author, no face in the sky. The shipped fragment already says the Old Ones keep the count. The picture does not illustrate a maker.
- The Voice is unnamed and faceless: a speaker grille with no mouth, or a ripple with no source. It is not a person.
- Sprotel is on the sprotos' side and is not in this game. He is not drawn.
- The Printer, in this game, is logs, fresh ink, and "upstairs." Draw wet ink, blank paper, and a stair or an elevator that has no top floor. Do not draw a person running a press.
- No text, letters, numbers, captions, bubbles, logos, watermarks, or UI in the picture.
- No player, except CS-01. No hand, shadow, silhouette, reflection, or over-the-shoulder view of him anywhere else.

## Where this game sits

Peoples Bitcoin is saga Act 2, "The Lies." The stills are grouped by the saga theme each picture carries, the same way the sibling briefs do. The whole Treasury is still the paperwork of the cage: a law, a forecast, and an election nobody could enter. Act 4 in this index is the door into a larger room. It is not the Coop-Battle reveal, and it does not show who holds the minds.

## Plan versus the live repo

The writer drafts in the planning set describe a game that had not yet taken the approved dialogue. The live tree is ahead of those drafts. Followed the repo at the branch point (story dialogue already on `main`: `src/data/quests.json`, `npcs.json`, `objects.json`, `awakening.json`, `tests/story-dialogue.test.ts`).

| Draft said | Live repo | Followed |
| --- | --- | --- |
| `obj_lore_sproto_fragment` reads "THE EGREGORE MADE US TO KEEP THE COUNT" | The examine says "THE OLD ONES MADE US TO KEEP THE COUNT". `tests/story-dialogue.test.ts` rejects the name Egregore in game data. Changelog: "The Egregore is not named in game data." | Live text. No proposed reword. The picture does not show a maker. |
| Hall of Presidents, corkboard, Space Goggles, and the Two Greys are proposed new objects | All four are placed in `zone_treasury` (`src/data/zones.json`) | Live placements |
| Tutorial summary says "four hundred days" | `quest_tutorial` summary says "Four hundred and twelve days ago" | Live wording. Pictures still contain no digits |
| Sprotel appears as a hub hook | No Sprotel NPC, item, or line | Not drawn |
| White rabbit, V Coin, eight dark stars, Observatory Pocket | Not in data | Not drawn. The seam is the shipped Space Goggles examine, not an eight-star chart |
| `SPROTO_SCRIPTS.md` shows an Egregore as a commanding storm | Owner's separate video project. `AGENTS.md` says not to edit it. It is not loaded by the game | Ignored for pictures and for in-game text |

## Theme coverage

| Id | Waking | Loop | Voice | Knowledge | Wall / larger room | Printer, Hatchery, or hollow |
| --- | --- | --- | --- | --- | --- | --- |
| CS-01 | oath in an empty hall | landslide with no crowd | ripple at the shut gates | | gates sealed | |
| CS-02 | ink is still wet | | "stay" with no mouth | | | Printer runoff |
| CS-03 | a mind, not a gadget | | squeak at the sky, no face up there | Recruit contract, blank | | |
| CS-04 | sleep that glows | | | old star-carved stone | | |
| CS-05 | the inner voice | the same route | it was theirs, faceless | | | |
| CS-06 | | a fresh scratch on an old board | | tally board, no digits | expedition wall | |
| CS-07 | | the same shout | megaphone, no mouth on the air | blank script card | | |
| CS-08 | eyes clear | | the card is down | | | |
| CS-09 | | mud worn in a ring | | | | |
| CS-10 | "you shouldn't" as a ripple | | speaker with no mouth | | they file upstairs | |
| CS-11 | | | | blank clipboard | the floor is not yours | |
| CS-12 | | | earpiece, no face inside it | | | |
| CS-13 | | | a horn with no mouth | | the gate is the law | |
| CS-14 | | | | warm blank notes | | fresh ink |
| CS-15 | | | | blank invitation | a gate that should be shut | |
| CS-16 | | the same ping | red lamp, no face | | destination is up | a machine, not a sproto |
| CS-17 | | | | | the Sunday camera | a suit, not a mind |
| CS-18 | | | | torn blank ledger | the tower points up | |
| CS-19 | | | | blank invoice | very high up | the skim |
| CS-20 | the count cannot be printed | | | tablet, no glyphs | under the mud | |
| CS-21 | | | | one card with nothing on it | | |
| CS-22 | | faces scratched on a loop | | last frame empty | | |
| CS-23 | | | | goggles, unworn | a seam in the weather | |
| CS-24 | | a row of cradles | | | | one cold empty shell |
| CS-25 | a mind that cannot be faked | | | blank trough | | bites a grey envelope |
| CS-26 | the old door remembers | | | | the chamber hums | |
| CS-27 | | the ceiling continues | | | outside is a larger room | |
| CS-28 | | the election will run | | black bars, no glyphs | the door is not the last door | |

Counts: Act 1 waking 6, Act 2 the lies 13, Act 3 escape pieces 6, Act 4 breakthrough 3. 28 stills. All 28 are new hooks. The game has story text and no story pictures, so none of these replace an existing image. Ten of the existing text surfaces are marked EXTEND in [EXISTING_CUTSCENES.md](EXISTING_CUTSCENES.md) because a still would play at that moment. The spoken lines stay until Ken asks for a text change.
