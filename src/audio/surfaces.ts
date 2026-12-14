/**
 * Footstep surfaces (docs/audio/SOUND_ARCHITECTURE.md §2.10, Appendix A.3): the terrain under a
 * foot picks `step.<surface>`. Client-only data; the zone legend is read, never changed.
 */
import type { Content } from '../sim/content';
import type { ObjectInstance } from '../sim/state';

export const SURFACES = ['grass', 'dirt', 'stone', 'carpet', 'mud', 'wood', 'concrete'] as const;
export type Surface = (typeof SURFACES)[number];

/** Walkable terrain id → surface. */
export const TERRAIN_SURFACE: Readonly<Record<string, Surface>> = {
  grass: 'grass',
  path: 'dirt',
  floor: 'stone',
  carpet: 'carpet',
  mud: 'mud',
  duckboard: 'wood',
  concrete: 'concrete',
};

/** Per-zone overrides of the terrain map (the ranch house has plank floors). */
export const ZONE_TERRAIN_SURFACE: Readonly<Record<string, Readonly<Record<string, Surface>>>> = {
  zone_ranch: { floor: 'wood' },
};

/** Walk-on objects that change the surface under their footprint. */
export const OBJECT_SURFACE: Readonly<Record<string, Surface>> = {
  obj_great_rug: 'carpet',
};

/** Anything unmapped (an unwalkable tile under a sliding actor, a new terrain) sounds like stone. */
export const DEFAULT_SURFACE: Surface = 'stone';

/** The surface for one terrain id in one zone. */
export function surfaceOfTerrain(terrainId: string, zoneId?: string): Surface {
  const zoned = zoneId ? ZONE_TERRAIN_SURFACE[zoneId]?.[terrainId] : undefined;
  return zoned ?? TERRAIN_SURFACE[terrainId] ?? DEFAULT_SURFACE;
}

/**
 * The surface at world position (x, z) in tiles (x = tile x + 0.5). Objects listed in
 * OBJECT_SURFACE win over the terrain under their footprint.
 */
export function surfaceAt(
  content: Content,
  zoneId: string,
  objects: readonly ObjectInstance[],
  x: number,
  z: number,
): Surface {
  const tx = Math.floor(x);
  const ty = Math.floor(z);
  for (const obj of objects) {
    const over = OBJECT_SURFACE[obj.defId];
    if (!over) continue;
    const def = content.objects.get(obj.defId);
    const w = def?.width ?? 1;
    const h = def?.height ?? 1;
    if (tx >= obj.x && tx < obj.x + w && ty >= obj.y && ty < obj.y + h) return over;
  }
  const zone = content.zones.get(zoneId);
  const ch = zone?.tiles[ty]?.[tx];
  const terrain = ch === undefined ? undefined : zone?.legend[ch];
  return terrain ? surfaceOfTerrain(terrain, zoneId) : DEFAULT_SURFACE;
}
