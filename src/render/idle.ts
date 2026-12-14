/**
 * Idle loops baked into prop GLBs: a flag that flaps, a cauldron that bubbles, a crystal ball
 * that hovers. The loader starts the clip on every copy at a random point so a row of the same
 * prop never moves in step; whoever owns the object calls `mixer.update(dt)` each frame.
 */
import * as THREE from 'three';

/** The clip name tools/blender/prop_idle.py bakes and the loader plays. */
export const IDLE_CLIP = 'idle';

export function startIdle(
  model: THREE.Object3D,
  clip: THREE.AnimationClip,
  phase = Math.random(),
): THREE.AnimationMixer {
  const mixer = new THREE.AnimationMixer(model);
  const action = mixer.clipAction(clip);
  action.setLoop(THREE.LoopRepeat, Infinity);
  action.play();
  action.time = (phase % 1) * clip.duration;
  mixer.update(0);
  return mixer;
}

/** Advances a model's idle loop, if it has one. */
export function tickIdle(model: THREE.Object3D, dt: number): void {
  (model.userData.mixer as THREE.AnimationMixer | undefined)?.update(dt);
}

/** Stops a model's idle loop and lets three forget the clip bindings. */
export function stopIdle(model: THREE.Object3D): void {
  const mixer = model.userData.mixer as THREE.AnimationMixer | undefined;
  if (!mixer) return;
  mixer.stopAllAction();
  mixer.uncacheRoot(mixer.getRoot());
  delete model.userData.mixer;
}
