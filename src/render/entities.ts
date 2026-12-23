/**
 * Draws everything that lives in the current zone: the player, their Sproto,
 * NPCs, enemies, objects and ground items. Reads state only. Actors are 3D
 * models interpolated between their previous and current tiles; they turn to
 * face where they walk or what they fight, and animate.ts poses them (walk,
 * run, weapon stances, attacks, flinches, skilling, death). The player wears
 * their armor and holds their weapon, or their tool while skilling.
 */
import * as THREE from 'three';
import { COMBAT, RENDER } from '../config/balance';
import { builtOption } from '../sim/bunker';
import type { Content } from '../sim/content';
import { bestTool } from '../sim/inventory';
import {
  maxHp,
  PLAYER_ID,
  SPROTO_ID,
  type AttackStyle,
  type GameState,
  type GroundItem,
  type ObjectInstance,
  type PlayerState,
  type Tile,
} from '../sim/state';
import { levelForXp } from '../sim/xp';
import { dressFor, holdRight, PLAYER_MODEL, type ActorModel } from './actors';
import {
  crossed,
  DEATH_MS,
  footfallsBetween,
  GESTURE_BEAT_U,
  GESTURE_HZ,
  HAMMER_HZ,
  HAMMER_STRIKE_U,
  meleeStrikeOf,
  poseActor,
  STRIDE_RAD_PER_TILE,
  SWING_HZ,
  SWING_STRIKE_U,
  type FootMotion,
  type MeleeStrike,
  type WorkAnim,
} from './animate';
import { emitAnim } from './animEvents';
import { canvasRect } from './canvasRect';
import { stopIdle, tickIdle } from './idle';
import { releaseObject } from './kit';
import { HpBar } from './effects';
import { THROW_ORIGIN } from './gear';
import type { RemoteActor } from '../net/replica';
import type { AssetLoader } from './loader';
import { Glide, interpolateSteps } from './stepping';

const SMOKE_BOB = 0.06;
const GROUND_ITEM_SIZE = 0.5;
/** HP bars stay up this long after a hit. */
const HP_BAR_MS = 4000;
/** How long a one-off skilling burst (a Construction build) animates. */
const WORK_BURST_MS = 1400;
/** Moving further than this in one frame is a teleport, not a step. */
const TELEPORT_DISTANCE = 2.5;
/** A frame gap longer than this (a hidden tab) reports no work beats for the time skipped. */
const WORK_BEAT_MAX_GAP_S = 0.25;
/** At most this many footfalls are reported for one frame (a long frame mid-run). */
const MAX_FOOTFALLS_PER_FRAME = 2;
const PLAYER_TURN_SPEED = RENDER.turnSpeed * 1.55;
/** Tiles an actor may reach past its own height (a held weapon, a lunge, a fall), and a prop. */
const ACTOR_REACH = 1.5;
const PROP_REACH = 0.5;
const sphere = new THREE.Sphere();
const box = new THREE.Box3();

interface ActorView {
  /** Positioned on the tile, turned to face. */
  root: THREE.Group;
  actor: ActorModel;
  modelId: string;
  /** Worn items the model was built with (player only). */
  dressKey: string;
  facing: number;
  phase: number;
  attackAt: number;
  attackStyle: AttackStyle;
  hitAt: number;
  diedAt: number;
  hpBar: HpBar;
  /** Smooths walking across ticks that start early or late. */
  glide: Glide;
}

interface Doing {
  combat: boolean;
  work: WorkAnim | null;
  face: Tile | null;
}

interface ObjectView {
  root: THREE.Group;
  /** How far the model reaches from `root`, measured when first needed (0: not yet). */
  reach: number;
  model: THREE.Group;
  modelId: string;
  instance: ObjectInstance;
  /** Depleted when last drawn (for the deplete / respawn beat). */
  depleted: boolean;
}

/** A skilling loop: its pose, the tool it shows, and the skill (for its sounds). */
interface Work {
  anim: WorkAnim;
  tool: string | null;
  skillId: string;
}

export class EntityRenderer {
  /** Roots carrying userData.entityId, for picking. */
  readonly pickables: THREE.Object3D[] = [];
  /** Interpolated player feet position, for the camera. */
  readonly playerPosition = new THREE.Vector3();

  private readonly player: ActorView;
  private sproto: ActorView | null = null;
  private readonly npcs = new Map<string, ActorView>();
  /** Other players and their Sprotos (online). */
  private readonly others = new Map<string, ActorView>();
  private readonly enemies = new Map<string, ActorView>();
  private readonly objects: ObjectView[] = [];
  private readonly groundItems = new Map<string, THREE.Mesh>();
  private readonly groundGeometry = new THREE.PlaneGeometry(GROUND_ITEM_SIZE, GROUND_ITEM_SIZE);
  private readonly segment = { dx: 0, dz: 0 };
  private readonly scratch = new THREE.Vector3();
  private workBurst: (Work & { until: number }) | null = null;
  /** Time (s) of the last frame a work loop was posed, for its strike beats. */
  private workT: number | null = null;
  /** The gesture skill looping now (workLoop beats). */
  private loopSkill: string | null = null;
  /** Ground items already drawn once: those that exist when the zone is built make no beat. */
  private groundPrimed = false;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly assets: AssetLoader,
    private readonly content: Content,
    state: GameState,
  ) {
    this.player = this.createActor(PLAYER_MODEL, dressKeyOf(state.player));
    interpolateSteps([state.player.pos], 1, this.player.root.position, this.segment);

    for (const npc of state.zone.npcs) {
      const view = this.createActor(this.content.npcs.get(npc.defId)!.model);
      view.root.userData.entityId = npc.id;
      this.pickables.push(view.root);
      this.npcs.set(npc.id, view);
    }

    for (const obj of state.zone.objects) {
      const def = this.content.objects.get(obj.defId)!;
      const root = new THREE.Group();
      root.position.set(obj.x + def.width / 2, 0, obj.y + def.height / 2);
      root.userData.entityId = obj.id;
      const modelId = this.objectModel(state, obj);
      const model = this.assets.create(modelId);
      root.add(model);
      scene.add(root);
      this.pickables.push(root);
      this.objects.push({
        root,
        reach: 0,
        model,
        modelId,
        instance: obj,
        depleted: obj.depletedUntil !== null,
      });
    }
  }

  update(state: GameState, alpha: number, dt: number, now: number): void {
    const t = Math.min(1, Math.max(0, alpha));
    this.updateObjects(state, dt, now);
    this.updateGroundItems(state.zone.groundItems);
    this.updatePlayer(state, t, dt, now);
    this.updateSproto(state, t, dt, now);
    this.updateEnemies(state, t, dt, now);
    for (const npc of state.zone.npcs) {
      let view = this.npcs.get(npc.id);
      if (!view) {
        // Online, NPCs can turn up after the zone was built (an unlock, a resync).
        const def = this.content.npcs.get(npc.defId);
        if (!def) continue;
        view = this.createActor(def.model);
        view.root.userData.entityId = npc.id;
        interpolateSteps([npc], 1, view.root.position, this.segment);
        this.pickables.push(view.root);
        this.npcs.set(npc.id, view);
      }
      const talking = state.player.dialogue?.npcId === npc.id;
      const facing = talking || state.player.action?.targetId === npc.id;
      this.drive(view, npc.id, [npc.from, npc], t, dt, now, npc, {
        combat: false,
        work: talking ? 'gesture' : null,
        face: facing ? state.player.pos : null,
      });
    }
  }

  /**
   * Hides what `frustum` does not touch (the lower graphics levels), and returns it: show it again
   * once the picture is drawn, since `visible` also says whether something is there at all.
   */
  hideOutside(frustum: THREE.Frustum): THREE.Object3D[] {
    const hidden: THREE.Object3D[] = [];
    const check = (root: THREE.Object3D, reach: number) => {
      if (!root.visible) return;
      sphere.center.copy(root.position);
      sphere.radius = reach;
      if (frustum.intersectsSphere(sphere)) return;
      root.visible = false;
      hidden.push(root);
    };
    for (const views of [this.npcs, this.enemies, this.others])
      for (const v of views.values()) check(v.root, v.actor.height + ACTOR_REACH);
    for (const v of this.objects) {
      if (v.reach === 0) {
        box.setFromObject(v.root).getBoundingSphere(sphere);
        v.reach = sphere.center.distanceTo(v.root.position) + sphere.radius + PROP_REACH;
      }
      check(v.root, v.reach);
    }
    return hidden;
  }

  /** Something was hit: show its HP bar and play a flinch. */
  markHit(entityId: string, now: number): void {
    const view = this.viewOf(entityId);
    if (view) view.hitAt = now;
  }

  /** Something attacked: swing, shoot or lunge. */
  playAttack(state: GameState, attackerId: string, style: AttackStyle, now: number): void {
    const view =
      attackerId === SPROTO_ID && state.player.sproto
        ? this.ensureSproto(state)
        : this.viewOf(attackerId);
    if (!view) return;
    view.attackAt = now;
    view.attackStyle = style;
  }

  /** The melee animation an attacker plays (for impact sound timing), or null if not drawn. */
  meleeStrikeOf(entityId: string): MeleeStrike | null {
    const actor = this.viewOf(entityId)?.actor;
    return actor ? meleeStrikeOf(actor) : null;
  }

  /** World position of the weapon on the currently posed actor. */
  projectileOrigin(attackerId: string, style: AttackStyle): THREE.Vector3 | null {
    const actor = this.viewOf(attackerId)?.actor;
    const anchor =
      style === 'rock' ? actor?.joints?.handR.getObjectByName(THROW_ORIGIN) : actor?.muzzle;
    return anchor?.getWorldPosition(new THREE.Vector3()) ?? null;
  }

  /** Something died: it falls over before disappearing (or, for the player, respawning). */
  markDeath(entityId: string, now: number): void {
    const view = this.viewOf(entityId);
    if (view) view.diedAt = now;
  }

  /** A one-off skilling animation for actions that finish instantly (Construction). */
  playWork(state: GameState, skillId: string, now: number): void {
    if (skillId !== 'construction') return;
    this.workBurst = {
      anim: 'hammer',
      tool: this.toolFor(state.player, skillId),
      skillId,
      until: now + WORK_BURST_MS,
    };
  }

  /** Interpolated world position of an entity's feet, or null if it isn't drawn. */
  positionOf(entityId: string): THREE.Vector3 | null {
    if (entityId === PLAYER_ID) return this.playerPosition;
    const view = this.viewOf(entityId);
    if (view) return view.root.position;
    const obj = this.objects.find((o) => o.instance.id === entityId);
    if (obj) return obj.root.position;
    return this.groundItems.get(entityId)?.position ?? null;
  }

  /** Height of an entity's model, for placing hitsplats and arrows above it. */
  heightOf(entityId: string): number {
    return this.viewOf(entityId)?.actor.height ?? 1.5;
  }

  /** World-space center of an entity's footprint, or null if it doesn't exist. */
  entityCenter(state: GameState, entityId: string): THREE.Vector3 | null {
    const obj = state.zone.objects.find((o) => o.id === entityId);
    if (obj) {
      const def = this.content.objects.get(obj.defId)!;
      return new THREE.Vector3(obj.x + def.width / 2, 0, obj.y + def.height / 2);
    }
    const pos = this.positionOf(entityId);
    return pos ? pos.clone() : null;
  }

  /** Screen position (CSS px) of a world point, or null if it's behind the camera. */
  toScreen(world: THREE.Vector3, lift: number, camera: THREE.Camera, canvas: HTMLElement) {
    const v = this.scratch.copy(world);
    v.y += lift;
    v.project(camera);
    if (v.z > 1) return null;
    const rect = canvasRect(canvas);
    return {
      x: rect.left + ((v.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - v.y) / 2) * rect.height,
    };
  }

  private unpick(obj: THREE.Object3D): void {
    const i = this.pickables.indexOf(obj);
    if (i >= 0) this.pickables.splice(i, 1);
  }

  private viewOf(entityId: string): ActorView | null {
    if (entityId === PLAYER_ID) return this.player;
    if (entityId === SPROTO_ID) return this.sproto;
    return (
      this.enemies.get(entityId) ?? this.npcs.get(entityId) ?? this.others.get(entityId) ?? null
    );
  }

  /**
   * Other players (the same President model, dressed in their gear) and their
   * Sprotos, interpolated along the tiles they stepped this tick.
   */
  updateOthers(others: Iterable<RemoteActor>, t: number, dt: number, now: number): void {
    const live = new Set<string>();
    for (const o of others) {
      live.add(o.id);
      const parts = o.look.split('|');
      const dress = parts.slice(0, 3).join('|');
      const modelId =
        o.kind === 'p' ? PLAYER_MODEL : (this.content.sprotos.get(o.defId)?.model ?? '');
      if (!modelId) continue;
      let view = this.others.get(o.id);
      if (view && view.modelId !== modelId) {
        this.scene.remove(view.root);
        this.unpick(view.root);
        releaseObject(view.root);
        view = undefined;
      }
      if (!view) {
        view = this.createActor(modelId, o.kind === 'p' ? dress : '');
        view.root.userData.entityId = o.id;
        interpolateSteps([o.steps.at(-1) ?? o], 1, view.root.position, this.segment);
        this.pickables.push(view.root);
        this.others.set(o.id, view);
      }
      if (o.kind === 'p' && dress !== view.dressKey) this.redress(view, dress);
      if (o.kind === 'p') holdRight(view.actor, parts[3] || null);
      if (!o.dying) view.diedAt = -Infinity;
      const target = o.target ? this.positionOf(o.target) : null;
      this.drive(view, o.id, o.steps.length > 0 ? o.steps : [o], t, dt, now, o, {
        combat: target !== null,
        work: null,
        face: target ? { x: target.x - 0.5, y: target.z - 0.5 } : null,
      });
      view.hpBar.set(o.hp / Math.max(1, o.maxHp), now - view.hitAt < HP_BAR_MS);
    }
    for (const [id, view] of this.others) {
      if (live.has(id)) continue;
      this.scene.remove(view.root);
      this.unpick(view.root);
      releaseObject(view.root);
      this.others.delete(id);
    }
  }

  private objectModel(state: GameState, obj: ObjectInstance): string {
    const def = this.content.objects.get(obj.defId)!;
    if (obj.depletedUntil !== null && def.depleted) return def.depleted.model;
    if (def.role === 'hotspot') return builtOption(state, def, obj)?.model ?? def.model;
    return def.model;
  }

  private updateObjects(state: GameState, dt: number, now: number): void {
    for (const view of this.objects) {
      const modelId = this.objectModel(state, view.instance);
      if (modelId !== view.modelId) {
        view.root.remove(view.model);
        stopIdle(view.model);
        releaseObject(view.model);
        view.model = this.assets.create(modelId);
        view.root.add(view.model);
        view.modelId = modelId;
        view.reach = 0;
      }
      const depleted = view.instance.depletedUntil !== null;
      if (depleted !== view.depleted) {
        view.depleted = depleted;
        emitAnim({
          kind: 'objectState',
          id: view.instance.id,
          defId: view.instance.defId,
          depleted,
        });
      }
      tickIdle(view.model, dt);
      const smoke = view.model.getObjectByName('smoke');
      if (smoke) smoke.position.y = Math.sin((now / 1000) * 3) * SMOKE_BOB;
      const actor = view.model.userData.actor as ActorModel | undefined;
      if (actor) poseActor(actor, idleInput(now, dt));
    }
  }

  private updateGroundItems(items: GroundItem[]): void {
    const live = new Set<string>();
    const primed = this.groundPrimed;
    this.groundPrimed = true;
    for (const item of items) {
      live.add(item.id);
      if (this.groundItems.has(item.id)) continue;
      if (primed) emitAnim({ kind: 'groundItem', id: item.id, x: item.x + 0.5, z: item.y + 0.5 });
      const model = this.content.items.get(item.itemId)?.model ?? '';
      // Lying flat on the ground, like OSRS drops: never pokes through walls.
      const mesh = new THREE.Mesh(
        this.groundGeometry,
        new THREE.MeshBasicMaterial({ map: this.assets.iconTexture(model), alphaTest: 0.4 }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(item.x + 0.5, 0.03, item.y + 0.5);
      mesh.userData.entityId = item.id;
      this.scene.add(mesh);
      this.pickables.push(mesh);
      this.groundItems.set(item.id, mesh);
    }
    for (const [id, mesh] of this.groundItems) {
      if (live.has(id)) continue;
      this.scene.remove(mesh);
      (mesh.material as THREE.Material).dispose();
      this.unpick(mesh);
      this.groundItems.delete(id);
    }
  }

  private updatePlayer(state: GameState, t: number, dt: number, now: number): void {
    const p = state.player;
    const key = dressKeyOf(p);
    if (key !== this.player.dressKey) this.redress(this.player, key);
    if (p.dyingUntil === null) this.player.diedAt = -Infinity;

    const work = this.workOf(state, now);
    const fighting = p.action?.action === 'Attack';
    // An empty gun is swung as a club, so it stays in hand; no weapon means the gavel.
    const weapon = p.equipment.weapon?.itemId ?? null;
    let held = weapon;
    if (work) held = work.tool;
    else if (!weapon && (fighting || now - this.player.attackAt < 900)) {
      held = COMBAT.fallbackWeaponId;
    }
    holdRight(this.player.actor, held);

    const targetId = p.action?.targetId ?? p.dialogue?.npcId;
    const target = targetId ? this.entityCenter(state, targetId) : null;
    const face = target ? { x: target.x - 0.5, y: target.z - 0.5 } : null;
    const moving = this.drive(this.player, PLAYER_ID, p.stepsThisTick, t, dt, now, p.pos, {
      combat: fighting && p.path.length === 0,
      work: work?.anim ?? null,
      face,
    });
    this.playerPosition.copy(this.player.root.position);
    this.workBeats(moving ? null : work, now);
    this.player.hpBar.set(p.hp / maxHp(p), now - this.player.hitAt < HP_BAR_MS);
  }

  private ensureSproto(state: GameState): ActorView | null {
    const s = state.player.sproto;
    const modelId = s ? this.content.sprotos.get(s.defId)?.model : undefined;
    if (this.sproto && (!s || this.sproto.modelId !== modelId)) {
      this.scene.remove(this.sproto.root);
      this.unpick(this.sproto.root);
      releaseObject(this.sproto.root);
      this.sproto = null;
    }
    if (!s || !modelId) return null;
    if (!this.sproto) {
      this.sproto = this.createActor(modelId);
      this.sproto.root.userData.entityId = SPROTO_ID;
      this.pickables.push(this.sproto.root);
      interpolateSteps([s], 1, this.sproto.root.position, this.segment);
    }
    return this.sproto;
  }

  private updateSproto(state: GameState, t: number, dt: number, now: number): void {
    const s = state.player.sproto;
    const view = this.ensureSproto(state);
    if (!s || !view) return;
    const target = s.target ? state.zone.enemies.find((e) => e.id === s.target) : null;
    this.drive(view, SPROTO_ID, [s.from, s], t, dt, now, s, {
      combat: target != null,
      work: null,
      face: target ?? null,
    });
    const max = this.content.sprotos.get(s.defId)?.hp ?? s.hp;
    view.hpBar.set(s.hp / max, now - view.hitAt < HP_BAR_MS);
  }

  private updateEnemies(state: GameState, t: number, dt: number, now: number): void {
    const live = new Set<string>();
    for (const enemy of state.zone.enemies) {
      live.add(enemy.id);
      let view = this.enemies.get(enemy.id);
      if (!view) {
        view = this.createActor(this.content.enemies.get(enemy.defId)!.model);
        view.root.userData.entityId = enemy.id;
        interpolateSteps([enemy], 1, view.root.position, this.segment);
        this.pickables.push(view.root);
        this.enemies.set(enemy.id, view);
      }
      const dead = enemy.respawnAt !== null;
      if (!dead && view.diedAt !== -Infinity) {
        // Respawned: stand up at the spawn point.
        view.diedAt = -Infinity;
        view.hitAt = -Infinity;
        view.glide.reset();
        interpolateSteps([enemy], 1, view.root.position, this.segment);
        emitAnim({
          kind: 'enemyRespawn',
          id: enemy.id,
          defId: enemy.defId,
          x: view.root.position.x,
          z: view.root.position.z,
        });
      }
      view.root.visible = !dead || now - view.diedAt < DEATH_MS;
      if (!view.root.visible) continue;
      if (dead) {
        poseActor(view.actor, { ...idleInput(now, dt), diedAt: view.diedAt });
        continue;
      }
      const other = enemy.target ? this.others.get(enemy.target) : undefined;
      const target =
        enemy.target === PLAYER_ID
          ? state.player.pos
          : enemy.target === SPROTO_ID
            ? state.player.sproto
            : other
              ? { x: other.root.position.x - 0.5, y: other.root.position.z - 0.5 }
              : null;
      this.drive(view, enemy.id, [enemy.from, enemy], t, dt, now, enemy, {
        combat: target != null,
        work: null,
        face: target ?? null,
      });
      const max = this.content.enemies.get(enemy.defId)?.hp ?? enemy.hp;
      view.hpBar.set(enemy.hp / max, now - view.hitAt < HP_BAR_MS);
    }
    for (const [id, view] of this.enemies) {
      if (live.has(id)) continue;
      // Adds vanish from the state when killed; let them finish falling.
      if (now - view.diedAt < DEATH_MS) {
        poseActor(view.actor, { ...idleInput(now, dt), diedAt: view.diedAt });
        continue;
      }
      this.scene.remove(view.root);
      this.unpick(view.root);
      releaseObject(view.root);
      this.enemies.delete(id);
    }
  }

  /**
   * Moves an actor along this tick's steps, turns it and poses it. Reports footfalls and snaps
   * (animEvents.ts). Returns whether it is walking.
   */
  private drive(
    view: ActorView,
    id: string,
    steps: readonly Tile[],
    t: number,
    dt: number,
    now: number,
    here: Tile,
    doing: Doing,
  ): boolean {
    const before = this.scratch.copy(view.root.position);
    const moving = view.glide.place(steps, t, now, view.root.position, this.segment);
    const distance = before.distanceTo(view.root.position);
    const { x, z } = view.root.position;
    if (distance < TELEPORT_DISTANCE) {
      const phase = view.phase;
      view.phase += distance * STRIDE_RAD_PER_TILE;
      const motion = footMotion(view.actor);
      if (motion !== 'float') {
        const falls = footfallsBetween(phase, view.phase, motion);
        const running = steps.length > 2;
        for (let i = 0; i < Math.min(falls, MAX_FOOTFALLS_PER_FRAME); i++) {
          emitAnim({ kind: 'step', id, x, z, running, motion });
        }
      }
    } else {
      if (view.actor.playerLocomotion) {
        view.phase = 0;
        view.actor.gaitBlend = view.actor.runBlend = 0;
        view.actor.settleBlend = 0;
      }
      emitAnim({ kind: 'snap', id, x, z });
    }

    const face = doing.face;
    const dir = moving
      ? this.segment
      : face && (face.x !== here.x || face.y !== here.y)
        ? { dx: face.x - here.x, dz: face.y - here.y }
        : null;
    let facingAway = 0;
    const facingBefore = view.facing;
    if (dir && (dir.dx !== 0 || dir.dz !== 0)) {
      facingAway = turnToward(view, Math.atan2(dir.dx, dir.dz), dt);
    }
    const playerTurn =
      view.actor.playerLocomotion && dt > 0
        ? (view.facing - facingBefore) / (PLAYER_TURN_SPEED * dt)
        : 0;
    const runEffort =
      steps.length > 2
        ? 1 - Math.max(0, Math.min(1, (facingAway - Math.PI / 12) / ((Math.PI * 5) / 12)))
        : 0;

    poseActor(view.actor, {
      now,
      dt,
      moving,
      // Two steps this tick is a run, but like OSRS the run cycle waits until
      // the actor faces its way; while turning it steps along at a walk.
      running: steps.length > 2 && (!moving || facingAway < Math.PI / 4),
      runEffort: view.actor.playerLocomotion ? runEffort : undefined,
      turn: playerTurn,
      phase: view.phase,
      combat: doing.combat,
      work: moving ? null : doing.work,
      attackAt: view.attackAt,
      attackStyle: view.attackStyle,
      hitAt: view.hitAt,
      diedAt: view.diedAt,
    });
    return moving;
  }

  /**
   * Skilling beats for sound (decision 8: synced to the animation, never to the sim's roll): a
   * pick strike when frac(t × SWING_HZ) crosses SWING_STRIKE_U, a hammer blow at HAMMER_STRIKE_U,
   * a gesture beat at the top of the arm's rise; and the gesture loop starting and stopping.
   */
  private workBeats(work: Work | null, now: number): void {
    const loopSkill = work?.anim === 'gesture' ? work.skillId : null;
    if (loopSkill !== this.loopSkill) {
      this.loopSkill = loopSkill;
      emitAnim({ kind: 'workLoop', skillId: loopSkill });
    }
    const t1 = now / 1000;
    const t0 = this.workT;
    this.workT = work ? t1 : null;
    if (!work || t0 === null || t1 - t0 > WORK_BEAT_MAX_GAP_S) return;
    const beat =
      work.anim === 'swing'
        ? crossed(t0, t1, SWING_HZ, SWING_STRIKE_U)
        : work.anim === 'hammer'
          ? crossed(t0, t1, HAMMER_HZ, HAMMER_STRIKE_U)
          : work.anim === 'gesture'
            ? crossed(t0, t1, GESTURE_HZ, GESTURE_BEAT_U)
            : false;
    if (!beat || work.anim === 'type') return;
    const { x, z } = this.player.root.position;
    emitAnim({ kind: 'workStrike', anim: work.anim, skillId: work.skillId, x, z });
  }

  /** What skilling loop the player is in, the tool it shows, and its skill. */
  private workOf(state: GameState, now: number): Work | null {
    const p = state.player;
    if (this.workBurst && now < this.workBurst.until && p.path.length === 0) return this.workBurst;
    const a = p.action;
    if (!a || a.action === 'Attack' || a.nextAttemptTick === null || p.path.length > 0) return null;
    const obj = state.zone.objects.find((o) => o.id === a.targetId);
    const def = obj && this.content.objects.get(obj.defId);
    if (!def) return null;
    if (def.role === 'station')
      return { anim: 'gesture', tool: null, skillId: def.skill ?? 'spin' };
    const node = this.content.gatherByObject.get(def.id);
    if (!node) return null;
    const tool = this.toolFor(p, node.skillId);
    return { anim: node.skillId === 'mining' ? 'swing' : 'gesture', tool, skillId: node.skillId };
  }

  private toolFor(p: PlayerState, skillId: string): string | null {
    const level = levelForXp(p.skills[skillId] ?? 0);
    return bestTool(p.inventory, this.content, skillId, level)?.id ?? null;
  }

  private createActor(modelId: string, dressKey = ''): ActorView {
    const root = new THREE.Group();
    const view: ActorView = {
      root,
      actor: this.assets.actor(modelId, dressFor(dressKey.split('|'))),
      modelId,
      dressKey,
      facing: 0,
      phase: 0,
      attackAt: -Infinity,
      attackStyle: 'melee',
      hitAt: -Infinity,
      diedAt: -Infinity,
      hpBar: new HpBar(),
      glide: new Glide(),
    };
    root.add(view.actor.root, view.hpBar.sprite);
    view.hpBar.sprite.position.y = view.actor.height + 0.25;
    this.scene.add(root);
    return view;
  }

  /** Rebuilds the player's model after armor changes. */
  private redress(view: ActorView, dressKey: string): void {
    const old = view.actor;
    view.root.remove(old.root);
    releaseObject(old.root);
    view.actor = this.assets.actor(view.modelId, dressFor(dressKey.split('|')));
    view.actor.gaitBlend = old.gaitBlend;
    view.actor.runBlend = old.runBlend;
    view.actor.settleBlend = old.settleBlend;
    view.actor.supportFoot = old.supportFoot;
    view.dressKey = dressKey;
    view.root.add(view.actor.root);
    view.hpBar.sprite.position.y = view.actor.height + 0.25;
  }
}

/** Worn head, body and legs items, which change how the player is built. */
export function dressKeyOf(p: PlayerState): string {
  return [p.equipment.head, p.equipment.body, p.equipment.legs]
    .map((s) => s?.itemId ?? '')
    .join('|');
}

/** How an actor's feet meet the ground, for footfall beats. */
function footMotion(actor: ActorModel): FootMotion {
  return actor.joints ? 'legs' : actor.motion;
}

function idleInput(now: number, dt: number) {
  return {
    now,
    dt,
    moving: false,
    running: false,
    phase: 0,
    combat: false,
    work: null,
    attackAt: -Infinity,
    attackStyle: 'melee' as const,
    hitAt: -Infinity,
    diedAt: -Infinity,
  };
}

/** Turns toward `angle`; returns how far off it still is (radians). */
function turnToward(view: ActorView, angle: number, dt: number): number {
  let diff = angle - view.facing;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  const step =
    view.actor.playerLocomotion && Math.abs(diff) > 0.005
      ? Math.min(PLAYER_TURN_SPEED * dt, Math.abs(diff) * (1 - Math.exp(-16 * dt)))
      : RENDER.turnSpeed * dt;
  view.facing += Math.abs(diff) <= step ? diff : Math.sign(diff) * step;
  view.root.rotation.y = view.facing;
  return Math.max(0, Math.abs(diff) - step);
}
