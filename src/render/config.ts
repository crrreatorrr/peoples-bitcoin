/**
 * Renderer tunables that belong to the player's device, not to the game: the graphics levels, how
 * Auto picks one, and the camera's fit on a phone. Client-only, so they live here and not in
 * config/balance.ts: src/config feeds the sim version hash (DECISIONS.md "Controller and keyboard").
 */
import { CAMERA, RENDER } from '../config/balance';

/** What one graphics level changes. None of it reaches the simulation. */
export interface QualitySettings {
  /** Drawing-buffer pixels per CSS pixel, before the browser scales the picture up. */
  resolution: number;
  /**
   * Touch screens only: the picture's short side is at least this many pixels (never more than one
   * per CSS pixel). A phone is so few CSS pixels wide that `resolution` alone turns it to mush.
   */
  touchLines: number;
  /** Pictures drawn per second at most; 0 = every frame the screen shows. Ticks are never skipped. */
  maxFps: number;
  /** Share of the particles a burst normally has (level-ups, explosions, sludge). */
  particles: number;
  fogNear: number;
  fogFar: number;
  /** Nothing past this is drawn. At `fogFar` it is all fog anyway, so the picture is the same. */
  far: number;
  /**
   * Leave out actors and props that are outside the picture or past `far`. Animated models are
   * otherwise always drawn, wherever they are: the browser cannot tell how far a limb reaches.
   */
  cull: boolean;
}

export const QUALITY = {
  low: {
    resolution: 0.36,
    touchLines: 250,
    maxFps: 30,
    particles: 0.35,
    fogNear: 20,
    fogFar: 34,
    far: 34,
    cull: true,
  },
  medium: {
    resolution: 0.45,
    touchLines: 330,
    maxFps: 60,
    particles: 0.65,
    fogNear: RENDER.fogNear,
    fogFar: RENDER.fogFar,
    far: RENDER.fogFar,
    cull: true,
  },
  /** The game as it always looked on a computer (720 lines there are 396 pixels). */
  high: {
    resolution: RENDER.resolutionScale,
    touchLines: 396,
    maxFps: 0,
    particles: 1,
    fogNear: RENDER.fogNear,
    fogFar: RENDER.fogFar,
    far: CAMERA.far,
    cull: false,
  },
} as const satisfies Record<string, QualitySettings>;

/** When Auto steps down. It never steps back up, so the picture cannot flip back and forth. */
export const AUTO_QUALITY = {
  /** A frame this long or longer is slow (under 27 a second; 30 a second, as in battery saver, is fine). */
  slowFrameMs: 37,
  /** This share of the frames in a stretch must be slow. */
  slowShare: 0.7,
  /** How long a stretch is. */
  stretchMs: 5000,
  /** Not judged: this long after the start, a zone change or a step (models and shaders load). */
  settleMs: 3000,
  /** A gap this long is a hidden tab or a stop, not a slow frame. */
  gapMs: 2000,
} as const;

export const GRAPHICS_STORAGE_KEY = 'peoples-bitcoin.graphics';

/** The picture slides out from under an opening panel instead of jumping. */
export const VIEW_SHIFT = { easeSec: 0.08 } as const;

/** The camera on a screen that is taller than wide. */
export const PHONE_VIEW = {
  /** Keep at least this much of the world in view from side to side, in degrees... */
  minHorizontalFovDeg: 34,
  /** ...without opening the lens further than this (it bends the edges). */
  maxFovDeg: 66,
} as const;
