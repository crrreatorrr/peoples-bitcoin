/**
 * Client-only ambience regions (docs/audio/SOUND_ARCHITECTURE.md §0.1 item 5, §2.12), from
 * `docs/audio/manifest/regions.json`. Rects are inclusive tile ranges. Each zone's list is in
 * priority order: the first rect that contains the listener wins, and the zone's last region
 * (the one with `music`) covers the whole zone as its base bed. `indoor` regions play the zone
 * loop through the music low-pass. Pure data and lookups: nothing here touches Web Audio.
 */
import { AMBIENCE } from './config';

export interface Region {
  zone: string;
  id: string;
  /** Inclusive tile rect. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Ambience bed sound id (`amb_*`); its trigger is `amb.bed.<id without amb_>`. */
  bed: string;
  /** Music low-pass and −3 dB on the zone loop (MIX.lowpass.indoorHz / indoorMusicDb). */
  indoor?: boolean;
  /** The zone's base region names its music loop (informational; the director resolves it). */
  music?: string;
  /** Bed gain offset (the ranch house plays the yard bed quieter). */
  gainDb?: number;
}

export const REGIONS: readonly Region[] = [
  {
    zone: 'zone_treasury',
    id: 'treasury_server_west',
    x0: 15,
    y0: 4,
    x1: 21,
    y1: 19,
    bed: 'amb_treasury_servers',
    indoor: true,
  },
  {
    zone: 'zone_treasury',
    id: 'treasury_server_east',
    x0: 34,
    y0: 4,
    x1: 40,
    y1: 19,
    bed: 'amb_treasury_servers',
    indoor: true,
  },
  {
    zone: 'zone_treasury',
    id: 'treasury_hall',
    x0: 14,
    y0: 3,
    x1: 41,
    y1: 20,
    bed: 'amb_treasury_hall',
    indoor: true,
  },
  {
    zone: 'zone_treasury',
    id: 'treasury_lawn',
    x0: 0,
    y0: 0,
    x1: 55,
    y1: 51,
    bed: 'amb_treasury_lawn',
    music: 'mus_zone_treasury',
  },
  {
    zone: 'zone_trenches',
    id: 'trenches_chamber_yard',
    x0: 0,
    y0: 0,
    x1: 39,
    y1: 10,
    bed: 'amb_trenches_chamber_yard',
  },
  {
    zone: 'zone_trenches',
    id: 'trenches_laps',
    x0: 0,
    y0: 11,
    x1: 39,
    y1: 44,
    bed: 'amb_trenches_nomansland',
  },
  {
    zone: 'zone_trenches',
    id: 'trenches_nomansland',
    x0: 0,
    y0: 45,
    x1: 39,
    y1: 82,
    bed: 'amb_trenches_nomansland',
  },
  {
    zone: 'zone_trenches',
    id: 'trenches_camp',
    x0: 0,
    y0: 83,
    x1: 39,
    y1: 123,
    bed: 'amb_trenches_mud',
    music: 'mus_zone_trenches',
  },
  {
    zone: 'zone_bunker',
    id: 'bunker',
    x0: 0,
    y0: 0,
    x1: 19,
    y1: 13,
    bed: 'amb_bunker',
    indoor: true,
    music: 'mus_zone_bunker',
  },
  {
    zone: 'zone_outside',
    id: 'outside_lakeshore',
    x0: 0,
    y0: 0,
    x1: 23,
    y1: 5,
    bed: 'amb_lakeshore',
  },
  {
    zone: 'zone_outside',
    id: 'outside_meadow',
    x0: 0,
    y0: 0,
    x1: 23,
    y1: 17,
    bed: 'amb_outside_meadow',
    music: 'mus_zone_outside',
  },
  {
    zone: 'zone_academy',
    id: 'academy_tower',
    x0: 23,
    y0: 2,
    x1: 36,
    y1: 12,
    bed: 'amb_academy_hall',
    indoor: true,
  },
  {
    zone: 'zone_academy',
    id: 'academy_library',
    x0: 3,
    y0: 15,
    x1: 16,
    y1: 30,
    bed: 'amb_academy_library',
    indoor: true,
  },
  {
    zone: 'zone_academy',
    id: 'academy_great_hall',
    x0: 18,
    y0: 15,
    x1: 41,
    y1: 30,
    bed: 'amb_academy_hall',
    indoor: true,
  },
  {
    zone: 'zone_academy',
    id: 'academy_dueling_wing',
    x0: 43,
    y0: 13,
    x1: 57,
    y1: 32,
    bed: 'amb_academy_hall',
    indoor: true,
  },
  {
    zone: 'zone_academy',
    id: 'academy_lakeshore',
    x0: 0,
    y0: 46,
    x1: 59,
    y1: 51,
    bed: 'amb_lakeshore',
  },
  {
    zone: 'zone_academy',
    id: 'academy_grounds',
    x0: 0,
    y0: 0,
    x1: 59,
    y1: 51,
    bed: 'amb_academy_grounds',
    music: 'mus_zone_academy',
  },
  {
    zone: 'zone_ranch',
    id: 'ranch_house',
    x0: 2,
    y0: 2,
    x1: 8,
    y1: 7,
    bed: 'amb_ranch',
    indoor: true,
    gainDb: AMBIENCE.ranchHouseDb,
  },
  {
    zone: 'zone_ranch',
    id: 'ranch_yard',
    x0: 0,
    y0: 0,
    x1: 23,
    y1: 17,
    bed: 'amb_ranch',
    music: 'mus_zone_ranch',
  },
  {
    zone: 'zone_hatchery',
    id: 'hatchery_lab',
    x0: 3,
    y0: 2,
    x1: 20,
    y1: 8,
    bed: 'amb_hatchery_lab',
    indoor: true,
  },
  {
    zone: 'zone_hatchery',
    id: 'hatchery_lawn',
    x0: 0,
    y0: 0,
    x1: 23,
    y1: 17,
    bed: 'amb_outside_meadow',
    music: 'mus_zone_hatchery',
  },
];

const byZone = new Map<string, Region[]>();
for (const r of REGIONS) {
  const list = byZone.get(r.zone) ?? [];
  list.push(r);
  byZone.set(r.zone, list);
}

/** The zone's regions in priority order (empty for an unknown zone). */
export function regionsOf(zoneId: string): readonly Region[] {
  return byZone.get(zoneId) ?? [];
}

/** The zone's base region (the last one, which names the music and covers the zone). */
export function baseRegion(zoneId: string): Region | null {
  const list = byZone.get(zoneId);
  return list ? list[list.length - 1] : null;
}

/**
 * Whether a listener at (x, z) in tile units (a tile's centre is tile + 0.5) is inside the rect,
 * grown by `pad` tiles on every side.
 */
export function inRegion(r: Region, x: number, z: number, pad = 0): boolean {
  return x >= r.x0 - pad && x < r.x1 + 1 + pad && z >= r.y0 - pad && z < r.y1 + 1 + pad;
}

/**
 * The region at (x, z). The first rect that contains the point wins, except that the previous
 * region is kept while the point is within `AMBIENCE.regionHysteresisTiles` of it and it is more
 * specific (earlier) than the strict match: you enter a room on its edge and leave it one tile
 * past the edge, so walking along a wall never flaps the bed.
 */
export function regionAt(
  zoneId: string,
  x: number,
  z: number,
  prev: Region | null = null,
): Region | null {
  const list = byZone.get(zoneId);
  if (!list) return null;
  // Runs every frame: plain loops, no closures.
  let strictIdx = list.length - 1;
  for (let i = 0; i < list.length - 1; i++) {
    if (inRegion(list[i], x, z)) {
      strictIdx = i;
      break;
    }
  }
  const strict = list[strictIdx];
  if (!prev || prev === strict || prev.zone !== zoneId) return strict;
  const prevIdx = list.indexOf(prev);
  if (prevIdx < 0 || prevIdx > strictIdx) return strict;
  return inRegion(prev, x, z, AMBIENCE.regionHysteresisTiles) ? prev : strict;
}

/** The ambience trigger for a bed sound id: `amb_treasury_lawn` → `amb.bed.treasury_lawn`. */
export function bedTrigger(bedId: string): string {
  return `amb.bed.${bedId.replace(/^amb_/, '')}`;
}
