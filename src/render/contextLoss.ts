/**
 * A lost WebGL context leaves a black scene until the browser restores it (Three.js rebuilds its
 * side by itself). Offline play is held meanwhile, so nothing hurts the player unseen; an online
 * world cannot stop, so there the message is all.
 */
export interface ContextLossHooks {
  /** Holds the game and returns its release, or null when it cannot stop (online). */
  hold(): (() => void) | null;
  show(lost: boolean): void;
  /** The picture can be drawn again. */
  restored(): void;
}

export function watchContextLoss(canvas: EventTarget, h: ContextLossHooks): void {
  let lost = false;
  let release: (() => void) | null = null;
  canvas.addEventListener('webglcontextlost', () => {
    if (lost) return;
    lost = true;
    release = h.hold();
    h.show(true);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    if (!lost) return;
    lost = false;
    h.show(false);
    release?.();
    release = null;
    h.restored();
  });
}
