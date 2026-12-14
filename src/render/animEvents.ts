/**
 * Animation beats the renderer reports for sound sync (docs/audio/SOUND_ARCHITECTURE.md §2.10).
 * The render layer never imports audio: `EntityRenderer` calls `emitAnim`, and the audio facade
 * installs the sink with `setAnimEventSink`. With no sink, `emitAnim` is a no-op, so render
 * tests are unaffected. Positions are in tiles (x = tile x + 0.5, z = tile y + 0.5).
 */

export type AnimEvent =
  /** A heel strike (legs) or a landing (hop/walk blobs). */
  | {
      kind: 'step';
      id: string;
      x: number;
      z: number;
      running: boolean;
      motion: 'legs' | 'walk' | 'hop';
    }
  /** A work gesture's strike: pick (swing), hammer, or a gesture skill's beat. */
  | {
      kind: 'workStrike';
      anim: 'swing' | 'hammer' | 'gesture';
      skillId: string;
      x: number;
      z: number;
    }
  /** A gesture loop started (skill id) or stopped (null). */
  | { kind: 'workLoop'; skillId: string | null }
  /** An actor moved at least TELEPORT_DISTANCE in one frame. */
  | { kind: 'snap'; id: string; x: number; z: number }
  | { kind: 'objectState'; id: string; defId: string; depleted: boolean }
  /** A new ground-item mesh. */
  | { kind: 'groundItem'; id: string; x: number; z: number }
  | { kind: 'enemyRespawn'; id: string; defId: string; x: number; z: number };

export type AnimEventSink = (e: AnimEvent) => void;

let sink: AnimEventSink | null = null;

/** Installs (or with null, removes) the receiver of animation events. */
export function setAnimEventSink(fn: AnimEventSink | null): void {
  sink = fn;
}

/** Reports one animation beat. Never throws into the render loop. */
export function emitAnim(e: AnimEvent): void {
  if (!sink) return;
  try {
    sink(e);
  } catch {
    // Audio is never allowed to break rendering.
  }
}
