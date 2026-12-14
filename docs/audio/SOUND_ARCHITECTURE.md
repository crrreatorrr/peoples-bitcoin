# The People's Bitcoin: sound architecture

Status: plan for implementers, to be followed as written. Base commit: `d3f0cdc`. Inputs:

- the audio lead's binding decisions (summarised in §0);
- `~/games/audio-overhaul/AUDIO_SPEC.md` §3–§8;
- the four audits, cited as **SQ1–SQ4**: SQ1 code and budgets, SQ2 gameplay events, SQ3 UI, SQ4 world;
- `AGENTS.md`.

Where this document and AUDIO_SPEC disagree, this document wins for this repo. Each such case is marked **(deviation)**.

---

## 0. Binding constraints (from the audio lead)

1. **No hashed paths.** Never touch `src/sim`, `src/server`, `src/config`, `src/data` or `src/net/protocol.ts`. They feed the sim version hash, which is `45f424b68f4e75ba` at the base commit. Every sound is derived on the client from five sources:
   - existing `SimEvent`s;
   - chat `message` events;
   - before/after state diffs;
   - render and animation hooks;
   - UI DOM handlers.

   Sim additions are follow-ups only (Appendix B).
2. **Files.** Sound files live in `src/assets/audio/{music,ambience,sfx,ui}/<id>[_NN].ogg` and `.m4a` (Opus + AAC). URLs come from `import.meta.glob` with `?url&no-inline` (§2.8). Files are fetched and decoded lazily and are never on the boot critical path.
3. **Manifest.** The manifest is `src/audio/sound_manifest.json`. It is not part of `assets.manifest.json`: that file's zod refine would reject a sound entry, and it is hashed.
4. **Tunables.** Audio tunables go in `src/audio/config.ts`, never in `balance.ts`. The client-only region and emitter tables also live in `src/audio/`.
5. **Sound ids.** Ids follow `<category>_<event>[_<variant>]`, using these prefixes: `ui_`, `shop_`, `sfx_`, `amb_`, `mus_`, `stg_`. Variants are `_01.._NN`.
6. **Tone.** Use chunky lo-fi, OSRS-like, cartoon sounds. The rules:
   - no gore: enemies "poof" into sludge;
   - no real voices, no anthems, no impressions;
   - all creature or NPC "speech" is gibberish.
7. **3D sound.** NPCs, monsters, other players' combat and world emitters are positional.
8. **Skilling fatigue.** Repeated skilling actions use 3–4 variants, ±6% pitch, ±1.5 dB, and sit 6–9 dB below combat. They are synced to the animation strike, not to the 1.8 s success roll.
9. **Timing.**
   - Ranged and magic impacts sound on projectile arrival.
   - Melee impact is at k=0.55 of the 520 ms attack.
   - Launch sounds (shot, swing, cast) play at the start of the attack.
10. **Music states.** The music director has these states: `menu`, `explore`, `combat`, `boss_intro`, `boss_p1`, `boss_p2`, `low_health` (a modifier), `victory`, `defeat`.

---

## 0.1 Reconciliation with the generated sound map (audio lead, binding — overrides later sections)

This plan was drafted in parallel with the sound map and generation. Where they differ, this
section wins:

1. **Sound ids are the generated ones.** The source of truth for ids, buses, groups, variants and
   files is the sound map in `docs/audio/manifest/*.json` (`ui.json`, `gameplay.json`,
   `world.json`), merged into `src/audio/sound_manifest.json` by
   `node scripts/build-sound-manifest.mjs` (which also attaches each entry's generation `source`).
   Ids in §3.1 and Appendix A such as `mus_menu`, `mus_explore_<zone>`, `mus_combat_light_a/b`,
   `mus_boss_spectacle_*`, `mus_boss_outlands_*`, `stg_world_enter`, `stg_victory`,
   `stg_escape`, `stg_barricade_open` are illustrative. Use instead: `mus_title`,
   `mus_zone_{treasury,trenches,bunker,outside,academy,ranch,hatchery}`,
   `mus_combat_general`, `mus_combat_trenches`, boss themes
   `mus_boss_{sludge_mother,wrongnamer_chief,captain_motion,bureau,showbiz,rogue_process,rugmancer,grizz}_{p1,p2}`,
   stingers `stg_{boss_intro,boss_victory,defeat,death,level_up,quest_start,quest_complete,zone_discovered,rare_drop,the_way_out}`,
   ambience `amb_*` and emitters `sfx_emit_*` from `world.json`, and the gameplay ids in
   `gameplay.json` (e.g. `sfx_gun_pistol`, `sfx_step_grass`, `sfx_cr_<family>_<state>`,
   `sfx_boss_*`, `sfx_heartbeat_loop`). Boss family mapping: bureau = Greysuit/inspector,
   Corporate Raider, Lockdown Warden, Extractor; showbiz = Pundit, Plus-One/gatecrasher;
   Rogue Process, Rugmancer and Grizz have their own themes (see `world.json` triggers).
2. **Trigger vocabulary is this document's** (hierarchical names, Appendix A). P0 rewrites the
   `triggers` arrays in `docs/audio/manifest/*.json` to these names (keeping every sound id), adds
   `fallback` cue ids, and adds `planned`/`synth` entries only for triggers that have no generated
   sound. P0 does NOT seed a separate Appendix-A manifest.
3. **No house tempo.** Every music entry carries its own `music.bpm/beatsPerBar/bars/loopSeconds`
   (zones run 75–108 BPM, bosses 90–160 BPM; `mus_combat_general` is 120 BPM and
   `mus_combat_trenches` 90 BPM = `mus_zone_trenches`). The combat layer **layers bar-synced only
   when its bpm and beatsPerBar equal the explore track's**; otherwise the director crossfades
   explore → combat over 1.5 s quantised to the explore track's next bar (the `layerSafe:false`
   path) and back. `MUSIC` has no global bpm.
4. **Boss p1/p2 share bpm and meter but not necessarily length.** On phase change p2 starts at
   `(p1 offset mod p2 loop length)` snapped down to a bar boundary. Each p2 was generated with its
   chosen p1 take as an audio style reference.
5. **Region table** comes from `docs/audio/manifest/regions.json` (21 rects; `indoor` regions
   play the zone loop through a ~1.8 kHz low-pass at −3 dB; no separate region music). WP2 turns it
   into `src/audio/regions.ts` data (client-only).
6. **Music metadata after processing:** the final loop length/bars measured by
   `process-audio.mjs --loop --bpm` are written back into the sound map's `music` block; the
   director must read them from the manifest, never assume.

## 1. Current state and problems

What ships today is about 270 lines of code: `src/audio/config.ts`, `cues.ts` and `sfx.ts` (SQ1 §1.1). There are 8 synthesised oscillator cues, played from `main.ts:1038` at tick time. No audio files exist anywhere (SQ1 §2).

| # | Problem | Ref |
|---|---|---|
| P1 | One master gain. No buses, no limiter, no ducking, no per-bus volume. A stack of cues in one tick can sum above 1.0 and clip. Volume is set with `.value` (zipper) on a linear scale. | SQ1 §1.2, §1.7 |
| P2 | Only the local player is heard. Enemies, other players, Sprotos, footsteps, the player's own shots and swings, teleports, telegraphs, ambience and music are all silent. | SQ1 §1.3, SQ2 §0, SQ4 §0 |
| P3 | AV sync is wrong. Ranged hit and hurt sounds play before the tracer lands (`main.ts:1064-1068`). The melee impact plays before the swing reaches it (k=0.55 ≈ 286 ms). The mining sound follows the sim's success roll, not the pick strike. | SQ2 §0 defects 1, 2, 6 |
| P4 | Text coupling. `purchase` is a regex on "You buy/sell", sell plays the buy chime, and the settings preview plays the coin chime. | SQ3 §0 bugs 1–3 |
| P5 | No UI sounds at all: tabs, menus, bank, terminal, dialogue, trade, PMs, errors. | SQ3 §0 |
| P6 | Lifecycle gaps. The context is never suspended on a hidden tab, iOS `interrupted` is not handled, and a controller-only session probably never unlocks (synthetic events are not user activation). | SQ1 §1.5, §1.6 |
| P7 | No music director, no zone or region identity, no boss tension. Indoor zones look the same as outdoor ones (one sky, no weather), so sound must carry "indoors". | SQ4 §0, §7.1 |
| P8 | Constraints a new engine must respect. A 404 or decode error that reaches `console.error` or an unhandled rejection fails `e2e/smoke.spec.ts`. Files under 4 KB would be inlined into the 1,018 KB main chunk. Caddy caches only `.ogg/.m4a/.mp3` among audio extensions. | SQ1 §2, §3.2, §3.3 |
| P9 | Boss beats are only text messages. Online, `flee`, `shout` and `sludge` are not on the wire. A sludge telegraph that misses emits nothing when it lands. | SQ4 §4a, §7.3–4 |

The audits found two server and sim defects. Both are out of scope here; see Appendix B.

- Bystanders never receive the killing-blow `hitsplat`/`death` (SQ2 defect 5).
- The `teleport` event has no consumer (SQ2 defect 4). That one the client can fix without touching the sim.

---

## 2. Target architecture

### 2.1 Principles

- **Client-only and never authoritative.** Nothing in the sim, the netcode or the tick waits on audio or branches on it.
- **Two layers.**
  - An **eager facade**, small and in the main chunk. It holds settings, the synth fallback, the AudioContext and buses, and the UI sound sink.
  - A **lazy runtime**, loaded with a dynamic `import('./runtime')` on the first user gesture or the first game frame, whichever comes first. It holds the manifest, loader, voice manager, director, ambience and trigger tables.
  - Until the runtime is ready, the facade plays the legacy `cuesFor` + synth path exactly as today. If the runtime chunk fails to load, the game simply keeps that path.
- **Pure mapping.** Every function that turns events, messages or state diffs into trigger calls is pure and unit-tested, in the same way as `cuesFor`. Side effects live only in the engine, player, director sink and ambience manager.
- **Never silent, never broken.** A trigger resolves to a manifest entry. If that entry's file is missing or fails to decode, the entry's synth `fallback` cue plays, but only for the local player's own sounds. Otherwise the call is a silent no-op.
  - Missing or failed files never use `console.error`. At most one `console.warn` per id, and only in DEV.
  - Every promise is caught.
- **Zero audio bytes before the first gesture or the first game frame.** Nothing in boot awaits audio.

### 2.2 Module layout (`src/audio/`)

Legend: **E** = eager (main chunk), **L** = lazy runtime chunk. "Owner" is the work package in §6.

| File | E/L | Owner | Purpose |
|---|---|---|---|
| `config.ts` | E | P0 | All tunables: `AUDIO` (existing), `MIX`, `VOICES`, `VARIATION`, `SPATIAL`, `LOADER`, `MUSIC`, `AMBIENCE`, `TIMING` (values in §3–§5). Also keeps the `CUES` synth table. |
| `types.ts` | E | P0 | Shared types: `BusId`, `SfxGroup`, `ScopeId`, `Where`, `TriggerCall`, `DirectorInput`, `MusicCommand`, `MusicState`, `BossBeat`, `AudioWorld`, `ManifestEntry` (inferred from zod). Types only. |
| `catalog.ts` | E | P0 | `TRIGGERS` = `[...GAMEPLAY_TRIGGERS, ...UI_TRIGGERS, ...MUSIC_TRIGGERS]`, plus `IGNORED_TRIGGERS`. Template families such as `` `combat.fire.${string}` `` are listed as prefixes. |
| `catalog.gameplay.ts` | E | WP3 | Gameplay trigger names (Appendix A.1–A.4). |
| `catalog.ui.ts` | E | WP4 | UI trigger names (Appendix A.6). |
| `catalog.music.ts` | E | WP2 | Music, stinger and boss trigger names (Appendix A.5). |
| `uiSound.ts` | E | P0 | `uiSound(trigger, opts?)` and `setUiSoundSink(fn)`. UI files call this; the facade installs the sink. Needs no wiring through `main.ts`. |
| `settings.ts` | E | WP1 | `loadAudioSettings`/`saveAudioSettings` (moved out of `sfx.ts`), with per-bus levels and legacy-key compatibility (§2.13). |
| `sfx.ts` | E | WP1 | The synth player for `CUES`. It now plays into a given `AudioNode` (a bus) and keeps the 70 ms per-cue gap. No context ownership and no settings. |
| `engine.ts` | E | WP1 | `AudioEngine`: one AudioContext, the bus graph, limiter, duck manager, music low-pass, unlock/resume, `visibilitychange`, the iOS `interrupted` state. The bus graph is small and eager, so the synth fallback shares the same context and buses. |
| `system.ts` | E | WP6 | `createAudioSystem()`, the facade `main.ts` talks to (§2.15). It routes to the legacy path or to the runtime and owns the previous-state snapshot. |
| `runtime.ts` | L | WP6 | The lazy entry. It wires the manifest, loader, player, director, ambience and trigger functions into the facade. |
| `cues.ts` | E | (frozen) | Legacy `cuesFor`. Unchanged; used before the runtime loads. |
| `sound_manifest.json` | L | audio lead (seeded by P0) | AUDIO_SPEC §7 entries, with the additions in §2.7. |
| `manifest.ts` | L | WP1 | Zod schema, `parseManifest()` (never throws: an invalid manifest means synth-only), and a trigger → entry index with hierarchical resolution. |
| `loader.ts` | L | WP1 | Glob URL map, format choice, scopes, fetch queue, decode cache, LRU memory cap, unload. |
| `voices.ts` | L | WP1 | Voice manager: per-sound `maxInstances`, per-bus and per-group caps, priority, steal-oldest, same-id gap. Variation: round-robin without repeats, pitch and gain jitter. |
| `spatial.ts` | L | WP1 | PannerNode factory (HRTF or equalpower rules), listener sync with a fallback for the old API, distance cull. |
| `player.ts` | L | WP1 | `SoundPlayer.play(call: TriggerCall)`: resolve → variant → voice → schedule, or fallback. Also `loop(id, where)` and `stopLoop(handle)` for beds and emitters. |
| `triggers.ts` | L | WP3 | Pure `combatTriggers(events, ctx)`: SimEvents → `TriggerCall[]`, with timing (§2.10). |
| `messageTriggers.ts` | L | WP3 | Pure gameplay chat-text → triggers (gathering, spin, eat/drink, dry fire, loot, gate, locked). |
| `stateDiff.ts` | L | WP3 | Pure `snapshot(state)` and `gameplayDiff(prev, next, content)`: equip/unequip, drop/pickup, respawn, teleport cast/arrive, summon/dismiss, node deplete/respawn. |
| `creatures.ts` | L | WP3 | Enemy defId → vocal family (13 families, SQ4 §3c). Sproto defId → voice. |
| `weapons.ts` | L | WP3 | Weapon item id → fire, swing and impact family (§A.1). |
| `surfaces.ts` | L | WP3 | Terrain legend id (plus zone and object overrides) → footstep surface. |
| `animSounds.ts` | L | WP3 | Pure `AnimEvent` → `TriggerCall`. |
| `uiTriggers.ts` | L | WP4 | Pure UI diffs and maps: interface open/close, quest start/step, wallet, error allow-list, online `ChatOut` → triggers. |
| `voiceBlips.ts` | L | WP4 | Synthesised gibberish blips for dialogue lines (6 timbres, hashed from the NPC id). No files and no real voices. |
| `director.ts` | L | WP2 | `MusicDirector` state machine with an injected clock and an injected command sink (§3). |
| `musicContext.ts` | L | WP2 | Pure `musicInput(state, content, memory, nowMs)`: boss detection, phase, combat and low-health hysteresis. |
| `bossBeats.ts` | L | WP2 | Pure boss beat detection from messages and telegraphs (`BossBeat[]`). |
| `musicSink.ts` | L | WP2 | Applies `MusicCommand`s to the engine and player: tracks, layers, stingers, filter, rate. |
| `regions.ts` | L | WP2 | Client-only `REGIONS` table plus `regionAt(zoneId, x, z, prev)` with hysteresis. |
| `emitters.ts` | L | WP2 | `EMITTERS` table (object defId → loop) plus a water-cluster finder. |
| `ambience.ts` | L | WP2 | `AmbienceManager`: zone and region bed crossfades, emitter activation, idle creature vocals. |

Render hook (in the render layer, not in audio):

| File | Owner | Purpose |
|---|---|---|
| `src/render/animEvents.ts` | P0 | The `AnimEvent` union and `setAnimEventSink(fn \| null)` / `emitAnim(e)`. No audio import. |
| `src/render/entities.ts` | WP3 | Emits `AnimEvent`s from `drive()`, `updatePlayer()` (work strikes), `updateObjects()` (deplete/respawn), `updateGroundItems()` (new item mesh) and `updateEnemies()` (respawn). |
| `src/render/animate.ts` | WP3 | Exports the timing constants it already has: `ATTACK_MS`, `SWING_HZ=1.1`, `SWING_STRIKE_U=0.78`, `HAMMER_HZ=1.8`, `HAMMER_STRIKE_U=0.75`, `MELEE_IMPACT_K=0.55`, `MELEE_SWING_K=0.35`, `JAB_PEAK_K=0.3`, `LUNGE_PEAK_K=0.5`, `FALL_MS=450`. Pose logic does not change. |

### 2.3 Data flow

```
 SimEvents (per shown tick) ─┐
 chat messages (in events) ──┤                 ┌─ triggers.ts / messageTriggers.ts ─┐
 state before/after ─────────┼─► system.tick ──┤─ stateDiff.ts / uiTriggers.ts ─────┼─► TriggerCall[] ─► player.play ─► voices ─► bus
 flight map (Tracers.fire) ──┘                 ├─ bossBeats.ts ──► director.beat     │                      │ spatial (panner)
                                               └─ musicContext.ts ► director.update  │                      ▼
 AnimEvents (render drive) ────► system.anim ──► animSounds.ts ──────────────────────┘     master ◄─ ui/voice/sfx/ambience/music
 DOM handlers ─► uiSound() ────► system.ui  ───────────────────────────────────────────►    │
 frame ─► system.frame ─► listener sync, ambience.update(region, emitters), director.update(clock)      limiter ─► destination
```

### 2.4 `engine.ts`: context, buses, limiter, ducking, lifecycle

```
master gain ─► DynamicsCompressor(limiter) ─► destination
  ├─ music    : level ─► duck ─► lowpass(Biquad, 22 kHz idle) ─► master
  ├─ ambience : level ─► duck ─► master
  ├─ sfx      : level ─► duck ─► master   (sub-groups player/enemy/boss/world: one gain each, for caps and the final-blow duck)
  ├─ ui       : level ─► master            (never ducked)
  └─ voice    : level ─► duck ─► master
```

- **Limiter:** threshold −6 dB, knee 3 dB, ratio 8, attack 3 ms, release 250 ms (`MIX.limiter`).
- **Levels:**
  - The user's master level drives `master.gain`. Music, ambience and sfx drive their own bus level. `ui` and `voice` follow the sfx level.
  - Mute sets master to 0.
  - Level changes ramp with `setTargetAtTime(value, t, MIX.volumeRampSec=0.05)` and never use a `.value` step.
  - The perceptual curve is `gain = level²`. The UI shows level × 100%.
- **Duck manager:** `duck(bus, db, { attackSec=0.03, holdSec, releaseSec=0.3, key })`.
  - Active ducks combine by taking the **minimum** gain, not by stacking.
  - It re-targets the duck node with `setTargetAtTime`.
  - A `key` replaces an earlier duck with the same key, such as `dialogue`, `heckle` or `pause`.
- **Music low-pass:** `setMusicLowpass(hz, rampSec)`. Used by `low_health` (1200 Hz), pause (800 Hz) and indoor regions (3500 Hz).
- **Unlock:**
  - `unlock()` creates the context lazily on the first call, as `Sfx.unlock` does today, and calls `resume()` when the state is `suspended` or `interrupted`.
  - The capture listeners for `pointerdown` and `keydown` stay attached permanently (cheap), so iOS interruptions recover on the next touch.
  - Also try on `gamepadconnected` and on the first real pad button press via `GamepadInput`. Pad input is not user activation, so this may fail, and the failure is swallowed.
  - The context is never created before a gesture, so Chrome's autoplay warning never appears.
- **`visibilitychange`:**
  - Hidden: ramp master to 0 over 0.1 s, then `ctx.suspend()`.
  - Visible: `resume()`, then ramp to the user level over 0.3 s.
  - The engine registers the listener itself, on an injected `doc` (testable).
  - Online, the backlog rule (`eventsToShow`) already drops stale events, and the director re-evaluates on the next frame.
- **Pause** (offline `pauseClock` or tab lock): `setPaused(true)` applies `duck(music,-10,'pause')`, `duck(ambience,-10,'pause')` and a music low-pass of 800 Hz. Ticks stop, so no new world sounds arrive.
- **No `navigator.audioSession` override** **(decision)**. We respect the iOS silent switch.
- **No Web Audio:** `makeContext` returns null and every call is a no-op that returns false (as today).

### 2.5 `voices.ts`: voice manager and variation

- **One `Voice` record per started source:** `{ id, bus, group, priority, startedAt, node, stop() }`.
- **Admission order:**
  1. distance cull (positional, more than `SPATIAL.cullTiles=20` tiles away: drop);
  2. same-id gap (`VOICES.sameIdGapMs=40` per id and source entity);
  3. per-sound `maxInstances` (manifest, default 4);
  4. per-group cap;
  5. per-bus cap;
  6. global cap (48).
- **When a cap is full:** steal the **oldest** voice in that pool whose priority is ≤ the new priority (fade it out over 15 ms). If there is none, drop the new sound. A drop returns `false` and is not an error.
- **Distance lowers priority:** a positional voice more than 12 tiles away has −10 priority.
- **Variation:**
  - Entries with `variants > 1` use a shuffle bag per id. A new bag never starts with the last variant played.
  - Every play gets `playbackRate = 1 ± jitter` and `gain = gainDb ± 1.5 dB` (uniform).
  - Jitter is `pitchJitter` from the manifest. Defaults: 0.03; 0.06 for footsteps, impacts and skilling.
  - The randomness source is injectable (`rand: () => number`) for tests.
  - Music, stingers and ambience beds get no jitter.

### 2.6 `spatial.ts`: 3D

- **Listener:** placed at the **player's interpolated position** (`view.entities.playerPosition`, y = 1.6) and oriented by the **camera yaw** (`cam.yawRad`): forward = camera forward projected on xz, up = +Y.
  - Using the camera position would make every source sound far away, because orbit distance and zoom vary. This setup gives OSRS-like "sound around the character" with correct left/right relative to the view.
  - Use `listener.positionX/forwardX` AudioParams (`setTargetAtTime`, tau 0.02) when present. Otherwise fall back to `setPosition`/`setOrientation` (older Firefox and Safari).
- **Coordinates:** 1 unit = 1 tile (x = tile x + 0.5, z = tile y + 0.5).
- **Sources:** `PannerNode` with `distanceModel 'inverse'`, `refDistance 3`, `maxDistance 24`, `rolloffFactor 1.2`.
  - **HRTF** for boss sounds and for any voice within 6 tiles with priority ≥ 60, at most 8 HRTF voices at once. **Equalpower** otherwise.
  - Position is set at start. Loops that follow an entity, such as Captain Motion's run loop or the player's skilling loops, are re-positioned each frame by `positionOf(id)`.
- **Non-positional:** the local player's own footsteps, attacks, hurt sounds, skilling, items, all UI, music and stingers. These stay centred and full.

### 2.7 `sound_manifest.json` and `manifest.ts`

The manifest follows AUDIO_SPEC §7, with these additions **(deviation, documented in DECISIONS.md)**:

```jsonc
{
  "version": 1,
  "sounds": [
    {
      "id": "sfx_hit_shot",
      "bus": "sfx",
      "group": "enemy",                     // player | enemy | boss | world (sfx only)
      "files": ["audio/sfx/sfx_hit_shot_01.ogg", "audio/sfx/sfx_hit_shot_01.m4a",
                "audio/sfx/sfx_hit_shot_02.ogg", "audio/sfx/sfx_hit_shot_02.m4a"],
      "variants": 2,
      "loop": false,
      "priority": 60,
      "maxInstances": 4,
      "gainDb": 0,
      "pitchJitter": 0.06,
      "scope": "core",                      // ui | menu | core | zone:<zoneId> | boss:<bossMusicId> | combat:a | combat:b
      "triggers": ["combat.impact.shot"],
      "fallback": "hit",                    // optional CueId: synth stand-in (local player's own sounds only)
      "status": "planned",                  // planned | synth | new | existing
      "music": { "bpm": 120, "beatsPerBar": 4, "bars": 32, "layerSafe": true },  // mus_* and stg_* only
      "source": { "generator": "elevenlabs", "...": "AUDIO_SPEC §7 record" }
    }
  ]
}
```

- **`status`:**
  - `planned` (new): no files yet. The entry resolves, plays its `fallback` or nothing, and the coverage test passes.
  - `synth`: fallback only, by design.
  - `new` and `existing`: the files must exist.
  - P0 seeds one `planned` entry per sound id in Appendix A. The audio lead flips entries to `new` as files land.
- **Paths:** `files` paths are relative to `src/assets/`. Variant numbers come from the `_NN` suffix, and each variant needs both `.ogg` and `.m4a`.
- **Trigger resolution is hierarchical.** For example, `creature.attack.sludge.enemy_sludge_mother` resolves through these steps, and the first entry that claims a name wins:
  1. `creature.attack.sludge.enemy_sludge_mother`
  2. `creature.attack.sludge`
  3. `creature.attack`

  So content-derived triggers (weapons, enemies, surfaces) always resolve, and a specific sound can be added later with no code change.
- **`parseManifest()`:** zod schema; it also checks:
  - unique ids;
  - every trigger claimed at most once;
  - the prefix matches the bus;
  - `variants` × 2 = `files.length`;
  - `music` metadata is present on `mus_*` entries.

  On failure it returns `null`, the runtime stays synth-only, and there is one DEV `console.warn`.
- **Loading:** the runtime imports the manifest as JSON inside the **lazy** chunk, so the `source` records never enter the main chunk.

### 2.8 `loader.ts`: URLs, scopes, decode cache

- **URL map:**

  ```ts
  const URLS = import.meta.glob('../assets/audio/**/*.{ogg,m4a}', {
    query: '?url&no-inline', import: 'default', eager: true,
  }) as Record<string, string>;   // key '../assets/audio/sfx/x_01.ogg' → normalised 'audio/sfx/x_01.ogg'
  ```

  - **`eager: true`**: the URLs are plain strings inside the lazy runtime chunk. A non-eager glob would emit one tiny JS chunk per sound file.
  - **`?url&no-inline`**: hashed `assets/<name>-<hash>.ogg`, which Caddy's `@hashed_media` rule caches. Never base64-inlined.
  - A manifest file that is **not in the map counts as missing**: no fetch (so no 404 and no console error), and the entry falls back.
- **Format choice:**
  - `new Audio().canPlayType('audio/ogg; codecs="opus"')` → `ogg` if it returns `probably` or `maybe`, else `m4a`.
  - If an ogg decode fails, retry once with m4a, then mark the entry `failed`.
- **Scopes:** ref-counted `acquire(scope)` / `release(scope)`.

  | Scope | Contents | When fetched |
  |---|---|---|
  | `ui` | all `ui_*`/`shop_*` | first gesture (world select) |
  | `menu` | `mus_menu` | first gesture while on world select |
  | `core` | player footsteps, weapons, impacts, hurt/death/poof/bodyfall, items/equip/eat, skilling, Sproto, heartbeat, `stg_level_up/quest_complete/victory/defeat/world_enter` | first game frame |
  | `zone:<id>` | that zone's beds, emitters, creature families present, `mus_explore_<zone>`, its combat layer | first game frame (start zone); `zoneChanged` (new zone) |
  | `combat:a` / `combat:b` | `mus_combat_light_a/b` | with any zone scope that uses it |
  | `boss:<bossMusicId>` | p1/p2 themes, boss SFX, intro stinger | a live boss enemy within `LOADER.bossPreloadTiles=14` of the player, or at engagement |

- **Fetch queue:**
  - At most 4 parallel fetches (`LOADER.maxParallel`).
  - Priority order: ui > core > current zone (beds and SFX before music) > boss > combat layer.
  - With `navigator.connection?.saveData`, skip `mus_*`, `amb_*` beds and `menu`. SFX and UI still load.
- **Bytes before unlock:** fetched `ArrayBuffer`s are held until the context exists, then decoded. Decoding uses `decodeAudioData` on a copy only when a retry is possible.
- **Decode cache:** `Map<file, AudioBuffer>`.
  - The decoded-memory cap is `LOADER.decodedMaxSec=300` stereo-equivalent seconds (≈110 MB at 48 kHz float). Above it, evict the least-recently-used buffer that is not playing and whose scope is not acquired.
  - When the director enters `boss_p1`, it releases the explore track and combat layer. They re-decode from the HTTP cache on the way back (§3.4), so a boss fight peaks at about 45 MB of decoded music.
- **Unload:** releasing a `zone:` scope keeps its buffers for `LOADER.zoneGraceMs=60000`, for back-and-forth trips such as Treasury ↔ Bunker hatch, then drops them.
- **API:** `ready(id): boolean`, `whenReady(id, timeoutMs): Promise<boolean>` (never rejects), `buffer(id, variant)`.

### 2.9 `player.ts`

- **`play(call: TriggerCall): boolean`:**
  1. resolve the trigger to an entry;
  2. if the entry has a decoded buffer, admit it through `voices`; otherwise, if `call.self` and the entry has a `fallback`, play the synth cue on the same bus (one per cue per tick, as in `cuesFor`); otherwise return false;
  3. schedule at `ctx.currentTime + delayMs/1000`;
  4. if the call carries `where`, create a panner.
- **`loop(id, where?)`** returns a handle with `setGain(db, rampSec)`, `setPosition(x, z)` and `stop(fadeSec)`. Ambience and the director use it.
- **Music** uses `MusicSink` (WP2), which builds sources directly so it can set exact start offsets for layer sync.

```ts
// types.ts (P0)
export type Where = { entityId: string } | { x: number; z: number };
export interface TriggerCall {
  trigger: string;          // dotted name, Appendix A
  delayMs?: number;         // from "now" (the frame that handled the tick)
  where?: Where;            // omitted → non-positional
  self?: boolean;           // the local player's own sound: allows synth fallback, non-positional
  priority?: number;        // overrides the manifest priority (e.g. others' combat → 40)
  gainDb?: number;          // added to the entry's gainDb (heavy hurt +3, others' footsteps −10)
}
```

### 2.10 Trigger layer and animation-synced hooks

**`combatTriggers(events, ctx)`** lives in `triggers.ts` and is pure. `ctx` is:

```ts
interface TriggerContext {
  selfId: string;                                   // PLAYER_ID ('player'), also online (replica maps it)
  sprotoId: string;                                 // SPROTO_ID
  kindOf(id: string): 'self' | 'sproto' | 'enemy' | 'other' | 'otherSproto' | 'npc' | null;
  enemyDef(id: string): { defId: string; family: string; boss: boolean; hp: number; type: string } | null;
  weaponOf(attackerId: string): string | null;      // local equipment, or the 4th field of an other's `look`
  sprotoDef(id: string): string | null;
  flightMs(targetId: string): number | undefined;   // the flight map main.ts builds from Tracers.fire
  splashDelayMs: number;
  maxHp(id: string): number;
}
```

The hook points and their exact timing:

| Beat | Source | Delay | Trigger |
|---|---|---|---|
| Gun, staff or cannon **launch** | `attack` (style gun/magic/explosive) | 0 (muzzle flash) | `combat.fire.<weaponId>`; enemies `creature.attack.<family>`; Sproto `sproto.attack.<defId>` |
| Rock throw release | `attack` style rock | `THROW_RELEASE_MS` (≈208) | `combat.throw` |
| Melee **swing whoosh** | `attack` style melee, armed | `ATTACK_MS×0.35` ≈ 182 ms | `combat.swing.<weaponId>` |
| Melee **impact** | `hitsplat` on a target struck by melee this tick | `ATTACK_MS×0.55` ≈ 286 ms (unarmed 0.3 = 156; blob/wraith lunge 0.5 = 260) | `combat.impact.melee` / `combat.miss.melee` / `combat.block` |
| Ranged/magic/rock **impact** | `hitsplat` with `flightMs(target)` | the **flight ms returned by `Tracers.fire`** (see note) | `combat.impact.(shot\|magic\|rock)` / `combat.miss.shot` |
| Explosion | explosive `attack` | flight ms; splash hitsplats use `splashDelayMs` | `combat.explode` (+ heavy duck) |
| Player hurt | `hitsplat` on self > 0 | same delay as its hitsplat | `combat.hurt.player` (+3 dB if damage ≥ 20% max HP) |
| Death **poof** | `death` of a non-player | `flightMs ?? 0` | `combat.poof` + `creature.death.<family>` |
| Death **body fall** | `death` | delay + `FALL_MS` (450) | `combat.bodyfall` (humanoids) / `combat.splat_settle` (blobs) |
| Player death | `death` of self | 0; fall +450 | `combat.death.player` (fallback `death`) |
| Sludge telegraph | `telegraph` | 0 → pour; `(landsAtTick − tick)×600` → splat (hit **or** miss) | `boss.sludge.pour`, `boss.sludge.splat` |
| Teleport cast | `teleport` | 0 | `world.teleport.cast` (fixes SQ2 defect 4 client-side) |
| Level-up, quest complete | `levelUp`, `questComplete` | 0 | `stg.level_up`, `stg.quest_complete` (fallbacks `levelUp`, `questComplete`) |

Notes on these rows:

- **Projectile impacts.** Decision 9 is met by scheduling on the AudioContext clock at `now + flightMs`. That is the same moment the hitsplat appears and `onArrive` would fire, but sample-accurate and independent of the frame rate. `Tracers.fire`'s `onArrive` stays unused, which avoids one frame of lag and a closure per shot.
- **Other entities' combat.** For `kindOf ∈ {enemy, other, otherSproto}`, calls carry `where: {entityId}` and `priority` 40, or 60 when the target is self or own Sproto. This **deliberately reverses** the "only the local player makes noise" rule (DECISIONS.md "Sound effects"). The cap of 6 creature voices and the 20-tile cull keep a busy world calm.

**`messageTriggers(events)`** is pure and takes gameplay messages only. It matches the existing sim strings (gather success per skill, spin success/fail, "You eat"/drink verbs, out-of-ammo warning, "You loot N Tickets.", barricade squeeze, `lockedMessage`s, "calls for backup!"). Every regex is pinned by a **copy-drift test** that runs the real sim code path and asserts that the trigger fires (§6, WP3). Rewording a sim line then fails a test instead of silently muting a sound.

**`gameplayDiff(prev, next, content)`** is pure. It takes a small `AudioSnapshot` captured after each shown tick: equipment ids, inventory counts, `dyingUntil`, `teleport`, sproto id, depleted object ids, ground item ids near the player. It emits:

- equip/unequip by slot;
- pickup (inventory up while a ground item near the player vanished);
- drop (a new ground item on the player's tile while inventory went down);
- respawn (`dyingUntil` non-null → null);
- teleport arrival;
- summon/dismiss.

**Render `AnimEvent`s** (`src/render/animEvents.ts`, emitted by `EntityRenderer`):

```ts
export type AnimEvent =
  | { kind: 'step'; id: string; x: number; z: number; running: boolean; motion: 'legs' | 'walk' | 'hop' }
  | { kind: 'workStrike'; anim: 'swing' | 'hammer'; skillId: string; x: number; z: number }
  | { kind: 'workLoop'; skillId: string | null }            // gesture loop started (skill) / stopped (null)
  | { kind: 'snap'; id: string; x: number; z: number }       // moved ≥ TELEPORT_DISTANCE in one frame
  | { kind: 'objectState'; id: string; defId: string; depleted: boolean }
  | { kind: 'groundItem'; id: string; x: number; z: number }  // new ground-item mesh
  | { kind: 'enemyRespawn'; id: string; defId: string; x: number; z: number };
```

- **Footsteps:** in `drive()`, compare the phase before and after it advances.
  - Legged and jointed humanoids: one `step` each time `floor((phase − π/2)/π)` increments. That is heel strike, from `gait.ts:258` with `foot()` u=0.
  - Hop and walk blobs: each time `floor(phase/π)` increments (landing).
  - Float actors: none.
  - `running = steps.length > 2`.
  - Teleport-sized jumps already skip the phase advance and emit `snap` instead.
  - The helper `footfallsBetween(before, after, motion)` is exported for tests.
- **Surface:** `surfaces.ts` maps the zone legend at `floor(x), floor(z)`:
  - grass → `grass`, path → `dirt`, floor → `stone` (in `zone_ranch`: `wood`), carpet → `carpet`, mud → `mud`, duckboard → `wood`, concrete → `concrete`;
  - object override: `obj_great_rug` → carpet;
  - 7 surfaces × 4 variants.
  - The local player's steps play at −6 dB, non-positional. Others' steps play at −10 dB, positional, priority 30, and only within 10 tiles.
- **Work strikes:** in `updatePlayer()`, with `t = now/1000`, emit `workStrike` when `frac(t × SWING_HZ)` crosses `0.78` (swing, about every 909 ms), or when `frac(t × HAMMER_HZ)` crosses `0.75` (hammer). Use the shared helper `crossed(t0, t1, hz, at)`. These are the only skilling impact sounds (decision 8). The sim's success adds a separate small `skill.<skill>.success` layer.
- **Gesture loops:** fundraising, lobbying and spin emit `workLoop` start and stop; the runtime holds one quiet loop.
- **Others:** `objectState`, `groundItem` (drop thud near the player, loot thud at a kill tile) and `enemyRespawn` (spawn squelch, positional).

The render layer never imports audio. The facade installs the sink with `setAnimEventSink` in `attach()`. With no sink, `emitAnim` is a no-op, so render tests are unaffected.

### 2.11 `director.ts`

See §3. The interface:

```ts
export interface MusicClock { now(): number }                 // seconds, AudioContext clock (fake in tests)
export class MusicDirector {
  constructor(tracks: TrackTable, clock: MusicClock, sink: (c: MusicCommand) => void);
  update(input: DirectorInput): void;                          // every frame; cheap when nothing changes
  beat(b: BossBeat): void;                                      // from bossBeats.ts
  readonly state: MusicState;                                   // 'silent'|'menu'|'explore'|'combat'|'boss_intro'|'boss_p1'|'boss_p2'|'victory'|'defeat'
  readonly lowHealth: boolean;
  readonly log: readonly string[];                              // "t=12.00 explore→boss_intro (sludge_mother)" (last 50)
}
```

The director never touches Web Audio. It emits commands, and `musicSink.ts` applies them. It knows the start time of every track it started, so it can compute bar boundaries purely.

### 2.12 Ambience (`ambience.ts`, `regions.ts`, `emitters.ts`)

- **Beds:** one base bed per zone, plus an optional region overlay bed.
  - Zone change: crossfade over 2.5 s.
  - Region change: crossfade over 1.5 s, with 1 tile of hysteresis.
  - A region may set `indoor: true`, which gives a music low-pass of 3500 Hz.
- **Regions** use client-only rects from SQ4 §1a. First match wins; otherwise the zone's base bed plays.

  | Zone | Base bed | Regions (rect x0,y0,x1,y1 → bed) |
  |---|---|---|
  | `zone_treasury` | `amb_treasury_outdoor` | hall 23,3,32,20 → `amb_treasury_hall` (indoor); server wings 15,3,21,20 and 34,3,40,20 → `amb_treasury_servers` (indoor) |
  | `zone_trenches` | `amb_trenches_mud` | no-man's land 0,46,39,82 → `amb_trenches_nomansland` |
  | `zone_bunker` | `amb_bunker_room` (indoor) | none |
  | `zone_outside` | `amb_outside_lake` | none |
  | `zone_academy` | `amb_academy_grounds` | great hall 18,15,41,30, library 3,15,16,30, north tower 23,2,36,12 → `amb_academy_hall` (indoor) |
  | `zone_ranch` | `amb_ranch_yard` | ranch house 2,2,8,7 → `amb_ranch_yard` at −8 dB (indoor) |
  | `zone_hatchery` | `amb_hatchery_lawn` | lab 3,2,20,8 → `amb_hatchery_lab` (indoor) |

  That is 12 beds, matching the budget.
- **Emitters** (positional loops on the ambience bus):

  | Object defId | Loop | Notes |
  |---|---|---|
  | `obj_rack_dusty` | `amb_emit_rack_hum` | rate 1.0 |
  | `obj_rack_humming` | `amb_emit_rack_hum` | rate 0.85 |
  | `obj_rack_liquid` | `amb_emit_rack_liquid` | none |
  | any rack with `depletedUntil` set | `amb_emit_rack_overheat` | none |
  | `obj_statue_gremlin` | `amb_emit_fountain` | none |
  | `obj_cauldron` | `amb_emit_cauldron` | none |
  | `obj_crystal_ball` | `amb_emit_crystal` | none |
  | `obj_incubator` | `amb_emit_incubator` | none |
  | `obj_teleport_chamber`, `obj_return_chamber` | `amb_emit_chamber` | none |
  | `obj_flagpole` | `amb_emit_flag` | none |
  | `obj_ranch_camera` | `amb_emit_onair` | none |
  | `obj_terminal` | `amb_emit_terminal` | none |
  | `obj_donor_*` | `amb_emit_party` | silent when depleted |
  | `obj_lobbyist_*` | `amb_emit_deals` | none |
  | `obj_press_podium` | `amb_emit_podium` | none |
  | built `build_farm_*` | `amb_emit_rack_hum` | none |
  | built `build_circle` | `amb_emit_circle` | none |
  | water tiles | `amb_emit_water` | at most 4 emitters, at the centroids of water clusters (flood fill, once per zone) |

  - Emitters start within `radius` + 2 tiles (default radius 8) and stop beyond `radius` + 4.
  - At most `AMBIENCE.maxEmitters=8`, nearest first.
  - Depleted state comes from `objectState` anim events, or from a per-tick check of `depletedUntil`.
- **Idle creature vocals:** each live enemy with `target === null` within 10 tiles gets a random timer of 8–20 s. At most 2 idle vocals play at once (`creature.idle.<family>`).
- **Ducks:** combat lowers ambience by 3 dB, a boss fight by 6 dB and low health by 6 dB (§4).

### 2.13 Settings

- **Storage:** the same key `peoples-bitcoin.audio`, with extra fields:
  - JSON: `{ "volume": 0.5, "muted": false, "music": 0.6, "ambience": 0.7, "sfx": 0.9 }`.
  - `volume` stays the master level, so old saves load unchanged: missing fields take their defaults.
  - Old clients reading a new save still find `volume` and `muted` and ignore the rest, so the format is backward and forward compatible.
- **`SoundControls`** (`src/ui/settings.ts`) keeps every existing member and adds:

  ```ts
  export type SoundChannel = 'master' | 'music' | 'ambience' | 'sfx';
  level(channel: SoundChannel): number;
  setLevel(channel: SoundChannel, level: number): void;
  preview(channel?: SoundChannel): void;   // ui.volume_tick on that bus; music/ambience preview = the bus is already playing, plus the tick
  ```

  `volume`/`setVolume` stay as aliases of master.
- **Controller-friendly UI, with no sliders:**
  - Exchange settings desk: four `stepper` rows (Master, Music, Effects, Ambience) plus the Sound On/Off brass button. The desk also subscribes to `sound.onChange` (fixes SQ1 §1.5).
  - Side tab: the mute toggle plus four compact rows of `− label NN% +` stone buttons.
  - The preview sound becomes `ui.volume_tick` (fixes SQ3 bug 2).
- **Hint:** if the context is still suspended 5 s into the game and a gamepad is connected, show a one-time "Click or press any key to turn on sound" toast (WP4).

### 2.14 Fallback and error policy

| Situation | Behaviour |
|---|---|
| Runtime chunk not loaded yet, or its import failed | Legacy `cuesFor` → synth, exactly as today |
| Manifest invalid | Synth-only. One DEV `console.warn` |
| Entry is `planned` or `synth`, or its files are not in the glob map | `fallback` cue if `call.self`, else silent. No fetch |
| Fetch or decode fails | Retry the other format once, then mark the entry `failed` and treat it like `planned`. DEV `console.warn` once per id |
| Context missing or suspended | `play` returns false and nothing throws |
| Any exception inside audio | Caught at the facade boundary (`try/catch` around `tick`, `frame` and `ui`) |

There is never a `console.error`. A unit test spies on `console.error` across the loader failure paths, and the e2e smoke test enforces it in the browser.

### 2.15 `system.ts`: the facade `main.ts` uses

```ts
export interface AudioSystem {
  readonly controls: SoundControls;                 // for ExchangeSettings and the side tab
  unlock(): void;                                   // gesture listeners; also kicks off the runtime import
  screen(s: 'menu' | 'game'): void;                 // menu music on world select
  attach(world: AudioWorld): void;                  // after the ZoneView exists; installs anim + ui sinks
  startWorld(): void;                               // after the first game frame: acquire core + zone:<id>
  intent(i: Intent): void;                          // remembers the last interact target (portal sounds)
  tick(events: readonly SimEvent[], now: number, shots: ShotTiming): void;  // once per shown tick, after visuals
  frame(now: number): void;                         // listener, ambience, emitters, director clock
  setPaused(paused: boolean): void;
  ui(trigger: string): void;                        // for main.ts-only beats (low HP, kick)
  chat(c: ChatOut): void;                           // online chat channel (PM in, trade, friends)
  debug(): { state: MusicState; log: readonly string[]; scopes: string[]; voices: number };
}
export interface AudioWorld {
  state: GameState; content: Content;
  positionOf(id: string): { x: number; y: number; z: number } | null;
  listener(): { x: number; z: number; yawRad: number };
}
export interface ShotTiming { flight: ReadonlyMap<string, number>; splashDelay: number }
```

`tick()` performs these steps:

1. Capture `next = snapshot(state)`.
2. Collect calls from `combatTriggers`, `messageTriggers`, `gameplayDiff(prev, next)` and `uiDiff(prev, next)`.
3. Compute `bossBeats(events)` → `director.beat`.
4. Compute `musicInput` → `director.update`.
5. Play the calls.
6. Set `prev = next`.

---

## 3. Music director for this game

### 3.1 Tracks and tempo

**Superseded by §0.1:** each track has its own tempo; see §0.1 items 3–4.

- Explore loops are 32 bars (64.0 s).
- Combat layers are 24 bars (48.0 s).
- Combat layers are drums plus a low pulse with **no pitched melody**, so they sit on any zone's key.

This is what lets a combat layer start bar-synced on top of any explore loop.

| Track id | State | BPM / meter / bars | Mood (SQ4 §1c) |
|---|---|---|---|
| `mus_menu` | menu | 120 / 4 / 32 | Exchange-floor title theme |
| `mus_explore_treasury` | explore `zone_treasury` | 120 / 4 / 32 | "Inauguration Day", a pompous cheap-synth march |
| `mus_explore_trenches` | explore `zone_trenches` | 120 / 4 / 32 | "Trench Foot", snare + harmonium, comedic-grim |
| `mus_explore_bunker` | explore `zone_bunker` | 120 / 4 / 32 | "Home Sweet Bunker", a lo-fi music box |
| `mus_explore_world_out_there` | explore `zone_outside` | 120 / 4 / 32 | "First Light", airy pads + whistle |
| `mus_explore_academy` | explore `zone_academy` | 120 / 4 / 32 | "Moonward", harpsichord/celesta/bassoon |
| `mus_explore_ranch` | explore `zone_ranch` | 120 / 4 / 32 | "Sunday Night Ranch Show", banjo + slide |
| `mus_explore_hatchery` | explore `zone_hatchery` | 120 / 4 / 32 | "Launchpad", a bubbly arpeggio |
| `mus_combat_light_a` | combat layer: treasury, outside, academy, ranch, hatchery | 120 / 4 / 24 | Playful drums + pulse |
| `mus_combat_light_b` | combat layer: trenches | 120 / 4 / 24 | Grim snare + low drone pulse |
| `mus_boss_sludge_mother_p1` / `_p2` | boss | 90 / 3 / 30 (60 s) | "Mother of All Dumps", a 3/4 tuba + organ lullaby; p2 adds timpani + detuned brass |
| `mus_boss_wrong_namer_chief_p1` / `_p2` | boss | 120 / 4 / 30 (60 s) | "Order! Order!", a rally march with kazoo brass; p2 adds chant percussion |
| `mus_boss_captain_motion_p1` / `_p2` | boss | 160 / 4 / 40 (60 s) | "Maximum Motion", a galop that never resolves; p2 is busier |
| `mus_boss_bureau_p1` / `_p2` | boss family | 120 / 4 / 24 (48 s) | Bureaucratic organ + typewriter percussion + theremin lead |
| `mus_boss_spectacle_p1` / `_p2` | boss family | 120 / 4 / 24 (48 s) | News-desk brass, club thump, glitch synth |
| `mus_boss_outlands_p1` / `_p2` | boss family | 120 / 4 / 24 (48 s) | Fiddle + celesta adventure, UFO-ish synth on top |
| `stg_world_enter`, `stg_level_up`, `stg_quest_complete`, `stg_victory`, `stg_victory_boss`, `stg_defeat`, `stg_boss_intro_signature`, `stg_boss_intro_family`, `stg_escape`, `stg_barricade_open` | stingers | 4–6 s, metadata `hitAtSec` | That is 10 stingers. `stg_level_up` and `stg_quest_complete` route to the **ui bus** so they are never lost to a music volume of 0; they still duck music |

Boss families:

| Family | Bosses (`enemyDefId`) |
|---|---|
| `bureau` | `enemy_building_inspector`, `enemy_corporate_raider`, `enemy_lockdown_warden` |
| `spectacle` | `enemy_pundit`, `enemy_gatecrasher`, `enemy_rogue_process` |
| `outlands` | `enemy_rugmancer`, `enemy_grizz`, `enemy_extractor` |

The three signature bosses (`enemy_sludge_mother`, `enemy_wrongnamer_chief`, `enemy_captain_motion`) each map to their own id. The mapping is `BOSS_MUSIC` in `musicContext.ts`, and a test checks that every `def.boss` enemy in content is mapped.

**Generation rules (for the audio lead):**

- p1 and p2 of each boss **must share BPM, meter and bar count**, because the phase crossfade is position-locked.
- `process-audio.mjs` trims each loop to exactly `bars × beatsPerBar × 60/bpm` seconds.
- If a generated loop's tempo drifts (beat check fails), set `layerSafe: false`. The director then crossfades instead of layering (§3.3).

### 3.2 States and transitions

`low_health` is a **modifier flag**, not a state. It applies in `explore`, `combat`, `boss_*` and `victory`.

| From | Condition | To | What happens (times on the AudioContext clock) |
|---|---|---|---|
| (start) | `screen('menu')` + unlocked + `mus_menu` ready | `menu` | `mus_menu` fades in over 2 s |
| `menu` | `screen('game')` | `explore` | menu fades out over 1.5 s; `stg_world_enter` (online join, or offline start); explore track starts at bar 1 when ready |
| `explore` | `zoneChanged` / zone id differs | `explore` | old track fades over 2.5 s; new zone track from bar 1 at the next whole second; region `indoor` sets the low-pass |
| `explore` | `combat` true for ≥ 1 tick | `combat` | combat layer starts on the **next explore bar** at bar-aligned offset, fades in over 1 bar; explore ducked −3 dB (`layerSafe:false`: explore position saved, crossfade 1.5 s to the layer track) |
| `combat` | `combat` false for `MUSIC.combatExitMs=6000` | `explore` | layer fades out over 2 bars; duck released |
| `explore`/`combat` | boss engaged (§3.3), first time this life, boss scope ready | `boss_intro` | music ducked to **−18 dB** over 0.3 s; `stg_boss_intro_*` + `sfx_boss_impact_deep` at once; p1 starts at bar 1 at the sting's `hitAtSec`; explore and combat sources stopped when the sting hits |
| `boss_intro` | sting finished | `boss_p1` | intro duck released over 0.3 s; explore/combat buffers released from cache (§2.8) |
| `explore`/`combat` | boss engaged, re-engagement within `MUSIC.bossReintroMs=30000`, or hp share already ≤ 0.5 | `boss_p1`/`boss_p2` | no intro: crossfade 1.5 s quantised to the next bar of the current track |
| `explore`/`combat` | boss engaged but scope not ready | `combat` (held) | wait up to `LOADER.bossReadyTimeoutMs=8000`; then intro if still engaged and hp share > 0.5, else go straight to the phase |
| `boss_p1` | boss hp share ≤ `MUSIC.phaseShare=0.5` | `boss_p2` | `sfx_boss_riser` scheduled so its end lands on the **next p1 bar** (if < riser length away, use the bar after); `sfx_boss_impact_deep` on that bar; p2 starts at the **same loop offset**, p1 fades over 0.5 s; heavy duck −4 dB 250 ms |
| `boss_p1`/`boss_p2` | engaged boss `death` seen (delay = its flight delay) | `victory` | **final blow:** music −30 dB, ambience −20 dB, sfx enemy/world −12 dB for `MUSIC.finalBlowMs=250` from the hit time; then `sfx_boss_death_<id>` + `stg_victory_boss`; boss music fades out over 0.8 s |
| `boss_*` | boss target null for `MUSIC.bossGraceMs=4000`, or zone changed | `explore` | crossfade 2 s to the explore track from bar 1; no sting; boss scope released |
| `combat` | a non-boss fight ends with a kill of the last engaged enemy | `combat` → `explore` | no victory sting for trash mobs (avoids spam) |
| `victory` | stinger ends + 1 s | `explore` | explore track (re-decoded) fades in over 3 s from bar 1 |
| any game state | `death` of self | `defeat` | all music fades out over 1.5 s; `stg_defeat`; layers stopped; low_health off |
| `defeat` | respawn (`dyingUntil` → null) | `explore` | explore track of the (possibly new) zone fades in over 4 s |
| any | `screen('menu')` | `menu` | as at start |

Quantisation:

- `nextBar(t)`: for the track the director started at `t0` with bar length `B`, this is `t0 + ceil((t − t0)/B) × B`. If that is less than `MUSIC.quantizeMinLeadSec=0.15` away, add one bar.
- Stingers quantise to the next **beat** of the playing track.
- Zone and screen changes are scene cuts and are not quantised.

**Low-health modifier:**

- On at hp ≤ 25% of max HP (`MUSIC.lowHealthEnter`); off at ≥ 35% (`lowHealthExit`), or when dead.
- On: music low-pass ramps to **1200 Hz** over 0.4 s, ambience −6 dB, and `sfx_heartbeat_loop` (non-positional sfx bus, −8 dB) starts.
- Off: low-pass back to idle over 0.8 s and the heartbeat fades over 0.5 s.
- The 30% text alarm (`LowHpWatch`) separately plays `ui.hp_low` once.

### 3.3 How the client detects fights, phases and health (no sim changes)

All of this is computed in `musicContext.ts` from client state, which has the same shape offline and in the online replica, plus `bossBeats.ts` from events.

| Signal | Rule | Works online because |
|---|---|---|
| Boss **engaged** | A live enemy (`respawnAt === null`, `hp > 0`) whose def has `boss`, and `target ∈ {PLAYER_ID, SPROTO_ID}`. With several, pick the highest def level. | `tgt` and `hp` are on the wire (SQ4 §4a). Quest bosses are private copies, so only the owner sees them |
| Engagement start | The engaged boss instance id changes from null. An aggro bark with `speaker === def.name` in the same tick is the same beat | as above |
| Phase 2 | `hp / def.hp ≤ 0.5` (the same threshold as `barkOnHurt` and Sludge Mother's `belowHpShare`) | `hp` on wire |
| Boss **defeated** | A `death` event for the engaged instance id (or `message kind 'levelup'` matching `/ is defeated!/` with the boss name, as a backup) | `death` is an area event for the attacker |
| Fight **dropped** | The engaged id goes back to null (target null, player died, zone change) for ≥ 4 s | `tgt` on wire |
| **Combat** (non-boss) | Any live non-boss enemy targets self or own Sproto, **or** `player.action?.action === 'Attack'`, **or** an `attack`/`hitsplat` involving self in the last 4 ticks | all client-visible |
| **Low health** | `player.hp / maxHp(player)` with the hysteresis above; off while `dyingUntil !== null` | own state |
| Player defeat / respawn | `death` with `entityId === PLAYER_ID`; respawn when `dyingUntil` goes non-null → null | own state |

**Boss beats** come from `bossBeats.ts`: message speaker and text, plus the telegraph event. Each regex is pinned by a copy-drift test that runs `src/sim/bossMechanics.ts` and `enemies.ts`.

| Beat | Detection |
|---|---|
| `adds` | `kind 'warning'`, `/ calls for backup!$/` |
| `sludge_pour` | `telegraph` event (`kind 'sludge'`); land time = `(landsAtTick − tick) × TICK_MS` |
| `heckle_shout` | `kind 'npc'`, speaker Wrong-Namer Chief, `/^SAY IT WITH ME/` |
| `heckle_answered` | `kind 'game'`, `/^You call it by its name/` |
| `heckled` | `kind 'warning'`, `/^You let the wrong name stand/` |
| `flee` | `kind 'npc'`, speaker Captain Motion, `/^That's IT! I quit!/` |
| `recover` | `kind 'npc'`, speaker Captain Motion, `/^Second wind!/` |
| `resist` | `kind 'npc'` resist bark of the engaged boss, plus the weakness warning |

### 3.4 Boss tension plans

**Shared by every boss:**

- intro (dip, sting, impact, p1 on bar 1);
- p2 at 50% (riser into hit, locked crossfade);
- final blow (near-silence, death SFX, `stg_victory_boss`);
- per-family creature vocals for aggro, hurt and death;
- `combat.resist` "tink" plus a bark on the wrong weapon.

**Sludge Mother** (`enemy_sludge_mother`, Trenches 20,87; scope `boss:sludge_mother`):

- Intro: `stg_boss_intro_signature` plus a wet, deep gloop under the impact.
- Adds (every 12 ticks, max 3): `sfx_boss_sludge_adds_pop` at her position.
- From 50%, which is both p2 and the start of her mechanic:
  - Each `telegraph` plays `sfx_boss_sludge_pour` at her position: a rising glug that lasts the full land time of 1.8 s. That is the tell.
  - It also plays `sfx_boss_sludge_sizzle` at the centre of the marked tiles.
  - At land time, `sfx_boss_sludge_splat` plays at the tile centre **whether or not it hits**, which fixes the silent miss (SQ4 §7.4). It also applies a heavy duck of −4 dB for 250 ms.
- p2: the intense theme adds timpani.
- Death: a long deflating gloop and drain gurgle (`sfx_boss_death_sludge_mother`), then `stg_victory_boss` and `stg_barricade_open` 1.5 s later.

**Wrong-Namer Chief** (`enemy_wrongnamer_chief`, Trenches 20,49; scope `boss:wrong_namer_chief`):

- `heckle_shout` (every 12 ticks from tick 12):
  - `sfx_boss_megaphone_feedback` (the tell) immediately, then `sfx_boss_megaphone_blat` and a wordless crowd chant loop (`sfx_boss_crowd_chant_loop`) at his position.
  - Music ducks −6 dB (`key 'heckle'`) for the answer window of 8 ticks (4.8 s).
  - `sfx_boss_clock_tick_loop` runs on the sfx bus for the window.
- `heckle_answered`: stop the chant and clock, play `sfx_boss_gavel_order` + `sfx_crowd_hush`, release the duck. A rewarding beat.
- `heckled`: stop the clock, play `sfx_crowd_boo_laugh`, release the duck.
- Adds: `sfx_boss_cardboard_pop` (sockpuppets).
- Death: the megaphone sputters out (`sfx_boss_death_wrong_namer_chief`).
- The chant is never voiced as words; the chat text carries "$BITCON".

**Captain Motion** (`enemy_captain_motion`, Trenches 20,15; scope `boss:captain_motion`):

- Intro: whistle blow plus a starting-pistol crack layered with the sting.
- While engaged, his running footsteps come from the normal `step` anim events, with an extra `sfx_boss_captain_step` override for his defId (louder and faster).
- `flee` (at 10%):
  - `sfx_boss_table_flip` + `sfx_boss_captain_zoom_loop`, which follows his `positionOf` each frame.
  - The director ramps the p2 track's `playbackRate` to `MUSIC.captainFleeRate=1.12` over 1 bar: a comedic chase speed-up.
- `recover`: `sfx_boss_slide_whistle_up` + `sfx_boss_second_wind`; the rate goes back to 1.0 over 1 bar and the zoom loop stops.
- Death: **hard cut to silence for 400 ms** (a longer final-blow hold for him only), then `sfx_boss_death_captain_motion` (sitting-down thump and relieved exhale), then `stg_victory_boss`.
- The flee state is not on the wire. Online it is driven by the message beats, which are, and ended by `recover`, death or a 40-tick (24 s) timeout.

**Families** (scopes `boss:bureau`, `boss:spectacle`, `boss:outlands`):

- Music: the shared base and intense themes, crossfaded at 50%.
- Identity comes from cheap per-boss one-shots on engagement (layered with `stg_boss_intro_family`), on the resist beat and on death:

| Boss | Engage | Resist | Death |
|---|---|---|---|
| Inspector Greysuit | clipboard click + rubber stamp | typewriter ding | stamp "DENIED" thud |
| Corporate Raider | briefcase slam | cash register | ticker-tape flutter |
| Lockdown Warden | stone grind + giant stamp | stamp | huge door slam (`sfx_boss_door_slam`) |
| The Pundit | news-desk sting + mic feedback | mic squeal | applause-sign buzz |
| The Plus-One | party horn + club thump | record scratch | fireworks pop (he fears explosives) |
| Rogue Process | alarm klaxon + modem screech | error beep | shutdown whine |
| The Rugmancer | loom clatter + rug whip | magic fizzle | unravelling "zzzip" |
| The Grizz | cartoon roar | zipper zip (it's a costume) | costume deflate |
| The Extractor | theremin warble + UFO hum | cash drawer "ka-ching" | UFO power-down |

- Adds of the Plus-One, Rugmancer and Extractor use their family vocals and the `adds` beat.
- **Escape payoff:** entering `zone_outside` for the first time (the `quest_way_out` finale) plays `stg_escape` instead of `stg_world_enter` and fades in `mus_explore_world_out_there` from silence over 6 s. This is the game's biggest stinger (SQ4 §5).

---

## 4. Mix: ducking, voice limits, priorities

### 4.1 Ducking rules (attack 30 ms, release 300 ms unless stated; ducks combine by minimum)

| Cause | Bus(es) | Amount | Hold |
|---|---|---|---|
| Dialogue box open (NPC voice blips) | music | −3 dB | while open (`key 'dialogue'`) |
| Heavy impact: explosion, sludge splat, boss phase hit, player death, door slam | music | −4 dB | 250 ms |
| Stinger (`stg_*`) | music tracks (not the stinger itself) | −10 dB | stinger length |
| Boss intro | music | −18 dB (0.3 s ramp) | until the sting hits |
| Heckle answer window | music | −6 dB | 4.8 s or until answered |
| Final blow | music / ambience / sfx enemy+world | −30 / −20 / −12 dB | 250 ms (Captain: 400 ms) |
| Combat state | ambience | −3 dB | while in combat |
| Boss state | ambience | −6 dB | while `boss_*` |
| Low health | ambience; music low-pass 1200 Hz | −6 dB | while flagged |
| Paused (offline menu or desk) | music, ambience; music low-pass 800 Hz | −10 dB | while paused |
| Tab hidden | master | → 0, then `suspend()` | while hidden |
| UI | none | never ducked | n/a |

### 4.2 Voice limits

| Pool | Cap | Notes |
|---|---|---|
| Global | 48 | Hard limit on started sources |
| music bus | 4 | 2 tracks crossfading + layer + stinger |
| ambience bus | 12 | 2 beds crossfading, ≤ 8 emitters, 2 idle vocals |
| sfx bus | 32 | |
| ↳ group `player` | 10 | own attacks, hurt, footsteps, skilling, items |
| ↳ group `enemy` | 12 | creatures, others' combat; creature vocals ≤ 6 of these |
| ↳ group `boss` | 6 | boss mechanics and vocals |
| ↳ group `world` | 8 | world one-shots, others' footsteps, loot, respawns |
| ui bus | 8 | |
| voice bus | 4 | dialogue blips (one speaker at a time) |
| Per sound | `maxInstances` (default 4) | footsteps 6; `sfx_wpn_minigun_fire` 3 (speed 1); UI clicks 2; loops 1 per emitter instance |
| HRTF panners | 8 | further spatial voices use equalpower |

### 4.3 Priorities (higher wins; steal oldest at ≤ new priority)

| Priority | What |
|---|---|
| 100 | stingers (music bus, own cap) |
| 90 | boss attacks, mechanics, vocals, death |
| 80 | local player: attacks, impacts they cause, hurt, death, level-up |
| 70 | UI first press; own Sproto special |
| 60 | enemies engaged with self or own Sproto; their attacks and vocals |
| 50 | own Sproto combat; skilling strikes; items |
| 40 | others' combat (online), unengaged enemies |
| 30 | others' footsteps, idle vocals, world one-shots, respawn squelch |
| 20 | UI repeats (same id within 150 ms), gamepad focus ticks |

A positional sound more than 12 tiles away loses 10 priority. Sounds beyond 20 tiles are never started.

---

## 5. Budgets

### 5.1 Rules

- **The first game frame never waits on audio.**
  - No `await` on audio anywhere in boot.
  - No audio fetch or runtime-chunk request before the first user gesture or the first game frame, whichever comes first.
  - Re-measure the documented cold-boot numbers (30 requests / 2.55 MB to first frame; 48 / 3.90 MB in all; CHANGELOG.md:173) with the CLAUDE_HANDOFF_STATUS.md method and report old and new in the PR and CHANGELOG.
- **Main chunk growth from eager audio code: ≤ 15 KB minified.** That covers the facade, engine bus graph, settings, synth, `uiSound`, catalog names and `animEvents`. Everything else is in the lazy runtime chunk, which must be **≤ 120 KB minified / ≤ 40 KB gzip including the manifest**. Report both from `vite build` output.
- **Formats:** `.ogg` (Opus) + `.m4a` (AAC) only, at the AUDIO_SPEC §6 bitrates. Never `.opus`, `.webm` or `.wav`, which Caddy does not cache as hashed media. Flag to the hub owner that Cloudflare probably does not cache `.m4a` by default (SQ1 §3.2).

### 5.2 Estimated transfer per scope (`.ogg`; Safari's `.m4a` is about 1.3×)

Basis:

- music: 96 kbps ≈ 12 KB/s;
- ambience beds: 80 kbps ≈ 10 KB/s;
- SFX and UI: 64 kbps mono ≈ 8 KB/s plus about 1 KB container each.

| Scope | Contents | Estimate | Budget (test) |
|---|---|---|---|
| `ui` | ~45 UI/shop sounds × ~0.25 s | ~140 KB | **≤ 200 KB** |
| `menu` | `mus_menu` 64 s | ~780 KB | **≤ 850 KB** |
| `core` | 28 footsteps, ~25 weapon/impact files, ~10 hurt/death/poof, ~15 items, ~20 skilling, ~15 Sproto, heartbeat, 5 core stingers | ~700 KB | **≤ 800 KB** |
| `zone:<id>` (largest: treasury, trenches, academy) | explore 64 s (780 KB) + 1–3 beds (250 KB each) + ≤ 6 emitter loops (~80 KB) + creature families (~200 KB) | 1.3–2.3 MB | **≤ 2.5 MB** |
| `combat:a` / `combat:b` | one 48 s layer | ~590 KB | **≤ 650 KB** |
| `boss:<signature>` | p1 + p2 (120 s) + ~10 boss SFX + intro sting | ~1.6 MB | **≤ 1.8 MB** |
| `boss:<family>` | p1 + p2 (96 s) + per-boss one-shots | ~1.3 MB | **≤ 1.5 MB** |
| Any single file | n/a | n/a | **≤ 1.0 MB** |
| All `.ogg` in the repo | ≈ 16 MB music + 4 MB ambience + 1.5 MB SFX/UI | ~21 MB | **≤ 24 MB** (`.m4a` ≤ 30 MB) |

- A typical first offline session (world select → Treasury, no boss) fetches ui + menu + core + `zone:zone_treasury` + `combat:a` ≈ **4.4 MB**, all after the first gesture or frame, streamed in priority order. Beds and SFX are usable within about 1 s on broadband; music follows.
- `dist/` grows from 9.4 MB to about 58 MB with both formats. That has no effect on boot.
- **Decoded memory:** cap 300 stereo-seconds (≈110 MB at 48 kHz). Boss fights peak at about 45 MB of decoded music because explore and combat are released (§2.8).
- **New budget checks**, all in `tests/audio-assets.test.ts`:
  - per-scope byte budgets (above);
  - single-file cap;
  - total caps;
  - every `.ogg` has a `.m4a` sibling;
  - no audio under `public/`;
  - `.ogg` starts with `OggS` and contains `OpusHead`; `.m4a` has `ftyp`.
- Loudness and peak checks run outside CI with `npm run audio:check`, a new script: `node ~/games/audio-overhaul/scripts/process-audio.mjs --check src/assets/audio`. CI has no ffmpeg.

---

## 6. Implementation plan: work packages

**Order:** P0 (one agent, short) → WP1–WP5 in parallel → WP6 (integration).

- **File ownership:** no two packages edit the same file. After P0, `config.ts`, `types.ts`, `catalog.ts`, `uiSound.ts`, `sound_manifest.json` and `src/render/animEvents.ts` are **frozen** until WP6.
- **New tunables:** a package that needs one declares it as a top-of-module `const` marked `// TODO(config)`, and WP6 moves it into `config.ts`.
- **New triggers:** a package adds the name to its own `catalog.*.ts` and lists it in its PR, and WP6 adds the `planned` manifest entry.
- **Shared rules:**
  - Every package runs `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`.
  - Every package confirms `node scripts/simHash.mjs` still gives `45f424b68f4e75ba`, and that no file under `src/sim`, `src/server`, `src/config`, `src/data` or `src/net/protocol.ts` changed.
  - Branches are named `claude/audio-<wp>`.

### P0: contracts (first, serial)

Files:

- `src/audio/config.ts`: add `MIX`, `VOICES`, `VARIATION`, `SPATIAL`, `LOADER`, `MUSIC`, `AMBIENCE`, `TIMING` with every number in §2–§4.
- `src/audio/types.ts`.
- `src/audio/catalog.ts` with empty `catalog.gameplay.ts`, `catalog.ui.ts` and `catalog.music.ts` stubs, each containing its Appendix A list.
- `src/audio/uiSound.ts`.
- `src/audio/sound_manifest.json`: one `planned` entry per sound id in Appendix A, with bus, group, scope, priority, triggers, fallback and music metadata.
- `src/render/animEvents.ts`.
- `src/ui/settings.ts`: **interface only**; add the optional `level`, `setLevel` and `preview(channel?)` to `SoundControls`.
- `tests/audioFakes.ts`: a fake AudioContext with gain, oscillator, buffer source, panner, biquad, compressor, listener (both APIs), `decodeAudioData`, `suspend`/`resume`/`close`, and param automation that records `setValueAtTime`, `setTargetAtTime` and `linearRamp`/`exponentialRampToValueAtTime`. Also a memory store and a fake doc.

Done when typecheck passes and nothing changes at runtime.

### WP1: engine core, loader, manifest, settings

Files:

- `src/audio/engine.ts`, `voices.ts`, `spatial.ts`, `player.ts`, `loader.ts`, `manifest.ts`, `settings.ts` (new);
- `src/audio/sfx.ts` (refactor: synth into a destination node; settings moved out);
- `tests/audio-engine.test.ts`, `tests/audio-loader.test.ts`, `tests/audio-settings.test.ts`;
- `package.json`, **only** to add `"audio:check"`.

Tests:

- **engine:**
  - bus graph and limiter params;
  - squared level curve and ramps;
  - mute;
  - unlock creates the context once and resumes `suspended`/`interrupted`;
  - visibility hidden → ramp to 0 then suspend, visible → resume and ramp;
  - duck combination by minimum and `key` replacement;
  - pause ducks plus the low-pass.
- **voices:**
  - per-sound, group, bus and global caps;
  - steal-oldest at ≤ priority and drop otherwise;
  - same-id gap;
  - distance cull and the priority penalty;
  - a shuffle bag never repeats across 1,000 plays (seeded rand);
  - jitter within ±pitch and ±1.5 dB.
- **spatial:** HRTF vs equalpower selection and the HRTF cap; listener `positionX` path vs the `setPosition` fallback.
- **loader:**
  - glob key normalisation;
  - ogg/m4a choice and retry;
  - a missing file never fetches and falls back;
  - fetch and decode failures resolve `false`, with a `console.error` spy never called;
  - scope ref-count and grace unload;
  - LRU cap respects playing and acquired buffers;
  - at most 4 parallel fetches;
  - bytes held until the context exists;
  - `saveData` skips music and beds.
- **manifest:** the real `sound_manifest.json` parses; duplicate id or trigger → `null`; hierarchical resolution; prefix/bus mismatch → `null`.
- **settings:** see the `tests/audio.test.ts` migration below.

### WP2: music director and ambience

Files:

- `src/audio/director.ts`, `musicContext.ts`, `bossBeats.ts`, `musicSink.ts`, `regions.ts`, `emitters.ts`, `ambience.ts`, `catalog.music.ts`;
- `tests/audio-director.test.ts`, `tests/audio-music-context.test.ts`, `tests/audio-boss-beats.test.ts`, `tests/audio-ambience.test.ts`.

Tests:

- **director (AUDIO_SPEC §8), with a fake clock and a recording sink:**
  - the scenario `menu → explore → combat → explore → boss_intro → boss_p1 → boss_p2 → victory → explore` emits these track changes in order: the −18 dB intro duck, the sting and impact at the same time, p1 at the sting's `hitAtSec`, a riser whose end equals a p1 bar boundary, p2 with the same loop offset, the final-blow duck then `stg_victory_boss`, explore back from bar 1.
  - every quantised `at` sits on a bar or beat boundary of the playing track (±1 ms);
  - the combat layer start offset is bar-aligned; with `layerSafe:false` it crossfades instead;
  - grace: a target drop shorter than 4 s keeps boss music, longer falls back to explore with no sting;
  - re-engagement within 30 s skips the intro;
  - a boss scope that is not ready holds `combat`, then plays the intro or goes straight to the phase;
  - defeat and respawn;
  - zone change crossfade;
  - low-health enter at 25% and exit at 35%: low-pass 1200 and heartbeat on, then both off;
  - Captain flee and recover rate commands;
  - heckle duck on and off;
  - the `log` strings.
- **musicContext:** built with `tests/helpers.ts` / `worldHelpers.ts`.
  - engaged when `target` is `'player'` or `'sproto'`; not when dead or `respawnAt` is set;
  - highest-level boss wins;
  - phase at exactly 0.5;
  - combat hysteresis;
  - `BOSS_MUSIC` maps every `def.boss` enemy in `loadContent()`.
- **bossBeats copy drift:** run the real Sludge telegraph, heckle shout, answer and fail, Captain flee and recover, and adds via the sim (as `tests/boss-mechanics.test.ts` does). Assert each beat is detected from the produced events.
- **ambience:**
  - every region rect lies inside its zone's tile bounds;
  - region lookup with hysteresis;
  - every `EMITTERS` key exists in `content.objects` (or bunker `builds`);
  - emitter on/off radii and the nearest-8 cap;
  - water clusters ≤ 4 per zone;
  - idle-vocal timer bounds and the cap of 2.

### WP3: gameplay triggers and render animation hooks

Files:

- `src/audio/triggers.ts`, `messageTriggers.ts`, `stateDiff.ts`, `creatures.ts`, `weapons.ts`, `surfaces.ts`, `animSounds.ts`, `catalog.gameplay.ts`;
- `src/render/entities.ts` (emit `AnimEvent`s; `drive()` gets the entity id; `workOf()` also returns `skillId`);
- `src/render/animate.ts` (export the timing constants listed in §2.2; no pose changes);
- `tests/audio-triggers.test.ts`, `tests/audio-gameplay-messages.test.ts`, `tests/audio-anim-events.test.ts`.

Tests:

- **triggers:**
  - timing: gun fire at 0; melee swing at 182 and impact at 286; unarmed at 156; blob lunge at 260; ranged impact = flight; rock = flight including the 208 ms release; splash = `splashDelay`; body fall = delay + 450;
  - heavy hurt +3 dB at ≥ 20%;
  - others' and enemies' combat produce **positional** calls at priority 40/60;
  - every weapon in `items.json` resolves to a fire or swing family;
  - every enemy def maps to a creature family;
  - every walkable terrain id maps to a surface;
  - `teleport` → `world.teleport.cast`.
- **gameplay messages (copy drift, via the real sim):**
  - Mining, Fundraising and Lobbying success, and the unpaid-favor warning;
  - spin success and fail;
  - eat and drink;
  - out of ammo;
  - loot coins;
  - barricade squeeze and a locked portal;
  - "calls for backup!".
- **anim events:**
  - `footfallsBetween` counts one footfall per tile (walk and run) for legs, `walk` and `hop`, and zero for `float`;
  - `crossed()` fires once per swing period at u=0.78 and once per hammer period at 0.75;
  - an `EntityRenderer` with a fake sink emits `snap` on a teleport-sized move. Use the existing render test patterns (`tests/gait.test.ts`, `tests/animate-swing.test.ts`).
- Also run `tests/animate-swing.test.ts`, `tests/gait.test.ts` and `tests/projectile-origin.test.ts`; they must stay green unchanged.

### WP4: UI hooks, settings UI, voice blips

Files:

- new: `src/audio/uiTriggers.ts`, `voiceBlips.ts`, `catalog.ui.ts`;
- `src/ui/exchangeDesk.ts`: `brassButton` plays `ui.button` (an optional `sound` arg, `false` to suppress); four channel steppers; subscribe to `sound.onChange`;
- `src/ui/settings.ts`: the per-channel rows;
- `src/ui/overlay.ts`: `ui.menu_open`/`ui.menu_close`/`ui.back`;
- `src/ui/sidepanel.ts`: `ui.tab` after the early return;
- `src/ui/contextmenu.ts`;
- `src/ui/dialogue.ts`: open, next, options, choose, close, voice blips;
- `src/ui/bank.ts`, `terminal.ts`, `exchange.ts`, `trade.ts`, `inventory.ts`, `tabs.ts`, `quickchat.ts`, `pausemenu.ts`, `controlsScreen.ts`, `fullscreen.ts`, `hud.ts`;
- `src/game/onlineExchange.ts` (`shop.exchange_complete` / `shop.denied`);
- `src/game/online.ts` (join ok or failed);
- `tests/audio-ui.test.ts`, `tests/audio-voice.test.ts`.

Implement SQ3 §4's P1 list first, then the P2 rows. UI files call `uiSound('<trigger>')` only, and never import the engine. Changes made through these hooks:

- buy and sell split into `shop.buy` / `shop.sell`;
- the preview becomes `ui.volume_tick`;
- interface open and close come from the `uiDiff` snapshot (bank, terminal, exchange, build);
- quest start and step come from the `player.quests` diff;
- the error allow-list covers "I can't reach that!", full inventory or bank, level requirements, and not enough Tickets → `shop.denied`;
- online chat: `pm_in` → `ui.chat_pm_in`, trade request, completed and declined, friend login and logout;
- a `ui.disconnect` hook is exported for WP6.

Tests:

- **`uiDiff`:** open/close per interface kind; quest start vs step; wallet gain only on a whole-Ticket increase; no sound for re-selecting the same tab or for the initial select (a DOM-free test of `SidePanel` logic where feasible).
- **Error allow-list:** copy drift through the real sim's `terminal.ts`, `bank.ts` and `tick.ts` messages.
- **`ChatOut` mapping.**
- **Voice blips:** deterministic timbre per NPC id; syllable count bounded by text length (≤ 12 blips per line); peak gain ≤ 0.2; the President parody has its own timbre. Synth only: assert that no file id is used.

### WP5: cross-cutting tests and e2e

Files: `tests/audio.test.ts` (migration), `tests/audio-coverage.test.ts`, `tests/audio-assets.test.ts`, `e2e/smoke.spec.ts`.

- **`tests/audio-coverage.test.ts` (AUDIO_SPEC §8 coverage):**
  - every manifest entry with status `new` or `existing` lists files that exist under `src/assets/audio`;
  - `planned`/`synth` entries list none, or only files that exist;
  - every name in `TRIGGERS` resolves to an entry or is in `IGNORED_TRIGGERS`;
  - every content-derived trigger resolves: `combat.fire.<weapon>` for each gun or staff, `combat.swing.<weapon>` for each melee weapon, `creature.<state>.<family>.<defId>` for each enemy, `step.<surface>` for each walkable terrain, `amb` beds for each zone and region, emitters, and a boss scope for every `def.boss`;
  - every `fallback` is a `CueId`;
  - every id matches `^(ui|shop|sfx|amb|mus|stg)_[a-z0-9_]+$` and its bus matches the prefix (with the `stg_level_up`/`stg_quest_complete` → ui exception);
  - `mus_*` entries have `music` metadata, and each boss's p1/p2 share bpm, meter and bars.
- **`tests/audio-assets.test.ts` (asset QA, node fs):** the §5.2 scope budgets, the single-file cap and total caps, `.ogg`/`.m4a` pairs and magic bytes, no `public/` audio, no file outside `src/assets/audio/{music,ambience,sfx,ui}`. It passes trivially while every entry is `planned`. Loudness, peaks, loop seam and leading silence run through `npm run audio:check` outside CI.
- **`e2e/smoke.spec.ts`:**
  - record `.ogg`/`.m4a` requests and the `runtime` chunk request, and assert none happen before the first user click;
  - after the offline boot click and the zone change, `window.__game.audio.debug().log` contains an `explore` entry for each zone visited;
  - the existing no-`console.error` and no-`pageerror` checks stay;
  - report e2e separately, since CI does not run it.

**How `tests/audio.test.ts` changes** (WP5 owns the edit; it keeps the 9 tests' intent):

| # | Today | After |
|---|---|---|
| 1 | `cuesFor` hits/misses/wounds | **unchanged** (`cuesFor` stays as the pre-runtime path) |
| 2 | "stays quiet for other players' and Sprotos' fights" → `[]` | **unchanged for `cuesFor`**. The rename is a comment only: "the legacy synth path stays quiet for others". The new positional behaviour is asserted in `tests/audio-triggers.test.ts`. **This is the intended behaviour change, called out in DECISIONS.md** |
| 3 | mine/levelUp/quest/purchase/death once each | **unchanged** |
| 4 | every `CUES` note gain ≤ 0.25, end ≤ 1.2 s, freq > 20 | **unchanged** |
| 5 | `Sfx` silent until unlock, then one oscillator per note | rewritten against `AudioEngine` + `Sfx(engine)`: silent before `engine.unlock()`; then `sfx.play('levelUp', 'ui')` starts `CUES.levelUp.length` oscillators connected to the ui bus |
| 6 | suspended context resumed once on unlock | moved to `AudioEngine.unlock()`; the same assertion, plus `interrupted` |
| 7 | 70 ms same-cue gap with an injected clock | **unchanged semantics** on `Sfx` (clock injection kept) |
| 8 | master gain `.value` = volume; mute → 0; clamps; persists `{volume:0.3, muted:false}` | Gains now ramp, so the assertion reads the fake param's last `setTargetAtTime` target on `engine.bus('master')`, which equals `level²` (0.25 at the default 0.5). Mute → target 0; clamps unchanged. Persistence expects `{ volume: 0.3, muted: false, music: MIX.defaults.music, ambience: MIX.defaults.ambience, sfx: MIX.defaults.sfx }`. **New:** a legacy `{"volume":0.4,"muted":true}` loads with defaults filled in, and the saved JSON still has top-level `volume` and `muted` |
| 9 | no Web Audio → play false; broken storage and bad JSON → defaults | same, with full default objects |

`fakeContext()` moves to `tests/audioFakes.ts` (P0). `memoryStore()` moves with it.

### WP6: integration (the only package that edits `src/main.ts`)

Files:

- `src/audio/system.ts`, `src/audio/runtime.ts`;
- `src/main.ts`;
- `DECISIONS.md`, `README.md`, `TODO.md`, `CHANGELOG.md`;
- moves every `TODO(config)` constant into `config.ts`;
- adds `planned` manifest entries for any new triggers the packages listed;
- `tests/audio-system.test.ts`: pre-runtime → `cuesFor` path; runtime path; exceptions inside triggers never escape `tick`, `frame` or `ui`.

`main.ts` integration points (line numbers at `d3f0cdc`):

1. **Imports, L61-63:** replace the `AUDIO`/`cuesFor`/`Sfx` imports with `import { createAudioSystem } from './audio/system'` and `browserAudioContext` (still exported from `sfx.ts` or moved to `engine.ts`).
2. **L172-200:**
   - `const audio = createAudioSystem({ storage: browserStorage(), makeContext: browserAudioContext, doc: document })`;
   - the unlock listeners call `audio.unlock()` (pointerdown and keydown capture, plus `gamepadconnected`);
   - `const sound = audio.controls`.
   - `ExchangeSettings` is unchanged except that it receives the new controls.
3. **Before `chooseOnline` (L209):** `audio.screen('menu')`.
4. **Queue, L229:** inside `queue`, call `audio.intent(intent)` before `driver.queue`.
5. **After the `ZoneView` is created (L296):**

   ```ts
   audio.attach({
     state,
     content,
     positionOf: (id) => view.entities.positionOf(id),
     listener: () => ({
       x: view.entities.playerPosition.x,
       z: view.entities.playerPosition.z,
       yawRad: cam.yawRad,
     }),
   })
   ```

   The closure over `let view` keeps it correct across zone rebuilds. Then `audio.screen('game')`.
6. **Online, L564:** add `online.chat.add((c) => audio.chat(c))`. **L577:** in the `kicked` handler, also call `audio.ui('ui.disconnect')`.
7. **`handleEvents`, L1032-1155:**
   - **delete L1038** (`for (const cue of cuesFor(events)) sfx.play(cue);`);
   - after the `switch` loop, before `hub.checkpoint`, add `audio.tick(events, now, { flight, splashDelay })`. `flight` and `splashDelay` are already in scope.
8. **`step()`, L1207:** before the early return, call `audio.setPaused(frozen || pauseClock.paused)`. After `cam.update(...)` (L1254-1258), call `audio.frame(now)`.
9. **Low-HP block, L1218-1222:** add `audio.ui('ui.hp_low')`.
10. **After `requestAnimationFrame(frame)` (L1361):** `audio.startWorld()`, which acquires `core` and `zone:<id>` and the combat scope.
11. **DEV `__game`, L1175-1197:** add `audio` (for the e2e `debug()`).

`visibilitychange` and the iOS interruption are handled inside the engine, so `main.ts` needs nothing for them.

**Docs (WP6):**

- **DECISIONS.md:**
  - layered eager/lazy audio;
  - manifest location and the `planned` status;
  - hierarchical triggers;
  - others now audible, positionally (reverses "only the local player");
  - listener at the player with camera yaw;
  - house tempo 120 BPM and layer-safe combat;
  - no `audioSession` override;
  - fetch + decode (no media-element streaming, because Caddy forces 200 on Range);
  - the copy-drift test rule for every message regex.
- **README:** sound section.
- **TODO:** Phase 6 music done; Appendix B follow-ups.
- **CHANGELOG:** old and new boot numbers, chunk sizes, dist size.

### Priority order inside the packages (if time is short)

1. P0, WP1 (engine, settings, loader, player), WP6 skeleton (`tick` → triggers with fallback). That alone fixes P1, P3 and P4 with synth fallbacks.
2. WP3 combat timing and creature positional calls, plus footsteps.
3. WP2 director explore/zone, then boss states, then the low-health modifier.
4. WP4 P1 UI list.
5. WP2 ambience beds, then emitters.
6. WP4 P2/P3 UI, voice blips.

---

## Appendix A: trigger catalogue (P0 seeds the manifest from this)

Format: `trigger` → `sound id` (bus/group, scope, notes). `<x>` marks a hierarchical family (resolution §2.7).

### A.1 Combat (sfx; `core` unless noted)

**Gunfire:** `combat.fire.<weaponId>` → `sfx_wpn_<family>_fire` (player group when self, enemy otherwise). The weapon families:

| Family | Weapons |
|---|---|
| pistol | `gun_campaign_pistol` |
| shotgun | `gun_confetti_shotgun` (a pop with a confetti tail) |
| smg | `gun_press_pass_smg` |
| rifle | `gun_treasury_rifle` |
| blaster | `gun_gremlin_blaster` |
| minigun | `gun_diamond_minigun` (maxInstances 3) |
| railgun | `gun_flippening_railgun` |
| ballot | `gun_ballot_blaster` |
| cannon | `gun_hash_cannon`, `gun_golden_veto` |
| staff | `staff_apprentice`, `staff_hopium`, `staff_moonward`, `staff_archmage` |

**Melee swings:** `combat.swing.<weaponId>`:

| Sound | Weapons |
|---|---|
| `sfx_wpn_swing_light` | `item_gavel`, `item_oak_gavel`, `item_iron_gavel`, `item_gavel_of_order` |
| `sfx_wpn_swing_heavy` | `item_veto_hammer`, `item_filibuster_mace`, `item_briefcase_bludgeon` |
| `sfx_wpn_jab` | unarmed, and a gun bashing when it is out of ammo |

**Everything else:**

| Trigger | Sound | Notes |
|---|---|---|
| `combat.throw` | `sfx_wpn_rock_throw` | |
| `combat.impact.melee` | `sfx_hit_melee_01..04` | fallback `hit` |
| `combat.impact.shot` | `sfx_hit_shot_01..04` | fallback `hit` |
| `combat.impact.magic` | `sfx_hit_magic_01..02` | |
| `combat.impact.rock` | `sfx_hit_rock_01..02` | |
| `combat.explode` | `sfx_explosion_01..02` | |
| `combat.miss.melee` | `sfx_miss_whiff_01..02` | fallback `miss` |
| `combat.miss.shot` | `sfx_miss_ricochet_01..02` | fallback `miss` |
| `combat.block` | `sfx_hit_block_clank_01..02` | |
| `combat.hurt.player` | `sfx_player_hurt_01..03` | fallback `hurt` |
| `combat.death.player` | `sfx_player_death` | fallback `death` |
| `combat.bodyfall` | `sfx_bodyfall_01..02` | |
| `combat.splat_settle` | `sfx_splat_settle` | |
| `combat.poof` | `sfx_enemy_poof_sludge_01..03` | |
| `combat.dryfire` | `sfx_wpn_dryfire` | |
| `combat.resist` | `sfx_boss_resist_tink` | |
| `world.loot.coins` | `sfx_loot_coins` | |
| `world.loot.drop` | `sfx_loot_thud` | |

### A.2 Creatures and Sprotos (sfx/enemy, `zone:<id>` where the family lives)

- **Creature vocals:** `creature.<state>.<family>[.<defId>]` → `sfx_cre_<family>_<state>_01..02`.
  - States: `attack`, `hurt`, `aggro`, `idle`, `death`.
  - Families: `sludge`, `robot`, `goblin`, `shouter`, `puppet`, `wraith`, `bear`, `thug`, `golem`, `phone`, `wizard`, `bureau`, `dummy`.
  - Pitch variants come from playbackRate per defId: sludgeling 1.3, brute 0.8, Mother 0.65.
- **Sproto combat:** `sproto.attack.<defId>`:

  | Sound | Sprotos |
  |---|---|
  | `sfx_sproto_gun` | recruit, heavy (heavy at rate 0.85) |
  | `sfx_sproto_sniper` | sniper |
  | `sfx_sproto_melee` | grunt, medic |
  | `sfx_wpn_rock_throw` | champion |

- **Other Sproto triggers:**

  | Trigger | Sound |
  |---|---|
  | `sproto.hurt` | `sfx_sproto_squeak_01..03` |
  | `sproto.ko` | `sfx_sproto_ko` |
  | `sproto.summon` | `sfx_sproto_summon` |
  | `sproto.dismiss` | `sfx_sproto_dismiss` |
  | `sproto.special.(rally\|heal\|taunt\|headshot\|suppress)` | `sfx_sproto_special_<kind>` |
  | `sproto.heal_you` | `sfx_heal_chime` |
  | `creature.respawn` | `sfx_spawn_squelch` (world) |

### A.3 Movement, skilling, items (sfx/player; `core`)

**Movement and teleports:**

| Trigger | Sound |
|---|---|
| `step.<surface>`, surfaces grass, dirt, stone, carpet, mud, wood, concrete | `sfx_step_<surface>_01..04` |
| `step.blob` | `sfx_step_blob_01..03` |
| `step.<surface>.enemy_captain_motion` | `sfx_boss_captain_step` |
| `world.teleport.cast` | `sfx_tele_cast` |
| `world.teleport.arrive` | `sfx_tele_arrive` |

**Portals** (zoneChanged plus the last interact target remembered by `intent()`):

| Trigger | Sound |
|---|---|
| `world.portal.ladder` | `sfx_portal_ladder` |
| `world.portal.hatch` | `sfx_portal_hatch` |
| `world.portal.boat` | `sfx_portal_boat` |
| `world.portal.trail` | `sfx_portal_trail` |
| `world.portal.chamber` | `sfx_portal_chamber` |
| `world.gate.pass` | `sfx_gate_squeeze` |
| `world.locked` | `sfx_locked_rattle` |
| `world.respawn` | `sfx_player_respawn` |

**Skilling:**

| Trigger | Sound | Notes |
|---|---|---|
| `skill.mining.strike` | `sfx_skill_mine_strike_01..04` | −7.5 dB, ±6% |
| `skill.mining.success` | `sfx_skill_mine_ore` | fallback `mine` |
| `skill.rare` | `sfx_skill_rare_find` | |
| `skill.fundraising.loop` | `sfx_skill_fundraise_loop` | |
| `skill.fundraising.success` | `sfx_skill_fundraise_ok` | |
| `skill.lobbying.loop` | `sfx_skill_lobby_loop` | |
| `skill.lobbying.success` | `sfx_skill_lobby_ok` | |
| `skill.lobbying.blackmail` | `sfx_skill_lobby_blackmail` | |
| `skill.spin.loop` | `sfx_skill_spin_loop` | |
| `skill.spin.success` | `sfx_skill_spin_ok` | |
| `skill.spin.fail` | `sfx_skill_spin_fail` | |
| `skill.construction.strike` | `sfx_skill_build_hammer_01..04` | |
| `skill.construction.done` | `sfx_skill_build_done` | |
| `skill.node.deplete.(rack\|table\|lobbyist)` | `sfx_node_deplete_<kind>` | |
| `skill.node.respawn` | `sfx_node_ready` | |

**Items:**

| Trigger | Sound |
|---|---|
| `item.eat` | `sfx_item_eat` |
| `item.drink` | `sfx_item_drink` |
| `item.boost_end` | `sfx_item_boost_end` |
| `item.equip.weapon` | `sfx_item_equip_weapon` |
| `item.equip.armour` | `sfx_item_equip_armour` |
| `item.unequip` | `sfx_item_unequip` |
| `item.pickup` | `sfx_item_pickup` |
| `item.drop` | `sfx_item_drop` |
| `low_health.heartbeat` | `sfx_heartbeat_loop` |

### A.4 Ambience (`zone:<id>`)

- 12 beds: `amb.bed.<bedId>` → `amb_<bedId>` (see §2.12).
- About 16 emitter loops: `amb.emit.<loop>` → `amb_emit_<loop>`.
- Trenches decoration: `amb.oneshot.shell_distant` → `amb_shell_distant_01..03`, random every 15–40 s.

### A.5 Music, stingers, bosses (`catalog.music.ts`)

- **Music:** `music.<trackId>` for every `mus_*` in §3.1.
- **Stingers:** `stg.<name>` for every `stg_*` in §3.1.
- **Shared boss sounds:**

  | Trigger | Sound |
  |---|---|
  | `boss.riser` | `sfx_boss_riser` |
  | `boss.impact_deep` | `sfx_boss_impact_deep` |
  | `boss.death.<bossMusicId>` | `sfx_boss_death_<id>` |
  | `boss.engage.<defId>` | per-boss one-shot (§3.4 table) |
  | `boss.resist.<defId>` | per-boss one-shot (§3.4 table) |

- **Signature boss mechanics:**

  | Trigger | Sound |
  |---|---|
  | `boss.sludge.(pour\|sizzle\|splat\|adds)` | `sfx_boss_sludge_*` |
  | `boss.heckle.(feedback\|blat\|chant\|clock\|answered\|heckled)` | `sfx_boss_megaphone_feedback`, `sfx_boss_megaphone_blat`, `sfx_boss_crowd_chant_loop`, `sfx_boss_clock_tick_loop`, `sfx_boss_gavel_order` + `sfx_crowd_hush`, `sfx_crowd_boo_laugh` |
  | `boss.heckle.adds` | `sfx_boss_cardboard_pop` |
  | `boss.captain.(whistle\|flip\|zoom\|recover)` | `sfx_boss_captain_whistle`, `sfx_boss_table_flip`, `sfx_boss_captain_zoom_loop`, `sfx_boss_slide_whistle_up` + `sfx_boss_second_wind` |
  | `boss.adds` | `sfx_boss_adds_whistle` |

### A.6 UI (`catalog.ui.ts`; ui bus, `ui` scope)

These are SQ3 §3's ids, renamed to this repo's prefixes and rules (decision 5). Trigger `ui.<x>` → `ui_<x>`; trigger `shop.<x>` → `shop_<x>`.

**Core controls:**

- `click`, `button`, `tab`, `select`, `confirm`, `back`, `page`;
- `toggle_on`, `toggle_off`;
- `menu_open`, `menu_close`, `menu_open_small`, `menu_close_small`;
- `focus`, `volume_tick`, `save`;
- `error`, `error_soft`, `warning`, `pending`, `disconnect`;
- `book_open`, `book_close`.

**Items, bank, chat, dialogue, quests:**

- `item_lift`, `item_place`;
- `bank_open`, `bank_close`, `bank_deposit`, `bank_deposit_all`, `bank_withdraw`;
- `trade_open`, `trade_request`, `trade_modified`, `trade_other_accepted`, `trade_complete`, `trade_declined`;
- `chat_pm_in`, `chat_pm_send`, `chat_send`, `friend_login`, `friend_logout`;
- `dlg_open`, `dlg_next`, `dlg_options`, `dlg_close`;
- `quest_start`, `quest_step`, `hint_ping`;
- `wallet_gain`, `hp_low`, `build_open`.

**Shop:** `shop.buy`, `shop.sell`, `shop.denied`, `shop.open`, `shop.close`, `shop.exchange_complete`.

- The `purchase` fallback applies to `shop.buy`/`shop.sell` while those are `planned`.
- **Voice blips:** `voice.blip.<timbre>` (voice bus) is synth-only, status `synth`, and has no files. Timbres: authority_m, authority_f, nervous, wizard, soldier, grey, president.

---

## Appendix B: follow-ups that need sim or server changes (not in this plan)

1. AOI: keep ids removed this tick in `seen`, so bystanders get the killing-blow `hitsplat`/`death` (SQ2 defect 5). Until then, other players' kills are silent and invisible.
2. A structured `{type:'boss', enemyId, beat}` event, which replaces the `bossBeats.ts` regexes. A sludge `land` event would let a miss be confirmed by the server.
3. `portal{objectId}`, `gatherAttempt{objectId, success}`, `eat/drink{itemId}`, `pickup/drop`, `lootDrop{rare}`, plus `weaponId` on `attack` and `entityId` on bark messages. Each would replace a client heuristic in `stateDiff.ts` or `messageTriggers.ts`.
4. Forward other players' `levelUp`, `teleport` and skilling as area events, for positional non-combat audio of others.

Each item changes the sim hash. It needs its own PR with Vitest tests and a world rebuild, coordinated with the hub owner.
