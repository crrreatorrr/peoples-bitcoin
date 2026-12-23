/**
 * Low-res renderer: the WebGL drawing buffer is a fraction of the CSS size and
 * the browser upscales it with nearest-neighbor (`image-rendering: pixelated`).
 */
import * as THREE from 'three';
import { CAMERA, RENDER } from '../config/balance';
import { VIEW_SHIFT } from './config';

export function createLowResRenderer(container: HTMLElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(RENDER.resolutionScale);
  renderer.domElement.classList.add('game-canvas');
  container.appendChild(renderer.domElement);
  return renderer;
}

/** How a size turns into a picture (render/quality.ts); the defaults are the desktop's. */
export interface Fit {
  /** Drawing-buffer pixels per CSS pixel. */
  scale: (w: number, h: number) => number;
  /** The camera's vertical angle, in degrees. */
  fov: (aspect: number) => number;
}

const DESKTOP_FIT: Fit = { scale: () => RENDER.resolutionScale, fov: () => CAMERA.fovDeg };

/** Matches the drawing buffer and camera to the container size. */
export function fitToContainer(
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera,
  container: HTMLElement,
  fit: Fit = DESKTOP_FIT,
): void {
  const { clientWidth: w, clientHeight: h } = container;
  renderer.setPixelRatio(fit.scale(w, h));
  renderer.setSize(w, h);
  camera.aspect = w / Math.max(1, h);
  camera.fov = fit.fov(camera.aspect);
  camera.updateProjectionMatrix();
}

/**
 * Slides the picture so the player, whom the camera always looks at, stands in the middle of the
 * part of the screen no panel covers. It moves the camera's window on the world, not the camera,
 * so clicks and name plates (which use the same projection) stay on their targets.
 */
export class ViewShift {
  private x = 0;
  private y = 0;
  private targetX = 0;
  private targetY = 0;

  /** Where the player should stand, in CSS pixels; null for the middle of the canvas. */
  aim(centre: { x: number; y: number } | null, w: number, h: number): void {
    this.targetX = centre ? w / 2 - centre.x : 0;
    this.targetY = centre ? h / 2 - centre.y : 0;
  }

  /**
   * Every drawn frame, and after a resize (`dt` in seconds; Infinity to arrive at once). The first
   * frame's time can be before the clock reading it is compared with, when the page was busy: a
   * negative `dt` would throw the picture far off instead of easing it.
   */
  update(camera: THREE.PerspectiveCamera, w: number, h: number, dt: number): void {
    const step = 1 - Math.exp(-Math.max(0, dt) / VIEW_SHIFT.easeSec);
    const move = (from: number, to: number) =>
      Math.abs(to - from) < 0.5 ? to : from + (to - from) * step;
    this.x = move(this.x, this.targetX);
    this.y = move(this.y, this.targetY);
    const now = camera.view?.enabled ? camera.view : null;
    if (this.x === 0 && this.y === 0) {
      if (now) camera.clearViewOffset();
      return;
    }
    if (
      now?.offsetX === this.x &&
      now.offsetY === this.y &&
      now.fullWidth === w &&
      now.fullHeight === h
    )
      return;
    camera.setViewOffset(w, h, this.x, this.y, w, h);
  }
}
