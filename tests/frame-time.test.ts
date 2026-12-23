/** The time between two pictures, and what a clock that steps back does to the characters. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { ActorModel, Joints } from '../src/render/actors';
import { poseActor } from '../src/render/animate';
import { frameSeconds } from '../src/render/quality';

const JOINTS = [
  'torso',
  'head',
  'armL',
  'armR',
  'foreL',
  'foreR',
  'legL',
  'legR',
  'shinL',
  'shinR',
];

function person(): ActorModel {
  const g = () => new THREE.Group();
  const joints = Object.fromEntries([...JOINTS, 'handL', 'handR'].map((name) => [name, g()]));
  return {
    root: g(),
    body: g(),
    bodyY: 0,
    joints: joints as unknown as Joints,
    height: 1.8,
    motion: 'walk',
    hunch: 0,
    pose: undefined,
    rightId: null,
    right: null,
    left: null,
    muzzle: null,
  };
}

const angles = (actor: ActorModel) =>
  Object.values(actor.joints!).flatMap(({ rotation: r }: THREE.Group) => [r.x, r.y, r.z]);

describe('the time between two pictures', () => {
  it('is what the clock says, up to a tenth of a second', () => {
    expect(frameSeconds(1000, 1016)).toBeCloseTo(0.016);
    expect(frameSeconds(1000, 9000)).toBe(0.1);
  });

  it('is never negative, even for a frame stamped before the last step', () => {
    expect(frameSeconds(1000, 998)).toBe(0);
    expect(frameSeconds(60_000, 0)).toBe(0);
  });

  it('leaves every character whole after a frame stamped a minute early', () => {
    const actor = person();
    const frame = (last: number, now: number) =>
      poseActor(actor, {
        now,
        dt: frameSeconds(last, now),
        moving: false,
        running: false,
        phase: 0,
        combat: false,
        work: null,
        attackAt: -Infinity,
        attackStyle: 'melee',
        hitAt: -Infinity,
        diedAt: -Infinity,
      });
    for (let t = 0; t < 1000; t += 16) frame(t, t + 16);
    const before = angles(actor);
    frame(61_000, 1000);
    // Not a number once, not a number for good: the model vanishes, yet answers every press.
    expect(angles(actor)).toEqual(before);
    frame(1000, 1016);
    expect(angles(actor).every((a) => Math.abs(a) < Math.PI)).toBe(true);
  });
});
