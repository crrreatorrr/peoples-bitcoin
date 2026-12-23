/**
 * The graphics setting: Auto, Low, Medium or High (values in render/config.ts). Everything here is
 * arithmetic, so it is tested without a browser; main.ts applies the result to the renderer.
 *
 * Auto starts from what the device says about itself. On a phone or tablet it then steps down a
 * level when frames stay slow for several seconds, and never back up, so the picture cannot flip
 * back and forth. With a mouse, Auto is High and stays there: the game as it always looked.
 * Nothing here touches the simulation: a capped frame rate skips pictures, never ticks.
 */
import { CAMERA } from '../config/balance';
import {
  AUTO_QUALITY,
  GRAPHICS_STORAGE_KEY,
  PHONE_VIEW,
  QUALITY,
  type QualitySettings,
} from './config';

export type QualityLevel = keyof typeof QUALITY;
export type QualityChoice = 'auto' | QualityLevel;

/** In the order the setting's button goes through them. */
export const QUALITY_CHOICES: readonly QualityChoice[] = ['auto', 'low', 'medium', 'high'];

export interface DeviceInfo {
  /** Its main pointer is a finger (a phone or tablet, with or without a stylus). */
  touchFirst: boolean;
  /** The screen in CSS pixels, and device pixels for each of them. */
  width: number;
  height: number;
  dpr: number;
  /** Processor cores and gigabytes of memory, where the browser tells. */
  cores?: number;
  memory?: number;
}

const HUGE_SCREEN_PX = 5_000_000;

/** The level Auto starts at. */
export function pickLevel(d: DeviceInfo): QualityLevel {
  if (!d.touchFirst) return 'high';
  let score = 0;
  if (d.cores !== undefined) {
    if (d.cores <= 2) score -= 2;
    // Safari never tells the memory; its four-core phones are quicker than others' are.
    else if (d.cores <= 4 && d.memory !== undefined) score -= 1;
    else if (d.cores >= 8) score += 1;
  }
  if (d.memory !== undefined) {
    if (d.memory <= 2) score -= 2;
    else if (d.memory <= 4) score -= 1;
    else if (d.memory >= 8) score += 1;
  }
  if (d.dpr < 2) score -= 1; // an old or cheap phone's screen
  if (d.width * d.height * d.dpr * d.dpr > HUGE_SCREEN_PX) score -= 1;
  return score >= 2 ? 'high' : score <= -2 ? 'low' : 'medium';
}

/** Drawing-buffer pixels per CSS pixel for a picture `w` × `h` CSS pixels large. */
export function renderScale(q: QualitySettings, w: number, h: number, touch: boolean): number {
  if (!touch) return q.resolution;
  const short = Math.max(1, Math.min(w, h));
  return Math.min(1, Math.max(q.resolution, q.touchLines / short));
}

/** The camera's vertical angle (degrees): wider on an upright phone, so more than a strip shows. */
export function viewFov(aspect: number): number {
  const rad = Math.PI / 180;
  const across = Math.tan((PHONE_VIEW.minHorizontalFovDeg / 2) * rad);
  const needed = (2 * Math.atan(across / Math.max(0.1, aspect))) / rad;
  return Math.max(CAMERA.fovDeg, Math.min(PHONE_VIEW.maxFovDeg, needed));
}

/** Tells when frames have been slow for long enough to step down a level. */
export class AutoStepper {
  private last: number | null = null;
  private judgeFrom: number | null = null;
  private start = 0;
  private frames = 0;
  private slow = 0;

  /** Models or shaders are about to load (a zone change, a new level): judge again later. */
  settle(): void {
    this.judgeFrom = null;
    this.frames = this.slow = 0;
  }

  /** One screen frame at `now` (ms). True when it is time to step down. */
  frame(now: number): boolean {
    const dt = this.last === null ? Infinity : now - this.last;
    this.last = now;
    if (dt > AUTO_QUALITY.gapMs || dt < 0) {
      this.settle();
      this.judgeFrom = now + AUTO_QUALITY.settleMs;
      return false;
    }
    this.judgeFrom ??= now + AUTO_QUALITY.settleMs;
    if (now < this.judgeFrom) return false;
    if (this.frames === 0) this.start = now - dt;
    this.frames++;
    if (dt >= AUTO_QUALITY.slowFrameMs) this.slow++;
    if (now - this.start < AUTO_QUALITY.stretchMs) return false;
    const step = this.slow >= this.frames * AUTO_QUALITY.slowShare;
    if (step) this.settle();
    else this.frames = this.slow = 0;
    return step;
  }
}

/**
 * Seconds between two pictures, for everything that eases or turns with time. Never negative: a
 * frame can carry a time from before the last step (the first one after a busy start, or one that
 * follows the dev hook's `advance`). Easing backwards goes the wrong way, and by many seconds it
 * overflows: every joint stops being a number, for good, and its character answers every press.
 */
export function frameSeconds(last: number, now: number): number {
  return Math.min(0.1, Math.max(0, (now - last) / 1000));
}

/** A frame that comes this much early (screen jitter) still counts as on time. */
const EARLY_MS = 5;

/** Skips pictures to hold a frame rate. */
export class FramePacer {
  private last = -Infinity;

  /** Draw the next frame whatever the rate. */
  reset(): void {
    this.last = -Infinity;
  }

  /** Whether to draw the frame at `now` (ms) with at most `fps` a second (0: always). */
  due(now: number, fps: number): boolean {
    if (fps <= 0) {
      this.last = now;
      return true;
    }
    const interval = 1000 / fps;
    const since = now - this.last;
    if (since >= 0 && since < interval - EARLY_MS) return false;
    // Keep the beat, unless frames were missed (or the clock went back: a pause).
    this.last = since >= 0 && since < interval * 2 ? this.last + interval : now;
    return true;
  }
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** The setting itself: the choice, the level in force, and who wants to hear of a change. */
export class Graphics {
  private chosen: QualityChoice;
  private auto: QualityLevel;
  private readonly stepper = new AutoStepper();
  private readonly listeners = new Set<() => void>();

  /** `start`: the hub's level (`hubLevel`), for a player who has not chosen one here. Not kept. */
  constructor(
    private readonly store: Store | null,
    private readonly device: DeviceInfo,
    start: QualityLevel | null = null,
  ) {
    this.auto = pickLevel(device);
    this.chosen = this.saved() ?? start ?? 'auto';
  }

  get choice(): QualityChoice {
    return this.chosen;
  }

  /** The level in force. */
  get level(): QualityLevel {
    return this.chosen === 'auto' ? this.auto : this.chosen;
  }

  get settings(): QualitySettings {
    return QUALITY[this.level];
  }

  set(choice: QualityChoice): void {
    if (choice === this.chosen) return;
    this.chosen = choice;
    this.stepper.settle();
    try {
      this.store?.setItem(GRAPHICS_STORAGE_KEY, choice);
    } catch {
      // Storage is full or blocked: the choice lasts for this visit.
    }
    this.changed();
  }

  /** The next choice, for a button that goes round them. */
  next(): void {
    const at = QUALITY_CHOICES.indexOf(this.chosen);
    this.set(QUALITY_CHOICES[(at + 1) % QUALITY_CHOICES.length]);
  }

  /** Every screen frame, with the browser's own time. Auto may step down here. */
  frame(now: number): void {
    if (this.chosen !== 'auto' || !this.device.touchFirst || this.auto === 'low') return;
    if (!this.stepper.frame(now)) return;
    this.auto = this.auto === 'high' ? 'medium' : 'low';
    this.changed();
  }

  /** New models are loading: slow frames now say nothing about the device. */
  settle(): void {
    this.stepper.settle();
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed(): void {
    for (const fn of [...this.listeners]) fn();
  }

  private saved(): QualityChoice | undefined {
    try {
      const saved = this.store?.getItem(GRAPHICS_STORAGE_KEY);
      return QUALITY_CHOICES.find((c) => c === saved);
    } catch {
      return undefined;
    }
  }
}

/** The level the hub's plaza asks for in the address it opens the game with (`#g=low`), if any. */
export function hubLevel(hash: string): QualityLevel | null {
  return new URLSearchParams(hash.replace(/^#/, '')).get('g') === 'low' ? 'low' : null;
}

/** What this browser says about the device. */
export function readDevice(): DeviceInfo {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const has = (query: string) => window.matchMedia(query).matches;
  return {
    touchFirst: has('(pointer: coarse)'),
    width: window.screen.width || window.innerWidth,
    height: window.screen.height || window.innerHeight,
    dpr: window.devicePixelRatio || 1,
    cores: nav.hardwareConcurrency || undefined,
    memory: nav.deviceMemory,
  };
}
