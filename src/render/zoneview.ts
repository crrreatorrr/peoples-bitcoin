/**
 * Everything drawn for one zone: its scene, terrain, entities and effects, plus
 * the picker that raycasts them. Rebuilt whenever the player changes zone.
 */
import * as THREE from 'three';
import type { Content } from '../sim/content';
import type { GameState } from '../sim/state';
import type { QualitySettings } from './config';
import { Bursts, HintArrow, TileMarks, Tracers } from './effects';
import { EntityRenderer } from './entities';
import { disposeScene } from './kit';
import type { AssetLoader } from './loader';
import { Picker } from './picking';
import { createScene } from './scene';
import { buildWorld } from './world';

const projection = new THREE.Matrix4();
const frustum = new THREE.Frustum();

export class ZoneView {
  readonly scene: THREE.Scene;
  readonly entities: EntityRenderer;
  readonly bursts: Bursts;
  readonly tracers: Tracers;
  readonly marks: TileMarks;
  readonly hint: HintArrow;
  readonly picker: Picker;
  /** Leave out what the picture does not show (the graphics setting). */
  private cull: boolean;

  constructor(
    state: GameState,
    content: Content,
    assets: AssetLoader,
    camera: THREE.Camera,
    canvas: HTMLElement,
    quality: QualitySettings,
  ) {
    const zone = content.zones.get(state.zone.id)!;
    this.cull = quality.cull;
    this.scene = createScene(quality);
    const terrain = buildWorld(this.scene, zone, content, assets);
    this.entities = new EntityRenderer(this.scene, assets, content, state);
    this.bursts = new Bursts(this.scene);
    this.bursts.share = quality.particles;
    this.tracers = new Tracers(this.scene);
    this.marks = new TileMarks(this.scene);
    this.hint = new HintArrow(this.scene);
    this.picker = new Picker(camera, canvas, terrain, this.entities.pickables, zone);
  }

  /** The graphics setting changed: the fog and the particles follow at once. */
  setQuality(quality: QualitySettings): void {
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near = quality.fogNear;
      this.scene.fog.far = quality.fogFar;
    }
    this.bursts.share = quality.particles;
    this.cull = quality.cull;
  }

  /** Draws the zone. */
  draw(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    if (!this.cull) return renderer.render(this.scene, camera);
    camera.updateMatrixWorld();
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const hidden = this.entities.hideOutside(frustum.setFromProjectionMatrix(projection));
    try {
      renderer.render(this.scene, camera);
    } finally {
      // Also after a picture that failed: what is hidden is never looked at again.
      for (const root of hidden) root.visible = true;
    }
  }

  /** Frees this zone's GPU memory once another zone replaces it. */
  dispose(): void {
    disposeScene(this.scene);
  }
}
