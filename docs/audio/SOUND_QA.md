# Sound QA audit: The People's Bitcoin

Date: 2026-12-14. Worktree `audio-immersive-sound-e95157`, HEAD `d3f0cdc`, sim version hash
`45f424b68f4e75ba`. Paths are relative to the repo root and line numbers are from that commit.
This audit is read-only: nothing in the game was changed to write it. It feeds
`SOUND_ARCHITECTURE.md` (step B) and `SOUND_MAP.md` / `sound_manifest.json` (step C).

---

## 1. Summary

- **The game has 8 synthesised sound effects and nothing else.** No audio files, music, ambience,
  footsteps, UI sounds, creature voices or positional sound exist. The 8 cues are oscillator notes
  in `src/audio/config.ts`, chosen by a pure function (`src/audio/cues.ts`) and played by a
  one-gain Web Audio player (`src/audio/sfx.ts`).
- **Only the local player makes noise.** This was a deliberate decision (DECISIONS.md:940-947), so
  enemies, Sprotos, bosses and other players are silent. Online, the server already sends
  `attack`, `hitsplat` and `death` for everything near the player, which is enough for 3D combat
  sound with no protocol change.
- **Timing is wrong for most combat.** Hit and hurt sounds play when the tick arrives, but the
  visible impact of guns, magic, rocks and explosives is delayed by the projectile's flight (up to
  600 ms + 208 ms). Melee impact lands about 286 ms after the tick. There are no attack (gunshot,
  swing, cast) sounds at all.
- **The engine lacks everything the target spec needs:** buses, a limiter, ducking, variation,
  voice limits, panning, file loading, suspend on hidden tab, and reliable unlock for
  controller-only players.
- **Most gameplay has no structured event.** Buying, eating, equipping, banking, quest steps, boss
  beats and gathering results are either chat text only or not signalled at all. Sound can still
  be driven from the client (state diffs, UI handlers and render hooks) without touching the sim.
- **Hard constraint:** `src/sim`, `src/server`, `src/config`, `src/data` and
  `src/net/protocol.ts` feed the sim version hash. Changing them locks players out of online
  worlds, so every audio file, table and manifest must live in `src/audio/` and
  `src/assets/audio/`. Sim improvements (boss-beat event, AOI kill fix and others) are listed in
  §8 as follow-ups only.
- **Size:** there is no automated size check. The documented cold boot is 30 requests / 2.55 MB.
  The main JS chunk is already 1,018.67 KB (over Vite's 500 KB warning). Audio must add zero bytes
  before the first frame.

---

## 2. What exists

### 2.1 Code

| File | Lines | Role |
|---|---|---|
| `src/audio/config.ts` | 68 | `AUDIO` tunables (`defaultVolume 0.5` :7, `volumeStep 0.1` :9, `minGapMs 70` :11, `storageKey 'peoples-bitcoin.audio'` :13) and `CUES` (:35-68) |
| `src/audio/cues.ts` | 45 | Pure `cuesFor(events: SimEvent[]): CueId[]`, deduped per tick with a `Set` |
| `src/audio/sfx.ts` | 156 | `Sfx` class, `loadAudioSettings` / `saveAudioSettings`, `browserAudioContext()` (falls back to `webkitAudioContext`) |
| `tests/audio.test.ts` | 184 | 9 tests, all passing |

### 2.2 Cues

| Cue | Trigger (`cues.ts`) | Sound |
|---|---|---|
| `hit` | `hitsplat` damage > 0 on a target the local player attacked this tick | square sweep 240→120 Hz, 80 ms |
| `miss` | same, damage 0 | triangle 150→110 Hz, 50 ms |
| `hurt` | `hitsplat` damage > 0 on `'player'` | saw 170→85 Hz, 130 ms |
| `mine` | `xp` with `skillId === 'mining'` (a successful ore only) | short notes |
| `purchase` | `message` kind `game` matching `/^You (buy\|sell) /` (`cues.ts:38`) | coin chime |
| `levelUp` | `levelUp` | fanfare |
| `questComplete` | `questComplete` | jingle, about 0.98 s (longest cue) |
| `death` | `death` of `'player'` (`cues.ts:35`) | descending notes |

Note gains are 0.10-0.22 per note. Waves: square, sawtooth, triangle, sine.

### 2.3 Engine behaviour (`sfx.ts`)

- Graph: per note `OscillatorNode` → `GainNode` → one master `GainNode` → `destination`
  (`sfx.ts:120-136`). No buses, compressor, limiter, filter, panner or buffer.
- Envelope: exponential attack over min(10 ms, dur/4) and exponential release; `osc.stop(end+0.02)`
  (`:128-135`). Clean, click-free one-shots.
- `unlock()` (`:78-92`) creates the context lazily and calls `resume()` if suspended; errors are
  swallowed.
- `play()` (`:105-118`) drops a cue unless the context is `running`, volume > 0 and the same cue
  has not played in the last 70 ms. Returns a boolean.
- `apply()` sets `master.gain.value` directly (`:143`): a hard step, not a ramp. Volume is linear
  (0.5 = −6 dB), with no perceptual curve.
- `AudioLike` (`:46-53`) only declares `currentTime`, `state`, `destination`, `resume`,
  `createOscillator`, `createGain`. A new engine must widen it.

### 2.4 Call sites

| Where | What |
|---|---|
| `src/main.ts:173-177` | `new Sfx(...)`; `pointerdown` and `keydown` capture listeners on `window` call `sfx.unlock()` on every event (never removed) |
| `src/main.ts:178-200` | `SoundControls` adapter; `preview()` unlocks then plays `purchase` (`:196-199`) |
| `src/main.ts:201-206` | `ExchangeSettings` (the brass settings desk, shared by world select and in game) |
| `src/main.ts:654-680` | `buildSettingsPanel` (Settings side tab, F10) |
| `src/main.ts:1038` | `for (const cue of cuesFor(events)) sfx.play(cue);`, first line of `handleEvents` |
| `src/main.ts:1211-1213` | `eventsToShow(ticks, state.tick)` (`src/game/backlog.ts:20`): after a hidden tab only the newest tick's transient events play, so there is no burst on return |

### 2.5 Settings UI

- `src/ui/settings.ts:5-15` `SoundControls`: one volume and one mute, nothing per bus.
- `settings.ts:18-52` `buildSoundRow`: three `stone-btn` buttons ("Sound: 50%" mute toggle,
  "Vol −", "Vol +"). No slider, on purpose, so a controller can use it (DECISIONS.md:948).
- `src/ui/exchangeDesk.ts:69-99, 127-148`: brass "Sound · On/Off" button (`aria-pressed`) and a
  Volume stepper. It listens to `controls.onChange` only, so a volume change made in the side tab
  while the desk is open does not repaint (minor).
- `src/ui/pausemenu.ts` and `src/ui/menuOptions.ts` have no sound controls.
- Every button press calls `preview()`, which plays the **coin chime**.

### 2.6 Tests

`tests/audio.test.ts` (fake context helper `fakeContext` at :16-48, `memoryStore` at :7-13):

| Lines | Asserts |
|---|---|
| :53-58 | hit / miss / hurt mapping |
| :60-70 | **other players (`p:someone`) and the Sproto make no sound** |
| :72-85 | an exact ordered cue list for a mixed tick |
| :87-96 | every cue: gain ≤ 0.25, end ≤ 1.2 s, freq > 20 Hz |
| :100-122 | silent before unlock; suspended context resumed once |
| :124-139 | 70 ms same-cue gap (injected clock) |
| :141-161 | default volume 0.5, mute, clamping, persistence; **`loadAudioSettings` must equal exactly `{volume, muted}`** (:160) |
| :163-183 | no Web Audio, throwing storage and bad JSON fall back quietly |

`tests/backlog.test.ts` covers `eventsToShow`. Vitest runs in a Node environment (no
`AudioContext`, `window`, `fetch` of local files or `localStorage`). Coverage only includes
`src/sim`, `src/server` and `src/net`.

### 2.7 Audio files

**None.** No `*.ogg, *.mp3, *.wav, *.m4a, *.opus, *.webm, *.flac, *.aac` exist outside
`node_modules` and `.git` (README.md:74-75 agrees). So there was nothing to measure with
`process-audio.mjs --check`. Its targets, for reference: SFX mono, peak −1 dBFS (UI −3), Opus 64k +
AAC 96k; music −16 LUFS, −1.5 dBTP, stereo, Opus 96k + AAC 128k; ambience −24 LUFS, −3 dBTP,
80k / 96k.

---

## 3. What is broken or weak

### 3.1 Timing bugs

| # | Problem | Where | Fix direction |
|---|---|---|---|
| T1 | Ranged, magic, rock and explosive hit/hurt/death sounds play **before** the projectile lands. The visual hitsplat is delayed by flight time (up to `RENDER.projectileMaxMs` 600 ms, `balance.ts:406-408`; rocks add `THROW_RELEASE_MS` ≈ 208 ms) | sound at `main.ts:1038`; visual delay at `main.ts:1064-1068, 1083-1086, 1114-1115` | Play impacts from `Tracers.fire(..., { onArrive })` (`src/render/effects.ts:110,139,170`, exists but unused) or schedule at `now + flight` |
| T2 | Melee impact sound plays ~286 ms **before** the swing lands (strike at k = 0.55 of `ATTACK_MS` 520) | `src/render/animate.ts:38, 461-479` | Schedule impact at +286 ms (blob lunges +260 ms, unarmed jab +156 ms) |
| T3 | No attack launch sound (gunshot, swing, cast, throw) for anyone | `attack` events ignored by `cues.ts` | Play at `attackAt` (muzzle flash, `animate.ts:85-87, 440-448`) |
| T4 | Mining sound follows the sim's success roll (every 3 ticks = 1.8 s, with a chance), while the pick strikes every ~909 ms (`(t*1.1)%1` crossing 0.78, `animate.ts:398-412`). Never in sync; silent on failed attempts | `cues.ts` `mine` on `xp` | Strike sound on the animation, separate "got ore" layer on `xp` |
| T5 | Splash hitsplats from the Hash Cannon / Golden Veto use their own `splashDelay`; any new impact sound must use the same delay | `main.ts:1103-1110` | Same as T1 |

### 3.2 Mapping bugs and brittle triggers

- **Text-matched cue.** `purchase` depends on the English chat text in `src/sim/terminal.ts:76,128`.
  A copy edit silences it. Many proposed sounds would have the same weakness (boss beats, quest
  start/step, errors, eat/drink): prefer state diffs and event kinds, and keep any remaining
  text matches in one tested allow-list.
- **Sell plays the buy chime** (`cues.ts:38`). Split into `shop_buy` / `shop_sell`.
- **The volume preview plays the coin chime** (`main.ts:198`). Use a neutral UI tick.
- **`teleport` is emitted** (`src/sim/teleport.ts:45`) but nothing handles it: no case in
  `main.ts` `handleEvents` and none in `cues.ts`. The "sparkle" in its doc comment
  (`state.ts:466`) does not exist.
- **Enemy misses on the player are silent** (`hitsplat` 0 on `'player'` maps to nothing).
- **Verse exchange, quest Ticket rewards and bank actions** do not trigger `purchase`
  (`onlineExchange.ts:68` uses `chat.add`, not a SimEvent; `ledger.ts:112`).
- **Clipping risk:** the worst-case same-tick stack (hit + hurt + mine + levelUp + questComplete +
  purchase) sums above 1.0 at full volume with no limiter.

### 3.3 Engine gaps against the target spec

| Feature | Today |
|---|---|
| Buses (music / ambience / sfx / ui / voice) | One master gain; settings store only `{volume, muted}` |
| Master limiter / compressor | None |
| Ducking | None |
| Variation (round-robin, pitch and gain jitter) | None; every cue is bit-identical |
| 3D positional (`PannerNode`, listener on camera) | None; everything is centred mono. Positions exist: `view.entities.positionOf(id)` (`src/render/entities.ts:197-205`), `playerPosition` (:81), camera `cam.camera` |
| Voice limits, priority, stealing | None, only 1 per cue per tick and a 70 ms gap |
| File loading, decoding, caching, scopes | None |
| Smooth volume changes | Hard step on `gain.value` (zipper/click risk) |
| Music director, ambience beds | None. TODO.md:169,173: "music is still open" |

### 3.4 Lifecycle and unlock

- **No `visibilitychange` handling for audio.** `main.ts:1171-1173` only checkpoints the save;
  `pagehide` / `pageshow` (`:1162-1170`) ignore audio. The context is never suspended, resumed or
  closed. Harmless for one-shots, but music and ambience loops would keep playing in a background
  tab.
- **Controller-only unlock probably fails.** `src/input/gamepad.ts:417,552-563` synthesises
  pointer and mouse events. They reach the capture listener, but synthetic events are not user
  activation, so `resume()` is normally refused in Chrome and Safari. A player who only uses a
  controller may never hear sound. Needs a browser check, an unlock attempt on real gamepad
  input, and a "press to enable sound" hint while suspended.
- **iOS:** the `interrupted` state is not handled (`play()` only checks `=== 'running'`), and
  `navigator.audioSession.type` is not set, so the ringer switch mutes Web Audio.
- `pauseClock.hold()` (offline settings desk, `main.ts:684-686`) freezes ticks; nothing ducks
  sound there.
- `WorldSelect` is not given `sfx`, although `sfx` exists before `chooseOnline` (`main.ts:209`).

### 3.5 Online: other players and the AOI kill bug

- Other players, their Sprotos and enemies fighting them are silent by design (`cues.ts`,
  DECISIONS.md:944). `tests/audio.test.ts:60-70` locks that in.
- Other players' skilling, level-ups, teleports and boss telegraphs are not on the wire at all
  (only `attack`, `hitsplat`, `death` are area events, `src/server/aoi.ts:303`). Their footsteps
  can be derived from per-tick steps (`RemoteActor.steps`, `replica.ts:25-43,183-200`) and their
  weapon from `look` (`head|body|legs|weapon`, `protocol.ts:178`).
- **Server bug (sim side, do not fix here):** bystanders never get the killing-blow `hitsplat` or
  `death` of an enemy someone else killed. `aoi.ts:153` skips enemies with `respawnAt !== null`;
  `host.ts:1324-1340` (idle path) drops the enemy from `lastSent` before filtering area events, and
  `host.ts:1366-1375` (busy path) builds `seen` from `visible`. `eventEntities` names only the
  target for these two events (`aoi.ts:310-315`). Result: other players' kills just vanish (no
  fall, no sludge poof, no sound).
- Boss `flee`, `shout` and `sludge` state is not replicated; online those beats are only visible
  as chat messages.

---

## 4. What is missing

Priority: **P1** = players notice its absence (OSRS has it, or it confirms money or progress);
**P2** = polish and immersion; **P3** = optional or risky (could be noisy).

### 4.1 UI

| Area | Missing sounds | Best hook | Pri |
|---|---|---|---|
| Buttons and menus | button, open/close, back, page | `brassButton` `src/ui/exchangeDesk.ts:6-13` (pause menu, world select, settings desk); `OverlayStack.open/close` `src/ui/overlay.ts:32,45`; Esc/pad B `overlay.ts:69` | P1 |
| Side tabs | stone click | `SidePanel.select` `src/ui/sidepanel.ts:96-106`, after the early return at :100 | P1 |
| Context menu | small open, pick | `ContextMenu.open` / row press `src/ui/contextmenu.ts:33,39-43` | P2 |
| Settings | toggle on/off, volume tick (replace coin chime) | `exchangeDesk.ts:71-85`, `settings.ts:35-47`, `main.ts:196-199` | P1 (fix) |
| World select / join | confirm, join error, world-enter stinger | `worldselect.ts:76-116`, `online.ts:161-168` | P1 |
| Disconnect / kicked | descending tone | `showKick` `main.ts:1497-1513` | P1 |
| Dialogue | open, next line, options, choose, close, NPC voice blips | `DialogueBox` `src/ui/dialogue.ts:83-139`; key built in `currentDialogue` `main.ts:981-997` | P1 (voice P2) |
| Chat | PM received (P1), PM sent, quick chat, friend login/logout | `showChat` `main.ts:1460-1477`; `src/ui/quickchat.ts`; `src/ui/chat.ts:87-98` | P1/P2 |
| Trade (online) | request received, window open, other side modified (scam warning), accepted, complete, declined | `main.ts:572-576, 1472-1474`; `src/ui/trade.ts:31-76` | P1 |
| Errors | "I can't reach that!", inventory/bank full, level requirement, generic refusal | chat `kind: 'game'` messages; allow-list (§5.4) | P1 |
| HUD | low-HP alarm, wallet gain, run toggle, special orb | `LowHpWatch` `src/game/hudFeedback.ts:73-84` → `main.ts:1218-1222`; `hud.ts:73-100` | P1/P2 |
| Gamepad focus | tiny tick, rate-limited | `GamepadInput.setFocus` `src/input/gamepad.ts:514-520` | P2 |
| Hover tooltips | none (OSRS is silent; would be noisy) | — | — |

### 4.2 Economy

| Missing | Hook | Pri |
|---|---|---|
| Bank open / close | interface diff in `crumbTick` (`main.ts:1023-1030`); `BankWindow` `src/ui/bank.ts:146-157` | P1 |
| Deposit, deposit-all, withdraw | bank / inventory state diff (sim `bank.ts:27,70,93` is silent on success) | P1 |
| Terminal (shop) open / close | interface diff; `TerminalWindow` `src/ui/terminal.ts:188-202` | P1 |
| Buy (exists as `purchase`), **sell** (separate) | `terminal.ts:76,128` messages, or wallet/inventory diff | P1 |
| Not enough Tickets (distinct "denied" buzz) | `ledger.ts:87-89`; online `terminal.ts:161-171` | P1 |
| Verse exchange complete / failed | `src/game/onlineExchange.ts:43-78` | P1 |
| Quest Ticket reward, wallet gain | `questEarn` event / `hud.ts:84-100` wallet diff | P2 |
| Price ticker, order book | **do not exist** (no GE, Hopium never drawn); no hook | — |

### 4.3 Inventory and equipment

| Missing | Hook | Pri |
|---|---|---|
| Drag lift / drop to swap | `src/ui/inventory.ts:113-134` | P1 |
| Drop item (thud) | inventory diff or ground-item mesh creation `entities.ts:319-345` (sim `ground.ts:76-92` silent) | P1 |
| Pick up ground item | inventory diff (sim `ground.ts:125-146` silent on success) | P1 |
| Eat (crunch / "blah"), drink (gulp, can pop) | message from `equipment.ts:114-131`, `boosts.ts:17-46`, or inventory diff | P1 |
| Boost wears off | `boosts.ts:48-56` | P3 |
| Equip weapon / armour by slot, unequip | equipment diff (sim `equipment.ts:58-111` silent) | P1 |
| Equip or unequip refused | `equipment.ts:68-71, 106-108` | P1 |
| Use item on object / NPC | `uses.ts:39`; failures `uses.ts:32,35`, `tick.ts:209` | P2 |
| Out of ammo (dry-fire click) | `combat.ts:185-202` warning | P1 |

### 4.4 Skilling

| Skill | What exists | Missing |
|---|---|---|
| Mining (racks) | `mine` on success only | pick strike synced to the swing (3-4 variants, ±6 % pitch, ±1.5 dB, −6 to −9 dB vs combat), "got ore" layer, rare-find chime (`gathering.ts:98-106`), rack overheat hiss on depletion, spin-up on respawn |
| Fundraising (donor tables) | nothing | gesture-loop chatter bed, success murmur/gasp, table-empties sound |
| Lobbying (lobbyists) | nothing | gesture-loop bed, cash/handshake on paid success, camera shutter + "uh-oh" on the 20 % unpaid blackmail warning (`gathering.ts:84`) |
| Spin (podium) | nothing | mic tap per attempt, success sting, mic feedback / "boo" on failure (`gathering.ts:180-186`) |
| Construction | nothing (only a hammer animation) | hammer hits synced to the hammer anim (every ~556 ms for 1400 ms), completion thunk; bunker stations (heal chime, bed creak, circle hum, collect clink, `bunker.ts:108-157`) |
| Summoning | nothing | summon poof/whistle, dismiss, tour-ends salute, five specials (rally, heal, taunt, headshot, suppress, `sprotos.ts:153-196`) |
| Shooting / Melee / Defense / Hitpoints | — | covered by combat (§4.5); XP drops stay silent (OSRS) |

### 4.5 Combat by style

Weapon speeds in ticks: gavels 4, veto hammer / mace 5, pistol 4, shotgun 5, SMG 3, cannon 6,
rifle 5, gremlin 4, **minigun 1** (needs a rapid or looping variant), golden veto 6, railgun 6,
staffs 4.

| Style | Missing launch sound | Missing impact sound |
|---|---|---|
| `melee` (gavels, mace, briefcase, gun-butt bash when out of ammo) | whoosh at ~182 ms | thunk at ~286 ms; block clank on 0 |
| `gun` (pistol, confetti shotgun, SMG, treasury rifle, gremlin blaster, minigun, railgun, ballot blaster) | per-weapon gunshot at t = 0 | flesh/slime splat on arrival; ricochet/whiff on 0 |
| `explosive` (Hash Cannon, Golden Veto) | launch thump + shell whistle | explosion on arrival (`main.ts:1103-1110`) |
| `magic` (staffs, COOM ammo) | cast shimmer | sparkle impact on arrival (`main.ts:1089-1096`) |
| `rock` (Sproto Champion) | throw at ~208 ms | rock thud on arrival |
| Player hurt / block | "oof" exists as `hurt`; heavy variant for ≥ 20 % max HP | armour clank for 0 damage |
| Deaths | player death exists | enemy "poof into sludge" splat at death time + body thud at +450 ms (`animate.ts:589-600`), Sproto KO poof |
| Weapon resisted by a boss | — | dull "tink" (`weakness.ts:32-37`) |
| Loot | — | coin jingle ("You loot N Tickets.", `combat.ts:419`), item thuds, rare-drop stinger (not flagged anywhere, `combat.ts:432-443`) |

The weapon id is not in the `attack` event: locally read `state.player.equipment.weapon`; for
other players read `look.split('|')[3]`.

### 4.6 Creatures

All silent. Proposed vocal families (states: idle, aggro, attack, hurt, death; 2-3 variants each;
cartoon, no real voices, no gore):

| Family | Members |
|---|---|
| SLUDGE | Sludgeling (small), Sludge Brute (low), Sludge Mother (very low, layered) |
| ROBOT | Spam Bot, Rogue Process |
| GOBLIN | Comment Troll, Paper-Hands |
| SHOUTER | Wrong-Namer Heckler (+ Pundit, Wrong-Namer Chief boss layers) |
| PUPPET | Sockpuppet |
| WRAITH | FUD Wraith (floats: no footsteps, whoosh loop) |
| BEAR | Bear Raider, The Grizz |
| THUG | Rug Puller, Party Crasher |
| GOLEM | Dump Golem, Lockdown Warden |
| PHONE | Margin Caller |
| WIZARD | Dueling Apprentice, Battlemage, The Rugmancer |
| BUREAU / GREY | Inspector Greysuit, Corporate Raider, The Extractor (and the Mr. Grey NPCs' voice) |
| DUMMY | Sergeant Sandbag (sandbag thump, no voice) |

Idle has no event: use a client timer over `zone.enemies` (alive = `respawnAt === null`,
`target === null`) within about 10 tiles. Online zones hold up to 100 players, so a creature voice
cap (about 6) is required. Enemy respawn has no event; hook the "Respawned" branch in
`entities.ts:412-425`.

### 4.7 Bosses

No boss has any sound, music or tension layer. Per-boss needs are in §6.5-6.6.

### 4.8 World emitters

None. About 15 looping emitter families would cover every zone: `rack_hum` (3 pitches + overheated
layer), `water_lap`, `fountain`, `cauldron_bubble`, `crystal_hum`, `incubator_hum`, `chamber_hum`
(4 intensities), `crowd_party`, `crowd_deals`, `flag_flap`, `tree_rustle`, `camera_onair`,
`terminal_beeps`, `wind_gap`, plus bunker build layers. Placements are in §6.3.

### 4.9 Ambience

None. There is also **no day/night, no weather and one sky for every zone**
(`src/render/scene.ts`, sky `#8cc4e8`, same fog everywhere, the Bunker included), so ambience and
reverb must carry "indoors" vs "outdoors". Proposed beds per zone and region are in §6.2.

### 4.10 Music

None. Needed: title/menu theme, 7 zone loops (calm, OSRS-like, MIDI-ish), a light combat layer,
signature boss themes with base and intense layers, shared boss-family themes, victory and defeat.
Crossfade on `zoneChanged` (2-3 s), region stems with about 1 s crossfade, duck under dialogue and
stingers. No real songs, anthems or recognisable melodies.

### 4.11 Stingers

None. Candidates: world enter, level up (exists as synth; milestone variants at 10/50/99), quest
start, quest step, quest complete (exists as synth), boss intro (on the aggro bark), boss phase
(hurt bark at 50 %), boss defeated / barricade open, player death (exists as synth), the escape to
The World Out There (the game's biggest story beat), "NOBODY LEAVES" gate slam, rare drop, low
HP, teleport out / in, zone enter (first visit).

---

## 5. Every event the code emits

### 5.1 How events reach the client

- **Offline:** `LocalDriver.advance` (`src/game/driver.ts:44-64`) → `runTick` (`src/sim/tick.ts:58`)
  → `runWorldTick` (`tick.ts:71-122`), one `SimEvent[]` per tick → `eventsToShow`
  (`main.ts:1212`) → `handleEvents` (`main.ts:1032`).
- **Online:** the server runs `runWorldTick` for everyone (`src/server/host.ts:1202`). `broadcastTick`
  (`host.ts:1260+`) sends each player all their **own** events (minus `zoneChanged`, which the
  replica re-creates at `replica.ts:85`) plus **area events** (`attack`, `hitsplat`, `death`) from
  other players' lists when any involved entity is within `NET.aoiRadius` 15 tiles (Chebyshev,
  `balance.ts:283`). Client: `OnlineDriver.advance` (`src/game/onlineDriver.ts:100-118`) →
  `Replica.applySnapshot/applyDelta` (`replica.ts:78-111`, ids mapped back to `'player'` /
  `'sproto'` at :70-75 and `mapEvents` :222-238) → the same `handleEvents`.
- Enemy attacks on a player are pushed into that player's own list (`enemies.ts:128-137`), so the
  victim always gets them.

Entity ids (`state.ts:482-500`): local player `'player'`, local Sproto `'sproto'`; other players
`p:<pid>`, their Sprotos `s:<pid>`; enemies `e<i>` (private quest copies `e<i>@<pid>`), NPCs `n<i>`,
objects `o<i>`, ground items `g<i>`.

### 5.2 SimEvent union (`src/sim/state.ts:458-474`)

| Event | Fields | Emitter (file:line) | Client handler today | Who sees it online |
|---|---|---|---|---|
| `message` | `kind` (`game`, `npc`, `public`, `levelup`, `warning`, `quest`), `text`, `speaker?` | many (§5.3) | chat; `purchase` regex | self only (public chat goes via `OP.CHAT_OUT`) |
| `xp` | `skillId`, `amount` | `xp.ts:48` (callers: gathering, spin, combat, defense-on-hit, summon, Sproto damage, build, uses) | XP drop; `mine` cue; `playWork` hammer (`main.ts:1044-1047`) | self only |
| `levelUp` | `skillId`, `level` | `xp.ts:53` | `levelUp` cue; fireworks `main.ts:1059-1063` | self only |
| `hitsplat` | `targetId`, `damage` (0 = miss/block) | player hits `combat.ts:296` (splash `:239-252`); Sproto `sprotos.ts:280`; enemy on player `enemies.ts:295`; enemy on Sproto `enemies.ts:269`; sludge `bossMechanics.ts:87` | `hit`/`miss`/`hurt`; visual `main.ts:1064-1068` | self + nearby (except killing blows, §3.5) |
| `attack` | `attackerId`, `targetId`, `style` (`melee`, `gun`, `explosive`, `magic`, `rock`) | player `combat.ts:222`; enemy `enemies.ts:256-261`; Sproto `sprotos.ts:268-273` | tracers / anims `main.ts:1070-1113`; **no sound** | self + nearby |
| `death` | `entityId` | enemy `combat.ts:309`; player `zones.ts:146`; Sproto KO `enemies.ts:271` | `death` cue (player only); fall + sludge burst `main.ts:1114-1128` | self + nearby (except bystanders of a kill, §3.5) |
| `zoneChanged` | `zoneId` | `zones.ts:51` (portal :96, teleport landing `teleport.ts:58`, respawn `zones.ts:189`); replica `replica.ts:85` | rebuild `ZoneView` `main.ts:1131` | self |
| `teleport` | — | `teleport.ts:45` | **none** | self only |
| `autosave` | — | `tick.ts:117` | save | self |
| `telegraph` | `kind: 'sludge'`, `tiles`, `landsAtTick` | `bossMechanics.ts:104-109` | tile marks `main.ts:1048-1057` | self (the boss's target) |
| `questComplete` | `questId`, `tick` | `quests.ts:90` | `questComplete` cue | self |
| `questEarn` | `name`, `amount` | `ledger.ts:121` | hub reward; **no sound** | self |

Attack style rules: player style comes from the weapon (`equipment.ts:180-200`; out of ammo
becomes `melee`). Enemies: `melee` if range ≤ 1, else `magic` if `def.magic`, else `gun`. Sprotos:
`rock` for the Champion, `melee` if range ≤ 1, else `gun` (`sprotos.ts:286-307`). Only players and
Sprotos produce `explosive` and `rock`.

### 5.3 Actions signalled only by a chat `message`

These work offline and online (the message is in the player's own list) but need text matching
or a client state diff until the sim gets typed events.

| Action | Emitter | Signal |
|---|---|---|
| Gather start | `gathering.ts:64-66` | `skill.startMessage` |
| Gather success (Mining / Fundraising / Lobbying) | `gathering.ts:79-96` | message + `xp` |
| Lobbying unpaid (blackmail) | `gathering.ts:84` | `kind: 'warning'` |
| Rare find | `gathering.ts:98-106` | `kind: 'levelup'` |
| Spin success / failure | `gathering.ts:186` / `:180` | "You spin it into X." / "The story blows up in your face." |
| Build | `bunker.ts:96` (refused :89) | "You build the X." + `xp` |
| Bunker stations | `bunker.ts:108-157` | messages |
| Eat | `equipment.ts:114-131` | "You recite the Soundbite. (+4 HP)" |
| Drink / boost ends | `boosts.ts:17-46` / `:48-56` | verb from `def.drink.verb` |
| Out of ammo | `combat.ts:185-202` | `warning` |
| Boss resists weapon | `weakness.ts:32-37` | resist bark + warning |
| Loot Tickets | `combat.ts:419` | "You loot N Tickets." |
| Inventory full, item at feet | `ground.ts:118-122` | warning |
| Summon / special / Sproto heals / tour ends | `sprotos.ts:136, 153-196, 218-226, 203-211` | messages |
| Player respawn | `zones.ts:151-190` | "The Secret Service drags you back to safety."; `player.dyingUntil` → null |
| Barricade pass | `zones.ts:104-132` | "You squeeze through the barricade." |
| Locked portal / gate | `zones.ts:89-95, 110-117` | `lockedMessage` |
| Buy / sell | `terminal.ts:76,128` | regex today |
| Not enough Tickets | `ledger.ts:88` | "Not enough Tickets." |
| Teleport fizzle / recharging | `teleport.ts:26,33` | messages |
| Quest started / step done | `quests.ts:52` / `:75` | `kind: 'quest'`, "Quest started: …" / "Done: …" |
| Quest Ticket reward | `ledger.ts:110-113,126-129` | "You receive N Tickets." |
| Boss mechanics | `bossMechanics.ts:65-230`; adds `enemies.ts:142-163` | npc lines and warnings (§6.6) |
| Enemy barks (aggro, hurt, defeat, resist) | `barks.ts:12-25` | `kind: 'npc'`, `speaker` = name, **no entity id**; also sets `enemy.overhead` (use that to find the position) |
| Errors | `tick.ts:154` ("Someone else is fighting that."), `:209,393` ("Nothing interesting happens."), `:324` ("I can't reach that!"), `bank.ts:47,113`, `equipment.ts:68-71,106-108`, `terminal.ts:62-64`, `saleHold.ts:13` | `kind: 'game'` |

### 5.4 Actions with no signal (client state diff or render hook needed)

| Action | Sim location | Client-side hook |
|---|---|---|
| Gather attempt (incl. failures) | `gathering.ts:71-74` | animation strike (§5.6) |
| Node depleted / respawned | `gathering.ts:115-118`; `tick.ts:450-452` | model swap in `entities.ts:302-317`; online `delta.obj` (`replica.ts:117-122`) |
| Equip / unequip | `equipment.ts:58-111` | equipment diff |
| Bank deposit / withdraw | `bank.ts:27,70,93` | bank / inventory diff |
| Drop item | `ground.ts:76-92` | inventory diff or ground mesh created (`entities.ts:319-345`) |
| Pick up ground item | `ground.ts:125-146`; scenery Take `tick.ts:402-416` | inventory diff |
| Interface open / close (bank, terminal, exchange, build) | `tick.ts:364-384` sets `player.interface` | `crumbTick` diff `main.ts:1023-1030` |
| Dialogue line | `player.dialogue` (`tick.ts:336-341, 497-503`) | `DialogueBox.update` key change |
| Dismiss Sproto | `sprotos.ts:149` | Sproto disappears |
| Run auto-stops at 0 energy | `tick.ts:296-298` | run flag diff |
| Enemy respawn, regen, wander | `enemies.ts:92-101` | entity view creation `entities.ts:412-425` |
| Sludge lands and misses | none (land time = `landsAtTick`) | schedule from the `telegraph` event |
| Teleport arrival (any actor) | `teleport.ts:53-59` | `Glide.place` snap (`stepping.ts:53-58`) or `drive()` reset at ≥ 2.5 tiles (`entities.ts:478-483`) |
| Low HP | — | `LowHpWatch.check` `main.ts:1218` |
| Random events | **none exist** | n/a |

### 5.5 UI hooks (summary)

| Hook | File:line | Covers |
|---|---|---|
| `brassButton` | `src/ui/exchangeDesk.ts:6-13` | every pause-menu, world-select and settings-desk button |
| `OverlayStack.open/close`, Esc pop | `src/ui/overlay.ts:32,45,69` | every full-screen menu |
| `SidePanel.select` | `src/ui/sidepanel.ts:96-106` | side tabs (click, F-keys `main.ts:835-838`, LB/RB) |
| `ContextMenu.open`, row press | `src/ui/contextmenu.ts:33-55` | right-click menus in world, inventory, bank, terminal, equipment |
| `standardButtons`, `fullscreenButton` | `src/ui/menuOptions.ts:45`, `src/ui/fullscreen.ts:61` | menu options, fullscreen toggle |
| Inventory | `src/ui/inventory.ts:78-190` | use, drag, drop, eat, equip, deposit |
| Bank / Terminal / Exchange / Build windows | `src/ui/bank.ts:146-157`, `src/ui/terminal.ts:188-202`, `src/ui/exchange.ts:43-60`, `src/ui/build.ts:32-85` | open / close / tabs / quantity |
| Dialogue | `src/ui/dialogue.ts:83-139` | open, next, options, choose, close, voice blips |
| Chat, PMs, trade, friends | `showChat` `main.ts:1460-1477`; `src/ui/chat.ts`, `quickchat.ts`, `friends.ts`, `trade.ts` | online social |
| HUD | `src/ui/hud.ts:60-164` | XP orb, run orb, special orb, wallet, banner, HP pulse |
| Controls screen | `src/ui/controlsScreen.ts:115-231` | rebind listen / success / conflict |
| Gamepad focus | `src/input/gamepad.ts:507-520` | focus ring moves |
| World select / join | `src/ui/worldselect.ts:76-213`, `src/game/online.ts:161-168` | pick, join, error |
| Kick / tab lock / crash | `main.ts:244-257, 1497-1513`; `src/ui/crashpanel.ts:44` | warnings and errors |

A module-level `uiSound(id)` set up once in `main.ts` avoids threading `sfx` through every UI
constructor.

### 5.6 Animation and render hooks

All actors are posed procedurally each frame by `EntityRenderer.drive()` → `poseActor()`
(`src/render/entities.ts:466-522`, `src/render/animate.ts:84-106`). There is **no
`AnimationMixer` and no clip events** (`rigged.ts` copies proxy joints to bones), so sync points
must be computed from the same phase and time inputs, ideally by a small render-side event emitter
inside `drive()`.

| Moment | How to detect | Timing |
|---|---|---|
| Footstep (legged) | `view.phase` crosses π/2 (left heel) or 3π/2 (right heel) mod 2π (`gait.ts:258,346`); or `actor.supportFoot` flips (`animate.ts:332`) | walk 1 step per 600 ms, run 2 per tick; running = `steps.length > 2` (`entities.ts:510-512`) |
| Hop / blob landing | `sin(phase) = 0` (`animate.ts:568-573`) | per π of phase |
| Floaters (wraiths) | `motion: 'float'` | no steps |
| Footstep surface | `content.zones.get(zoneId).legend[zone.tiles[y][x]]`, `x = floor(pos.x)`, `y = floor(pos.z)` | 7 walkable surfaces: grass, path, floor, carpet, mud, duckboard, concrete |
| Gun / magic / explosive fire | `playAttack()` sets `attackAt` (`entities.ts:162-171`) | t = 0 (flash 80 ms) |
| Melee swing / impact | `animate.ts:461-479` | whoosh ~182 ms, impact ~286 ms (`ATTACK_MS` 520) |
| Unarmed jab | `animate.ts:449-457` | ~156 ms |
| Rock throw release | `animate.ts:44-46, 481-501` | ~208 ms |
| Blob / wraith lunge | `animate.ts:575-580` | ~260 ms |
| Projectile arrival | `Tracers.fire()` returns flight ms; `onArrive` callback (`effects.ts:134-172`) | flight ms |
| Hit flinch | `entities.markHit(id, now + delay)` (`main.ts:1064-1068`) | `HIT_MS` 320 |
| Death fall | `markDeath` (`entities.ts:181-185`), `fall()` `animate.ts:589-600` | thud at 450 ms, sink 650-1100 ms (`DEATH_MS` 1100); sludge burst `main.ts:1121-1128` |
| Mining strike (`'swing'`) | `u = (t*1.1) % 1` crosses 0.78 (`animate.ts:396-412`) | every ~909 ms |
| Construction hammer (`'hammer'`) | `frac(t*1.8)` crosses 0.75 | every ~556 ms for 1400 ms |
| Fundraising / Lobbying / Spin / NPC talk (`'gesture'`) | `EntityRenderer.workOf()` (`entities.ts:525-538`), local player only | continuous: loop a bed while active |
| Level-up fireworks, explosion / magic / rock bursts | `main.ts:1059-1063, 1089-1110` | at `now + ms` |
| Telegraph marks | `view.marks.mark(...)` `main.ts:1048-1057` (`TileMarks` pulse faster near landing, `effects.ts:208+`) | land at `(landsAtTick − tick) × 600 ms` |
| Teleport arrival snap | `Glide.place` (`stepping.ts:53-58`), `drive()` reset ≥ 2.5 tiles (`entities.ts:478-483`) | works for other players too |

Positions for 3D sound: `view.entities.positionOf(id)` (interpolated feet, for player, Sproto,
enemies, NPCs, other players and Sprotos, objects and ground items), `entityCenter` (:212) for
object footprints, `heightOf` (:207), `projectileOrigin(id, style)` (:173). 1 world unit = 1 tile;
x = tile x + 0.5, z = tile y + 0.5. Dying enemies stay positioned for 1100 ms after removal.

---

## 6. Zones, regions and bosses

### 6.1 Zones (`src/data/zones.json`, 7 zones)

| Zone id | Name | Size | Line | Main terrain | Indoors? | Music mood (proposal) |
|---|---|---|---|---|---|---|
| `zone_treasury` | The Treasury | 56×52 | :76 | grass, floor, carpet, path, small pond | mixed (main hall) | pompous civic march on cheap synth |
| `zone_trenches` | The Trenches | 40×124 | :787 | mud, duckboard, sandbags, craters | no | slow comic-grim snare + harmonium drone |
| `zone_bunker` | Your Bunker | 20×14 | :1317 | concrete | yes | cosy lo-fi music box |
| `zone_outside` | The World Out There | 24×18 | :1402 | grass, lake (rows 1-3) | no | open, airy, sparse (the escape payoff) |
| `zone_academy` | Moonward Academy | 60×52 | :1519 | grass, floor, carpet, lake | mixed (halls) | harpsichord, celesta, bassoon; whimsical-pompous |
| `zone_ranch` | The Sproto Ranch | 24×18 | :2049 | grass, mud corral | mixed (house) | tongue-in-cheek country, talk-show feel |
| `zone_hatchery` | The Hatchery | 24×18 | :2170 | grass, concrete lab | mixed (lab) | bubbly start-up synth arpeggio |

Zone and position: `state.zone.id`; `state.player.pos` (tiles, per tick); smooth
`view.entities.playerPosition` (`entities.ts:81`). Zone change hook: `main.ts:1131`.

### 6.2 Regions inside zones

No sub-areas are named in data. These rects were derived from tile maps and placements; verify
before use. They belong in a client-only table in `src/audio/` (first match wins, 1-2 tiles of
hysteresis).

| Zone | Region | Approx. tiles | Ambience bed |
|---|---|---|---|
| Treasury | Main hall, west server wing | x15-21, y3-20 | liquid-cooled rack pumps and gurgle, fan hum |
| Treasury | Main hall, central | x23-32, y3-20 | marble room tone, reverb, terminal beeps, bank stamps |
| Treasury | Main hall, east server room | x34-40, y3-20 | rack fans, drive chatter, relay ticks |
| Treasury | Front plaza and lawns | y21-40 outside the areas below | breeze, birds, flag rope, faint crowd, occasional PA chime |
| Treasury | Gala lawn (fundraising) | x3-9, y19-33 | glasses, polite chatter, string-quartet bleed |
| Treasury | Press corner | x10-14, y27-34 | camera shutters, mic blips |
| Treasury | East lawn (lobbying) | x36-51, y21-34 | muffled phones, murmured deals, briefcase clicks |
| Treasury | Training yard | x3-24, y41-49 | wordless drill cadence, target thwacks |
| Trenches | Section 1, camp / sludge | y84-122 | wet mud, drips, sludge bubbling, distant shelling |
| Trenches | Section 2, no-man's land | y46-82 | wind, crows, far wordless megaphones, wraith air |
| Trenches | Section 3, the laps | y12-44 | wind, passing running feet, bear grunts |
| Trenches | Section 4, chamber yard | y1-10 | phones, stone grinding, chamber machine hum |
| Bunker | Whole room | all | room tone, ventilation, fluorescent buzz, drip; build-dependent layers |
| Outside | Lake shore | y1-3 and nearby | lake lapping, gulls |
| Outside | Clearing | rest | open-air wind, birds, big quiet |
| Academy | North tower (Rugmancer) | x23-36, y2-12 | loom creak, tower wind, boss lead-in drone |
| Academy | Great Hall | x18-41, y15-30 | large-hall reverb, cutlery, murmur |
| Academy | Library | x3-16, y15-30 | page turns, quill, crystal-ball shimmer |
| Academy | Duelling wing | x43-57, y13-32 | distant spell zaps, crowd "ooh" |
| Academy | South courtyard | y31-46 | birdsong, flag flaps |
| Academy | Potion yard | x46-55, y38-43 | cauldron bubbling (5 emitters) |
| Academy | Lake / jetty | y47-50 | lake lapping |
| Ranch | Ranch house | x2-8, y2-7 | wood creak room tone |
| Ranch | Corral (Grizz) | x11-19, y3-7 | — (boss area) |
| Ranch | Yard | rest | crickets, Sproto chirps, on-air buzz near the camera 9,11 |
| Hatchery | Lab | x3-20, y2-8 | incubator hums, egg crackles, lab beeps |
| Hatchery | Lawn | y9+ | breeze, birds, distant whirr |

Transitions: portals are instant zone swaps (`usePortal` `zones.ts:81-97`); the used object is not
in the event, so remember the last `interact` intent on the client. Portal sounds by object:
bunker hatch / ladder (clank, rungs), trench entrance / supply ladder (mud, wood), teleport /
return chamber (sci-fi whoosh), rowboat (oars), trails and road (footsteps fade). Barricades
(`passGate` `zones.ts:100-132`) move the player 2 tiles. Teleports land 3 ticks after the
`teleport` event; teleport items are tickets ("tear"), Teleprompter ("Read"), Chamber Key ("Turn").

### 6.3 World emitters (positional)

| Zone | Emitters (count, position) |
|---|---|
| Treasury (74 placements) | Dusty racks ×11 (east wing 35-39,6/9; lawn 36-40,28/31), Humming racks ×4 (35-39,15/18), Liquid-cooled racks ×4 (16/19,6/17), terminals ×2 (23-24,4), bank booths ×3 (30-32,4), donor tables ×6 (west lawn), lobbyists ×6 (east lawn), press podiums ×2 (12,30 / 12,33), flagpoles ×2 (25,21 / 30,21), Gremlin Fountain (19,28), trees ×15, bunker hatch (31,15), trench entrance (46,46), sealed gates (27,50) |
| Trenches (15) | barricades ×3 (20,83 / 20,45 / 20,11), Teleport Chamber 19,3 (dead → flicker → hum → purr → roar through The Way Out), supply ladder 20,122; craters ×48 as random distant thumps |
| Bunker (9) | only once built (`state.player.bunker`): Server Farm I-III (hum rising per tier), armory (metal clinks), circle (drone), med bay (beep), home terminal (CRT beeps) |
| Outside (10) | return chamber hum (11,13), rowboat / lake (12,3; rows 1-3) |
| Academy (65) | cauldrons ×5, crystal balls ×4, turrets ×14 (wind), flagpoles ×2, staff stall, rowboat |
| Ranch (9) | broadcast camera (9,11, on-air hum) |
| Hatchery (10) | incubators ×3 (warm hum, egg tick), terminal |

Emitter state visible to the client: `zone.objects[i].depletedUntil` (offline), `delta.obj`
online (`replica.ts applyObjects`).

### 6.4 NPCs

21 NPC defs (`src/data/npcs.json`). They only have dialogue and wander (`src/sim/npcs.ts`); there
are no NPC ambient barks. Voice should be gibberish blips per dialogue line, grouped into about 6
timbres (authority male, authority female, nervous, wizard, soldier, grey/alien). The satirical
President has no voice; no impressions of real people.

### 6.5 Bosses

28 enemy defs (`src/data/enemies.json`): 16 regular, 12 bosses. All 12 bosses are quest-gated, so
online each player fights a **private copy** (`e<i>@<pid>`) and its mechanic only targets that
player. Boss numbers: `BOSSES` in `src/config/balance.ts:95-133`. Mechanics:
`src/sim/bossMechanics.ts` (only 3 bosses). Adds: `enemies.ts:140-163`. Defeat: `combat.ts:300-350`.

| Boss | Zone, tile | Lvl / HP | Attack | Mechanic | Adds | Quest | Sound identity |
|---|---|---|---|---|---|---|---|
| **Sludge Mother** | Trenches 20,87 (guards 20,83) | 25 / 80 | melee | `sludge`: from 50 % HP, every 10 ticks marks 3×3 around the player, lands 3 ticks later, 1-4 dmg | Sludgeling /12 ticks, max 3 | `quest_sludge_duty` | gurgles, wet splats, bubble choir |
| **Wrong-Namer Chief** | Trenches 20,49 (guards 20,45) | 45 / 130 | shield (melee) | `heckle`: shout 12 ticks in, then every 12; 8-tick answer window; fail = Heckled 10 ticks (accuracy ×0.75) | Sockpuppet /15, max 2 | `quest_name_calling` | megaphone, crowd chant, gavel |
| **Captain Motion** | Trenches 20,15 (guards 20,11) | 65 / 190 | melee | `flee`: at 10 % HP runs for up to 40 ticks; if not killed heals to ≥ 30 % and fights again | — | `quest_motion_denied` | whistle, chase run loop, slide whistle |
| Inspector Greysuit | Treasury 31,17 | 8 / 25 | melee | — | — | `quest_bunker` | clipboard, stamp, typewriter |
| Rogue Process | Treasury 18,11 | 32 / 120 | gun | — | — | `quest_server_meltdown` | klaxon, modem screech, glitch |
| The Plus-One | Treasury 4,25 | 40 / 40 | melee | — | Party Crasher /15, max 2 | `quest_gala_night` | party horn, club thump |
| Corporate Raider | Treasury 46,30 | 35 / 150 | shield (melee) | — | — | `quest_hostile_takeover` | cash register, briefcase slam |
| The Pundit | Treasury 10,32 | 35 / 140 | gun | — | — | `quest_press_conference` | news sting, mic feedback |
| Lockdown Warden | Trenches 21,6 | 72 / 190 | shield (melee) | — | — | `quest_way_out` | stone grind, giant stamp, organ |
| The Rugmancer | Academy 29,6 | 60 / 210 | magic | — | Apprentice /15, max 2 | `quest_moonward` | loom clatter, rug whip, unravel |
| The Grizz | Ranch 17,5 | 62 / 240 | melee | — | — | `quest_sproto_ranch` | cartoon roar, costume zipper |
| The Extractor | Hatchery 12,4 | 70 / 260 | gun | — | Rug Puller /15, max 1 | `quest_hatchery` | theremin, UFO hum, "ka-ching" on resist |

The three in bold are the signature bosses (own themes, base + intense layers). The other nine
fit about three shared families: Bureau (Greysuit, Raider, Warden, Extractor), Spectacle (Plus-One,
Pundit, Rogue Process) and Beast/Arcane (Grizz, Rugmancer). There are no explicit phases beyond
the hurt bark at 50 %, the Mother's mechanic at 50 % and the Captain's flee at 10 %. A workable
audio plan: base layer until 50 %, intense layer from the hurt bark, sting on death.

DESIGN.md §10/§11 lists zones and bosses that do not exist in data (Gremlin Street, Village,
Neptune's Core, Badger Warlord, Prophet, Leviathan) and places the Mother and the Chief elsewhere.
Follow the data.

### 6.6 Boss beats the client can observe

| Beat | Signal today | Online? |
|---|---|---|
| Fight start | `enemy.target === 'player'` on a `def.boss` enemy; aggro bark (`barkOnAggro`, once per life) | yes (`tgt`, `oh` on the wire) |
| Every swing / hit | `attack`, `hitsplat` | yes |
| HP | `enemy.hp` vs `def.hp` | yes |
| 50 % phase | hurt bark (`barkOnHurt`) | yes |
| Wrong weapon | resist bark + warning (`weakness.ts:29-37`) | yes |
| Adds summoned | warning "<Boss> calls for backup!" (`enemies.ts:162`) | yes |
| Sludge telegraph | `telegraph` event + npc line "Hold still, little President. Mother is pouring." (`bossMechanics.ts:110`) | yes |
| Sludge lands | only on a hit: `hitsplat` + "Sludge rains down on you!" (:88). **A miss emits nothing**; use `landsAtTick` | yes |
| Heckle shout / answered / failed | npc line (:142) / game message (:175) / warning (:133) | yes |
| Flee start / recover | npc lines + warnings (:216-227) | yes (lines); `enemy.flee` **no** |
| Boss death | `death` + defeat bark + `kind: 'levelup'` "<Boss> is defeated! …" (`combat.ts:334`) | yes |
| Fight dropped | `enemy.target` → null (player died, left zone, or 16 quiet ticks `ENEMIES.giveUpTicks`) | yes |

Every beat except swings, hits, HP and death is **text only**. Hold boss music about 4 s after
`target` drops to avoid flapping.

### 6.7 Quests and story stingers

13 quests (`src/data/quests.json`). Start and step are `kind: 'quest'` messages (`quests.ts:52,75`);
the client already diffs steps for breadcrumbs (`newQuestSteps`, `main.ts:1021-1025`). Notable
beats: tutorial complete (PA chime + fanfare); bunker hatch unlock; each barricade opening; Server
Meltdown red alarm; Gala theme choice (could swap the gala stem); The Way Out chain (5 chamber
installs flicker → roar, "NOBODY LEAVES" gate slam, then entering The World Out There: the
biggest stinger); Academy reopening (bells); Ranch broadcast sting; Hatchery "coin is live" launch.
Cutscenes are not implemented (`docs/cutscene-art/`, 28 briefed stills); planning the boss intro
sting on the aggro bark now carries over if they land. The loopback "awakening" story
(`src/net/awakening.ts`, `src/data/awakening.json`) is dev/demo only, low priority.

### 6.8 Tone rules for every sound

Lo-fi, chunky, short and punchy (OSRS feel, not cinematic). Adult satire through instrumentation,
not lyrics. No gore: enemies "poof into sludge", deaths are cartoon splats. No real voices,
impressions, catchphrases, anthems, jingles or brand sounds. NPC and creature speech is gibberish.
Running gags worth a sound: "ATTENTION ATTENTION" PA chime, Wrong-Namer megaphones, comic
"Motion" running, eerie grey-suit theremin, money-printer whirr, Sproto chirps.

---

## 7. Size and transfer budgets and constraints

### 7.1 Sim version hash

`scripts/simHash.mjs:11` hashes every `*.ts` and `*.json` under
`['src/sim', 'src/server', 'src/config', 'src/data', 'src/net/protocol.ts']` (SHA-256, 16 hex).
Vite injects it as `__PB_SIM_VERSION__` (`vite.config.ts:51`, `src/net/simVersion.ts`). Current
value: `45f424b68f4e75ba`. Any change there locks clients out of online worlds until the hub
rebuilds `pb_world` (DECISIONS.md:860-862). So: no sound ids in `src/data`, no tunables in
`balance.ts`, no changes to `protocol.ts`. Binary audio under `src/assets/` is not hashed.
`tsconfig.sim.json` has no DOM types, another reason audio code cannot live in `src/config`.

### 7.2 Asset manifest validator

`src/config/assets.manifest.json` (55,954 B, 343 art ids) is parsed at boot by
`AssetLoader.create()` (`src/render/loader.ts:103-106`) with
`z.record(z.string(), AssetEntrySchema)`; the schema (`:27-58`) requires `placeholder`, `path`,
`sprite` or `pixel` on every entry. A top-level `"sounds"` key would **fail the parse and break
boot**. `tests/content.test.ts:31-33`, `tests/zone-assets.test.ts:10,26` and `src/dev/gait.ts:15,90`
also treat every key as an art id, and the file is hashed. The sound manifest must live in
`src/audio/`.

### 7.3 Inlining and the main chunk

- Art URLs come from `import.meta.glob(..., { query: '?url', import: 'default', eager: true })`
  (`loader.ts:62-72`): hashed names under `dist/assets/`, base-correct.
- Vite's default `assetsInlineLimit` is 4096 B and `vite.config.ts` does not change it. A short
  Opus SFX (3-4 KB) would be inlined as base64 into the main chunk. Use `?url&no-inline` (or an
  `assetsInlineLimit` function that excludes audio).
- Measured build (Vite 8.3.5): `index-*.js` **1,018.67 KB (374.98 KB gzip)**, already over the
  500 KB warning (TODO.md:152-153); `vendor-three` 647.93 KB; `dist` 9,420 KB / 222 files;
  `data:audio` in JS: 0. New engine code should be small or loaded with a dynamic `import()`.

### 7.4 Transfer budgets

No automated byte or request check exists (tests, scripts, e2e and CI were searched;
`tests/net/bench.test.ts` is CPU time only). Documented numbers to hold or beat, and to report
old and new:

| Measure | Value | Source |
|---|---|---|
| Cold boot to first frame | 30 requests / 2.55 MB | CHANGELOG.md:173-174 |
| Everything incl. background | 48 requests / 3.90 MB | CHANGELOG.md:173-174 |
| Target cold boot | < 2.5 MB / < 30 requests | CLAUDE_HANDOFF_OPTIMIZATION.md:4,113 |
| `dist/` after Phase 3 | 8,731,287 B / 220 files | CLAUDE_HANDOFF_STATUS.md:119-136 (also the measuring method) |

Rule for audio: **zero audio bytes before the first frame**. Load per scope after the first
frame or unlock, following the zone-model precedent (`src/render/zoneAssets.ts`, `main.ts:39,
1131-1140, 1365`).

### 7.5 Hosting and caching

- Static `dist/`, deployed by metaverse-hub `deploy/scripts/deploy-game.sh` to Caddy at
  `play.<domain>/peoples-bitcoin/`, behind Cloudflare (not Vercel). Base is `/play/peoples-bitcoin/`
  in dev and `/peoples-bitcoin/` in prod (`vite.config.ts:13-27`).
- There is no `public/` dir; files there would be unhashed (5-minute cache) and need
  `import.meta.env.BASE_URL`. Use `src/assets/audio/` with the glob instead.
- Caddy `@hashed_media` caches hashed `png, webp, jpg, jpeg, avif, glb, ktx2, mp3, ogg, m4a,
  woff2, svg` (`max-age=3600, stale-while-revalidate=86400`). **`.opus`, `.webm`, `.wav`, `.flac`
  are not covered.** Use `.ogg` (Opus) + `.m4a` (AAC).
- Audio is not precompressed (correct).
- Range requests are doubtful (Caddy forces `status 200` and strips `Content-Range`). Use
  `fetch` + `decodeAudioData` for everything; if music is ever streamed through a media element,
  test Safari against the real host.
- Cloudflare's default cached extensions probably do not include `m4a` (unverified). Flag for the
  hub owner, or consider `.mp3` as the Safari fallback.
- CSP only sets `frame-ancestors`, `base-uri`, `object-src`; same-origin `fetch` is fine.
  COOP/COEP are off. No service worker.
- hub-sdk has no asset size limit (only `SAVE_MAX_BYTES` 16384 for cloud saves).

### 7.6 Offline smoke test (`e2e/`)

- `e2e/playwright.config.ts` runs `vite dev` on `127.0.0.1:5417` with Chromium `--mute-audio`
  and all non-loopback hosts blocked. `--mute-audio` does not stop the `AudioContext`, and the test
  clicks and presses keys, so real loads will run.
- `e2e/netguard.ts:8-22` allows same-origin Vite fetches.
- `e2e/smoke.spec.ts:73-78,159-161` fails on **any `pageerror` or `console.error`**. A 404
  ("Failed to load resource"), an unhandled `fetch` / `decodeAudioData` rejection, or a
  `console.error` in a fallback path fails it. Check existence through the glob map before
  fetching, catch every promise, and use `console.warn` at most.
- CI (`.github/workflows/ci.yml`) runs lint, typecheck, build and unit tests only, not e2e. Run
  it locally and report it separately.

### 7.7 Lint and typecheck

`strict`, `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax` (use `import type`),
`types: ["vite/client"]` (so `import.meta.glob` is typed). ESLint `no-restricted-imports` stops
`src/sim`, `src/server`, `src/net/protocol.ts` and `src/net/simVersion.ts` from importing
`render`, `ui`, `game`, `three` and so on; `src/audio` may import sim **types**. The `Intl` /
`toLocale*` ban applies to `src/sim`, `src/server`, `src/net` and `src/config`.

### 7.8 Existing tests and rules that will need deliberate updates

| What | Why it changes |
|---|---|
| `tests/audio.test.ts:60-70` | asserts other players and the Sproto are silent; spatial combat sound breaks it on purpose |
| `tests/audio.test.ts:72-85` | exact cue list; renaming or splitting `purchase` (buy/sell) changes it |
| `tests/audio.test.ts:87-96` | gain ≤ 0.25 and length ≤ 1.2 s applies to all `CUES`; synth fallbacks must still pass or the rule must change |
| `tests/audio.test.ts:141-161` | `loadAudioSettings` must equal exactly `{volume, muted}`; per-bus settings need a migration and a test update |
| `tests/audio.test.ts:16-48` | fake context must grow (`createBufferSource`, `createPanner`, `createDynamicsCompressor`, `createBiquadFilter`, `decodeAudioData`, `listener`, `suspend`, `close`) |
| `src/audio/sfx.ts:46-53` `AudioLike` | must be widened or replaced |
| DECISIONS.md:940-950 "Sound effects" | "synthesised, no files" and "only the local player's own actions make noise" will no longer be true; record the new decisions (files, buses, positional sound for others, manifest in `src/audio`) |
| README.md:74-75, TODO.md:169,173 | "no sound files" / "music is still open" |

---

## 8. Recommended sim-side follow-ups (not done in this branch)

Each touches hashed paths, so each needs its own branch, Vitest tests in `tests/`, a DECISIONS.md
note and a coordinated `pb_world` rebuild. In order of value:

1. **AOI kill fix:** keep ids removed this tick in the `seen` set for area events (or name the
   attacker in `hitsplat` / `death`), so bystanders see and hear other players' kills
   (`aoi.ts:153, 310-315`; `host.ts:1324-1340, 1366-1375`).
2. **Structured boss-beat event:** `{type:'boss', enemyId, beat}` with beats `engage`, `phase`,
   `shout`, `answered`, `heckled`, `flee`, `recover`, `adds`, `land`, `defeat`, pushed next to the
   existing messages. Emit `land` even when the sludge misses.
3. **Entity id on barks** (or a typed `bark` event) so the voice can be placed in 3D.
4. **`weaponId` on the player `attack` event** (the client can derive it today, but other
   players' weapon comes only from `look`).
5. **Typed events** for `pickup`, `drop`, `eat` / `drink` (itemId), `equip`, `summon` /
   `sprotoGone` (reason), `portal` (objectId), `gate`, `gatherAttempt` (objectId, success),
   `nodeDepleted`, `spin` (success), `lootDrop` (itemIds, rare flag), `respawn`, `questStart`,
   `questStep`, `bankDeposit` / `bankWithdraw`.
6. **Failure messages as `kind: 'warning'`** (or a typed `refused` event) instead of plain
   `kind: 'game'`, so error sounds do not depend on English text.
7. **Forward other players' `levelUp`, `teleport` and skilling target** as area events, if other
   players' non-combat activity should be audible.
8. **Replicate boss `flee` state** on the wire so Captain Motion's chase loop can follow his
   actual state online.
