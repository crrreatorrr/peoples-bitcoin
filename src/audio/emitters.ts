/**
 * World emitters (docs/audio/SOUND_ARCHITECTURE.md §2.12): positional ambience loops on objects,
 * bunker builds and water. Pure: `emitterSources` lists what could sound in the current zone,
 * `pickEmitters` applies the on/off radii, per-sound caps and the nearest-N cap. `ambience.ts`
 * starts and stops the loops. Both take an optional output array so the ambience scan reuses
 * its objects instead of allocating every scan.
 */
import type { Content } from '../sim/content';
import type { GameState } from '../sim/state';
import { AMBIENCE } from './config';

/** How an emitter behaves while its object is depleted (`depletedUntil !== null`). */
export type DepletedMode = 'same' | 'swap' | 'silent';

export interface EmitterDef {
  /** `amb.emit.<key>`; `.depleted` is appended in `swap` mode. */
  trigger: string;
  depleted: DepletedMode;
  /** `<trigger>.depleted`, built once (the scan must not build strings). */
  depletedTrigger: string;
  /** Tiles; defaults to AMBIENCE.emitterRadius. */
  radius?: number;
}

const emit = (key: string, depleted: DepletedMode = 'same'): EmitterDef => ({
  trigger: `amb.emit.${key}`,
  depleted,
  depletedTrigger: `amb.emit.${key}.depleted`,
});

/** Object def id (or bunker build option id) → loop. */
export const EMITTERS: Readonly<Record<string, EmitterDef>> = {
  obj_rack_dusty: emit('obj_rack_dusty', 'swap'),
  obj_rack_humming: emit('obj_rack_humming', 'swap'),
  obj_rack_liquid: emit('obj_rack_liquid', 'swap'),
  obj_statue_gremlin: emit('obj_statue_gremlin'),
  obj_cauldron: emit('obj_cauldron'),
  obj_crystal_ball: emit('obj_crystal_ball'),
  obj_incubator: emit('obj_incubator'),
  obj_teleport_chamber: emit('obj_teleport_chamber'),
  obj_return_chamber: emit('obj_return_chamber'),
  obj_flagpole: emit('obj_flagpole'),
  obj_ranch_camera: emit('obj_ranch_camera'),
  obj_terminal: emit('obj_terminal'),
  obj_press_podium: emit('obj_press_podium'),
  obj_donor_chicken: emit('obj_donor_chicken', 'silent'),
  obj_donor_gala: emit('obj_donor_gala', 'silent'),
  obj_donor_yacht: emit('obj_donor_yacht', 'silent'),
  obj_lobbyist_junior: emit('obj_lobbyist_junior'),
  obj_lobbyist_veteran: emit('obj_lobbyist_veteran'),
  obj_lobbyist_broker: emit('obj_lobbyist_broker'),
  // Bunker builds (the hotspot's built option).
  build_farm_1: emit('build_farm_1'),
  build_farm_2: emit('build_farm_2'),
  build_farm_3: emit('build_farm_3'),
  build_circle: emit('build_circle'),
  build_medbay: emit('build_medbay'),
  build_home_terminal: emit('build_home_terminal'),
};

/** Water clusters share one loop. */
export const WATER_TRIGGER = 'amb.emit.water';
const WATER_TERRAIN = 'water';

/** One thing that may sound: a stable key, its trigger and its position (tile units, centred). */
export interface EmitterSource {
  key: string;
  trigger: string;
  x: number;
  z: number;
  radius: number;
  /** Scratch: distance to the listener, written by `pickEmitters`. */
  dist?: number;
}

export interface WaterCluster {
  x: number;
  z: number;
  tiles: number;
}

/**
 * Water clusters of a zone (4-connected flood fill over `water` terrain), largest first, capped at
 * `AMBIENCE.maxWaterEmitters`. Each emits from its centroid.
 */
export function waterClusters(content: Content, zoneId: string): WaterCluster[] {
  const zone = content.zones.get(zoneId);
  if (!zone) return [];
  const { width, height, tiles, legend } = zone;
  const isWater = (x: number, y: number) => legend[tiles[y][x]] === WATER_TERRAIN;
  const seen = new Uint8Array(width * height);
  const out: WaterCluster[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (seen[y * width + x] || !isWater(x, y)) continue;
      let sx = 0;
      let sz = 0;
      let n = 0;
      const stack: [number, number][] = [[x, y]];
      seen[y * width + x] = 1;
      while (stack.length) {
        const [cx, cy] = stack.pop()!;
        sx += cx + 0.5;
        sz += cy + 0.5;
        n++;
        for (const [nx, ny] of [
          [cx + 1, cy],
          [cx - 1, cy],
          [cx, cy + 1],
          [cx, cy - 1],
        ]) {
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          if (seen[ny * width + nx] || !isWater(nx, ny)) continue;
          seen[ny * width + nx] = 1;
          stack.push([nx, ny]);
        }
      }
      out.push({ x: sx / n, z: sz / n, tiles: n });
    }
  }
  out.sort((a, b) => b.tiles - a.tiles || a.z - b.z || a.x - b.x);
  return out.slice(0, AMBIENCE.maxWaterEmitters);
}

/** Per-content caches (tests build several contents; a zone id alone would go stale). */
const waterCache = new WeakMap<Content, Map<string, WaterCluster[]>>();
const terrainCache = new WeakMap<Content, Map<string, readonly { x: number; z: number }[]>>();
const waterKeys: string[] = [];

/** `waterClusters`, computed once per zone. */
export function cachedWaterClusters(content: Content, zoneId: string): WaterCluster[] {
  let byZone = waterCache.get(content);
  if (!byZone) {
    byZone = new Map();
    waterCache.set(content, byZone);
  }
  let w = byZone.get(zoneId);
  if (!w) {
    w = waterClusters(content, zoneId);
    byZone.set(zoneId, w);
  }
  return w;
}

/** Centres of every tile of one terrain in a zone (e.g. Trenches craters), computed once. */
export function terrainTiles(
  content: Content,
  zoneId: string,
  terrain: string,
): readonly { x: number; z: number }[] {
  let byKey = terrainCache.get(content);
  if (!byKey) {
    byKey = new Map();
    terrainCache.set(content, byKey);
  }
  const key = `${zoneId}|${terrain}`;
  let out = byKey.get(key);
  if (!out) {
    const list: { x: number; z: number }[] = [];
    const zone = content.zones.get(zoneId);
    if (zone) {
      for (let y = 0; y < zone.height; y++)
        for (let x = 0; x < zone.width; x++)
          if (zone.legend[zone.tiles[y][x]] === terrain) list.push({ x: x + 0.5, z: y + 0.5 });
    }
    out = list;
    byKey.set(key, out);
  }
  return out;
}

/** The loop trigger for an emitter in its current state, or null when it is silent. */
export function emitterTrigger(def: EmitterDef, depleted: boolean): string | null {
  if (!depleted || def.depleted === 'same') return def.trigger;
  return def.depleted === 'swap' ? def.depletedTrigger : null;
}

/** Writes slot `n` of `out`, reusing the object already there. */
function put(
  out: EmitterSource[],
  n: number,
  key: string,
  trigger: string,
  x: number,
  z: number,
  radius: number,
): void {
  const s = out[n];
  if (s) {
    s.key = key;
    s.trigger = trigger;
    s.x = x;
    s.z = z;
    s.radius = radius;
  } else {
    out[n] = { key, trigger, x, z, radius };
  }
}

/**
 * Everything in the player's current zone that could emit right now, at the object's centre
 * (the render layer's `x + width / 2`). Pass `out` to reuse its objects (it is resized).
 */
export function emitterSources(
  state: GameState,
  content: Content,
  out: EmitterSource[] = [],
): EmitterSource[] {
  const zoneId = state.zone.id;
  let n = 0;
  for (const obj of state.zone.objects) {
    const def = content.objects.get(obj.defId);
    const w = def?.width ?? 1;
    const h = def?.height ?? 1;
    // A bunker hotspot emits as whatever was built on it (only hotspots have builds).
    const built = def && def.builds.length > 0 ? state.player.bunker[`${zoneId}:${obj.id}`] : '';
    const emitter = (built ? EMITTERS[built] : undefined) ?? EMITTERS[obj.defId];
    if (!emitter) continue;
    const trigger = emitterTrigger(emitter, obj.depletedUntil !== null);
    if (!trigger) continue;
    put(
      out,
      n++,
      obj.id,
      trigger,
      obj.x + w / 2,
      obj.y + h / 2,
      emitter.radius ?? AMBIENCE.emitterRadius,
    );
  }
  const water = cachedWaterClusters(content, zoneId);
  for (let i = 0; i < water.length; i++) {
    waterKeys[i] ??= `water${i}`;
    put(out, n++, waterKeys[i], WATER_TRIGGER, water[i].x, water[i].z, AMBIENCE.emitterRadius);
  }
  out.length = n;
  return out;
}

/** The sound behind a trigger and its instance cap (`maxInstances`), or null when unknown. */
export type EmitterCapOf = (trigger: string) => { sound: string; max: number } | null;

export interface PickOptions {
  /** Receives the picks (it is cleared first). */
  out?: EmitterSource[];
  /** Per-sound caps: beyond a sound's `maxInstances` the farther placements stay silent. */
  capOf?: EmitterCapOf;
  /** Triggers that cannot play (no files): they never take a slot. */
  skip?: ReadonlySet<string>;
}

const byDistance = (a: EmitterSource, b: EmitterSource): number =>
  (a.dist ?? 0) - (b.dist ?? 0) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
const capCount = new Map<string, number>();

/**
 * The emitters that should sound for a listener at (x, z): those within radius + startPad, plus
 * already-active ones still within radius + stopPad, nearest first, at most `max` (and at most
 * each sound's `maxInstances`, so the voice manager never steals a near rack for a far one).
 */
export function pickEmitters(
  sources: readonly EmitterSource[],
  x: number,
  z: number,
  active: { has(key: string): boolean },
  max: number = AMBIENCE.maxEmitters,
  opts: PickOptions = {},
): EmitterSource[] {
  const out = opts.out ?? [];
  out.length = 0;
  for (const s of sources) {
    if (opts.skip?.has(s.trigger)) continue;
    const d = Math.hypot(s.x - x, s.z - z);
    const reach =
      s.radius + (active.has(s.key) ? AMBIENCE.emitterStopPad : AMBIENCE.emitterStartPad);
    if (d > reach) continue;
    s.dist = d;
    out.push(s);
  }
  out.sort(byDistance);
  const capOf = opts.capOf;
  if (!capOf) {
    if (out.length > max) out.length = max;
    return out;
  }
  capCount.clear();
  let n = 0;
  for (let i = 0; i < out.length && n < max; i++) {
    const s = out[i];
    const cap = capOf(s.trigger);
    if (cap) {
      const used = capCount.get(cap.sound) ?? 0;
      if (used >= Math.max(1, cap.max)) continue;
      capCount.set(cap.sound, used + 1);
    }
    out[n++] = s;
  }
  out.length = n;
  return out;
}
