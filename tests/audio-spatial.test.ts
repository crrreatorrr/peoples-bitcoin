/**
 * 3D sound (docs/audio/SOUND_ARCHITECTURE.md §2.6): the listener's handedness against the real
 * orbit camera, the per-frame listener update on both APIs, panner moves, and one-shots with a
 * `where` really going through a panner on the correct side.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SPATIAL } from '../src/audio/config';
import { AudioEngine, type EngineContext, type EngineTimers } from '../src/audio/engine';
import { parseManifest } from '../src/audio/manifest';
import { SoundPlayer, type PlayerLoader } from '../src/audio/player';
import { defaultAudioSettings } from '../src/audio/settings';
import {
  forwardFromYaw,
  lateralOffset,
  setPannerPosition,
  Spatializer,
  syncListener,
} from '../src/audio/spatial';
import type { ManifestEntry } from '../src/audio/types';
import { CAMERA } from '../src/config/balance';
import { OrbitCamera } from '../src/render/camera';
import {
  FakeAudioBuffer,
  FakeAudioContext,
  FakeLegacyListener,
  FakeListener,
  FakePanner,
  fakeDoc,
  seededRand,
} from './audioFakes';

const YAWS = [0, 0.7, Math.PI / 2, 2.4, Math.PI, -1.1, -Math.PI / 2];

/** The orbit camera turned to `yaw`, its screen-right vector on the ground (normalised). */
function cameraRight(yaw: number): { cam: OrbitCamera; right: THREE.Vector3 } {
  const cam = new OrbitCamera();
  cam.drag((cam.yawRad - yaw) / CAMERA.dragYawPerPx, 0);
  cam.update(0, { yaw: 0, pitch: 0 }, new THREE.Vector3(10.5, 0, 20.5));
  cam.camera.updateMatrixWorld(true);
  const right = new THREE.Vector3().setFromMatrixColumn(cam.camera.matrixWorld, 0);
  right.y = 0;
  return { cam, right: right.normalize() };
}

/** Web Audio's listener right vector: normalize(forward × up) (Web Audio spec, panning). */
function webAudioRight(f: number[], u: number[]): THREE.Vector3 {
  return new THREE.Vector3(f[0], f[1], f[2]).cross(new THREE.Vector3(u[0], u[1], u[2])).normalize();
}

describe('listener handedness', () => {
  it('a sound to the camera’s screen right pans right, at every yaw (AudioParam API)', () => {
    for (const yaw of YAWS) {
      const { cam, right } = cameraRight(yaw);
      expect(cam.yawRad).toBeCloseTo(yaw);
      const l = new FakeListener();
      syncListener(l as unknown as AudioListener, 10.5, 20.5, cam.yawRad, 0);
      const wa = webAudioRight(
        [l.forwardX.target, l.forwardY.target, l.forwardZ.target],
        [l.upX.target, l.upY.target, l.upZ.target],
      );
      expect(wa.dot(right), `yaw ${yaw}`).toBeCloseTo(1, 5);
      // The listener faces where the camera looks (projected on the ground).
      const look = new THREE.Vector3();
      cam.camera.getWorldDirection(look);
      look.y = 0;
      look.normalize();
      expect(look.x).toBeCloseTo(l.forwardX.target, 5);
      expect(look.z).toBeCloseTo(l.forwardZ.target, 5);
      // lateralOffset agrees: three tiles to the screen right is +3.
      const sx = 10.5 + right.x * 3;
      const sz = 20.5 + right.z * 3;
      expect(lateralOffset(10.5, 20.5, yaw, sx, sz)).toBeCloseTo(3, 5);
      expect(lateralOffset(10.5, 20.5, yaw, 10.5 - right.x * 3, 20.5 - right.z * 3)).toBeCloseTo(
        -3,
        5,
      );
    }
  });

  it('the setOrientation fallback gives the same right vector', () => {
    for (const yaw of YAWS) {
      const { right } = cameraRight(yaw);
      const l = new FakeLegacyListener();
      syncListener(l as unknown as AudioListener, 3, 4, yaw, 0);
      expect(l.legacyPositions).toEqual([[3, SPATIAL.listenerY, 4]]);
      const [fx, fy, fz, ux, uy, uz] = l.legacyOrientations[0];
      expect(webAudioRight([fx, fy, fz], [ux, uy, uz]).dot(right), `yaw ${yaw}`).toBeCloseTo(1, 5);
    }
  });

  it('yaw 0 faces north (−z), so east (+x) is to the right', () => {
    expect(forwardFromYaw(0).z).toBeCloseTo(-1);
    expect(lateralOffset(0, 0, 0, 5, 0)).toBeCloseTo(5);
    expect(lateralOffset(0, 0, 0, 0, -5)).toBeCloseTo(0);
  });
});

describe('Spatializer listener updates', () => {
  it('follows the player every frame on the AudioParam API, and skips frames that did not move', () => {
    const ctx = new FakeAudioContext();
    const sp = new Spatializer(ctx as unknown as EngineContext);
    const l = ctx.listener as FakeListener;
    sp.setListener(5.5, 6.5, 0);
    expect(l.positionX.target).toBe(5.5);
    expect(l.positionZ.target).toBe(6.5);
    expect(l.positionX.last('setTargetAtTime')?.timeConstant).toBe(SPATIAL.listenerTauSec);
    const n = l.positionX.events.length;
    sp.setListener(5.5, 6.5, 0);
    sp.setListener(5.5, 6.5, 0);
    expect(l.positionX.events.length).toBe(n);
    ctx.currentTime = 0.5;
    sp.setListener(6, 6.5, 0.3);
    expect(l.positionX.events.length).toBe(n + 1);
    expect(l.positionX.last('setTargetAtTime')).toMatchObject({ value: 6, time: 0.5 });
    expect(l.forwardX.target).toBeCloseTo(-Math.sin(0.3));
    // A turn alone re-orients.
    sp.setListener(6, 6.5, 1);
    expect(l.forwardZ.target).toBeCloseTo(-Math.cos(1));
    // Garbage in is ignored, not scheduled.
    const m = l.positionX.events.length;
    sp.setListener(NaN, 1, 0);
    sp.setListener(1, Infinity, 0);
    expect(l.positionX.events.length).toBe(m);
  });

  it('falls back to setPosition/setOrientation each frame on old browsers', () => {
    const ctx = new FakeAudioContext({ legacyListener: true });
    const sp = new Spatializer(ctx as unknown as EngineContext);
    const l = ctx.listener as FakeLegacyListener;
    sp.setListener(1, 2, 0);
    sp.setListener(1.5, 2, 0);
    sp.setListener(1.5, 2, 0);
    expect(l.legacyPositions).toEqual([
      [1, SPATIAL.listenerY, 2],
      [1.5, SPATIAL.listenerY, 2],
    ]);
    expect(l.legacyOrientations).toHaveLength(2);
  });
});

describe('panners', () => {
  it('jump into place when created, glide when following', () => {
    const ctx = new FakeAudioContext();
    const p = new FakePanner(ctx);
    setPannerPosition(p as unknown as PannerNode, 4, 5, 1);
    expect(p.positionX.last('setValueAtTime')).toMatchObject({ value: 4, time: 1 });
    expect(p.positionY.target).toBe(SPATIAL.listenerY);
    setPannerPosition(p as unknown as PannerNode, 4.2, 5.1, 1.1, SPATIAL.listenerTauSec);
    expect(p.positionX.last('setTargetAtTime')).toMatchObject({
      value: 4.2,
      timeConstant: SPATIAL.listenerTauSec,
    });
    expect(p.positionZ.target).toBe(5.1);
    // An old panner without AudioParams.
    const old = { setPosition: (x: number, y: number, z: number) => calls.push([x, y, z]) };
    const calls: number[][] = [];
    setPannerPosition(old as unknown as PannerNode, 7, 8, 0, 0.02);
    expect(calls).toEqual([[7, SPATIAL.listenerY, 8]]);
  });

  it('are reused after release: disconnected, ramps cancelled, settings and HRTF slot reset', () => {
    const ctx = new FakeAudioContext();
    const sp = new Spatializer(ctx as unknown as EngineContext, 1);
    const hrtf = { model: 'HRTF' as const, refDistance: 2, maxDistance: 12, rolloffFactor: 0.8 };
    const a = sp.createPanner({ x: 1, z: 2, distance: 1, priority: 1, override: hrtf });
    const node = a.node as unknown as FakePanner;
    expect(sp.hrtfCount).toBe(1);
    a.release();
    a.release(); // idempotent: pooled once
    expect(node.disconnected).toBe(true);
    expect(sp.pooled).toBe(1);
    expect(sp.hrtfCount).toBe(0);
    const b = sp.createPanner({ x: 5, z: 6, distance: 3, priority: 10 });
    expect(b.node).toBe(a.node);
    expect(sp.pooled).toBe(0);
    expect(node.positionX.last('cancelScheduledValues')).toBeTruthy();
    expect(node.positionX.last('setValueAtTime')).toMatchObject({ value: 5 });
    // The override from its last use does not leak into the next one.
    expect(b.node.refDistance).toBe(SPATIAL.refDistance);
    expect(b.node.rolloffFactor).toBe(SPATIAL.rolloffFactor);
    // A different panner each while both are live.
    const c = sp.createPanner({ x: 0, z: 0, distance: 3, priority: 10 });
    expect(c.node).not.toBe(b.node);
  });

  it('use the SPATIAL distance model, and a manifest HRTF override still respects the cap', () => {
    const ctx = new FakeAudioContext();
    const sp = new Spatializer(ctx as unknown as EngineContext, 1);
    const o = { model: 'HRTF' as const, refDistance: 2, maxDistance: 12, rolloffFactor: 0.8 };
    const a = sp.createPanner({ x: 0, z: 0, distance: 20, priority: 1, override: o });
    const b = sp.createPanner({ x: 0, z: 0, distance: 20, priority: 1, override: o });
    expect([a.hrtf, b.hrtf]).toEqual([true, false]);
    expect(a.node.refDistance).toBe(2);
    expect(a.node.rolloffFactor).toBe(0.8);
    const c = sp.createPanner({ x: 0, z: 0, distance: 3, priority: 10 });
    expect(c.node.distanceModel).toBe(SPATIAL.distanceModel);
    expect(c.node.maxDistance).toBe(SPATIAL.maxDistance);
    // Culling happens before a voice: nothing starts past cullTiles, which sits inside maxDistance.
    expect(SPATIAL.cullTiles).toBeLessThanOrEqual(SPATIAL.maxDistance);
  });
});

// ── One-shots through the player ────────────────────────────────────────────────────────────

function entry(over: Partial<ManifestEntry> & Pick<ManifestEntry, 'id'>): ManifestEntry {
  return {
    bus: 'sfx',
    group: 'enemy',
    files: [`audio/sfx/${over.id}.ogg`, `audio/sfx/${over.id}.m4a`],
    variants: 1,
    loop: false,
    priority: 40,
    maxInstances: 4,
    gainDb: 0,
    pitchJitter: 0.03,
    scope: 'boot',
    triggers: [`t.${over.id}`],
    status: 'new',
    ...over,
  };
}

function playerWorld() {
  const ctx = new FakeAudioContext();
  const timers: EngineTimers = { setTimeout: () => 0, clearTimeout: () => {} };
  const engine = new AudioEngine({
    settings: defaultAudioSettings(),
    makeContext: () => ctx as unknown as EngineContext,
    doc: fakeDoc(false),
    timers,
  });
  engine.unlock();
  const index = parseManifest({
    version: 1,
    sounds: [
      entry({ id: 'sfx_cr_grunt', triggers: ['creature.idle'] }),
      entry({ id: 'sfx_coins', group: 'player', spatial: false, triggers: ['item.coins'] }),
    ],
  })!;
  const ids = ['sfx_cr_grunt', 'sfx_coins'];
  const loader: PlayerLoader = {
    status: () => 'ready',
    hasFiles: (id) => ids.includes(id),
    readyVariants: (id) => (ids.includes(id) ? [0] : []),
    buffer: () => new FakeAudioBuffer(0.5) as unknown as AudioBuffer,
    markPlaying: () => {},
    request: () => {},
    whenReady: () => Promise.resolve(true),
  };
  const positions: Record<string, { x: number; z: number }> = {};
  const player = new SoundPlayer({
    engine,
    index,
    loader,
    rand: seededRand(5),
    clock: () => 0,
    positionOf: (id) => positions[id] ?? null,
  });
  return { ctx, player, positions };
}

describe('one-shots with a where', () => {
  it('another entity’s sound goes through a panner at its position, on the correct side', () => {
    const { ctx, player, positions } = playerWorld();
    const yaw = 2.4;
    const { right } = cameraRight(yaw);
    // A monster four tiles to the screen right of the player.
    positions.e7 = { x: 10.5 + right.x * 4, z: 20.5 + right.z * 4 };
    player.frame({ x: 10.5, z: 20.5, yawRad: yaw });
    expect(player.play({ trigger: 'creature.idle', where: { entityId: 'e7' } })).toBe(true);
    const p = ctx.made.panners[0];
    expect(p).toBeDefined();
    expect(p.positionX.target).toBeCloseTo(positions.e7.x);
    expect(p.positionZ.target).toBeCloseTo(positions.e7.z);
    const l = ctx.listener as FakeListener;
    const wa = webAudioRight(
      [l.forwardX.target, l.forwardY.target, l.forwardZ.target],
      [l.upX.target, l.upY.target, l.upZ.target],
    );
    const rel = new THREE.Vector3(
      p.positionX.target - l.positionX.target,
      0,
      p.positionZ.target - l.positionZ.target,
    );
    expect(rel.dot(wa)).toBeCloseTo(4, 5);
    // A fixed tile position is panned too.
    expect(player.play({ trigger: 'creature.idle', where: { x: 12.5, z: 20.5 } })).toBe(true);
    expect(ctx.made.panners).toHaveLength(2);
  });

  it('non-spatial entries and the local player stay centred; far sounds never start', () => {
    const { ctx, player, positions } = playerWorld();
    positions.e1 = { x: 12, z: 20 };
    player.frame({ x: 10, z: 20, yawRad: 0 });
    expect(player.play({ trigger: 'item.coins', where: { entityId: 'e1' } })).toBe(true);
    expect(player.play({ trigger: 'creature.idle', where: { entityId: 'e1' }, self: true })).toBe(
      true,
    );
    expect(ctx.made.panners).toHaveLength(0);
    const before = ctx.made.sources.length;
    expect(
      player.play({ trigger: 'creature.idle', where: { x: 10 + SPATIAL.cullTiles + 1, z: 20 } }),
    ).toBe(false);
    expect(ctx.made.sources.length).toBe(before);
    expect(ctx.made.panners).toHaveLength(0);
  });
});
