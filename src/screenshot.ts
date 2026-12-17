import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { itemById } from './data/items';
import {
  createCreatureModel,
  createDeadTree,
  createDestructible,
  createElderroot,
  createEquipmentModel,
  createHero,
  createRock,
  createStonePillar,
  createTorch,
  updateDestructibleShards,
  type DestructibleKind,
} from './models';

// Screenshot harness: frames the hero large for concept-approval shots.
// Usage: screenshot.html?view=front|three-quarter|back|endgame|destructibles|boss-arena
// Same lighting rig as the game engine (cool moon key, warm torch side
// accent, green rim) so approval shots match in-game rendering.

const params = new URLSearchParams(window.location.search);
const view = params.get('view') ?? 'front';
const isEndgame = view === 'endgame';

const container = document.getElementById('stage') as HTMLElement;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(1);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.28;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const fogColor = isEndgame ? 0x101114 : 0x141c14;
scene.fog = new THREE.Fog(fogColor, 7, 20);
scene.background = new THREE.Color(fogColor);
const environmentGenerator = new THREE.PMREMGenerator(renderer);
scene.environment = environmentGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.26;

const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.1, 60);

scene.add(new THREE.HemisphereLight(isEndgame ? 0x4a4f58 : 0x5d6f5a, 0x12180f, 0.62));

const moonlight = new THREE.DirectionalLight(0xaec6e8, 3.1);
moonlight.position.set(4.5, 8, 5.5);
moonlight.castShadow = true;
moonlight.shadow.mapSize.set(2048, 2048);
moonlight.shadow.camera.left = -4;
moonlight.shadow.camera.right = 4;
moonlight.shadow.camera.top = 5;
moonlight.shadow.camera.bottom = -2;
scene.add(moonlight);
scene.add(moonlight.target);

const torchLight = new THREE.PointLight(0xff9a3c, 9, 10, 1.9);
torchLight.position.set(2.4, 2.1, 1.4);
scene.add(torchLight);

const rimLight = new THREE.DirectionalLight(0x7d99a8, 2.0);
rimLight.position.set(-6, 4.5, -7);
scene.add(rimLight);
scene.add(rimLight.target);

// Ground + sparse set dressing in fog.
const ground = new THREE.Mesh(
  new THREE.CircleGeometry(16, 36),
  new THREE.MeshStandardMaterial({
    color: isEndgame ? 0x2c2e33 : 0x24301f,
    flatShading: true,
    roughness: 1,
  }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const treePositions: Array<[number, number, number]> = [
  [-4.5, -5, 0.4],
  [3.8, -6, 1.8],
  [-6.5, -2, 2.6],
  [6.8, -3, 1.1],
  [0.5, -8, 2.2],
];
treePositions.forEach(([treeX, treeZ, treeRotation]) => {
  const tree = createDeadTree();
  tree.position.set(treeX, 0, treeZ);
  tree.rotation.y = treeRotation;
  scene.add(tree);
});
[[-2.2, -1.6], [2.6, -0.8], [-3.4, 0.6]].forEach(([rockX, rockZ]) => {
  const rock = createRock();
  rock.position.set(rockX, 0, rockZ);
  scene.add(rock);
});
const torch = createTorch();
torch.position.set(2.7, 0, -1.4);
scene.add(torch);

const hero = createHero();
scene.add(hero.group);

function equip(itemId: string): void {
  const item = itemById(itemId);
  if (!item) {
    return;
  }
  const model = createEquipmentModel(item.modelKey);
  if (model) {
    hero.equip(item.slot, model);
  }
}

if (isEndgame) {
  equip('katana-ember');
  equip('shield-tower');
  equip('armor-plate');
  equip('helmet-horned');
  equip('cape-tattered');
} else {
  equip('katana-plain');
  equip('shield-battered');
  equip('armor-ronin-worn');
  equip('cape-tattered');
}

// Settle into the idle hero pose, or step into an action pose.
// Cape views run longer so the verlet cloth settles into its drape.
const settleSteps = view.startsWith('cape-') ? 110 : 30;
for (let stepIndex = 0; stepIndex < settleSteps; stepIndex += 1) {
  hero.update(1 / 60);
}
if (view === 'run' || view === 'cape-run') {
  hero.setMoving(true, true);
  for (let stepIndex = 0; stepIndex < 70; stepIndex += 1) {
    hero.update(1 / 60);
  }
} else if (view === 'cape-turn') {
  hero.setMoving(true, false);
  for (let stepIndex = 0; stepIndex < 55; stepIndex += 1) {
    hero.group.rotation.y += 0.035;
    hero.update(1 / 60);
  }
 } else if (
  view === 'deflect' || view === 'block' || view === 'dodge' ||
  view.startsWith('combo-') || view.startsWith('strip-')
) {
  const frame = Number(params.get('frame') ?? '0');
  if (view === 'deflect') {
    hero.playDeflect(3);
    for (let stepIndex = 0; stepIndex < 7; stepIndex += 1) hero.update(1 / 60);
    // Spark burst + ring at blade contact, like combat applyHeroHit.
    const sparkGeometry = new THREE.BufferGeometry();
    const sparkPositions = new Float32Array(90 * 3);
    let seed = 7;
    const seeded = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let sparkIndex = 0; sparkIndex < 90; sparkIndex += 1) {
      const angle = seeded() * Math.PI * 2;
      const radius = 0.25 + seeded() * 1.15;
      sparkPositions[sparkIndex * 3] = Math.cos(angle) * radius + 0.35;
      sparkPositions[sparkIndex * 3 + 1] = 1.35 + (seeded() - 0.5) * 1.5;
      sparkPositions[sparkIndex * 3 + 2] = Math.sin(angle) * radius * 0.6 + 0.45;
    }
    sparkGeometry.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
    const sparks = new THREE.Points(
      sparkGeometry,
      new THREE.PointsMaterial({ color: 0xffd76a, size: 0.075, transparent: true, opacity: 0.98 }),
    );
    scene.add(sparks);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.8, 0.028, 6, 40),
      new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.55 }),
    );
    ring.position.set(0.35, 1.35, 0.45);
    ring.rotation.x = Math.PI / 2.6;
    scene.add(ring);
    const flash = new THREE.PointLight(0xffd76a, 7, 6, 1.8);
    flash.position.set(0.4, 1.5, 0.8);
    scene.add(flash);
  } else if (view === 'block') {
    hero.setBlocking(true);
    for (let stepIndex = 0; stepIndex < 24; stepIndex += 1) hero.update(1 / 60);
  } else if (view === 'dodge') {
    hero.playDodge();
    for (let stepIndex = 0; stepIndex < 10; stepIndex += 1) hero.update(1 / 60);
  } else if (view.startsWith('combo-')) {
    const animByView: Record<string, Parameters<typeof hero.playComboMove>[0]> = {
      'combo-launcher': 'rising-launcher',
      'combo-sweep': 'sweep-knockdown',
      'combo-spin': 'spin-slash',
      'combo-thrust': 'piercing-thrust',
      'combo-crush': 'ember-executioner',
    };
    const trailByView: Record<string, number> = {
      'combo-launcher': 0xffb84d, 'combo-sweep': 0xc9a86a,
      'combo-spin': 0x7ae0a8, 'combo-thrust': 0xe8f4ff, 'combo-crush': 0xff5a26,
    };
    hero.playComboMove(animByView[view] ?? 'diag-cut', trailByView[view] ?? 0xdfe8dd);
    for (let stepIndex = 0; stepIndex < 17; stepIndex += 1) hero.update(1 / 60);
  } else {
    // Frame strips: idle/walk/run at phase offsets via ?frame=N.
    if (view === 'strip-walk') hero.setMoving(true, false);
    if (view === 'strip-run') hero.setMoving(true, true, true);
    const steps = view === 'strip-idle' ? 40 + frame * 55 : 45 + frame * 9;
    for (let stepIndex = 0; stepIndex < steps; stepIndex += 1) hero.update(1 / 60);
  }
} else if (view === 'whirlwind' || view === 'slam' || view === 'combo') {
  hero.playSkill(view === 'slam' ? 'ember-slam' : view === 'combo' ? 'slash-combo' : 'whirlwind');
  const poseSteps = view === 'slam' ? 47 : view === 'combo' ? 44 : 34;
  for (let stepIndex = 0; stepIndex < poseSteps; stepIndex += 1) {
    hero.update(1 / 60);
  }
}

if (view === 'destructibles') {
  const kinds: DestructibleKind[] = ['barrel', 'crate', 'pot', 'shrine-lantern'];
  kinds.forEach((kind, kindIndex) => {
    const prop = createDestructible(kind);
    prop.group.position.set(-2.4 + kindIndex * 1.55, 0, -1.1);
    prop.group.rotation.y = kindIndex * 0.5;
    scene.add(prop.group);
    if (kind === 'barrel' || kind === 'pot') {
      // Mid-break: shards bursting, deterministic seed for the shot.
      let seed = 42 + kindIndex;
      const seededRandom = (): number => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return seed / 2147483648;
      };
      prop.breakProp(seededRandom);
      for (let stepIndex = 0; stepIndex < 16; stepIndex += 1) {
        updateDestructibleShards(prop, 1 / 60, stepIndex / 60);
      }
    }
  });
  hero.group.position.set(2.5, 0, 1.1);
} else if (view === 'boss-arena') {
  const elderroot = createElderroot();
  elderroot.position.set(0, 0, -2.6);
  elderroot.scale.setScalar(1.15);
  scene.add(elderroot);
  // Arena ring: pillars, torches, destructibles to smash mid-fight.
  [[-4.2, -1], [4.2, -1], [-3.6, 2.4], [3.6, 2.4]].forEach(([pillarX, pillarZ]) => {
    const pillar = createStonePillar();
    pillar.position.set(pillarX, 0, pillarZ);
    scene.add(pillar);
  });
  [[-2.6, 0.6], [2.6, 0.6]].forEach(([torchX, torchZ]) => {
    const arenaTorch = createTorch();
    arenaTorch.position.set(torchX, 0, torchZ);
    scene.add(arenaTorch);
  });
  const arenaKinds: DestructibleKind[] = ['barrel', 'pot', 'crate', 'shrine-lantern'];
  arenaKinds.forEach((kind, kindIndex) => {
    const prop = createDestructible(kind);
    prop.group.position.set(-3 + kindIndex * 2, 0, 1.9 - (kindIndex % 2) * 0.7);
    scene.add(prop.group);
  });
  hero.group.position.set(0, 0, 2.9);
}

// Combat views: enemy pack + boss arenas with telegraph rings, posed
// like the in-game Diablo camera so silhouettes can be judged.
const BOSS_VIEWS: Record<string, { modelKey: string; scale: number }> = {
  'boss-kiba': { modelKey: 'boss-kiba', scale: 1.5 },
  'boss-goro': { modelKey: 'boss-goro', scale: 1.35 },
  'boss-daigo': { modelKey: 'boss-daigo', scale: 1.15 },
  'boss-hina': { modelKey: 'boss-hina', scale: 1.1 },
  'boss-gantetsu': { modelKey: 'boss-gantetsu', scale: 1.7 },
  'boss-close-kiba': { modelKey: 'boss-kiba', scale: 1.5 },
  'boss-close-goro': { modelKey: 'boss-goro', scale: 1.35 },
  'boss-close-daigo': { modelKey: 'boss-daigo', scale: 1.15 },
  'boss-close-hina': { modelKey: 'boss-hina', scale: 1.1 },
  'boss-close-gantetsu': { modelKey: 'boss-gantetsu', scale: 1.7 },
  'boss-close-elderroot': { modelKey: 'boss-elderroot', scale: 1.15 },
  'detail2-kiba': { modelKey: 'boss-kiba', scale: 1.5 },
  'detail2-goro': { modelKey: 'boss-goro', scale: 1.35 },
  'detail2-daigo': { modelKey: 'boss-daigo', scale: 1.15 },
  'detail2-hina': { modelKey: 'boss-hina', scale: 1.1 },
  'detail2-gantetsu': { modelKey: 'boss-gantetsu', scale: 1.7 },
  'detail2-elderroot': { modelKey: 'boss-elderroot', scale: 1.0 },
};

function telegraphRing(radiusMeters: number, x: number, z: number): void {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(radiusMeters * 0.82, radiusMeters, 28),
    new THREE.MeshBasicMaterial({
      color: 0xc0392b,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(x, 0.04, z);
  scene.add(ring);
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(radiusMeters, 24),
    new THREE.MeshBasicMaterial({
      color: 0xc0392b,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.set(x, 0.03, z);
  scene.add(disc);
}

if (view === 'enemies') {
  const pack: Array<[string, number, number, number]> = [
    ['enemy-wolf', -2.2, -1.8, 0.5],
    ['enemy-wolf', 2.4, -2.4, -0.6],
    ['enemy-oni-imp', 0.2, -3.4, 0.1],
    ['enemy-bandit', -3.4, -3.2, 0.8],
    ['enemy-ghoul', 3.6, -1.2, -0.9],
    ['enemy-wolf', -1.2, -4.6, 0.2],
  ];
  pack.forEach(([modelKey, positionX, positionZ, rotationY]) => {
    const creature = createCreatureModel(modelKey);
    creature.group.position.set(positionX, 0, positionZ);
    creature.group.rotation.y = rotationY + Math.PI;
    scene.add(creature.group);
  });
  telegraphRing(1.7, 0.2, -1.6);
  hero.group.position.set(0, 0, 2.6);
} else if (BOSS_VIEWS[view]) {
  const bossView = BOSS_VIEWS[view];
  const boss = createCreatureModel(bossView.modelKey);
  boss.group.position.set(0, 0, -2.8);
  boss.group.rotation.y = 0.15;
  boss.group.scale.setScalar(bossView.scale);
  scene.add(boss.group);
  if (!view.startsWith('detail2-')) {
    telegraphRing(1.9, 0, -0.9);
  }
  [[-4.2, -1], [4.2, -1]].forEach(([pillarX, pillarZ]) => {
    const pillar = createStonePillar();
    pillar.position.set(pillarX, 0, pillarZ);
    scene.add(pillar);
  });
  hero.group.position.set(0.6, 0, 2.7);
  if (view.startsWith('detail2-')) {
    hero.group.visible = false;
    boss.group.position.set(0, 0, -1.6);
    boss.group.rotation.y = view === 'detail2-kiba' ? 0.55 : 0.3;
  }
}

const cameraViews: Record<string, { position: [number, number, number]; heroRotationY: number }> = {
  front: { position: [0.3, 1.28, 4.05], heroRotationY: -0.08 },
  'three-quarter': { position: [2.65, 1.42, 3.2], heroRotationY: -0.25 },
  back: { position: [-2.5, 1.45, -3.4], heroRotationY: 0.2 },
  'cape-back': { position: [-1.7, 1.5, -3.9], heroRotationY: 0.15 },
  'cape-three-quarter': { position: [2.9, 1.5, -2.7], heroRotationY: -0.2 },
  'cape-run': { position: [3.1, 1.45, -2.9], heroRotationY: 0.55 },
  'cape-turn': { position: [-3.0, 1.5, -2.6], heroRotationY: 0 },
  endgame: { position: [2.55, 1.38, 3.35], heroRotationY: -0.2 },
  run: { position: [3.4, 1.35, 2.6], heroRotationY: 0.5 },
  whirlwind: { position: [2.7, 1.5, 3.4], heroRotationY: -0.2 },
  slam: { position: [2.7, 1.35, 3.5], heroRotationY: -0.2 },
  combo: { position: [2.7, 1.4, 3.4], heroRotationY: -0.2 },
  destructibles: { position: [-0.4, 3.8, 7.8], heroRotationY: 2.9 },
  'boss-arena': { position: [5.2, 5.4, 7.4], heroRotationY: Math.PI },
  enemies: { position: [5.8, 6.4, 8.6], heroRotationY: Math.PI },
  'boss-kiba': { position: [5.8, 6.4, 8.6], heroRotationY: Math.PI },
  'boss-goro': { position: [5.8, 6.4, 8.6], heroRotationY: Math.PI },
  'boss-daigo': { position: [5.8, 6.4, 8.6], heroRotationY: Math.PI },
  'boss-hina': { position: [5.8, 6.4, 8.6], heroRotationY: Math.PI },
  'boss-gantetsu': { position: [5.8, 6.4, 8.6], heroRotationY: Math.PI },
  'hero-close': { position: [0.85, 1.95, 2.1], heroRotationY: -0.12 },
  'boss-close-kiba': { position: [2.2, 2.0, 1.6], heroRotationY: Math.PI },
  'boss-close-goro': { position: [2.2, 2.2, 1.8], heroRotationY: Math.PI },
  'boss-close-daigo': { position: [1.9, 2.0, 1.4], heroRotationY: Math.PI },
  'boss-close-hina': { position: [2.0, 2.2, 1.6], heroRotationY: Math.PI },
  'boss-close-gantetsu': { position: [2.4, 2.4, 2.0], heroRotationY: Math.PI },
  'boss-close-elderroot': { position: [2.6, 2.6, 2.2], heroRotationY: Math.PI },
  'detail2-hero-front': { position: [0.25, 1.35, 3.6], heroRotationY: -0.05 },
  'detail2-hero-three-quarter': { position: [2.4, 1.5, 2.9], heroRotationY: -0.3 },
  'detail2-hero-face': { position: [0.55, 1.95, 1.35], heroRotationY: -0.18 },
  'detail2-kiba': { position: [2.6, 1.8, 2.6], heroRotationY: Math.PI },
  'detail2-goro': { position: [2.7, 2.3, 3.1], heroRotationY: Math.PI },
  'detail2-daigo': { position: [2.2, 2.0, 2.7], heroRotationY: Math.PI },
  'detail2-hina': { position: [2.4, 2.2, 2.9], heroRotationY: Math.PI },
  'detail2-gantetsu': { position: [3.4, 2.8, 3.8], heroRotationY: Math.PI },
  'detail2-elderroot': { position: [3.8, 2.9, 4.4], heroRotationY: Math.PI },
};
const actionViews = ['deflect', 'block', 'dodge'];
const cameraView =
  cameraViews[view] ??
  (actionViews.includes(view) || view.startsWith('combo-') || view.startsWith('strip-')
    ? cameraViews['three-quarter']
    : cameraViews.front);
hero.group.rotation.y = cameraView.heroRotationY;
camera.position.set(...cameraView.position);
if (view.startsWith('detail2-') && view !== 'detail2-hero-front' && view !== 'detail2-hero-three-quarter' && view !== 'detail2-hero-face') {
  camera.lookAt(0, view === 'detail2-elderroot' ? 1.9 : 1.25, -1.6);
} else if (view === 'detail2-hero-face') {
  camera.lookAt(0, 1.78, 0);
} else if (view.startsWith('boss-close-')) {
  camera.lookAt(0, 1.15, -2.8);
} else if (view === 'hero-close') {
  camera.lookAt(0, 1.45, 0);
} else if (view === 'boss-arena' || view === 'enemies' || BOSS_VIEWS[view]) {
  camera.lookAt(0, 1.1, -0.4);
} else if (view === 'destructibles') {
  camera.lookAt(0, 0.55, -0.5);
} else {
  camera.lookAt(0, 1.08, 0);
}
moonlight.target.position.set(0, 1, 0);
rimLight.target.position.set(0, 1.2, 0);

renderer.render(scene, camera);
document.title = `hero-${view}-ready`;
