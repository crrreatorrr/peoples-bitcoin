/**
 * OSRS-style procedural animation. Each frame an actor gets a target pose from
 * what it's doing (walking or running, standing in a weapon stance, skilling,
 * attacking, flinching, dying) and its joints ease toward it. Presentation
 * only: reads timestamps, never game state.
 */
import type * as THREE from 'three';
import type { AttackStyle } from '../sim/state';
import type { ActorModel } from './actors';
import { gait, PRESIDENT_RUN, PRESIDENT_WALK, type LegPose } from './gait';
import type { HoldKind } from './gear';

/** Skilling loops: pick swings, hammering, talking with your hands, typing. */
export type WorkAnim = 'swing' | 'hammer' | 'gesture' | 'type';

export interface AnimInput {
  /** performance.now() in ms. */
  now: number;
  /** Seconds since the last frame. */
  dt: number;
  moving: boolean;
  running: boolean;
  /** Run effort through a turn, and signed turn speed relative to its render limit. */
  runEffort?: number;
  turn?: number;
  /** Walk cycle angle, advanced by distance travelled so feet don't slide. */
  phase: number;
  /** Standing with a target to fight: hold the weapon ready. */
  combat: boolean;
  work: WorkAnim | null;
  attackAt: number;
  attackStyle: AttackStyle;
  hitAt: number;
  /** When the actor died, or -Infinity while alive. */
  diedAt: number;
}

// Timing constants, exported for sound sync (src/audio/triggers.ts, animSounds.ts; mirrored
// in src/audio/config.ts TIMING). The pose code below reads them; changing one moves both.
/** One attack animation (swing, shot, lunge), ms. */
export const ATTACK_MS = 520;
/** Melee club swing: the arm is fully raised at this fraction of ATTACK_MS (the whoosh)... */
export const MELEE_SWING_K = 0.35;
/** ...and strikes at this one (the impact). */
export const MELEE_IMPACT_K = 0.55;
/** An unarmed jab is fully extended at this fraction. */
export const JAB_PEAK_K = 0.3;
/** A blob, wraith or sock lunge reaches furthest at this fraction. */
export const LUNGE_PEAK_K = 0.5;
/** A death fall hits the ground this long after it starts. */
export const FALL_MS = 450;
/** Pick swing cycles per second, and the cycle point where the pick strikes. */
export const SWING_HZ = 1.1;
export const SWING_STRIKE_U = 0.78;
/** Hammer cycles per second, and the cycle point where the hammer lands. */
export const HAMMER_HZ = 1.8;
export const HAMMER_STRIKE_U = 0.75;
/** Hand gestures (fundraising, lobbying, spin): the arm's beat (sin(t × 2.3)) per second... */
export const GESTURE_HZ = 2.3 / (2 * Math.PI);
/** ...and the beat point: the top of the arm's rise. */
export const GESTURE_BEAT_U = 0.25;
const HIT_MS = 320;
/** How long a death plays before the body is hidden. */
export const DEATH_MS = 1100;
const FLASH_MS = 80;
/** A throw lets go of the rock at this fraction of the attack and holds a new one again at the next. */
const THROW_RELEASE = 0.4;
const THROW_REGRAB = 0.9;
export const THROW_RELEASE_MS = ATTACK_MS * THROW_RELEASE;
/** How fast joints ease toward their target pose (per second); faster while moving so the gait keeps its snap. */
const BLEND_RATE = 22;
const BLEND_RATE_MOVING = 40;
/** Gait cycle radians per tile travelled: one footfall per tile, walking or running (as in OSRS). */
export const STRIDE_RAD_PER_TILE = Math.PI;
/** Seconds to ease into or out of the foot-planted gait, and between walking and running. */
const GAIT_BLEND_S = 0.16;

interface Pose {
  armLx: number;
  armLz: number;
  armRx: number;
  armRz: number;
  foreLx: number;
  foreRx: number;
  wristLy: number;
  wristRy: number;
  legLx: number;
  legRx: number;
  shinLx: number;
  shinRx: number;
  /** Ankles and toes (rigged characters only), and the hips' yaw. */
  footLx: number;
  footRx: number;
  toeLx: number;
  toeRx: number;
  hipsY: number;
  torsoX: number;
  torsoY: number;
  torsoZ: number;
  headX: number;
  headY: number;
  headZ: number;
  bodyY: number;
  bodyZ: number;
}

export function poseActor(actor: ActorModel, a: AnimInput): void {
  if (actor.muzzle) {
    actor.muzzle.visible = a.attackStyle !== 'melee' && a.now - a.attackAt < FLASH_MS;
  }
  if (actor.right === 'throw' && actor.joints) {
    // The rock leaves the hand as it flies, then a new one is picked up.
    const k = (a.now - a.attackAt) / ATTACK_MS;
    actor.joints.handR.visible = !(
      a.attackStyle === 'rock' &&
      k >= THROW_RELEASE &&
      k < THROW_REGRAB
    );
  }
  if (a.diedAt > -Infinity) {
    fall(actor, Math.max(0, a.now - a.diedAt));
  } else {
    actor.root.rotation.x = 0;
    actor.root.position.y = 0;
    if (actor.joints) applyPose(actor, humanPose(actor, a), a.dt, a.moving);
    else poseBody(actor, a);
  }
  actor.sync?.();
}

// ── Humanoids ────────────────────────────────────────────────────────────────

function humanPose(actor: ActorModel, a: AnimInput): Pose {
  const p: Pose = {
    armLx: 0,
    armLz: 0.06,
    armRx: 0,
    armRz: -0.06,
    foreLx: -0.12,
    foreRx: -0.12,
    wristLy: 0,
    wristRy: 0,
    legLx: 0,
    legRx: 0,
    shinLx: 0,
    shinRx: 0,
    footLx: 0,
    footRx: 0,
    toeLx: 0,
    toeRx: 0,
    hipsY: 0,
    torsoX: actor.hunch,
    torsoY: 0,
    torsoZ: 0,
    headX: 0,
    headY: 0,
    headZ: 0,
    bodyY: actor.bodyY,
    bodyZ: 0,
  };
  const t = a.now / 1000;
  if (actor.legs) blendGait(actor, a);
  holdPose(p, actor, a.combat && !a.moving);
  if (actor.playerLocomotion) presidentStride(p, actor, a);
  else if (a.moving) walk(p, actor, a);
  if (!a.moving) {
    p.torsoX += 0.015 * Math.sin(t * 2);
    if (a.work) work(p, actor, a.work, t);
    if (actor.pose === 'phone') {
      p.armLx = -2.1;
      p.armLz = 0.35;
      p.foreLx = -2.2;
    }
  }
  if (actor.legs) plantFeet(p, actor, a);
  const k = (a.now - a.attackAt) / ATTACK_MS;
  if (k >= 0 && k < 1) attack(p, actor, a.attackStyle, k);
  else {
    const h = (a.now - a.hitAt) / HIT_MS;
    if (h >= 0 && h < 1) flinch(p, actor, h);
  }
  return p;
}

/** Arms follow what the hands carry; `ready` raises weapons to fight. */
function holdPose(p: Pose, actor: ActorModel, ready: boolean): void {
  switch (actor.left) {
    case 'item':
      p.armLx = -0.25;
      p.foreLx = -1.35;
      break;
    case 'shield':
      p.armLx = -0.35;
      p.armLz = 0.12;
      p.foreLx = -1.4;
      break;
    case 'carry':
      p.foreLx = -0.04;
      break;
  }
  switch (actor.right) {
    case 'pistol':
      if (ready) Object.assign(p, { armRx: -1.5, armRz: 0.06, foreRx: -0.05 });
      else Object.assign(p, { armRx: -0.15, foreRx: -0.6 });
      break;
    case 'rifle':
      if (ready)
        Object.assign(p, { armRx: -1.25, foreRx: -0.35, armLx: -1.4, armLz: -0.5, foreLx: -0.3 });
      else
        Object.assign(p, { armRx: -0.35, foreRx: -1.25, armLx: -0.6, armLz: -0.35, foreLx: -1.2 });
      break;
    case 'heavy':
      Object.assign(p, {
        armRx: ready ? -0.5 : -0.35,
        foreRx: -1.2,
        armLx: ready ? -0.75 : -0.55,
        armLz: -0.3,
        foreLx: -1.1,
      });
      break;
    case 'melee':
      if (ready) Object.assign(p, { armRx: -0.9, foreRx: -1.0 });
      else Object.assign(p, { armRx: -0.15, foreRx: -0.9 });
      break;
    case 'staff':
      // Planted upright like a walking staff; leveled at the target to cast.
      if (ready) Object.assign(p, { armRx: -0.55, foreRx: -1.25 });
      else Object.assign(p, { armRx: -0.1, foreRx: -1.45 });
      break;
    case 'item':
      Object.assign(p, { armRx: -0.25, foreRx: -1.35 });
      break;
    case 'carry':
      p.foreRx = -0.04;
      break;
    case 'throw':
      // A rock cocked up over the shoulder.
      Object.assign(p, { armRx: -2.0, armRz: -0.3, foreRx: -1.6 });
      break;
    default:
      // Fists up.
      if (ready) Object.assign(p, { armRx: -0.7, foreRx: -1.7, armLx: -0.7, foreLx: -1.7 });
  }
}

const swingsFreely = (hold: HoldKind | null) =>
  hold === null || hold === 'carry' || hold === 'pistol' || hold === 'melee';

function blendGait(actor: ActorModel, a: AnimInput): void {
  const seconds = actor.playerLocomotion ? (a.moving ? 0.11 : 0.24) : GAIT_BLEND_S;
  actor.gaitBlend = clamp01((actor.gaitBlend ?? 0) + (a.moving ? 1 : -1) * (a.dt / seconds));
  if (actor.playerLocomotion) {
    const settle = (actor.settleBlend ?? 0) + (a.moving ? -1 : 1) * (a.dt / 0.12);
    actor.settleBlend = actor.gaitBlend > 0 ? clamp01(settle) : 0;
    if (!a.moving) {
      // Finish the current stride before releasing the run blend into idle.
      if (actor.gaitBlend === 0) actor.runBlend = 0;
      return;
    }
  }
  const target = a.moving ? (a.runEffort ?? Number(a.running)) : 0;
  const run = actor.runBlend ?? 0;
  const step = a.dt / GAIT_BLEND_S;
  actor.runBlend = Math.max(run - step, Math.min(run + step, target));
}

/** The upper body shares the leg blend, with arm drive, shoulder counter-rotation and a steady gaze. */
function presidentStride(p: Pose, actor: ActorModel, a: AnimInput): void {
  const weight = smoothstep(actor.gaitBlend ?? 0);
  if (weight === 0) return;
  const run = smoothstep(actor.runBlend ?? 0);
  const swing = Math.sin(a.phase - 0.15);
  const rock = Math.cos(a.phase - 0.3);
  const stride = (0.38 + 0.25 * run) * swing * weight;

  p.torsoX += (0.035 + 0.215 * run + 0.022 * run * Math.cos(a.phase * 2)) * weight;
  p.torsoY = (0.085 + 0.05 * run) * swing * weight;
  p.torsoZ = (0.027 * rock - 0.105 * (a.turn ?? 0)) * weight;
  p.headX = (-0.032 - 0.155 * run) * weight;
  p.headY = -0.8 * p.torsoY;
  p.headZ = -0.8 * p.torsoZ;

  if (actor.right === 'rifle' || actor.right === 'heavy') {
    const bob = 0.045 * Math.cos(a.phase * 2) * weight;
    p.armLx += bob;
    p.armRx += bob;
    return;
  }
  if (swingsFreely(actor.left)) p.armLx += stride;
  if (swingsFreely(actor.right)) p.armRx -= stride * (actor.right ? 0.42 : 1);
  if (actor.left === null) {
    p.foreLx -= (0.13 + run + 0.22 * Math.max(0, -swing)) * weight;
    p.wristLy = (0.72 + 0.48 * run) * weight;
  }
  if (actor.right === null) {
    p.foreRx -= (0.13 + run + 0.22 * Math.max(0, swing)) * weight;
    p.wristRy = -(0.72 + 0.48 * run) * weight;
  }
}

/**
 * Gait. `phase` advances π per tile, so each tile is one footfall; the left
 * leg is forward when sin(phase) > 0. Negative x rotation swings a limb forward.
 */
function walk(p: Pose, actor: ActorModel, a: AnimInput): void {
  if (a.running) run(p, actor, a.phase);
  else stroll(p, actor, a.phase);
}

/** OSRS walk: easy stride, straight-ish arms, highest as the legs pass. */
function stroll(p: Pose, actor: ActorModel, phase: number): void {
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  p.legLx = -0.5 * s;
  p.legRx = 0.5 * s;
  // The swinging leg bends as it passes under the body.
  p.shinLx = 0.75 * Math.max(0, c);
  p.shinRx = 0.75 * Math.max(0, -c);
  p.bodyY = actor.bodyY + 0.03 * (Math.abs(c) - 0.5);
  p.torsoX += 0.04;
  // Shoulders turn a little against the legs.
  p.torsoY = 0.05 * s;
  const swing = 0.45 * s;
  if (swingsFreely(actor.left) && actor.right !== 'rifle' && actor.right !== 'heavy') {
    p.armLx += swing;
    // The elbow bends a touch more as the arm swings forward.
    if (actor.left === null) p.foreLx -= 0.25 * Math.max(0, -s);
  }
  if (swingsFreely(actor.right)) {
    p.armRx -= swing * (actor.right === null ? 1 : 0.5);
    if (actor.right === null) p.foreRx -= 0.25 * Math.max(0, s);
  }
}

/**
 * Legs with known lengths step with planted feet (gait.ts) instead of
 * swinging: the hips, knees, ankles and body height follow the feet. The gait
 * eases in when the actor sets off and out when it stops, and from walk to run.
 */
function plantFeet(p: Pose, actor: ActorModel, a: AnimInput): void {
  const weight = actor.gaitBlend ?? 0;
  if (weight === 0) return;
  const tile = 1 / actor.root.scale.x;
  const settle = smoothstep(actor.settleBlend ?? 0);
  const g = gait(
    a.phase,
    actor.legs!,
    tile,
    smoothstep(actor.runBlend ?? 0),
    smoothstep(weight),
    actor.playerLocomotion ? PRESIDENT_WALK : undefined,
    actor.playerLocomotion ? PRESIDENT_RUN : undefined,
    settle > 0 && actor.supportFoot ? { blend: settle, support: actor.supportFoot } : undefined,
  );
  if (settle === 0 || !actor.supportFoot) actor.supportFoot = g.support;
  const leg = (from: LegPose, side: 'L' | 'R') => {
    p[`leg${side}x`] = from.hip;
    p[`shin${side}x`] = from.knee;
    p[`foot${side}x`] = from.ankle;
    p[`toe${side}x`] = from.toe;
  };
  leg(g.left, 'L');
  leg(g.right, 'R');
  p.bodyY = actor.bodyY + g.hipDrop;
  if (actor.joints?.hips) {
    // The hips turn with the stride; the chest keeps its own turn on top.
    p.hipsY = g.hipYaw;
    p.torsoY -= p.hipsY;
  }
}

/**
 * OSRS run: a jog with a slight forward lean, elbows bent and pumping against
 * the legs, the back heel kicking up, the front leg reaching nearly straight,
 * lowest mid-stance and highest in the air.
 */
function run(p: Pose, actor: ActorModel, phase: number): void {
  const s = Math.sin(phase);
  const leg = (sin: number, cos: number) => ({
    thigh: -0.72 * sin - 0.08,
    // Heel kick peaks just after the leg leaves the ground behind.
    knee: 0.2 + 1.45 * Math.max(0, cos * Math.SQRT1_2 - sin * Math.SQRT1_2),
  });
  const left = leg(s, Math.cos(phase));
  const right = leg(-s, -Math.cos(phase));
  p.legLx = left.thigh;
  p.legRx = right.thigh;
  p.shinLx = left.knee;
  p.shinRx = right.knee;
  p.bodyY = actor.bodyY + 0.05 * (Math.abs(s) - 0.5);
  p.torsoX += 0.16;
  p.torsoY = 0.1 * s;
  p.headX -= 0.1;
  const twoHanded = actor.right === 'rifle' || actor.right === 'heavy';
  if (twoHanded) {
    // Both hands on the gun: carry it, bobbing with the stride.
    p.armRx += 0.06 * s;
    p.armLx += 0.06 * s;
    return;
  }
  if (swingsFreely(actor.left)) {
    p.armLx = 0.6 * s - 0.2;
    p.foreLx = -1.55;
  }
  if (actor.right === null || actor.right === 'carry') {
    p.armRx = -0.6 * s - 0.2;
    p.foreRx = -1.55;
  } else if (actor.right === 'staff') {
    // A staff stays upright, bobbing with the stride.
    p.armRx = -0.15 * s - 0.15;
    p.foreRx = -1.4;
  } else if (swingsFreely(actor.right)) {
    // A pistol or club is carried low and forward, pumping less.
    p.armRx = -0.3 * s - 0.15;
    p.foreRx = -0.85;
  }
}

function work(p: Pose, actor: ActorModel, kind: WorkAnim, t: number): void {
  switch (kind) {
    case 'swing': {
      // One-handed pick: the tool arm (right) does a slow raise overhead, a fast
      // strike and a short rest; the other arm stays down, bobbing a little.
      const u = (t * SWING_HZ) % 1;
      const raise = swingRaise(u);
      p.armRx = -0.35 - 2.3 * raise;
      // The elbow cocks on the way up and snaps straight on the strike.
      p.foreRx = -0.2 - 0.45 * raise;
      p.torsoX += 0.28 * (1 - raise);
      // A free hand drifts back as the pick goes up, for balance; a held
      // item or shield keeps its hold pose with the same small bob.
      p.armLx += SWING_OFF_ARM_BOB * raise;
      if (actor.left === null || actor.left === 'carry') p.foreLx = -0.2 - 0.1 * raise;
      break;
    }
    case 'hammer': {
      const s = Math.sin(t * Math.PI * 2 * HAMMER_HZ);
      p.armRx = -1.1 - 0.6 * s;
      p.foreRx = -0.9 + 0.4 * s;
      p.torsoX += 0.3;
      p.headX = 0.3;
      break;
    }
    case 'gesture':
      p.armRx = -0.45 + 0.3 * Math.sin(t * 2.3);
      p.foreRx = -1.2 + 0.35 * Math.sin(t * 3.1);
      p.headX = 0.08 * Math.sin(t * 2.3);
      break;
    case 'type':
      p.armLx = p.armRx = -0.5;
      p.foreLx = -1.1 + 0.08 * Math.sin(t * 15);
      p.foreRx = -1.1 + 0.08 * Math.sin(t * 15 + 2);
      p.headX = 0.15;
      break;
  }
}

function attack(p: Pose, actor: ActorModel, style: AttackStyle, k: number): void {
  if (style === 'rock') {
    throwRock(p, k);
    return;
  }
  if (style !== 'melee') {
    holdPose(p, actor, true);
    const kick = Math.max(0, 1 - k / 0.35);
    const strength = style === 'explosive' ? 0.45 : actor.right === 'heavy' ? 0.15 : 0.28;
    p.armRx -= kick * strength;
    p.torsoX -= kick * strength * 0.4;
    p.bodyZ -= style === 'explosive' ? kick * 0.12 : 0;
    return;
  }
  if (actor.right === null) {
    // A jab: guard, punch out, back to guard (a gun bash swings like a club, below).
    holdPose(p, actor, true);
    const e = Math.sin(Math.PI * Math.min(1, k / 0.6));
    p.armRx = -0.7 - 0.9 * e;
    p.foreRx = -1.7 + 1.6 * e;
    p.torsoY = -0.3 * e;
    return;
  }
  const armRest = p.armRx;
  const foreRest = p.foreRx;
  if (k < MELEE_SWING_K) {
    const e = easeOut(k / MELEE_SWING_K);
    p.armRx = lerp(armRest, -2.7, e);
    p.foreRx = lerp(foreRest, -0.6, e);
    p.torsoY = 0.25 * e;
  } else if (k < MELEE_IMPACT_K) {
    const e = easeIn((k - MELEE_SWING_K) / 0.2);
    p.armRx = lerp(-2.7, -0.35, e);
    p.foreRx = lerp(-0.6, -0.1, e);
    p.torsoX += 0.22 * e;
    p.torsoY = lerp(0.25, -0.2, e);
  } else {
    const e = easeInOut((k - MELEE_IMPACT_K) / 0.45);
    p.armRx = lerp(-0.35, armRest, e);
    p.foreRx = lerp(-0.1, foreRest, e);
    p.torsoX += 0.22 * (1 - e);
    p.torsoY = -0.2 * (1 - e);
  }
}

/** Overhand throw: cock the arm back, whip it through to let go, then pick up the next rock. */
function throwRock(p: Pose, k: number): void {
  const armRest = p.armRx;
  const foreRest = p.foreRx;
  if (k < 0.3) {
    const e = easeOut(k / 0.3);
    p.armRx = lerp(armRest, -2.9, e);
    p.foreRx = lerp(foreRest, -1.9, e);
    p.torsoY = 0.3 * e;
  } else if (k < THROW_RELEASE + 0.1) {
    const e = easeIn((k - 0.3) / (THROW_RELEASE + 0.1 - 0.3));
    p.armRx = lerp(-2.9, -0.9, e);
    p.foreRx = lerp(-1.9, -0.2, e);
    p.torsoX += 0.25 * e;
    p.torsoY = lerp(0.3, -0.25, e);
  } else {
    const e = easeInOut((k - THROW_RELEASE - 0.1) / (1 - THROW_RELEASE - 0.1));
    p.armRx = lerp(-0.9, armRest, e);
    p.foreRx = lerp(-0.2, foreRest, e);
    p.torsoX += 0.25 * (1 - e);
    p.torsoY = -0.25 * (1 - e);
  }
}

function flinch(p: Pose, actor: ActorModel, h: number): void {
  const e = Math.sin(Math.PI * h);
  p.torsoX -= 0.22 * e;
  p.headX -= 0.15 * e;
  if (actor.left === null) {
    p.armLx -= 0.8 * e;
    p.foreLx -= 0.9 * e;
  }
}

function applyPose(actor: ActorModel, p: Pose, dt: number, moving: boolean): void {
  const j = actor.joints!;
  const k = 1 - Math.exp(-(moving ? BLEND_RATE_MOVING : BLEND_RATE) * dt);
  const ease = (o: THREE.Object3D, axis: 'x' | 'y' | 'z', target: number) => {
    o.rotation[axis] += (target - o.rotation[axis]) * k;
  };
  ease(j.armL, 'x', p.armLx);
  ease(j.armL, 'z', p.armLz);
  ease(j.armR, 'x', p.armRx);
  ease(j.armR, 'z', p.armRz);
  ease(j.foreL, 'x', p.foreLx);
  ease(j.foreR, 'x', p.foreRx);
  if (j.wristL && j.wristR) {
    ease(j.wristL, 'y', p.wristLy);
    ease(j.wristR, 'y', p.wristRy);
  }
  ease(j.torso, 'x', p.torsoX);
  ease(j.torso, 'y', p.torsoY);
  ease(j.torso, 'z', p.torsoZ);
  ease(j.head, 'x', p.headX);
  ease(j.head, 'y', p.headY);
  ease(j.head, 'z', p.headZ);
  if (actor.legs) {
    // Planted feet can't lag behind the ground, so the legs take their pose as is
    // (plantFeet already eased the gait in and out).
    j.legL.rotation.set(p.legLx, -p.hipsY, 0);
    j.legR.rotation.set(p.legRx, -p.hipsY, 0);
    j.shinL.rotation.x = p.shinLx;
    j.shinR.rotation.x = p.shinRx;
    if (j.footL && j.footR && j.toeL && j.toeR) {
      j.footL.rotation.x = p.footLx;
      j.footR.rotation.x = p.footRx;
      j.toeL.rotation.x = p.toeLx;
      j.toeR.rotation.x = p.toeRx;
    }
    if (j.hips) j.hips.rotation.y = p.hipsY;
    actor.body.position.y = p.bodyY;
  } else {
    ease(j.legL, 'x', p.legLx);
    ease(j.legR, 'x', p.legRx);
    ease(j.shinL, 'x', p.shinLx);
    ease(j.shinR, 'x', p.shinRx);
    actor.body.position.y += (p.bodyY - actor.body.position.y) * k;
  }
  actor.body.position.z += (p.bodyZ - actor.body.position.z) * k;
}

// ── Blobs, wraiths, sock puppets ─────────────────────────────────────────────

function poseBody(actor: ActorModel, a: AnimInput): void {
  const t = a.now / 1000;
  let y = actor.motion === 'float' ? 0.25 + 0.08 * Math.sin(t * 2.2) : 0;
  let z = 0;
  let squash = 1 + 0.03 * Math.sin(t * 3);
  if (a.moving) {
    const hop = Math.abs(Math.sin(a.phase));
    if (actor.motion === 'hop') {
      y += 0.14 * hop;
      squash = 1 + 0.14 * (hop - 0.4);
    } else z = 0.05;
  }
  const k = (a.now - a.attackAt) / ATTACK_MS;
  if (k >= 0 && k < 1) {
    const e = Math.sin(Math.PI * k);
    z += 0.38 * e;
    if (actor.motion === 'float') y += 0.2 * e;
    else squash *= 1 - 0.18 * Math.sin(Math.PI * Math.min(1, k * 2));
  }
  const h = (a.now - a.hitAt) / HIT_MS;
  if (h >= 0 && h < 1) squash *= 1 - 0.14 * Math.sin(Math.PI * h);
  actor.body.position.set(0, y, z);
  const wide = 1 / Math.sqrt(squash);
  actor.body.scale.set(wide, squash, wide);
}

function fall(actor: ActorModel, ms: number): void {
  const e = easeIn(Math.min(1, ms / FALL_MS));
  const sink = Math.max(0, Math.min(1, (ms - 650) / 450));
  if (actor.joints) {
    actor.root.rotation.x = (-Math.PI / 2) * e;
    actor.root.position.y = -0.5 * sink;
    return;
  }
  const squash = Math.max(0.08, 1 - e * 0.9);
  actor.body.scale.set(1 + e * 0.4, squash, 1 + e * 0.4);
  actor.root.position.y = -0.3 * sink;
}

/** How an actor's feet meet the ground: legs (heel strikes), walking or hopping bodies, floaters. */
export type FootMotion = 'legs' | 'walk' | 'hop' | 'float';

/**
 * Footfalls as the gait phase advances from `before` to `after` (π per tile, so one per tile).
 * Legs strike at the heel, when `floor((phase − π/2)/π)` steps up (gait.ts, foot() u=0); walking
 * and hopping bodies land when `floor(phase/π)` steps up; floaters never touch down.
 */
export function footfallsBetween(before: number, after: number, motion: FootMotion): number {
  if (motion === 'float' || after <= before) return 0;
  const offset = motion === 'legs' ? Math.PI / 2 : 0;
  return (
    Math.floor((after - offset) / STRIDE_RAD_PER_TILE) -
    Math.floor((before - offset) / STRIDE_RAD_PER_TILE)
  );
}

/**
 * True when a cycle of `hz` per second passes its point `at` (0..1) between times `t0` and `t1`
 * (seconds): frac(t × hz) crosses `at`. Used for pick strikes and hammer blows.
 */
export function crossed(t0: number, t1: number, hz: number, at: number): boolean {
  if (t1 <= t0) return false;
  return Math.floor(t1 * hz - at) > Math.floor(t0 * hz - at);
}

/** How an actor's melee attack lands: a club swing, an unarmed jab, or a body lunge. */
export type MeleeStrike = 'club' | 'jab' | 'lunge';

/** Which melee animation `attack()` / `poseBody()` play for this actor (see humanPose). */
export function meleeStrikeOf(actor: Pick<ActorModel, 'joints' | 'right'>): MeleeStrike {
  if (!actor.joints) return 'lunge';
  return actor.right === null ? 'jab' : 'club';
}

/** The fraction of ATTACK_MS at which each melee animation connects. */
export const MELEE_STRIKE_K: Readonly<Record<MeleeStrike, number>> = {
  club: MELEE_IMPACT_K,
  jab: JAB_PEAK_K,
  lunge: LUNGE_PEAK_K,
};

/** How far the off arm drifts back (radians, + is backward) at the top of a pick swing. */
export const SWING_OFF_ARM_BOB = 0.15;

/** Pick swing height through one cycle `u` (0..1): slow raise, fast strike, short rest. */
export function swingRaise(u: number): number {
  return u < 0.6 ? easeInOut(u / 0.6) : u < SWING_STRIKE_U ? 1 - easeIn((u - 0.6) / 0.18) : 0;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smoothstep = (t: number) => t * t * (3 - 2 * t);
const easeIn = (t: number) => t * t;
const easeOut = (t: number) => 1 - (1 - t) * (1 - t);
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t));
