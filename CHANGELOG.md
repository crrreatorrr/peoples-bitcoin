# Changelog

## Unreleased — When the connection goes (2026-12-24)

No sim change.

- When the way to your world breaks, the game says "Connection lost. Reconnecting…" until it is back.
  Before, the world just stood still. A break of under a second gets no word.
- A chat line that cannot be sent stays in the box, and the game says so. Before, it vanished. When the
  connection breaks right after you sent one, the game says that it may not have arrived.
- Quick chat, the friends and ignore lists, the chat filters and trades say when they could not be sent.
- A trade that a break has ended is closed on your screen too. Before, its window could stay for good.
- When the world is gone there is one message with the first reason. "The world is restarting." no longer
  disappears under "The connection to the world was lost." If your hub login has ended as well, the same
  message says that.
- Esc over that message no longer opens the menu of a world that is still live.

## Unreleased — Bring your friends (2026-12-24)

Shows once the hub has friends switched on and knows this game's old lists; until then friends are as
before. No sim change.

- **Bring your friends**, under Friends & Settings (F10): the names on your list in this game, and what a
  hub request to each would do. You choose who is asked. Each person gets a request and can say no. Ten at a
  time and 50 in all; the others can be added in the plaza.
- **Friend requests** next to it: **Accept** or **Decline**. A line in the chat says when one waits. No
  window opens by itself.
- **Add friend** on another player sends a friend request that counts in every game. A name you type
  in is still for this game only, and the question says so. Somebody without a hub account is added in this
  game only, and the chat says that too.
- Friends from the hub can be removed only in the plaza. The list says that too.
- Guests are told that they need an account, with the button for it. Their list in this game stays.

## Unreleased — Friends and party trips (2026-12-24)

Works once the hub has switched friends and parties on. No sim change.

- When you come from the plaza with your party, you all land in the same world, with no world to pick.
  While it is made ready there is a short wait with **Play alone**. If that world is full, or your last
  world still has you, the main menu says so. A reload leads back to the party's world until you choose
  **Main menu**, a world or offline practice yourself.
- When your party goes to another game, a card says where, with **Go** and **Stay here**. It waits
  while you fight, trade, talk or type, and never takes the keyboard. With keys or a controller you find
  it in the game menu.
- After a lost connection there is a button back to your party's world.

## Unreleased — Block and Report (2026-12-24)

Shows once the hub has friends switched on; until then, and in the test world, players have Ignore as
before. No sim change.

- **Block** stands in place of Ignore on another player, and is also on their chat lines. The game asks
  once: "Block X in every game? You can undo it in the plaza." The world does the rest, and the chat says
  how it went. Guests can block too.
- **Report** stands next to it: pick a reason, see the chat line that goes along, send. Then the game says
  "Report sent." A private message is sent along only when you report that message, and the window says so
  first.
- To open the menu of a chat line, right-click it, hold it on a phone, or press X on it with a controller.
- Friends in the plaza see that you are in this game for as long as your hub session lasts.
- A press right after a window came up, changed or closed counts for nothing, so a double tap can neither
  block nor send.
- Online, the friends list and the chat filters are right from the start, also when the models of the first
  zone take long to load. Before, they could stay empty for up to half a minute.

## Unreleased — A deleted account (2026-12-24)

No sim change.

- When your hub login ends for good while you are in a world, as after you delete your account or reset
  its password, the game says so within a few seconds. Before, your character just stopped, and the word
  that came when you returned to the tab said that your progress is saved.
- The main menu no longer says that your progress is saved when the login has ended like that. It says:
  "Your hub session has ended. Sign in again to play online."

## Unreleased — One hub account: sign in from the game (2026-12-23)

Comes with hub-sdk 0.17.0. No sim change.

- **Sign in** in the main menu, in Settings and on the disconnect screen goes to the hub and comes back
  to the same page. Guests see **Create account**. Your offline game stays on this device, and the main
  menu says so once. A game that cannot be saved asks before it is left.
- When a hub session ends, the game says so in one line, says that your progress is saved, and lets you
  play on. An open exchange window says it too and offers no new exchange.
- An exchange the hub refused for now (session over, too many calls, maintenance) could be taken at the
  next visit after the game had called it untaken, or be taken twice if you pressed again. The game now
  says that it is not confirmed, and pressing again asks about the same exchange, also after the page was
  loaded again. On your next visit the chat says how it ended.
- An exchange that went through while its answer was lost can be asked about even when it took more
  Tickets than you have left. The exchange window names it and says which amount asks about it.
- When an exchange is what finds the session over, the chat says so once and ends with what became of
  the exchange, so a phone's closed chat shows that line.
- Finishing The Way Out online tells you when The Gavel is yours. It can be used in other games.
- On a phone, a tap on the world that closes the chat no longer opens it again when the closed strip comes
  to lie under the finger.
- In a world, the chat on a computer stays at its newest line from the start. It could stop a little
  above it, and then showed no new line until you scrolled down.
- On a phone, the amounts in the exchange window scroll inside it and are wide enough for a finger. With
  many Tickets they used to run over the chat.

## Unreleased — Hub items window (2026-12-23)

- **Hub items**, on the main menu and in the Settings tab, lists what you own from the other games and
  where each item works, what this game gives, and which one works here (the Champion Sproto summon).
  It is to look at only: nothing is worn in this game. If the hub does not answer, your last list
  stays. 18+ items such as The Gavel are listed once you have said in the plaza that you are 18 or
  older; until then the window says that they are left out. Items that are no longer given stay in the
  list of those who own them. When you are not signed in, or your session has ended, the window offers
  Sign in. It comes with hub-sdk 0.17.0. No sim or save change.
- With a controller or the arrow keys, Down now goes through all rows of a scrolling list (also in
  Controller settings) before it leaves the list.

## Unreleased — The load test counts the bots that got in (2026-12-23)

- `scripts/pb-bots.mjs` no longer counts a bot the world refused as "still connected". Its last line
  says how many bots got into the world, why the others were refused or kicked, and how many lost the
  connection. The exit code is 1 when any bot did not get in or did not stay. No sim change.

## Unreleased — No words over the heads of players you don't hear (2026-12-23)

- Online, the words of a player you ignore no longer float over their head, and neither do words your
  Public filter hides. Another player's words show there only when their chat line reached you too;
  your own always show. No sim change.

## Unreleased — Load bots stay off the live server (2026-12-23)

- `scripts/pb-bots.mjs` runs without a question only against this computer. Any other address stops it
  before the first request unless `TEST_SERVER=<host>` repeats the exact host, which is for a temporary
  test server only: bots are guest accounts that stay in the database for good. handoff.md no longer
  suggests the VPS. No sim change.

## Unreleased — Release builds no longer hold the practice server key (2026-12-23)

- A build given `VITE_NAKAMA_SERVER_KEY` no longer contains Nakama's stock `defaultkey`, which the
  hub's publish script refuses. Such a build now fails if any development credential is left in it,
  and CI builds with a made-up key to check that. `npm run dev` and a build without a key opened on
  this computer still use the stock key. No sim change.

## Unreleased — Touch controls, phone layout and graphics setting (2026-12-23)

- The whole game can be played with fingers: tap to walk or act, hold for the menu, drag to turn the
  camera, pinch to zoom, and drag items to rearrange the inventory. Holding a button or a skill shows
  what a mouse reads by hovering, tapping a private message answers it, and the chat has a Send button.
  A short note names the gestures once; it replaces the "made for a mouse and keyboard" note.
- Phones get their own layout: the side panel is a drawer, the chat a strip, windows fit the screen
  above them, and everything keeps clear of the notch, the home bar and the on-screen keyboard.
- Settings has **Graphics**: Auto, Low, Medium or High. With a mouse, Auto is High and looks as before.
- Opened from the hub's plaza in Low graphics, the game starts in Low too, unless you chose a level here.
- **Restart test world** also works when nothing was changed and the game was opened from the hub in
  Low graphics.

## Unreleased — Saves keep items, quests and skills they don't know (2026-12-23)

- An item the running version does not know (a newer version's, in an older build or an older online
  world) is no longer deleted when the save loads. It is kept aside, out of reach, and goes back where
  it was once the version knows it. The sim version changes, so online worlds need a fresh
  `dist-sim/pb-sim.js` in the hub; until then the online path still drops such items.
- The same for quests and skills: a finished quest can't be finished again for a second reward after a
  visit to an older version, and skill XP is not lost.

## Unreleased — hub-sdk 0.16.1 (2026-12-22)

- hub-sdk 0.16.1 from hub main at `b67ac08` (metaverse-hub #257), up from 0.13.0. A sign-in that got
  no answer works after a reload, a dead online connection is noticed and reconnects, and the
  feedback window says why Send is off. No game code or sim change.

## Unreleased — Shooting pays for its Rounds (2026-12-22)

- Spam Bots, Sludgelings, Comment Trolls, Hecklers and Sockpuppets always drop Rounds (15, 20, 25,
  20 and 30) instead of about one time in three, so Shooting earns more than it costs from the first
  pistol if you pick them up. Other drops keep their odds, and prices are unchanged. The sim version
  changes, so online worlds need a fresh `dist-sim/pb-sim.js` in the hub.
- Changing worlds in the middle of a fight now waits the 10 s the old world keeps you, and says so,
  instead of failing once.
- Chat: a missing space after a full stop ("come on.live a little") and version numbers ("v1.0.app")
  are no longer taken for links.

## Unreleased — QA fixes (2026-12-21)

- Online: chat with `$'` no longer breaks other players' frames. A character can no longer be live in
  two worlds. A failed or stale save no longer closes a world, loses progress or duplicates items.
  A hub sale or purchase without an answer is settled with its own key instead of being repeated.
- Trading works with the mouse: the window takes clicks, Esc declines, and slow presses count.
- Chat: ordinary sentences are no longer blocked, more disguised links and slurs are, and a mistyped
  private message is never said in public.
- Combat: enemies fight back against Sprotos and cannon splash; Sprotos let go of a target you leave
  behind; XP counts damage dealt, not overkill; Rally always helps.
- Quests: briefings always show first, rewards that don't fit go to the bank, steps count only the
  right item or place, and tutors lend a copy of a lost starter tool.
- Saves: recharges, boosts and a teleport in progress survive a reload; an unreadable save is never
  overwritten, and an older readable one can be restored from Settings.
- Interface: readable dialogue on narrow screens, a message when the picture is lost, the game starts
  when a model download stalls, tooltips and windows no longer linger, and screen-reader roles.
- Touch-only devices get a short note that a mouse and keyboard or a controller works best.
- New art no longer changes the sim version, so it can't lock players out of a world.

## Unreleased — Audio: generation backlog, batch 2 (2026-12-14)

- The last 19 SFX: the sludge sizzle; crowd chant, clock tick and Captain zoom boss loops; pending,
  item place and friend login/logout UI sounds; node ready, boost end, trail portal, gate squeeze,
  locked rattle and node depletion for the rack, table and lobbyist; flag, podium and water
  emitters. Every manifest entry now has its files.

## Unreleased — Audio: generation backlog, batch 1 (2026-12-14)

- 40 SFX: wizard hurt and death; bureau idle, aggro, attack, hurt and death; dummy hurt and death;
  the chief's answer, wrong answer, debuff, add and death; Captain Motion's dashes, root, table
  flip, flee, recover, death and steps; the boss slam; Sproto rally, taunt and suppress; the spawn
  squelch; ladder, hatch and boat portals; the liquid-cooled server rack loop and the third crater
  thump (both reworded after the earlier takes failed). Missing files: 59 → 19.
- `ui_pending` and `ui_item_place` prompts now ask for 0.5 s, the model minimum.

## Unreleased — Audio: boss p2 themes and creature SFX (2026-12-14)

- The eight boss phase-2 themes, reference-conditioned on their p1 takes: whole-bar loops on the p1
  tempo and grid at −16 LUFS. The director now crossfades to them at half HP instead of lifting p1.
- 45 SFX: thug, golem and phone vocals; wizard idle, aggro and attack; Sproto hurt and death; Sludge
  Mother telegraph, landings, add, phase and death; the chief's shouts; path, floor, carpet and grass
  footsteps. Missing files: 113 → 59.
- Repo audio totals raised: `.ogg` 24 → 26 MB (now 22.92), `.m4a` 30 → 34 MB (now 30.14). Players
  still load per scope; a boss's p2 loads with its fight.
- Director tests for the "p2 missing" lift path now mark p2 unavailable explicitly.

## Unreleased — Audio architecture-and-code pass (2026-12-14)

Client only; the sim hash stays `45f424b68f4e75ba`. The audio code now follows AUDIO_SPEC §9;
docs/audio/SOUND_ARCHITECTURE.md describes it as built, with a spec coverage table and the
deviations. Choices: DECISIONS.md "Audio architecture-and-code pass".

Fixed:

- Dialogue: only the first voice blip of a line played (same sound within its repeat gap); blips
  now queue one per frame, and stale ones are dropped.
- Double UI sounds (a context-menu Use played click and select; one press closing two menus
  played two closes; one Escape, one close).
- Engine: a `resume()` that threw or returned nothing dropped the context and leaked a second one;
  a throwing `suspend()` escaped the hide timer; a throw on tab show left master at 0; a stolen
  voice faded even when the new sound failed to start; a scheduled release could hold a duck past
  its end. iOS: the context resumes when an interruption ends, not only on the next touch.
- Player: a stopping loop could be revived by a late gain or position change; loops with no
  context or decoded buffer never ended; a failed start leaked nodes; a loop or one-shot placed at
  an entity that cannot be located sounded at the listener (it is now dropped).
- Spatial and ambience: the voice manager could steal the nearest emitter for a farther one;
  planned (file-less) emitters took slots; stolen or timed-out beds stayed silent.
- Loader: buffers in acquired scopes were never evicted, so `boot` plus a zone overran the decoded
  memory cap; old Safari's callback-only decode; no unhandled decode rejections.
- Director: a fake 7 ms bar at the loop wrap; the bar grid ignored the decoded loop length; a fade
  could resume after a stop; a missing p1 left a boss fight silent; an undecoded p2 was swapped in;
  a zone change mid-intro kept the −18 dB dip; combat flapped on one-frame signals.
- Kill timing (death falls on the killing blow) can no longer throw into the game loop.

Added:

- Voices level in Settings (Master, Music, Effects, Voices, Ambience); old saves start Voices at
  their Effects level.
- Shared generic pack: boss riser, intro impact, phase hit and heartbeat loop.
- AUDIO_SPEC §9 values: limiter knee 0, 50 ms hide / 150 ms show fades, pause −8 dB + 900 Hz,
  global cap 32 with lowest-priority stealing, 25 ms repeat gap, stinger duck −8 dB, final blow
  10/220/300 ms (Captain Motion 400 ms), low health 25 % / 30 %, transitions on the next bar or
  beat, p2 at the p1 offset mod its own loop with a 0.4 s equal-power crossfade.
- Zone changes are bar-quantised; indoor regions muffle the music at 1.8 kHz and −3 dB.
- Music −6 dB while NPC blips play, −3 dB while the dialogue box is open, −4 dB under heavy
  impacts.
- Menu music on world select (title fetched first, plays through the offline load).
- A boss p2 theme that ships later replaces the lifted p1 on the next bar, mid-fight.
- Controller players: a pad press tries to start the sound; a one-time banner asks for a click or
  key if it is still off after 5 s.
- `?audiolog=1` (any build): music transitions in `window.__audioLog` as `{ t, from, to, reason }`.
- Pooled gain and panner nodes; no per-frame allocations in the listener, emitter scan, voice
  admission or director; distant shell bursts in the Trenches; emitters start at a random offset.
- Prompts for the 27 planned ids that had none (29 files).
- `boot` scope after the first gesture: 3.35 MB of `.ogg` (ui 0.18, title 0.78, combat 0.57, core
  1.82 MB); all `.ogg` 18.83 MB, all `.m4a` 24.49 MB (382 files each).
- Build: main chunk 1,050 KB (gzip 386; was 1,018 before the audio work), lazy audio runtime
  chunk 405 KB (gzip 82), `dist` 52 MB. Cold boot: no sound file or runtime request before the
  first gesture; after the menu and the first zone, 166 sounds decoded (265–297 s of the 300 s
  cap), none failed.
- Playtest (Treasury, Inspector Greysuit): menu → explore → combat → low health → boss intro →
  defeat → explore, then combat → boss p1 → p2 (p1 lifted, no p2 file yet) → victory → explore;
  `errors` empty, the only console lines are DEV "no file yet" notes for planned sounds.

Still open (TODO.md): 79 `planned` sounds (113 files with the new prompts and redos), including
the eight boss p2 themes; music ducks that stack across two stages.

- Four music stingers brought to −16 LUFS with manifest `gainDb` (AUDIO_SPEC §9 loudness).

## Unreleased — Audio overhaul (2026-12-14)

Client only; `SIM_VERSION` is unchanged (sim hash `45f424b68f4e75ba`). Design:
docs/audio/SOUND_ARCHITECTURE.md; choices: DECISIONS.md "Audio overhaul".

- 222 generated sounds (`.ogg` + `.m4a`): music for every zone, combat layers, boss themes,
  stingers, ambience beds per region, world emitters, creature vocals, weapons, footsteps,
  skilling and UI. 81 more are `planned` (generation paused); they fall back to synth or silence.
- Music director: menu, explore per zone, combat, boss intro/p1/p2, victory, defeat and a
  low-health heartbeat with a low-pass; bar-quantised changes on each track's own tempo.
- 3D sound for others (players, Sprotos, enemies), listener at the player facing the camera.
- Hits land in sync with the animation (melee strike, projectile arrival, shell splash); melee
  kills now fall and burst on the strike instead of at once.
- Settings: Master, Music, Effects and Ambience levels; each step previews on its own bus.
- Engine: one AudioContext, buses, limiter, ducking, pause low-pass, hidden-tab suspend, iOS
  interruption resume. Exceptions inside audio never reach the game; no `console.error`.
- Bundle (`npm run build`): main chunk 1,018 KB → 1,049 KB (gzip 386 KB; the engine, facade and
  hit timing). New lazy `runtime` chunk 391 KB (gzip 78 KB; manifest, loader, director, triggers),
  loaded on the first click. Cold boot is unchanged at 30 requests: nothing audio loads before the
  first click; after it, the runtime chunk and the `boot` scope (about 1.7 MB of `.ogg`).
  `dist/` holds 379 `.ogg` (18.9 MB) and 379 `.m4a` (24.5 MB); 52 MB in all.
- `npm run audio:check` (needs ffmpeg and the audio-overhaul toolkit): loudness, peaks, leading
  silence and loop seams for every file.
- DEV: `window.__game.audio.debug()` returns the director state, its log, tracks, scopes, voice
  counts and sound counts by load status.

## Unreleased — 3D models, batch 2 (2026-12-14)

Art and render only; no sim change (`SIM_VERSION` unchanged). Report: `docs/ASSET-QA-BATCH-2.md`.

- 62 new GLBs cover every model `docs/MISSING-MODELS.md` listed (rows 1–21): the Champion
  Sproto, the Extractor, Dev Yolk, Morelight at the Ranch, Mr. Grey and Mr. Grey (+1), the Grizz,
  the Busy Lobbyist, and 54 props in place of boxes and code-built placeholders.
- The Grizz and the Corral Stone have models of their own (`enemy_grizz`, `corral_stone`) instead
  of reusing the Bear Raider and the marble pillar.
- Twelve props move a little: flags flap, trees sway, cauldrons bubble, crystal balls hover, the
  incubator egg wobbles, boats rock, the broadcast camera pans, humming racks hum and overheated
  racks rattle. Each copy starts at its own point in the loop.
- Every sign shares one blank signpost GLB; the game paints its label on the board.
- Dev page `/models.html` shows models side by side through the game's loader.
- Worn gear on the President (row 22) is still code-drawn and unchanged.

## Unreleased — Test gaps (2026-12-08)

Tests only; no game change (`SIM_VERSION` stays `db36caf967984c2a`).

- `npm run test:e2e`: a Playwright smoke test boots the client offline (no hub, no Nakama),
  talks to Morelight, opens and closes the bank and the Trading Terminal and enters the
  Trenches. It allows loopback requests only. Not part of `npm test` (it needs Chromium).
- `npm run coverage` also measures `src/server` and `src/net`.
- The hub shop fixture is a fresh copy of the hub's `server/data/pb_shop_prices.csv`
  (`tests/fixtures/hub-pb-shop-prices.csv`; the old copy still had the Campaign Pistol at 25/11),
  and the test now checks every row's pack size and prices, not only its keys.

## Unreleased — Fix-all pass (2026-12-01)

Bug fixes from the QA sweeps, and hub SDK 0.12.0 (vendored from the hub's unmerged
`claude/fix-all-1201`; the hub PR must merge first). `SIM_VERSION` is now `db36caf967984c2a`
(was `11d0567b710146b1`). Online worlds need a fresh `dist-sim/pb-sim.js` (`npm run build:sim`)
copied to `metaverse-hub/server/modules/vendor/pb-sim.js`; until then this client gets
`sim_mismatch`.

- One failed model download at boot no longer stops the game: placeholders stand in.
- Lost quest rewards with no other source (Overclocked Pick, Golden Rolodex, Diamond Business
  Cards, Teleprompter, Chamber Key, Archmage's Staff) come back from their giver. The Archmage's
  Staff is now worth 0 (untradeable, kept on death).
- A failed offline save (storage full or blocked) is reported in chat.
- Chat-head portraits drawn while the WebGL context was lost are redrawn.
- Dying cancels a pending teleport, so the death pile is where you fell.
- A shared boss counts as beaten for everyone who hurt it (the loot stays the top damager's).
- Nameplates are unique in a world, and a cross-world PM only reaches the account showing that
  name.
- The Terminal refuses a NaN pack count.
- A backlog of ticks after a hidden tab plays only the newest tick's effects.
- Online Tickets: a shop `session_closed` sends the player back to the hub; a daily-cap refusal
  is retried after UTC midnight; `unknown_reason`/`bad_amount` wait for the next session instead
  of resending every flush; a capped quest reward says it is paid later.
- Exchange: an SDK timeout keeps the idempotency key, and a receipt is announced once.
- Phone landscape (844×390): the minimap and orbs no longer sit under the side panel.

## Unreleased — Ticket rewards QA (2026-12-01)

Server and sim fixes for online Tickets. `SIM_VERSION` is now `11d0567b710146b1`. Online worlds
need a fresh `dist-sim/pb-sim.js` (`npm run build:sim`) copied to
`metaverse-hub/server/modules/vendor/pb-sim.js`; until then this client gets `sim_mismatch`.

- A quest reward the hub's session or daily cap refused is paid in the next hub session. It was
  never resent, so it was lost.
- Quest rewards go before stream batches, and paid earns and sales lower the room the next batch
  is sized to.
- Earn and shop keys carry a tag of the world's match id, so a hopped-to or restarted world cannot
  repeat an earlier world's key for a different event.
- An unaffordable online buy says "You don't have enough Tickets." instead of "The Terminal is
  offline."
- A wallet refresh asked for inside its rate limit (two exchanges in a row) is done a moment
  later, not dropped.

## Unreleased — Story dialogue (2026-12-01)

Data and a small sim change (a one-time scenery Take). `SIM_VERSION` is now `a557b7ae9244394d`.
Online worlds need a fresh `dist-sim/pb-sim.js` (`npm run build:sim`) copied to
`metaverse-hub/server/modules/vendor/pb-sim.js`.

- Quest dialogue from the approved document is in the NPC scripts: the borrowed-mind beats, the
  600 ms quiet, the Stay earpiece, and the blank corkboard card.
- `obj_lore_sproto_fragment` now says the Old Ones keep the count. The Egregore is not named in
  game data. The tutorial summary says four hundred and twelve days, matching Morelight and the
  tally board.
- The Way Out asks which thread to pin before you leave. The Hall of Presidents, Morelight's
  corkboard, the Space Goggles and the Two Greys are in the Treasury. The goggles read a Section
  Four on the Lockdown Act draft: the election will run again, and the third name stays black.
- `SPROTO_SCRIPTS.md` is unchanged. The `robot` head type is unchanged.

## Unreleased — Exchange Floor (2026-12-01)

- World selection now uses an illustrated exchange with live occupancy, separate selection and joining, paged listings, and an offline practice office. The world menu and audio/controller settings share a broker’s desk.

## Unreleased — Boss fairness pass (2026-11-24)

Sim changed: `SIM_VERSION` is now `dd7940baec7a687a`. Online worlds need a fresh
`dist-sim/pb-sim.js` (`npm run build:sim`) copied to
`metaverse-hub/server/modules/vendor/pb-sim.js`, as for Phase 2 below. This replaces
`6cbe3fe34368c023` from the QA pass.

Data and text only; no new mechanics. Numbers and reasons are in DECISIONS.md "Boss fairness
pass".

- **Lobbying is safe again.** The Corporate Raider no longer attacks first, so he stops killing
  whoever is lobbying next to him (11 to 29 deaths a scripted run). Inspector Greysuit no longer
  attacks first in the main hall either. Both fight back as before.
- **Bosses fit the level their weapon unlocks.** Inspector Greysuit (a new President with four
  Soundbites now wins about 70%), the Sludge Mother at Shooting 15, the Wrong-Namer Chief at
  Melee 30, the Plus-One at Shooting 40, the Lockdown Warden at Melee 40, the Rugmancer at
  Shooting 45 and the Extractor at Melee 60 with the Filibuster Mace (one Rug Puller at a time)
  all win 60 to 90% with the food the quest now names, up from 0 to 25%.
- **A boss fight is a boss fight.** Two Sludge Brutes, two Rug Pullers and two Battlemages moved
  off the way in to the Wrong-Namer Chief, Captain Motion and the Rugmancer. Captain Motion at
  Shooting 45 goes from 3% to 68% with his neighbors in.
- **Quest steps say how much food to bring** for the bosses that take a pack.
- **The death message** says, offline, that the pile is lost if you leave or reload the page.
- Scripted playthroughs: The Way Out in 12 to 15 game hours (was 17 to 19) and The Hatchery in
  33 to 35 (was 55 to 58) when training to the levels above; deaths 5 to 9 a run (was 28 to 41).

## Unreleased — Gameplay QA pass (2026-11-24)

Sim changed: `SIM_VERSION` is now `6cbe3fe34368c023`. Online worlds need a fresh
`dist-sim/pb-sim.js` (`npm run build:sim`) copied to
`metaverse-hub/server/modules/vendor/pb-sim.js`, as for Phase 2 below.

- **Melee fights start.** Walking up to an enemy that was walking up to you could put the
  President on the enemy's own tile. The enemy stepped aside, the President followed, and the two
  shuffled in a line (then back and forth against a wall) for good, with nobody swinging. An
  attacker whose target has come into reach now stops where they are. Seen in 35 of 40 scripted
  Corporate Raider fights with the Briefcase Bludgeon; `tests/melee-approach.test.ts`.
- **A lost Empty Canister comes back.** Server Meltdown's second step is "obtain a Coolant
  Canister", which only comes from using the Empty Canister on the fountain. Lost before it was
  filled (dropped, or left at your feet with a full pack until it despawned), it was never handed
  out again, so the quest and The Way Out behind it could not be finished. Sysadmin Opal now
  gives another, like every other quest item.
- **Measurements, no balance changes.** Scripted players finished the whole game in the real sim
  (The Way Out in 17 to 19 game hours, The Hatchery in 55 to 58). Boss win rates by level, and the
  places where a quest boss or its neighbors make a fight harder than the notes say, are in
  TODO.md "Gameplay QA pass leftovers".

## Unreleased — hub-sdk 0.9.0 (2026-11-19)

- **Vendored hub SDK 0.9.0** from metaverse-hub main at `a3d94f9` (#196). `reportEvent` returns
  `granted_items`, and Relic ids the SDK does not know pass through as `otherRelics` /
  `grantedOther`. The bridge now counts `otherRelics` too, so a Relic from a newer hub still
  unlocks its Sproto when this game's content has it. `tests/sdk-hash.test.ts` pins the new
  version and hashes.

## Unreleased — Optimization handoff, Phase 3 (2026-11-19)

Client only.

- **Smoother frames:** no quaternion clones in the rigged bone sync, the canvas rectangle read
  once instead of per nameplate, and the mouseover raycast only when the cursor, camera or tick
  changed (or every 150 ms).
- **GPU memory:** players leaving view, despawned enemies, swapped object models, redressed armor
  and chat heads free their own materials and HP bar textures.
- **Bundle:** Three.js in its own `vendor-three` chunk; the Google Fonts no longer block the first
  paint.

## Unreleased — Optimization handoff, Phase 2 (2026-11-19)

Server, protocol and config changed: `SIM_VERSION` is now `49699e030161ede6`. Online worlds
need the new `dist-sim/pb-sim.js` (`npm run build:sim`) copied to
`metaverse-hub/server/modules/vendor/pb-sim.js` and the hub module rebuilt.

- **Hub features in online worlds:** relic Sprotos summon online (`summonRelic` is a valid
  intent), finishing the tutorial reports `pb.quest_complete`, total XP posts to `pb_total_xp`,
  and the exchange window trades Tickets for Verse. Each needs the hub shell's matching optional
  `HostIO` call; without it the world skips the feature.
- **New ops:** `OP.WALLET` (8, client → server: re-read my Ticket balance) and `OP.HUB_OUT`
  (109, server → client: relics and effects). WELCOME may carry `hub`.
- **Faster world tick:** pathfinding without per-call allocation, entity JSON built only when
  sent, a set-free broadcast, walk intents validated without the schema, and saves, Ticket
  flushes and online rows spread over their interval by join slot. 100-bot bench (median of
  5): Node 10.3 → 6.8 ms/tick, Node `--jitless` (a stand-in for Goja) 21.0 → 16.3 ms/tick. A
  full world's 200 storage writes in one tick are now at most 3 per tick.

## Unreleased — Optimization handoff, Phase 1 (2026-11-19)

Client and assets only (`src/config`, `src/sim`, `src/server` untouched), so `SIM_VERSION` stays
`0d77b686c8efbfd5`.

- **Models load per zone.** The starting zone's GLBs start fetching at boot, during hub sign-in
  and world select; the rest load after the first frame. Each GLB URL is fetched and parsed once.
  If the zone is still loading when the game starts, a "Loading The Treasury..." box shows.
- **Meshopt-compressed GLBs:** `src/assets/models` 7.23 MB → 3.29 MB (geometry only; textures
  unchanged, screenshots match).
- Cold boot to the first frame: 219 requests / 11.46 MB → 30 requests / 2.55 MB; everything,
  background loads included: 48 requests / 3.90 MB.
- Joining a world waits for WELCOME on an event instead of a 50 ms poll.

## Unreleased — Optimization handoff, Phase 0 (2026-11-19)

Client only: no sim, server, config or data file changed in this phase, so `SIM_VERSION` stays
`0d77b686c8efbfd5`.

- **Faster boot:** the 189 sprite PNGs are no longer fetched and uploaded as GPU textures before
  the first frame. Ground items load their icon on first drop; the small pixel icons warm into the
  browser cache once the page is idle. Cold boot to The Treasury: 219 requests / 11.46 MB before,
  48 requests / 7.83 MB after (Playwright, `vite preview`).
- **Offline practice:** offline play never writes to the hub, even from a hub visit (it banked
  Tickets, used the hub shop and exchange, claimed the tutorial relic and posted XP from an
  editable localStorage save). The world select button reads "Offline practice". The offline
  ledger code (`src/hub/client.ts`, `src/hub/ledgerStore.ts`) is gone.
- `HubBridge` reads the session through `sdk.getSession()` and no longer navigates twice on exit.

## Unreleased — Offline saves per hub account (2026-11-12)

No sim, config or data file changed, so `SIM_VERSION` stays `0d77b686c8efbfd5` and online worlds need no
rebuild.

- **Each hub account has its own offline save.** Playing offline from a hub visit saves under
  `peoples-bitcoin.save@<playerId>`, with its own unreadable-save backup, writer lock and Ticket
  ledger. A new account on a used browser starts a new game instead of loading the last
  player's. Saves from before this change, and play without a hub session, stay with the browser
  and are never given to an account.
- **The owner is known before the save loads.** A hub visit waits for the hub to answer; if it
  never does, the game runs unsaved and standalone and says so in chat.
- **Device saves never bank Tickets into an account.** Only the live account's own save banks,
  spends or reports to the hub.
- hub-sdk 0.8.0 from hub main at `b7921f2` (metaverse-hub #187).

## Unreleased — Full screen and standard menus (2026-11-12)

Presentation and input mapping only: no sim, config or data file changed, so `SIM_VERSION` stays
`0d77b686c8efbfd5` and online worlds need no rebuild.

- **A game menu:** Esc (once nothing else is open), the new ☰ orb above the XP orb, or Menu on a
  controller. Resume, Settings, Main menu, Exit to Hub, Controller settings and Full screen.
  Offline it pauses the game exactly like the feedback window; an online world keeps running and
  the menu says so. Menu on a controller opened the Settings tab before; it opens this menu now.
- **Main menu everywhere:** world select is the main menu. From the game, Main menu saves and
  reloads into it; offline it is the same screen with Play instead of the world list. The
  disconnect screen's "Back to world select" is now Main menu.
- **Every menu** (world select, the game menu, the Settings tab, the disconnect screen) has Exit
  to Hub, Controller settings and Full screen, and Main menu except on the main menu itself.
- **Full screen:** the game already filled the window; menus now fit any window height and scroll
  inside themselves, and below 640 px of height the orbs sit in a row beside the minimap so the
  side panel no longer covers one. The Full screen option uses the browser's full screen; an Esc
  that leaves full screen does nothing else in the game.
- **Controller settings:** every key and controller button with what it does; remap camera keys,
  the run key, continue dialogue and the tab keys, and A / B / X / Y / LB / RB / View / Menu / L3 /
  R3 on a controller (press to bind, conflicts swap, Esc or B cancels); the left-stick dead zone;
  Reset to defaults. Saved in this browser and applied at once. It replaces the controls list
  that was at the bottom of the Settings tab.

## Unreleased — Feedback screenshot shows the whole page (2026-11-12)

- **The feedback screenshot now shows what the player saw.** It used to copy only the 3D world,
  so the chat, side panel, orbs, skill guide, dialogs and world select were missing and reports
  showed only the background. hub-sdk 0.7.2 (hub main `c6627e5`, metaverse-hub #183)
  draws the page's HTML over the world view. The minimap and compass are drawn with the HTML, so
  they keep their round frame, and the Google Fonts link now has `crossorigin="anonymous"` so the
  screenshot uses the game's two fonts. The vendor also brings 0.7.1's optional `tickets` field on
  `reportEvent`, which this game does not use. No sim change; `SIM_VERSION` is unchanged.

## Unreleased — Balance follow-up (2026-11-12)

Three fixes from QA on the gameplay improvement plan. The sim, config and data changed, so
`SIM_VERSION` moves from `6ab4c4a13b686fc9` to `0d77b686c8efbfd5`; the hub needs a new `pb-sim.js`
(`npm run build:sim`) before online worlds accept this client.

- **The combat coin bonus fades at high level.** Enemy coin is still ×4
  (`TICKETS.dropUsdMultiplier`) while the better of your Shooting and Melee levels is 65 or less.
  From 65 to 75 it falls in a straight line to ×1 (`TICKETS.dropUsdFade`) and stays there. Bosses
  always pay ×4. Before, the Diamond Hands Minigun earned 2,450 Tickets an hour on Margin Callers
  at Shooting 75 (coin plus loot sold) and 1,810 on Bear Raiders, against 1,250 for the best
  Lobbying; now Margin Callers are the best combat target at about 1,310 (1,410 at Shooting 90).
  Nothing changes for a character at 65 or below.
- **Captain Motion is a fair fight on every style.** HP 220 → 190; he swings every 5 ticks
  instead of 3 for up to 17 instead of 9. At Shooting 45 with the Treasury Rifle and a pack of
  Mic Drops, Accurate / Rapid / Longrange won 5 / 14 / 5 of 20 simulated duels before and
  11 / 14 / 11 now. The rage-quit run is unchanged: hold fire while he runs and you cannot win.
- **The wallet no longer adds its pockets.** It showed loot 0.22 + sales 0.38 as "+0.60", and
  could read above 1 with no Ticket paid. It now shows the fullest pocket by name
  ("+0.38 sales"), the bar shows the same pocket, and the tooltip lists all three. What is
  reported to the hub per stream is unchanged.

## Unreleased — In-game feedback window (2026-11-11)

- **N twice opens a feedback window** (also Settings → Send feedback): seven options, an optional
  note and a screenshot taken just before the window appeared, which you can draw on. The window
  comes from hub-sdk 0.7.0 (`installFeedback`); `src/game/feedback.ts` is this game's adapter,
  themed with the game's stone, parchment and gold and its two fonts.
- Each note carries the zone, offline or online, the player's tile, game time, a player summary
  (HP, levels, inventory count, current action and combat target, open window), the world number,
  the build (`0.1.0 · sim <hash> · <commit>`), recent crash-guard errors and breadcrumbs (start or
  world join, zone change, death, level-up, quest step, bank / Terminal / build / exchange opened,
  trade opened).
- **Pause:** offline the whole game holds still while the window is up and resumes at the exact
  moment it stopped (the game clock is wound back by the time spent in the window). An online
  world cannot stop, so the window says the game keeps running. Either way nothing typed into the
  window reaches the game, held camera keys are released and the controller is parked (B closes
  the window).
- **N and chat:** N now belongs to feedback. A single N outside a text field no longer starts a
  chat message; in the chat line N types as usual and N-N does not open the window.
- hub-sdk 0.7.0 is vendored from the hub branch `claude/festive-ptolemy-4mg8oe` (`b9ac308`), which
  is not on hub main yet; `tests/sdk-hash.test.ts` pins it. Notes need a signed-in hub session.
- No sim, config or data file changed, so the sim version is the same and online worlds need no
  rebuild.

## Unreleased — Gameplay improvement plan (2026-11-11)

Items from `docs/gameplay-improvement-plan.md`. The sim, config and data changed, so
`SIM_VERSION` moves from `7cd8d3c92b4e2dbc` (main) to `6ab4c4a13b686fc9`; the hub needs a new `pb-sim.js`
(`npm run build:sim`) before online worlds accept this client.

**The first fifteen minutes**

- **Rations before the first fight (A1).** Sergeant Retain hands over six Soundbites with the
  Rounds and says what they are for. The tutorial bot (24 seeds, eating at 4 HP or less) went
  from a death in 20 of 24 runs to none, in 9.0 minutes on average. The "spin" step now completes
  on Spin XP, so being handed food does not skip the Press Podium; the "sell" step says about four
  Scrap Hash make one Ticket.
- **The tutors stand still (A2).** Morelight and the Treasurer no longer wander.
- **Every payout says its amount (A3).** A sale, a paid favor or a coin drop that banks only part
  of a Ticket prints it ("You sell 1 × Scrap Hash for 0.28 Tickets."). Whale donations show their
  amount. "1 Ticket", not "1 Tickets".
- **The wallet shows the fraction (C1):** "+0.28" beside the wallet and a thin bar for the source
  closest to its next whole Ticket.
- **Low-health prompt (C3):** one warning line and a pulse on the Hitpoints orb when HP first
  drops to 30% (`UI.lowHpWarnPct`) with food in the pack.

**Economy and sustain**

- **Fighting pays (B1).** `TICKETS.dropUsdMultiplier` = 4 on every enemy coin roll, bosses
  included. Simulated coin over Shooting 1–45 plus Melee 1–40: about 225 → about 900 Tickets.
- **The Broker is trimmed (B2).** `payUsd` [40, 70] → [32, 52]: about 1,130 / 1,600 Tickets an
  hour at Lobbying 40 / 60 → about 860 / 1,220.
- **Defense keeps up (B3).** `COMBAT.defenseXpPerDamageTaken` 1 → 3. Defense at Shooting 45 went
  from 22 to 30 in simulation and the healing need on FUD Wraiths from about 1,530 to about 1,070
  HP an hour.
- **Recover out of combat (B4).** With nothing attacking and your own attack timer clear for
  `COMBAT.idleAfterTicks` (16), you regain 1 HP every `COMBAT.hpRegenIdleEveryTicks` (10) ticks:
  1 → 10 HP in under a minute. Enemies keep the slow rate.
- **The Med Bay is reachable (B5).** It needs Construction 2, so Bunker Down's reward builds the
  Storage Locker and the Med Bay straight away. The Contractor and the skill guide say that
  rebuilding trains Construction.

**Clarity and feedback**

- **Terminal tabs (C2).** Weapons, Armor, Tools, Food & drinks, Contracts, Materials and Travel
  tabs; each item shows its name and the level it needs, and is dimmed until you have it.
  Left-click is still Value and right-click still buys.
- **Sound effects (C4).** Synthesised tones (no sound files) for hits, misses, wounds, mining,
  shopping, level-ups, quest completion and death, with Sound on/off and volume buttons in
  Settings. Only your own actions make noise.

**Bosses**

- **Mechanics for the three Trench bosses (D1).** The Sludge Mother, below half HP, marks the
  ground around you and sludge lands there three ticks later: step off. The Wrong-Namer Chief
  shouts $BITCON every 12 ticks: say $BITCOIN in chat (or the quick-chat line) within 8 ticks or
  be Heckled (accuracy −25% for 10 ticks). Captain Motion rage-quits at 10% HP and runs for the
  north barricade: finish him within 40 ticks or he returns with 30% HP.
- **The wrong weapon does 40%, not 10% (D2).** `BOSSES.offWeaponScale` 0.1 → 0.4, for every
  weapon-locked boss and for Sprotos.

Not done: A4 (needs a real GPU), D3 (the coin as a market mood) and the hub items H1–H3. See
DECISIONS.md "Gameplay improvement plan".

## Unreleased — Champion Sproto (Tidebreaker Belt)

- **Champion Sproto** (`sp_champion`, hub item `pb_summon_champion_sproto`) is the summon that
  Sproto Fighter's relic, the **Tidebreaker Belt** (`tidebreaker_belt`), unlocks here. Own the
  relic in the hub and the Summoning tab offers a free Summon: no contract, no Summoning XP, no
  quest progress, and Tickets never change. Ownership is read from the hub's init relics each
  session and is never saved.
- He **throws rocks**: a ranged attack, 4 tiles, every 5 ticks, 0–3 per rock
  (`SUMMONING.rockThrow`, the hub's `summon_rock_throw`). His special, **Title Shot**, makes the
  next rock a sure 6. Rocks lob and tumble in flight; the hit lands on the tick as usual.
- Placeholder look until the Higgsfield art lands: a code-built Sproto with a gold fictional
  title belt (round wave-emblem plate), red fighting wraps and a rock held over the shoulder.
  `sprites/sp_champion.png` and `models/sp_champion.glb` are registered in the manifest; the
  loader keeps the placeholder until those files exist.
- **Offline and hub sessions only:** online worlds don't load hub relics yet, so the Summon card
  doesn't show there (merged 2026-11-09 onto hub-sdk 0.6.3, which lists `tidebreaker_belt`
  itself; the branch's local SDK patch was dropped).

## Unreleased

- hub-sdk 0.6.4 is vendored from hub main (`2a82e9e`, PR #117). It adds the `marina_anchor` and
  `dragon_scale` relic ids. The classic script is `vendor/hub-sdk/dist/hub-sdk.iife.js` (global
  `HubSDK`).
- **Controller support:** any standard-mapping controller works with no setup. Left stick or
  D-pad walks, A does the soft target's left-click option, X its right-click menu, LB / RB change
  target, Y toggles run, B cancels, right stick and triggers move the camera, View opens the
  inventory and Menu opens Settings (Exit to Hub). Menus, windows, dialogue and world select get a
  focus ring (A choose, X options, B back). A button held when the pad appears is ignored until
  released, so the hub's A doesn't leak in; hot-plug works. Layout in the README.
- **Keyboard:** the arrow keys (and W / S / A / D in menus) move the same focus ring through
  right-click menus, world select, "Select an Option" and windows, and Enter or Space chooses;
  Enter also continues dialogue; tapping Shift toggles run. The Settings controls list and the
  README match the bindings. Client only; `SIM_VERSION` is unchanged.
- hub-sdk 0.6.3 is vendored from hub main (`5cc4e48`, PR #90). Same methods and types. The classic
  script is `vendor/hub-sdk/dist/hub-sdk.iife.js` (global `HubSDK`).
- **Fix (hub exchange):** the bridge read `verseCredited` and the test double sent `ticketsDebited`
  and `verseCredited`, but the hub's `ExchangeResult` has neither. The bridge now reads `verse`, the
  Verse wallet after the exchange. Client only; `SIM_VERSION` is unchanged.
- **Godmode (owner):** `?godmode` keeps the offline Ticket wallet at 333,333,333 Tickets and is
  remembered in the browser; `?godmode=0` turns it off. Offline play only; hub sessions and online
  worlds keep the server wallet. Client only, but `GODMODE` sits in `src/config/balance.ts`,
  which feeds the sim hash, so `SIM_VERSION` changed (`7cd8d3c92b4e2dbc` → `3e43004d13df6230`).
- **Test world menu:** Settings has a "Test world: AI players" box: how many AI players (0–99),
  awakening story / quick-chat / silent, story speed, and Start, Restart or Leave test world. The
  test world now joins its one world directly instead of showing world select.
- **Dev (awakening bots):** `?net=loopback&awaken=1` gives the in-page bots names and a story:
  eight Treasury citizens (262 original lines, six scripted scenes) loop, glitch, question, see
  behind the world and wake up, then gather and talk freely. `&pace=` and `&act=` speed it up or
  skip ahead. Dev only, but `AWAKENING` (`src/config/balance.ts`) and `src/data/awakening.json`
  are in the sim hash, so `SIM_VERSION` changed (`d1ba8d9cabf317a9` → `f8910ac055ba8871`) and the
  hub's `pb-sim.js` was rebuilt.
- **Dev (silent bots):** `?net=loopback&chat=0` runs the in-page world with bots that only walk,
  never chat, and `CHAT=0` does the same for the `scripts/pb-bots.mjs` load test. Client and dev
  tools only; `SIM_VERSION` is unchanged.
- **Fix (hub sell):** a Sell-N larger than the stack (for example Sell 10 on 3 items) asked the hub
  for Tickets for all N while only the owned items were removed. The hub sell now clamps to the
  units owned, as the offline sim already did. Client only; `SIM_VERSION` is unchanged.
- **Fix (hub buy):** a hub-session buy now makes the same checks as the offline buy before it
  spends Tickets: whole packs only, 1 to 10,000 packs, and room in the inventory. A full inventory
  used to pay and then drop the goods on the ground. Client only; `SIM_VERSION` is unchanged.
- **Fix (hub sell, item dupe):** a pending hub sale locked only the slot that was clicked, but a
  sale can span several slots (3 pistols are 3 slots). While it waited for a retry, the other units
  could be banked, dropped, used, handed in, built with, traded or left in a death pile, and the
  retry still paid for every pack. Now no removal may leave fewer units of the sold item than the
  sale needs (packs × pack size); surplus units are still free, and you keep the held units when
  you die. This edits `src/sim` and `src/server`, so `SIM_VERSION` changes and the hub's vendored
  `pb-sim.js` must be rebuilt.
- **Fix (tutorial):** the "Deposit something at a Bank Booth" step no longer completes when the
  deposit was refused (an empty slot, a full bank, or units held for a sale). An unrelated item
  put into an emptied sale slot can now be moved.
- **Crash guard:** one error in a frame no longer freezes the game or floods the console. The
  main loop always reschedules; after three failing frames in a row the game pauses and shows a
  "Something broke" panel with Reload. A tick that keeps throwing trips the panel too, its intents
  carry over and earlier ticks keep their events. Uncaught page errors are counted but only pause
  the game together with failing frames (other-origin errors and aborted fetches are ignored), and a
  failed boot shows the same panel with Retry instead of a bare error screen. Each distinct error is logged
  once. `onCrash()` is ready for the opt-in Diagnostics reporter and sends nothing. Client only;
  `SIM_VERSION` is unchanged.

## Unreleased — Foot rigs for the whole cast (2026-11-09)

- **Every rigged character's shoes fixed in Blender** (`tools/fix_foot_weights.py`, all 38
  models). Their soles carried 4–40% shin weight, so their shoes sank 1.5–11 cm into the ground as
  they walked; now 37 of 38 stay within about 1.5 cm (the Contractor 2.5 cm). Dropping the unused baked
  clips shrinks `src/assets/models` from 11 to 7 MB; textures are unchanged.
- **Short-legged characters stay upright:** the hips never sink more than about an eighth of the
  leg length; legs too short for a 1-tile step (Sprotos, the Spam Bot) plant less of it and their
  feet slide instead of the body squatting to the floor.
- Toes stay level through the start of the swing, so long shoe tips don't scrape the ground; the
  toe split in the Blender tool runs straight ahead, catching the big-toe side of the shoe.

## Unreleased — Planted walk and run (2026-11-09)

- **Feet stay on the ground.** Rigged characters and code-built humanoids now step on planted
  feet (`src/render/gait.ts`): each foot follows a path that moves back with the ground, rolls
  heel → flat → toe, swings through and lands moving with the ground; two-bone IK turns that into
  hip, knee, ankle and toe angles, and the hips sit as high as the planted legs reach. Before, the
  legs swung by fixed angles: walking, both feet left the ground 43% of the time (up to 10 cm),
  and the running foot slid at 2.4 m/s against the ground.
- **The run is fully planted** (no slide mid-stance), with a flight phase, a heel kick and a
  bounce lowest mid-stance. **The walk** gives 15% of the ground's travel (a 1-tile step is long
  for the President's legs; fully planted, the hips would bob 14 cm) and bobs about 8 cm.
- **More of the body moves:** rigged characters now turn the hips with the stride (the chest turns
  against them), bend at the ankles and toes, and a lean curves the whole spine instead of
  pivoting at the shoulders. Free arms bend a little more at the elbow on the forward swing.
- Starting, stopping and switching between walk and run blend where the feet go, not joint angles,
  so the feet stay on the ground through the change (0.16 s).
- **President rig fixed in Blender** (`tools/fix_foot_weights.py`): the shoes carried shin weight
  and the toe cap was half foot, half toe, so the sole sank up to 5 cm as the knee bent and the toe
  dug 3 cm into the floor at push-off. Now under 1 cm. The unused baked clip is gone (492 → 342 KB).
- `gait.html` (dev only): the President walking and running on a treadmill at game speed, with
  foot-contact numbers (`window.gaitMeasure()`); `?model=<id>` for other rigged models.

## 0.7.0 — Online worlds (2026-11-04)

- **Worlds of up to 100 players**, run server-side as `pb_world` matches on the hub's Nakama with
  this repo's sim (`npm run build:sim`). More worlds open as they fill (`pb.worlds`).
- **World select** with Quick join and Play offline; `?net=loopback` runs a world in the page.
- **Other players** in the shared President look, in their own gear, with nameplates, speech and
  minimap dots; their Sprotos too. Only what is near you is sent (15-tile view).
- **Chat, RuneScape-style:** public chat in view with overhead text, private messages in and
  across worlds, Private and Trade tabs with On / Friends / Off filters, quick-chat filled in from
  your real stats, friends (with their world) and ignore lists, rate limits and mutes. Slurs, links
  and wallet addresses are blocked on the server; profanity is masked on the client.
- **Trading:** two screens, accept reset on any change, Terminal value on the confirm screen, the
  swap saved for both players at once. Items only, never Tickets.
- **Server-authoritative:** intents only, validated; Tickets earned, spent and sold on the server
  with sealed, idempotent keys; one session per account; OCC saves.
- Multiplayer sim: shared zones, private quest-boss copies and bunkers, loot owned by the top
  damager (private for a minute), single-way "Someone else is fighting that."
- hub-sdk 0.5.0 (realtime) is vendored. Saves stay v7 (online fields are optional).
- Faster pathfinding (no allocation in heap swaps; clicks on blocked tiles aim at the nearest
  walkable ring).

## Unreleased — Hub Tickets

- **Tickets** are the wallet. The live price ticker is gone. Shop prices are per pack in
  `src/data/shop_prices.tickets.json`. Saves are format v7.
- **Hub:** quest relic event, batched Ticket earns, an Exchange window on the Treasury terminals,
  and Exit to Hub. Without a hub session the game still runs, and that standalone shop never syncs.
- Story JSON was left alone, including lines that still say `$BITCOIN`.
- hub-sdk 0.3.0 is vendored. A hub session buys and sells through `spendTickets` and `sellItem`,
  and reads the wallet with `getTicketBalance`.
- Stream batches are sealed in a separate hub ledger before they are sent, so a second tab
  cannot mint another key for the same pending Tickets. A quest reward hits the wallet once.
  `capped: true` is a successful earn. A transport failure is retried on the next init.
- The newest tab is the only writer. An older tab shows "playing in another tab" and does not
  merge inventories. A transport failure retries its sealed batch on the next init. A quest
  the cap rejects keeps its key and is sent again next session.
- Shop Ticket prices now come from Gameplay's v3 CSV (100 rows), including Blue Sproto Coffee
  before that item exists. Drop tables can name tertiary rolls and shared tables. The coin
  drop is still `usd / 25` as `pb_drop`, not the live price.

## 0.6.1 — Gameplay, dialogue and story QA (2026-10-28)

- **Fixed blockers:** wrong-weapon hits on bosses rounded down to 0 (now a tenth on average);
  farming Sergeant Sandbag or respawning bosses pumped the coin price; losing a quest item (death,
  dropping it) could block The Way Out for good. Quest items now stay with you when you die, and
  the NPC who gave you one hands out another.
- **Bosses beatable at their weapon's level:** the Lockdown Warden, the Wrong-Namer Chief (who
  also respects the Veto Hammer), Captain Motion and the Gatecrasher were retuned; the Chamber
  room is no longer a Margin Caller crossfire; the Chamber takes 5 Scrap Hash; the Press Pass SMG and Diamond Hands Minigun
  no longer outclass the Railgun.
- **Bosses stay beaten:** the Sludge Mother, the Wrong-Namer Chief and Captain Motion wake only at
  their quest step. Captain Motion then sits by the Chamber and talks.
- **Story:** one timeline (you were elected in the canteen, 412 days into the Lockdown), the
  sealed Treasury Gates, Expedition One survivors, the Raider's motive, pointers to the side
  quests and the bunker, and epilogues from the Treasurer, the Reporter, the Spin Doctor, the
  Captain and Morelight.
- **Dialogue:** lines that could never show or went stale now show at the right time (the
  Reporter's press-release hint, the Contractor's blueprints, the Scout at every report step);
  boss hints point at the weapon that works; repeated tutorial jokes rewritten; a shorter
  Archmage intro; Moonward's students are adults; barks for the training-yard enemies.
- **Free stuff is offered once:** NPCs who hand you something (petty cash, a pick, Rounds, a Donor
  List, Business Cards, a contract) say shorter lines after the first talk.
- **Steadier price:** the $BITCOIN price drifts back toward normal instead of wandering off.
- **A Hash Cannon no longer fires the Scrap Hash you're carrying for a quest.**
- **Long dialogue lines fit the box:** a line too long for the chat box is split into pages
  (ending on a sentence where it can), and "Click to continue" pages through it.
- **The click cross is where you clicked,** like OSRS: yellow for walking, red for an action, and
  for a right-click menu choice, where you opened the menu.
- **Tests:** 199, including dialogue checks that fail on lines nobody can see.

## 0.6.0 — The Trenches story and Moonward Academy (2026-10-28)

- **The Trenches escape story:** Expedition One dug the Trenches on the first day of the
  Lockdown; the Scout was their lookout and Captain Motion their leader, who found the Teleport
  Chamber dead and has run laps in front of it ever since. Morelight, the Scout (now with a
  question menu), quest journals, enemy examines, signs and crates along the Trenches tell it.
- **Enemies talk:** bosses and many enemies shout a line when a fight starts, when they're hurt
  and when they're beaten, in chat and over their heads.
- **Moonward Academy:** a big new wizard-school zone across the lake from The World Out There:
  Great Hall, library, Duelling Grounds, the Rugmancer's tower, a courtyard with cauldrons, and
  five new Higgsfield wizards (plus students and a professor).
- **Staffs and COOM:** four staffs that fire COOM (small white vials) and train Shooting, spells
  that fly as glowing orbs, a Moonward hat and robe, and the Staffwright's Stall to buy them.
- **Moonward Enrollment:** a new 3-point quest ending in the Rugmancer's tower.
- **Adults only:** the game is now rated 18+ (owner); the parody notice says so.
- **Quest bosses:** every quest now has a boss that fears one weapon, hinted in its dialogue
  (Confetti Shotgun for the Sludge Mother, a gavel for the Wrong-Namer Chief, a veto for the
  Lockdown Warden...). Other weapons do about 10% damage. Six new bosses: Sergeant Sandbag, the
  Building Inspector, the Gatecrasher, the Corporate Raider, the Pundit and the Lockdown Warden.
- **Tests:** 183.

## 0.5.1 — Owner fixes (2026-10-28)

- **Running feels like OSRS:** one footfall per tile, a proper run cycle (bent elbows pumping,
  heel kick, forward lean, bounce in the right place), OSRS turning speed, and the run cycle only
  once you face your way.
- **$BITCOIN is the only currency:** BTC is gone from the wallet, items and dialogue. BTC Shards
  are now Hash Crystals, and the Wrong-Namers shout "$BITCON".
- **Item art:** the 57 items that showed letter placeholders have pixel-art icons.
- **Arrow keys** turn the camera the right way.
- **Saves:** format v6; older saves upgrade.
- **Tests:** 165.

## 0.5.0 — The Way Out, new mechanics and a Higgsfield cast (2026-10-28)

- **Story:** the Treasury has been sealed since the Lockdown, and every quest now builds toward
  getting out. The finale, **The Way Out** (Morelight), has you install the parts, fuel the old
  Teleport Chamber and step through to a new zone, The World Out There.
- **Four skill quests:** Server Meltdown (Sysadmin), Gala Night (Party Planner), Hostile
  Takeover (Fixer) and Press Conference (Spin Doctor, with a new Reporter).
- **Dialogue choices:** OSRS "Select an Option" menus (keys 1–5), with quizzes, branching rewards
  and NPCs who remember what you chose.
- **Use X → Y:** use items on objects and NPCs ("Nothing interesting happens." otherwise).
- **Quest-only enemies and drops,** **teleport tickets** and reusable quest teleports with
  cooldowns.
- **~60 items:** boost drinks (combat, skilling, run energy), tier-4 tools, four skilling
  outfits with XP bonuses and a set bonus, neck/hands/feet gear in new slots, three weapons.
- **Out of ammo** you bash with your gun instead of switching to the gavel.
- **Characters:** the whole cast (President, NPCs, enemies, Sprotos) is now low-poly 3D models
  made with Higgsfield (concept, then Tripo image-to-3D, then the Meshy auto-rig). They use the
  same procedural walks, swings and poses as before, hold their gear, and show worn armor.
- **President Obama:** the President is a satirical caricature, with a parody notice at the start
  and in Settings.
- **Saves:** format v5 (quest choices, new slots); older saves upgrade.
- **Tests:** 164.

## 0.4.0 — 3D characters, Morelight, quests and an OSRS feel pass (2026-10-28)

- **3D everything:** all characters and props are low-poly models built in code, styled like the
  old sprites (which now serve as UI art). Nothing pokes through walls when the camera turns;
  dropped items lie flat.
- **Animation:** walk and run cycles, weapon stances, melee swings, gun recoil with muzzle flash,
  monster lunges, flinches, death falls, and skilling loops (pick swings, hammering, gestures).
- **Gear shows:** your weapon is in your hand (your tool while skilling); helmets, vests, plates
  and greaves change your model.
- **Morelight**, your Chief of Staff, opens the tutorial and guides it step by step, then gives
  the main quests: **Sludge Duty**, **Name Calling** and **Motion Denied** (one per Trenches boss).
- **Dialogue:** every NPC rewritten, with your character's replies, lines that change with quest
  progress, and OSRS-style **chat heads**.
- **Quest list:** quest points, red/yellow/green names, and a journal per quest.
- **Training yard:** Spam Bots and Comment Trolls join the Sludgelings; a Comment Troll step.
- **OSRS feel:** clicks act on press; `(level-N)` tags colored by your level; top-left hover
  text; F-key tabs; attack clicks move on the same tick; direct-step enemy chasing with
  safespots, leashes, give-ups and regen; single-way combat; Auto Retaliate (also while
  skilling); 3-tick food delay; a death fall before respawn; projectiles with hits on arrival;
  merged XP drops with icons; Terminal Value on left-click; Withdraw-All-but-1; minimap zoom and
  instant flag; skilling start messages; NPCs wander to a spot.
- **Fixes:** a dismissed Sproto made another enemy unclickable; lost clicks on tab buttons;
  ranged attackers stuck on their target's tile; bank withdraws hitting a shifted stack; zone
  changes leaked GPU memory; enemies remembered you across zones.
- **Saves:** format v4 (Auto Retaliate); older saves upgrade.
- **Tests:** 153.

## 0.3.0 — Skill web, combat, tutorial and Higgsfield art (2026-10-28)

- **10 interconnected skills** (owner revision): Shooting, Melee, Defense, Hitpoints, Summoning,
  Mining, Fundraising, Lobbying, Spin, Construction. Gathering skills need tools (picks, donor
  lists, business cards) with three tiers each.
- **Trading Terminal:** 50 items priced in USD (ending in 69), paid in $BITCOIN at the live
  price; sell anything with a value. Hash, scandals, Talking Points, loot all sell.
- **Lobbying** pays $BITCOIN per favor; 1 in 5 favors is blackmail (XP, no pay).
- **Spin** turns raw Scandals into Talking Points (food) at the Press Podium; can fail.
- **Combat:** OSRS-style accuracy/max hit, guns > melee > shields triangle, Accurate / Rapid /
  Longrange and Bash / Block styles, line of sight, auto-retaliate, hitsplats, HP bars, tracers.
  9 guns, 4 melee weapons, 13 armor pieces, common Rounds; the Hash Cannon and Golden Veto Cannon
  fire mined Hash and splash nearby enemies. Death drops your pack where you fell.
- **The Trenches:** 10 enemy types from level 2 to 80 plus three bosses (Sludge Mother with
  adds, Wrong-Namer Chief, Captain Motion) gating barricaded sections. Drops are all useful.
- **Summoning:** five Sprotos (Recruit, Medic, Grunt, Sniper, Heavy) that follow, assist and
  defend, each with a special (Rally, Patch Up, Taunt, Headshot, Suppress).
- **Bunker:** unlocked by the Bunker Down quest; build a Storage Locker, Med Bay, Home Terminal,
  Respawn Bed, Server Farms (passive Hash), Ammo Crate/Armory and a Summoning Circle.
- **Tutorial "Empty Treasury":** 19 quick steps across every skill with tutor NPCs, a yellow
  hint arrow and a Quests tab checklist; hints only, any order.
- **UI:** Equipment tab (gear, stats, styles), Summoning tab, Quests tab, Terminal and build
  windows, Hitpoints and special orbs, skill guides for every skill.
- **Art:** 118 Higgsfield sprites and icons (characters, enemies, Sprotos, props, items).
- **Saves:** format v3; older saves upgrade (Command XP becomes Summoning XP).
- **Tests:** 129.

## 0.2.0 — OSRS interface pass (2026-10-28)

- **Minimap** with compass (top-right): turns with the camera, NPC and ground-item dots, bank and
  mining icons, destination flag, click to walk, compass to face north.
- **Orbs:** Hitpoints orb and XP-counter toggle beside the run orb; total XP counter.
- **Chat:** type anywhere to chat; messages appear in the log and above your head. All / Game /
  Public filter tabs.
- **NPC dialogue box:** one line at a time with "Click to continue" (Space works too).
- **Bank** in the Treasury hall: withdraw/deposit 1/5/10/All, deposit inventory, quantity
  buttons, right-click options. Saved; old saves upgrade automatically (save format v2).
- **Ground items:** drops land on the tile, "Take" picks them up, they despawn after 3 minutes.
- **Inventory:** drag to rearrange; hover tooltips; OSRS-style stack counts (100K / 10M).
- **Wandering NPCs:** The Treasurer strolls the hall; players walk through NPCs.
- **Skill guides:** click a skill to see its level unlocks.
- **Polish:** level-up fireworks; right-click menu lists every entity under the cursor.
- **Tests:** 96 (bank, ground items, NPC wandering, chat, dialogue, save migration added).

## 0.1.0 — Phase 1: core sandbox (2026-10-28)

Playable: walk around The Treasury, mine server racks, level Mining, watch $BITCOIN move, reload
and keep your progress.

- **Engine:** Vite + strict TypeScript + Three.js r186. Low-res nearest-neighbor rendering,
  flat-shaded placeholder art, OSRS-style orbit camera (drag / arrows / wheel, pitch 25–75°,
  zoom 7–24).
- **Simulation (`src/sim`, DOM-free):** 600 ms tick loop driven by intents; A* pathfinding
  (8-way, no corner cutting); walking and running with run energy; seeded RNG stored in the save.
- **World:** The Treasury (40×40) with a lawn, fountain and Gremlin statue, a main hall with the
  RoadMap board, a server room, a vault, and The Treasurer.
- **Mining:** three rack tiers (levels 1/15/30), OSRS XP curve, XP drops, level-up banner,
  racks overheat and respawn.
- **Economy:** $BITCOIN random walk with hopium/boss/dump drift, price floor, 200-point
  history, ticker with sparkline and market cap.
- **UI:** hover tooltips, right-click "Choose Option" menu, chat log, 28-slot inventory, skills
  tab (14 skills), settings (save, reset, controls), run orb.
- **Persistence:** versioned, Zod-validated localStorage saves with a migration hook; autosave
  every 10 ticks and on tab hide/close.
- **Data:** items, objects, NPCs, skills and zones as JSON, validated with Zod plus
  cross-reference checks.
- **Tests:** 72 Vitest tests over the sim (pathfinding, XP, mining, economy, tick, save, content);
  ~96% line coverage of `src/sim`.
