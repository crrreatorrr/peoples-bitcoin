# The People's Bitcoin: sound architecture

Status: describes the code as built, at the end of the audio architecture-and-code pass
(2026-12-14, last code commit `2806688`). Every number below is quoted from `src/audio/config.ts`,
the manifest or a measurement named next to it. Inputs:

- `~/games/audio-overhaul/AUDIO_SPEC.md` (the bar; §9 holds the values shared by all ten games);
- `~/games/audio-overhaul/ARCHITECTURE_REVIEW.md` (the cross-game review, peoples-bitcoin section);
- the four sound audits, cited as **SQ1–SQ4** (SQ1 code and budgets, SQ2 gameplay events, SQ3 UI,
  SQ4 world), and `docs/audio/SOUND_QA.md`;
- `AGENTS.md`.

Where this document and AUDIO_SPEC differ, this document records what the code does and why: see
§8 "Deviations from AUDIO_SPEC §9" and §7 "Spec coverage".

---

## 0. Binding constraints

1. **No hashed paths.** Never touch `src/sim`, `src/server`, `src/config`, `src/data` or
   `src/net/protocol.ts`; they feed the sim version hash, `45f424b68f4e75ba`
   (`node scripts/simHash.mjs`). Every sound is derived on the client from five sources:
   `SimEvent`s, chat `message` events, before/after state diffs, render animation hooks and UI DOM
   handlers. Sim additions are follow-ups only (Appendix B).
2. **Files** live in `src/assets/audio/{music,ambience,sfx,ui}/<id>[_NN].{ogg,m4a}` (Opus + AAC).
   URLs come from `import.meta.glob` with `?url&no-inline` (§2.8). Nothing is fetched or decoded
   before the first user gesture.
3. **Manifest** is `src/audio/sound_manifest.json`, generated from `docs/audio/manifest/*.json` by
   `node scripts/build-sound-manifest.mjs`. It is not part of `assets.manifest.json` (hashed, and
   its zod refine would reject a sound entry).
4. **Tunables** go in `src/audio/config.ts`, never in `balance.ts`. Region and emitter tables also
   live in `src/audio/` (client-only data).
5. **Sound ids** follow `<category>_<event>[_<variant>]` with the prefixes `ui_`, `shop_`, `sfx_`,
   `amb_`, `mus_`, `stg_`. Emitters (`sfx_emit_*`) and NPC blips (`sfx_npc_blip_*`) are `sfx_` ids
   on the ambience and voice buses.
6. **Tone:** chunky lo-fi, OSRS-like cartoon sounds. No gore (enemies "poof" into sludge), no real
   voices, anthems or impressions; all creature or NPC "speech" is gibberish.
7. **3D sound:** NPCs, monsters, other players' combat and world emitters are positional.
8. **Skilling fatigue:** repeated skilling strikes use variants, ±6 % pitch, ±1.5 dB, and sit
   `VARIATION.skillingDb` = −7.5 dB below combat. They follow the animation strike, not the sim's
   success roll.
9. **Timing:** ranged and magic impacts sound on projectile arrival; melee impact at
   `TIMING.meleeImpactK` = 0.55 of the 520 ms attack; launch sounds at the start of the attack.
10. **Music states:** `menu`, `explore`, `combat`, `boss_intro`, `boss_p1`, `boss_p2`, `victory`,
    `defeat`, plus `silent` before the first gesture; `low_health` is a modifier.

### 0.1 Reconciliation (folded into the body)

Code comments cite "§0.1 item N" of the first version. Where each item lives now:

| Item | Subject | Now |
|---|---|---|
| 1 | Sound ids are the generated ones (`docs/audio/manifest/*.json` → `sound_manifest.json`) | §0 item 3, §2.7, `docs/audio/SOUND_MAP.md` |
| 2 | Trigger vocabulary: hierarchical dotted names; `planned` entries for triggers with no sound | §2.7, Appendix A |
| 3 | No house tempo; layer only on equal bpm and meter, else crossfade | §3.1, §3.2 |
| 4 | Boss p1/p2 share bpm and meter, not length; p2 at p1 offset mod p2 loop, snapped to a bar | §3.2, §3.5 |
| 5 | Region table from `regions.json`; indoor = music low-pass and −3 dB, no region music | §2.12 |
| 6 | Music metadata read from the manifest, never assumed | §3.1, §3.5 |

### History

- The first version of this document (commit `53f65c2`) was a plan drafted next to the sound map.
  Its §0.1 "Reconciliation" overrode the plan where the generated sounds differed. That section is
  now folded into the body: there is **no house tempo** (each track carries its own
  `music.{bpm,beatsPerBar,bars,loopSeconds}`, §3.1); the combat track **layers only on a matching
  tempo and meter** and crossfades otherwise (§3.2); boss **p2 starts at the p1 offset mod the p2
  loop length, snapped down to a bar** (§3.2); the **region table** comes from
  `docs/audio/manifest/regions.json` (§2.12); and the director **reads music metadata from the
  manifest**, cut by the decoded length once known (§3.5). The plan's illustrative ids
  (`mus_menu`, `mus_explore_<zone>`, `mus_combat_light_a/b`, `mus_boss_spectacle_*`,
  `stg_world_enter`, `stg_escape`, `stg_barricade_open`, `amb_emit_*`) never existed; the real ids
  are in `docs/audio/SOUND_MAP.md`.
- The architecture-and-code pass (2026-12-14) aligned the engine to AUDIO_SPEC §9, quantised zone
  changes (the plan said they were scene cuts), set the indoor low-pass to 1.8 kHz (the plan said
  3.5 kHz), gave Voices a level of its own, adopted the shared generic pack and added
  `?audiolog=1`, the gamepad unlock poll and the sound hint. §6 lists the commits.

---

## 1. What ships

| Item | Value (measured 2026-12-14 from the manifest and `src/assets/audio`) |
|---|---|
| Sound ids | 304: 221 `new`, 4 `existing` (the shared pack), 79 `planned` (no files) |
| Files | 382 `.ogg` (18.83 MB) + 382 `.m4a` (24.49 MB); largest `.ogg` `mus_zone_outside` 0.918 MB |
| Triggers claimed | 385 (dotted names, resolved hierarchically, §2.7) |
| Music | title, 7 zone loops, 2 combat tracks, 8 boss p1 themes (8 p2 `planned`), 10 stingers |
| Regions | 21 rects in 7 zones, 10 of them `indoor` |
| Tests | 22 `tests/audio*.test.ts` files plus `tests/audioFakes.ts`; e2e checks in `e2e/smoke.spec.ts` |

Before the overhaul the game had 8 synthesised oscillator cues, played from `main.ts` at tick
time. The audits' problems and where they stand:

| # | Problem (before) | Status |
|---|---|---|
| P1 | One master gain, no buses, limiter or ducking; volume set with `.value` on a linear scale | Fixed: `engine.ts` (§2.4) |
| P2 | Only the local player was heard | Fixed: others, enemies, Sprotos, footsteps, ambience and music (§2.10, §2.12, §3) |
| P3 | Hits sounded before the tracer landed or the swing reached | Fixed: scheduled on the AudioContext clock (§2.10) |
| P4 | `purchase` was a regex; sell played the buy chime; the settings preview played the coin chime | Fixed: `shop.buy`/`shop.sell`, `ui.volume_tick` |
| P5 | No UI sounds | Fixed: `uiSound()` hooks in `src/ui/*` (§2.13) |
| P6 | No hidden-tab suspend, iOS `interrupted` unhandled, controller-only sessions silent | Fixed: §2.4 lifecycle, pad poll and hint |
| P7 | No music director or zone identity | Fixed: §3, §2.12 |
| P8 | A 404 reaching `console.error`, inlined files, uncached extensions | Fixed: §2.8, §2.14 |
| P9 | Boss beats were only text; a missed sludge telegraph made no sound | Fixed client-side (§3.4); a structured sim event stays a follow-up (Appendix B) |

---

## 2. Architecture

### 2.1 Principles

- **Client-only and never authoritative.** The sim, netcode and tick never wait on audio or
  branch on it. Gameplay never reads the AudioContext clock. `main.ts` uses one audio-side helper,
  `hitDelays` (game-time milliseconds, not the audio clock), to time death falls on the killing
  blow; it is wrapped so a throw falls back to the flight map.
- **Two layers.** An eager facade (`system.ts`, in the main chunk) owns the engine, the synth
  `Sfx` and the UI sound sink. A lazy runtime (`runtime.ts`, its own chunk) is loaded with a
  dynamic `import()` when the first gesture creates the AudioContext. Until it is ready, or if it
  or the manifest fails, the facade plays the legacy `cuesFor` synth cues.
- **Pure mapping.** Events, messages, state diffs and animation events turn into `TriggerCall`s
  in pure, unit-tested functions. Side effects live in the engine, player, music sink and ambience
  manager.
- **Never silent, never broken.** A trigger resolves to a manifest entry. An entry without a
  decoded file plays its synth `fallback` cue when the call is the local player's own (`self`),
  otherwise nothing. Nothing throws into the game and nothing calls `console.error`.
- **No audio bytes before the first gesture.** The e2e smoke test fails if a `.ogg`, `.m4a` or the
  runtime chunk is requested before the first click.
- **No per-frame allocations** in `frame`/`update`/`tick` hot paths: listener, emitter scan, bed
  and region updates, voice admission and the director reuse their objects.

### 2.2 Modules

**E** = in the main chunk (imported by `main.ts` or a UI file), **L** = lazy runtime chunk.

| File | E/L | Purpose |
|---|---|---|
| `config.ts` | E | Every tunable: `AUDIO`, `CUES` (synth), `BUSES`, `SFX_GROUPS`, `MIX`, `VOICES`, `VARIATION`, `SPATIAL`, `LOADER`, `MUSIC`, `AMBIENCE`, `TIMING`, `AUDIO_DIFF`, `UI_SOUNDS`, `VOICE_BLIPS` |
| `types.ts` | E (types) | `BusId`, `ScopeId`, `Where`, `TriggerCall`, `DirectorInput`, `MusicCommand`, `MusicState`, `BossBeat`, `AudioWorld`, `ManifestEntry` |
| `system.ts` | E | `createAudioSystem()`, the facade `main.ts` uses (§2.15); legacy synth path; `pollGamepads`; `?audiolog=1` |
| `engine.ts` | E | `AudioEngine`: one AudioContext, bus graph, limiter, ducks, music low-pass and shelf, unlock/resume, `visibilitychange`, iOS `statechange` (§2.4) |
| `settings.ts` | E | Load/save of master, mute and the music, ambience, effects and voices levels; `levelToGain`, `dbToGain` (§2.13) |
| `sfx.ts` | E | Synth player for `CUES`, playing into an engine bus; 70 ms same-cue gap (`AUDIO.minGapMs`) |
| `cues.ts` | E | Legacy `cuesFor(events)` (frozen), used before the runtime loads |
| `uiSound.ts` | E | `uiSound(trigger)` and `setUiSoundSink`; UI files call it, the facade plays it |
| `catalog.ui.ts` | E | UI trigger names (imported by `src/ui/*`) |
| `triggers.ts`, `creatures.ts`, `weapons.ts` | E | Combat triggers and timing; in the main chunk because `main.ts` imports `hitDelays`/`buildTriggerContext` for death-fall timing |
| `catalog.ts`, `catalog.gameplay.ts`, `catalog.music.ts` | L | `TRIGGERS`, `triggerChain()` (hierarchical resolution) |
| `runtime.ts` | L | The lazy entry: wires manifest, loader, player, director, sink, ambience and every trigger map (§2.15) |
| `sound_manifest.json` | L | The manifest (§2.7), imported inside the runtime chunk only |
| `manifest.ts` | L | Zod schema, `parseManifest()` (never throws), trigger → entry index |
| `loader.ts` | L | URL map, format choice, scopes, fetch queue, decode cache, LRU cap (§2.8) |
| `voices.ts` | L | Voice manager (caps, priorities, stealing), shuffle bag, jitter (§2.5) |
| `spatial.ts` | L | `Spatializer` (panner pool, HRTF cap), listener sync (§2.6) |
| `player.ts` | L | `SoundPlayer.play/playId/loop`, gain pool, fallback (§2.9) |
| `messageTriggers.ts` | L | Chat text → gameplay triggers (copy-drift tested) |
| `stateDiff.ts` | L | `snapshot` and `gameplayDiff`: equip, pickup, drop, respawn, teleport arrival, summon |
| `surfaces.ts` | L | Terrain → footstep surface |
| `animSounds.ts` | L | `AnimEvent` → triggers (footsteps, work strikes, node deplete/respawn, ground items, enemy respawn) |
| `uiTriggers.ts` | L | UI state diffs (interfaces, quests, wallet, errors), online chat → triggers |
| `voiceBlips.ts` | L | Dialogue gibberish: `voiceLine()` and `BlipQueue` (one blip per frame) |
| `director.ts` | L | `MusicDirector` state machine and `trackTableFromManifest` (§3) |
| `musicContext.ts` | L | Pure `musicInput`: boss engagement, phase, combat, low health; `BOSS_MUSIC` |
| `bossBeats.ts` | L | Boss beats from chat lines and the sludge telegraph; their one-shots |
| `musicSink.ts` | L | Applies director commands: tracks, equal-power fades, music duck stage, stingers |
| `regions.ts`, `emitters.ts`, `ambience.ts` | L | Region table, emitter table and water clusters, `AmbienceManager` (§2.12) |

Outside `src/audio`: `src/render/animEvents.ts` (the `AnimEvent` union and its sink; no audio
import), `src/render/entities.ts` (emits them), `src/ui/menuSound.ts` (press, back and hover
dedupe), `src/ui/settings.ts` (channel rows, `scheduleSoundHint`), `src/ui/exchangeDesk.ts`
(channel steppers), `scripts/build-sound-manifest.mjs`, `scripts/audio-check.mjs`.

### 2.3 Data flow

```
 SimEvents (per shown tick) ─┐
 chat messages (in events) ──┤                 ┌─ triggers / messageTriggers ───────┐
 state before/after ─────────┼─► runtime.tick ─┤─ stateDiff / uiTriggers ───────────┼─► TriggerCall[] ─► player.play ─► voices ─► bus
 flight map (Tracers.fire) ──┘                 ├─ bossBeats ─► director.beat        │      (stg.* ─► director.stinger)   │ panner
                                               └─ musicInput ─► director.update     │                                    ▼
 AnimEvents (render drive) ────► anim sink ────► animSounds ─────────────────────────┘          master ◄─ ui/voice/sfx/ambience/music
 DOM handlers ─► uiSound() ────► runtime.ui ───────────────────────────────────────────────►      │
 frame ─► runtime.frame ─► blips, listener, scopes, boss preload, ambience.update, director.update  limiter ─► destination
 frame ─► system.pollGamepads (until the context runs)
 director ─► MusicCommand ─► musicSink ─► tracks / engine ducks / low-pass / player one-shots and loops
```

### 2.4 `engine.ts`: context, buses, limiter, ducks, lifecycle

```
master gain ─► DynamicsCompressor (limiter) ─► destination
  ├─ music    : level ─► duck ─► low-pass (Biquad) ─► high shelf ─► master
  ├─ ambience : level ─► duck ─► master
  ├─ sfx      : level ─► duck ─► master   (groups player/enemy/boss/world: one gain each ─► sfx level)
  ├─ ui       : level ─► master            (never ducked)
  └─ voice    : level ─► duck ─► master
```

The sfx group gains are the group duck nodes (the final blow ducks `sfx.enemy` and `sfx.world`);
no cause ducks the whole sfx bus today.

- **Limiter** (`MIX.limiter`): threshold −6 dB, knee 0, ratio 8, attack 3 ms, release 250 ms.
- **Levels:** master drives the master gain; music, ambience and voice their own bus; sfx and ui
  follow the Effects level. Mute sets master to 0. Gain = level² (`MIX.levelCurve`); every change
  is `setTargetAtTime` with `MIX.volumeRampSec` = 0.05, never a `.value` step.
- **Ducks** (`duck(target, db, {key, at, attackSec, holdSec, releaseSec})`): per target (a bus or
  an sfx group) a map of keyed ducks; the active ones combine by their **minimum** gain, a duck
  with the same key replaces the earlier one, and a scheduled `unduck` can only shorten a duck.
  Defaults 30 ms attack, 300 ms release (`MIX.duck`). The ui bus is never ducked.
- **Voice sidechain** (`setVoiceActive`): music −6 dB (`MIX.ducks.voiceMusicDb`) while anything
  plays on the voice bus, released 250 ms after the last voice ends (`voiceHangSec`). Wired from
  `VoiceManager.onBusActive`.
- **Heavy impact** (`heavyImpact(at)`): music −4 dB held 250 ms, one shared key so a burst extends
  the duck instead of stacking. Fired by `runtime.play` for the triggers in
  `MIX.ducks.heavyImpactTriggers` (and their children): `combat.explode`, `combat.death.player`,
  `combat.hurt.player.heavy`, `combat.impact.boss`, `boss.sludge.splat`, `boss.impact_deep`,
  `boss.death`.
- **Music low-pass** (`setMusicLowpass`): the director owns the cutoff (low health 1200 Hz, indoor
  1800 Hz, idle 22 kHz). While paused the engine takes the lower of that and 900 Hz.
- **Pause** (`setPaused`, from `main.ts` with `frozen || pauseClock.paused`): keyed `pause` ducks of
  music −8 dB and ambience −10 dB, and the low-pass sweeps to 900 Hz over 0.3 s.
- **Unlock:** `unlock()` creates the context on the first call (`browserEngineContext`, wrapped in
  try/catch; a half-built graph is closed and dropped) and calls `resume()` whenever the state is
  not `running`, unless the tab is hidden. Capture listeners for `pointerdown`, `keydown`,
  `touchend` and `click` on `document` stay attached for the engine's life (`dispose()` removes
  them; it is teardown only). A gamepad press tries `unlock()` through `system.pollGamepads()`.
- **iOS:** the engine listens to the context's `statechange`. A context that has run before is
  resumed when iOS moves it from `interrupted` back to `suspended`, unless hidden.
- **`visibilitychange`:** hidden → master ramps to 0 over 50 ms (`MIX.hiddenRampSec`), then
  `suspend()`; visible → `resume()` (only a context that has run before) and master ramps back
  over 150 ms (`visibleRampSec`). Showing the tab resumes even during a game pause (§8).
- **No `navigator.audioSession` override:** the iOS silent switch is respected.
- **No Web Audio:** `makeContext` returns null and every call is a no-op.
- Every context method that may return a promise, throw or return nothing (`resume`, `suspend`,
  `close`) goes through one `settle()` guard: no unhandled rejection, no throw.

### 2.5 `voices.ts`: voice manager and variation

- **Admission order:** distance cull (`SPATIAL.cullTiles` = 20) → same-id gap per source
  (`VOICES.minGapMs` = 25) → per-sound `maxInstances` → creature-vocal cap → group cap → bus cap →
  global cap.
- **Stealing:** in a full pool the lowest-priority voice (oldest among equals) whose priority is
  ≤ the new one is the victim. Victims are picked first and faded out over 15 ms
  (`stealFadeSec`) only after the new sound has started; a failed start steals nothing. No victim:
  the new sound is dropped (returns null, not an error).
- **Distance:** a positional voice farther than 12 tiles loses 10 priority.
- **Caps** (`VOICES`): global 32; buses music 4, ambience 12, sfx 32, ui 8, voice 4; groups player
  10, enemy 12, boss 6, world 8; creature vocals ≤ 6 of the enemy group; per sound default 4.
- **Variation:** a shuffle bag per id never repeats a variant across a refill. One-shots get
  `playbackRate = 1 ± pitchJitter` (manifest, default `VARIATION.pitchJitter` 0.03) and gain
  ±1.5 dB. Loops get pitch jitter only. Music, stingers and ambience beds get none. `rand` is
  injectable.
- Per-bus live counts feed `onBusActive` (the voice sidechain). Admission allocates nothing.

### 2.6 `spatial.ts`: 3D

- **Listener:** at the player's interpolated position (`SPATIAL.listenerY` = 1.6), facing the
  camera yaw. `positionX`/`forwardX` AudioParams with `setTargetAtTime` (tau 0.02 s) when present,
  else `setPosition`/`setOrientation`. Moves smaller than `listenerEpsilon` are not re-scheduled.
  Handedness is tested against the real `OrbitCamera` at seven yaws on both listener APIs.
- **Units:** 1 unit = 1 tile; a tile's centre is tile + 0.5.
- **Panners:** `inverse`, refDistance 3, maxDistance 24, rolloff 1.2. HRTF for boss sounds and for
  voices within 6 tiles at priority ≥ 60, at most 8 HRTF panners at once (`hrtfMax`); equalpower
  otherwise. Released panners are pooled (`pannerPoolMax` 32). A manifest `panner` block can
  override per sound.
- **Moving sources** (loops that follow an entity) are re-positioned each frame with a glide.
- **Unlocatable sources:** a non-self call or loop placed at an entity that cannot be located (not
  drawn, despawned) is dropped, never centred.
- **Non-positional:** the local player's own sounds (`self`), all UI, music and stingers.

### 2.7 `sound_manifest.json` and `manifest.ts`

A real entry:

```jsonc
{
  "id": "sfx_boss_riser", "bus": "sfx", "group": "boss",
  "files": ["audio/sfx/sfx_boss_riser.ogg", "audio/sfx/sfx_boss_riser.m4a"],
  "variants": 1, "loop": false, "priority": 90, "maxInstances": 4, "gainDb": 0,
  "pitchJitter": 0, "spatial": false, "scope": "boot",
  "triggers": ["boss.riser"], "status": "existing",
  "source": { "...": "generation record (prompt, settings, flow and generation ids, credits)" }
}
```

| Field | Meaning |
|---|---|
| `bus`, `group` | One of the five buses; sfx groups `player`, `enemy`, `boss`, `world` (other groups are labels) |
| `files`, `variants` | Paths relative to `src/assets/`; each variant has an `.ogg` and an `.m4a` |
| `priority`, `maxInstances`, `gainDb`, `pitchJitter` | Voice manager and variation inputs |
| `spatial` | `false` keeps a sound non-positional even with a `where` (§8: boolean, not `"2d"/"3d"`) |
| `scope`, `alsoScopes` | Preload scopes (§2.8) |
| `triggers` | Dotted names this entry claims; each name is claimed once |
| `fallback` | A `CueId` from `CUES`; plays for the local player's own call while the file is missing (16 entries) |
| `status` | `new` (generated), `existing` (shared pack), `planned` (no files yet), `synth` (by design none) |
| `music` | `bpm`, `beatsPerBar`, `bars`, `loopSeconds` (plus informational `key`, `trimTo`; optional `layerSafe`, `hitAtSec`) on every `mus_*`/`stg_*` |
| `duckMusicDb` | On stingers (−8); parsed but not read: the sink uses `MIX.ducks.stingerMusicDb` |
| `panner`, `bosses`, `npcs`, `crossfadeSeconds`, `notes` | Per-sound panner override; informational lists |

- **Trigger resolution is hierarchical:** `creature.attack.sludge.enemy_sludge_mother` tries
  itself, then `creature.attack.sludge`, `creature.attack`, `creature`; the first claimed name
  wins. Content-derived triggers always resolve, and a specific sound can be added later with no
  code change.
- **`parseManifest()`** checks the zod shape, unique ids, each trigger claimed once, id prefix vs
  bus, `new`/`existing` have files and `planned`/`synth` none, variants × 2 = files, and music
  metadata on `mus_*`/`stg_*`. On failure it returns null: the runtime is not created, the facade
  stays on the synth path, with one DEV `console.warn`.

### 2.8 `loader.ts`: URLs, scopes, decode cache

- **URL map:** `import.meta.glob('../assets/audio/**/*.{ogg,m4a}', { query: '?url&no-inline',
  import: 'default', eager: true })` inside the lazy chunk: hashed `assets/<name>-<hash>.ogg`,
  never inlined. A manifest file not in the map counts as missing and is never fetched.
- **Format:** `ogg` when `canPlayType('audio/ogg; codecs="opus"')` says `probably` or `maybe`,
  else `m4a`. A failed fetch or decode retries the other format once, then marks the variant
  failed. Decoding handles old Safari's callback-only `decodeAudioData`; no decode rejection goes
  unhandled.
- **Scopes** (ref-counted `acquire`/`release`):

  | Scope | Contents | Acquired | `.ogg` (measured) |
  |---|---|---|---|
  | `boot` | every `ui_*`/`shop_*`, the player's combat, movement, items and skilling, Sprotos, NPC blips, the shared boss pack, stingers, `mus_title`, `mus_combat_general` | when the runtime is created (first gesture) | 3.35 MB (ui 0.18 + title 0.78 + combat 0.57 + core 1.82) |
  | `zone:<zoneId>` | the zone's beds, emitters, creature families, explore loop (Trenches: `mus_combat_trenches`) | the player's zone, every frame after `startWorld()` | 1.15–2.00 MB (treasury largest) |
  | `boss:<musicId>` | p1/p2 themes and boss SFX | a live boss within `LOADER.bossPreloadTiles` = 14 tiles (scan every 500 ms), and by the director on engagement | 0.40–0.88 MB (p2 themes missing) |

  `LOADER.scopeOrder` (`ui, boot, core, menu, zone, boss, combat`) ranks the fetch queue; inside a
  scope, beds and SFX come before music. The title track jumps the queue on the menu screen.
- **Fetch queue:** at most 4 parallel fetches. Bytes fetched before the context exists are held
  and decoded when it arrives. With `navigator.connection.saveData`, `mus_*` and `amb_*` never load.
- **Decode cache and cap:** `LOADER.decodedMaxSec` = 300 stereo-equivalent seconds. Over it, the
  LRU evicts a decoded variant that is not playing, not held by the music sink (`inUse`: playing
  tracks, and stopped ones until their fade ends) and not just decoded, from released scopes
  first; if that is not enough, idle music and ambience loops in acquired scopes go next (the
  `boot` scope alone decodes about 229 s, treasury about 178 s, so acquired scopes must be
  evictable). Faded explore/combat tracks therefore become evictable during a boss fight; the
  director prefetches the explore loop again on victory and defeat.
- **Unload:** a released `zone:` scope keeps its buffers for `LOADER.zoneGraceMs` = 60 s.
- **API:** `status(id)`, `ready(id)`, `hasFiles(id)`, `whenReady(id, ms)` (never rejects),
  `buffer(id, variant)`, `request(id)`, `skips(id)`, `stats()`, `scopes()`.

### 2.9 `player.ts`

- **`play(call)`:** resolve the trigger → shuffle-bag variant → admit through the voice manager →
  schedule at `now + delayMs/1000` on the entry's bus and sfx group, through a pooled panner when
  the call has a `where` (and is not `self`, and the entry is not `spatial: false`). No decoded
  buffer: request the load, and play the synth `fallback` when `call.self`; otherwise return false.
- **`playId(id, call, { bus })`:** by sound id, optionally on another bus (the volume preview).
- **`loop(trigger, where?, { gainDb, fadeInSec, offsetSec })`:** a handle with `setGain`,
  `setPosition`, `stop(fadeSec)` for beds and emitters. It starts when the buffer decodes (waits up
  to `LOADER.loopReadyTimeoutMs` = 60 s), cannot be revived once stopping, and ends when it has no
  context or decoded variant.
- **Nodes:** buffer sources are one-shot; per-voice gain nodes come from a pool (`gainPoolMax` 32)
  and are reused only after their source ended and was disconnected. Stop fades use
  `setTargetAtTime` with tau = fade / 5.
- **Music tracks** are built by the music sink (exact offsets for layers and the p2 swap).

```ts
export type Where = { entityId: string } | { x: number; z: number };
export interface TriggerCall {
  trigger: string;   // dotted name
  delayMs?: number;  // from now
  where?: Where;     // omitted → non-positional
  self?: boolean;    // the local player's own: synth fallback allowed, non-positional
  priority?: number; // overrides the manifest priority
  gainDb?: number;   // added to the entry's gainDb
}
```

### 2.10 Trigger layer and animation-synced hooks

`combatTriggers(events, ctx)` (`triggers.ts`) is pure. Timing (`TIMING`):

| Beat | Source | Delay | Trigger |
|---|---|---|---|
| Gun, staff, cannon launch | `attack` | 0 | `combat.fire.<weaponId>`; enemies `combat.fire.(gun\|magic\|explosive)` + `creature.attack.<family>`; Sprotos `sproto.attack.<defId>` |
| Rock throw release | `attack`, rock | `throwReleaseMs` 208 | `combat.throw` |
| Melee swing | `attack`, armed melee | 520 × 0.35 = 182 ms | `combat.swing.<weaponId>` |
| Melee impact | `hitsplat` from a melee strike | 520 × 0.55 = 286 ms (unarmed 0.3; lunge 0.5) | `combat.impact.(melee\|unarmed\|claw\|boss)`, `combat.miss.melee`, `combat.block` |
| Ranged, magic, rock impact | `hitsplat` with a flight time | the flight ms `Tracers.fire` returned | `combat.impact.(shot\|magic\|rock)`, `combat.miss.shot` |
| Explosion | explosive `attack` | flight; splash hits `splashDelay` | `combat.explode` (heavy duck) |
| Player hurt | `hitsplat` on self | its hit delay | `combat.hurt.player` (`.heavy` at ≥ 20 % max HP, +3 dB) |
| Death poof and fall | `death` | the killing blow's landing (`hitDelays`); fall +450 ms | `combat.poof` + `creature.death.<family>`; `combat.bodyfall` / `combat.splat_settle` |
| Player death | `death` of self | 0 | `combat.death.player` (fallback `death`) |
| Sludge telegraph | `telegraph` | 0 pour; `(landsAtTick − tick) × 600` splat, hit or miss | `boss.sludge.pour`, `boss.sludge.sizzle`, `boss.sludge.splat` |
| Teleport cast | `teleport` | 0 | `world.teleport.cast` |
| Level up, quest complete | `levelUp`, `questComplete` | 0 | `stg.level_up`, `stg.quest_complete` (fallbacks `levelUp`, `questComplete`) |

- Ranged impacts are scheduled on the AudioContext clock at `now + flightMs`; `Tracers.fire`'s
  `onArrive` is not used.
- Others' and enemies' combat carries `where: { entityId }` at priority 40, or 60 when the target is
  self or the own Sproto (this reverses the old "only the local player" rule).
- `messageTriggers(events)` matches sim lines (gathering success, spin, eat/drink, dry fire, loot,
  barricade squeeze, locked portals, boost end, "calls for backup!"). Every regex is pinned by a
  copy-drift test that runs the real sim (`tests/audio-gameplay-messages.test.ts`).
- `gameplayDiff(prev, next)` emits equip/unequip by slot, pickup, drop, respawn, teleport arrival
  and summon/dismiss.
- **Animation events** (`src/render/animEvents.ts`): `step` (heel strike for legged actors,
  landing for hop/walk blobs, none for floaters), `workStrike` (`anim` swing, hammer or gesture:
  a strike when `frac(t × hz)` crosses the strike point; gesture skills tick
  `skill.<skill>.work`, there are no skilling loops), `snap`, `objectState`, `groundItem`,
  `enemyRespawn`. The render layer never imports audio; the runtime installs the sink in
  `attach()`.
- **Footsteps:** `step.<surface>` from the terrain at the actor's tile (grass, dirt, stone, carpet,
  mud, wood, concrete; `step.blob`, `step.heavy` by gait and family; a boss can override with
  `step.<surface>.<defId>`). The player's own steps −6 dB non-positional; others' −10 dB,
  positional, within 10 tiles.
- **Portals:** `world.portal.<kind>` from the last interact target (`audio.intent`) when the zone
  change it caused arrives within 30 s.

### 2.11 Director interface, log and debug hook

```ts
export class MusicDirector {
  constructor(tracks: TrackTable, clock: { now(): number }, sink: (c: MusicCommand) => void);
  update(input: DirectorInput): void;   // every frame (and every 250 ms on the menu screen)
  beat(b: BossBeat): void;              // heckle, sludge pour, flee, recover
  stinger(trigger: string): void;       // level up, quest: next beat of the playing track
  readonly state: MusicState;           // 'silent' | 'menu' | 'explore' | 'combat' | 'boss_*' | 'victory' | 'defeat'
  readonly lowHealth: boolean;
  readonly track: string | null;        // main track id
  readonly log: readonly string[];      // "t=12.00 explore→boss_intro (sludge_mother)", last 50
  readonly entries: readonly { t: number; from: MusicState; to: MusicState; reason: string }[];
}
```

- `log` and `entries` hold the same lines, bounded by `MUSIC.logLines` = 50. A modifier line
  (`low_health on/off`, a p2 theme arriving) has `from === to`.
- **`?audiolog=1`** (any build): `system.ts` creates `window.__audioLog`; the runtime copies new
  director entries into it after every tick, frame and menu update, keeping at most
  `MUSIC.audioLogMax` = 500.
- **`window.__game.audio.debug()`** (DEV builds; `main.ts` puts the facade on `window.__game`)
  returns `AudioDebug`:

  | Field | Meaning |
  |---|---|
  | `runtime` | `idle` (before the gesture), `loading`, `ready`, `synth-only` |
  | `context` | AudioContext state, or `none` |
  | `screen`, `paused` | Facade state |
  | `state`, `lowHealth`, `track`, `tracks` | Director state, main track, every track the sink plays or holds |
  | `log` | The director's string log |
  | `scopes` | Loader scopes with a reference |
  | `voices`, `loops` | Live voices and loops |
  | `sounds` | Counts by load status: `total`, `loaded`, `pending`, `idle`, `failed`, `planned` |
  | `decodedSec` | Decoded memory (stereo-equivalent seconds) |
  | `region`, `indoor`, `emitters` | Ambience state |
  | `errors` | The facade's last 20 caught warnings |

### 2.12 Ambience (`ambience.ts`, `regions.ts`, `emitters.ts`)

- **Beds:** one bed per region. `regions.ts` holds the 21 rects of
  `docs/audio/manifest/regions.json`; in each zone the first rect containing the listener wins and
  the zone's last region covers the whole zone. Zone change crossfade 2.5 s, region change 1.5 s,
  1 tile of hysteresis. The ranch house plays the yard bed at −8 dB.
- **Indoor:** 10 regions are `indoor`. The ambience manager reports the flag; the director, once it
  has held for 0.25 s, sets the music low-pass to 1800 Hz and ducks music −3 dB over 1.5 s. There
  is no separate region music.
- **Emitters:** `EMITTERS` maps object defs and bunker builds to `amb.emit.<defId>` (racks swap to
  a `.depleted` loop, donor tables go silent when depleted); water tiles give up to 4 emitters at
  the centroids of water clusters (flood fill, cached per zone). Emitters start within radius + 2
  tiles (radius 8) and stop beyond radius + 4; at most 8, nearest first, each sound within its
  `maxInstances`; re-picked at most every 250 ms. Loops start at a random offset (up to 60 s) so
  two racks never phase; a loop that died (stolen, load timeout) restarts after 10 s.
- **Idle vocals:** an enemy with no target within 10 tiles gets an 8–20 s timer; at most 2 at once.
- **Trenches shells:** `amb.oneshot.shell_distant` every 15–40 s, positional, on a crater tile at
  least 15 tiles away inside the 20-tile cull radius, −6 dB, skipped during boss fights.
- **Ambience ducks** come from the director: combat −3 dB, boss −6 dB, low health −6 dB, final blow
  −30 dB; pause −10 dB from the engine.

### 2.13 Settings and UI sound

- **Storage:** key `peoples-bitcoin.audio`,
  `{ "volume": 0.5, "muted": false, "music": 0.6, "ambience": 0.7, "sfx": 0.9, "voice": 0.9 }`.
  `volume` stays the master level, so old saves load; a save without `voice` starts Voices at its
  Effects level. Unknown fields are kept on save; storage errors are swallowed.
- **Controls** (`SoundControls`): `volume`, `muted`, `setVolume`, `setMuted`, `onChange`,
  `level(channel)`, `setLevel(channel, level)`, `preview(channel)` for channels `master`, `music`,
  `sfx` (Effects), `voice` (Voices), `ambience`. Steppers, no sliders (controller-friendly): the
  Exchange settings desk and the side tab show Master, Music, Effects, Voices, Ambience and the
  Sound on/off toggle. Each step unmutes and previews: `ui_volume_tick` on the channel's bus, an
  NPC blip for Voices, and for Master a short source straight into the master gain (§8).
- **UI sounds:** UI files call `uiSound('<trigger>')` only. `src/ui/menuSound.ts` keeps one press
  to one sound (a button whose action already sounds plays nothing itself, a Back press silences
  the close it causes, one press that closes two menus plays one close, hover ticks are rate
  limited).
- **Dialogue:** voice blips (`voice.blip.<timbre>`, the generated `sfx_npc_blip_a..d` on the voice
  bus) released one per frame by `BlipQueue`, blips over 200 ms late dropped, cancelled on close,
  menu or a new line. Music ducks −3 dB while the box is open (key `dialogue`) and −6 dB while a
  blip plays (sidechain).
- **Sound hint:** `scheduleSoundHint` shows "Click or press any key to turn on sound" once, 5 s into
  the game, if the context is not running and a gamepad is connected.

### 2.14 Fallback and error policy

| Situation | Behaviour |
|---|---|
| Runtime chunk not loaded yet, or its import failed | Legacy `cuesFor` → synth |
| Manifest invalid | Synth only; one DEV `console.warn` |
| Entry `planned`/`synth`, or files not in the URL map | `fallback` cue if `call.self`, else silent; never fetched; one DEV `console.warn` per sound id |
| Fetch or decode fails | Other format once, then `failed` (treated like `planned`); DEV `console.warn` once per id |
| Context missing, suspended or hidden | `play` returns false; nothing throws |
| Exception inside audio | Caught at the facade (every entry point) and per step inside `runtime.tick`; one warning per message in `debug().errors` |

There is never a `console.error`; tests spy on it across the loader failure paths and the e2e smoke
test enforces it in the browser.

### 2.15 `system.ts` and `runtime.ts` as built

```ts
export interface AudioSystem {
  readonly controls: SoundControls;
  unlock(): void;                       // gesture: create/resume the context (starts the runtime load)
  screen(s: 'menu' | 'game'): void;     // menu music on world select; 'game' once attached
  attach(world: AudioAttach): void;     // after the ZoneView exists: installs the anim sink
  startWorld(): void;                   // after the first game frame: zone scope from now on
  intent(i: Intent): void;              // last interact target (portal sounds)
  tick(events, now, { flight, splashDelay }): void;  // once per shown tick, after its visuals
  frame(now: number): void;             // every drawn frame
  setPaused(paused: boolean): void;
  ui(trigger: string, opts?): void;     // main.ts-only beats (low HP, kick)
  chat(c: ChatOut, selfId?: string): void;  // online PMs, trades, friends
  pollGamepads(): void;                 // every frame: a new pad press tries unlock() until running
  debug(): AudioDebug;
  contextState(): string;               // 'none' | 'suspended' | 'running' | 'interrupted' | 'closed'
  ready(): Promise<boolean>;            // runtime loaded (tests, QA)
}
// AudioAttach = AudioWorld (state, content, positionOf, listener) + online others(), meleeStrike(), selfId()
```

- **Eager facade:** creates the engine with the saved settings and the injected `doc`; the runtime
  load starts from `engine.onContext` (the first gesture). Calls made before the runtime is ready
  (`attach`, `startWorld`, `screen`) are remembered and replayed, each guarded on its own.
  `tick` before the runtime plays `cuesFor`. `?audiolog=1` is the `log` option (`main.ts` reads the
  URL).
- **Lazy runtime:** `createRuntime(deps)` parses the manifest (null → synth only), builds loader,
  player, track table, music sink, director and ambience, wires the voice sidechain and acquires
  `boot`. On `screen('menu')` it requests the title track first and pumps the director every
  250 ms; the director enters `menu` once the title is decoded (or missing, failed or skipped by
  the data saver), and the title plays on through the "Play offline" load until the zone music
  crossfades in.
- **`tick`:** snapshot → combat, message, gameplay-diff and UI-diff calls (each step guarded) →
  dialogue duck → portal sound → boss beats → director → play the calls (`stg.*` through
  `director.stinger`, heavy impacts duck) → keep the snapshots → copy the log.
- **`frame`:** drain voice blips → listener → zone scope → boss preload scan (500 ms) →
  `ambience.update` (reused frame object) → `director.update` when no tick ran this frame → log.
- **`main.ts` wiring:** `createAudioSystem` with `browserStorage()`, `browserEngineContext`,
  `document` and the `audiolog` flag; `audio.screen('menu')` before world select;
  `audio.intent` in `queue`; `audio.attach(...)` then `audio.screen('game')` after the `ZoneView`;
  `scheduleSoundHint`; `online.chat.add(c => audio.chat(c, selfId))`; `audio.ui('ui.disconnect')`
  on kick; `audio.tick` in `handleEvents`; `audio.setPaused`, `audio.ui('ui.hp_low')`,
  `audio.frame` and `audio.pollGamepads` in `step()`; `audio.startWorld()` after the first frame;
  `audio` on the DEV `window.__game`.

---

## 3. Music director

### 3.1 Tracks (from the manifest)

There is no house tempo. Every `mus_*` entry carries its own tempo; the director reads it through
`trackTableFromManifest` and cuts `loopSeconds` by the decoded length once known (§3.5).

| Track | Trigger(s) | BPM / meter / bars | Loop (s) | Status |
|---|---|---|---|---|
| `mus_title` | `music.menu` | 90 / 4 / 23 | 61.333 | new |
| `mus_zone_treasury` | `music.explore.zone_treasury` | 105 / 4 / 28 | 64 | new |
| `mus_zone_trenches` | `music.explore.zone_trenches` | 90 / 4 / 23 | 61.333 | new |
| `mus_zone_bunker` | `music.explore.zone_bunker` | 75 / 4 / 19 | 60.8 | new |
| `mus_zone_outside` | `music.explore.zone_outside` | 75 / 4 / 20 | 64 | new |
| `mus_zone_academy` | `music.explore.zone_academy` | 96 / 4 / 26 | 65 | new |
| `mus_zone_ranch` | `music.explore.zone_ranch` | 90 / 4 / 24 | 64 | new |
| `mus_zone_hatchery` | `music.explore.zone_hatchery` | 108 / 4 / 27 | 60 | new |
| `mus_combat_general` | `music.combat` | 120 / 4 / 23 | 46 | new |
| `mus_combat_trenches` | `music.combat.zone_trenches` | 90 / 4 / 17 | 45.333 | new |
| `mus_boss_sludge_mother_p1` / `_p2` | `music.boss_p1/p2.enemy_sludge_mother` | 90 / 3 / 30 · 24 | 60.007 · 48 | new · planned |
| `mus_boss_wrongnamer_chief_p1` / `_p2` | `…enemy_wrongnamer_chief` | 128 / 4 / 32 · 24 | 60.007 · 45 | new · planned |
| `mus_boss_captain_motion_p1` / `_p2` | `…enemy_captain_motion` | 160 / 4 / 40 · 32 | 60.007 · 48 | new · planned |
| `mus_boss_bureau_p1` / `_p2` | inspector, corporate raider, lockdown warden, extractor | 96 / 4 / 16 · 16 | 40.007 · 40 | new · planned |
| `mus_boss_showbiz_p1` / `_p2` | pundit, gatecrasher | 120 / 4 / 16 · 18 | 32.007 · 36 | new · planned |
| `mus_boss_rogue_process_p1` / `_p2` | rogue process | 132 / 4 / 20 · 20 | 36.37 · 36.364 | new · planned |
| `mus_boss_rugmancer_p1` / `_p2` | rugmancer | 108 / 4 / 16 · 16 | 35.562 · 35.556 | new · planned |
| `mus_boss_grizz_p1` / `_p2` | grizz | 150 / 4 / 20 · 20 | 32.007 · 32 | new · planned |

Stingers (all on the music bus, `music` metadata, `duckMusicDb` −8): `stg_boss_intro`,
`stg_boss_victory`, `stg_defeat`, `stg_death`, `stg_level_up`, `stg_quest_start`,
`stg_quest_complete`, `stg_zone_discovered`, `stg_rare_drop`, `stg_the_way_out`. Lengths until
decoded: `MUSIC.stingerLengthSec`; a sting with no `hitAtSec` hits at 2.4 s.

Only `mus_zone_trenches` and `mus_combat_trenches` share tempo and meter (90/4), so the Trenches
is the one zone where combat **layers**; every other zone **crossfades** to `mus_combat_general`
(120 BPM). A boss p1/p2 pair shares bpm and meter, not length.

### 3.2 States and transitions

Times are AudioContext seconds. "Transition point" = the next bar of the playing track at least
0.1 s ahead, or the next beat if that bar is more than 2.5 s away (§3.5).

| From | Condition | To | What happens |
|---|---|---|---|
| `silent` | `screen('menu')`, context running, title decoded (or missing, failed, skipped) | `menu` | `mus_title` fades in over 2 s |
| `silent`/`menu` | `screen('game')` | `explore` | everything stops over 1.5 s; the zone loop starts from bar 1 (1.5 s fade from the menu, 0.02 s from silence) |
| `explore`/`combat`/`boss_*`/`victory` | zone id changed | `explore` | at the transition point (or the next whole second with nothing playing) the old music fades over 2.5 s (2 s from a boss) and the new loop starts from bar 1; a first visit adds `stg.zone_discovered` there; the first arrival in `zone_outside` plays `stg.the_way_out` at once and fades the loop in from silence over 6 s |
| `explore` | the combat signal has held ≥ 1 tick (0.6 s) and earlier combat music has finished fading | `combat` | layer (same bpm and meter): starts at the transition point at explore's offset mod the layer loop, snapped to a beat, fades in over 1 bar, explore −3 dB. Otherwise: explore's offset saved, 1.5 s crossfade to the combat track |
| `combat` | no combat signal for 6 s and no boss fight | `explore` | layer fades out over 2 bars and explore returns to 0 dB, or 1.5 s crossfade back to explore at its saved offset snapped down to a bar; no re-entry until that fade has ended |
| `explore`/`combat` | boss engaged, scope not ready | `combat` (held) | waits up to `LOADER.bossReadyTimeoutMs` = 8 s |
| `explore`/`combat` | boss engaged, scope ready (or 8 s waited), first engagement, hp share > 0.5 | `boss_intro` | music −18 dB over 0.3 s held until the sting hits; `stg.boss_intro`, `boss.engage.<defId>` and `boss.impact_deep` at once; p1 from bar 1 at the sting's hit time, when the old music stops. A p1 without files keeps the old music under the dip |
| `explore`/`combat` | boss engaged within 30 s of the last engagement, or hp share ≤ 0.5 | `boss_p1`/`boss_p2` | no intro: 1.5 s crossfade at the transition point (p2 when ready, else p1 with the intensity lift) |
| `boss_intro` | the sting's length has passed | `boss_p1` | (phase 2 reached during the intro is kept and applied next) |
| `boss_p1` | hp share ≤ `MUSIC.phaseShare` = 0.5 | `boss_p2` | `boss.riser` timed to end on the next p1 bar at least a riser length ahead; `boss.phase_hit` and `boss.phase.<defId>` on that bar; music −4 dB for 250 ms; p2 at the p1 offset mod the p2 loop, snapped down to a p2 bar, 0.4 s equal-power crossfade. p2 missing or not decoded: p1 gets the intensity lift (high shelf +3 dB, +1.5 dB) |
| `boss_p2` (lifted) | the p2 theme has files and is decoded | `boss_p2` | swap on the next p1 bar as above; log line `boss_p2: <id> arrived, replaces the lifted p1` |
| `boss_*` | the engaged boss's `death` (or its "is defeated!" line) | `victory` | final blow at the hit time: music and ambience −30 dB, `sfx.enemy` and `sfx.world` −12 dB, 10 ms attack, 220 ms hold (Captain Motion 400 ms), 300 ms release; `boss.final_blow` on the hit; boss music fades 0.8 s; after the hold `boss.death.<defId>` and `stg.boss_victory`; the explore loop is prefetched |
| `boss_*` | the boss not engaged for 4 s | `explore` | everything fades over 2 s and explore starts from bar 1; no sting; boss scope released |
| `victory` | the sting's length + 1 s | `explore` | explore fades in over 3 s from bar 1 |
| any game state | the player is dead | `defeat` | all music fades out over 1.5 s; `stg.defeat`; explore prefetched |
| `defeat` | respawned | `explore` | explore of the (possibly new) zone fades in over 4 s |
| any | `screen('menu')` | `menu` | the fight ends, all music fades over 1.5 s, title fades in |

- **Low health** (modifier in `explore`, `combat`, `boss_*`, `victory`): on below 25 % of max HP,
  off above 30 % or when dead. On: music low-pass 1200 Hz over 0.4 s, ambience −6 dB,
  `low_health.heartbeat` (`sfx_heartbeat_loop`, shared pack) at −8 dB, fading in over 0.2 s. Off:
  low-pass back over 0.8 s, heartbeat fades over 0.5 s. The low-HP chat warning (30 %,
  `UI.lowHpWarnPct`) separately plays `ui.hp_low`.
- **Stingers from gameplay** (`stg.level_up`, `stg.quest_start`, `stg.quest_complete`) go through
  `director.stinger`: on the next beat of the main track, or now with none.
- **Boss beats** (`director.beat`): `heckle_shout` → music −6 dB for 4.8 s (key `heckle`), clock and
  chant loops on; `heckle_answered`/`heckled` → duck released, loops off; `sludge_pour` → −4 dB for
  250 ms at land time; `flee` → `boss.captain.zoom` loop on and the track's rate to 1.12 over one
  bar (ends on `recover`, death or 40 ticks); `recover` → rate back to 1.

### 3.3 How the client detects fights, phases and health (no sim changes)

All in `musicContext.ts` from client state (the same shape offline and in the online replica).

| Signal | Rule |
|---|---|
| Boss engaged | A live enemy (`respawnAt === null`, `hp > 0`) whose def is a boss with a `BOSS_MUSIC` id, targeting the player or the own Sproto; with several, the highest level |
| Phase 2 | `hp / def.hp ≤ 0.5` |
| Boss defeated | A `death` event for the engaged id, or the `"<name> is defeated!"` line as a backup; its delay is the killing blow's landing time |
| Combat (non-boss) | A live enemy targets the player or Sproto, or the player's action is Attack, or an attack/hitsplat involving the player in the last 4 ticks |
| Low health | `player.hp / maxHp` with the hysteresis above; off while dying |
| Defeat, respawn | `dyingUntil` set / back to null |

### 3.4 Boss beats and per-boss plans

`bossBeats.ts` detects beats from this tick's chat lines (`BEAT_PATTERNS`) and the sludge
`telegraph`; each pattern is pinned by `tests/audio-boss-beats.test.ts`, which runs the real sim.

| Beat | Detection | Sounds (positional at the boss unless noted) |
|---|---|---|
| `adds` | warning `/ calls for backup!$/` | `boss.sludge.adds`, `boss.heckle.adds`, else `boss.adds` |
| `sludge_pour` | `telegraph` event | `boss.sludge.pour` at the boss, `boss.sludge.sizzle` at the marked tiles, `boss.sludge.splat` at land time (hit or miss) |
| `heckle_shout` | npc line of the heckle boss `/^SAY IT WITH ME/` | `boss.heckle.shout`, chant and clock loops (director) |
| `heckle_answered` | game `/^You call it by its name/` | `boss.heckle.answered` (self) |
| `heckled` | warning `/^You let the wrong name stand/` | `boss.heckle.heckled`, `boss.heckle.debuff` (self) |
| `flee` | npc line of the flee boss `/^That's IT! I quit!/` | `boss.captain.flip`, `boss.captain.flee`; zoom loop and speed-up (director) |
| `recover` | npc `/^Second wind!/` | `boss.captain.recover` |
| `resist` | the weakness warning or the engaged boss's resist bark | `boss.resist.<defId>` → `sfx_resist_tink` |

Built per boss: the shared intro (dip, sting, `sfx_boss_intro` impact, p1 on the downbeat), the p2
riser and phase hit, the final blow and victory sting, Sludge Mother's pour/sizzle/splat, the
Chief's heckle window and duck, the Captain's flee speed-up and 400 ms final blow. Not built (no
code path or no files, §7): per-boss engage/resist/death one-shots for the family bosses (they
resolve to the generic `sfx_boss_intro`, `sfx_resist_tink`, `sfx_boss_death`), the Captain's
intro whistle and dash/root sounds, a barricade-open stinger after Sludge Mother, and her separate
death sequence timing.

### 3.5 Quantisation and loop lengths

- The director knows when and where it started every track: position =
  `anchorPos + rate × (t − anchorT)`. Bar = `beatsPerBar × 60 / bpm`.
- **Loop length:** the manifest `loopSeconds` (else `bars × bar`), cut by the decoded buffer length
  once the loader reports it. The grid restarts at each loop; a bar in the loop's last partial
  step (60.007 s of 2 s bars) snaps to the loop point, where the source really restarts. The music
  sink loops each source at the same point.
- **`transitionAt`:** the next bar ≥ 0.1 s ahead (`MUSIC.quantizeMinLeadSec`); if that is more than
  2.5 s away (`quantizeBeatFallbackSec`), the next beat. A track with no tempo data transitions at
  once.
- **Fades** are equal-power (sin/cos in 8 linear segments); a stop fades from the level its
  fade-in had reached.

---

## 4. Mix: ducks, voice limits, priorities

### 4.1 Ducks (default attack 30 ms, release 300 ms; keyed; deepest wins within a stage)

Music has **two duck stages in series**: the engine's music-bus duck node, and the music sink's
`tracks` gain (stingers go to the music bus directly, so a stinger is never under its own duck).
Each stage takes the minimum of its active ducks. See §8 for the consequence.

| Cause | Target | Amount | Hold | Stage / key |
|---|---|---|---|---|
| Voice bus active (blips) | music | −6 dB | while active + 250 ms | engine `voice` |
| Dialogue box open | music | −3 dB | while open | engine `dialogue` |
| Heavy impact (trigger list, §2.4) | music | −4 dB | 250 ms | engine `heavy_impact` |
| Pause (offline menu or desk) | music / ambience | −8 / −10 dB, low-pass 900 Hz | while paused | engine `pause` |
| Stinger | music tracks | −8 dB, 50 ms attack, 500 ms release | the stinger's length | sink `stinger:<id>` |
| Boss intro | music tracks | −18 dB, 0.3 s ramps | until the sting hits | sink `boss_intro` |
| Heckle window | music tracks | −6 dB | 4.8 s or until answered | sink `heckle` |
| Sludge splat, phase hit | music tracks | −4 dB | 250 ms | sink `splat`, `impact` |
| Indoor region | music tracks | −3 dB, low-pass 1800 Hz, 1.5 s ramps | while indoor | sink `indoor` |
| Final blow | music tracks / ambience / `sfx.enemy` + `sfx.world` | −30 / −30 / −12 dB; 10 ms, 220 ms hold (Captain 400), 300 ms | | sink / engine `final_blow` |
| Combat, boss, low health | ambience | −3 / −6 / −6 dB | while in that state | engine `combat`, `boss`, `low_health` |
| Low health | music low-pass | 1200 Hz | while flagged | director → engine |
| Tab hidden | master | → 0 over 50 ms, then suspend | while hidden | engine |
| UI | none | never ducked | | |

### 4.2 Voice limits

| Pool | Cap | Notes |
|---|---|---|
| Global | 32 | lowest priority, then oldest, stolen first |
| music / ambience / sfx / ui / voice bus | 4 / 12 / 32 / 8 / 4 | music tracks themselves are built by the sink, outside the voice manager |
| sfx groups player / enemy / boss / world | 10 / 12 / 6 / 8 | |
| Creature vocals | 6 | inside the enemy group |
| Per sound | manifest `maxInstances` (default 4; footsteps 6, minigun 3, UI clicks 2) | |
| HRTF panners | 8 | further spatial voices use equalpower |

### 4.3 Priorities (`VOICES.priority`; higher wins)

| Priority | What |
|---|---|
| 100 | stingers |
| 90 | boss attacks, mechanics, vocals, the shared boss pack |
| 80 | the local player's attacks, impacts, hurt, death |
| 70 | UI first press; own Sproto special |
| 60 | enemies engaged with the player or Sproto |
| 50 | own Sproto combat, skilling strikes, items |
| 40 | others' combat (online), unengaged enemies |
| 30 | others' footsteps, idle vocals, world one-shots |
| 20 | UI repeats (same id within 150 ms) |

A positional sound more than 12 tiles away loses 10; beyond 20 tiles it never starts.

---

## 5. Budgets

### 5.1 Rules

- The first game frame never waits on audio: no `await` on audio in boot, no audio request before
  the first gesture (e2e smoke test).
- Formats: `.ogg` (Opus) + `.m4a` (AAC) only, at the AUDIO_SPEC §6 bitrates; never `.opus`, `.webm`
  or `.wav`. Cloudflare probably does not cache `.m4a` by default (SQ1 §3.2; flagged to the hub
  owner).
- Main chunk growth, runtime chunk size and cold-boot numbers are measured with `npm run build` and
  the CLAUDE_HANDOFF_STATUS.md method and reported in CHANGELOG.md.
- Loudness, peaks, leading silence and loop seams: `npm run audio:check` (needs ffmpeg and the
  audio-overhaul toolkit; outside CI).

### 5.2 Transfer budgets (`.ogg`; `LOADER.budgets`, checked by `tests/audio-assets.test.ts`)

The test splits `boot` into the rows it stands for: `ui` (ui/shop ids), `menu` (`mus_title`),
`combat:general` and `core` (the rest); a zone's own combat track is a `combat:<zone>` row.

| Row | Budget | Measured 2026-12-14 |
|---|---|---|
| `ui` | 200 KB | 0.176 MB |
| `menu` | 850 KB | 0.779 MB |
| `core` | 2.2 MB (raised from 800 KB: the sound map put 186 sfx/voice ids and 9 stingers in boot) | 1.821 MB |
| `zone:<id>` | 2.5 MB | 1.149 (bunker) – 1.998 MB (treasury) |
| `combat:<id>` | 650 KB | 0.570 (general), 0.572 MB (trenches) |
| `boss:<signature>` (sludge, chief, captain) | 1.8 MB | 0.716–0.884 MB (p2 missing) |
| `boss:<family>` | 1.5 MB | 0.402–0.576 MB (p2 missing) |
| Any single file | 1.0 MB `.ogg`, 1.3 MB `.m4a` | 0.918 MB (`mus_zone_outside`) |
| All `.ogg` / all `.m4a` | 26 MB / 34 MB (was 24 / 30 until the boss p2 themes) | 22.92 / 30.14 MB |

The test also checks `.ogg`/`.m4a` pairs and magic bytes (`OggS` + `OpusHead`, `ftyp`), no audio
under `public/` and no file outside `src/assets/audio/{music,ambience,sfx,ui}`.

**Decoded memory:** cap 300 stereo-equivalent seconds (about 110 MB at 48 kHz float). `boot` alone
decodes about 229 s, so the LRU may evict idle loops of acquired scopes (§2.8).

---

## 6. Work packages and passes (all done)

| Package | What | Commit(s) |
|---|---|---|
| Sound QA audit, sound map, prompts | `SOUND_QA.md`, 276-id map, prompts, regions | `03d1748`, `81be04d`, `53f65c2` |
| Generation | 222 sounds, 81 then `planned` (ElevenLabs daily limit) | `ae62019`, `598d360` |
| P0 contracts | config, types, catalogue, manifest triggers, fakes | `d62b270` |
| WP1 engine core | engine, voices, spatial, player, loader, manifest, settings, `audio:check` | `1c27bb5` |
| WP2 music and ambience | director, music context, boss beats, sink, regions, emitters, ambience | `9179ea0` |
| WP3 gameplay triggers | triggers, message triggers, state diff, animation beats | `e9b2098` |
| WP4 UI | UI hooks, channel settings, voice blips | `834ff17` |
| WP5 tests | coverage, asset budget, e2e checks; `audio.test.ts` migration | `d5e5ee8`, `caebfff` |
| WP6 integration | facade, lazy runtime, `main.ts`, config moves, docs | `d3b0448` |
| Pass: settings + UI | blip queue, press-sound dedupe, sound hint | `ae8e605` |
| Pass: spatial + ambience | handedness tests, listener dedupe, emitter caps, loop retry, shells, no per-frame allocations | `02f455b` |
| Pass: mixer + engine | robust resume/suspend, voice sidechain, heavy-impact duck, allocation-free admission | `2f2ea3e` |
| Pass: code quality + player | gain pool, loop lifecycle, variation on every path, trigger mappers | `e45e309`, `5a0f31f` |
| Pass: mixer §9 | limiter knee 0, hidden/visible fades, pause values, cap 32, `minGapMs`, stinger and final-blow values | `446d258` |
| Shared generic pack | riser, intro impact, phase hit, heartbeat loop (`status: existing`) | `9e6ac6f` |
| Pass: spatial | panner pool | `e20249b` |
| Prompts | the 27 planned ids that had none (29 files) | `9cbea68`, `582a132` |
| Pass: robustness + integration | LRU with acquired scopes, menu music, pad unlock, audio log | `2aac581` |
| Pass: director | §9 timing, real loop lengths, combat hysteresis, p2 auto-upgrade, boss-era eviction, prefetch | `7d819c4`, `0a86fb1` |
| iOS + kill timing | resume after an iOS interruption; kill timing never throws into the game loop | `215b5a5` |
| Voices level | Voices channel (old saves start at Effects) | `29bbafc` |
| Leftovers | last `TODO(config)`s moved, prefetch command, structured log, stinger duck −8 in the manifest | `2806688` |

Rules that held for every package: edit only owned files; `src/sim`, `src/server`, `src/config`,
`src/data` and `src/net/protocol.ts` untouched; `node scripts/simHash.mjs` = `45f424b68f4e75ba`;
lint, the three `tsc` configs, `npm test` and `npm run build` pass.

---

## 7. Spec coverage

Every requirement of `AUDIO_SPEC.md`, section by section. **Built** = in the code and tested;
**Partial** = built with a gap; **Not built**.

| § | Requirement | Status | Where | Missing |
|---|---|---|---|---|
| 1 | Every action, animation beat and state change has a sound | Partial | trigger layer §2.10, `catalog.*.ts` | 79 `planned` ids have no file (silent, or synth for own sounds): golem, phone, wizard, bureau and dummy creature vocals, boss mechanic SFX, Captain step, portals, gate, locked, node deplete/ready, boost end, Sproto specials, 2 step surfaces, 4 emitters, 4 UI sounds |
| 1 | Tension and dynamism | Partial | `director.ts` | boss p2 themes `planned` (p1 lifted meanwhile) |
| 1 | Identity per level | Built | 7 zone loops, 21 regions, `ambience.ts` | |
| 1 | Never silent, never broken | Built | `system.ts`, `player.ts` fallback, §2.14 | |
| 2.1 | Keep existing real music | Built (n/a) | no music existed; the synth cues stay as the fallback | |
| 2.2 | Repo rules win | Built | §0; sim hash unchanged | |
| 2.3 | Budgets may change, gameplay may not; audio not on the critical path | Built | lazy runtime, `boot` after the first gesture; core budget 800 KB → 2.2 MB documented | cold-boot re-measure: the lead's playtest |
| 2.4 | Audio never authoritative | Built | §2.1 | |
| 2.5 | No secrets in repos | Built | `source` records hold prompts and ids, no signed URLs | |
| 3 | Buses master/music/ambience/sfx (groups)/ui/voice | Built | `engine.ts` `build` | |
| 3 | User sliders master, music, sfx, voice (+ ambience), persisted; mute | Built | `settings.ts`, `ui/settings.ts`, `exchangeDesk.ts` | |
| 3 | Music −6 dB under voice | Built | `engine.setVoiceActive` | |
| 3 | −4 dB ~250 ms under heavy impacts, 30/300 ms | Built | `engine.heavyImpact`, `runtime.isHeavyImpact` | |
| 3 | Master limiter | Built | `MIX.limiter` | |
| 4 | One context on the first gesture; iOS `suspended` | Built | `engine.unlock`, `statechange` | |
| 4 | Decode once; scopes `boot`, `level:<id>`, `boss:<id>`; unload levels | Built | `loader.ts` (`zone:<id>`, 60 s grace) | boss preload by distance (14 tiles), not by arena load |
| 4 | Voice management, priority order, steal-oldest | Built | `voices.ts`, `VOICES.priority` | |
| 4 | Variation | Built | `ShuffleBag`, `jitter` | |
| 4 | Spatial (HRTF for boss and nearby combat) | Built | `spatial.ts` | |
| 4 | Tab hidden | Built | `engine.visibilityChanged` | |
| 4 | Fallback, logged once in DEV | Built | `player.fallback`, `runtime.noteMissing` | |
| 5 | States menu…defeat, low_health modifier | Built | `director.ts` | |
| 5 | Quantised transitions, else 1.5 s crossfade | Built | `transitionAt` | |
| 5 | Base and intense theme per boss family | Partial | 8 p1 themes; `MUSIC.intensityLift`; auto-upgrade when p2 ships | all 8 p2 themes `planned` |
| 5 | Boss intro: −18 dB dip, sting, impact, theme on the downbeat | Built | `enterIntro` | |
| 5 | Phase change: riser into a hit, crossfade | Built | `phaseChange` (shared pack riser and phase hit) | crossfade target missing until p2 ships |
| 5 | Low health: low-pass 1.2 kHz, heartbeat | Built | `modifiers` | |
| 5 | Final blow: near-silence, death SFX, victory sting | Built | `finalBlow` | per-boss death SFX planned (generic `sfx_boss_death` for the families) |
| 5 | Stingers on the music bus, ducking the track | Partial | `musicSink.stinger` | `stg_death` and `stg_rare_drop` exist but no code triggers them |
| 6 | Formats and bitrates | Built | `tests/audio-assets.test.ts` | |
| 6 | Loudness, peaks, leading silence, loop seams | Built | `npm run audio:check` (outside CI) | |
| 6 | Names and folders | Built | `src/assets/audio/{music,ambience,sfx,ui}` (repo convention) | |
| 7 | Manifest with the spec's fields | Built | `sound_manifest.json`, `manifest.ts` | adds `planned`, `alsoScopes`, `panner`; field shapes in §8 |
| 8 | Coverage test | Built | `tests/audio-coverage.test.ts` | |
| 8 | Asset QA | Built | `audio:check`, `tests/audio-assets.test.ts` | |
| 8 | Director test with a fake clock | Built | `tests/audio-director.test.ts`, `audio-director-edges.test.ts` | |
| 8 | Existing suite, type check, budgets | Built | `npm test`, three `tsc` configs | |
| 8 | Browser playtest menu → level → boss | Partial | `e2e/smoke.spec.ts` (no audio before the click, explore log per zone, no console errors) | boss playtest: the audio lead's pass |
| 9 | Gameplay never reads the audio clock | Built | §2.1 | |
| 9 | Context in try/catch, inside a gesture | Built | `browserEngineContext`, `unlock` | |
| 9 | Gestures pointerdown/keydown/touchend/click, never removed; resume when not running | Built | `UNLOCK_EVENTS`, `resumeIfStopped` | |
| 9 | Gamepad button-poll unlock and quiet hint | Built | `system.pollGamepads`, `scheduleSoundHint` | |
| 9 | Everything through the limiter; no other context | Built | synth into engine buses; master preview into the master gain | |
| 9 | Victims picked first, stopped on success; global cap 32 | Built | `VoiceManager.start` | |
| 9 | Mixer values (limiter, stinger, final blow, pause, low health, steal fade, `minGapMs`, hidden tab, v², HRTF 8, silent switch) | Built | `config.ts` `MIX`, `VOICES`, `MUSIC`, `SPATIAL` | exceptions in §8 |
| 9 | Ducks keyed, deepest wins, never multiply | Partial | engine and sink stages | the two music stages multiply (§8) |
| 9 | Music timing (bar ≥ 0.1 s, beat fallback, p2 offset mod p2, 0.4 s, decoded length) | Built | §3.5 | |
| 9 | Manifest field names | Partial | | `fallback`, `duck`, `spatial` shapes differ (§8) |
| 9 | `?audiolog=1` → `window.__audioLog` `{t, from, to, reason}` | Built | `system.ts`, `runtime.syncLog` | |
| 9 | Shared generic pack | Built | 4 `existing` entries | |
| 9 | Stingers within ±3 LU of −16 LUFS | Partial | loudness scan 2026-12-14 | `stg_level_up` −21.7 and `stg_quest_start` −21.9 LUFS, `gainDb` 0 |

Also not built from this document's own plan: the powered teleport-chamber emitter variant (no
powered state reaches the client); water emitters for long shores outside 8 + 2 tiles of a
cluster centroid; separate `ui`/`menu`/`core` scopes (§8).

**Generation backlog** (waiting for ElevenLabs; no code change needed when files land, run
`node scripts/build-sound-manifest.mjs --map` and `npm run audio:check`): the 79 `planned` entries
are 8 boss p2 themes, 23 creature vocals, 22 boss SFX, 16 other SFX (portals, gate, locked, node
deplete/ready, boost end, Sproto specials and death, spawn squelch, Captain step), 4 emitters
(flag, podium, water, liquid rack), 4 UI sounds and 2 step surfaces (path, floor). The audio lead
counts 113 files outstanding once the 27 newly prompted ids and 5 quality redos are included.

---

## 8. Deviations from AUDIO_SPEC §9

Each §9 value or name, compared with the code; only the ones this game does not follow are listed,
with the reason.

| §9 says | This game | Reason |
|---|---|---|
| Ducks: deepest active duck wins, never multiply | Deepest wins inside each stage, but music has two stages in series (engine bus duck: voice, dialogue, heavy impact, pause; sink tracks gain: stinger, boss intro, heckle, splat, phase impact, indoor, final blow). Pause during a stinger gives −16 dB; dialogue indoors −6 dB | Found by this documentation check, not a choice. Fix: route the director's music ducks through `engine.duck('music', …)`, or let the sink combine the engine's music ducks. Open for the mixer/director owner |
| Final blow: non-player sfx −12 dB | `sfx.enemy` and `sfx.world` −12 dB; `sfx.boss` untouched | `boss.final_blow`, `boss.death.*`, the heartbeat and the shared pack are in the boss group and must stay audible through the near-silence |
| Final blow hold 220 ms | 220 ms, but Captain Motion 400 ms (`MUSIC.captainFinalBlowMs`) | A boss beat: his rage-quit run ends on a longer comic hard cut |
| No-tempo transitions: 1.5 s crossfade | Zone change 2.5 s, boss drop 2 s, victory fade-in 3 s, respawn 4 s, at the transition point | Scene changes keep the plan's longer fades. Every track here has tempo data, so they are still quantised; 1.5 s is used for combat crossfades and phase skips |
| Tab hidden: suspend; on return resume | Returning resumes the context even while the game is paused | Pause only ducks music and ambience; the pause menu's own UI sounds must play |
| Every sound through the mixer | The Master volume preview builds its own source into the master gain (not a bus) | Master has no bus of its own; the ui bus follows Effects, so with Effects at 0 a ui-bus preview would be silent. It still passes the limiter |
| Gesture listeners never removed | Never removed in the game; `engine.dispose()` removes them | Teardown only (tests); the game never calls it |
| `fallback: "synth:<name>" \| "legacy:<name>" \| null` | A bare `CueId` (`"hit"`, `"death"`, …), validated by a zod enum of `CUES`; 16 entries | Every fallback in this game is a synth cue; the enum rejects typos at parse time. Renaming is cosmetic and touches the schema, the sound map and 16 entries |
| `duck: "impact" \| "voice" \| { db, holdMs }` | No `duck` field: heavy impacts are `MIX.ducks.heavyImpactTriggers` (trigger prefixes, checked against the manifest by a test); stingers carry `duckMusicDb: -8`, which the code does not read (`MIX.ducks.stingerMusicDb`) | Trigger prefixes cover children (`combat.hurt.player.heavy.*`) and sounds added later without editing each entry |
| `spatial: false \| "2d" \| "3d"` | `spatial: boolean` | 3D only; `true` = 3D, `false` = non-positional |
| Scopes `boot` (UI, core SFX), `level:<id>`, `boss:<id>` | `boot`, `zone:<zoneId>`, `boss:<musicId>`; `boot` also holds `mus_title`, `mus_combat_general` and the stingers (3.35 MB `.ogg` at the first gesture) | The generated sound map put them there; the plan's separate `ui`/`menu`/`core` scopes were not built. The title must be ready on the menu, and the general combat track serves five zones |
| Boss beats | Mechanic beats (adds, heckle, flee, recover, resist) come from chat-line regexes (`bossBeats.ts`); phases from hp share | A structured sim event would change the sim hash; every regex is pinned by a copy-drift test that runs the real sim. Follow-up: Appendix B item 2 |
| Stingers within ±3 LU of −16 LUFS | `stg_level_up` −21.7, `stg_quest_start` −21.9 LUFS (`ledger/loudness-scan.tsv`), `gainDb` 0 | Not followed yet: needs `gainDb` near +5.8 or a regenerated take, checked by ear (they also play on the music bus) |

Matched, so not deviations: limiter values; stinger duck −8 dB / 50 / 500 ms; final blow −30/−30
dB and 10/300 ms; pause −8 dB + 900 Hz and ambience −10 dB; low health below 25 % / above 30 %,
1.2 kHz, heartbeat −8 dB; steal fade 15 ms; `minGapMs` 25; hidden 50 ms / visible 150 ms; v²
levels with a separate mute; HRTF ≤ 8; silent switch respected; global cap 32; music timing;
`music` field names; `?audiolog=1`; the shared pack. Voice volume is no longer tied to Effects:
Voices has its own level since `29bbafc`.

## 9. Deliberate design to keep

The cross-game review named these as patterns for other games; later edits must not regress them.

- **`interrupted` handled on every path:** `resumeIfStopped` resumes whenever the state is not
  `running` (gesture, tab show, and the iOS `statechange` when an interruption ends, for a context
  that has run before), and the gesture listeners stay attached so the next touch recovers.
  Tests: `tests/audio-engine.test.ts`, `tests/audio-mixer.test.ts`.
- **Keyed, deepest-wins ducks:** per target, a map of keyed ducks combined by minimum gain; the same
  key replaces, a scheduled release only shortens, and every duck node is automated with
  `setTargetAtTime` only, so re-planning never jumps or clicks. Tests: `tests/audio-engine.test.ts`,
  `tests/audio-mixer.test.ts`.
- **HRTF cap:** `Spatializer` counts HRTF panners and gives equalpower past 8, freeing a slot when
  the source ends. Tests: `tests/audio-spatial.test.ts`.
- Also: victims stopped only after the new sound starts; no allocation in hot paths; no
  `console.error`; nothing audio before the first gesture.

---

## Appendix A: trigger families

The full table of ids, buses, groups, variants, scopes, triggers and status is
`docs/audio/SOUND_MAP.md` (generated with the manifest). Trigger roots and what claims them:

Code comments cite the first version's A.1–A.6; the rows keep those numbers.

| § | Roots (claimed names) | Examples |
|---|---|---|
| A.1 Combat | `combat.` (51), `world.loot.` | `combat.fire.<weaponId>`, `combat.swing.<weaponId>`, `combat.impact.(melee\|unarmed\|claw\|boss\|shot\|magic\|rock\|sludge\|crit)`, `combat.hurt.player[.heavy]`, `combat.poof`, `world.loot.coins` |
| A.2 Creatures and Sprotos | `creature.` (63), `sproto.` (16) | `creature.(attack\|hurt\|aggro\|idle\|death).<family>[.<defId>]`, `creature.respawn`, `sproto.attack.<defId>`, `sproto.special.<kind>` |
| A.3 Movement, skilling, items | `step` (17), `skill.` (18), `item.` (18), `world.` (12) | `step.<surface>[.<defId>]`, `step.blob`, `skill.<skill>.(strike\|work\|success)`, `item.equip.weapon.gun`, `world.portal.<kind>`, `world.teleport.cast` |
| A.4 Ambience | `amb.` (45) | `amb.bed.<bedId>`, `amb.emit.<defId>[.depleted]`, `amb.emit.water`, `amb.oneshot.shell_distant` |
| A.5 Music, stingers, bosses | `music.` (34), `stg.` (10), `boss.` (30), `low_health.` (1) | `music.explore.<zoneId>`, `music.boss_p1.<defId>`, `stg.boss_intro`, `boss.riser`, `boss.sludge.splat` |
| A.6 UI | `ui.` (56), `shop.` (6), `voice.` (8) | `ui.menu_open`, `shop.buy`, `voice.blip.<timbre>` |

---

## Appendix B: follow-ups that need sim or server changes

1. AOI: keep ids removed this tick in `seen`, so bystanders get the killing-blow `hitsplat`/`death`
   (SQ2 defect 5). Until then, other players' kills are silent and invisible.
2. A structured `{ type: 'boss', enemyId, beat }` event, which replaces the `bossBeats.ts` regexes.
   A sludge `land` event would let a miss be confirmed by the server.
3. `portal{objectId}`, `gatherAttempt{objectId, success}`, `eat/drink{itemId}`, `pickup/drop`,
   `lootDrop{rare}` (would drive `stg.rare_drop`), plus `weaponId` on `attack` and `entityId` on
   bark messages. Each replaces a client heuristic in `stateDiff.ts` or `messageTriggers.ts`.
4. Forward other players' `levelUp`, `teleport` and skilling as area events, for positional
   non-combat audio of others.

Each item changes the sim hash. It needs its own PR with Vitest tests and a world rebuild,
coordinated with the hub owner.
