/**
 * The music director (docs/audio/SOUND_ARCHITECTURE.md §3, AUDIO_SPEC §8) with a fake clock and a
 * recording sink, against the real sound manifest (each track's own tempo), plus the music sink
 * against the fake AudioContext.
 */
import { describe, expect, it } from 'vitest';
import { isKnownTrigger } from '../src/audio/catalog';
import { MIX, MUSIC } from '../src/audio/config';
import {
  barSec,
  beatSec,
  loopSec,
  MusicDirector,
  RISER_SEC,
  STINGER_HIT_DEFAULT_SEC,
  STINGER_LENGTH_SEC,
  trackTableFromManifest,
  type DirectorCommand,
  type TrackTable,
} from '../src/audio/director';
import { MusicSink, STINGER_DUCK, type MusicSinkDeps } from '../src/audio/musicSink';
import manifestJson from '../src/audio/sound_manifest.json';
import type { DirectorInput, EngagedBoss, ManifestEntry, SoundManifest } from '../src/audio/types';
import { FakeAudioBuffer, FakeAudioContext, FakeGain } from './audioFakes';

const REAL = manifestJson as unknown as SoundManifest;

/** The real manifest with some entries changed (a p2 that has arrived, a drifting loop). */
function patched(patch: Record<string, Partial<ManifestEntry>>): SoundManifest {
  return {
    version: 1,
    sounds: REAL.sounds.map((s) =>
      patch[s.id] ? { ...s, ...patch[s.id], music: { ...s.music!, ...patch[s.id].music } } : s,
    ),
  };
}
const ARRIVED: Partial<ManifestEntry> = {
  status: 'new',
  files: ['audio/music/x.ogg', 'audio/music/x.m4a'],
};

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
const captain = (hpShare = 0.4): EngagedBoss => ({
  enemyId: 'e901',
  defId: 'enemy_captain_motion',
  musicId: 'captain_motion',
  hpShare,
  level: 65,
});

type Rec = DirectorCommand & { t: number };

/**
 * The real manifest with every boss p2 theme unavailable: the lift path (p1 gets a shelf and gain
 * on the p2 bar) that a missing or undecoded p2 takes.
 */
const NO_P2 = (): TrackTable =>
  trackTableFromManifest(REAL, {
    available: (e) =>
      (e.status === 'new' || e.status === 'existing') && e.files.length > 0 && !/_p2$/.test(e.id),
  });

function rig(manifest: SoundManifest | TrackTable = REAL) {
  const table = 'sounds' in manifest ? trackTableFromManifest(manifest) : manifest;
  const clock = { t: 0, now: () => clock.t };
  const cmds: Rec[] = [];
  const d = new MusicDirector(table, clock, (c) => cmds.push({ ...c, t: clock.t }));
  /** Calls update every `dt` from now until `until` (inclusive of the first frame). */
  const run = (input: Partial<DirectorInput>, until: number, dt = 0.05) => {
    do {
      d.update({ ...BASE, ...input });
      clock.t = Math.round((clock.t + dt) * 1000) / 1000;
    } while (clock.t < until);
    clock.t = until;
  };
  const since = (n: number) => cmds.slice(n);
  const of = <K extends DirectorCommand['kind']>(kind: K, from = 0) =>
    cmds.slice(from).filter((c): c is Extract<Rec, { kind: K }> => c.kind === kind);
  return { d, clock, cmds, run, since, of, table };
}

/** Where `trackId` started (its last play) in the recorded commands. */
function startOf(cmds: Rec[], trackId: string) {
  const p = cmds.filter(
    (c): c is Extract<Rec, { kind: 'play' }> => c.kind === 'play' && c.trackId === trackId,
  );
  const last = p[p.length - 1];
  if (!last) throw new Error(`${trackId} never played`);
  return last;
}

/** True when time `t` is on a bar (or beat) boundary of `trackId` as it was started, ±1 ms. */
function onGrid(
  table: TrackTable,
  cmds: Rec[],
  trackId: string,
  t: number,
  unit: 'bar' | 'beat' = 'bar',
) {
  const info = table.track(trackId)!;
  const start = startOf(cmds, trackId);
  const step = unit === 'bar' ? barSec(info) : beatSec(info);
  const L = loopSec(info);
  const pos = start.offsetSec + (t - start.at);
  const within = ((pos % L) + L) % L;
  const r = within % step;
  return r < 0.001 || step - r < 0.001 || L - within < 0.001;
}

describe('music director: the AUDIO_SPEC §8 scenario', () => {
  it('menu → explore → combat → explore → boss_intro → boss_p1 → boss_p2 → victory → explore', () => {
    const { d, clock, cmds, run, of, table } = rig(NO_P2());

    run({ screen: 'menu' }, 1);
    expect(d.state).toBe('menu');
    expect(of('play').map((c) => c.trackId)).toEqual(['mus_title']);

    run({}, 10);
    expect(d.state).toBe('explore');
    expect(startOf(cmds, 'mus_zone_trenches').at).toBe(1);
    expect(of('stop').map((c) => c.trackId)).toEqual(['mus_title']);

    // Trenches combat shares the zone's 90 BPM 4/4: it layers on the next explore bar.
    let n = cmds.length;
    run({ combat: true }, 12);
    expect(d.state).toBe('combat');
    const layer = of('play', n)[0];
    expect(layer).toMatchObject({ trackId: 'mus_combat_trenches', role: 'layer' });
    expect(onGrid(table, cmds, 'mus_zone_trenches', layer.at)).toBe(true);
    expect(layer.at - 10).toBeGreaterThanOrEqual(MUSIC.quantizeMinLeadSec);
    expect(layer.offsetSec % barSec(table.track('mus_combat_trenches')!)).toBeCloseTo(0, 6);
    expect(of('gain', n)[0]).toMatchObject({
      trackId: 'mus_zone_trenches',
      db: MUSIC.combatExploreDuckDb,
      at: layer.at,
    });

    // Six quiet seconds end the fight: the layer fades over 2 bars from an explore bar.
    n = cmds.length;
    run({}, 19);
    expect(d.state).toBe('explore');
    const stopLayer = of('stop', n).find((c) => c.trackId === 'mus_combat_trenches')!;
    expect(onGrid(table, cmds, 'mus_zone_trenches', stopLayer.at)).toBe(true);
    expect(stopLayer.fadeOutSec).toBeCloseTo(2 * barSec(table.track('mus_zone_trenches')!), 6);

    // Boss intro: −18 dB, the sting and the impact at once, p1 from bar 1 at the hit.
    run({}, 25);
    n = cmds.length;
    run({ boss: sludge() }, 25.05);
    expect(d.state).toBe('boss_intro');
    const intro = cmds.slice(n);
    const hit = 25 + STINGER_HIT_DEFAULT_SEC;
    expect(intro).toContainEqual(
      expect.objectContaining({ kind: 'acquire', scope: 'boss:sludge_mother' }),
    );
    expect(intro).toContainEqual(
      expect.objectContaining({
        kind: 'duck',
        bus: 'music',
        db: MIX.ducks.bossIntroMusicDb,
        at: 25,
      }),
    );
    expect(intro).toContainEqual(
      expect.objectContaining({ kind: 'stinger', id: 'stg_boss_intro', at: 25 }),
    );
    expect(intro).toContainEqual(
      expect.objectContaining({ kind: 'sfx', trigger: 'boss.engage.enemy_sludge_mother', at: 25 }),
    );
    expect(intro).toContainEqual(
      expect.objectContaining({ kind: 'sfx', trigger: 'boss.impact_deep', at: 25 }),
    );
    expect(startOf(cmds, 'mus_boss_sludge_mother_p1')).toMatchObject({ at: hit, offsetSec: 0 });
    expect(intro).toContainEqual(
      expect.objectContaining({ kind: 'stop', trackId: 'mus_zone_trenches', at: hit }),
    );

    // The sting ends: boss_p1.
    run({ boss: sludge() }, 25 + STINGER_LENGTH_SEC.stg_boss_intro + 0.1);
    expect(d.state).toBe('boss_p1');

    // Half HP: the riser ends on a p1 bar; p2 is unavailable here, so p1 is lifted on that bar.
    run({ boss: sludge() }, 40);
    n = cmds.length;
    run({ boss: sludge(0.5) }, 40.05);
    expect(d.state).toBe('boss_p2');
    const riser = of('sfx', n).find((c) => c.trigger === 'boss.riser')!;
    const bar = riser.at + RISER_SEC;
    expect(onGrid(table, cmds, 'mus_boss_sludge_mother_p1', bar)).toBe(true);
    expect(riser.at).toBeGreaterThanOrEqual(40);
    expect(of('sfx', n)).toContainEqual(
      expect.objectContaining({ trigger: 'boss.phase_hit', at: bar }),
    );
    expect(of('shelf', n)[0]).toMatchObject({
      trackId: 'mus_boss_sludge_mother_p1',
      at: bar,
      db: 3,
    });
    expect(of('gain', n)[0]).toMatchObject({
      trackId: 'mus_boss_sludge_mother_p1',
      at: bar,
      db: 1.5,
    });
    expect(of('play', n)).toEqual([]);

    // The killing blow lands 300 ms later (its flight): near-silence, then death + victory sting.
    run({ boss: sludge(0.3) }, 50);
    n = cmds.length;
    run({ bossDefeated: { enemyId: 'e900', delayMs: 300 } }, 50.05);
    expect(d.state).toBe('victory');
    const blow = 50.3;
    const after = blow + MUSIC.finalBlowMs / 1000;
    const fin = cmds.slice(n);
    expect(fin).toContainEqual(
      expect.objectContaining({
        kind: 'duck',
        bus: 'music',
        db: MIX.ducks.finalBlowMusicDb,
        at: blow,
      }),
    );
    expect(fin).toContainEqual(
      expect.objectContaining({ kind: 'duck', bus: 'ambience', db: MIX.ducks.finalBlowAmbienceDb }),
    );
    expect(fin).toContainEqual(
      expect.objectContaining({ kind: 'duck', bus: 'sfx.enemy', db: -12 }),
    );
    const death = fin.findIndex(
      (c) => c.kind === 'sfx' && c.trigger === 'boss.death.enemy_sludge_mother',
    );
    const sting = fin.findIndex((c) => c.kind === 'stinger' && c.id === 'stg_boss_victory');
    const duckIdx = fin.findIndex((c) => c.kind === 'duck' && c.key === 'final_blow');
    expect(duckIdx).toBeGreaterThanOrEqual(0);
    expect(death).toBeGreaterThan(duckIdx);
    expect(sting).toBeGreaterThan(duckIdx);
    expect((fin[death] as { at: number }).at).toBeCloseTo(after, 6);
    expect((fin[sting] as { at: number }).at).toBeCloseTo(after, 6);
    expect(fin).toContainEqual(
      expect.objectContaining({ kind: 'release', scope: 'boss:sludge_mother' }),
    );

    // Sting + 1 s later the explore loop comes back from bar 1 over 3 s.
    const back = after + STINGER_LENGTH_SEC.stg_boss_victory + MUSIC.victoryHoldSec;
    n = cmds.length;
    run({}, back + 0.1);
    expect(d.state).toBe('explore');
    expect(of('play', n)[0]).toMatchObject({
      trackId: 'mus_zone_trenches',
      offsetSec: 0,
      fadeInSec: MUSIC.victoryFadeInSec,
    });
    expect(of('play', n)[0].at).toBeGreaterThanOrEqual(back - 1e-9);
    void clock;

    expect(d.log.map((l) => l.replace(/^t=[\d.]+ /, ''))).toEqual([
      'silent→menu',
      'menu→explore (zone_trenches)',
      'explore→combat (layer mus_combat_trenches)',
      'combat→explore (combat over)',
      'explore→boss_intro (sludge_mother)',
      'boss_intro→boss_p1 (sludge_mother)',
      'boss_p1→boss_p2 (sludge_mother, p2 missing: p1 lifted)',
      'boss_p2→victory (sludge_mother)',
      'victory→explore (after victory)',
    ]);
    expect(d.log[4]).toBe('t=25.00 explore→boss_intro (sludge_mother)');
  });

  it('with the p2 theme present, p2 starts on the p1 bar at the same loop offset', () => {
    const m = patched({ mus_boss_sludge_mother_p2: ARRIVED });
    const { d, cmds, run, of, table } = rig(m);
    run({}, 5);
    run({ boss: sludge() }, 70); // p1 has looped (60.007 s) by now
    expect(d.state).toBe('boss_p1');
    const n = cmds.length;
    run({ boss: sludge(0.45) }, 70.05);
    const p2 = of('play', n)[0];
    expect(p2.trackId).toBe('mus_boss_sludge_mother_p2');
    expect(onGrid(table, cmds, 'mus_boss_sludge_mother_p1', p2.at)).toBe(true);
    const riser = of('sfx', n).find((c) => c.trigger === 'boss.riser')!;
    expect(riser.at + RISER_SEC).toBeCloseTo(p2.at, 6);
    // The same position (mod p2's 48 s loop), snapped down to a bar.
    const p1 = startOf(cmds, 'mus_boss_sludge_mother_p1');
    const L1 = loopSec(table.track(p1.trackId)!);
    const pos1 = (((p2.at - p1.at + p1.offsetSec) % L1) + L1) % L1;
    const info2 = table.track('mus_boss_sludge_mother_p2')!;
    const expected = Math.floor((pos1 % loopSec(info2)) / barSec(info2) + 1e-6) * barSec(info2);
    expect(p2.offsetSec).toBeCloseTo(expected, 6);
    expect(of('stop', n)).toContainEqual(
      expect.objectContaining({
        trackId: 'mus_boss_sludge_mother_p1',
        at: p2.at,
        fadeOutSec: MUSIC.phaseP1FadeSec,
      }),
    );
    expect(of('shelf', n)).toEqual([]);
  });

  it('switches from the lifted p1 to p2 once the manifest has it', () => {
    let arrived = false;
    const base = trackTableFromManifest(REAL);
    const table: TrackTable = {
      resolve: (t) => base.resolve(t),
      track: (id) => {
        const t = base.track(id);
        return t && id === 'mus_boss_sludge_mother_p2' ? { ...t, available: arrived } : t;
      },
    };
    const { d, cmds, run, of } = rig(table);
    run({}, 2);
    run({ boss: sludge() }, 12);
    run({ boss: sludge(0.4) }, 20);
    expect(d.state).toBe('boss_p2');
    expect(of('play').some((c) => c.trackId === 'mus_boss_sludge_mother_p2')).toBe(false);
    arrived = true;
    const n = cmds.length;
    run({ boss: sludge(0.4) }, 21);
    const p2 = of('play', n)[0];
    expect(p2.trackId).toBe('mus_boss_sludge_mother_p2');
    expect(onGrid(table, cmds, 'mus_boss_sludge_mother_p1', p2.at)).toBe(true);
    expect(d.log[d.log.length - 1]).toContain('mus_boss_sludge_mother_p2 arrived');
  });
});

describe('music director: quantisation and layering', () => {
  it('every quantised start sits on a bar or beat of the playing track (±1 ms)', () => {
    const { cmds, run, table, d } = rig();
    run({}, 3.3);
    for (let i = 0; i < 4; i++) {
      run({ combat: true }, 3.3 + i * 20 + 1.7);
      run({}, 3.3 + i * 20 + 15);
    }
    const layers = cmds.filter((c) => c.kind === 'play' && c.role === 'layer') as Rec[];
    expect(layers.length).toBe(4);
    for (const l of layers)
      expect(onGrid(table, cmds, 'mus_zone_trenches', (l as { at: number }).at)).toBe(true);
    d.stinger('stg.level_up');
    const st = cmds[cmds.length - 1] as Extract<Rec, { kind: 'stinger' }>;
    expect(st.kind).toBe('stinger');
    expect(onGrid(table, cmds, 'mus_zone_trenches', st.at, 'beat')).toBe(true);
  });

  it('crossfades instead of layering when tempo or meter differ (Treasury 105 vs combat 120)', () => {
    const { d, cmds, run, of, table } = rig();
    run({ zoneId: 'zone_treasury' }, 7.77);
    let n = cmds.length;
    run({ zoneId: 'zone_treasury', combat: true }, 9);
    expect(d.state).toBe('combat');
    const combat = of('play', n)[0];
    expect(combat).toMatchObject({ trackId: 'mus_combat_general', role: 'main', offsetSec: 0 });
    expect(combat.fadeInSec).toBe(MUSIC.crossfadeSec);
    expect(onGrid(table, cmds, 'mus_zone_treasury', combat.at)).toBe(true);
    expect(of('stop', n)).toContainEqual(
      expect.objectContaining({
        trackId: 'mus_zone_treasury',
        at: combat.at,
        fadeOutSec: MUSIC.crossfadeSec,
      }),
    );
    // Back: explore resumes where it left off (snapped to a bar), on a combat-track bar.
    n = cmds.length;
    run({ zoneId: 'zone_treasury' }, 20);
    const back = of('play', n)[0];
    expect(back.trackId).toBe('mus_zone_treasury');
    expect(onGrid(table, cmds, 'mus_combat_general', back.at)).toBe(true);
    const explore = table.track('mus_zone_treasury')!;
    expect(back.offsetSec % barSec(explore)).toBeCloseTo(0, 6);
    expect(back.offsetSec).toBeGreaterThan(0);
  });

  it('a layerSafe:false loop crossfades even at the same tempo', () => {
    const m = patched({ mus_combat_trenches: { music: { layerSafe: false } as never } });
    const { cmds, run, of } = rig(m);
    run({}, 2);
    const n = cmds.length;
    run({ combat: true }, 3);
    expect(of('play', n)[0]).toMatchObject({ trackId: 'mus_combat_trenches', role: 'main' });
  });
});

describe('music director: bosses', () => {
  it('grace: a short target drop keeps the boss music; a long one falls back with no sting', () => {
    const { d, cmds, run, of } = rig();
    run({}, 2);
    run({ boss: sludge() }, 10);
    expect(d.state).toBe('boss_p1');
    let n = cmds.length;
    run({}, 13.5);
    run({ boss: sludge() }, 14);
    expect(d.state).toBe('boss_p1');
    expect(of('play', n)).toEqual([]);
    n = cmds.length;
    run({}, 18.2);
    expect(d.state).toBe('explore');
    expect(of('play', n)[0]).toMatchObject({
      trackId: 'mus_zone_trenches',
      offsetSec: 0,
      fadeInSec: 2,
    });
    expect(of('stinger', n)).toEqual([]);
    expect(of('release', n)).toEqual([
      { kind: 'release', scope: 'boss:sludge_mother', t: expect.any(Number) },
    ]);

    // Re-engaged within 30 s: no intro, a crossfade on the next explore bar.
    n = cmds.length;
    run({ boss: sludge() }, 25);
    expect(d.state).toBe('boss_p1');
    expect(of('stinger', n)).toEqual([]);
    const p1 = of('play', n)[0];
    expect(p1).toMatchObject({
      trackId: 'mus_boss_sludge_mother_p1',
      offsetSec: 0,
      fadeInSec: MUSIC.crossfadeSec,
    });
    expect(d.log[d.log.length - 1]).toContain('no intro');
  });

  it('past 30 s the intro plays again', () => {
    const { d, run, of } = rig();
    run({}, 2);
    run({ boss: sludge() }, 10);
    run({}, 50);
    expect(d.state).toBe('explore');
    run({ boss: sludge() }, 51);
    expect(d.state).toBe('boss_intro');
    expect(of('stinger').filter((c) => c.id === 'stg_boss_intro')).toHaveLength(2);
  });

  it('a boss scope that is not ready holds combat, then plays the intro', () => {
    const { d, run, of } = rig();
    run({}, 2);
    run({ boss: sludge(), bossReady: false }, 5);
    expect(d.state).toBe('combat');
    expect(of('stinger')).toEqual([]);
    run({ boss: sludge(), bossReady: true }, 5.1);
    expect(d.state).toBe('boss_intro');
  });

  it('never ready: after the timeout, past half HP goes straight to the phase', () => {
    const { d, run, of } = rig(NO_P2());
    run({}, 2);
    run({ boss: sludge(0.4), bossReady: false }, 9.9);
    expect(d.state).toBe('combat');
    run({ boss: sludge(0.4), bossReady: false }, 10.2);
    expect(d.state).toBe('boss_p2');
    expect(of('stinger')).toEqual([]);
    expect(of('shelf')[0]).toMatchObject({ trackId: 'mus_boss_sludge_mother_p1', db: 3 });
  });

  it('Captain Motion: flee speeds the track up over a bar, recover brings it back', () => {
    const { d, run, of, clock, table } = rig(NO_P2());
    run({}, 2);
    run({ boss: captain(0.4) }, 6);
    expect(d.state).toBe('boss_p2');
    const bar = barSec(table.track('mus_boss_captain_motion_p1')!);
    d.beat({ kind: 'flee' });
    expect(of('rate')[0]).toMatchObject({
      trackId: 'mus_boss_captain_motion_p1',
      rate: MUSIC.captainFleeRate,
      rampSec: bar,
    });
    expect(of('loop')).toContainEqual(
      expect.objectContaining({ trigger: 'boss.captain.zoom', on: true }),
    );
    clock.t = 10;
    d.beat({ kind: 'recover' });
    expect(of('rate')[1]).toMatchObject({ rate: 1, rampSec: bar });
    expect(of('loop')).toContainEqual(
      expect.objectContaining({ trigger: 'boss.captain.zoom', on: false }),
    );

    // Online the run can end silently: it times out after 40 ticks.
    d.beat({ kind: 'flee' });
    run({ boss: captain(0.1) }, 10 + 24 + 0.1);
    expect(of('rate')).toHaveLength(4);
    expect(of('rate')[3].rate).toBe(1);
  });

  it("Captain Motion's final blow holds 400 ms", () => {
    const { run, of } = rig();
    run({}, 2);
    run({ boss: captain(0.4) }, 6);
    run({ bossDefeated: { enemyId: 'e901', delayMs: 0 } }, 6.05);
    const death = of('sfx').find((c) => c.trigger === 'boss.death.enemy_captain_motion')!;
    expect(death.at).toBeCloseTo(6 + MUSIC.captainFinalBlowMs / 1000, 6);
  });

  it('heckle: the shout ducks music −6 dB with the clock and chant, the answer releases it', () => {
    const { d, run, of } = rig();
    run({}, 2);
    d.beat({ kind: 'heckle_shout' });
    expect(of('duck')).toContainEqual(
      expect.objectContaining({
        bus: 'music',
        db: MIX.ducks.heckleMusicDb,
        key: 'heckle',
        holdSec: MIX.ducks.heckleHoldSec,
      }),
    );
    expect(
      of('loop')
        .filter((c) => c.on)
        .map((c) => c.trigger),
    ).toEqual(['boss.heckle.clock', 'boss.heckle.chant']);
    d.beat({ kind: 'heckle_answered' });
    expect(of('unduck')).toContainEqual(expect.objectContaining({ bus: 'music', key: 'heckle' }));
    expect(
      of('loop')
        .filter((c) => !c.on)
        .map((c) => c.trigger),
    ).toEqual(['boss.heckle.clock', 'boss.heckle.chant']);
    // Unanswered: the loops stop when the window ends.
    d.beat({ kind: 'heckle_shout' });
    run({}, 2 + MIX.ducks.heckleHoldSec + 0.1);
    expect(of('loop').filter((c) => !c.on)).toHaveLength(4);
  });

  it('a sludge pour ducks the music when it lands', () => {
    const { d, run, of } = rig();
    run({}, 2);
    d.beat({ kind: 'sludge_pour', landsInMs: 1800 });
    expect(of('duck')).toContainEqual(
      expect.objectContaining({
        bus: 'music',
        db: MIX.ducks.heavyImpactMusicDb,
        at: 3.8,
        holdSec: 0.25,
      }),
    );
  });
});

describe('music director: defeat, zones, low health', () => {
  it('defeat fades everything and plays the sting; respawn brings the zone back over 4 s', () => {
    const { d, cmds, run, of } = rig();
    run({}, 2);
    run({ boss: sludge() }, 5);
    let n = cmds.length;
    run({ dead: true, hpShare: 0 }, 8);
    expect(d.state).toBe('defeat');
    expect(of('stinger', n)).toEqual([expect.objectContaining({ id: 'stg_defeat', at: 5 })]);
    expect(of('stop', n).every((c) => c.fadeOutSec === MUSIC.defeatFadeOutSec)).toBe(true);
    expect(of('release', n)).toHaveLength(1);
    expect(d.lowHealth).toBe(false);
    n = cmds.length;
    run({ zoneId: 'zone_bunker', hpShare: 1 }, 9);
    expect(d.state).toBe('explore');
    expect(of('play', n)).toEqual([
      expect.objectContaining({
        trackId: 'mus_zone_bunker',
        fadeInSec: MUSIC.respawnFadeInSec,
        offsetSec: 0,
      }),
    ]);
  });

  it('a zone change crossfades to the new loop from bar 1 on the next bar of the old one', () => {
    const { d, cmds, run, of, table } = rig();
    run({}, 3.4);
    const n = cmds.length;
    run({ zoneId: 'zone_treasury', firstVisit: true }, 3.45);
    run({ zoneId: 'zone_treasury' }, 8);
    // Trenches started at 0 with 2.667 s bars: 3.4 + the minimum lead → the bar at 5.333.
    const bar = 2 * barSec(table.track('mus_zone_trenches')!);
    const stop = of('stop', n);
    expect(stop).toEqual([
      expect.objectContaining({ trackId: 'mus_zone_trenches', fadeOutSec: MUSIC.zoneFadeSec }),
    ]);
    expect(stop[0].at).toBeCloseTo(bar, 6);
    expect(onGrid(table, cmds, 'mus_zone_trenches', stop[0].at)).toBe(true);
    const play = of('play', n);
    expect(play).toEqual([
      expect.objectContaining({
        trackId: 'mus_zone_treasury',
        offsetSec: 0,
        fadeInSec: MUSIC.zoneFadeSec,
      }),
    ]);
    expect(play[0].at).toBeCloseTo(bar, 6);
    expect(of('stinger', n)).toEqual([
      expect.objectContaining({ id: 'stg_zone_discovered', at: play[0].at }),
    ]);
    expect(d.state).toBe('explore');
  });

  it('a zone change with nothing playing starts the loop at the next whole second', () => {
    const { cmds, run, of } = rig();
    run({ zoneId: 'zone_nowhere' }, 3.4);
    const n = cmds.length;
    run({ zoneId: 'zone_treasury' }, 5);
    expect(of('play', n)).toEqual([
      expect.objectContaining({ trackId: 'mus_zone_treasury', at: 4, offsetSec: 0 }),
    ]);
  });

  it('first arrival outside plays the way-out sting and fades in from silence over 6 s', () => {
    const { cmds, run, of } = rig();
    run({}, 2);
    const n = cmds.length;
    run({ zoneId: 'zone_outside', firstVisit: true }, 2.05);
    expect(of('stinger', n)).toEqual([expect.objectContaining({ id: 'stg_the_way_out' })]);
    expect(of('play', n)[0]).toMatchObject({
      trackId: 'mus_zone_outside',
      fadeInSec: MUSIC.escapeFadeInSec,
    });
  });

  it('low health: on below 25% (low-pass 1200, heartbeat), off above 30% (§9)', () => {
    const { d, cmds, run, of } = rig();
    run({}, 2);
    run({ hpShare: MUSIC.lowHealthEnter }, 3);
    expect(d.lowHealth).toBe(false);
    let n = cmds.length;
    run({ hpShare: MUSIC.lowHealthEnter - 0.01 }, 4);
    expect(d.lowHealth).toBe(true);
    expect(of('lowpass', n)).toEqual([
      expect.objectContaining({ hz: MIX.lowpass.lowHealthHz, rampSec: MIX.lowpass.lowHealthOnSec }),
    ]);
    expect(of('loop', n)).toEqual([
      expect.objectContaining({
        trigger: 'low_health.heartbeat',
        on: true,
        gainDb: MUSIC.heartbeatDb,
      }),
    ]);
    expect(of('duck', n)).toContainEqual(
      expect.objectContaining({
        bus: 'ambience',
        key: 'low_health',
        db: MIX.ducks.lowHealthAmbienceDb,
      }),
    );
    n = cmds.length;
    run({ hpShare: MUSIC.lowHealthExit }, 5);
    expect(d.lowHealth).toBe(true);
    expect(cmds.length).toBe(n);
    run({ hpShare: MUSIC.lowHealthExit + 0.01 }, 6);
    expect(d.lowHealth).toBe(false);
    expect(of('lowpass', n)).toEqual([
      expect.objectContaining({ hz: MIX.lowpass.idleHz, rampSec: MIX.lowpass.lowHealthOffSec }),
    ]);
    expect(of('loop', n)).toEqual([
      expect.objectContaining({ trigger: 'low_health.heartbeat', on: false }),
    ]);
    expect(d.log.slice(-2).map((l) => l.replace(/^t=[\d.]+ /, ''))).toEqual([
      'low_health on',
      'low_health off',
    ]);
  });

  it('indoor: the music low-pass and −3 dB come and go with the region', () => {
    const { cmds, run, of } = rig();
    run({}, 2);
    const n = cmds.length;
    run({ indoor: true }, 3);
    expect(of('lowpass', n)).toEqual([expect.objectContaining({ hz: MIX.lowpass.indoorHz })]);
    expect(of('duck', n)).toEqual([
      expect.objectContaining({ bus: 'music', db: MIX.lowpass.indoorMusicDb, key: 'indoor' }),
    ]);
    run({}, 4);
    expect(of('lowpass', n)[1]).toMatchObject({ hz: MIX.lowpass.idleHz });
    expect(of('unduck', n)).toEqual([expect.objectContaining({ bus: 'music', key: 'indoor' })]);
  });

  it('ambience ducks follow the state: combat −3, boss −6', () => {
    const { run, of } = rig();
    run({}, 2);
    run({ combat: true }, 3);
    expect(of('duck')).toContainEqual(
      expect.objectContaining({ bus: 'ambience', key: 'combat', db: -3 }),
    );
    run({ boss: sludge() }, 4);
    expect(of('unduck')).toContainEqual(
      expect.objectContaining({ bus: 'ambience', key: 'combat' }),
    );
    expect(of('duck')).toContainEqual(
      expect.objectContaining({ bus: 'ambience', key: 'boss', db: -6 }),
    );
  });

  it('does nothing before the context is unlocked, and the log keeps the last 50 lines', () => {
    const { d, cmds, run } = rig();
    run({ unlocked: false }, 2);
    expect(cmds).toEqual([]);
    expect(d.state).toBe('silent');
    for (let i = 0; i < 40; i++) {
      run({ screen: 'menu' }, 2 + i * 2 + 1);
      run({}, 2 + i * 2 + 2);
    }
    expect(d.log.length).toBe(MUSIC.logLines);
  });
});

// ── The sink, against the fake AudioContext ───────────────────────────────────────────────

function sinkRig(decoded: Record<string, number> = { mus_zone_trenches: 61.333 }) {
  const ctx = new FakeAudioContext();
  const bus = ctx.createGain();
  const played: { trigger: string; delayMs?: number; self?: boolean }[] = [];
  const ducks: unknown[] = [];
  const later: { fn: () => void; ms: number }[] = [];
  const buffers = new Map(Object.entries(decoded).map(([k, v]) => [k, new FakeAudioBuffer(v)]));
  let ready: (ok: boolean) => void = () => undefined;
  const deps: MusicSinkDeps = {
    ctx: () => ctx as never,
    musicBus: () => bus as never,
    buffer: (id) => buffers.get(id) ?? null,
    whenReady: () => new Promise<boolean>((r) => (ready = r)),
    acquire: () => undefined,
    release: () => undefined,
    duck: (...a) => void ducks.push(a),
    unduck: (...a) => void ducks.push(a),
    setMusicLowpass: (...a) => void ducks.push(['lowpass', ...a]),
    play: (c) => (played.push(c), true),
    loop: () => ({ setGain: () => undefined, stop: () => undefined }),
    entry: (id) => REAL.sounds.find((s) => s.id === id) ?? null,
    later: (fn, ms) => void later.push({ fn, ms }),
  };
  const sink = new MusicSink(deps, trackTableFromManifest(REAL));
  return {
    ctx,
    bus,
    sink,
    played,
    ducks,
    later,
    buffers,
    resolveReady: (ok: boolean) => ready(ok),
  };
}

describe('music sink', () => {
  it('starts a looping track at its time and offset through shelf → level → fade → tracks', () => {
    const { ctx, sink } = sinkRig();
    sink.apply({
      kind: 'play',
      trackId: 'mus_zone_trenches',
      role: 'main',
      at: 2,
      offsetSec: 8,
      fadeInSec: 1,
    });
    const src = ctx.made.sources[0];
    expect(src.startedAt).toBe(2);
    expect(src.offset).toBe(8);
    expect(src.loop).toBe(true);
    expect(src.loopEnd).toBeCloseTo(61.333, 3);
    expect(ctx.made.biquads[0].type).toBe('highshelf');
    sink.apply({ kind: 'stop', trackId: 'mus_zone_trenches', at: 5, fadeOutSec: 1.5 });
    expect(src.stoppedAt).toBeCloseTo(6.55, 6);
    // Held (not evictable) until the fade-out has ended.
    expect(sink.playing).toEqual(['mus_zone_trenches']);
    ctx.advance(6.6);
    expect(sink.playing).toEqual([]);
  });

  it('a late buffer starts on the same grid, as if it had started on time', async () => {
    const { ctx, sink, buffers, resolveReady } = sinkRig({});
    sink.apply({
      kind: 'play',
      trackId: 'mus_zone_bunker',
      role: 'main',
      at: 1,
      offsetSec: 0,
      fadeInSec: 0,
    });
    expect(ctx.made.sources).toHaveLength(0);
    ctx.currentTime = 4.5;
    buffers.set('mus_zone_bunker', new FakeAudioBuffer(60.8));
    resolveReady(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(ctx.made.sources[0].startedAt).toBe(4.5);
    expect(ctx.made.sources[0].offset).toBeCloseTo(3.5, 6);
  });

  it('a stinger plays through the player and ducks only the tracks', () => {
    const { sink, played, ctx } = sinkRig();
    sink.apply({
      kind: 'play',
      trackId: 'mus_zone_trenches',
      role: 'main',
      at: 0,
      offsetSec: 0,
      fadeInSec: 0,
    });
    sink.apply({ kind: 'stinger', id: 'stg_level_up', at: 0.5 });
    expect(played).toEqual([{ trigger: 'stg.level_up', delayMs: 500, self: true }]);
    const tracks = ctx.made.gains[1] as FakeGain; // [0] is the test's bus
    const targets = tracks.gain.events.filter((e) => e.method === 'setTargetAtTime');
    // AUDIO_SPEC §9: −8 dB, 50 ms attack, held for the stinger, 500 ms release.
    expect(STINGER_DUCK).toEqual({ db: -8, attackSec: 0.05, releaseSec: 0.5 });
    expect(targets.map((e) => [e.time, +(e.value ?? 0).toFixed(3)])).toEqual([
      [0, 1],
      [0.5, +Math.pow(10, STINGER_DUCK.db / 20).toFixed(3)],
      [0.5 + STINGER_LENGTH_SEC.stg_level_up, 1],
    ]);
    expect(targets[1].timeConstant).toBeCloseTo(STINGER_DUCK.attackSec / 3, 9);
    expect(targets[2].timeConstant).toBeCloseTo(STINGER_DUCK.releaseSec / 3, 9);
  });

  it('music ducks combine by minimum; other buses go to the engine at their time', () => {
    const { sink, ctx, ducks, later } = sinkRig();
    sink.apply({
      kind: 'play',
      trackId: 'mus_zone_trenches',
      role: 'main',
      at: 0,
      offsetSec: 0,
      fadeInSec: 0,
    });
    sink.apply({
      kind: 'duck',
      bus: 'music',
      db: -3,
      key: 'indoor',
      at: 0,
      attackSec: 1.5,
      releaseSec: 1.5,
    });
    sink.apply({
      kind: 'duck',
      bus: 'music',
      db: -18,
      key: 'boss_intro',
      at: 1,
      attackSec: 0.3,
      holdSec: 2,
      releaseSec: 0.3,
    });
    const g = (ctx.made.gains[1] as FakeGain).gain;
    const last = g.events.slice(-3).map((e) => [e.time, +(e.value ?? 0).toFixed(3)]);
    expect(last).toEqual([
      [0, +Math.pow(10, -3 / 20).toFixed(3)],
      [1, +Math.pow(10, -18 / 20).toFixed(3)],
      [3, +Math.pow(10, -3 / 20).toFixed(3)],
    ]);
    sink.apply({
      kind: 'duck',
      bus: 'ambience',
      db: -20,
      key: 'final_blow',
      at: 2,
      attackSec: 0.02,
      holdSec: 0.25,
      releaseSec: 0.3,
    });
    expect(ducks).toEqual([]);
    expect(later[later.length - 1].ms).toBeCloseTo(2000, 6);
    later[later.length - 1].fn();
    expect(ducks).toHaveLength(1);
  });

  it('two triggers of one sound at the same time play once', () => {
    const { sink, played } = sinkRig();
    sink.apply({ kind: 'sfx', trigger: 'boss.engage.enemy_sludge_mother', at: 0 });
    sink.apply({ kind: 'sfx', trigger: 'boss.impact_deep', at: 0 });
    expect(played).toHaveLength(1);
    sink.apply({ kind: 'sfx', trigger: 'boss.impact_deep', at: 1 });
    expect(played).toHaveLength(2);
  });

  it('end to end: the director drives the sink without throwing, with nothing decoded', () => {
    const { sink, ctx } = sinkRig({});
    const clock = { now: () => ctx.currentTime };
    const d = new MusicDirector(trackTableFromManifest(REAL), clock, (c) => sink.apply(c));
    const step = (input: Partial<DirectorInput>, sec: number) => {
      for (let t = 0; t < sec; t += 0.1) {
        d.update({ ...BASE, ...input });
        ctx.advance(0.1);
      }
    };
    expect(() => {
      step({ screen: 'menu' }, 1);
      step({}, 3);
      step({ combat: true }, 3);
      step({ boss: sludge() }, 8);
      step({ boss: sludge(0.3), hpShare: 0.2 }, 4);
      step({ bossDefeated: { enemyId: 'e900', delayMs: 100 }, hpShare: 0.2 }, 10);
      step({ dead: true }, 2);
      step({}, 2);
    }).not.toThrow();
    expect(d.state).toBe('explore');
  });
});

describe('director triggers', () => {
  it('every trigger and stinger the director emits is in the catalogue and the manifest', () => {
    const table = trackTableFromManifest(REAL);
    const { d, run, cmds } = rig();
    run({ screen: 'menu' }, 1);
    run({}, 3);
    run({ hpShare: 0.2 }, 4);
    run({ combat: true }, 6);
    run({ boss: sludge() }, 12);
    d.beat({ kind: 'heckle_shout' });
    d.beat({ kind: 'heckle_answered' });
    run({ boss: sludge(0.4) }, 16);
    run({ bossDefeated: { enemyId: 'e900', delayMs: 0 } }, 30);
    run({ boss: captain(0.3) }, 40);
    d.beat({ kind: 'flee' });
    d.beat({ kind: 'recover' });
    run({ dead: true }, 41);
    run({ zoneId: 'zone_outside', firstVisit: true }, 43);
    const triggers = cmds.flatMap((c) =>
      c.kind === 'sfx' || c.kind === 'loop' ? [c.trigger] : [],
    );
    expect(triggers.length).toBeGreaterThan(10);
    for (const t of triggers) {
      expect(isKnownTrigger(t), t).toBe(true);
      expect(table.resolve(t), t).not.toBeNull();
    }
    for (const c of cmds)
      if (c.kind === 'stinger') expect(REAL.sounds.some((s) => s.id === c.id)).toBe(true);
  });
});

describe('director: back to the menu', () => {
  it('clears low health, the indoor low-pass and the ambience ducks', () => {
    const { d, cmds, run, of } = rig();
    run({}, 2);
    run({ hpShare: 0.1, indoor: true, combat: true }, 4);
    expect(d.lowHealth).toBe(true);
    const n = cmds.length;
    run({ screen: 'menu' }, 5);
    expect(d.state).toBe('menu');
    expect(d.lowHealth).toBe(false);
    expect(of('loop', n)).toContainEqual(
      expect.objectContaining({ trigger: 'low_health.heartbeat', on: false }),
    );
    expect(of('lowpass', n)).toEqual([expect.objectContaining({ hz: MIX.lowpass.idleHz })]);
    expect(
      of('unduck', n)
        .map((c) => `${c.bus}:${c.key}`)
        .sort(),
    ).toEqual(['ambience:combat', 'ambience:low_health', 'music:indoor']);
  });
});
