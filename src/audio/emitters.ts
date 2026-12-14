/**
 * World emitters (docs/audio/SOUND_ARCHITECTURE.md §2.12): positional ambience loops on objects,
 * bunker builds and water. Pure: `emitterSources` lists what could sound in the current zone,
 * `pickEmitters` applies the on/off radii and the nearest-N cap. `ambience.ts` starts and stops
 * the loops.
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
  /** Tiles; defaults to AMBIENCE.emitterRadius. */
  radius?: number;
}

const emit = (key: string, depleted: DepletedMode = 'same'): EmitterDef => ({
  trigger: `amb.emit.${key}`,
  depleted,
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

const waterCache = new Map<string, WaterCluster[]>();

/** `waterClusters`, computed once per zone. */
export function cachedWaterClusters(content: Content, zoneId: string): WaterCluster[] {
  let w = waterCache.get(zoneId);
  if (!w) {
    w = waterClusters(content, zoneId);
    waterCache.set(zoneId, w);
  }
  return w;
}

/** The loop trigger for an emitter in its current state, or null when it is silent. */
export function emitterTrigger(def: EmitterDef, depleted: boolean): string | null {
  if (!depleted || def.depleted === 'same') return def.trigger;
  return def.depleted === 'swap' ? `${def.trigger}.depleted` : null;
}

/** Everything in the player's current zone that could emit right now. */
export function emitterSources(state: GameState, content: Content): EmitterSource[] {
  const zoneId = state.zone.id;
  const out: EmitterSource[] = [];
  for (const obj of state.zone.objects) {
    const def = content.objects.get(obj.defId);
    const w = def?.width ?? 1;
    const h = def?.height ?? 1;
    // A bunker hotspot emits as whatever was built on it.
    const built = state.player.bunker[`${zoneId}:${obj.id}`];
    const emitter = (built ? EMITTERS[built] : undefined) ?? EMITTERS[obj.defId];
    if (!emitter) continue;
    const trigger = emitterTrigger(emitter, obj.depletedUntil !== null);
    if (!trigger) continue;
    out.push({
      key: obj.id,
      trigger,
      x: obj.x + w / 2,
      z: obj.y + h / 2,
      radius: emitter.radius ?? AMBIENCE.emitterRadius,
    });
  }
  cachedWaterClusters(content, zoneId).forEach((c, i) =>
    out.push({
      key: `water${i}`,
      trigger: WATER_TRIGGER,
      x: c.x,
      z: c.z,
      radius: AMBIENCE.emitterRadius,
    }),
  );
  return out;
}

/**
 * The emitters that should sound for a listener at (x, z): those within radius + startPad, plus
 * already-active ones still within radius + stopPad, nearest first, at most `max`.
 */
export function pickEmitters(
  sources: readonly EmitterSource[],
  x: number,
  z: number,
  active: ReadonlySet<string>,
  max: number = AMBIENCE.maxEmitters,
): EmitterSource[] {
  const near: { s: EmitterSource; d: number }[] = [];
  for (const s of sources) {
    const d = Math.hypot(s.x - x, s.z - z);
    const reach =
      s.radius + (active.has(s.key) ? AMBIENCE.emitterStopPad : AMBIENCE.emitterStartPad);
    if (d <= reach) near.push({ s, d });
  }
  near.sort((a, b) => a.d - b.d || (a.s.key < b.s.key ? -1 : 1));
  return near.slice(0, max).map((n) => n.s);
}
