/**
 * Music director edge cases (audio pass, area DIRECTOR): loop wrap-around and the minimum lead,
 * the decoded-length fallback, combat hysteresis, a p2 theme that decodes late, a missing p1, a
 * zone change mid-intro, death during a crossfade, region flicker, a stinger during a crossfade,
 * and low health across death and respawn.
 */
import { describe, expect, it } from 'vitest';
import { MIX, MUSIC, TIMING } from '../src/audio/config';
import {
  barSec,
  BEAT_FALLBACK_SEC,
  beatSec,
  INDOOR_SETTLE_SEC,
  loopSec,
  MusicDirector,
  nextBarOf,
  RISER_SEC,
  trackTableFromManifest,
  type DirectorCommand,
  type TrackInfo,
  type TrackTable,
} from '../src/audio/director';
import { MusicSink, type MusicSinkDeps } from '../src/audio/musicSink';
import manifestJson from '../src/audio/sound_manifest.json';
import type { DirectorInput, EngagedBoss, ManifestEntry, SoundManifest } from '../src/audio/types';
import { FakeAudioBuffer, FakeAudioContext, type FakeGain } from './audioFakes';

const REAL = manifestJson as unknown as SoundManifest;

const BASE: DirectorInput = {
  screen: 'game',
  unlocked: true,
  zoneId: 'zone_trenches',
  indoor: false,
  firstVisit: false,
  combat: false,
  boss: null,
  bossReady: true,
  bossDefeated: null,
  hpShare: 1,
  dead: false,
};

const sludge = (hpShare = 1): EngagedBoss => ({
  enemyId: 'e900',
  defId: 'enemy_sludge_mother',
  musicId: 'sludge_mother',
  hpShare,
  level: 25,
});

type Rec = DirectorCommand & { t: number };

function rig(table: TrackTable = trackTableFromManifest(REAL)) {
  const clock = { t: 0, now: () => clock.t };
  const cmds: Rec[] = [];
  const d = new MusicDirector(table, clock, (c) => cmds.push({ ...c, t: clock.t }));
  const run = (input: Partial<DirectorInput>, until: number, dt = 0.05) => {
    do {
      d.update({ ...BASE, ...input });
      clock.t = Math.round((clock.t + dt) * 1000) / 1000;
    } while (clock.t < until);
    clock.t = until;
  };
  const of = <K extends DirectorCommand['kind']>(kind: K, from = 0) =>
    cmds.slice(from).filter((c): c is Extract<Rec, { kind: K }> => c.kind === kind);
  return { d, clock, cmds, run, of, table };
}

const playing = (info: TrackInfo, anchorT = 0, anchorPos = 0) => ({
  info,
  anchorT,
  anchorPos,
  rate: 1,
});

describe('director edges: bar maths', () => {
  const table = trackTableFromManifest(REAL);
  const p1 = table.track('mus_boss_sludge_mother_p1')!; // 2 s bars, a 60.007 s loop

  it('the next bar across the loop point is the loop point, not the 7 ms tail', () => {
    expect(nextBarOf(playing(p1), 59)).toBeCloseTo(60.007, 6);
    expect(nextBarOf(playing(p1), 120)).toBeCloseTo(120.014 + 2, 6);
  });

  it('respects the minimum lead, also across the loop point', () => {
    const lead = MUSIC.quantizeMinLeadSec;
    // Just inside the lead before the loop point: the bar after it.
    expect(nextBarOf(playing(p1), 60.007 - lead + 0.01)).toBeCloseTo(62.007, 6);
    expect(nextBarOf(playing(p1), 60.007 - lead - 0.01)).toBeCloseTo(60.007, 6);
    const t = nextBarOf(playing(p1), 12 - lead + 0.01);
    expect(t).toBeCloseTo(14, 6);
    expect(nextBarOf(playing(p1), 12 - lead - 0.01)).toBeCloseTo(12, 6);
  });

  it('a track that has not started yet has its first downbeat next', () => {
    expect(nextBarOf(playing(p1, 10), 9)).toBe(10);
    // ...unless the start is inside the minimum lead: then its second bar.
    expect(nextBarOf(playing(p1, 10), 10 - MUSIC.quantizeMinLeadSec / 2)).toBeCloseTo(12, 6);
  });
});

describe('director edges: the track table', () => {
  it('returns one object per id, refreshed in place (no per-frame allocation)', () => {
    let decoded: number | null = null;
    const table = trackTableFromManifest(REAL, { lengthOf: () => decoded });
    const a = table.track('mus_zone_bunker')!;
    expect(a.decoded).toBe(false);
    decoded = 60.8;
    const b = table.track('mus_zone_bunker')!;
    expect(b).toBe(a);
    expect(b.decoded).toBe(true);
  });

  it('a shorter decoded buffer cuts the loop; with no manifest length the buffer is the loop', () => {
    const patched: SoundManifest = {
      version: 1,
      sounds: REAL.sounds.map((s) =>
        s.id === 'mus_zone_ranch'
          ? ({ ...s, music: { ...s.music!, loopSeconds: null } } as ManifestEntry)
          : s,
      ),
    };
    const table = trackTableFromManifest(patched, {
      lengthOf: (id) => (id === 'mus_zone_treasury' ? 63.5 : id === 'mus_zone_ranch' ? 62 : null),
    });
    expect(loopSec(table.track('mus_zone_treasury')!)).toBeCloseTo(63.5, 6);
    expect(loopSec(table.track('mus_zone_ranch')!)).toBeCloseTo(62, 6);
    // Not decoded: the manifest's loop.
    expect(loopSec(table.track('mus_zone_trenches')!)).toBeCloseTo(61.333, 3);
  });
});

describe('director edges: combat hysteresis', () => {
  it('a one-frame combat blip does not switch the music; a held signal does after one tick', () => {
    const { d, run } = rig();
    run({}, 2);
    run({ combat: true }, 2.05);
    run({}, 3);
    expect(d.state).toBe('explore');
    run({ combat: true }, 3 + TIMING.tickMs / 1000 - 0.1);
    expect(d.state).toBe('explore');
    run({ combat: true }, 4);
    expect(d.state).toBe('combat');
  });

  it('a re-aggro during the outgoing fade waits for it, so the combat track never doubles', () => {
    const { d, cmds, run, of, table } = rig();
    run({ zoneId: 'zone_treasury' }, 2);
    run({ zoneId: 'zone_treasury', combat: true }, 4);
    expect(d.state).toBe('combat');
    run({ zoneId: 'zone_treasury' }, 10.1);
    expect(d.state).toBe('explore');
    const exitAt = of('stop').find((c) => c.trackId === 'mus_combat_general')!.at;
    const n = cmds.length;
    run({ zoneId: 'zone_treasury', combat: true }, exitAt + MUSIC.crossfadeSec - 0.05);
    expect(d.state).toBe('explore');
    expect(of('play', n)).toEqual([]);
    run({ zoneId: 'zone_treasury', combat: true }, exitAt + MUSIC.crossfadeSec + 0.1);
    expect(d.state).toBe('combat');
    const again = of('play', n)[0];
    expect(again.trackId).toBe('mus_combat_general');
    expect(again.at).toBeGreaterThanOrEqual(exitAt + MUSIC.crossfadeSec);
    void table;
  });
});

describe('director edges: boss theme availability', () => {
  it('a p2 that is not decoded at the phase change lifts p1, then takes over once decoded', () => {
    const p2Id = 'mus_boss_sludge_mother_p2';
    let p2Decoded = false;
    const table = trackTableFromManifest(REAL, {
      available: (e) => e.id === p2Id || e.files.length > 0,
      lengthOf: (id) => (id === p2Id ? (p2Decoded ? 48 : null) : null),
    });
    const { d, cmds, run, of } = rig(table);
    run({}, 2);
    run({ boss: sludge() }, 10);
    run({ boss: sludge(0.4) }, 14);
    expect(d.state).toBe('boss_p2');
    expect(of('shelf')).toHaveLength(1);
    expect(of('play').some((c) => c.trackId === p2Id)).toBe(false);
    p2Decoded = true;
    const n = cmds.length;
    run({ boss: sludge(0.4) }, 15);
    const p2 = of('play', n)[0];
    expect(p2.trackId).toBe(p2Id);
    expect(p2.offsetSec % barSec(table.track(p2Id)!)).toBeCloseTo(0, 6);
  });

  it('a p1 with no files keeps the current music and the fight still runs to victory', () => {
    const table = trackTableFromManifest(REAL, {
      available: (e) => !/^mus_boss_sludge_mother_p[12]$/.test(e.id) && e.files.length > 0,
    });
    const { d, run, of } = rig(table);
    run({}, 2);
    run({ boss: sludge() }, 2.05);
    expect(d.state).toBe('boss_intro');
    expect(of('stop')).toEqual([]);
    expect(d.track).toBe('mus_zone_trenches');
    run({ boss: sludge() }, 10);
    expect(d.state).toBe('boss_p1');
    run({ boss: sludge(0.3) }, 14);
    expect(d.state).toBe('boss_p2');
    expect(of('shelf')[0].trackId).toBe('mus_zone_trenches');
    run({ bossDefeated: { enemyId: 'e900', delayMs: 0 } }, 14.05);
    expect(d.state).toBe('victory');
    run({}, 30);
    expect(d.state).toBe('explore');
  });

  it('a zone change mid-intro lifts the −18 dB dip and releases the boss scope', () => {
    const { d, cmds, run, of } = rig();
    run({}, 2);
    run({ boss: sludge() }, 2.5);
    expect(d.state).toBe('boss_intro');
    const n = cmds.length;
    run({ zoneId: 'zone_treasury' }, 3);
    expect(d.state).toBe('explore');
    expect(of('unduck', n)).toContainEqual(
      expect.objectContaining({ bus: 'music', key: 'boss_intro' }),
    );
    expect(of('release', n)).toContainEqual(
      expect.objectContaining({ scope: 'boss:sludge_mother' }),
    );
    // Boss intro → zone: the pending p1 is stopped too.
    expect(of('stop', n).map((c) => c.trackId)).toContain('mus_boss_sludge_mother_p1');
  });
});

describe('director edges: region flicker, stingers, low health', () => {
  it('an indoor flag that flickers every frame never moves the filter; a settled one does', () => {
    const { cmds, run, of } = rig();
    run({}, 1);
    const n = cmds.length;
    for (let i = 0; i < 40; i++) run({ indoor: i % 2 === 0 }, 1 + (i + 1) * 0.05, 0.05);
    expect(of('lowpass', n)).toEqual([]);
    run({ indoor: true }, 3 + INDOOR_SETTLE_SEC + 0.1);
    expect(of('lowpass', n)).toEqual([expect.objectContaining({ hz: MIX.lowpass.indoorHz })]);
  });

  it('steady frames emit nothing', () => {
    const { cmds, run } = rig();
    run({ hpShare: 0.1, combat: true, indoor: true }, 5);
    const n = cmds.length;
    run({ hpShare: 0.1, combat: true, indoor: true }, 6);
    expect(cmds.length).toBe(n);
  });

  it('a stinger during a pending zone crossfade lands on the new track’s grid, not before now', () => {
    const { d, clock, cmds, run, of, table } = rig();
    run({}, 3.4);
    run({ zoneId: 'zone_treasury' }, 3.45);
    const start = of('play').find((c) => c.trackId === 'mus_zone_treasury')!.at;
    expect(start).toBeGreaterThan(clock.t);
    const n = cmds.length;
    d.stinger('stg.level_up');
    const st = of('stinger', n)[0];
    expect(st.at).toBeGreaterThanOrEqual(clock.t);
    const beat = beatSec(table.track('mus_zone_treasury')!);
    expect(((st.at - start) / beat) % 1).toBeCloseTo(0, 6);
  });

  it('low health clears on death, stays off through respawn, and comes back only when low again', () => {
    const { d, cmds, run, of } = rig();
    run({ hpShare: 0.1 }, 2);
    expect(d.lowHealth).toBe(true);
    let n = cmds.length;
    run({ hpShare: 0, dead: true }, 3);
    expect(d.lowHealth).toBe(false);
    expect(of('loop', n)).toContainEqual(
      expect.objectContaining({ trigger: 'low_health.heartbeat', on: false }),
    );
    expect(of('lowpass', n)).toEqual([expect.objectContaining({ hz: MIX.lowpass.idleHz })]);
    n = cmds.length;
    run({ hpShare: 1 }, 5);
    expect(d.state).toBe('explore');
    expect(d.lowHealth).toBe(false);
    expect(of('loop', n)).toEqual([]);
    run({ hpShare: 0.2 }, 6);
    expect(d.lowHealth).toBe(true);
    expect(of('loop', n).filter((c) => c.trigger === 'low_health.heartbeat' && c.on)).toHaveLength(
      1,
    );
  });
});

function sinkRig() {
  const ctx = new FakeAudioContext();
  const bus = ctx.createGain();
  const played: unknown[] = [];
  const buffers = new Map([
    ['mus_zone_trenches', new FakeAudioBuffer(61.333)],
    ['mus_zone_treasury', new FakeAudioBuffer(63)],
  ]);
  const deps: MusicSinkDeps = {
    ctx: () => ctx as never,
    musicBus: () => bus as never,
    buffer: (id) => buffers.get(id) ?? null,
    whenReady: () => Promise.resolve(false),
    acquire: () => undefined,
    release: () => undefined,
    duck: () => undefined,
    unduck: () => undefined,
    setMusicLowpass: () => undefined,
    play: (c) => (played.push(c), true),
    loop: () => null,
    entry: (id) => REAL.sounds.find((s) => s.id === id) ?? null,
    later: () => undefined,
  };
  return { ctx, bus, played, sink: new MusicSink(deps, trackTableFromManifest(REAL)) };
}

/** The fade gain of the n-th track built (shelf → level → fade per track; [0] bus, [1] tracks). */
const fadeOf = (ctx: FakeAudioContext, n: number) =>
  (ctx.made.gains[2 + n * 2 + 1] as FakeGain).gain;

describe('music sink edges', () => {
  it('a track stopped before its quantised start never sounds', () => {
    const { ctx, sink } = sinkRig();
    sink.apply({
      kind: 'play',
      trackId: 'mus_zone_treasury',
      role: 'main',
      at: 2,
      offsetSec: 0,
      fadeInSec: 2.5,
    });
    sink.apply({ kind: 'stop', trackId: 'mus_zone_treasury', at: 1, fadeOutSec: 1.5 });
    const g = fadeOf(ctx, 0);
    expect(g.events.slice(-2)).toEqual([
      { method: 'cancelScheduledValues', time: 1 },
      { method: 'setValueAtTime', value: 0, time: 1 },
    ]);
    expect(ctx.made.sources[0].stoppedAt).toBe(1);
  });

  it('a stop mid-fade-in holds the reached level and fades from there (no ramp back up)', () => {
    const { ctx, sink } = sinkRig();
    sink.apply({
      kind: 'play',
      trackId: 'mus_zone_treasury',
      role: 'main',
      at: 0,
      offsetSec: 0,
      fadeInSec: 2,
    });
    sink.apply({ kind: 'stop', trackId: 'mus_zone_treasury', at: 1, fadeOutSec: 1 });
    const g = fadeOf(ctx, 0);
    const i = g.events.findIndex((e) => e.method === 'cancelScheduledValues');
    const after = g.events.slice(i);
    expect(after[0]).toEqual({ method: 'cancelScheduledValues', time: 1 });
    // Half-way through an equal-power fade-in: sin(π/4).
    expect(after[1].method).toBe('linearRampToValueAtTime');
    expect(after[1].time).toBe(1);
    expect(after[1].value).toBeCloseTo(Math.SQRT1_2, 6);
    // Then an equal-power fade-out from there: never above the held level, 0 at the end.
    const out = after.slice(2);
    expect(out.every((e) => e.method === 'linearRampToValueAtTime')).toBe(true);
    for (const e of out) expect(e.value!).toBeLessThanOrEqual(Math.SQRT1_2 + 1e-9);
    expect(out[out.length - 1]).toMatchObject({ value: 0, time: 2 });
    // Midway the curve is cos(π/4) of the held level.
    const mid = out.find((e) => Math.abs(e.time - 1.5) < 1e-9)!;
    expect(mid.value).toBeCloseTo(Math.SQRT1_2 * Math.SQRT1_2, 6);
  });

  it('loops at the manifest loop length, never past a shorter decoded buffer', () => {
    const { ctx, sink } = sinkRig();
    sink.apply({
      kind: 'play',
      trackId: 'mus_zone_treasury',
      role: 'main',
      at: 0,
      offsetSec: 0,
      fadeInSec: 0,
    });
    expect(ctx.made.sources[0].loopEnd).toBe(63); // manifest 64 s, buffer 63 s
  });

  it('a stinger ducks the music tracks, not itself (AUDIO_SPEC §5)', () => {
    const { ctx, sink, played } = sinkRig();
    sink.apply({ kind: 'stinger', id: 'stg_level_up', at: 0 });
    expect(played).toEqual([{ trigger: 'stg.level_up', delayMs: 0, self: true }]);
    const tracks = (ctx.made.gains[1] as FakeGain).gain;
    expect(tracks.events.some((e) => e.value !== undefined && e.value < 1)).toBe(true);
    // The stinger goes through the player (its own voice on the music bus), not the tracks gain.
    expect(ctx.made.sources).toHaveLength(0);
  });
});

/** The real manifest with entries patched (a synthetic p2, a tempo-less loop). */
function patched(patch: Record<string, Partial<ManifestEntry>>): SoundManifest {
  return {
    version: 1,
    sounds: REAL.sounds.map((s) =>
      patch[s.id]
        ? ({ ...s, ...patch[s.id], music: { ...s.music!, ...patch[s.id].music } } as ManifestEntry)
        : s,
    ),
  };
}
const FILES: Partial<ManifestEntry> = {
  status: 'new',
  files: ['audio/music/x.ogg', 'audio/music/x.m4a'],
};

describe('director edges: AUDIO_SPEC §9 music timing', () => {
  it('p1 → p2 carries the play offset mod the p2 loop length when the lengths differ', () => {
    // Real p1: mus_boss_wrongnamer_chief_p1, 128 BPM 4/4 (1.875 s bars), loopSeconds 60.007.
    // Synthetic p2: same tempo, 18 bars = 33.75 s.
    const p2Id = 'mus_boss_wrongnamer_chief_p2';
    const m = patched({ [p2Id]: { ...FILES, music: { bars: 18, loopSeconds: 33.75 } as never } });
    const table = trackTableFromManifest(m);
    const p1Info = table.track('mus_boss_wrongnamer_chief_p1')!;
    expect(loopSec(p1Info)).toBeCloseTo(60.007, 6); // straight from the manifest
    const chief = (hpShare: number): EngagedBoss => ({
      enemyId: 'e902',
      defId: 'enemy_wrongnamer_chief',
      musicId: 'wrongnamer_chief',
      hpShare,
      level: 30,
    });
    const { d, cmds, run, of } = rig(table);
    run({}, 2);
    run({ boss: chief(1) }, 50); // p1 started at ~4.4; well past 33.75 s of it
    expect(d.state).toBe('boss_p1');
    const n = cmds.length;
    run({ boss: chief(0.4) }, 50.05);
    const p1 = of('play').find((c) => c.trackId === 'mus_boss_wrongnamer_chief_p1')!;
    const p2 = of('play', n).find((c) => c.trackId === p2Id)!;
    const pos1 = (p2.at - p1.at + p1.offsetSec) % 60.007;
    expect(pos1).toBeGreaterThan(33.75); // the mod matters
    const bar = (60 / 128) * 4;
    expect(p2.offsetSec).toBeCloseTo(Math.floor((pos1 % 33.75) / bar + 1e-6) * bar, 6);
    expect(p2.offsetSec).toBeLessThan(33.75);
    // On the next p1 bar, with the 0.4 s equal-power crossfade.
    expect(((((p2.at - p1.at) / bar) % 1) + 1) % 1).toBeCloseTo(0, 6);
    expect(p2.fadeInSec).toBe(MUSIC.phaseP2FadeInSec);
    expect(of('stop', n)).toContainEqual(
      expect.objectContaining({
        trackId: 'mus_boss_wrongnamer_chief_p1',
        at: p2.at,
        fadeOutSec: MUSIC.phaseP1FadeSec,
      }),
    );
    expect([MUSIC.phaseP1FadeSec, MUSIC.phaseP2FadeInSec]).toEqual([0.4, 0.4]);
  });

  it('the decoded loop length, when known, is the grid the p2 offset wraps at', () => {
    const p2Id = 'mus_boss_wrongnamer_chief_p2';
    const m = patched({ [p2Id]: FILES }); // manifest p2: 45 s
    const table = trackTableFromManifest(m, {
      lengthOf: (id) => (id === p2Id ? 30 : id === 'mus_boss_wrongnamer_chief_p1' ? 60.007 : null),
    });
    expect(loopSec(table.track(p2Id)!)).toBe(30);
    const chief = (hpShare: number): EngagedBoss => ({
      enemyId: 'e902',
      defId: 'enemy_wrongnamer_chief',
      musicId: 'wrongnamer_chief',
      hpShare,
      level: 30,
    });
    const { run, of, cmds } = rig(table);
    run({}, 2);
    run({ boss: chief(1) }, 44);
    const n = cmds.length;
    run({ boss: chief(0.4) }, 44.05);
    const p1 = of('play').find((c) => c.trackId === 'mus_boss_wrongnamer_chief_p1')!;
    const p2 = of('play', n).find((c) => c.trackId === p2Id)!;
    const pos1 = (p2.at - p1.at + p1.offsetSec) % 60.007;
    const bar = 1.875;
    expect(p2.offsetSec).toBeCloseTo(Math.floor((pos1 % 30) / bar + 1e-6) * bar, 6);
  });

  it('a next bar more than 2.5 s away falls back to the next beat', () => {
    // Bunker: 75 BPM 4/4, 3.2 s bars from t=0. Combat decided at 3.25 → bar 6.4 is 3.15 s away.
    const { run, of, cmds, table } = rig();
    run({ zoneId: 'zone_bunker' }, 2.65);
    const n = cmds.length;
    run({ zoneId: 'zone_bunker', combat: true }, 3.3);
    const combat = of('play', n)[0];
    expect(combat.trackId).toBe('mus_combat_general');
    const info = table.track('mus_zone_bunker')!;
    expect(barSec(info)).toBeGreaterThan(BEAT_FALLBACK_SEC);
    expect(combat.at).toBeCloseTo(4, 6); // beat 5 (0.8 s beats), not the 6.4 s bar
    expect(combat.at - 3.25).toBeGreaterThanOrEqual(MUSIC.quantizeMinLeadSec);
    expect(BEAT_FALLBACK_SEC).toBe(2.5);
  });

  it('with no tempo data a transition is an unquantised 1.5 s crossfade', () => {
    const m = patched({ mus_zone_bunker: { music: { bpm: 0 } as never } });
    const { run, of, cmds } = rig(trackTableFromManifest(m));
    run({ zoneId: 'zone_bunker' }, 2.65);
    const n = cmds.length;
    run({ zoneId: 'zone_bunker', combat: true }, 3.3);
    const combat = of('play', n)[0];
    expect(combat.at).toBeCloseTo(3.25, 6);
    expect(combat.fadeInSec).toBe(MUSIC.crossfadeSec);
    expect(of('stop', n)[0]).toMatchObject({
      trackId: 'mus_zone_bunker',
      fadeOutSec: MUSIC.crossfadeSec,
    });
    expect(MUSIC.crossfadeSec).toBe(1.5);
  });

  it('the final blow: music and ambience −30 dB, other sfx −12 dB, 10 / 220 / 300 ms', () => {
    const { run, of, cmds } = rig();
    run({}, 2);
    run({ boss: sludge(0.4) }, 6);
    const n = cmds.length;
    run({ boss: null, bossDefeated: { enemyId: 'e900', delayMs: 0 } }, 6.05);
    const ducks = of('duck', n).filter((c) => c.key === 'final_blow');
    expect(ducks.map((c) => [c.bus, c.db])).toEqual([
      ['music', -30],
      ['ambience', -30],
      ['sfx.enemy', -12],
      ['sfx.world', -12],
    ]);
    for (const c of ducks)
      expect([c.attackSec, c.holdSec, c.releaseSec]).toEqual([0.01, 0.22, 0.3]);
  });

  it('keeps a bounded structured log of { t, from, to, reason } beside the text one', () => {
    const { d, run } = rig();
    run({ screen: 'menu' }, 1);
    run({}, 2);
    run({ hpShare: 0.1 }, 3);
    expect(d.entries[0]).toEqual({ t: 0, from: 'silent', to: 'menu', reason: '' });
    expect(d.entries[1]).toEqual({ t: 1, from: 'menu', to: 'explore', reason: 'zone_trenches' });
    expect(d.entries[2]).toMatchObject({ from: 'explore', to: 'explore', reason: 'low_health on' });
    for (let i = 0; i < 40; i++) {
      run({ screen: 'menu' }, 4 + i * 2);
      run({}, 5 + i * 2);
    }
    expect(d.entries).toHaveLength(MUSIC.logLines);
    expect(d.log).toHaveLength(MUSIC.logLines);
    expect(d.entries[d.entries.length - 1].to).toBe(
      d.log[d.log.length - 1].includes('→explore') ? 'explore' : 'menu',
    );
  });
});

describe('director edges: the shared riser and phase hit', () => {
  const p1Id = 'mus_boss_sludge_mother_p1';
  const phase = (table: TrackTable) => {
    const { run, of, cmds } = rig(table);
    run({}, 2);
    run({ boss: sludge() }, 20);
    const n = cmds.length;
    run({ boss: sludge(0.4) }, 20.05);
    const riser = of('sfx', n).find((c) => c.trigger === 'boss.riser')!;
    const hit = of('sfx', n).find((c) => c.trigger === 'boss.phase_hit')!;
    const p1 = of('play').find((c) => c.trackId === p1Id)!;
    return { riser, hit, p1, sfx: of('sfx', n) };
  };

  it('ends the 4 s riser on the p2 bar, with the phase hit (not the intro impact) on it', () => {
    const { riser, hit, p1, sfx } = phase(trackTableFromManifest(REAL));
    expect(RISER_SEC).toBe(4);
    expect(riser.at).toBeGreaterThanOrEqual(20);
    expect(riser.at + RISER_SEC).toBeCloseTo(hit.at, 9);
    expect(((((hit.at - p1.at) / 2) % 1) + 1) % 1).toBeCloseTo(0, 6); // a 2 s sludge p1 bar
    expect(sfx.map((c) => c.trigger)).not.toContain('boss.impact_deep');
    expect(sfx).toContainEqual(
      expect.objectContaining({ trigger: 'boss.phase.enemy_sludge_mother', at: hit.at }),
    );
  });

  it('uses the decoded riser length when the loader knows it', () => {
    const table = trackTableFromManifest(REAL, {
      lengthOf: (id) => (id === 'sfx_boss_riser' ? 3.7 : null),
    });
    const { riser, hit } = phase(table);
    expect(riser.at + 3.7).toBeCloseTo(hit.at, 9);
    expect(hit.at - 20).toBeGreaterThanOrEqual(3.7);
  });
});

describe('director edges: buffers around a boss fight', () => {
  it('re-requests the explore loop on victory and on defeat, before it is needed', () => {
    const { run, of, cmds } = rig();
    run({}, 2);
    run({ boss: sludge(0.4) }, 6);
    let n = cmds.length;
    run({ bossDefeated: { enemyId: 'e900', delayMs: 0 } }, 6.05);
    expect(of('prefetch', n)).toEqual([
      expect.objectContaining({ kind: 'prefetch', trackId: 'mus_zone_trenches' }),
    ]);
    run({}, 20);
    n = cmds.length;
    run({ dead: true, hpShare: 0 }, 21);
    expect(of('prefetch', n)).toEqual([
      expect.objectContaining({ kind: 'prefetch', trackId: 'mus_zone_trenches' }),
    ]);
  });

  it('the sink lets go of a stopped explore loop once faded, and prefetch starts a load', async () => {
    const ctx = new FakeAudioContext();
    const asked: string[] = [];
    const deps: MusicSinkDeps = {
      ctx: () => ctx as never,
      musicBus: () => ctx.createGain() as never,
      buffer: (id) => (id === 'mus_zone_trenches' ? new FakeAudioBuffer(61.333) : null),
      whenReady: (id) => (asked.push(id), Promise.resolve(true)),
      acquire: () => undefined,
      release: () => undefined,
      duck: () => undefined,
      unduck: () => undefined,
      setMusicLowpass: () => undefined,
      play: () => true,
      loop: () => null,
      entry: () => null,
      later: () => undefined,
    };
    const sink = new MusicSink(deps, trackTableFromManifest(REAL));
    sink.apply({
      kind: 'play',
      trackId: 'mus_zone_trenches',
      role: 'main',
      at: 0,
      offsetSec: 0,
      fadeInSec: 0,
    });
    // Boss intro: explore stops at the sting's hit (2.4 s) with a 0.3 s fade.
    sink.apply({ kind: 'stop', trackId: 'mus_zone_trenches', at: 2.4, fadeOutSec: 0.3 });
    expect(sink.playing).toEqual(['mus_zone_trenches']);
    ctx.advance(2.8);
    expect(sink.playing).toEqual([]);
    sink.apply({ kind: 'prefetch', trackId: 'mus_zone_trenches' });
    expect(asked).toEqual(['mus_zone_trenches']);
  });
});
