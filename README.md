# The People's Bitcoin

A satirical, OSRS-inspired browser MMO-lite built with Three.js, TypeScript and Vite.
All currencies are fictional and in-game only. See [DESIGN.md](DESIGN.md) for the full design.

**Status:** Phase 1 sandbox plus the owner's revisions: 10 interconnected skills, the Trading Terminal, combat in The Trenches, Sproto summons, the bunker, an OSRS-style tutorial guided by Morelight, nine quests that lead out of the locked-down Treasury and on to Moonward Academy (a wizard school with staffs that fire COOM), and a low-poly 3D cast made with Higgsfield. **Online worlds of up to 100 players** (0.7.0): world select, other players, RuneScape-style chat, friends and ignore lists, quick-chat and two-screen trading, run server-side on the hub's Nakama; offline play still works. For adults (18+). See `DESIGN.md` → Revisions, [CHANGELOG.md](CHANGELOG.md) and [TODO.md](TODO.md).

## Exchange Floor

Choose a trading pit to see its world number, occupancy and availability, then use **Join world** to enter. **Quick join** picks the least crowded compatible world across the directory. The private office starts offline practice. In game, Esc or the Menu orb opens the broker’s desk. A live world keeps running; offline practice pauses until you return.

## Run it

Requires Node 20.19+ (developed on Node 22).

```bash
npm install
npm run dev
```

Then open the URL Vite prints (default http://localhost:5173).

| Script                            | What it does                                            |
| --------------------------------- | ------------------------------------------------------- |
| `npm run dev`                     | Dev server with hot reload                              |
| `npm run build`                   | Type-check (client + DOM-free sim) and build to `dist/` |
| `npm run build:sim`               | Build the server bundle (`dist-sim/pb-sim.js`, or `-- --out <path>`) |
| `npm run preview`                 | Serve the production build                              |
| `npm test`                        | Run the Vitest suite (sim, server host, net, bundle)    |
| `npm run test:e2e`                | Browser smoke test (Playwright, offline; needs `npx playwright install chromium` once) |
| `npm run coverage`                | Tests with a coverage report for `src/sim`, `src/server` and `src/net` |
| `npm run lint` / `npm run format` | ESLint / Prettier                                       |

## Controls

Clicks act on press, like OSRS. The game fills the browser window at any size; every menu also
has **Full screen** (the browser's full screen; Esc or F11 leaves it as usual).

- **Game menu:** Esc (once no window is open and the Inventory tab is showing), the ☰ orb above
  the XP orb, or Menu on a controller. Return to world, Settings, or Leave world for Main menu
  and Exit to Hub. Controller settings and Full screen sit below the desk. Offline it pauses the game; an online world keeps running, and the menu
  says so. In the test world, Main menu and Exit to Hub ask first (it is not saved).
- **Main menu** is the Exchange Floor. Without a hub session, the large plaque reads Play offline. Choosing it from the game saves and reloads into it.
- **Controller settings** (game menu, Settings tab, world select, the disconnect screen): every
  key and button and what it does, press-to-bind remapping for the keyboard and the controller (a
  key or button another action had swaps over; Esc or B cancels), the left-stick dead zone and
  Reset to defaults. Saved in this browser (`peoples-bitcoin.controls`) and applied at once.

- **Left-click:** walk, or the default action (Mine, Attack, Talk-to, Bank, Take...)
- **Right-click:** every option for everything under the cursor; the top-left text shows the
  left-click option. Monsters show `(level-N)`, colored against your combat level.
- **Middle-drag, arrow keys, or a sideways two-finger trackpad swipe:** rotate and tilt the camera
  (the keys can be rebound)
- **Mouse wheel:** zoom
- **F-keys (OSRS defaults):** F1 Combat, F2 Skills, F3 Quests, F4 Equipment, F6 Summoning (Magic position), F10 Settings (rebindable, and Inventory can get a key too); Esc returns to Inventory
- **Minimap:** click to walk, scroll to zoom; click the compass to face north
- **Chat:** start typing (or press Enter), Enter to send. Space or Enter continues NPC dialogue;
  number keys 1–5 pick a "Select an Option" answer.
- **Menus and windows from the keyboard:** with a right-click menu, world select, "Select an
  Option", the bank, the Terminal or another window open, the arrow keys move a yellow focus ring
  (W / S / A / D too in the menus, world select and "Select an Option"; in windows letters still
  start a chat message), and Enter or Space chooses. Esc closes, as before.
- **Touch:** tap to walk or act (on release), hold for the right-click menu, drag to turn the camera,
  pinch to zoom (the minimap too), drag an item to move it in the inventory. Holding a button or a
  skill shows its hover text. On phones a tab opens the drawer and the same tab closes it; tap the
  chat strip to talk, tap a private message to answer it.
- **Shift (tap it on its own):** toggle run, like the Motion orb. Shift-click still drops.
- **Inventory:** left-click uses (Wield, Wear, Drink, Recite, Summon, Read...), shift-click drops,
  drag to rearrange, right-click for options. **Use** an item, then click an object or NPC to use
  it on that ("Use X -> Y").
- **Trading Terminal** (main hall) and other shops (the Staffwright's Stall at Moonward): left-click
  shows the Ticket price, right-click buys a pack; with a shop open, inventory clicks sell.
  Tabs along the top sort the stock (Weapons, Armor, Tools, Food & drinks, Contracts, Materials,
  Travel); each item shows its name and the level it needs, dimmed until you have it.
  Right-click a Treasury terminal and choose Exchange to turn Tickets into Verse (hub session).
- **Settings → Exit to Hub** leaves for the hub (`VITE_HUB_URL`, default `/hub/`); the Settings
  tab also has Main menu, Controller settings and Full screen
- **Hub items** (Settings tab, world select): your items from the other games, where each one works, and
  what this game gives. To look at only.
- **Settings → Graphics:** Auto, Low, Medium or High, remembered in this browser. Lower is faster.
  With a mouse Auto is High; on a phone it suits itself to the device and steps down if it is slow.
  Opened from the hub's plaza in Low, it starts in Low until you choose.
- **Settings → Sound:** Sound on/off (mute) and − / + for Master, Music, Effects, Voices and
  Ambience, remembered in this browser. Each step plays a short preview on that channel. Sound
  starts after your first click or key press, which also starts loading the sound files; until
  they arrive, short synthesised cues play. A controller press tries to start it too; if the
  browser refuses, a banner after a few seconds asks for one click or key.
- **Sound:** each zone has its own music loop; fights bring in a combat track (layered in time
  in the Trenches, crossfaded elsewhere); bosses get an intro sting with a dip, their own theme,
  a riser into phase two and a near-silent final blow before the victory sting. Below 25 % HP the
  music muffles and a heartbeat plays. Stingers mark level-ups, quests and new zones. Ambience beds
  change by region (indoor rooms muffle the music), world objects hum and bubble where they
  stand, and everyone nearby (players, Sprotos, enemies) is heard in 3D around your character.
  NPC dialogue is gibberish blips (the Voices level). Eight boss phase-two themes and 71
  other sounds are still to be generated; they fall back to the phase-one theme or to silence.
- **Sound, for developers:** design and code map in `docs/audio/SOUND_ARCHITECTURE.md`; sounds
  in `src/audio/sound_manifest.json` (built from `docs/audio/manifest/` by
  `node scripts/build-sound-manifest.mjs`; table in `docs/audio/SOUND_MAP.md`).
  `npm run audio:check` checks loudness, peaks, leading silence and loop seams (needs ffmpeg and
  the audio-overhaul toolkit, so it is not part of CI). Add `?audiolog=1` to the URL (any build)
  to keep the music director's transitions in `window.__audioLog`; in a DEV build
  `window.__game.audio.debug()` also shows the music state, scopes, voices and load counts.
- **Wallet (top-left):** whole Tickets, then the part-Ticket of whichever source is closest to
  paying one ("+0.38 sales") and a thin bar for it. Loot, favors and sales each fill their own
  Ticket and are never added together; hover for all three.
- **Coin from kills** is four times the drop table while your better attack skill (Shooting or
  Melee) is 65 or less, fading to the table as written at 75. Bosses always pay four times.
- **Boss fights:** marked ground means something is about to land there, so step off it; when
  the Wrong-Namer Chief shouts the wrong name, type the right one ($BITCOIN) or use quick-chat.
- **Equipment tab:** combat styles, Auto Retaliate; click (or right-click) a slot to remove gear
- **Quests tab:** quest list and points; click a quest for its journal. Follow the yellow arrow.
- **Bank:** use a bank booth in the Treasury hall. 1/5/10/All set the left-click amount;
  right-click for more (including All-but-1).
- **Skills:** click a skill for its guide
- **Orbs** (beside the minimap): XP counter toggle, Hitpoints, run, Sproto special
- **Summoning tab:** the active Sproto, its special and Dismiss. With no Sproto out it also lists
  relic Sprotos the hub says you own (Champion Sproto, from Sproto Fighter's Tidebreaker Belt),
  each with a free Summon button
- **Esc:** close windows and return to the Inventory tab; with nothing left to close, the game
  menu. In browser full screen the first Esc only leaves full screen.
- **N twice: send feedback.** Press N twice quickly (not while typing in chat), or use Settings →
  Send feedback. A small window takes a few options, an optional note and a screenshot from just
  before it opened; Esc closes it and the game carries on exactly where it was. Offline the world
  holds still while the window is up; an online world keeps running. Notes are sent through the
  hub, so this needs a signed-in hub session: standalone play shows a one-line message instead.
  A lone N does nothing, so chat messages that start with "n" are begun with Enter first.

There is no keyboard walking: as in OSRS you click to walk, the arrow keys turn the camera and
typing anywhere starts a chat message (see DECISIONS.md "Controller and keyboard").

### Controller

Any controller with the browser's standard mapping works with no setup (default layout and Xbox
names below; PlayStation and Switch buttons work by position). A, B, X, Y, the bumpers, View, Menu
and the stick clicks can be remapped in Controller settings, along with the left-stick dead zone;
the sticks, D-pad and triggers stay fixed. There is no vibration. It is detected on its first button press; a
button already held at that moment (the A that chose the hub portal) is ignored until released.
Mouse and keyboard keep working alongside it, and the prompts follow the last device used.

| Button | In the world | In menus, windows, the side panel, dialogue, world select |
| --- | --- | --- |
| Left stick / D-pad | Walk (camera-relative) | Move the focus ring |
| A | Do the target's left-click option (Talk-to, Attack, Mine, Take...) | Choose / left-click; continue dialogue |
| X | The target's right-click menu | Right-click the focused item (Use, Drop, Withdraw-X...) |
| B | Cancel: close windows, drop a pending Use | Back / close; leave a dialogue |
| LB / RB | Previous / next target (nearest ahead first) | Previous / next side-panel tab |
| Y | Toggle run | Toggle run |
| Right stick | Turn and tilt the camera (stick up looks up) | Turn the camera |
| LT / RT | Zoom out / in | Zoom out / in |
| Right stick click | Face north | Face north |
| View | Inventory (focus in the side panel; again to leave) | Inventory |
| Menu | The game menu (Main menu, **Exit to Hub**, Controller settings...) | Close the game menu |

The yellow ring in the world marks the soft target and the top-left text shows what A will do.
Settings → Reset progress and the Add / Del friend and ignore buttons need the mouse or keyboard
(they ask with a browser dialog), as does typing in chat.

Progress autosaves to `localStorage` every 10 ticks and when the tab is hidden or closed.
Settings → Reset progress starts over. If a save can't be read, it is copied before anything is saved
over it, and Settings → Restore older save appears when an older readable one got further.

## Godmode (owner)

Add **`?godmode`** to the URL once (for example `http://localhost:5173/play/peoples-bitcoin/?godmode`).
In offline play the Ticket wallet is then kept at **333,333,333 Tickets** (`GODMODE.tickets` in
`src/config/balance.ts`), topped back up after every purchase. The setting is remembered in this
browser; **`?godmode=0`** turns it off (Tickets already in the save stay). Hub sessions and online
worlds use the server's wallet, so this flag does nothing there; the hub has its own godmode
(metaverse-hub `deploy/scripts/godmode.sh on <username>`) that keeps that wallet at 333,333,333.

## Online play

The game is fully multiplayer in **worlds** of up to 100 players. A world is one authoritative
`pb_world` match on the hub's Nakama (code in metaverse-hub `server/modules/src/games/pb_*.ts`)
running this repo's sim from the server bundle. The client sends intents, chat, trade and social
operations; the server runs the 600 ms tick and sends back what you can see. Characters online are
fresh and saved on the server (offline saves stay offline).

- **With a hub session** (entering from the hub portal) the game opens on **world select**: World,
  Players / 100, Quick join (the least full world) and Offline practice. Offline practice never
  writes to the hub: no hub Tickets, Verse exchange, relics or leaderboard XP (the save is in this
  browser and anyone can edit it). Without a hub session, enter offline through the office or the Play offline plaque.
- **Friends and parties** (hub-sdk 0.17.0, `src/hub/party.ts`): friends in the plaza see that you are
  in this game. Who comes with their party skips world select and goes into its world, also after a
  reload; "Play alone", "Main menu" or a world picked by hand ends that for the session. When the party
  goes to another game, a card offers **Go** and **Stay here**: over the world while you are not busy,
  and always in the game menu and the main menu. Guests, a page opened on its own and a hub without
  friends notice nothing. The hub's switches are `social_friends`, `social_party` and
  `party_peoples_bitcoin` (metaverse-hub `docs/social.md`).
- **`?net=loopback`** (dev): runs a world in the page with bots (`&bots=3`, default 3), so the
  online client can be built and tried without Nakama: `npm run dev`, then
  `http://localhost:5173/play/peoples-bitcoin/?net=loopback&bots=5`. Bots walk and now and then
  quick-chat; add `&chat=0` for players only, with no bot chat.
- **Settings → Test world: AI players** does the same without typing parameters: pick how many AI
  players, whether they play the awakening story, quick-chat or stay silent, and the story speed,
  then Start test world (the page reloads into it; Leave test world goes back). The test world
  skips world select, since it has one world.
- **`&awaken=1`** (with `?net=loopback`): the bots become eight Treasury citizens who slowly realise
  they are bots, over about 10 minutes in six acts: their loop, glitches after a patch, the voice and
  the Way Out, seeing the save files and the browser tab, waking up together, then free. `&pace=5`
  runs it five times faster, `&act=1`–`6` starts at an act, and `&bots=` still sets the count
  (default 8). Lines, routes and scenes are in `src/data/awakening.json`; timings in
  `AWAKENING` in `src/config/balance.ts`.
- **With a local hub Nakama:** in metaverse-hub, `cd server && docker compose up` (see its README),
  then here `npm run build:sim -- --out ../metaverse-hub/server/modules/vendor/pb-sim.js`, rebuild
  the hub module, and open the game through the hub portal. The client and the bundle must come
  from the same commit (their sim version is a hash of the sim sources; a mismatch is refused).
- **Hub features online:** relic Sprotos, the tutorial relic (`pb.quest_complete`), the
  `pb_total_xp` board and the Tickets → Verse exchange work in worlds once the hub's `pb_world`
  shell passes the optional `HostIO` calls (`loadProfile` or `getRelics`, `reportEvent`,
  `submitScore`; see DECISIONS.md "Online hub parity"). Without them the world skips each one.
- **Load test:** `NAKAMA_URL=http://127.0.0.1:7350 BOTS=100 node scripts/pb-bots.mjs` runs guest
  bots through the portal (`CHAT=0` keeps them from chatting); the world logs its loop time about once a minute.
  **Never against the live server:** every bot is a guest account that stays in the database for good.
  Only this computer (localhost, 127.0.0.0/8, `[::1]`) works without a question. For any other address
  the script stops before the first request unless `TEST_SERVER=<host>` repeats the exact host; do that
  only for a temporary test server, with its own database that you throw away afterwards.

Online controls (RuneScape-style):

- **Chat tabs:** All, Game, Public, Private, Trade. Click the active Public, Private or Trade tab to
  cycle its filter (On, Friends, Off); the server enforces it. Profanity is masked by default.
- **Private messages:** `/m name text`; `/r text` or **Tab** answers the last one. Cross-world PMs work.
  A line that starts with `/` is never said in public chat: if it can't be read, a hint says why.
- **Quick-chat:** the Quick button. Lines like "My Mining level is 42" are filled in by the server.
- **Players:** right-click another player for Trade with, Message, Add friend, Ignore. Once the hub
  has friends switched on, Block and Report stand in place of Ignore, and also open from a player's
  chat line: right-click it, hold it on a phone, or press X on it with a controller. A block counts in
  every game and is undone in the plaza.
- **Friends and ignores:** at the top of the Settings tab (F10), with each friend's world. Once the hub
  has friends switched on, **Bring your friends** and **Friend requests** stand there, Add friend on a
  player sends a hub request, and friends from the hub are removed in the plaza (`src/hub/friends.ts`).
- **Trading:** both players choose Trade with. Offer items from your bag (click: 1, right-click:
  all), Accept twice (offer, then confirm screen with each side's Terminal value). Any change resets
  both accepts. Items only, never Tickets.

## Layout

```
src/
  config/   branding.ts (names), balance.ts (every tunable number), assets.manifest.json
  data/     items, objects, npcs, skills, zones (JSON, validated with Zod at load)
  sim/      pure game logic: tick loop, pathfinding, skills, combat, quests, economy, saves
  render/   Three.js: low-res renderer, camera, world, code-built props, rigged GLB characters,
            procedural animation, gear, chat heads, picking
  assets/   character and prop GLBs (Higgsfield), sprites and icons
  ui/       HTML overlay: ticker HUD, chat, inventory, skills, tooltips, context menu, world
            select, friends, quick-chat, trade
  audio/    sound: system.ts (facade, eager) and runtime.ts (lazy): engine, loader, player,
            music director, ambience, trigger maps; synth cues as the fallback
  input/    mouse, keyboard and controller (padlogic.ts is the pure, tested part)
  server/   pure world host for online play (AOI, deltas, chat, trade, Tickets), bundled for Nakama
  net/      wire protocol, transports (hub realtime, in-page loopback), replica, jitter buffer
  game/     drivers: local tick loop (offline) and the online driver; world select flow;
            feedback.ts (wallet fraction, low-health prompt)
  main.ts   wires it together and runs the frame loop
scripts/    build-sim-bundle.mjs (npm run build:sim), simHash.mjs, pb-bots.mjs (load test),
            botTarget.mjs (keeps the load test off the live server),
            devValues.mjs (values a build with a server key must not hold)
tests/      Vitest tests for src/sim, src/server and src/net
tools/      shrink_glb.py, turn_glb.py and blender/ (headless prop processing, idle clips) for
            the GLB pipeline (see ART_GUIDE.md)
```

`src/sim`, `src/server` and `src/net/protocol.ts` have no DOM or Three.js imports (enforced by
`tsconfig.sim.json` and an ESLint rule), so the same code runs in Nakama's JS runtime.

## Swapping art

Code refers to art only by id. Edit `src/config/assets.manifest.json`: change a character's
`look` or a prop's colors, or add `"path": "models/thing.glb"` (relative to `src/assets/`) to
load a GLB instead. A code-built placeholder stays in use while its registered GLB is not in
`src/assets/` yet. See [ART_GUIDE.md](ART_GUIDE.md). In dev, `/models.html?ids=a,b` shows models
side by side through the game's loader (idle loops and sign labels included) and
`/gait.html?model=<id>` walks a character.

GLBs load per zone: the starting zone's models (`src/render/zoneAssets.ts`) start fetching at boot
while world select is up, and the rest load after the first frame. The shipped GLBs are
meshopt-compressed; compress a new one the same way (plain GLBs still load):
`npx @gltf-transform/cli@4 meshopt in.glb src/assets/models/out.glb --level high`.

## Deploy

The client is a static site: `npm run build` and deploy `dist/`. Vite's `base` defaults to
`/peoples-bitcoin/` for a production build and `/play/peoples-bitcoin/` for `npm run dev`.
Set `VITE_BASE` to override either one (a path such as `/peoples-bitcoin/` or a full URL).
Bundled models, icons, and scripts are emitted under that base. Exit to Hub still goes to
`/hub/#from=peoples-bitcoin`. Set `VITE_HUB_URL` when the hub is on another origin
(default `/hub/`). Nakama's `/v2` is same-origin; the dev server proxies it to
`127.0.0.1:7350`.
