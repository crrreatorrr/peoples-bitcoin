/** Ambience (docs/audio/SOUND_ARCHITECTURE.md §2.12): regions, emitters, beds and idle vocals. */
import { describe, expect, it } from 'vitest';
import {
  AmbienceManager,
  IDLE_VOCAL_HOLD_MS,
  LOOP_RETRY_MS,
  SHELL_MIN_TILES,
  type AmbienceDeps,
} from '../src/audio/ambience';
import { triggerChain } from '../src/audio/catalog';
import { AMBIENCE, SPATIAL } from '../src/audio/config';
import {
  EMITTERS,
  emitterSources,
  pickEmitters,
  terrainTiles,
  waterClusters,
  WATER_TRIGGER,
  type EmitterSource,
} from '../src/audio/emitters';
import { baseRegion, bedTrigger, REGIONS, regionAt, regionsOf } from '../src/audio/regions';
import manifestJson from '../src/audio/sound_manifest.json';
import type { SoundManifest, TriggerCall } from '../src/audio/types';
import { newEnemy } from '../src/sim/state';
import { changeZone } from '../src/sim/zones';
import regionsJson from '../docs/audio/manifest/regions.json';
import { content, newGame } from './helpers';
import { seededRand } from './audioFakes';

const manifest = manifestJson as unknown as SoundManifest;
const claims = new Map<string, string>();
for (const s of manifest.sounds) for (const t of s.triggers) claims.set(t, s.id);
const resolve = (t: string) =>
  triggerChain(t)
    .map((x) => claims.get(x))
    .find(Boolean);

describe('regions', () => {
  it('match docs/audio/manifest/regions.json', () => {
    expect(REGIONS.map((r) => [r.zone, r.id, r.x0, r.y0, r.x1, r.y1, r.bed, !!r.indoor])).toEqual(
      regionsJson.map((r) => [r.zone, r.id, r.x0, r.y0, r.x1, r.y1, r.ambience, !!r.indoor]),
    );
  });

  it('every rect lies inside its zone, and every zone has a base region with music', () => {
    for (const r of REGIONS) {
      const zone = content().zones.get(r.zone);
      expect(zone, r.id).toBeDefined();
      expect(r.x0, r.id).toBeGreaterThanOrEqual(0);
      expect(r.y0, r.id).toBeGreaterThanOrEqual(0);
      expect(r.x1, r.id).toBeLessThan(zone!.width);
      expect(r.y1, r.id).toBeLessThan(zone!.height);
      expect(r.x0 <= r.x1 && r.y0 <= r.y1, r.id).toBe(true);
    }
    for (const z of content().zones.keys()) {
      expect(baseRegion(z)?.music, z).toMatch(/^mus_zone_/);
      expect(resolve(`music.explore.${z}`), z).toBe(baseRegion(z)?.music);
    }
  });

  it('every bed resolves to an ambience entry in the manifest', () => {
    for (const r of REGIONS) expect(resolve(bedTrigger(r.bed)), r.id).toBe(r.bed);
  });

  it('first match wins; the base region covers the rest of the zone', () => {
    expect(regionAt('zone_treasury', 18.5, 10.5)?.id).toBe('treasury_server_west');
    expect(regionAt('zone_treasury', 25.5, 10.5)?.id).toBe('treasury_hall');
    expect(regionAt('zone_treasury', 5.5, 40.5)?.id).toBe('treasury_lawn');
    expect(regionAt('zone_ranch', 4.5, 4.5)).toMatchObject({
      indoor: true,
      gainDb: AMBIENCE.ranchHouseDb,
    });
    expect(regionAt('zone_nowhere', 1, 1)).toBeNull();
    expect(regionsOf('zone_trenches').map((r) => r.id)).toContain('trenches_camp');
  });

  it('hysteresis: you enter a room at its edge and leave it one tile past the edge', () => {
    // The hall starts at x = 14 (tile), so x ∈ [14, 42) in tile units.
    let r = regionAt('zone_treasury', 13.9, 25.5 - 10);
    expect(r?.id).toBe('treasury_lawn');
    r = regionAt('zone_treasury', 14.05, 15.5, r);
    expect(r?.id).toBe('treasury_hall');
    r = regionAt('zone_treasury', 13.2, 15.5, r);
    expect(r?.id).toBe('treasury_hall');
    r = regionAt('zone_treasury', 12.9, 15.5, r);
    expect(r?.id).toBe('treasury_lawn');
    // Out of a wing into the hall it sits in: the wing holds for a tile too.
    r = regionAt('zone_treasury', 21.5, 10.5);
    expect(r?.id).toBe('treasury_server_west');
    r = regionAt('zone_treasury', 22.5, 10.5, r);
    expect(r?.id).toBe('treasury_server_west');
    r = regionAt('zone_treasury', 23.1, 10.5, r);
    expect(r?.id).toBe('treasury_hall');
  });
});

describe('emitters', () => {
  it('every EMITTERS key is an object or a bunker build, and its loops resolve', () => {
    const c = content();
    const builds = new Set([...c.objects.values()].flatMap((o) => o.builds.map((b) => b.id)));
    for (const [key, def] of Object.entries(EMITTERS)) {
      expect(c.objects.has(key) || builds.has(key), key).toBe(true);
      expect(resolve(def.trigger), key).toMatch(/^sfx_emit_/);
      if (def.depleted === 'swap')
        expect(resolve(`${def.trigger}.depleted`), key).toBe('sfx_emit_server_rack_overheated');
    }
    expect(resolve(WATER_TRIGGER)).toBe('sfx_emit_water');
  });

  it('water clusters: at most 4 per zone, centred on water', () => {
    const c = content();
    for (const z of c.zones.keys()) {
      const clusters = waterClusters(c, z);
      expect(clusters.length, z).toBeLessThanOrEqual(AMBIENCE.maxWaterEmitters);
      const zone = c.zones.get(z)!;
      for (const w of clusters) {
        expect(w.x).toBeGreaterThan(0);
        expect(w.x).toBeLessThan(zone.width);
        expect(w.z).toBeLessThan(zone.height);
      }
      for (let i = 1; i < clusters.length; i++)
        expect(clusters[i - 1].tiles).toBeGreaterThanOrEqual(clusters[i].tiles);
    }
    expect(waterClusters(c, 'zone_treasury').length).toBeGreaterThan(0);
    expect(waterClusters(c, 'zone_bunker')).toEqual([]);
  });

  it('on/off radii: start within radius + 2, stop beyond radius + 4', () => {
    const r = AMBIENCE.emitterRadius;
    const s = (key: string, x: number): EmitterSource => ({
      key,
      trigger: 't',
      x,
      z: 0,
      radius: r,
    });
    const sources = [s('a', r + 2), s('b', r + 3)];
    expect(pickEmitters(sources, 0, 0, new Set()).map((e) => e.key)).toEqual(['a']);
    expect(pickEmitters(sources, 0, 0, new Set(['b'])).map((e) => e.key)).toEqual(['a', 'b']);
    expect(pickEmitters([s('c', r + 4.01)], 0, 0, new Set(['c']))).toEqual([]);
  });

  it('the nearest 8 win', () => {
    const many = Array.from({ length: 20 }, (_, i): EmitterSource => ({
      key: `k${i}`,
      trigger: 't',
      x: (20 - i) * 0.4,
      z: 0,
      radius: 8,
    }));
    const picked = pickEmitters(many, 0, 0, new Set());
    expect(picked).toHaveLength(AMBIENCE.maxEmitters);
    expect(picked.map((p) => p.key)).toEqual([
      'k19',
      'k18',
      'k17',
      'k16',
      'k15',
      'k14',
      'k13',
      'k12',
    ]);
  });

  it('sources follow object state: overheated racks swap, depleted donors go quiet', () => {
    const { state } = newGame(2);
    const c = content();
    const rack = state.zone.objects.find((o) => o.defId === 'obj_rack_dusty')!;
    const donor = state.zone.objects.find((o) => o.defId === 'obj_donor_chicken')!;
    let src = emitterSources(state, c);
    expect(src.find((s) => s.key === rack.id)?.trigger).toBe('amb.emit.obj_rack_dusty');
    expect(src.find((s) => s.key === donor.id)).toBeDefined();
    expect(src.some((s) => s.trigger === WATER_TRIGGER)).toBe(true);
    rack.depletedUntil = state.tick + 10;
    donor.depletedUntil = state.tick + 10;
    src = emitterSources(state, c);
    expect(src.find((s) => s.key === rack.id)?.trigger).toBe('amb.emit.obj_rack_dusty.depleted');
    expect(src.find((s) => s.key === donor.id)).toBeUndefined();
  });

  it('bunker hotspots emit as what was built on them', () => {
    const { state, ctx } = newGame(2);
    changeZone(state, ctx, 'zone_bunker', content().zones.get('zone_bunker')!.spawn, []);
    expect(emitterSources(state, content())).toEqual([]);
    const farm = state.zone.objects.find((o) => o.defId === 'obj_hotspot_farm')!;
    state.player.bunker[`zone_bunker:${farm.id}`] = 'build_farm_2';
    expect(emitterSources(state, content()).map((s) => s.trigger)).toEqual([
      'amb.emit.build_farm_2',
    ]);
  });
});

// ── The manager ───────────────────────────────────────────────────────────────────────────

interface LoopRec {
  trigger: string;
  opts: Parameters<AmbienceDeps['loop']>[1];
  stopped: number | null;
  gains: number[];
  moves: [number, number][];
  /** Set to simulate a steal or a load timeout. */
  done: boolean;
}

function fakeDeps(rand = seededRand(7), noFiles: (trigger: string) => boolean = () => false) {
  const loops: LoopRec[] = [];
  const played: TriggerCall[] = [];
  const deps: AmbienceDeps = {
    loop: (trigger, opts) => {
      if (noFiles(trigger)) return null;
      const rec: LoopRec = { trigger, opts, stopped: null, gains: [], moves: [], done: false };
      loops.push(rec);
      return {
        setGain: (db) => void rec.gains.push(db),
        setPosition: (x, z) => void rec.moves.push([x, z]),
        stop: (fade) => void (rec.stopped = fade),
        get done() {
          return rec.done;
        },
      };
    },
    play: (c) => (played.push(c), true),
    familyOf: (defId) => (defId === 'enemy_sludgeling' ? 'sludge' : null),
    rand,
  };
  return { deps, loops, played };
}

describe('ambience manager', () => {
  it('beds: region crossfades over 1.5 s, zone changes over 2.5 s, and it reports indoor', () => {
    const { deps, loops: all } = fakeDeps();
    const beds = () => all.filter((l) => l.trigger.startsWith('amb.bed.'));
    const amb = new AmbienceManager(deps);
    const { state, ctx } = newGame(2);
    const c = content();
    amb.update({ state, content: c, listener: { x: 5.5, z: 40.5 }, nowMs: 0 });
    expect(beds().map((l) => l.trigger)).toEqual(['amb.bed.treasury_lawn']);
    expect(amb.indoor).toBe(false);
    amb.update({ state, content: c, listener: { x: 25.5, z: 10.5 }, nowMs: 100 });
    expect(beds()[0].stopped).toBe(AMBIENCE.regionCrossfadeSec);
    expect(beds()[beds().length - 1]).toMatchObject({
      trigger: 'amb.bed.treasury_hall',
      opts: { fadeInSec: AMBIENCE.regionCrossfadeSec },
    });
    expect(amb.indoor).toBe(true);
    const hall = beds()[beds().length - 1];
    changeZone(state, ctx, 'zone_trenches', { x: 20, y: 91 }, []);
    amb.update({ state, content: c, listener: { x: 20.5, z: 91.5 }, nowMs: 200 });
    expect(hall.stopped).toBe(AMBIENCE.zoneCrossfadeSec);
    expect(beds().find((l) => l.trigger === 'amb.bed.trenches_mud')?.opts).toMatchObject({
      fadeInSec: AMBIENCE.zoneCrossfadeSec,
    });
  });

  it('the ranch house keeps the yard bed, 8 dB down', () => {
    const { deps, loops } = fakeDeps();
    const amb = new AmbienceManager(deps);
    const { state, ctx } = newGame(2);
    changeZone(state, ctx, 'zone_ranch', content().zones.get('zone_ranch')!.spawn, []);
    amb.update({ state, content: content(), listener: { x: 15.5, z: 12.5 }, nowMs: 0 });
    amb.update({ state, content: content(), listener: { x: 4.5, z: 4.5 }, nowMs: 50 });
    expect(loops.filter((l) => l.trigger === 'amb.bed.ranch')).toHaveLength(1);
    expect(loops[0].gains).toEqual([AMBIENCE.ranchHouseDb]);
    expect(amb.indoor).toBe(true);
  });

  it('emitters start and stop with the listener, at most 8', () => {
    const { deps, loops } = fakeDeps();
    const amb = new AmbienceManager(deps);
    const { state } = newGame(2);
    // In the west server wing among the racks.
    amb.update({ state, content: content(), listener: { x: 18.5, z: 10.5 }, nowMs: 0 });
    const emitting = loops.filter((l) => l.trigger.startsWith('amb.emit.'));
    expect(emitting.length).toBeGreaterThan(0);
    expect(amb.activeEmitters.length).toBeLessThanOrEqual(AMBIENCE.maxEmitters);
    expect(emitting[0].opts).toMatchObject({
      where: expect.objectContaining({ x: expect.any(Number) }),
    });
    // Far away on the lawn: they stop.
    amb.update({ state, content: content(), listener: { x: 50.5, z: 48.5 }, nowMs: 1000 });
    for (const l of emitting) expect(l.stopped).not.toBeNull();
  });

  it('idle vocals: timers within 8–20 s, at most 2 at once', () => {
    const { deps, played } = fakeDeps();
    const amb = new AmbienceManager(deps);
    const { state, ctx } = newGame(2);
    changeZone(state, ctx, 'zone_trenches', { x: 20, y: 91 }, []);
    state.zone.enemies = [];
    for (let i = 0; i < 6; i++) {
      const e = newEnemy(`e${700 + i}`, 'enemy_sludgeling', 18 + i, 93, content(), false);
      e.target = null;
      state.zone.enemies.push(e);
    }
    // A targeted one and a far one never get a timer.
    const busy = newEnemy('e790', 'enemy_sludgeling', 20, 92, content(), false);
    busy.target = 'player';
    const far = newEnemy('e791', 'enemy_sludgeling', 20, 115, content(), false);
    state.zone.enemies.push(busy, far);
    const listener = { x: 20.5, z: 91.5 };
    amb.update({ state, content: content(), listener, nowMs: 0 });
    expect(amb.idleTimers.size).toBe(6);
    for (const t of amb.idleTimers.values()) {
      expect(t).toBeGreaterThanOrEqual(AMBIENCE.idleVocalMinMs);
      expect(t).toBeLessThanOrEqual(AMBIENCE.idleVocalMaxMs);
    }
    // Over a minute every enemy speaks, but never more than 2 inside one hold window.
    const times: number[] = [];
    for (let now = 100; now <= 60_000; now += 100) {
      const before = played.length;
      amb.update({ state, content: content(), listener, nowMs: now });
      for (const p of played.slice(before).filter((c) => c.trigger.startsWith('creature.'))) {
        expect(p).toMatchObject({
          trigger: 'creature.idle.sludge',
          where: { entityId: expect.any(String) },
        });
        times.push(now);
      }
    }
    expect(times.length).toBeGreaterThan(AMBIENCE.maxIdleVocals);
    for (const t of times) {
      const open = times.filter((u) => u <= t && u > t - IDLE_VOCAL_HOLD_MS).length;
      expect(open).toBeLessThanOrEqual(AMBIENCE.maxIdleVocals);
    }
    const vocals = played.filter((c) => c.trigger.startsWith('creature.'));
    const speakers = new Set(vocals.map((p) => (p.where as { entityId: string }).entityId));
    expect(speakers.has('e790') || speakers.has('e791')).toBe(false);
  });

  it('distant shells in the Trenches every 15–40 s', () => {
    const { deps, played } = fakeDeps();
    const amb = new AmbienceManager(deps);
    const { state, ctx } = newGame(2);
    changeZone(state, ctx, 'zone_trenches', { x: 20, y: 30 }, []);
    state.zone.enemies = [];
    const times: number[] = [];
    for (let now = 0; now <= 200_000; now += 100) {
      const before = played.length;
      amb.update({ state, content: content(), listener: { x: 20.5, z: 30.5 }, nowMs: now });
      if (played.slice(before).some((p) => p.trigger === 'amb.oneshot.shell_distant'))
        times.push(now);
    }
    expect(times.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < times.length; i++) {
      expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(AMBIENCE.shellMinMs);
      expect(times[i] - times[i - 1]).toBeLessThanOrEqual(AMBIENCE.shellMaxMs + 100);
    }
  });
});

// ── Spatial and robustness pass ─────────────────────────────────────────────────────────────

describe('emitter scan reuse', () => {
  it('emitterSources and pickEmitters reuse their output arrays and objects', () => {
    const { state } = newGame(2);
    const c = content();
    const out: EmitterSource[] = [];
    const a = emitterSources(state, c, out);
    const first = [...a];
    const b = emitterSources(state, c, out);
    expect(b).toBe(out);
    expect(b.length).toBe(first.length);
    b.forEach((s, i) => expect(s).toBe(first[i]));
    const picks: EmitterSource[] = [];
    const p1 = pickEmitters(out, 18.5, 10.5, new Set(), 8, { out: picks });
    expect(p1).toBe(picks);
    expect(p1.length).toBeGreaterThan(0);
    for (const s of p1) expect(out).toContain(s);
  });

  it('object emitters sit at the object centre, as the render layer places it', () => {
    const { state } = newGame(2);
    const c = content();
    for (const s of emitterSources(state, c)) {
      const obj = state.zone.objects.find((o) => o.id === s.key);
      if (!obj) continue; // water
      const def = c.objects.get(obj.defId)!;
      expect(s.x).toBe(obj.x + def.width / 2);
      expect(s.z).toBe(obj.y + def.height / 2);
    }
  });
});

describe('per-sound caps', () => {
  it('only the nearest maxInstances placements of one sound are picked', () => {
    const s = (key: string, trigger: string, x: number): EmitterSource => ({
      key,
      trigger,
      x,
      z: 0,
      radius: 8,
    });
    const sources = [s('r1', 'rack', 1), s('r2', 'rack', 2), s('r3', 'rack', 3), s('f', 'fire', 4)];
    const capOf = (t: string) => (t === 'rack' ? { sound: 'sfx_rack', max: 2 } : null);
    expect(pickEmitters(sources, 0, 0, new Set(), 8, { capOf }).map((e) => e.key)).toEqual([
      'r1',
      'r2',
      'f',
    ]);
    // Two triggers that play the same sound share its cap.
    const capShared = () => ({ sound: 'sfx_overheat', max: 1 });
    expect(
      pickEmitters(sources, 0, 0, new Set(), 8, { capOf: capShared }).map((e) => e.key),
    ).toEqual(['r1']);
    // Triggers with no files never take a slot.
    expect(
      pickEmitters(sources, 0, 0, new Set(), 2, { skip: new Set(['rack']) }).map((e) => e.key),
    ).toEqual(['f']);
  });

  it('the manager passes the caps through, so the voice manager never steals the nearest', () => {
    const { deps, loops } = fakeDeps();
    deps.capOf = (t) => (t.startsWith('amb.emit.obj_rack') ? { sound: 'rack', max: 1 } : null);
    const amb = new AmbienceManager(deps);
    const { state } = newGame(2);
    amb.update({ state, content: content(), listener: { x: 18.5, z: 10.5 }, nowMs: 0 });
    const racks = loops.filter((l) => l.trigger.startsWith('amb.emit.obj_rack'));
    expect(racks).toHaveLength(1);
  });
});

describe('ambience manager robustness', () => {
  it('a file-less emitter neither takes a slot nor is asked for again every scan', () => {
    let asked = 0;
    const { deps, loops } = fakeDeps(seededRand(7), (t) => {
      if (t === WATER_TRIGGER) {
        asked++;
        return true;
      }
      return false;
    });
    const amb = new AmbienceManager(deps);
    const { state } = newGame(2);
    const water = emitterSources(state, content()).find((s) => s.trigger === WATER_TRIGGER)!;
    for (let now = 0; now < 5000; now += 100)
      amb.update({ state, content: content(), listener: { x: water.x, z: water.z }, nowMs: now });
    expect(asked).toBe(1);
    expect(amb.activeEmitters.some((k) => k.startsWith('water'))).toBe(false);
    expect(loops.every((l) => l.trigger !== WATER_TRIGGER)).toBe(true);
  });

  it('emitters start at a random loop offset, so copies of one loop never phase', () => {
    const { deps, loops } = fakeDeps();
    const amb = new AmbienceManager(deps);
    const { state } = newGame(2);
    amb.update({ state, content: content(), listener: { x: 18.5, z: 10.5 }, nowMs: 0 });
    const offsets = loops
      .filter((l) => l.trigger.startsWith('amb.emit.'))
      .map((l) => l.opts.offsetSec ?? -1);
    expect(offsets.length).toBeGreaterThan(1);
    for (const o of offsets) expect(o).toBeGreaterThanOrEqual(0);
    expect(new Set(offsets).size).toBe(offsets.length);
  });

  it('a bed or emitter that died (stolen, load timeout) starts again after LOOP_RETRY_MS', () => {
    const { deps, loops } = fakeDeps();
    const amb = new AmbienceManager(deps);
    const { state } = newGame(2);
    const l = { x: 18.5, z: 10.5 };
    amb.update({ state, content: content(), listener: l, nowMs: 0 });
    const bed = loops.find((r) => r.trigger.startsWith('amb.bed.'))!;
    const em = loops.find((r) => r.trigger.startsWith('amb.emit.'))!;
    bed.done = true;
    em.done = true;
    const count = (t: string) => loops.filter((r) => r.trigger === t).length;
    amb.update({ state, content: content(), listener: l, nowMs: LOOP_RETRY_MS / 2 });
    expect(count(bed.trigger)).toBe(1);
    amb.update({ state, content: content(), listener: l, nowMs: LOOP_RETRY_MS + 1 });
    expect(count(bed.trigger)).toBe(2);
    expect(count(em.trigger)).toBeGreaterThanOrEqual(2);
    expect(amb.activeEmitters.length).toBeLessThanOrEqual(AMBIENCE.maxEmitters);
  });

  it('an emitter whose source moves follows it', () => {
    const { deps, loops } = fakeDeps();
    const amb = new AmbienceManager(deps);
    const { state } = newGame(2);
    amb.update({ state, content: content(), listener: { x: 18.5, z: 10.5 }, nowMs: 0 });
    const key = amb.activeEmitters.find((k) => !k.startsWith('water'))!;
    const obj = state.zone.objects.find((o) => o.id === key)!;
    const rec = loops.find(
      (r) =>
        r.trigger.startsWith('amb.emit.') &&
        (r.opts.where as { x: number }).x - obj.x < 2 &&
        (r.opts.where as { z: number }).z - obj.y < 2 &&
        (r.opts.where as { x: number }).x >= obj.x &&
        (r.opts.where as { z: number }).z >= obj.y,
    )!;
    obj.x += 1;
    amb.update({ state, content: content(), listener: { x: 18.5, z: 10.5 }, nowMs: 1000 });
    expect(rec.stopped).toBeNull();
    expect(rec.moves).toHaveLength(1);
    expect(rec.moves[0][0]).toBe((rec.opts.where as { x: number }).x + 1);
  });

  it('distant shells land on a crater 15+ tiles away inside the cull radius, and hold off in boss fights', () => {
    const c = content();
    const craters = terrainTiles(c, 'zone_trenches', 'crater');
    expect(craters.length).toBeGreaterThan(0);
    for (const t of craters) expect(t.x % 1).toBe(0.5);
    const { deps, played } = fakeDeps();
    const amb = new AmbienceManager(deps);
    const { state, ctx } = newGame(2);
    changeZone(state, ctx, 'zone_trenches', { x: 20, y: 30 }, []);
    state.zone.enemies = [];
    const listener = { x: 20.5, z: 30.5 };
    const shells = () => played.filter((p) => p.trigger === 'amb.oneshot.shell_distant');
    for (let now = 0; now <= 200_000; now += 250)
      amb.update({ state, content: c, listener, nowMs: now });
    expect(shells().length).toBeGreaterThanOrEqual(4);
    for (const p of shells()) {
      const w = p.where as { x: number; z: number };
      const d = Math.hypot(w.x - listener.x, w.z - listener.z);
      expect(d).toBeGreaterThanOrEqual(SHELL_MIN_TILES);
      expect(d).toBeLessThan(SPATIAL.cullTiles);
    }
    // At least one landed on a crater tile.
    expect(
      shells().some((p) => {
        const w = p.where as { x: number; z: number };
        return craters.some((t) => t.x === w.x && t.z === w.z);
      }),
    ).toBe(true);
    const n = shells().length;
    for (let now = 200_250; now <= 400_000; now += 250)
      amb.update({ state, content: c, listener, nowMs: now, bossFight: true });
    expect(shells().length).toBe(n);
  });
});
