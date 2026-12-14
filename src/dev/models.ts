/**
 * Dev-only model line-up (`/models.html`): manifest models on tile ground, built by the game's own
 * AssetLoader, so each looks as it does in play (flat shading, scale, painted sign labels, idle
 * loops, rigged characters standing in their idle pose).
 * `?ids=a,b,c` picks the models (default: every id with a GLB); `?row=6` models per row;
 * `?view=front|high` sets the camera; `?t=seconds` advances idle loops that far (from their random start) and freezes them.
 */
import * as THREE from 'three';
import manifest from '../config/assets.manifest.json';
import { AssetLoader } from '../render/loader';
import { poseActor, type AnimInput } from '../render/animate';
import type { ActorModel } from '../render/actors';
import { tickIdle } from '../render/idle';

const params = new URLSearchParams(location.search);
const ids =
  params
    .get('ids')
    ?.split(',')
    .filter(Boolean) ??
  Object.entries(manifest as Record<string, { path?: string }>)
    .filter(([, e]) => e.path)
    .map(([id]) => id);
const perRow = Number(params.get('row') ?? 6);
const view = params.get('view') ?? 'high';
const frozenAt = params.has('t') ? Number(params.get('t')) : null;

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(devicePixelRatio);
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#8fb3c9');
scene.add(new THREE.HemisphereLight('#ffffff', '#556644', 1.6));
const sun = new THREE.DirectionalLight('#ffffff', 1.6);
sun.position.set(3, 6, 4);
scene.add(sun);
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);

const assets = AssetLoader.create();
await assets.ensure(ids);

interface Item {
  id: string;
  root: THREE.Object3D;
  actor: ActorModel | null;
  width: number;
}

const items: Item[] = ids.map((id) => {
  const entry = assets.entry(id);
  const character = entry.placeholder === 'humanoid' || entry.placeholder === 'sproto';
  const actor = character ? assets.actor(id) : null;
  const root = actor ? actor.root : assets.create(id);
  const box = new THREE.Box3().setFromObject(root);
  return { id, root, actor, width: Math.max(1, box.max.x - box.min.x) };
});

function label(text: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 40;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 0, 256, 40);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 22px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(text, 128, 28, 248);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c) }));
  s.scale.set(1.6, 0.25, 1);
  return s;
}

// Rows of models, each on its own patch of checkered tiles, left to right.
const GAP = 0.8;
let z = 0;
let maxX = 0;
for (let r = 0; r * perRow < items.length; r++) {
  const row = items.slice(r * perRow, (r + 1) * perRow);
  let x = 0;
  for (const it of row) {
    const cx = x + it.width / 2;
    it.root.position.set(cx, 0, z);
    scene.add(it.root);
    const tiles = Math.ceil(it.width);
    for (let i = 0; i < tiles; i++)
      for (let j = -1; j <= 1; j++) {
        const tile = new THREE.Mesh(
          new THREE.BoxGeometry(0.98, 0.02, 0.98),
          new THREE.MeshLambertMaterial({ color: (i + j) % 2 ? '#6f8f4a' : '#5d7a3c' }),
        );
        tile.position.set(cx - tiles / 2 + i + 0.5, -0.01, z + j);
        scene.add(tile);
      }
    const tag = label(it.id);
    tag.position.set(cx, 0.15, z + 1.4);
    scene.add(tag);
    x += it.width + GAP;
  }
  maxX = Math.max(maxX, x - GAP);
  z += 4.2;
}

const centre = new THREE.Vector3(maxX / 2, 0.8, (z - 4.2) / 2);
function frame(): void {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  const span = Math.max((maxX + 2) / camera.aspect, z - 1.2);
  const dist = span / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  const dir = view === 'front' ? new THREE.Vector3(0, 0.25, 1) : new THREE.Vector3(0, 0.9, 1);
  camera.position.copy(centre).addScaledVector(dir.normalize(), dist);
  camera.lookAt(centre);
  camera.updateProjectionMatrix();
}
addEventListener('resize', frame);
frame();

const idle = (now: number, dt: number): AnimInput => ({
  now,
  dt,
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

let last = performance.now();
if (frozenAt !== null) for (const it of items) tickIdle(it.root, frozenAt);
function loop(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  for (const it of items) {
    if (it.actor) poseActor(it.actor, idle(now, dt));
    else if (frozenAt === null) tickIdle(it.root, dt);
  }
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
(window as unknown as { modelsReady: boolean }).modelsReady = true;
