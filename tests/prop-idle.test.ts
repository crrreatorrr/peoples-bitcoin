import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import manifest from '../src/config/assets.manifest.json';
import { IDLE_CLIP, startIdle, stopIdle, tickIdle } from '../src/render/idle';

const ASSETS = 'src/assets/';

interface Gltf {
  nodes?: { name?: string }[];
  animations?: {
    name?: string;
    channels: { sampler: number }[];
    samplers: { input: number; output: number }[];
  }[];
  accessors: { bufferView?: number; byteOffset?: number; count: number; type: string }[];
  bufferViews: { byteOffset?: number; byteStride?: number; extensions?: object }[];
}

/** The JSON and binary chunks of a GLB file. */
function readGlb(file: string): { json: Gltf; bin: DataView } {
  const data = readFileSync(file);
  const jsonLength = new DataView(data.buffer, data.byteOffset).getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(data.subarray(20, 20 + jsonLength))) as Gltf;
  const binStart = data.byteOffset + 20 + jsonLength + 8;
  return { json, bin: new DataView(data.buffer, binStart) };
}

const WIDTH: Record<string, number> = { SCALAR: 1, VEC3: 3, VEC4: 4 };

/** First and last value of a float accessor. */
function ends(g: { json: Gltf; bin: DataView }, index: number): [number[], number[]] {
  const acc = g.json.accessors[index];
  const view = g.json.bufferViews[acc.bufferView!];
  const n = WIDTH[acc.type];
  const stride = view.byteStride ?? n * 4;
  const base = (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const at = (i: number) =>
    Array.from({ length: n }, (_, k) => g.bin.getFloat32(base + i * stride + k * 4, true));
  return [at(0), at(acc.count - 1)];
}

const glbs = Object.entries(manifest as Record<string, { path?: string }>)
  .filter(([, e]) => e.path?.endsWith('.glb'))
  .map(([id, e]) => [id, ASSETS + e.path!] as const);

describe('prop idle loops', () => {
  const clip = new THREE.AnimationClip(IDLE_CLIP, 2, [
    new THREE.NumberKeyframeTrack('.position[y]', [0, 1, 2], [0, 1, 0]),
  ]);

  it('starts each copy at its own point in the loop', () => {
    const a = new THREE.Object3D();
    const b = new THREE.Object3D();
    startIdle(a, clip, 0);
    startIdle(b, clip, 0.5);
    expect(a.position.y).toBeCloseTo(0);
    expect(b.position.y).toBeCloseTo(1);
  });

  it('advances with the frame time and loops forever', () => {
    const m = new THREE.Object3D();
    m.userData.mixer = startIdle(m, clip, 0);
    tickIdle(m, 0.5);
    expect(m.position.y).toBeCloseTo(0.5);
    tickIdle(m, 2);
    expect(m.position.y).toBeCloseTo(0.5);
  });

  it('stops cleanly and does nothing on a model without a loop', () => {
    const m = new THREE.Object3D();
    m.userData.mixer = startIdle(m, clip, 0);
    stopIdle(m);
    expect(m.userData.mixer).toBeUndefined();
    expect(() => tickIdle(m, 1)).not.toThrow();
    expect(() => stopIdle(new THREE.Object3D())).not.toThrow();
  });
});

describe('model files', () => {
  it('has a GLB for every manifest path', () => {
    for (const [id, file] of glbs) expect(existsSync(file), id).toBe(true);
  });

  it('gives a prop at most one clip, named idle, that ends where it starts', () => {
    for (const [id, file] of glbs) {
      const g = readGlb(file);
      const anims = g.json.animations ?? [];
      if (!anims.length) continue;
      expect(
        anims.map((a) => a.name),
        id,
      ).toEqual([IDLE_CLIP]);
      for (const s of anims[0].samplers) {
        // Meshopt-compressed keys can't be read here; tools/blender/prop_idle.py bakes the loop
        // closed and its QA renders check it.
        if (g.json.bufferViews[g.json.accessors[s.output].bufferView!].extensions) continue;
        const [first, last] = ends(g, s.output);
        // q and -q are the same turn (a full spin ends on -q).
        const sign = first.length === 4 && first[3] * last[3] < 0 ? -1 : 1;
        for (let k = 0; k < first.length; k++) expect(sign * last[k], id).toBeCloseTo(first[k], 3);
      }
    }
  });

  it('marks every signpost board for its painted label', () => {
    const signs = Object.entries(
      manifest as Record<string, { placeholder?: string; path?: string }>,
    )
      .filter(([, e]) => e.placeholder === 'signpost' && e.path)
      .map(([, e]) => e.path!);
    expect(signs.length).toBeGreaterThan(1);
    for (const path of new Set(signs)) {
      const names = readGlb(ASSETS + path).json.nodes?.map((n) => n.name);
      expect(names).toContain('label_anchor');
    }
  });
});
