/**
 * 3D sound (docs/audio/SOUND_ARCHITECTURE.md §2.6). One unit is one tile, in world coordinates
 * (a tile's centre is tile + SPATIAL.tileCentre, the render layer's convention).
 *
 * The listener sits at the player's interpolated position, SPATIAL.listenerY up, facing the
 * camera's yaw projected on the ground (so left/right matches the view, whatever the zoom).
 * Sources use PannerNodes: HRTF for boss sounds and for close, important voices (at most
 * SPATIAL.hrtfMax at once), equalpower otherwise.
 */
import { SPATIAL } from './config';
import type { PannerOverride } from './types';

export type PanningModel = 'HRTF' | 'equalpower';

/** The listener as the modern (AudioParam) or old (setPosition) API offers it. */
type ListenerLike = Partial<
  Pick<
    AudioListener,
    | 'positionX'
    | 'positionY'
    | 'positionZ'
    | 'forwardX'
    | 'forwardY'
    | 'forwardZ'
    | 'upX'
    | 'upY'
    | 'upZ'
  >
> & {
  setPosition?(x: number, y: number, z: number): void;
  setOrientation?(fx: number, fy: number, fz: number, ux: number, uy: number, uz: number): void;
};

export interface SpatialContext {
  readonly currentTime: number;
  readonly listener: AudioListener;
  createPanner(): PannerNode;
}

/** Ground-plane distance in tiles. */
export function distance2d(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

/**
 * The camera's forward vector on the ground. The orbit camera sits at
 * target + (sin yaw, ·, cos yaw), so it looks along (−sin yaw, 0, −cos yaw); yaw 0 faces north (−z).
 */
export function forwardFromYaw(yawRad: number): { x: number; z: number } {
  return { x: -Math.sin(yawRad), z: -Math.cos(yawRad) };
}

/** HRTF or equalpower for a new source (before the HRTF cap). */
export function wantsHrtf(opts: { boss?: boolean; distance: number; priority: number }): boolean {
  if (opts.boss) return true;
  return opts.distance <= SPATIAL.hrtfTiles && opts.priority >= SPATIAL.hrtfMinPriority;
}

/** Places and orients the listener. Uses AudioParams when present, else the old methods. */
export function syncListener(
  listener: AudioListener | ListenerLike,
  x: number,
  z: number,
  yawRad: number,
  now: number,
): void {
  const l = listener as ListenerLike;
  const f = forwardFromYaw(yawRad);
  const y = SPATIAL.listenerY;
  const tau = SPATIAL.listenerTauSec;
  try {
    if (l.positionX && l.positionY && l.positionZ) {
      l.positionX.setTargetAtTime(x, now, tau);
      l.positionY.setTargetAtTime(y, now, tau);
      l.positionZ.setTargetAtTime(z, now, tau);
    } else {
      l.setPosition?.(x, y, z);
    }
    if (l.forwardX && l.forwardY && l.forwardZ && l.upX && l.upY && l.upZ) {
      l.forwardX.setTargetAtTime(f.x, now, tau);
      l.forwardY.setTargetAtTime(0, now, tau);
      l.forwardZ.setTargetAtTime(f.z, now, tau);
      l.upX.setTargetAtTime(0, now, tau);
      l.upY.setTargetAtTime(1, now, tau);
      l.upZ.setTargetAtTime(0, now, tau);
    } else {
      l.setOrientation?.(f.x, 0, f.z, 0, 1, 0);
    }
  } catch {
    // An old listener without either API: sounds stay where they were.
  }
}

/** Moves a panner. Sound height is fixed at the listener's, so only the ground plane counts. */
export function setPannerPosition(panner: PannerNode, x: number, z: number, now: number): void {
  const p = panner as Partial<Pick<PannerNode, 'positionX' | 'positionY' | 'positionZ'>> & {
    setPosition?(x: number, y: number, z: number): void;
  };
  try {
    if (p.positionX && p.positionY && p.positionZ) {
      p.positionX.setValueAtTime(x, now);
      p.positionY.setValueAtTime(SPATIAL.listenerY, now);
      p.positionZ.setValueAtTime(z, now);
    } else {
      p.setPosition?.(x, SPATIAL.listenerY, z);
    }
  } catch {
    // Keeps its last position.
  }
}

export interface PannerRequest {
  x: number;
  z: number;
  /** Tiles from the listener (for the HRTF rule). */
  distance: number;
  priority: number;
  boss?: boolean;
  /** Manifest per-entry settings (emitters). */
  override?: PannerOverride;
}

export interface SpatialVoice {
  readonly node: PannerNode;
  readonly hrtf: boolean;
  /** Frees the HRTF slot (call when the source ends). Idempotent. */
  release(): void;
}

/** Builds panners and keeps the HRTF count under SPATIAL.hrtfMax. */
export class Spatializer {
  private hrtfActive = 0;

  constructor(
    private readonly ctx: SpatialContext,
    private readonly hrtfMax: number = SPATIAL.hrtfMax,
  ) {}

  /** HRTF panners in use. */
  get hrtfCount(): number {
    return this.hrtfActive;
  }

  createPanner(req: PannerRequest): SpatialVoice {
    const node = this.ctx.createPanner();
    const o = req.override;
    let hrtf = o ? o.model === 'HRTF' : wantsHrtf(req);
    if (hrtf && this.hrtfActive >= this.hrtfMax) hrtf = false;
    if (hrtf) this.hrtfActive++;
    node.panningModel = hrtf ? 'HRTF' : 'equalpower';
    node.distanceModel = SPATIAL.distanceModel;
    node.refDistance = o?.refDistance ?? SPATIAL.refDistance;
    node.maxDistance = o?.maxDistance ?? SPATIAL.maxDistance;
    node.rolloffFactor = o?.rolloffFactor ?? SPATIAL.rolloffFactor;
    setPannerPosition(node, req.x, req.z, this.ctx.currentTime);
    let released = false;
    return {
      node,
      hrtf,
      release: () => {
        if (released) return;
        released = true;
        if (hrtf) this.hrtfActive = Math.max(0, this.hrtfActive - 1);
      },
    };
  }

  /** Places the listener (call each frame). */
  setListener(x: number, z: number, yawRad: number): void {
    syncListener(this.ctx.listener, x, z, yawRad, this.ctx.currentTime);
  }
}
