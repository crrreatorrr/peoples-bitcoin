/** What the lower graphics levels leave out of the picture (render/entities.ts `hideOutside`). */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EntityRenderer } from '../src/render/entities';
import { ZoneView } from '../src/render/zoneview';

/** An entity renderer with bare views: only what `hideOutside` reads. */
function withViews(at: Record<string, [number, number]>, hiddenEnemy = false) {
  const renderer = Object.create(EntityRenderer.prototype) as EntityRenderer;
  const views = new Map(
    Object.entries(at).map(([id, [x, z]]) => {
      const root = new THREE.Group();
      root.position.set(x, 0, z);
      return [id, { root, actor: { height: 1.8 } }];
    }),
  );
  const prop = new THREE.Group();
  prop.position.set(0, 0, -20);
  const wall = new THREE.Mesh(new THREE.BoxGeometry(30, 2, 1));
  wall.position.x = 25; // starts beside the picture, reaches into it
  prop.add(wall);
  const dead = new THREE.Group();
  dead.visible = !hiddenEnemy;
  Object.assign(renderer, {
    npcs: views,
    enemies: new Map([['dead', { root: dead, actor: { height: 1 } }]]),
    others: new Map(),
    objects: [{ root: prop, reach: 0 }],
  });
  return { renderer, prop, dead, root: (id: string) => views.get(id)!.root };
}

function look(far: number): THREE.Frustum {
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, far);
  camera.position.set(0, 1, 10);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  return new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  );
}

describe('leaving out what the picture does not show', () => {
  it('hides actors behind the camera and past the fog, keeps those in view and at its edge', () => {
    const t = withViews({ near: [0, 0], behind: [0, 20], fog: [0, -60], edge: [6, 0] });
    const hidden = t.renderer.hideOutside(look(48));
    expect(t.root('near').visible).toBe(true);
    expect(t.root('edge').visible).toBe(true);
    expect(hidden).toEqual([t.root('behind'), t.root('fog')]);
    expect(hidden.every((o) => !o.visible)).toBe(true);
    // A long prop counts from end to end.
    expect(t.prop.visible).toBe(true);
  });

  it('shows everything again after the picture, also when drawing it fails', () => {
    const t = withViews({ near: [0, 0], behind: [0, 20] });
    const view = Object.create(ZoneView.prototype) as ZoneView;
    Object.assign(view, { cull: true, scene: new THREE.Scene(), entities: t.renderer });
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 48);
    camera.position.set(0, 1, 10);
    const seen: boolean[] = [];
    const render = (fails: boolean) =>
      ({
        render: () => {
          seen.push(t.root('behind').visible);
          if (fails) throw new Error('the picture threw');
        },
      }) as unknown as THREE.WebGLRenderer;
    view.draw(render(false), camera);
    expect(t.root('behind').visible).toBe(true);
    expect(() => view.draw(render(true), camera)).toThrow('the picture threw');
    expect(t.root('behind').visible).toBe(true);
    expect(seen).toEqual([false, false]); // it was left out of both
  });

  it('does not list what was not there to begin with', () => {
    const t = withViews({}, true);
    expect(t.renderer.hideOutside(look(48))).not.toContain(t.dead);
  });
});
