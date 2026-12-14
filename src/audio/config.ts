/**
 * Sound tunables. They live here, not in `config/balance.ts`: sound is client-only, and
 * `src/config` feeds the sim version hash (see DECISIONS.md, "Sound effects").
 */
export const AUDIO = {
  /** Master volume on first run, 0..1. */
  defaultVolume: 0.5,
  /** One press of the Settings volume buttons. */
  volumeStep: 0.1,
  /** The same cue never plays twice within this many milliseconds. */
  minGapMs: 70,
  /** localStorage key for { volume, muted }. */
  storageKey: 'peoples-bitcoin.audio',
} as const;

export type Wave = 'sine' | 'square' | 'sawtooth' | 'triangle';

/** One synthesised note: a pitch (optionally gliding to `to`), when it starts and how long it rings. */
export interface Note {
  wave: Wave;
  /** Hz at the start. */
  freq: number;
  /** Hz at the end, for a glide. */
  to?: number;
  /** Seconds after the cue starts. */
  at: number;
  /** Seconds. */
  dur: number;
  /** Peak gain before the master volume, 0..1. */
  gain: number;
}

export const CUES = {
  /** Your attack did damage. */
  hit: [{ wave: 'square', freq: 240, to: 120, at: 0, dur: 0.08, gain: 0.22 }],
  /** Your attack did 0. */
  miss: [{ wave: 'triangle', freq: 150, to: 110, at: 0, dur: 0.05, gain: 0.12 }],
  /** Something hurt you. */
  hurt: [{ wave: 'sawtooth', freq: 170, to: 85, at: 0, dur: 0.13, gain: 0.2 }],
  mine: [
    { wave: 'triangle', freq: 1250, to: 820, at: 0, dur: 0.05, gain: 0.2 },
    { wave: 'triangle', freq: 1800, to: 1500, at: 0.03, dur: 0.04, gain: 0.1 },
  ],
  purchase: [
    { wave: 'square', freq: 988, at: 0, dur: 0.07, gain: 0.14 },
    { wave: 'square', freq: 1319, at: 0.07, dur: 0.16, gain: 0.14 },
  ],
  levelUp: [
    { wave: 'square', freq: 523, at: 0, dur: 0.1, gain: 0.16 },
    { wave: 'square', freq: 659, at: 0.1, dur: 0.1, gain: 0.16 },
    { wave: 'square', freq: 784, at: 0.2, dur: 0.1, gain: 0.16 },
    { wave: 'square', freq: 1047, at: 0.3, dur: 0.28, gain: 0.16 },
  ],
  questComplete: [
    { wave: 'square', freq: 392, at: 0, dur: 0.12, gain: 0.16 },
    { wave: 'square', freq: 523, at: 0.12, dur: 0.12, gain: 0.16 },
    { wave: 'square', freq: 659, at: 0.24, dur: 0.12, gain: 0.16 },
    { wave: 'square', freq: 784, at: 0.36, dur: 0.12, gain: 0.16 },
    { wave: 'triangle', freq: 523, at: 0.48, dur: 0.5, gain: 0.14 },
    { wave: 'square', freq: 1047, at: 0.48, dur: 0.5, gain: 0.16 },
  ],
  death: [
    { wave: 'sawtooth', freq: 330, to: 82, at: 0, dur: 0.6, gain: 0.2 },
    { wave: 'triangle', freq: 165, to: 41, at: 0.1, dur: 0.6, gain: 0.16 },
  ],
} as const satisfies Record<string, readonly Note[]>;

export type CueId = keyof typeof CUES;

// ---------------------------------------------------------------------------------------------
// Audio overhaul tunables (docs/audio/SOUND_ARCHITECTURE.md §2–§5), read by the engine, loader,
// director, ambience and trigger modules. Decibels are negative for "quieter"; times are in the
// unit their name says.
// ---------------------------------------------------------------------------------------------

/** The five buses under master (§2.4). */
export const BUSES = ['music', 'ambience', 'sfx', 'ui', 'voice'] as const;
/** Sub-groups of the sfx bus (§2.4), plus the music/ambience/ui/voice groups the sound map uses. */
export const SFX_GROUPS = ['player', 'enemy', 'boss', 'world'] as const;

/** Bus graph, limiter, levels and ducking (§2.4, §4.1). */
export const MIX = {
  /** AUDIO_SPEC §9: threshold −6 dB, knee 0, ratio 8, attack 3 ms, release 250 ms. */
  limiter: { thresholdDb: -6, kneeDb: 0, ratio: 8, attackSec: 0.003, releaseSec: 0.25 },
  /** Level changes ramp with setTargetAtTime at this time constant, never a `.value` step. */
  volumeRampSec: 0.05,
  /** gain = level ** levelCurve (perceptual); the UI shows level × 100%. */
  levelCurve: 2,
  /** Per-bus user levels on first run (`volume` stays the master level, AUDIO.defaultVolume). */
  defaults: { music: 0.6, ambience: 0.7, sfx: 0.9, voice: 0.9 },
  /** Tab hidden: ramp master to 0 over this, then suspend. Visible: resume, ramp back over the other (§9). */
  hiddenRampSec: 0.05,
  visibleRampSec: 0.15,
  /** Duck envelope defaults. Active ducks on one bus combine by minimum gain, not by stacking. */
  duck: { attackSec: 0.03, releaseSec: 0.3 },
  /** §4.1 duck amounts (dB) and holds (seconds). */
  ducks: {
    dialogueMusicDb: -3,
    heavyImpactMusicDb: -4,
    heavyImpactHoldSec: 0.25,
    /**
     * Triggers that are heavy impacts (and their children): explosions, the player's death or a
     * heavy hit on them, boss slams and splats, a boss falling. Each must be a manifest trigger.
     */
    heavyImpactTriggers: [
      'combat.explode',
      'combat.death.player',
      'combat.hurt.player.heavy',
      'combat.impact.boss',
      'boss.sludge.splat',
      'boss.impact_deep',
      'boss.death',
    ],
    /** §9: stinger duck −8 dB, 50 ms attack, held for the stinger, 500 ms release. */
    stingerMusicDb: -8,
    stingerAttackSec: 0.05,
    stingerReleaseSec: 0.5,
    bossIntroMusicDb: -18,
    bossIntroRampSec: 0.3,
    heckleMusicDb: -6,
    heckleHoldSec: 4.8,
    /** §9 near-silence: music and ambience −30 dB, non-player sfx −12 dB (times in MUSIC). */
    finalBlowMusicDb: -30,
    finalBlowAmbienceDb: -30,
    finalBlowSfxDb: -12,
    combatAmbienceDb: -3,
    bossAmbienceDb: -6,
    lowHealthAmbienceDb: -6,
    /** §9 pause: music −8 dB (plus lowpass.pauseHz), ambience −10 dB. */
    pauseMusicDb: -8,
    pauseAmbienceDb: -10,
    /** AUDIO_SPEC §3: music under anything on the voice bus (the engine's sidechain). */
    voiceMusicDb: -6,
    /** The voice duck holds this long after the last voice-bus sound, so blip gaps do not pump. */
    voiceHangSec: 0.25,
  },
  /** Music low-pass (Biquad) cutoffs in Hz. Indoor per SOUND_ARCHITECTURE §0.1 item 5. */
  lowpass: {
    idleHz: 22000,
    lowHealthHz: 1200,
    lowHealthOnSec: 0.4,
    lowHealthOffSec: 0.8,
    pauseHz: 900,
    indoorHz: 1800,
    indoorMusicDb: -3,
    /** Pausing sweeps the cutoff down to pauseHz over this (resume uses duck.releaseSec). */
    pauseOnSec: 0.3,
  },
  /**
   * Corner (Hz) of the music high shelves: the engine's bus shelf and the music sink's per-track
   * shelf both lift above it (the boss-p2 intensity lift while a p2 theme is missing).
   */
  musicShelfHz: 3000,
} as const;

/** Voice manager: caps, priorities and stealing (§2.5, §4.2, §4.3). */
export const VOICES = {
  /** §9: 32 on desktop; a full pool steals its lowest-priority (then oldest) voice. */
  globalCap: 32,
  /** Released gain nodes kept for reuse by the player. */
  gainPoolMax: 32,
  /** A stop fade's setTargetAtTime constant is its length / this (5 τ ≈ −43 dB at the stop). */
  stopFadeTaus: 5,
  busCaps: { music: 4, ambience: 12, sfx: 32, ui: 8, voice: 4 },
  groupCaps: { player: 10, enemy: 12, boss: 6, world: 8 },
  /** Creature vocals share the enemy group's cap but never take more than this many voices. */
  creatureVocalCap: 6,
  /** Per-sound default when the manifest has no `maxInstances`. */
  defaultMaxInstances: 4,
  footstepMaxInstances: 6,
  minigunMaxInstances: 3,
  uiClickMaxInstances: 2,
  /** The same id from the same source never starts twice within this many ms (§9 `minGapMs`). */
  minGapMs: 25,
  /** A stolen voice fades out over this. */
  stealFadeSec: 0.015,
  /** A positional voice farther than `farTiles` loses `farPenalty` priority. */
  farTiles: 12,
  farPenalty: 10,
  /** The same UI id again within this many ms plays at `priority.uiRepeat`. */
  uiRepeatMs: 150,
  /** §4.3, higher wins; a full pool steals its lowest-priority voice (oldest first) at ≤ the new one. */
  priority: {
    stinger: 100,
    boss: 90,
    self: 80,
    uiFirst: 70,
    sprotoSpecial: 70,
    engaged: 60,
    ownSproto: 50,
    skilling: 50,
    items: 50,
    others: 40,
    unengaged: 40,
    othersFootsteps: 30,
    idleVocal: 30,
    worldOneShot: 30,
    uiRepeat: 20,
  },
} as const;

/** Per-play randomness (§0 item 8, §2.5). Music, stingers and ambience beds get none. */
export const VARIATION = {
  /** playbackRate = 1 ± pitchJitter (manifest `pitchJitter` overrides). */
  pitchJitter: 0.03,
  /** Footsteps, impacts and skilling. */
  pitchJitterHeavy: 0.06,
  /** gain = gainDb ± this, uniform. */
  gainJitterDb: 1.5,
  /** Repeated skilling sits this far below combat (6–9 dB). */
  skillingDb: -7.5,
} as const;

/** 3D sound (§2.6). One unit is one tile; a tile's centre is tile + 0.5. */
export const SPATIAL = {
  /** Positional sounds farther than this are never started. */
  cullTiles: 20,
  /** Released panner nodes kept for reuse. */
  pannerPoolMax: 32,
  distanceModel: 'inverse',
  refDistance: 3,
  maxDistance: 24,
  rolloffFactor: 1.2,
  /** HRTF for boss sounds and for voices within `hrtfTiles` at priority ≥ `hrtfMinPriority`. */
  hrtfTiles: 6,
  hrtfMinPriority: 60,
  hrtfMax: 8,
  /** Listener: at the player's interpolated position, this high, oriented by camera yaw. */
  listenerY: 1.6,
  listenerTauSec: 0.02,
  tileCentre: 0.5,
  /** Listener moves smaller than this (tiles, radians) are not re-scheduled. */
  listenerEpsilon: 1e-3,
} as const;

/** Fetch, decode and scopes (§2.8, §5.2). */
export const LOADER = {
  maxParallel: 4,
  /** Decoded-memory cap in stereo-equivalent seconds (≈110 MB at 48 kHz float). */
  decodedMaxSec: 300,
  /** A released `zone:` scope keeps its buffers this long. */
  zoneGraceMs: 60000,
  /** A live boss this close (tiles) to the player preloads its `boss:` scope. */
  bossPreloadTiles: 14,
  /** The director waits this long for a boss scope before skipping the intro logic. */
  bossReadyTimeoutMs: 8000,
  /** A loop (bed, emitter) waits this long for its buffer before giving up; it can start again. */
  loopReadyTimeoutMs: 60000,
  /** Fetch order, first wins. */
  scopeOrder: ['ui', 'boot', 'core', 'menu', 'zone', 'boss', 'combat'],
  /** Byte budgets for tests/audio-assets.test.ts (§5.2), `.ogg` sizes. */
  budgets: {
    uiBytes: 200_000,
    menuBytes: 850_000,
    /** Raised from 800 KB (DECISIONS.md, audio overhaul): measured 1.68 MB, ~0.25 MB pending. */
    coreBytes: 2_200_000,
    zoneBytes: 2_500_000,
    combatBytes: 650_000,
    bossSignatureBytes: 1_800_000,
    bossFamilyBytes: 1_500_000,
    fileBytes: 1_000_000,
    /** Repo totals (raised 24 → 26 MB and 30 → 34 MB when the boss p2 themes landed). */
    totalOggBytes: 26_000_000,
    totalM4aBytes: 34_000_000,
  },
} as const;

/**
 * Music director (§3, §0.1). There is no house tempo: every track carries its own
 * `music.bpm/beatsPerBar/bars/loopSeconds` in the manifest, and the director reads them there.
 */
export const MUSIC = {
  menuFadeInSec: 2,
  menuFadeOutSec: 1.5,
  zoneFadeSec: 2.5,
  /** Combat layer (same bpm and meter as the explore track): fade in over 1 bar, out over 2. */
  combatLayerFadeInBars: 1,
  combatLayerFadeOutBars: 2,
  combatExploreDuckDb: -3,
  /** Crossfade when a layer is not tempo-compatible (`layerSafe:false`) or a phase is skipped. */
  crossfadeSec: 1.5,
  /** Combat ends after this long without a fight signal. */
  combatExitMs: 6000,
  /** A recent attack/hitsplat involving self within this many ticks counts as combat. */
  combatRecentTicks: 4,
  /** Re-engaging a boss within this skips the intro. */
  bossReintroMs: 30000,
  /** Boss hp / max hp at or below this is phase 2. */
  phaseShare: 0.5,
  /** §9 p1 → p2: 0.4 s equal-power crossfade on the next bar (p1 out, p2 in). */
  phaseP1FadeSec: 0.4,
  phaseP2FadeInSec: 0.4,
  phaseHeavyDuckDb: -4,
  phaseHeavyDuckSec: 0.25,
  /** Near-silence hold on the boss's killing blow (Captain Motion's is longer). */
  finalBlowMs: 220,
  captainFinalBlowMs: 400,
  bossMusicFadeOutSec: 0.8,
  /** Boss target null this long (or a zone change) drops back to explore. */
  bossGraceMs: 4000,
  bossDropCrossfadeSec: 2,
  /** After the victory stinger ends, wait this, then fade explore back in. */
  victoryHoldSec: 1,
  victoryFadeInSec: 3,
  defeatFadeOutSec: 1.5,
  respawnFadeInSec: 4,
  /** First arrival in zone_outside: the explore track fades in from silence over this. */
  escapeFadeInSec: 6,
  /** A quantised start less than this far ahead moves to the following bar (§9: 0.1 s). */
  quantizeMinLeadSec: 0.1,
  /** §9: when the next bar is more than this far away, quantise to the next beat instead. */
  quantizeBeatFallbackSec: 2.5,
  /** Low-health modifier with hysteresis: on at ≤ enter, off at ≥ exit (shares of max HP). */
  lowHealthEnter: 0.25,
  lowHealthExit: 0.3,
  heartbeatDb: -8,
  heartbeatFadeOutSec: 0.5,
  /** Captain Motion's flee: the p2 track's playbackRate ramps to this over 1 bar. */
  captainFleeRate: 1.12,
  captainFleeRampBars: 1,
  /** Online, the flee state ends after this many ticks without a recover or death beat. */
  captainFleeTimeoutTicks: 40,
  /** The director's state log keeps this many lines. */
  logLines: 50,
  /** `?audiolog=1`: `window.__audioLog` keeps at most this many entries (oldest dropped). */
  audioLogMax: 500,
  /** A stinger with no `hitAtSec` in the manifest hits here (one bar of stg_boss_intro, 100 BPM). */
  stingerHitDefaultSec: 2.4,
  /** Stinger lengths (s) as generated, used until the loader reports the decoded duration. */
  stingerLengthSec: {
    stg_boss_intro: 4.69,
    stg_boss_victory: 6.3,
    stg_death: 5.24,
    stg_defeat: 3.09,
    stg_level_up: 3.63,
    stg_quest_complete: 5.64,
    stg_quest_start: 3.48,
    stg_rare_drop: 5.94,
    stg_the_way_out: 5.92,
    stg_zone_discovered: 5.06,
  } as Readonly<Record<string, number>>,
  stingerLengthDefaultSec: 5,
  /**
   * `sfx_boss_riser` length (shared pack, 4.0 s, ends on a hard stop) until the loader reports its
   * decoded length: it is scheduled so its end lands on the p2 bar.
   */
  riserSec: 4,
  /** The indoor flag must hold this long before the indoor low-pass follows it (no pumping). */
  indoorSettleSec: 0.25,
  /** A missing p2 theme: p1 gets this lift instead (high shelf and gain), ramped over rampSec. */
  intensityLift: { shelfDb: 3, gainDb: 1.5, rampSec: 0.5 },
  /** The indoor low-pass and −3 dB ramp in and out over this. */
  indoorRampSec: 1.5,
  /** The final-blow duck slams in this fast and comes back over the release (§9: 10 / 300 ms). */
  finalBlowAttackSec: 0.01,
  finalBlowReleaseSec: 0.3,
  /** Heartbeat loop fade-in. */
  heartbeatFadeInSec: 0.2,
  /** A track replaced by a new play of the same id fades out over this. */
  replaceFadeSec: 0.05,
} as const;

/** Zone and region beds, emitters and idle vocals (§2.12). */
export const AMBIENCE = {
  zoneCrossfadeSec: 2.5,
  regionCrossfadeSec: 1.5,
  regionHysteresisTiles: 1,
  /** Emitters start within radius + startPad tiles and stop beyond radius + stopPad. */
  emitterRadius: 8,
  emitterStartPad: 2,
  emitterStopPad: 4,
  maxEmitters: 8,
  maxWaterEmitters: 4,
  /** Idle creature vocals: live enemies with no target within this many tiles. */
  idleVocalTiles: 10,
  idleVocalMinMs: 8000,
  idleVocalMaxMs: 20000,
  maxIdleVocals: 2,
  /** Trenches decoration (`amb.oneshot.shell_distant`): one every 15–40 s. */
  shellMinMs: 15000,
  shellMaxMs: 40000,
  /** The ranch house plays the yard bed this much quieter. */
  ranchHouseDb: -8,
  /** Emitters are re-picked at most this often (ms). */
  emitterScanMs: 250,
  /** A stopped emitter fades out over this (s); a started one fades in over the other. */
  emitterFadeOutSec: 1,
  emitterFadeInSec: 0.8,
  /** An idle vocal counts against the cap of `maxIdleVocals` for this long (ms). */
  idleVocalHoldMs: 2000,
  /** Distant shells play this much below the bed (dB). */
  shellGainDb: -6,
  /** Shells land at least this far away (tiles), and inside SPATIAL.cullTiles. */
  shellMinTiles: 15,
  /** A bed or emitter loop that died (stolen, load timeout) is started again after this. */
  loopRetryMs: 10_000,
  /** Emitter loops start at a random offset up to this (s; wrapped to the buffer), so two racks never phase. */
  emitterOffsetSpanSec: 60,
} as const;

/** Animation-synced timing (§0 item 9, §2.10). Mirrors src/render/animate.ts. */
export const TIMING = {
  attackMs: 520,
  /** Fractions of attackMs. */
  meleeSwingK: 0.35,
  meleeImpactK: 0.55,
  unarmedImpactK: 0.3,
  lungeImpactK: 0.5,
  throwReleaseMs: 208,
  fallMs: 450,
  /** Work gestures: a strike sounds when frac(t × hz) crosses strikeU. */
  swingHz: 1.1,
  swingStrikeU: 0.78,
  hammerHz: 1.8,
  hammerStrikeU: 0.75,
  /** One sim tick, for telegraph land times ((landsAtTick − tick) × tickMs). */
  tickMs: 600,
  /** Hurt at ≥ this share of max HP is heavy (+heavyHurtDb, or the heavy variant). */
  heavyHurtShare: 0.2,
  heavyHurtDb: 3,
  /** Footsteps: the local player's are non-positional; others' are positional and capped. */
  selfStepDb: -6,
  otherStepDb: -10,
  otherStepTiles: 10,
  /** New ground items (a kill's loot) thud only this close to the listener. */
  groundThudTiles: 8,
  /** Closer than this to the listener, a new ground item is the player's own drop (stateDiff). */
  ownTileTiles: 0.75,
} as const;

/** Before/after state diffs (stateDiff.ts). */
export const AUDIO_DIFF = {
  /** Ground items this close to the player (Chebyshev tiles) are tracked. */
  groundRadiusTiles: 2,
  /** A pickup takes the item from this close (the player stands on or next to it). */
  pickupRadiusTiles: 1,
} as const;

/** UI sounds from state diffs (uiTriggers.ts) and menu sound gating (ui/menuSound.ts). */
export const UI_SOUNDS = {
  /** A whole-Ticket gain at least this big plays `ui.wallet_gain.big`. */
  walletBigTickets: 100,
  /** This many quests appearing in one diff is a state load (online sync), not a quest start. */
  questSyncCount: 3,
  /** Inventory stacks one deposit must empty to count as "deposit all". */
  depositAllStacks: 2,
  /** A menu close this soon after a Back press is part of it and plays nothing. */
  backCloseMs: 250,
  /** At most one hover tick per this many ms. */
  hoverGapMs: 120,
  /** The same menu sound again within this many ms is part of the same press and stays quiet. */
  samePressMs: 60,
  /** How long into the game the controller sound hint waits for the sound to start. */
  soundHintDelayMs: 5000,
} as const;

/** Dialogue voice blips (voiceBlips.ts). */
export const VOICE_BLIPS = {
  /** Most blips one dialogue line makes. */
  max: 12,
  /** Syllables per blip. */
  syllables: 2,
  /** Delay before the first blip, so it follows the box's open/next click. */
  startMs: 90,
  /** Extra pause after `,;:` and after `.!?`. */
  commaMs: 70,
  stopMs: 150,
  /** ± this fraction of the gap, per blip. */
  gapJitter: 0.12,
  /** ± this fraction of playbackRate, fixed per NPC. */
  npcRateSpread: 0.05,
  /** ± dB per blip. */
  gainJitterDb: 1,
  /** A question's last blip rises by this fraction. */
  questionRise: 0.1,
  /** A blip this late (a stalled frame, a hidden tab) is skipped rather than played in a burst. */
  staleMs: 200,
} as const;
