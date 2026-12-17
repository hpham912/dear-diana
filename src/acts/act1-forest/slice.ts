import * as THREE from 'three';
import {
  createDeadTree,
  createFenceSegment,
  createForge,
  createMarketStall,
  createNpcFigure,
  createOldBridge,
  createPineTree,
  createRock,
  createStoneLantern,
  createStonePillar,
  createBrokenPillar,
  createTorch,
  createToriiGate,
  createVillageHouse,
  createBackdrop,
  createBannerPole,
  createBambooGrove,
  createCobbleSurface,
  createCrow,
  createDetailedPine,
  createFallenLog,
  createFernPatch,
  createGrassField,
  createHandCart,
  createLightPool,
  createMossBoulder,
  createMushroomClusters,
  createPebbleScatter,
  createReedBeds,
  createRockScatter,
  createSackPile,
  createShrineStones,
  createSkyDome,
  createStoneWell,
  createWoodPile,
  seededRng,
  material,
  type DestructibleKind,
  type NpcFigureOptions,
} from '../../models';

// Act 1 playable slice: Emberfall Village -> Old Bridge -> Kiba.
// One connected northbound route in a single world (no zone loads):
// village hub at +Z, wolf packs on the path, bridge over the river,
// Kiba's arena at -Z. Layout data lives here so the engine (spawns,
// colliders, triggers, objectives) and the builder (geometry) read
// the same numbers. Enemy/boss/NPC/quest definitions stay in
// src/data/* — this file only places them.

export const SLICE_BOUNDS = { minX: -11, maxX: 11, minZ: -32.5, maxZ: 25 };
export const SLICE_SPAWN = { x: 0.8, z: 20.2 }; // within talk range of Elder Matsu
export const SLICE_BRIDGE_SPAWN = { x: 0, z: -6.6 };
export const SLICE_ARENA_SPAWN = { x: 0, z: -18.6 };
export const KIBA_SPAWN = { x: 0, z: -24 };
export const KIBA_TRIGGER_Z = -17.2; // past the torii so it never hides the hero
export const KIBA_ARENA_GATE_Z = -14.2;
export const VILLAGE_GATE_Z = 10;
export const RIVER_BAND = { minZ: -12.6, maxZ: -7.4 };
export const BRIDGE_HALF_WIDTH = 2.1;

export type SliceStage = 'village' | 'bridge' | 'kiba' | 'complete';

// Objective stage from hero position + story flags (pure, tested).
export function sliceStageForState(state: {
  heroZ: number;
  kibaSpawned: boolean;
  kibaDefeated: boolean;
}): SliceStage {
  if (state.kibaDefeated) {
    return 'complete';
  }
  if (state.kibaSpawned || state.heroZ < RIVER_BAND.minZ) {
    return 'kiba';
  }
  if (state.heroZ < VILLAGE_GATE_Z) {
    return 'bridge';
  }
  return 'village';
}

export interface SliceCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function colliderAt(centerX: number, centerZ: number, width: number, depth: number): SliceCollider {
  return {
    minX: centerX - width / 2,
    maxX: centerX + width / 2,
    minZ: centerZ - depth / 2,
    maxZ: centerZ + depth / 2,
  };
}

// Push a circle (hero) out of axis-aligned colliders. Pure + tested;
// the engine calls it after movement/knockback/dash each frame.
export function resolveCircleColliders(
  positionX: number,
  positionZ: number,
  radiusMeters: number,
  colliders: SliceCollider[],
): { x: number; z: number } {
  let resolvedX = positionX;
  let resolvedZ = positionZ;
  colliders.forEach((collider) => {
    const nearestX = Math.max(collider.minX, Math.min(resolvedX, collider.maxX));
    const nearestZ = Math.max(collider.minZ, Math.min(resolvedZ, collider.maxZ));
    const offsetX = resolvedX - nearestX;
    const offsetZ = resolvedZ - nearestZ;
    const distanceSquared = offsetX * offsetX + offsetZ * offsetZ;
    if (distanceSquared >= radiusMeters * radiusMeters) {
      return;
    }
    if (distanceSquared > 0.000001) {
      const distance = Math.sqrt(distanceSquared);
      resolvedX = nearestX + (offsetX / distance) * radiusMeters;
      resolvedZ = nearestZ + (offsetZ / distance) * radiusMeters;
      return;
    }
    // Center inside the box: exit along the shallowest side.
    const exitDistances = [
      { axis: 'x' as const, value: collider.minX - radiusMeters, depth: resolvedX - collider.minX },
      { axis: 'x' as const, value: collider.maxX + radiusMeters, depth: collider.maxX - resolvedX },
      { axis: 'z' as const, value: collider.minZ - radiusMeters, depth: resolvedZ - collider.minZ },
      { axis: 'z' as const, value: collider.maxZ + radiusMeters, depth: collider.maxZ - resolvedZ },
    ].sort((first, second) => first.depth - second.depth);
    const shallowest = exitDistances[0];
    if (shallowest.axis === 'x') {
      resolvedX = shallowest.value;
    } else {
      resolvedZ = shallowest.value;
    }
  });
  return { x: resolvedX, z: resolvedZ };
}

// --- NPC placements (ids/names/services from data/towns.ts) ---

export type SliceNpcKind = 'elder' | 'vendor' | 'quest' | 'flavor';

export interface SliceNpcPlacement {
  npcId: string;
  kind: SliceNpcKind;
  x: number;
  z: number;
  facingRadians: number;
  figure: NpcFigureOptions;
  lines: string[];
  linesAfter: string[];
}

export const SLICE_NPCS: SliceNpcPlacement[] = [
  {
    npcId: 'elder-matsu',
    kind: 'elder',
    x: 1.9,
    z: 17.6,
    facingRadians: Math.PI + 0.4,
    figure: { robePalette: 'clothGreenDark', accentPalette: 'goldDull', hatStyle: 'none', staff: true, scaleFactor: 0.96 },
    lines: [
      'Renjiro. The army\'s best blade, come home to a cold hearth. I am sorry, boy. Your wife breathes, but she does not wake — whatever took Diana left her spirit on the other side of the Gate.',
      'Diana vanished three nights ago. No kidnapper was seen — only wolf tracks that walk like men, and every lantern on the bridge road gone dark.',
      'Clear the Old Bridge first. If the village cannot trade, it starves before winter — and whatever took her crossed that bridge. Take the north road through the torii.',
    ],
    linesAfter: [
      'The bridge road, Renjiro. North through the torii. And come back to me when you are hurt — I will not lose you too.',
    ],
  },
  {
    npcId: 'merchant-toma',
    kind: 'vendor',
    x: -3.4,
    z: 13.6,
    facingRadians: 0.5,
    figure: { robePalette: 'leatherBrown', accentPalette: 'emerald', hatStyle: 'straw' },
    lines: [
      'Road prices, friend. Road prices. Wolves on the bridge have made everything I carry worth double — but for you, Renjiro, merely expensive.',
    ],
    linesAfter: ['Still alive? Good. Spend it before the wolves do.'],
  },
  {
    npcId: 'blacksmith-genji',
    kind: 'quest',
    x: 4.6,
    z: 13.2,
    facingRadians: -0.6,
    figure: { robePalette: 'clothDark', accentPalette: 'bloodRed', hatStyle: 'topknot', apron: true, scaleFactor: 1.04 },
    lines: [
      'Steel remembers. So do I. I shod horses for your unit, Captain — half the valley\'s veterans still tell stories of you. Your katana edge is chipped, but it will hold.',
      'My apprentice Tetsu ran off to forge for Daigo\'s deserters — for pay, the fool. If your road takes you past their camp, find out if he chose it... or if they chose for him.',
    ],
    linesAfter: ['Find Tetsu. Bring him home, or bring me his answer. Either way, I need to know.'],
  },
  {
    npcId: 'shrine-keeper-aoi',
    kind: 'flavor',
    x: -4.8,
    z: 19.8,
    facingRadians: 0.9,
    figure: { robePalette: 'plaster', accentPalette: 'bloodRed', hatStyle: 'bun' },
    lines: [
      'The lanterns lean toward her, Renjiro. Wherever Diana is, the dead are listening to her. She is alive. And your wife watches from beyond the Gate — I hear her in the shrine bells, some nights.',
      'When you are ready to reshape yourself, the shrine will respec your attributes. Not today. Today you walk north.',
    ],
    linesAfter: ['The lanterns still lean north. So should you.'],
  },
  {
    npcId: 'innkeeper-sayo',
    kind: 'flavor',
    x: 5.6,
    z: 20.6,
    facingRadians: Math.PI - 0.5,
    figure: { robePalette: 'capeRedDark', accentPalette: 'goldDull', hatStyle: 'bun' },
    lines: [
      'Scratching again last night. Under the inn floor. Diana used to talk to whatever is down there — she said it was lonely.',
      'Old soldiers passing through still ask after you, Renjiro — the best warrior of the force, hiding in a mountain village. Your room is kept, Renjiro. It stays kept until you bring her back through my door.',
    ],
    linesAfter: ['Eat something before the bridge. Wolves respect a full stomach. Probably.'],
  },
];

// Enemy packs on the route (definitions in data/enemies.ts).
export const SLICE_PACKS: Array<{
  pack: Array<{ enemyId: string; count: number }>;
  centerX: number;
  centerZ: number;
}> = [
  { pack: [{ enemyId: 'gaunt-wolf', count: 3 }], centerX: 0.5, centerZ: 1.5 },
  {
    pack: [
      { enemyId: 'gaunt-wolf', count: 2 },
      { enemyId: 'oni-imp', count: 1 },
    ],
    centerX: -0.5,
    centerZ: -4.6,
  },
];

export const SLICE_DESTRUCTIBLES: Array<[DestructibleKind, number, number]> = [
  ['barrel', -5.6, 15.2],
  ['barrel', -6.1, 15.9],
  ['crate', 6.2, 15.6],
  ['pot', -2.2, 11.4],
  ['crate', 3.1, 6.5],
  ['barrel', -3.4, -2.5],
  ['pot', 2.9, -6.2],
  ['shrine-lantern', -3.2, -14.8],
  ['barrel', 5.4, -19.5],
  ['pot', -5.8, -22.5],
  ['crate', 6.1, -26.5],
];

// Houses: [x, z, rotationY, width, depth]
const HOUSES: Array<[number, number, number, number, number]> = [
  [-7.2, 17.5, Math.PI / 2, 4.4, 3.6],
  [7.4, 16.8, -Math.PI / 2, 4.2, 3.6],
  [-7.4, 22.8, Math.PI / 2, 4.6, 3.8],
  [7.6, 22.6, -Math.PI / 2, 5.0, 4.0], // inn
  [-6.8, 12.2, Math.PI / 2 - 0.25, 3.6, 3.2],
];

export const SLICE_COLLIDERS: SliceCollider[] = [
  ...HOUSES.map(([houseX, houseZ, , width]) => colliderAt(houseX, houseZ, width * 0.82, width * 0.82)),
  colliderAt(-3.4, 14.3, 2.7, 1.1), // market stall counter
  colliderAt(4.9, 12.6, 3.0, 1.6), // forge
  colliderAt(-2.6, VILLAGE_GATE_Z, 0.55, 0.55), // torii pillars
  colliderAt(2.6, VILLAGE_GATE_Z, 0.55, 0.55),
  colliderAt(-3.1, KIBA_ARENA_GATE_Z, 0.6, 0.6), // arena torii pillars
  colliderAt(3.1, KIBA_ARENA_GATE_Z, 0.6, 0.6),
  // River: only the bridge crosses.
  colliderAt(-(BRIDGE_HALF_WIDTH + 4.5), (RIVER_BAND.minZ + RIVER_BAND.maxZ) / 2, 9, RIVER_BAND.maxZ - RIVER_BAND.minZ),
  colliderAt(BRIDGE_HALF_WIDTH + 4.5, (RIVER_BAND.minZ + RIVER_BAND.maxZ) / 2, 9, RIVER_BAND.maxZ - RIVER_BAND.minZ),
  // Bridge rails.
  colliderAt(-BRIDGE_HALF_WIDTH - 0.05, -10, 0.35, 6.6),
  colliderAt(BRIDGE_HALF_WIDTH + 0.05, -10, 0.35, 6.6),
  ...SLICE_NPCS.map((npc) => colliderAt(npc.x, npc.z, 0.55, 0.55)),
];

export interface SliceHandles {
  npcGroups: Map<string, THREE.Group>;
  npcMarkers: Map<string, THREE.Mesh>;
  // Lantern/torch anchors for the atmosphere pooled lights.
  lightAnchors: Array<{ x: number; y: number; z: number; warm?: boolean }>;
  shaftAreas: Array<{ x: number; z: number }>;
}

function groundPatch(
  width: number,
  depth: number,
  paletteKey: 'dirtPath' | 'plazaStone' | 'waterDark' | 'waterPale' | 'forestGreenDark',
  positionX: number,
  positionZ: number,
  positionY = 0.02,
): THREE.Mesh {
  const patch = new THREE.Mesh(new THREE.BoxGeometry(width, 0.04, depth), material(paletteKey));
  patch.position.set(positionX, positionY, positionZ);
  patch.receiveShadow = true;
  return patch;
}

// Build all slice geometry into the world group. Returns NPC handles
// so the engine can animate/interact with them.
// Vertex-colored route ground: noise-mottled forest floor, stone
// plaza, dirt road, muddy riverbanks, dark arena earth. One mesh,
// no texture — color variation carries the detail (concept ground).
function createRouteGround(): THREE.Mesh {
  const groundWidth = 36;
  const groundDepth = 80;
  const geometry = new THREE.PlaneGeometry(groundWidth, groundDepth, 72, 160);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.getAttribute('position');
  const colors = new Float32Array(positions.count * 3);
  const rng = seededRng(20261217);
  const noiseGrid = new Map<string, number>();
  const noiseAt = (gridX: number, gridZ: number): number => {
    const key = `${gridX}:${gridZ}`;
    const cached = noiseGrid.get(key);
    if (cached !== undefined) return cached;
    const value = rng();
    noiseGrid.set(key, value);
    return value;
  };
  const smoothNoise = (worldX: number, worldZ: number, cellSize: number): number => {
    const gridX = Math.floor(worldX / cellSize);
    const gridZ = Math.floor(worldZ / cellSize);
    const fractionX = worldX / cellSize - gridX;
    const fractionZ = worldZ / cellSize - gridZ;
    const blend = (first: number, second: number, fraction: number) =>
      first + (second - first) * (fraction * fraction * (3 - 2 * fraction));
    return blend(
      blend(noiseAt(gridX, gridZ), noiseAt(gridX + 1, gridZ), fractionX),
      blend(noiseAt(gridX, gridZ + 1), noiseAt(gridX + 1, gridZ + 1), fractionX),
      fractionZ,
    );
  };
  const color = new THREE.Color();
  const forestDark = new THREE.Color(0x1c2b1e);
  const forestMid = new THREE.Color(0x2a4028);
  const mossPatch = new THREE.Color(0x3a5a30);
  const plazaTone = new THREE.Color(0x333d38);
  const dirtTone = new THREE.Color(0x3d3222);
  const mudTone = new THREE.Color(0x2c2a20);
  const arenaTone = new THREE.Color(0x1e2a20);
  for (let vertexIndex = 0; vertexIndex < positions.count; vertexIndex += 1) {
    const worldX = positions.getX(vertexIndex);
    const worldZ = positions.getZ(vertexIndex) - 4; // mesh offset below
    const mottling = smoothNoise(worldX, worldZ, 2.6) * 0.65 + smoothNoise(worldX, worldZ, 0.9) * 0.35;
    color.copy(forestDark).lerp(forestMid, mottling);
    if (mottling > 0.72) {
      color.lerp(mossPatch, (mottling - 0.72) * 2.2);
    }
    // Village plaza stone.
    if (Math.abs(worldX) < 7.6 && worldZ > 9.6 && worldZ < 25.4) {
      color.copy(plazaTone).lerp(forestDark, mottling * 0.35);
    }
    // Dirt road north + arena approach.
    const roadHalfWidth = worldZ < -13 ? 2.9 : 2.45;
    if (Math.abs(worldX) < roadHalfWidth && worldZ < 10.4 && worldZ > -17.5) {
      const edgeFade = 1 - Math.abs(worldX) / roadHalfWidth;
      color.lerp(dirtTone, 0.45 + edgeFade * 0.5);
    }
    // Muddy riverbanks.
    if (worldZ > RIVER_BAND.minZ - 1.6 && worldZ < RIVER_BAND.maxZ + 1.6) {
      color.lerp(mudTone, 0.75);
    }
    // Arena earth, darker toward the heart.
    const arenaDistance = Math.hypot(worldX, worldZ + 23.5);
    if (arenaDistance < 10.5) {
      color.lerp(arenaTone, 0.55 * (1 - arenaDistance / 10.5) + 0.25);
    }
    const shade = 0.9 + mottling * 0.2;
    colors[vertexIndex * 3] = color.r * shade;
    colors[vertexIndex * 3 + 1] = color.g * shade;
    colors[vertexIndex * 3 + 2] = color.b * shade;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const groundMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.96,
  });
  const ground = new THREE.Mesh(geometry, groundMaterial);
  ground.position.set(0, 0.012, -4);
  ground.receiveShadow = true;
  return ground;
}

export function buildAct1Slice(world: THREE.Group): SliceHandles {
  const scatterRng = seededRng(17122026);
  const lightAnchors: SliceHandles['lightAnchors'] = [];
  const shaftAreas: Array<{ x: number; z: number }> = [];
  world.add(createSkyDome());
  world.add(createBackdrop());
  world.add(createRouteGround());
  // --- Ground dressing: plaza, dirt road, river ---
  world.add(groundPatch(15, 15, 'plazaStone', 0, 17.5));
  world.add(groundPatch(4.6, 19, 'dirtPath', 0, 0.5));
  world.add(groundPatch(5.4, 4.5, 'dirtPath', 0, -15.2));
  world.add(groundPatch(23, RIVER_BAND.maxZ - RIVER_BAND.minZ, 'waterDark', 0, (RIVER_BAND.minZ + RIVER_BAND.maxZ) / 2, -0.06));
  // Pale current streaks on the black water.
  [-7.5, -4.8, 4.6, 7.8].forEach((streakX, streakIndex) => {
    world.add(groundPatch(2.6, 0.32, 'waterPale', streakX, -8.6 - streakIndex * 0.9, -0.03));
  });
  // Arena clearing disc.
  const arenaDisc = new THREE.Mesh(new THREE.CircleGeometry(9.5, 28), material('forestGreenDark'));
  arenaDisc.rotation.x = -Math.PI / 2;
  arenaDisc.position.set(0, 0.015, -23);
  arenaDisc.receiveShadow = true;
  world.add(arenaDisc);

  // --- Village buildings + services ---
  HOUSES.forEach(([houseX, houseZ, rotationY, width, depth]) => {
    const house = createVillageHouse({ widthMeters: width, depthMeters: depth });
    house.position.set(houseX, 0, houseZ);
    house.rotation.y = rotationY;
    world.add(house);
  });
  const stall = createMarketStall();
  stall.position.set(-3.4, 0, 14.3);
  stall.rotation.y = 0.35;
  world.add(stall);
  const forge = createForge();
  forge.position.set(4.9, 0, 12.6);
  forge.rotation.y = -0.5;
  world.add(forge);

  // Village torii (north gate) + arena torii (broken, darker).
  const villageTorii = createToriiGate(5.2, 3.7);
  villageTorii.position.set(0, 0, VILLAGE_GATE_Z);
  world.add(villageTorii);
  const arenaTorii = createToriiGate(6.2, 4.0);
  arenaTorii.position.set(0, 0, KIBA_ARENA_GATE_Z);
  arenaTorii.rotation.z = 0.02;
  world.add(arenaTorii);

  // Stone lanterns lining plaza + road.
  const lanternPositions: Array<[number, number]> = [
    [-2.6, 20.5], [2.6, 20.5], [-2.6, 15.5], [2.6, 15.5],
    [-2.9, 8.2], [2.9, 8.2], [-2.9, 3.5], [2.9, -1.5],
    [-2.9, -6.4], [2.9, -13.8],
  ];
  lanternPositions.forEach(([lanternX, lanternZ]) => {
    const lantern = createStoneLantern();
    lantern.position.set(lanternX, 0, lanternZ);
    world.add(lantern);
    lightAnchors.push({ x: lanternX, y: 1.25, z: lanternZ, warm: true });
  });

  // Fences along the road + village edges (visual bounds).
  const fenceRuns: Array<[number, number, number, number]> = [
    // [x, z, rotationY, length]
    [-4.6, 6, Math.PI / 2, 7], [4.6, 6, Math.PI / 2, 7],
    [-4.6, -2.5, Math.PI / 2, 6], [4.6, -2.5, Math.PI / 2, 6],
    [-7.5, 10.2, 0, 6], [7.5, 10.2, 0, 6],
  ];
  fenceRuns.forEach(([fenceX, fenceZ, rotationY, length]) => {
    const fence = createFenceSegment(length);
    fence.position.set(fenceX, 0, fenceZ);
    fence.rotation.y = rotationY;
    world.add(fence);
  });

  // Bridge over the river.
  const bridge = createOldBridge(6.6, BRIDGE_HALF_WIDTH * 2);
  bridge.position.set(0, 0, -10);
  world.add(bridge);

  // Arena ring: pillars (some broken), torches, rocks.
  const pillarPositions: Array<[number, number, boolean]> = [
    [-7.5, -18, false], [7.5, -18, true], [-8.5, -24, true],
    [8.5, -24, false], [-6.5, -30, false], [6.5, -30, true], [0, -31.5, false],
  ];
  pillarPositions.forEach(([pillarX, pillarZ, broken]) => {
    const pillar = broken ? createBrokenPillar() : createStonePillar();
    pillar.position.set(pillarX, 0, pillarZ);
    pillar.rotation.y = pillarX * 0.4;
    world.add(pillar);
  });
  [[-4.5, -16], [4.5, -16], [-6, -27], [6, -27]].forEach(([torchX, torchZ]) => {
    const torch = createTorch();
    torch.position.set(torchX, 0, torchZ);
    world.add(torch);
    const torchPool = createLightPool(0xd96a26, 2.1, 0.3);
    torchPool.position.set(torchX, 0.045, torchZ);
    world.add(torchPool);
    lightAnchors.push({ x: torchX, y: 1.5, z: torchZ, warm: true });
  });

  // Trees: pines near village, dead trees toward the arena. Dense
  // enough to close the corridor in fog, sparse enough for phones.
  const pinePositions: Array<[number, number, number]> = [
    [-9.5, 20, 1.1], [9.8, 19, 1.0], [-9.8, 13, 0.95], [9.6, 11, 1.15],
    [-7.5, 7, 1.05], [7.8, 4, 0.9], [-8.2, -3, 1.1], [8.4, -5.5, 1.0],
    [-9.5, -8, 1.0], [9.5, -11, 1.1],
  ];
  pinePositions.forEach(([treeX, treeZ, treeScale], treeIndex) => {
    const pine = createPineTree(treeScale);
    pine.position.set(treeX, 0, treeZ);
    pine.rotation.y = treeIndex * 1.37;
    world.add(pine);
  });
  const deadTreePositions: Array<[number, number, number]> = [
    [-6.2, 0.5, 0.4], [6.4, -3.8, 1.8], [-9.8, -16, 2.4], [9.8, -20, 0.8],
    [-10, -27, 1.5], [10, -30, 2.7], [-5.5, -31, 0.2], [5.8, -15.5, 1.1],
    [-11.5, 24, 0.9], [11.5, 24.5, 2.1], [0, 27.5, 1.4],
  ];
  deadTreePositions.forEach(([treeX, treeZ, rotationY]) => {
    const tree = createDeadTree();
    tree.position.set(treeX, 0, treeZ);
    tree.rotation.y = rotationY;
    tree.scale.setScalar(1.25);
    world.add(tree);
  });
  [[-5.8, 9], [5.9, 1.8], [-6.1, -6], [6.8, -21], [-7.2, -28.5]].forEach(([rockX, rockZ]) => {
    const rock = createRock();
    rock.position.set(rockX, 0, rockZ);
    rock.scale.setScalar(1.4);
    world.add(rock);
  });


  // --- Atmosphere densification (concept match): cobbles, bamboo
  // walls, vegetation scatter, clutter, crows, banners. Instanced
  // scatter with keep-outs for road/plaza/buildings/river. ---
  const onRoadOrPlaza = (pointX: number, pointZ: number): boolean =>
    (Math.abs(pointX) < 2.7 && pointZ < 10.6 && pointZ > -17.6) ||
    (Math.abs(pointX) < 5.4 && pointZ > 10 && pointZ < 25) ||
    (pointZ > RIVER_BAND.minZ - 0.4 && pointZ < RIVER_BAND.maxZ + 0.4);
  const nearHouse = (pointX: number, pointZ: number): boolean =>
    HOUSES.some(([houseX, houseZ]) => Math.abs(pointX - houseX) < 3.1 && Math.abs(pointZ - houseZ) < 3.1);
  const scatterKeepOut = (pointX: number, pointZ: number): boolean =>
    onRoadOrPlaza(pointX, pointZ) || nearHouse(pointX, pointZ);

  // Wet cobble plaza + stone road slabs (concept stone street).
  world.add(createCobbleSurface({ minX: -7.4, maxX: 7.4, minZ: 10, maxZ: 25.2 }, 0.6, scatterRng,
    (pointX, pointZ) => nearHouse(pointX, pointZ)));
  world.add(createCobbleSurface({ minX: -2.35, maxX: 2.35, minZ: -17.4, maxZ: 10.2 }, 0.68, scatterRng,
    (pointX, pointZ) => pointZ > RIVER_BAND.minZ - 0.3 && pointZ < RIVER_BAND.maxZ + 0.3));
  world.add(createCobbleSurface({ minX: -4.6, maxX: 4.6, minZ: -29, maxZ: -17.4 }, 0.95, scatterRng,
    (pointX, pointZ) => Math.hypot(pointX, pointZ + 24) < 2.6));

  // Bamboo walls flanking the north road + behind village houses.
  const bambooAreas: Array<[number, number, number, number, number]> = [
    // [minX, maxX, minZ, maxZ, stalks]
    [-10, -6.1, -7, 9.5, 95],
    [6.1, 10, -7, 9.5, 95],
    [-10.5, -8.6, 10, 25, 42],
    [8.6, 10.5, 10, 25, 42],
    [-10, -6.4, -17, -13, 34],
    [6.4, 10, -17, -13, 34],
    [-11, -8.8, -31, -18, 30],
    [8.8, 11, -31, -18, 30],
  ];
  bambooAreas.forEach(([minX, maxX, minZ, maxZ, stalkCount]) => {
    world.add(createBambooGrove({ minX, maxX, minZ, maxZ }, stalkCount, scatterRng));
  });
  shaftAreas.push({ x: -6.5, z: 4 }, { x: 6.5, z: 0 }, { x: -6.5, z: -4.5 }, { x: 6.5, z: 7 });

  // Vegetation + rock scatter over the whole route.
  const routeArea = { minX: -12.5, maxX: 12.5, minZ: -33, maxZ: 26 };
  world.add(createGrassField(routeArea, 1050, scatterRng, scatterKeepOut));
  world.add(createGrassField({ minX: -7.4, maxX: 7.4, minZ: 10, maxZ: 25 }, 130, scatterRng,
    (pointX, pointZ) => Math.abs(pointX) < 4.6 || nearHouse(pointX, pointZ)));
  world.add(createFernPatch(routeArea, 260, scatterRng, scatterKeepOut));
  world.add(createRockScatter(routeArea, 150, scatterRng, scatterKeepOut, 1.15));
  world.add(createPebbleScatter(routeArea, 520, scatterRng,
    (pointX, pointZ) => pointZ > RIVER_BAND.minZ && pointZ < RIVER_BAND.maxZ));
  world.add(createMushroomClusters(routeArea, 34, scatterRng, scatterKeepOut));
  // River reeds + bank rocks.
  world.add(createReedBeds({ minX: -12, maxX: 12, minZ: RIVER_BAND.minZ - 0.7, maxZ: RIVER_BAND.minZ + 0.5 },
    90, scatterRng, (pointX) => Math.abs(pointX) < 2.6));
  world.add(createReedBeds({ minX: -12, maxX: 12, minZ: RIVER_BAND.maxZ - 0.5, maxZ: RIVER_BAND.maxZ + 0.7 },
    90, scatterRng, (pointX) => Math.abs(pointX) < 2.6));
  world.add(createRockScatter({ minX: -12, maxX: 12, minZ: RIVER_BAND.minZ, maxZ: RIVER_BAND.maxZ },
    46, scatterRng, (pointX) => Math.abs(pointX) < 2.7, 0.8));

  // Detailed pines (layered branch pads) mixed with existing trees.
  const detailedPinePositions: Array<[number, number, number]> = [
    [-8.8, 23.5, 1.25], [8.9, 21.5, 1.1], [-8.4, 15.5, 1.0], [8.7, 13.5, 1.2],
    [-6.9, 8.6, 1.05], [7.1, 6.2, 0.95], [-7.3, -0.8, 1.15], [7.5, -2.8, 1.0],
    [-8.6, -14.8, 1.1], [8.8, -17.5, 1.2], [-9.2, -24.5, 1.05], [9.4, -28, 1.15],
    [-5.9, 26.8, 1.3], [6.2, 27.2, 1.2],
  ];
  detailedPinePositions.forEach(([treeX, treeZ, treeScale], treeIndex) => {
    const pine = createDetailedPine(treeScale, seededRng(500 + treeIndex));
    pine.position.set(treeX, 0, treeZ);
    pine.rotation.y = treeIndex * 1.13;
    world.add(pine);
  });

  // Moss boulders, fallen logs, shrine stones along the route.
  const boulderPositions: Array<[number, number, number]> = [
    [-5.6, 11.8, 1.1], [5.8, 9.2, 0.9], [-5.9, 4.8, 1.3], [6.1, 2.2, 1.0],
    [-6.3, -5.8, 1.2], [5.7, -6.6, 0.85], [-4.9, -13.9, 1.0], [5.2, -15.8, 1.25],
    [-7.8, -20.5, 1.35], [7.9, -23.5, 1.1], [-6.8, -29.5, 1.2], [4.4, 23.8, 0.8],
  ];
  boulderPositions.forEach(([boulderX, boulderZ, boulderScale], boulderIndex) => {
    const boulder = createMossBoulder(boulderScale, seededRng(900 + boulderIndex));
    boulder.position.set(boulderX, 0, boulderZ);
    boulder.rotation.y = boulderIndex * 0.97;
    world.add(boulder);
  });
  const logPlacements: Array<[number, number, number]> = [
    [-4.3, 6.8, 0.5], [4.5, -3.4, -0.4], [-5.1, -16.2, 1.1], [6.3, -25.8, 0.2], [-6.6, 18.9, 1.4],
  ];
  logPlacements.forEach(([logX, logZ, logRotation]) => {
    const log = createFallenLog(2.4 + scatterRng() * 0.9);
    log.position.set(logX, 0, logZ);
    log.rotation.y = logRotation;
    world.add(log);
  });
  [[-3.6, 9.4], [3.7, -7.1], [-3.8, -13.6], [4.1, 16.9]].forEach(([shrineX, shrineZ]) => {
    const shrine = createShrineStones();
    shrine.position.set(shrineX, 0, shrineZ);
    shrine.rotation.y = shrineX > 0 ? -0.5 : 0.5;
    world.add(shrine);
    lightAnchors.push({ x: shrineX + 0.55, y: 0.5, z: shrineZ + 0.35, warm: true });
  });

  // Village clutter: banners, cart, well, wood/sack piles, crows.
  const bannerPlacements: Array<[number, number, number]> = [
    [-3.9, 21.8, 0.5], [4.1, 19.6, -0.6], [-4.2, 12.6, 0.9], [3.8, 11.2, -0.9],
    [-3.5, -14.6, 0.4], [3.6, -18.4, -0.5],
  ];
  bannerPlacements.forEach(([bannerX, bannerZ, bannerRotation]) => {
    const banner = createBannerPole();
    banner.position.set(bannerX, 0, bannerZ);
    banner.rotation.y = bannerRotation;
    world.add(banner);
  });
  const cart = createHandCart();
  cart.position.set(-5.3, 0, 17.9);
  cart.rotation.y = 0.85;
  world.add(cart);
  const well = createStoneWell();
  well.position.set(5.9, 0, 18.6);
  world.add(well);
  const woodPile = createWoodPile();
  woodPile.position.set(6.4, 0, 11.4);
  woodPile.rotation.y = -0.4;
  world.add(woodPile);
  const sackPile = createSackPile();
  sackPile.position.set(-5.9, 0, 13.1);
  world.add(sackPile);
  const crowPlacements: Array<[number, number, number, number]> = [
    // [x, y, z, rotationY] — roofs, torii, fence, pillar
    [-7.2, 4.35, 17.5, 0.8], [7.6, 4.5, 22.6, -1.2], [-2.6, 4.05, VILLAGE_GATE_Z, 2.6],
    [4.6, 1.12, 6.4, -0.7], [7.5, 3.05, -18, 1.9], [-6.8, 3.9, 12.2, 0.3],
  ];
  crowPlacements.forEach(([crowX, crowY, crowZ, crowRotation]) => {
    const crow = createCrow();
    crow.position.set(crowX, crowY, crowZ);
    crow.rotation.y = crowRotation;
    world.add(crow);
  });

  // --- NPC figures + floating interact markers ---
  const npcGroups = new Map<string, THREE.Group>();
  const npcMarkers = new Map<string, THREE.Mesh>();
  SLICE_NPCS.forEach((placement) => {
    const figure = createNpcFigure(placement.figure);
    figure.position.set(placement.x, 0, placement.z);
    figure.rotation.y = placement.facingRadians;
    world.add(figure);
    npcGroups.set(placement.npcId, figure);
    if (placement.kind !== 'flavor') {
      const marker = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.13),
        new THREE.MeshStandardMaterial({
          color: 0xd9a441,
          emissive: 0xd9a441,
          emissiveIntensity: 1.6,
          flatShading: true,
        }),
      );
      marker.position.set(placement.x, 2.35, placement.z);
      marker.name = 'npc-marker';
      world.add(marker);
      npcMarkers.set(placement.npcId, marker);
    }
  });

  return { npcGroups, npcMarkers, lightAnchors, shaftAreas };
}
