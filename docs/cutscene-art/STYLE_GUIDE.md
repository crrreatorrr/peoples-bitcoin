# Style guide — cutscene stills

The pictures must look like a frame of this game, not like a poster from another title. Facts below are from the live tree. Hex values are copied from code and the asset manifest.

## How the game draws

- Engine: Three.js. Materials are `MeshLambertMaterial` with `flatShading: true` (`ART_GUIDE.md`, `src/render/actors.ts`).
- Low resolution: `createLowResRenderer` in `src/render/lowres.ts` sets `renderer.setPixelRatio(RENDER.resolutionScale)`. `RENDER.resolutionScale` is `0.55` in `src/config/balance.ts`. CSS then upscales with `image-rendering: pixelated` (`.game-canvas` in `src/styles.css`).
- Canvas size: there is no fixed pixel buffer. `#viewport` fills the window (`index.html`). `fitToContainer` sets the drawing buffer to the CSS client size. A 1280×720 still is a wide desktop view of that window. At 0.55 scale the same window draws at about 704×396, so silhouettes have to read as big flat shapes.
- Camera: perspective, orbit, start pitch 48°, start distance 13, pitch clamped 25°–75°, zoom 7–24 (`CAMERA` in `src/config/balance.ts`). Stills are not gameplay screenshots. They are staged in the same materials, from a low three-quarter angle, as if the camera had stopped.
- Fog and sky: both `#8cc4e8` (`SKY` in `src/render/scene.ts`). Fog starts at 22 and ends at 48.
- Lights: hemisphere `#eef6ff` sky / `#5a4a30` ground, intensity 1.6. Directional sun `#fff1d6`, intensity 1.9.
- Scale: 1 world unit = 1 tile. Humans about 1.8 units. Sprotos about 1.1. Bosses up to about 2.5 (`ART_GUIDE.md`).
- UI chrome, which must not appear inside the picture: stone panels `--stone #463d32`, parchment `#d6c69c`, ink `#1d1a14`, gold `#f2c14e` (`src/styles.css`). Fonts are Press Start 2P and VT323. They belong in the later caption, not in the PNG.

## World colours (manifest)

From `src/config/assets.manifest.json`:

| Surface | Hex |
| --- | --- |
| Grass | `#4e7a31` |
| Path | `#8d7e63` |
| Marble floor | `#d3cab7` |
| Carpet | `#8a1d2a` with gold `#d2a63a` |
| Stone wall | `#b8b0a0` |
| Hedge | `#2e5a23` |
| Water | `#2f6f9e` |
| Marble pillar | `#e8e2d4` |
| Sludge mark | `#b8e03a` / `#3b4a1e` |
| Flag accent | `#2f9e44` |
| Server-rack LEDs | dusty `#7cff6b`, humming `#ffd23f`, liquid `#3fd8ff`, overheated `#ff3b2f` |
| Teleport chamber | body `#5c636c`, glow `#3fd8ff` |
| Gremlin fountain | `#d4a83a` |

## Character colours

Looks are the `look` blocks in `src/config/assets.manifest.json`. Rigged GLBs override the mesh, and the `look` is still the colour key the game was built to. Draw these colours, not a new palette.

**President (CS-01 only).** `player_president`: navy suit `#1f2a44`, white shirt `#f0f0f0`, red tie `#b3262e`, grey slick hair `#b8b8b8`, skin `#e0b08a`. Low-poly caricature. Not a photograph. Empty hands. No slogan, no seal, no flag pin with writing. He is the one real-person satire the hard rules allow, and only in that one still.

**Morelight.** Skin `#f2d2bc`, short dark hair and mustache `#2a2018`, cream jacket `#e8e2d0`, shirt `#9fc3e8`, tie `#2f4f8a`, pants `#3a3f4a`, shoes `#2a1c10`. Clipboard. Taller than the others (`scale` 1.16).

**Sprotos.** Head built in `src/render/actors.ts` case `sproto`: blue body `#3f6fd8`, yellow muzzle patch `#f2c14e`, red nose `#e02a2a`, white eyes `#ffffff`, black pupils `#141414`, quills on the back. Short legs, big head. Recruit wears a dull helmet `#4b5a2e` and a red belt `#d62828`. Champion, when he appears in the world, has a gold belt `#e0b43a` with a plain round plate and red wraps `#c62828`. No letters on the plate. They are minds. They are not machines.

**Machines, which stay machines.** Spam Bot: robot head, casing `#9aa3ad`. Rogue Process: robot head, black suit `#1b1b1f`, red eyes `#ff3b2f`, red plate `#c8261e`. The robot head in code draws a screen; for these stills the screen is a blank dark green pane with no glyphs (the code texture paints letters; the cutscene must not). Dump-golem body used by the Warden: rock `#6a6a70`, red eyes `#ff3b2f`, red stripes `#d62828`, stone shield. Extractor: grey skin `#9aa3a8`, large bald head, black eyes `#111418`, grey suit `#5c636c`, white shirt, dark tie, briefcase. He is a fee-skimmer, not a sproto and not a creator.

**Other leads, short.**

| Who | Look |
| --- | --- |
| Sludge Mother | Heap `#2f3b22`, gold flecks `#e0d040`, scale 1.25. Children are smaller heaps `#3b4a2c` / `#e0c040` |
| Wrong-Namer Chief | Red coat `#c8261e`, white shirt, white pants, gold belt `#e0b43a`, officer hat, mustache, megaphone, cardboard shield |
| Captain Motion | Blue tracksuit `#2f4fd8`, white stripes `#f2f2f2`, white shoes, spiky blue hair |
| Mr. Grey | Grey skin `#c8c8c8`, bald, suit `#6a6e74`, pale shirt, dark tie, dark shades |
| Mr. Grey (+1) | Slightly taller, suit `#5a5e64`, coat `#7a7e84`, aviators |
| Inspector Greysuit | Uses the veteran lobbyist mesh: suit `#2b2b3a`, grey slick hair, red tie, briefcase, plus a clipboard |
| The Pundit | Uses the heckler mesh at scale 1.15: red hood `#c8261e`, megaphone swapped for a microphone, an earpiece |
| Lockdown Warden | Stone golem at scale 1.2, the Act given legs, stone shield |
| Corporate Raider | Junior lobbyist mesh at scale 1.12, navy `#1f2a6a`, briefcase. The examine says seven fingers a hand. The GLB has ordinary mittens. Draw seven fingers; that is the shipped description |
| The Plus-One | Party-crasher mesh at scale 1.25: gold suit `#d9b44a`, pink cap `#ff5ad1`, shades |
| The Grizz | Bear head `#6b4a2b`, club, and a zip down the back of the fur. A suit, not a sproto |
| The Rugmancer | Red hooded robe `#8a1d2a`, grey skin `#9aa0a6`, staff with a green orb `#6bff8a` |
| Scout Greenhill | Drab coat `#5a5a3a`, boonie hat, scarf, backpack, binoculars |
| Hollis and the awakening citizens | Ordinary Treasury citizens in work clothes. No president among them. Hollis is the one who speaks last in `src/data/awakening.json`; draw her as a miner with dusty hair, not a portrait of a real person |

## Motifs, drawn without letters

- **The Voice.** A cone speaker with no mouth, a ripple in the air, or a dark earpiece with nothing inside it. Never a face, never a body for the alarm.
- **The Printer.** Wet black-green ink in sludge, blank notes that look warm, a server log that is a curl of blank paper, a stair or an elevator shaft with no top landing.
- **The loop.** The same mud ring, the same scratch, the same portrait frame, repeated. No digits. The 412-day count stays in the text, not in the picture.
- **Knowledge.** A prop with nothing written on it: clipboard, trough, goggles, blank card, black redaction bars.
- **The wall and the larger room.** Shut gates, then a chamber, then a hill whose sky has a seam. No one steps through who could be the player.
- **A hollow echo.** One incubator cradle that is cold and empty, beside warm ones. No face in the empty shell.

## Forbidden in every picture

- Text, letters, numbers, captions, watermarks, logos, UI, speech bubbles.
- A creator, an Egregore, a maker, an author, a face in the white or in the clouds.
- Sprotos drawn as robots, and robots relabelled as sprotos.
- The President, except in CS-01. No stand-in, hand, weapon arm, shadow, silhouette, reflection, or over-the-shoulder view.
- Photorealism. Gore. A real endorsement, slogan, or seal.
- Sprotel. He is not in this game.
- Trademarked characters. The Gremlin fountain, if it appears, is the original gold mascot `#d4a83a`, not a studio character.

## Style anchor (paste inside every prompt; the prompts already include it)

One picture, 16:9, 1280 by 720. Early-2000s low-poly browser MMORPG, in-engine: big flat angular planes, soft vertex shading, matte, no textures, no outlines, no specular. Sky and fog `#8cc4e8`. Cool sky light `#eef6ff`, warm ground light `#5a4a30`, sun `#fff1d6`. Grass `#4e7a31`, path `#8d7e63`, marble `#d3cab7`, stone `#b8b0a0`. Human faces are flat masks, small black almond eyes, a slit mouth, a one-facet nose. Sprotos, when present, are small blue minds `#3f6fd8` with a yellow muzzle `#f2c14e`, a red nose `#e02a2a`, white eyes, and quills, never machines. Keep faces and the main prop out of the bottom 140 pixels.

## Negative block (already inside every prompt)

No text, letters, words, numbers, digits, captions, subtitles, watermark, signature, logo, UI, HUD, or speech bubbles. No writing on paper, cloth, stone, glass, or screens. No photorealism. No creator and no face in the sky. No player except the single still that names him.
