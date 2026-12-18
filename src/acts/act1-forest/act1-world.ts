import * as THREE from 'three';
import {
  ACT1_ROUTE,
  ACT1_ZONES,
  type ZoneDefinition,
  type ZoneId,
} from '../../data/zones';
import {
  ball,
  box,
  cone,
  createBackdrop,
  createBambooGrove,
  createBannerPole,
  createBrokenPillar,
  createCobbleSurface,
  createCrow,
  createDeadTree,
  createDestructible,
  createDetailedPine,
  createFallenLog,
  createFenceSegment,
  createFernPatch,
  createForge,
  createGlowSprite,
  createGrassField,
  createHandCart,
  createLightPool,
  createMarketStall,
  createMossBoulder,
  createMushroomClusters,
  createNpcFigure,
  createOldBridge,
  createPebbleScatter,
  createPineTree,
  createReedBeds,
  createRockScatter,
  createSackPile,
  createShrineStones,
  createStoneLantern,
  createStonePillar,
  createStoneWell,
  createTorch,
  createToriiGate,
  createVillageHouse,
  createWoodPile,
  cylinder,
  emissiveMaterial,
  material,
  PALETTE,
  seededRng,
  spike,
  torus,
  type DestructibleKind,
  type DestructibleProp,
  type NpcFigureOptions,
  type PaletteKey,
  type Rng,
} from '../../models';
import { SLICE_NPCS, type SliceCollider } from './slice';

// Full Act 1 world: all 10 route zones + 3 secret zones from
// data/zones.ts ACT1_ZONES in ONE connected northbound world (no zone
// loads), Diablo/PoE style. North is -Z (slice convention): Emberfall
// Village sits at the origin, each route zone stacks directly north of
// the previous using its worldSizeMeters, and secret zones branch
// east/west off their parent (matching data/minimap.ts exits).
//
// Data-driven: layout, packs, destructibles, event slots, gates,
// waypoints and boss arenas all derive from ACT1_ZONES; per-zone
// builder functions only add themed dressing from the shared
// models/props library (never duplicate models here). Green glow is
// corruption only; village/shrine light is warm firelight.
//
// Performance: each zone is its own named group (zone.group) so the
// engine can toggle visibility by distance; vegetation/rock scatter is
// instanced via environment.ts; materials are the shared palette.
// update() allocates nothing per frame.

export interface Act1Point {
  x: number;
  z: number;
}

export interface Act1Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

// Axis-aligned collider, structurally a SliceCollider so the existing
// resolveCircleColliders() consumes world.colliders directly. Gate
// colliders park their bounds far away while open (and set
// enabled=false) so even a consumer that grabbed the array once sees
// the gate open.
export interface Act1Collider extends SliceCollider {
  id: string;
  zoneId: ZoneId;
  kind: 'perimeter' | 'gate' | 'landmark' | 'water' | 'npc';
  enabled: boolean;
}

export interface Act1Exit {
  x: number;
  z: number;
  toZoneId: ZoneId;
}

export interface Act1GateHandle {
  bossId: string;
  zoneId: ZoneId;
  toZoneId: ZoneId;
  x: number;
  z: number;
  widthMeters: number;
  open: boolean;
  group: THREE.Group;
  barrierGroup: THREE.Group;
  collider: Act1Collider;
}

export interface Act1BossArena {
  bossId: string;
  zoneId: ZoneId;
  centerX: number;
  centerZ: number;
  radiusMeters: number;
  // Where the hero crosses to trigger the fight, and where the boss
  // model should spawn.
  triggerX: number;
  triggerZ: number;
  spawnX: number;
  spawnZ: number;
  group: THREE.Group;
  ring: THREE.Mesh;
}

export interface Act1Waypoint {
  zoneId: ZoneId;
  x: number;
  z: number;
  group: THREE.Group;
  crystal: THREE.Mesh;
}

export interface Act1Pack {
  id: string;
  zoneId: ZoneId;
  centerX: number;
  centerZ: number;
  // One entry per individual enemy (ids repeat), expanded from
  // composition. Empty only for the Moonlit Clearing, whose packs are
  // summon slots for the White Stag puzzle (zone has no ambient
  // enemies in data/zones.ts).
  enemyIds: string[];
  composition: Array<{ enemyId: string; count: number }>;
}

export interface Act1DestructiblePlacement {
  id: string;
  zoneId: ZoneId;
  kind: DestructibleKind;
  x: number;
  z: number;
  prop: DestructibleProp;
}

export interface Act1EventSlot {
  id: string;
  zoneId: ZoneId;
  x: number;
  z: number;
  radiusMeters: number;
  group: THREE.Group;
}

export type Act1NpcKind = 'elder' | 'vendor' | 'quest' | 'flavor';

export interface Act1NpcPlacement {
  npcId: string;
  name: string;
  zoneId: ZoneId;
  kind: Act1NpcKind;
  x: number;
  z: number;
  facingRadians: number;
  group: THREE.Group;
  marker: THREE.Mesh | null;
  lines: string[];
  linesAfter: string[];
}

export type Act1PuzzlePropKind = 'bell' | 'lantern' | 'barrel';

export interface Act1PuzzleProp {
  id: string;
  zoneId: ZoneId;
  kind: Act1PuzzlePropKind;
  label: string;
  x: number;
  z: number;
  group: THREE.Group;
  // Bells only: position in the carved ringing order (0-based) and
  // size label ('small' | 'medium' | 'large'). ring() plays the sway
  // animation; the puzzle logic itself lives in the engine.
  orderIndex?: number;
  sizeLabel?: string;
  ring?: () => void;
  // Lanterns only: ignite/extinguish the flame (20s burn timer is the
  // engine's; this only drives the visuals).
  lit?: boolean;
  setLit?: (lit: boolean) => void;
  // Barrels only: the web-sealed sake barrel as a destructible prop.
  // These are NOT in world.destructibles, so break handling runs once.
  prop?: DestructibleProp;
}

export interface Act1ZoneLayout {
  id: ZoneId;
  center: Act1Point;
  bounds: Act1Bounds;
  spawn: Act1Point;
  entrance: Act1Exit | null;
  exit: Act1Exit | null;
  // Secret zones only: the side opening back to the parent zone.
  secretEntrance: Act1Exit | null;
  gate: { bossId: string; x: number; z: number } | null;
  bossArena: { bossId: string; centerX: number; centerZ: number; radiusMeters: number } | null;
  waypoint: Act1Point | null;
}

export interface Act1ZoneHandle {
  id: ZoneId;
  name: string;
  kind: ZoneDefinition['kind'];
  definition: ZoneDefinition;
  center: Act1Point;
  bounds: Act1Bounds;
  spawn: Act1Point;
  entrance: Act1Exit | null;
  exit: Act1Exit | null;
  gate: Act1GateHandle | null;
  bossArena: Act1BossArena | null;
  waypoint: Act1Waypoint | null;
  group: THREE.Group;
}

export interface Act1World {
  group: THREE.Group;
  bounds: Act1Bounds;
  spawn: Act1Point;
  zones: Act1ZoneHandle[];
  zoneById: Map<ZoneId, Act1ZoneHandle>;
  packs: Act1Pack[];
  destructibles: Act1DestructiblePlacement[];
  colliders: Act1Collider[];
  waypoints: Act1Waypoint[];
  npcs: Act1NpcPlacement[];
  puzzleProps: Act1PuzzleProp[];
  eventSlots: Act1EventSlot[];
  bossArenas: Act1BossArena[];
  gates: Act1GateHandle[];
  // Atmosphere pooled-light anchors + light-shaft areas, same shape
  // slice.ts hands to game/atmosphere.ts.
  lightAnchors: Array<{ x: number; y: number; z: number; warm?: boolean }>;
  shaftAreas: Array<{ x: number; z: number }>;
  // Animate gates/waypoints/markers/rings/bells. defeatedBossIds is
  // the route-progress list (data/zones.ts RouteProgress); a gate
  // opens (barrier sinks, collider disabled) once its gateBossId is
  // in it, and re-closes if removed (save reset). No per-frame alloc.
  update: (elapsedSeconds: number, defeatedBossIds: readonly string[] | ReadonlySet<string>) => void;
}

export interface Act1WorldOptions {
  seed?: number;
  // Multiplier for instanced scatter counts (phone perf knob).
  scatterDensity?: number;
  // Distant mountain/pagoda backdrop around the village. Off by
  // default: it is authored for the slice footprint and would sit
  // inside the full route; the engine/atmosphere owns sky + backdrop.
  includeVillageBackdrop?: boolean;
}

// --- Layout (pure data, usable without building geometry) ---

const EXIT_GAP_HALF_WIDTH = 3.2;
const SECRET_GAP_HALF_WIDTH = 3.0;

interface SecretBranch {
  parentZoneId: ZoneId;
  side: 1 | -1; // +1 east, -1 west
  centerOffsetZ: number; // from parent center
}

const SECRET_BRANCHES: Record<string, SecretBranch> = {
  'root-cellar': { parentZoneId: 'emberfall-village', side: 1, centerOffsetZ: 6 },
  'moonlit-bamboo-clearing': { parentZoneId: 'bamboo-thicket', side: -1, centerOffsetZ: -4 },
  'sunken-bell-shrine': { parentZoneId: 'drowned-terraces', side: 1, centerOffsetZ: -6 },
};

function bossArenaLayout(
  definition: ZoneDefinition,
  center: Act1Point,
  bounds: Act1Bounds,
): Act1ZoneLayout['bossArena'] {
  if (!definition.bossId) {
    return null;
  }
  if (definition.kind === 'arena') {
    return { bossId: definition.bossId, centerX: center.x, centerZ: center.z, radiusMeters: 13 };
  }
  if (definition.kind === 'secret') {
    const branch = SECRET_BRANCHES[definition.id];
    const side = branch ? branch.side : 1;
    return {
      bossId: definition.bossId,
      centerX: center.x + side * 3,
      centerZ: center.z,
      radiusMeters: 10,
    };
  }
  // Route gate/mini bosses hold the north end, just south of the exit.
  return { bossId: definition.bossId, centerX: center.x, centerZ: bounds.minZ + 11, radiusMeters: 11 };
}

function computeLayouts(): Act1ZoneLayout[] {
  const layouts = new Map<ZoneId, Act1ZoneLayout>();
  let previousCenterZ = 0;
  let previousDepth = 0;
  ACT1_ROUTE.forEach((definition, routeIndex) => {
    const { width, depth } = definition.worldSizeMeters;
    const centerZ = routeIndex === 0 ? 0 : previousCenterZ - previousDepth / 2 - depth / 2;
    previousCenterZ = centerZ;
    previousDepth = depth;
    const center = { x: 0, z: centerZ };
    const bounds = {
      minX: -width / 2,
      maxX: width / 2,
      minZ: centerZ - depth / 2,
      maxZ: centerZ + depth / 2,
    };
    const previousZone = routeIndex > 0 ? ACT1_ROUTE[routeIndex - 1] : null;
    layouts.set(definition.id, {
      id: definition.id,
      center,
      bounds,
      // Village spawn matches the slice (beside Elder Matsu).
      spawn:
        definition.id === 'emberfall-village'
          ? { x: 0.8, z: 2.7 }
          : { x: 0, z: bounds.maxZ - 3.5 },
      entrance: previousZone
        ? { x: 0, z: bounds.maxZ - 1.5, toZoneId: previousZone.id }
        : null,
      exit: definition.nextZoneId
        ? { x: 0, z: bounds.minZ + 1.5, toZoneId: definition.nextZoneId }
        : null,
      secretEntrance: null,
      gate: definition.gateBossId
        ? { bossId: definition.gateBossId, x: 0, z: bounds.minZ }
        : null,
      bossArena: bossArenaLayout(definition, center, bounds),
      waypoint: definition.waypoint
        ? definition.id === 'emberfall-village'
          ? { x: -6, z: 7.5 }
          : { x: -Math.min(9, width / 2 - 5), z: centerZ + depth * 0.3 }
        : null,
    });
  });

  ACT1_ZONES.filter((definition) => definition.kind === 'secret').forEach((definition) => {
    const branch = SECRET_BRANCHES[definition.id];
    const parent = ACT1_ZONES.find((zone) => zone.id === branch.parentZoneId) as ZoneDefinition;
    const parentLayout = layouts.get(branch.parentZoneId) as Act1ZoneLayout;
    const { width, depth } = definition.worldSizeMeters;
    const center = {
      x: branch.side * (parent.worldSizeMeters.width / 2 + width / 2),
      z: parentLayout.center.z + branch.centerOffsetZ,
    };
    const bounds = {
      minX: center.x - width / 2,
      maxX: center.x + width / 2,
      minZ: center.z - depth / 2,
      maxZ: center.z + depth / 2,
    };
    const entranceX = center.x - branch.side * (width / 2 - 1.5);
    layouts.set(definition.id, {
      id: definition.id,
      center,
      bounds,
      spawn: { x: center.x - branch.side * (width / 2 - 3.5), z: center.z },
      entrance: { x: entranceX, z: center.z, toZoneId: branch.parentZoneId },
      exit: { x: entranceX, z: center.z, toZoneId: branch.parentZoneId },
      secretEntrance: { x: entranceX, z: center.z, toZoneId: branch.parentZoneId },
      gate: null,
      bossArena: bossArenaLayout(definition, center, bounds),
      waypoint: null,
    });
  });

  // Stable order: route first, then secrets (ACT1_ZONES order).
  return ACT1_ZONES.map((definition) => layouts.get(definition.id) as Act1ZoneLayout);
}

export const ACT1_ZONE_LAYOUTS: Act1ZoneLayout[] = computeLayouts();

export function act1ZoneLayout(zoneId: ZoneId): Act1ZoneLayout {
  const found = ACT1_ZONE_LAYOUTS.find((layout) => layout.id === zoneId);
  if (!found) {
    throw new Error(`Unknown Act 1 zone layout: ${zoneId}`);
  }
  return found;
}

export const ACT1_WORLD_BOUNDS: Act1Bounds = ACT1_ZONE_LAYOUTS.reduce(
  (union, layout) => ({
    minX: Math.min(union.minX, layout.bounds.minX),
    maxX: Math.max(union.maxX, layout.bounds.maxX),
    minZ: Math.min(union.minZ, layout.bounds.minZ),
    maxZ: Math.max(union.maxZ, layout.bounds.maxZ),
  }),
  { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity },
);

export const ACT1_WORLD_SPAWN: Act1Point = { ...act1ZoneLayout('emberfall-village').spawn };

export const ACT1_GATE_BOSS_IDS: string[] = ACT1_ROUTE.filter(
  (definition) => definition.gateBossId,
).map((definition) => definition.gateBossId as string);

// --- Internal build context ---

interface ReservedPoint {
  x: number;
  z: number;
  radiusMeters: number;
}

interface BuildContext {
  colliders: Act1Collider[];
  lightAnchors: Act1World['lightAnchors'];
  shaftAreas: Act1World['shaftAreas'];
  reservedByZone: Map<ZoneId, ReservedPoint[]>;
  corruptionMaterial: THREE.MeshStandardMaterial;
  scatterDensity: number;
  colliderCounter: number;
}

function addCollider(
  context: BuildContext,
  zoneId: ZoneId,
  kind: Act1Collider['kind'],
  centerX: number,
  centerZ: number,
  widthMeters: number,
  depthMeters: number,
): Act1Collider {
  context.colliderCounter += 1;
  const collider: Act1Collider = {
    id: `${zoneId}-${kind}-${context.colliderCounter}`,
    zoneId,
    kind,
    enabled: true,
    minX: centerX - widthMeters / 2,
    maxX: centerX + widthMeters / 2,
    minZ: centerZ - depthMeters / 2,
    maxZ: centerZ + depthMeters / 2,
  };
  context.colliders.push(collider);
  return collider;
}

function place(
  parent: THREE.Group,
  object: THREE.Object3D,
  positionX: number,
  positionZ: number,
  rotationY = 0,
  scaleFactor = 1,
): THREE.Object3D {
  object.position.set(positionX, 0, positionZ);
  object.rotation.y = rotationY;
  if (scaleFactor !== 1) {
    object.scale.setScalar(scaleFactor);
  }
  parent.add(object);
  return object;
}

function addLightAnchor(
  context: BuildContext,
  positionX: number,
  positionY: number,
  positionZ: number,
  warm = true,
): void {
  context.lightAnchors.push({ x: positionX, y: positionY, z: positionZ, warm });
}

function addLantern(
  context: BuildContext,
  parent: THREE.Group,
  positionX: number,
  positionZ: number,
  rotationY = 0,
  toppled = false,
): THREE.Group {
  const lantern = createStoneLantern();
  lantern.position.set(positionX, toppled ? 0.32 : 0, positionZ);
  lantern.rotation.y = rotationY;
  if (toppled) {
    lantern.rotation.z = Math.PI / 2.15;
  } else {
    addLightAnchor(context, positionX, 1.25, positionZ, true);
  }
  parent.add(lantern);
  return lantern;
}

function addTorch(
  context: BuildContext,
  parent: THREE.Group,
  positionX: number,
  positionZ: number,
): void {
  place(parent, createTorch(), positionX, positionZ);
  const pool = createLightPool(PALETTE.firelightDeep, 2.1, 0.3);
  pool.position.set(positionX, 0.045, positionZ);
  parent.add(pool);
  addLightAnchor(context, positionX, 1.5, positionZ, true);
}

// Deterministic value noise for ground mottling.
function hashNoise(gridX: number, gridZ: number, seed: number): number {
  const value = Math.sin(gridX * 127.1 + gridZ * 311.7 + seed * 74.7) * 43758.5453;
  return value - Math.floor(value);
}

function smoothNoise(worldX: number, worldZ: number, cellSize: number, seed: number): number {
  const gridX = Math.floor(worldX / cellSize);
  const gridZ = Math.floor(worldZ / cellSize);
  const fractionX = worldX / cellSize - gridX;
  const fractionZ = worldZ / cellSize - gridZ;
  const blend = (first: number, second: number, fraction: number): number =>
    first + (second - first) * (fraction * fraction * (3 - 2 * fraction));
  return blend(
    blend(hashNoise(gridX, gridZ, seed), hashNoise(gridX + 1, gridZ, seed), fractionX),
    blend(hashNoise(gridX, gridZ + 1, seed), hashNoise(gridX + 1, gridZ + 1, seed), fractionX),
    fractionZ,
  );
}

interface GroundTheme {
  base: number;
  mid: number;
  accent: number;
  road: number;
}

const GROUND_THEMES: Record<ZoneId, GroundTheme> = {
  'emberfall-village': { base: 0x22301f, mid: 0x2c4028, accent: 0x3a5a30, road: 0x3d3222 },
  'village-outskirts': { base: 0x25331f, mid: 0x33452a, accent: 0x46543a, road: 0x443829 },
  'bamboo-thicket': { base: 0x16281a, mid: 0x1f3a22, accent: 0x2e5c38, road: 0x33291c },
  'howling-hollow': { base: 0x1c2a1c, mid: 0x27381f, accent: 0x4a4a38, road: 0x38301f },
  'drowned-terraces': { base: 0x22332a, mid: 0x2c4234, accent: 0x1d3a40, road: 0x3a3424 },
  'ashigaru-watchtower': { base: 0x20301f, mid: 0x2a4028, accent: 0x3d4a33, road: 0x40351f },
  'shrine-of-fallen-lanterns': { base: 0x1a2c20, mid: 0x24402c, accent: 0x33503a, road: 0x2d353d },
  'bramble-gate': { base: 0x18251a, mid: 0x21331f, accent: 0x2c4426, road: 0x352c1e },
  'corrupted-grove': { base: 0x14241a, mid: 0x1c3622, accent: 0x1d5c3a, road: 0x2c2a1c },
  'treant-arena': { base: 0x16261a, mid: 0x1e3620, accent: 0x1d5c3a, road: 0x2c2a1c },
  'sunken-bell-shrine': { base: 0x1e2f28, mid: 0x28402f, accent: 0x1d3a40, road: 0x33302a },
  'moonlit-bamboo-clearing': { base: 0x1c3024, mid: 0x2a4632, accent: 0x3f6b4a, road: 0x2c3a30 },
  'root-cellar': { base: 0x2a2c30, mid: 0x35373b, accent: 0x24351f, road: 0x2d2a24 },
};

function createZoneGround(definition: ZoneDefinition, layout: Act1ZoneLayout, seed: number): THREE.Mesh {
  const theme = GROUND_THEMES[definition.id];
  const width = definition.worldSizeMeters.width;
  const depth = definition.worldSizeMeters.depth;
  const segmentsX = Math.min(64, Math.max(16, Math.round(width / 1.6)));
  const segmentsZ = Math.min(64, Math.max(16, Math.round(depth / 1.6)));
  const geometry = new THREE.PlaneGeometry(width, depth, segmentsX, segmentsZ);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.getAttribute('position');
  const colors = new Float32Array(positions.count * 3);
  const color = new THREE.Color();
  const baseColor = new THREE.Color(theme.base);
  const midColor = new THREE.Color(theme.mid);
  const accentColor = new THREE.Color(theme.accent);
  const roadColor = new THREE.Color(theme.road);
  const plazaColor = new THREE.Color(0x333d38);
  const waterColor = new THREE.Color(0x14262b);
  const corruptionColor = new THREE.Color(0x14402a);
  for (let vertexIndex = 0; vertexIndex < positions.count; vertexIndex += 1) {
    const localX = positions.getX(vertexIndex);
    const localZ = positions.getZ(vertexIndex);
    const worldX = layout.center.x + localX;
    const worldZ = layout.center.z + localZ;
    const mottling =
      smoothNoise(worldX, worldZ, 3.1, seed) * 0.65 + smoothNoise(worldX, worldZ, 1.1, seed + 5) * 0.35;
    color.copy(baseColor).lerp(midColor, mottling);
    if (mottling > 0.74) {
      color.lerp(accentColor, (mottling - 0.74) * 2.0);
    }
    if (definition.id === 'emberfall-village' && Math.abs(localX) < 8.4 && localZ > -13 && localZ < 13) {
      color.copy(plazaColor).lerp(baseColor, mottling * 0.4);
    }
    if (definition.id === 'root-cellar') {
      const tile = (Math.floor((localX + width / 2) / 2) + Math.floor((localZ + depth / 2) / 2)) % 2;
      color.lerp(tile ? plazaColor : baseColor, 0.45);
    }
    if (definition.id === 'drowned-terraces' || definition.id === 'sunken-bell-shrine') {
      const band = Math.floor((localZ + depth / 2) / 7.5) % 2;
      if (band === 0 && Math.abs(localX) > 3.4) {
        color.lerp(waterColor, 0.72);
      }
    }
    if (definition.id === 'corrupted-grove' || definition.id === 'treant-arena') {
      const vein = smoothNoise(worldX, worldZ, 5.5, seed + 11);
      if (vein > 0.68) {
        color.lerp(corruptionColor, (vein - 0.68) * 2.4);
      }
    }
    if (definition.id === 'moonlit-bamboo-clearing') {
      const distance = Math.hypot(localX, localZ);
      if (distance < 11) {
        color.lerp(new THREE.Color(0x39543f), 0.5 * (1 - distance / 11));
      }
    }
    // Northbound road (route zones) / entrance path (secrets).
    if (definition.kind !== 'secret') {
      const roadHalfWidth = definition.kind === 'hub' ? 3.1 : 2.6;
      if (Math.abs(localX) < roadHalfWidth) {
        const edgeFade = 1 - Math.abs(localX) / roadHalfWidth;
        color.lerp(roadColor, 0.4 + edgeFade * 0.55);
      }
    } else if (layout.secretEntrance) {
      const pathDistance = Math.abs(localZ);
      if (pathDistance < 2.4) {
        color.lerp(roadColor, 0.35 + (1 - pathDistance / 2.4) * 0.45);
      }
    }
    const shade = 0.88 + mottling * 0.24;
    colors[vertexIndex * 3] = color.r * shade;
    colors[vertexIndex * 3 + 1] = color.g * shade;
    colors[vertexIndex * 3 + 2] = color.b * shade;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const ground = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.97 }),
  );
  ground.position.set(layout.center.x, 0.01, layout.center.z);
  ground.receiveShadow = true;
  ground.name = `${definition.id}-ground`;
  return ground;
}

// Perimeter colliders with gaps at route exits/entrances and secret
// branch openings. Visual edge dressing is per-zone themed props.
function addPerimeterColliders(
  context: BuildContext,
  definition: ZoneDefinition,
  layout: Act1ZoneLayout,
): void {
  const { bounds } = layout;
  const thickness = 1.6;
  const wallWithGap = (
    horizontal: boolean,
    fixedCoordinate: number,
    fromCoordinate: number,
    toCoordinate: number,
    gapCenter: number | null,
    gapHalfWidth: number,
  ): void => {
    const segments: Array<[number, number]> =
      gapCenter === null
        ? [[fromCoordinate, toCoordinate]]
        : [
            [fromCoordinate, gapCenter - gapHalfWidth],
            [gapCenter + gapHalfWidth, toCoordinate],
          ];
    segments.forEach(([segmentFrom, segmentTo]) => {
      if (segmentTo - segmentFrom < 0.4) {
        return;
      }
      const segmentCenter = (segmentFrom + segmentTo) / 2;
      const segmentLength = segmentTo - segmentFrom;
      if (horizontal) {
        addCollider(context, definition.id, 'perimeter', segmentCenter, fixedCoordinate, segmentLength, thickness);
      } else {
        addCollider(context, definition.id, 'perimeter', fixedCoordinate, segmentCenter, thickness, segmentLength);
      }
    });
  };

  const branch = SECRET_BRANCHES[definition.id];
  // Which side wall (if any) opens to a secret branch / parent zone.
  let westGapZ: number | null = null;
  let eastGapZ: number | null = null;
  if (definition.kind === 'secret' && branch) {
    if (branch.side === 1) {
      westGapZ = layout.center.z;
    } else {
      eastGapZ = layout.center.z;
    }
  } else {
    Object.values(SECRET_BRANCHES).forEach((candidate) => {
      if (candidate.parentZoneId !== definition.id) {
        return;
      }
      const secretLayout = ACT1_ZONE_LAYOUTS.find(
        (zoneLayout) =>
          SECRET_BRANCHES[zoneLayout.id] === candidate,
      ) as Act1ZoneLayout;
      if (candidate.side === 1) {
        eastGapZ = secretLayout.center.z;
      } else {
        westGapZ = secretLayout.center.z;
      }
    });
  }

  wallWithGap(true, bounds.minZ - thickness / 2 + 0.4, bounds.minX - 0.4, bounds.maxX + 0.4,
    definition.kind !== 'secret' && layout.exit ? layout.center.x : null, EXIT_GAP_HALF_WIDTH);
  wallWithGap(true, bounds.maxZ + thickness / 2 - 0.4, bounds.minX - 0.4, bounds.maxX + 0.4,
    definition.kind !== 'secret' && layout.entrance ? layout.center.x : null, EXIT_GAP_HALF_WIDTH);
  wallWithGap(false, bounds.minX - thickness / 2 + 0.4, bounds.minZ, bounds.maxZ, westGapZ, SECRET_GAP_HALF_WIDTH);
  wallWithGap(false, bounds.maxX + thickness / 2 - 0.4, bounds.minZ, bounds.maxZ, eastGapZ, SECRET_GAP_HALF_WIDTH);
}

// --- Placement sampling (packs / destructibles / event slots) ---

function isReserved(context: BuildContext, zoneId: ZoneId, pointX: number, pointZ: number, extraRadius: number): boolean {
  const reserved = context.reservedByZone.get(zoneId) ?? [];
  return reserved.some(
    (point) => Math.hypot(pointX - point.x, pointZ - point.z) < point.radiusMeters + extraRadius,
  );
}

function samplePoint(
  context: BuildContext,
  definition: ZoneDefinition,
  layout: Act1ZoneLayout,
  rng: Rng,
  options: { minRoadDistance: number; marginMeters: number; avoidRadiusMeters: number },
): Act1Point {
  const { bounds } = layout;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const pointX = bounds.minX + options.marginMeters + rng() * (bounds.maxX - bounds.minX - options.marginMeters * 2);
    const pointZ = bounds.minZ + options.marginMeters + rng() * (bounds.maxZ - bounds.minZ - options.marginMeters * 2);
    if (definition.kind !== 'secret' && Math.abs(pointX - layout.center.x) < options.minRoadDistance) {
      continue;
    }
    if (definition.kind === 'secret' && Math.abs(pointZ - layout.center.z) < options.minRoadDistance * 0.7) {
      continue;
    }
    if (isReserved(context, definition.id, pointX, pointZ, options.avoidRadiusMeters)) {
      continue;
    }
    return { x: pointX, z: pointZ };
  }
  // Deterministic fallback: off-road point in the south half.
  return {
    x: layout.center.x + (definition.worldSizeMeters.width / 4) * (rng() > 0.5 ? 1 : -1),
    z: layout.center.z + definition.worldSizeMeters.depth / 4,
  };
}

function buildPacks(
  context: BuildContext,
  definition: ZoneDefinition,
  layout: Act1ZoneLayout,
  rng: Rng,
): Act1Pack[] {
  const packs: Act1Pack[] = [];
  const { bounds } = layout;
  for (let packIndex = 0; packIndex < definition.enemyPackCount; packIndex += 1) {
    // Bands south -> north so packs spread along the whole route.
    const bandFraction = definition.enemyPackCount === 1 ? 0.5 : packIndex / (definition.enemyPackCount - 1);
    let centerX = layout.center.x;
    let centerZ = bounds.maxZ - 7 - bandFraction * (definition.worldSizeMeters.depth - 16);
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const side = (packIndex + attempt) % 2 === 0 ? 1 : -1;
      const candidateX =
        layout.center.x +
        side * (4.2 + rng() * Math.max(2, definition.worldSizeMeters.width / 2 - 9));
      const candidateZ = centerZ + (rng() - 0.5) * 6;
      if (
        candidateZ > bounds.minZ + 5 &&
        candidateZ < bounds.maxZ - 4 &&
        !isReserved(context, definition.id, candidateX, candidateZ, 2.5)
      ) {
        centerX = candidateX;
        centerZ = candidateZ;
        break;
      }
      centerX = candidateX;
    }
    const composition: Act1Pack['composition'] = [];
    if (definition.enemies.length > 0) {
      const primary = definition.enemies[packIndex % definition.enemies.length];
      const primaryCount = Math.round((primary.packSize[0] + primary.packSize[1]) / 2);
      composition.push({ enemyId: primary.enemyId, count: primaryCount });
      if (definition.enemies.length > 1 && packIndex % 3 === 2) {
        const secondary = definition.enemies[(packIndex + 1) % definition.enemies.length];
        composition.push({ enemyId: secondary.enemyId, count: Math.max(1, secondary.packSize[0] - 1) });
      }
    }
    const enemyIds: string[] = [];
    composition.forEach((entry) => {
      for (let enemyIndex = 0; enemyIndex < entry.count; enemyIndex += 1) {
        enemyIds.push(entry.enemyId);
      }
    });
    packs.push({
      id: `${definition.id}-pack-${packIndex + 1}`,
      zoneId: definition.id,
      centerX,
      centerZ,
      enemyIds,
      composition,
    });
  }
  return packs;
}

const DESTRUCTIBLE_KINDS: DestructibleKind[] = ['barrel', 'crate', 'pot', 'shrine-lantern'];

function buildDestructibles(
  context: BuildContext,
  definition: ZoneDefinition,
  layout: Act1ZoneLayout,
  zoneGroup: THREE.Group,
  rng: Rng,
): Act1DestructiblePlacement[] {
  const count =
    definition.kind === 'hub'
      ? 8
      : definition.kind === 'arena'
        ? 6
        : definition.kind === 'secret'
          ? 7
          : 10 + Math.round(definition.enemyPackCount / 2);
  const kinds = definition.destructibles.filter((kind): kind is DestructibleKind =>
    DESTRUCTIBLE_KINDS.includes(kind as DestructibleKind),
  );
  const placements: Act1DestructiblePlacement[] = [];
  for (let propIndex = 0; propIndex < count; propIndex += 1) {
    const kind = kinds[propIndex % kinds.length];
    const point = samplePoint(context, definition, layout, rng, {
      minRoadDistance: 3.4,
      marginMeters: 3.5,
      avoidRadiusMeters: 1.2,
    });
    const prop = createDestructible(kind);
    prop.group.position.set(point.x, 0, point.z);
    prop.group.rotation.y = rng() * Math.PI * 2;
    zoneGroup.add(prop.group);
    placements.push({
      id: `${definition.id}-destructible-${propIndex + 1}`,
      zoneId: definition.id,
      kind,
      x: point.x,
      z: point.z,
      prop,
    });
  }
  return placements;
}

function buildEventSlots(
  context: BuildContext,
  definition: ZoneDefinition,
  layout: Act1ZoneLayout,
  zoneGroup: THREE.Group,
  rng: Rng,
): Act1EventSlot[] {
  const slots: Act1EventSlot[] = [];
  for (let slotIndex = 0; slotIndex < definition.randomEventSlots; slotIndex += 1) {
    const point = samplePoint(context, definition, layout, rng, {
      minRoadDistance: 7,
      marginMeters: 7,
      avoidRadiusMeters: 4,
    });
    const group = new THREE.Group();
    group.position.set(point.x, 0, point.z);
    group.name = `${definition.id}-event-slot-${slotIndex + 1}`;
    if (slotIndex % 2 === 0) {
      // Cold campfire ring: logs + ember heart.
      for (let logIndex = 0; logIndex < 5; logIndex += 1) {
        const angle = (logIndex / 5) * Math.PI * 2;
        const logMesh = cylinder(0.06, 0.07, 0.85, 6, 'woodDark', [
          Math.cos(angle) * 0.42,
          0.1,
          Math.sin(angle) * 0.42,
        ]);
        logMesh.rotation.z = Math.PI / 2.4;
        logMesh.rotation.y = -angle;
        group.add(logMesh);
        group.add(ball(0.17, 0.13, 0.17, 'stoneDark', [Math.cos(angle + 0.6) * 0.78, 0.09, Math.sin(angle + 0.6) * 0.78], 'matte', 7, 5));
      }
      const ember = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 6), emissiveMaterial('emberOrange', 1.4));
      ember.position.y = 0.2;
      ember.name = 'torch-flame';
      group.add(ember);
      addLightAnchor(context, point.x, 0.7, point.z, true);
    } else {
      group.add(createShrineStones());
      const pool = createLightPool(PALETTE.firelightDeep, 1.6, 0.22);
      pool.position.set(0.55, 0.045, 0.35);
      group.add(pool);
      addLightAnchor(context, point.x + 0.55, 0.6, point.z + 0.35, true);
    }
    zoneGroup.add(group);
    slots.push({
      id: `${definition.id}-event-${slotIndex + 1}`,
      zoneId: definition.id,
      x: point.x,
      z: point.z,
      radiusMeters: 4.5,
      group,
    });
  }
  return slots;
}

// --- Generic handles: waypoint, boss arena, gate, NPCs, puzzle props ---

function buildWaypoint(
  context: BuildContext,
  definition: ZoneDefinition,
  layout: Act1ZoneLayout,
  zoneGroup: THREE.Group,
): Act1Waypoint | null {
  if (!layout.waypoint) {
    return null;
  }
  const { x: waypointX, z: waypointZ } = layout.waypoint;
  const group = new THREE.Group();
  group.position.set(waypointX, 0, waypointZ);
  group.name = `${definition.id}-waypoint`;
  const ring = torus(1.35, 0.14, 'mossStone', [0, 0.1, 0]);
  ring.rotation.x = Math.PI / 2;
  group.add(ring);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.3, 20), material('plazaStone'));
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.04;
  disc.receiveShadow = true;
  group.add(disc);
  [-1.55, 1.55].forEach((pillarX) => {
    const pillar = createStonePillar();
    pillar.position.set(pillarX, 0, -0.4);
    pillar.scale.setScalar(0.72);
    group.add(pillar);
    addCollider(context, definition.id, 'landmark', waypointX + pillarX, waypointZ - 0.4, 0.7, 0.7);
  });
  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.34),
    emissiveMaterial('firelightAmber', 2.0),
  );
  crystal.position.y = 1.65;
  crystal.name = 'waypoint-crystal';
  group.add(crystal);
  const glow = createGlowSprite(PALETTE.firelightAmber, 2.4, 0.5);
  glow.position.y = 1.65;
  group.add(glow);
  const pool = createLightPool(PALETTE.firelightDeep, 2.6, 0.3);
  group.add(pool);
  zoneGroup.add(group);
  addLightAnchor(context, waypointX, 1.7, waypointZ, true);
  return { zoneId: definition.id, x: waypointX, z: waypointZ, group, crystal };
}

function buildBossArena(
  context: BuildContext,
  definition: ZoneDefinition,
  layout: Act1ZoneLayout,
  zoneGroup: THREE.Group,
): Act1BossArena | null {
  if (!layout.bossArena) {
    return null;
  }
  const { bossId, centerX, centerZ, radiusMeters } = layout.bossArena;
  const corrupted =
    definition.id === 'corrupted-grove' ||
    definition.id === 'treant-arena' ||
    definition.id === 'bramble-gate';
  const group = new THREE.Group();
  group.position.set(centerX, 0, centerZ);
  group.name = `${definition.id}-boss-arena`;
  const ringMaterial = emissiveMaterial(corrupted ? 'corruptionGreen' : 'emberOrange', 1.1);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radiusMeters, 0.09, 6, 48), ringMaterial);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.07;
  ring.name = 'boss-arena-ring';
  group.add(ring);
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(radiusMeters, 36),
    material(corrupted ? 'forestGreenDark' : 'dirtPath'),
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.03;
  disc.receiveShadow = true;
  group.add(disc);
  // Torch / pillar markers around the ring.
  const markerCount = definition.kind === 'arena' ? 10 : 6;
  for (let markerIndex = 0; markerIndex < markerCount; markerIndex += 1) {
    const angle = (markerIndex / markerCount) * Math.PI * 2 + Math.PI / markerCount;
    const markerX = centerX + Math.cos(angle) * (radiusMeters + 1.1);
    const markerZ = centerZ + Math.sin(angle) * (radiusMeters + 1.1);
    if (markerIndex % 2 === 0) {
      addTorch(context, zoneGroup, markerX, markerZ);
    } else {
      const pillar = markerIndex % 4 === 1 ? createStonePillar() : createBrokenPillar();
      place(zoneGroup, pillar, markerX, markerZ, angle);
      addCollider(context, definition.id, 'landmark', markerX, markerZ, 0.9, 0.9);
    }
  }
  zoneGroup.add(group);
  const branch = SECRET_BRANCHES[definition.id];
  const triggerX = branch ? centerX - branch.side * radiusMeters : centerX;
  const triggerZ = branch ? centerZ : centerZ + radiusMeters;
  return {
    bossId,
    zoneId: definition.id,
    centerX,
    centerZ,
    radiusMeters,
    triggerX,
    triggerZ,
    spawnX: centerX,
    spawnZ: definition.kind === 'arena' ? centerZ - 3 : centerZ - 2,
    group,
    ring,
  };
}

// Themed gate barrier across the north exit. Sinks into the ground
// when its gate boss dies (see update()).
function buildGateBarrier(bossId: string): THREE.Group {
  const barrier = new THREE.Group();
  const widthMeters = EXIT_GAP_HALF_WIDTH * 2 + 0.8;
  if (bossId === 'kiba-alpha') {
    // Fallen logs + thorn branches the pack dragged across the road.
    [-0.5, 0.15, 0.8].forEach((logZ, logIndex) => {
      const log = cylinder(0.24, 0.3, widthMeters, 7, logIndex % 2 ? 'barkMid' : 'woodDark', [0, 0.35 + logIndex * 0.42, logZ]);
      log.rotation.z = Math.PI / 2;
      log.rotation.y = (logIndex - 1) * 0.06;
      barrier.add(log);
    });
    for (let thornIndex = 0; thornIndex < 9; thornIndex += 1) {
      const thornX = -widthMeters / 2 + 0.5 + thornIndex * ((widthMeters - 1) / 8);
      const thorn = spike(0.13, 1.15, 'barkDark', [thornX, 0.95, 0.1]);
      thorn.rotation.z = (thornIndex % 2 ? 1 : -1) * 0.45;
      barrier.add(thorn);
    }
    barrier.add(ball(0.24, 0.2, 0.3, 'bone', [0, 1.55, 0.1], 'matte', 8, 6)); // wolf skull
    const snout = cone(0.12, 0.42, 6, 'bonePale', [0, 1.42, 0.42]);
    snout.rotation.x = Math.PI / 2.2;
    barrier.add(snout);
  } else if (bossId === 'goro-bellkeeper') {
    // Sluice gate: timber frame, heavy planks, chains.
    [-widthMeters / 2, widthMeters / 2].forEach((postX) => {
      barrier.add(box(0.42, 3.4, 0.42, 'woodDark', [postX, 1.7, 0]));
    });
    barrier.add(box(widthMeters + 0.8, 0.36, 0.4, 'woodDark', [0, 3.35, 0]));
    for (let plankIndex = 0; plankIndex < 7; plankIndex += 1) {
      const plankX = -widthMeters / 2 + 0.55 + plankIndex * ((widthMeters - 1.1) / 6);
      barrier.add(box(0.92, 2.7, 0.16, plankIndex % 2 ? 'wood' : 'woodDark', [plankX, 1.35, 0]));
    }
    [0.7, 2.1].forEach((bandY) => {
      barrier.add(box(widthMeters, 0.2, 0.1, 'ironDark', [0, bandY, 0.14], 'metal'));
    });
    [-1.8, 1.8].forEach((chainX) => {
      const chain = torus(0.3, 0.045, 'iron', [chainX, 2.85, 0.16], 'metal');
      barrier.add(chain);
    });
    const water = new THREE.Mesh(new THREE.BoxGeometry(widthMeters + 1.5, 0.1, 2.6), material('waterDark'));
    water.position.set(0, 0.03, 0.9);
    barrier.add(water);
  } else if (bossId === 'captain-daigo') {
    // Deserter barricade: crates, sharpened stakes, tattered banner.
    for (let crateIndex = 0; crateIndex < 6; crateIndex += 1) {
      const crateX = -widthMeters / 2 + 0.7 + crateIndex * ((widthMeters - 1.4) / 5);
      const crateMesh = box(1.15, 1.15, 1.0, crateIndex % 2 ? 'wood' : 'woodDark', [crateX, 0.58, 0]);
      crateMesh.rotation.y = (crateIndex % 3 - 1) * 0.14;
      barrier.add(crateMesh);
      if (crateIndex % 2 === 0) {
        barrier.add(box(0.95, 0.95, 0.9, 'woodDark', [crateX, 1.62, -0.1]));
      }
      const stake = spike(0.12, 1.7, 'woodDark', [crateX, 0.8, 0.85]);
      stake.rotation.x = -0.65;
      barrier.add(stake);
    }
    const banner = createBannerPole();
    banner.position.set(0, 0, -0.7);
    barrier.add(banner);
  } else if (bossId === 'hina-lantern-witch') {
    // Lantern seal: stone lanterns + talisman paper curtain. Warm
    // stolen flame, not corruption green.
    for (let lanternIndex = 0; lanternIndex < 5; lanternIndex += 1) {
      const lanternX = -widthMeters / 2 + 0.6 + lanternIndex * ((widthMeters - 1.2) / 4);
      const lantern = createStoneLantern();
      lantern.position.set(lanternX, 0, 0);
      barrier.add(lantern);
    }
    const beam = cylinder(0.05, 0.05, widthMeters, 6, 'woodDark', [0, 2.35, 0]);
    beam.rotation.z = Math.PI / 2;
    barrier.add(beam);
    for (let paperIndex = 0; paperIndex < 11; paperIndex += 1) {
      const paperX = -widthMeters / 2 + 0.4 + paperIndex * ((widthMeters - 0.8) / 10);
      const paper = box(0.3, 0.85, 0.03, 'plaster', [paperX, 1.88, 0.05], 'cloth');
      paper.rotation.z = (paperIndex % 2 ? 1 : -1) * 0.07;
      barrier.add(paper);
      barrier.add(box(0.07, 0.5, 0.04, 'bloodRed', [paperX, 1.9, 0.08], 'cloth'));
    }
  } else {
    // Gantetsu's bramble wall: black thorn grown across the valley.
    for (let thornIndex = 0; thornIndex < 26; thornIndex += 1) {
      const thornX = -widthMeters / 2 + (thornIndex / 25) * widthMeters;
      const heightMeters = 1.6 + ((thornIndex * 37) % 10) / 6;
      const thorn = spike(0.22, heightMeters, thornIndex % 3 ? 'barkDark' : 'forestGreenDark', [
        thornX,
        heightMeters / 2,
        ((thornIndex * 53) % 10) / 10 - 0.5,
      ]);
      thorn.rotation.z = (((thornIndex * 29) % 10) / 10 - 0.5) * 0.7;
      thorn.rotation.x = (((thornIndex * 41) % 10) / 10 - 0.5) * 0.5;
      barrier.add(thorn);
    }
    const vine = cylinder(0.09, 0.11, widthMeters, 6, 'barkDark', [0, 1.15, 0]);
    vine.rotation.z = Math.PI / 2;
    vine.rotation.y = 0.08;
    barrier.add(vine);
    [-widthMeters / 2 + 0.3, widthMeters / 2 - 0.3].forEach((totemX) => {
      barrier.add(cylinder(0.24, 0.3, 2.5, 7, 'woodDark', [totemX, 1.25, 0.3]));
      barrier.add(box(0.55, 0.65, 0.3, 'bloodRed', [totemX, 2.15, 0.42], 'cloth'));
      [-1, 1].forEach((sideSign) => {
        const horn = cone(0.09, 0.55, 5, 'bone', [totemX + sideSign * 0.34, 2.55, 0.42]);
        horn.rotation.z = sideSign * -0.7;
        barrier.add(horn);
      });
    });
  }
  return barrier;
}

function buildGate(
  context: BuildContext,
  definition: ZoneDefinition,
  layout: Act1ZoneLayout,
  zoneGroup: THREE.Group,
): Act1GateHandle | null {
  if (!layout.gate || !definition.nextZoneId) {
    return null;
  }
  const group = new THREE.Group();
  group.position.set(layout.gate.x, 0, layout.gate.z);
  group.name = `${definition.id}-gate-${layout.gate.bossId}`;
  const barrierGroup = buildGateBarrier(layout.gate.bossId);
  group.add(barrierGroup);
  // Flanking torii / posts so the exit reads from down the road.
  const torii = createToriiGate(EXIT_GAP_HALF_WIDTH * 2 + 1.6, 4.1);
  torii.position.z = 1.6;
  group.add(torii);
  zoneGroup.add(group);
  addCollider(context, definition.id, 'landmark', layout.gate.x - (EXIT_GAP_HALF_WIDTH + 0.8), layout.gate.z + 1.6, 0.6, 0.6);
  addCollider(context, definition.id, 'landmark', layout.gate.x + (EXIT_GAP_HALF_WIDTH + 0.8), layout.gate.z + 1.6, 0.6, 0.6);
  const collider = addCollider(
    context,
    definition.id,
    'gate',
    layout.gate.x,
    layout.gate.z,
    EXIT_GAP_HALF_WIDTH * 2 + 0.8,
    1.4,
  );
  return {
    bossId: layout.gate.bossId,
    zoneId: definition.id,
    toZoneId: definition.nextZoneId,
    x: layout.gate.x,
    z: layout.gate.z,
    widthMeters: EXIT_GAP_HALF_WIDTH * 2,
    open: false,
    group,
    barrierGroup,
    collider,
  };
}

interface ExtraNpcSpec {
  npcId: string;
  name: string;
  zoneId: ZoneId;
  kind: Act1NpcKind;
  offsetX: number;
  offsetZ: number;
  facingRadians: number;
  figure: NpcFigureOptions;
  lines: string[];
  linesAfter: string[];
}

// Route NPCs beyond the village hub: Tetsu (Genji's apprentice, held
// at Daigo's watchtower) and Yae (shrine guard at the fallen
// lanterns). Village NPCs reuse slice.ts placements/lines verbatim.
const EXTRA_NPCS: ExtraNpcSpec[] = [
  {
    npcId: 'apprentice-tetsu',
    name: 'Tetsu the Apprentice',
    zoneId: 'ashigaru-watchtower',
    kind: 'quest',
    offsetX: -6.5,
    offsetZ: 2,
    facingRadians: 2.6,
    figure: { robePalette: 'clothGrey', accentPalette: 'leatherBrown', hatStyle: 'topknot', apron: true, scaleFactor: 0.97 },
    lines: [
      'Captain Renjiro? Genji sent you? I did not choose Daigo — his men took me off the road and put a hammer in my hand. Forge or starve, they said.',
      'Beat Daigo and I will run home myself. And I know a side path at the Bramble Gate the oni do not watch.',
    ],
    linesAfter: ['Daigo first. Then I owe Genji an apology and you a blade.'],
  },
  {
    npcId: 'shrine-guard-yae',
    name: 'Shrine Guard Yae',
    zoneId: 'shrine-of-fallen-lanterns',
    kind: 'quest',
    offsetX: -8,
    offsetZ: 6,
    facingRadians: 1.1,
    figure: { robePalette: 'plaster', accentPalette: 'emerald', hatStyle: 'bun', staff: true },
    lines: [
      'Stop. Count the lit lanterns, traveler. Yesterday there were forty. Today thirty-nine. She blows one out each night and wears our maiden\'s face to do it.',
      'If you go north, do not answer if the maiden calls your name. The real Hina has been dead a year. I lit her lantern myself.',
    ],
    linesAfter: ['Thirty-nine. Hurry, before it is thirty-eight.'],
  },
];

const VILLAGE_NPC_NAMES: Record<string, string> = {
  'elder-matsu': 'Elder Matsu',
  'merchant-toma': 'Merchant Toma',
  'blacksmith-genji': 'Genji the Blacksmith',
  'shrine-keeper-aoi': 'Aoi, Shrine Keeper',
  'innkeeper-sayo': 'Innkeeper Sayo',
};

function buildNpcs(
  context: BuildContext,
  layoutsById: Map<ZoneId, Act1ZoneLayout>,
  zoneGroups: Map<ZoneId, THREE.Group>,
): Act1NpcPlacement[] {
  const npcs: Act1NpcPlacement[] = [];
  const addNpc = (
    npcId: string,
    name: string,
    zoneId: ZoneId,
    kind: Act1NpcKind,
    positionX: number,
    positionZ: number,
    facingRadians: number,
    figureOptions: NpcFigureOptions,
    lines: string[],
    linesAfter: string[],
  ): void => {
    const figure = createNpcFigure(figureOptions);
    figure.position.set(positionX, 0, positionZ);
    figure.rotation.y = facingRadians;
    figure.name = `npc-${npcId}`;
    (zoneGroups.get(zoneId) as THREE.Group).add(figure);
    let marker: THREE.Mesh | null = null;
    if (kind !== 'flavor') {
      marker = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.13),
        emissiveMaterial('goldBright', 1.6),
      );
      marker.position.set(positionX, 2.35, positionZ);
      marker.name = 'npc-marker';
      (zoneGroups.get(zoneId) as THREE.Group).add(marker);
    }
    addCollider(context, zoneId, 'npc', positionX, positionZ, 0.55, 0.55);
    npcs.push({
      npcId,
      name,
      zoneId,
      kind,
      x: positionX,
      z: positionZ,
      facingRadians,
      group: figure,
      marker,
      lines,
      linesAfter,
    });
  };

  // Slice village coordinates were authored around plaza center
  // z=17.5; the full-world village is centered on the origin.
  SLICE_NPCS.forEach((placement) => {
    addNpc(
      placement.npcId,
      VILLAGE_NPC_NAMES[placement.npcId] ?? placement.npcId,
      'emberfall-village',
      placement.kind,
      placement.x,
      placement.z - 17.5,
      placement.facingRadians,
      placement.figure,
      placement.lines,
      placement.linesAfter,
    );
  });
  EXTRA_NPCS.forEach((spec) => {
    const layout = layoutsById.get(spec.zoneId) as Act1ZoneLayout;
    addNpc(
      spec.npcId,
      spec.name,
      spec.zoneId,
      spec.kind,
      layout.center.x + spec.offsetX,
      layout.center.z + spec.offsetZ,
      spec.facingRadians,
      spec.figure,
      spec.lines,
      spec.linesAfter,
    );
  });
  return npcs;
}

// Secret puzzle props: 3 bells (sunken shrine), 4 lanterns (moonlit
// clearing), 3 web-sealed barrels (root cellar).
function buildPuzzleProps(
  context: BuildContext,
  layoutsById: Map<ZoneId, Act1ZoneLayout>,
  zoneGroups: Map<ZoneId, THREE.Group>,
  bellSway: Array<{ pivot: THREE.Group; ringAtSeconds: number }>,
  clock: { elapsedSeconds: number },
): Act1PuzzleProp[] {
  const puzzleProps: Act1PuzzleProp[] = [];

  // --- Sunken Bell Shrine: ring small, large, medium. ---
  const bellLayout = layoutsById.get('sunken-bell-shrine') as Act1ZoneLayout;
  const bellGroup = zoneGroups.get('sunken-bell-shrine') as THREE.Group;
  const bellSpecs: Array<{ sizeLabel: string; orderIndex: number; scaleFactor: number; offsetX: number; offsetZ: number }> = [
    { sizeLabel: 'small', orderIndex: 0, scaleFactor: 0.75, offsetX: -6, offsetZ: 7 },
    { sizeLabel: 'medium', orderIndex: 2, scaleFactor: 1.0, offsetX: 7, offsetZ: 6 },
    { sizeLabel: 'large', orderIndex: 1, scaleFactor: 1.35, offsetX: 2, offsetZ: -8 },
  ];
  bellSpecs.forEach((spec) => {
    const positionX = bellLayout.center.x + spec.offsetX;
    const positionZ = bellLayout.center.z + spec.offsetZ;
    const group = new THREE.Group();
    group.position.set(positionX, 0, positionZ);
    group.name = `puzzle-bell-${spec.sizeLabel}`;
    [-0.85, 0.85].forEach((postX) => {
      group.add(box(0.22, 2.3, 0.22, 'woodDark', [postX, 1.15, 0]));
    });
    group.add(box(2.2, 0.24, 0.3, 'toriiRedDark', [0, 2.32, 0]));
    const pivot = new THREE.Group();
    pivot.position.y = 2.2;
    const bellBody = cylinder(0.34, 0.52, 0.85, 10, 'goldDull', [0, -0.55, 0], 'metal');
    pivot.add(bellBody);
    pivot.add(ball(0.34, 0.22, 0.34, 'goldBright', [0, -0.14, 0], 'metal', 10, 7));
    const bellRim = torus(0.5, 0.06, 'goldBright', [0, -0.96, 0], 'metal');
    bellRim.rotation.x = Math.PI / 2;
    pivot.add(bellRim);
    pivot.add(ball(0.11, 0.14, 0.11, 'ironDark', [0, -1.05, 0], 'metal', 7, 6));
    group.add(pivot);
    group.scale.setScalar(spec.scaleFactor);
    bellGroup.add(group);
    addCollider(context, 'sunken-bell-shrine', 'landmark', positionX, positionZ, 1.9 * spec.scaleFactor, 0.8);
    const sway = { pivot, ringAtSeconds: -100 };
    bellSway.push(sway);
    puzzleProps.push({
      id: `sunken-bell-${spec.sizeLabel}`,
      zoneId: 'sunken-bell-shrine',
      kind: 'bell',
      label: `${spec.sizeLabel} shrine bell`,
      x: positionX,
      z: positionZ,
      group,
      orderIndex: spec.orderIndex,
      sizeLabel: spec.sizeLabel,
      ring: () => {
        sway.ringAtSeconds = clock.elapsedSeconds;
      },
    });
  });

  // --- Moonlit Clearing: light all four lanterns at once. ---
  const moonlitLayout = layoutsById.get('moonlit-bamboo-clearing') as Act1ZoneLayout;
  const moonlitGroup = zoneGroups.get('moonlit-bamboo-clearing') as THREE.Group;
  for (let lanternIndex = 0; lanternIndex < 4; lanternIndex += 1) {
    const angle = (lanternIndex / 4) * Math.PI * 2 + Math.PI / 4;
    const positionX = moonlitLayout.center.x + Math.cos(angle) * 8.5;
    const positionZ = moonlitLayout.center.z + Math.sin(angle) * 8.5;
    const lantern = createStoneLantern();
    lantern.position.set(positionX, 0, positionZ);
    lantern.rotation.y = -angle;
    lantern.name = `puzzle-lantern-${lanternIndex + 1}`;
    // Start unlit: hide flame/glow/pool until the engine ignites it.
    const flameParts: THREE.Object3D[] = [];
    lantern.traverse((child) => {
      if (child.name === 'lantern-flame' || child.name === 'lantern-glow' || child.name === 'lantern-pool') {
        child.visible = false;
        flameParts.push(child);
      }
    });
    moonlitGroup.add(lantern);
    addCollider(context, 'moonlit-bamboo-clearing', 'landmark', positionX, positionZ, 0.7, 0.7);
    const puzzleProp: Act1PuzzleProp = {
      id: `moonlit-lantern-${lanternIndex + 1}`,
      zoneId: 'moonlit-bamboo-clearing',
      kind: 'lantern',
      label: `stone lantern ${lanternIndex + 1}`,
      x: positionX,
      z: positionZ,
      group: lantern,
      lit: false,
      setLit: (lit: boolean) => {
        puzzleProp.lit = lit;
        flameParts.forEach((part) => {
          part.visible = lit;
        });
      },
    };
    puzzleProps.push(puzzleProp);
  }

  // --- Root Cellar: break the three web-sealed sake barrels. ---
  const cellarLayout = layoutsById.get('root-cellar') as Act1ZoneLayout;
  const cellarGroup = zoneGroups.get('root-cellar') as THREE.Group;
  const barrelOffsets: Array<[number, number]> = [
    [-8, -7],
    [7, -4],
    [-4, 8],
  ];
  barrelOffsets.forEach(([offsetX, offsetZ], barrelIndex) => {
    const positionX = cellarLayout.center.x + offsetX;
    const positionZ = cellarLayout.center.z + offsetZ;
    const prop = createDestructible('barrel');
    prop.group.position.set(positionX, 0, positionZ);
    prop.group.name = `puzzle-barrel-${barrelIndex + 1}`;
    // Silk web sealing the barrel: translucent sheet + strand spokes.
    const webMaterial = new THREE.MeshBasicMaterial({
      color: 0xd8d4c8,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const webSheet = new THREE.Mesh(new THREE.CircleGeometry(0.72, 9), webMaterial);
    webSheet.position.set(0, 0.55, 0.3);
    webSheet.rotation.x = -0.35;
    prop.group.add(webSheet);
    for (let strandIndex = 0; strandIndex < 6; strandIndex += 1) {
      const angle = (strandIndex / 6) * Math.PI * 2;
      const strand = box(0.025, 1.15, 0.025, 'plaster', [
        Math.cos(angle) * 0.3,
        0.55 + Math.sin(angle) * 0.28,
        0.34,
      ], 'cloth');
      strand.rotation.z = angle + Math.PI / 2;
      prop.group.add(strand);
    }
    cellarGroup.add(prop.group);
    puzzleProps.push({
      id: `root-cellar-barrel-${barrelIndex + 1}`,
      zoneId: 'root-cellar',
      kind: 'barrel',
      label: `web-sealed sake barrel ${barrelIndex + 1}`,
      x: positionX,
      z: positionZ,
      group: prop.group,
      prop,
    });
  });

  return puzzleProps;
}

// --- Themed zone dressing ---
// Each builder receives world-space helpers via layout offsets. Local
// coordinates: dx east of center, dz south of center (north = -dz).

interface ZoneBuilderArgs {
  context: BuildContext;
  definition: ZoneDefinition;
  layout: Act1ZoneLayout;
  group: THREE.Group;
  rng: Rng;
}

function localX(args: ZoneBuilderArgs, offsetX: number): number {
  return args.layout.center.x + offsetX;
}

function localZ(args: ZoneBuilderArgs, offsetZ: number): number {
  return args.layout.center.z + offsetZ;
}

function placeLocal(
  args: ZoneBuilderArgs,
  object: THREE.Object3D,
  offsetX: number,
  offsetZ: number,
  rotationY = 0,
  scaleFactor = 1,
): THREE.Object3D {
  return place(args.group, object, localX(args, offsetX), localZ(args, offsetZ), rotationY, scaleFactor);
}

function colliderLocal(
  args: ZoneBuilderArgs,
  kind: Act1Collider['kind'],
  offsetX: number,
  offsetZ: number,
  widthMeters: number,
  depthMeters: number,
): void {
  addCollider(args.context, args.definition.id, kind, localX(args, offsetX), localZ(args, offsetZ), widthMeters, depthMeters);
}

function lanternLocal(args: ZoneBuilderArgs, offsetX: number, offsetZ: number, rotationY = 0, toppled = false): void {
  addLantern(args.context, args.group, localX(args, offsetX), localZ(args, offsetZ), rotationY, toppled);
}

function torchLocal(args: ZoneBuilderArgs, offsetX: number, offsetZ: number): void {
  addTorch(args.context, args.group, localX(args, offsetX), localZ(args, offsetZ));
}

function treeLine(args: ZoneBuilderArgs, kind: 'pine' | 'dead' | 'detailed', count: number, insetMeters: number): void {
  const halfWidth = args.definition.worldSizeMeters.width / 2 - insetMeters;
  const halfDepth = args.definition.worldSizeMeters.depth / 2 - insetMeters;
  for (let treeIndex = 0; treeIndex < count; treeIndex += 1) {
    const fraction = count === 1 ? 0.5 : treeIndex / (count - 1);
    const side = treeIndex % 2 === 0 ? -1 : 1;
    const offsetX = side * (halfWidth - args.rng() * 2.5);
    const offsetZ = -halfDepth + fraction * halfDepth * 2 + (args.rng() - 0.5) * 3;
    const scaleFactor = 0.95 + args.rng() * 0.55;
    const tree =
      kind === 'pine'
        ? createPineTree(scaleFactor)
        : kind === 'detailed'
          ? createDetailedPine(scaleFactor, seededRng(700 + treeIndex * 13))
          : createDeadTree();
    placeLocal(args, tree, offsetX, offsetZ, args.rng() * Math.PI * 2, kind === 'dead' ? scaleFactor * 1.25 : 1);
    colliderLocal(args, 'landmark', offsetX, offsetZ, 0.7, 0.7);
  }
}

function bonePile(args: ZoneBuilderArgs, offsetX: number, offsetZ: number, scaleFactor = 1): void {
  const pile = new THREE.Group();
  for (let boneIndex = 0; boneIndex < 7; boneIndex += 1) {
    const angle = (boneIndex / 7) * Math.PI * 2;
    const rib = torus(0.42, 0.045, boneIndex % 2 ? 'bone' : 'bonePale', [
      Math.cos(angle) * 0.3,
      0.22,
      Math.sin(angle) * 0.3,
    ]);
    rib.rotation.y = angle;
    rib.rotation.x = 0.4;
    pile.add(rib);
    const shard = cone(0.07, 0.55, 5, 'bonePale', [Math.cos(angle + 0.5) * 0.55, 0.16, Math.sin(angle + 0.5) * 0.55]);
    shard.rotation.z = Math.PI / 2.3;
    shard.rotation.y = angle;
    pile.add(shard);
  }
  pile.add(ball(0.26, 0.22, 0.32, 'bone', [0, 0.24, 0], 'matte', 8, 6));
  placeLocal(args, pile, offsetX, offsetZ, args.rng() * Math.PI, scaleFactor);
}

function corruptionCracks(args: ZoneBuilderArgs, count: number, spreadMeters: number): void {
  for (let crackIndex = 0; crackIndex < count; crackIndex += 1) {
    const angle = args.rng() * Math.PI * 2;
    const distance = 3 + args.rng() * spreadMeters;
    const crackX = Math.cos(angle) * distance;
    const crackZ = Math.sin(angle) * distance * 0.8;
    const crack = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.03, 1.4 + args.rng() * 2.2),
      args.context.corruptionMaterial,
    );
    crack.position.set(localX(args, crackX), 0.045, localZ(args, crackZ));
    crack.rotation.y = args.rng() * Math.PI;
    crack.name = 'corruption-crack';
    args.group.add(crack);
    if (crackIndex % 4 === 0) {
      const glow = createGlowSprite(PALETTE.corruptionGreen, 1.6, 0.32);
      glow.position.set(localX(args, crackX), 0.5, localZ(args, crackZ));
      args.group.add(glow);
    }
  }
}

function scarecrow(args: ZoneBuilderArgs, offsetX: number, offsetZ: number, rotationY: number): void {
  const figure = new THREE.Group();
  figure.add(cylinder(0.05, 0.06, 2.1, 6, 'woodDark', [0, 1.05, 0]));
  const crossbar = cylinder(0.04, 0.04, 1.5, 5, 'woodDark', [0, 1.62, 0]);
  crossbar.rotation.z = Math.PI / 2;
  figure.add(crossbar);
  figure.add(box(0.62, 0.85, 0.2, 'clothGrey', [0, 1.28, 0], 'cloth'));
  figure.add(ball(0.2, 0.23, 0.2, 'thatch', [0, 1.98, 0], 'cloth', 7, 6));
  const hat = cone(0.36, 0.2, 8, 'thatchDark', [0, 2.18, 0]);
  hat.rotation.z = 0.16;
  figure.add(hat);
  [-1, 1].forEach((sideSign) => {
    const sleeve = box(0.62, 0.18, 0.16, 'clothFaded', [sideSign * 0.55, 1.58, 0], 'cloth');
    sleeve.rotation.z = sideSign * -0.28;
    figure.add(sleeve);
  });
  placeLocal(args, figure, offsetX, offsetZ, rotationY);
  colliderLocal(args, 'landmark', offsetX, offsetZ, 0.5, 0.5);
}

function buildVillage(args: ZoneBuilderArgs): void {
  const houses: Array<[number, number, number, number, number]> = [
    [-11, -2, Math.PI / 2, 4.6, 3.8],
    [11.5, -4, -Math.PI / 2, 4.4, 3.6],
    [-11.5, 6, Math.PI / 2, 4.8, 3.8],
    [12, 6, -Math.PI / 2, 5.2, 4.2], // inn
    [-10.5, -10, Math.PI / 2 - 0.2, 4.0, 3.4],
    [11, 13, -Math.PI / 2 + 0.15, 4.4, 3.6],
    [-12, 14, Math.PI / 2, 4.2, 3.6],
  ];
  houses.forEach(([houseX, houseZ, rotationY, width, depth]) => {
    placeLocal(args, createVillageHouse({ widthMeters: width, depthMeters: depth }), houseX, houseZ, rotationY);
    colliderLocal(args, 'landmark', houseX, houseZ, width * 0.92, width * 0.92);
  });
  placeLocal(args, createMarketStall(), -4.6, -3.6, 0.35);
  colliderLocal(args, 'landmark', -4.6, -3.1, 2.8, 1.2);
  placeLocal(args, createForge(), 5.2, -4.4, -0.5);
  colliderLocal(args, 'landmark', 5.4, -4.9, 3.1, 1.7);
  // North torii (exit) + warm lantern rows along plaza and road.
  placeLocal(args, createToriiGate(6.4, 4.0), 0, -19.5);
  colliderLocal(args, 'landmark', -3.2, -19.5, 0.6, 0.6);
  colliderLocal(args, 'landmark', 3.2, -19.5, 0.6, 0.6);
  const lanternOffsets: Array<[number, number]> = [
    [-3.4, 10], [3.4, 10], [-3.4, 3], [3.4, 3], [-3.4, -4], [3.4, -8],
    [-3.4, -12], [3.4, -16], [-7.5, 16.5], [7.5, 16.5],
  ];
  lanternOffsets.forEach(([lanternX, lanternZ]) => lanternLocal(args, lanternX, lanternZ));
  placeLocal(args, createStoneWell(), 7.6, 1.5);
  colliderLocal(args, 'landmark', 7.6, 1.5, 1.5, 1.5);
  placeLocal(args, createHandCart(), -6.8, 0.5, 0.85);
  placeLocal(args, createWoodPile(), 7.8, -7.5, -0.4);
  placeLocal(args, createSackPile(), -7.2, -6.5);
  [[-5, 12.5, 0.5], [5.2, 8, -0.6], [-5.4, -9, 0.9], [5, -13, -0.9]].forEach(([bannerX, bannerZ, bannerRotation]) => {
    placeLocal(args, createBannerPole(), bannerX, bannerZ, bannerRotation);
  });
  // Root-cellar entrance: trapdoor + root-choked storehouse east.
  const trapdoor = box(1.7, 0.14, 1.7, 'woodDark', [localX(args, 17.5), 0.08, localZ(args, 6)]);
  trapdoor.rotation.y = 0.2;
  args.group.add(trapdoor);
  const trapGlow = createLightPool(PALETTE.firelightDeep, 1.5, 0.25);
  trapGlow.position.set(localX(args, 17.5), 0.05, localZ(args, 6));
  args.group.add(trapGlow);
  torchLocal(args, 16.2, 4.2);
  torchLocal(args, 18.8, 7.8);
  // Fences + pines + crows close the hub in.
  [[-8, -16, Math.PI / 2, 8], [8, -16, Math.PI / 2, 8], [-8, 17, 0, 7], [8, 17, 0, 7]].forEach(
    ([fenceX, fenceZ, rotationY, length]) => {
      placeLocal(args, createFenceSegment(length), fenceX, fenceZ, rotationY);
    },
  );
  treeLine(args, 'detailed', 12, 2.2);
  [[-11, 4.6, -2, 0.8], [12, 4.8, 6, -1.2], [-3.2, 4.35, -19.5, 2.6]].forEach(([crowX, crowY, crowZ, crowRotation]) => {
    const crow = createCrow();
    crow.position.set(localX(args, crowX), crowY, localZ(args, crowZ));
    crow.rotation.y = crowRotation;
    args.group.add(crow);
  });
  args.group.add(
    createCobbleSurface(
      { minX: -8.2, maxX: 8.2, minZ: localZ(args, -13), maxZ: localZ(args, 13) },
      0.62,
      args.rng,
      (pointX, pointZ) => houses.some(([houseX, houseZ]) => Math.abs(pointX - houseX) < 3 && Math.abs(pointZ - localZ(args, houseZ)) < 3),
    ),
  );
}

function buildOutskirts(args: ZoneBuilderArgs): void {
  // River band across the zone, old bridge at the road (Kiba north).
  const riverOffsetZ = -2;
  const river = new THREE.Mesh(
    new THREE.BoxGeometry(args.definition.worldSizeMeters.width, 0.08, 5.6),
    material('waterDark'),
  );
  river.position.set(args.layout.center.x, -0.02, localZ(args, riverOffsetZ));
  river.receiveShadow = true;
  args.group.add(river);
  [-22, -13, 12, 21].forEach((streakX, streakIndex) => {
    const streak = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.04, 0.36), material('waterPale'));
    streak.position.set(localX(args, streakX), 0.03, localZ(args, riverOffsetZ - 1.4 + streakIndex * 0.9));
    args.group.add(streak);
  });
  placeLocal(args, createOldBridge(7.2, 4.4), 0, riverOffsetZ);
  colliderLocal(args, 'water', -(2.2 + 17), riverOffsetZ, 34, 5.6);
  colliderLocal(args, 'water', 2.2 + 17, riverOffsetZ, 34, 5.6);
  colliderLocal(args, 'landmark', -2.3, riverOffsetZ, 0.35, 7.4);
  colliderLocal(args, 'landmark', 2.3, riverOffsetZ, 0.35, 7.4);
  args.group.add(
    createReedBeds(
      { minX: args.layout.bounds.minX + 2, maxX: args.layout.bounds.maxX - 2, minZ: localZ(args, riverOffsetZ - 3.4), maxZ: localZ(args, riverOffsetZ - 2.4) },
      110,
      args.rng,
      (pointX) => Math.abs(pointX) < 3,
    ),
  );
  args.group.add(
    createReedBeds(
      { minX: args.layout.bounds.minX + 2, maxX: args.layout.bounds.maxX - 2, minZ: localZ(args, riverOffsetZ + 2.4), maxZ: localZ(args, riverOffsetZ + 3.4) },
      110,
      args.rng,
      (pointX) => Math.abs(pointX) < 3,
    ),
  );
  // Muddy fields: broken fences, scarecrow, cart, hay-dark mounds.
  [[-9, 10, 0.2, 9], [10, 8, -0.15, 10], [-12, 17, 0.05, 11], [13, 16, 0, 9], [-8, -12, 0.3, 7], [9, -14, -0.2, 8]].forEach(
    ([fenceX, fenceZ, rotationY, length]) => {
      placeLocal(args, createFenceSegment(length), fenceX, fenceZ, rotationY);
    },
  );
  scarecrow(args, -13, 13, 0.5);
  scarecrow(args, 15, -10, -0.7);
  placeLocal(args, createHandCart(), 6.5, 13, -0.6);
  placeLocal(args, createWoodPile(), -6, 18, 0.4);
  [[-18, 4], [19, 2], [-16, -17], [17, -19]].forEach(([boulderX, boulderZ], boulderIndex) => {
    placeLocal(args, createMossBoulder(1.1, seededRng(310 + boulderIndex)), boulderX, boulderZ, boulderIndex);
    colliderLocal(args, 'landmark', boulderX, boulderZ, 1.6, 1.6);
  });
  bonePile(args, -7, -18, 1.15);
  bonePile(args, 8, -20, 0.9);
  lanternLocal(args, -3.4, 14);
  lanternLocal(args, 3.4, 6);
  lanternLocal(args, -3.4, -8.5);
  torchLocal(args, -4.6, -16);
  torchLocal(args, 4.6, -16);
  treeLine(args, 'dead', 10, 2.4);
  treeLine(args, 'pine', 6, 3.4);
}

function buildBambooThicket(args: ZoneBuilderArgs): void {
  const { bounds } = args.layout;
  // Bamboo walls both sides of the road + deep groves at the edges.
  const groveAreas: Array<[number, number, number, number, number]> = [
    [bounds.minX + 1, -7, bounds.minZ + 1, bounds.maxZ - 1, 420],
    [7, bounds.maxX - 1, bounds.minZ + 1, bounds.maxZ - 1, 420],
    [-7, -4.2, bounds.minZ + 4, bounds.maxZ - 4, 110],
    [4.2, 7, bounds.minZ + 4, bounds.maxZ - 4, 110],
  ];
  groveAreas.forEach(([minX, maxX, minZ, maxZ, stalkCount]) => {
    args.group.add(
      createBambooGrove({ minX, maxX, minZ, maxZ }, Math.round(stalkCount * args.context.scatterDensity), args.rng),
    );
  });
  // Moonlit clearing branch west: pale torii in a bamboo break.
  const branchZ = -4;
  const branchTorii = createToriiGate(5.6, 3.8);
  branchTorii.position.set(bounds.minX + 1.2, 0, localZ(args, branchZ));
  branchTorii.rotation.y = Math.PI / 2;
  args.group.add(branchTorii);
  const moonPool = createLightPool(0xdfe9f2, 3.2, 0.28);
  moonPool.position.set(bounds.minX + 3.4, 0.05, localZ(args, branchZ));
  args.group.add(moonPool);
  lanternLocal(args, -3.6, 18);
  lanternLocal(args, 3.6, 8);
  lanternLocal(args, -3.6, -10);
  lanternLocal(args, 3.6, -20);
  placeLocal(args, createShrineStones(), 5.2, 14, -0.5);
  placeLocal(args, createShrineStones(), -5.4, -16, 0.5);
  placeLocal(args, createFallenLog(3.2), -5.8, 2, 0.7);
  placeLocal(args, createFallenLog(2.7), 6, -13, -0.5);
  [[-9, 20], [10, 12], [-11, -22], [12, -6]].forEach(([boulderX, boulderZ], boulderIndex) => {
    placeLocal(args, createMossBoulder(1.2, seededRng(410 + boulderIndex)), boulderX, boulderZ, boulderIndex * 1.3);
    colliderLocal(args, 'landmark', boulderX, boulderZ, 1.7, 1.7);
  });
  args.context.shaftAreas.push(
    { x: localX(args, -6), z: localZ(args, 10) },
    { x: localX(args, 6), z: localZ(args, -2) },
    { x: localX(args, -6), z: localZ(args, -18) },
  );
}

function buildHowlingHollow(args: ZoneBuilderArgs): void {
  // Wolf den mound north-west, bone piles, dragged-in armor scraps.
  const den = ball(4.6, 2.1, 3.6, 'barkDark', [localX(args, -13), 0.7, localZ(args, -13)], 'matte', 9, 7);
  args.group.add(den);
  const denMouth = ball(1.15, 0.95, 0.5, 'clothBlack', [localX(args, -10.2), 0.75, localZ(args, -11.2)], 'matte', 8, 6);
  args.group.add(denMouth);
  colliderLocal(args, 'landmark', -13, -13, 7.5, 6);
  bonePile(args, -6, -8, 1.3);
  bonePile(args, 7, -14, 1.1);
  bonePile(args, -11, 6, 0.95);
  bonePile(args, 12, 10, 1.2);
  bonePile(args, 4, 17, 0.85);
  // Dragged-in armor: bent plates + a fallen banner.
  [[-4, -4, 0.6], [5.5, -7, -0.4], [-8, 12, 1.1]].forEach(([plateX, plateZ, plateRotation]) => {
    const plateMesh = box(0.85, 0.12, 1.05, 'steelDark', [localX(args, plateX), 0.14, localZ(args, plateZ)], 'metal');
    plateMesh.rotation.set(0.25, plateRotation, 0.18);
    args.group.add(plateMesh);
    const helmet = ball(0.26, 0.22, 0.26, 'iron', [localX(args, plateX + 0.7), 0.18, localZ(args, plateZ + 0.4)], 'metal', 8, 6);
    args.group.add(helmet);
  });
  placeLocal(args, createBannerPole(), 9, -4, 2.8);
  placeLocal(args, createFallenLog(3.6), -7, 15, 1.2);
  placeLocal(args, createFallenLog(2.8), 11, -18, 0.3);
  torchLocal(args, -4.4, -18);
  torchLocal(args, 4.4, -18);
  lanternLocal(args, -3.5, 8, 0, true);
  lanternLocal(args, 3.5, -2);
  treeLine(args, 'dead', 14, 2.2);
  const { bounds } = args.layout;
  args.group.add(createBambooGrove(
    { minX: bounds.minX + 1, maxX: -16, minZ: bounds.minZ + 2, maxZ: bounds.maxZ - 2 },
    Math.round(150 * args.context.scatterDensity),
    args.rng,
  ));
  args.group.add(createBambooGrove(
    { minX: 16, maxX: bounds.maxX - 1, minZ: bounds.minZ + 2, maxZ: bounds.maxZ - 2 },
    Math.round(150 * args.context.scatterDensity),
    args.rng,
  ));
}

function buildTerraces(args: ZoneBuilderArgs): void {
  // Flooded terrace steps east/west of the causeway road.
  for (let stepIndex = 0; stepIndex < 7; stepIndex += 1) {
    const stepZ = -24 + stepIndex * 7.5;
    [-1, 1].forEach((sideSign) => {
      const water = new THREE.Mesh(new THREE.BoxGeometry(30, 0.07, 6.4), material(stepIndex % 2 ? 'waterDark' : 'waterPale'));
      water.position.set(localX(args, sideSign * 21), 0.02 + (stepIndex % 3) * 0.015, localZ(args, stepZ));
      water.receiveShadow = true;
      args.group.add(water);
      const bund = box(30, 0.34, 0.55, 'mossStone', [localX(args, sideSign * 21), 0.17, localZ(args, stepZ + 3.4)]);
      args.group.add(bund);
    });
  }
  args.group.add(createReedBeds(
    { minX: args.layout.bounds.minX + 3, maxX: -5, minZ: args.layout.bounds.minZ + 3, maxZ: args.layout.bounds.maxZ - 3 },
    160, args.rng, () => false,
  ));
  args.group.add(createReedBeds(
    { minX: 5, maxX: args.layout.bounds.maxX - 3, minZ: args.layout.bounds.minZ + 3, maxZ: args.layout.bounds.maxZ - 3 },
    160, args.rng, () => false,
  ));
  // Rotting waterwheel east.
  const wheel = new THREE.Group();
  const wheelRim = torus(1.9, 0.14, 'woodDark', [0, 2.0, 0]);
  wheel.add(wheelRim);
  for (let spokeIndex = 0; spokeIndex < 6; spokeIndex += 1) {
    const spoke = box(0.12, 3.7, 0.12, 'wood', [0, 2.0, 0]);
    spoke.rotation.z = (spokeIndex / 6) * Math.PI;
    wheel.add(spoke);
    const paddleAngle = (spokeIndex / 6) * Math.PI * 2;
    wheel.add(box(0.7, 0.5, 0.08, 'woodDark', [Math.cos(paddleAngle) * 1.9, 2.0 + Math.sin(paddleAngle) * 1.9, 0]));
  }
  [-0.55, 0.55].forEach((legZ) => {
    const leg = box(0.2, 2.4, 0.2, 'woodDark', [0, 1.0, legZ]);
    leg.rotation.z = 0.22;
    wheel.add(leg);
  });
  wheel.rotation.y = Math.PI / 2;
  wheel.rotation.z = 0.06;
  placeLocal(args, wheel, 13, 8);
  colliderLocal(args, 'landmark', 13, 8, 1.6, 4.2);
  scarecrow(args, -12, -8, 0.8);
  scarecrow(args, 16, -16, -0.5);
  scarecrow(args, -18, 14, 0.2);
  // Sunken bell shrine branch east: drowned torii in the mud.
  const branchTorii = createToriiGate(5.6, 3.8);
  branchTorii.position.set(args.layout.bounds.maxX - 1.2, -0.35, localZ(args, -6));
  branchTorii.rotation.y = Math.PI / 2;
  branchTorii.rotation.z = 0.05;
  args.group.add(branchTorii);
  lanternLocal(args, -3.6, 20);
  lanternLocal(args, 3.6, 10, 0, true);
  lanternLocal(args, -3.6, -14);
  torchLocal(args, -4.4, -21);
  torchLocal(args, 4.4, -21);
  treeLine(args, 'dead', 8, 2.6);
}

function buildWatchtower(args: ZoneBuilderArgs): void {
  // Leaning wooden watchtower on European stone footings, NW ridge.
  const tower = new THREE.Group();
  tower.add(box(4.6, 0.9, 4.6, 'stoneDark', [0, 0.45, 0]));
  tower.add(box(3.9, 0.7, 3.9, 'stone', [0, 1.2, 0]));
  [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]].forEach(([legX, legZ]) => {
    const leg = cylinder(0.17, 0.22, 6.4, 7, 'woodDark', [legX, 4.4, legZ]);
    leg.rotation.z = legX > 0 ? -0.05 : 0.05;
    tower.add(leg);
  });
  [2.8, 4.6, 6.4].forEach((braceY) => {
    tower.add(box(3.6, 0.18, 0.18, 'wood', [0, braceY, -1.55]));
    tower.add(box(3.6, 0.18, 0.18, 'wood', [0, braceY, 1.55]));
    tower.add(box(0.18, 0.18, 3.6, 'wood', [-1.55, braceY, 0]));
    tower.add(box(0.18, 0.18, 3.6, 'wood', [1.55, braceY, 0]));
  });
  tower.add(box(4.4, 0.24, 4.4, 'woodDark', [0, 7.6, 0])); // platform
  [[-2.05, 0], [2.05, 0]].forEach(([railX, railZ]) => {
    tower.add(box(0.12, 0.95, 4.3, 'wood', [railX, 8.2, railZ]));
  });
  tower.add(box(4.3, 0.95, 0.12, 'wood', [0, 8.2, -2.05]));
  [[-1.8, -1.8], [1.8, -1.8], [-1.8, 1.8], [1.8, 1.8]].forEach(([postX, postZ]) => {
    tower.add(cylinder(0.09, 0.11, 2.0, 6, 'woodDark', [postX, 8.7, postZ]));
  });
  const roof = cone(3.5, 1.7, 4, 'thatchDark', [0, 10.4, 0]);
  roof.rotation.y = Math.PI / 4;
  tower.add(roof);
  const towerLantern = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.4, 0.34), emissiveMaterial('firelightAmber', 2.0));
  towerLantern.position.set(0, 8.9, 0);
  towerLantern.name = 'lantern-flame';
  tower.add(towerLantern);
  const towerGlow = createGlowSprite(PALETTE.firelightAmber, 2.6, 0.5);
  towerGlow.position.copy(towerLantern.position);
  tower.add(towerGlow);
  tower.rotation.z = 0.018; // the lean
  placeLocal(args, tower, -11, -8, 0.35);
  colliderLocal(args, 'landmark', -11, -8, 4.8, 4.8);
  addLightAnchor(args.context, localX(args, -11), 8.9, localZ(args, -8), true);
  // Deserter camp: tents (house shells), forge, banners, barricades.
  placeLocal(args, createVillageHouse({ widthMeters: 3.6, depthMeters: 3.0, wallHeightMeters: 1.7 }), 10, 6, -Math.PI / 2);
  colliderLocal(args, 'landmark', 10, 6, 3.6, 3.6);
  placeLocal(args, createVillageHouse({ widthMeters: 3.4, depthMeters: 2.8, wallHeightMeters: 1.6 }), 12, -6, -Math.PI / 2 + 0.3);
  colliderLocal(args, 'landmark', 12, -6, 3.4, 3.4);
  placeLocal(args, createForge(), 6.5, -1, -0.9);
  colliderLocal(args, 'landmark', 6.5, -1, 3.0, 1.8);
  placeLocal(args, createHandCart(), -6, 10, 0.4);
  placeLocal(args, createWoodPile(), 8, 12, 0.2);
  placeLocal(args, createSackPile(), -8, -1);
  [[-4.5, 16, 0.4], [4.8, 14, -0.5], [-4.8, -14, 0.7], [5, -18, -0.7]].forEach(([bannerX, bannerZ, bannerRotation]) => {
    placeLocal(args, createBannerPole(), bannerX, bannerZ, bannerRotation);
  });
  lanternLocal(args, -3.6, 20);
  lanternLocal(args, 3.6, 4);
  torchLocal(args, -4.4, -20);
  torchLocal(args, 4.4, -20);
  treeLine(args, 'detailed', 12, 2.4);
  args.group.add(createCobbleSurface(
    { minX: -2.5, maxX: 2.5, minZ: args.layout.bounds.minZ + 2, maxZ: args.layout.bounds.maxZ - 2 },
    0.7, args.rng, () => false,
  ));
}

function buildShrine(args: ZoneBuilderArgs): void {
  // Shrine building west, torii south, rows of fallen lanterns.
  placeLocal(args, createVillageHouse({ widthMeters: 5.4, depthMeters: 4.2, wallHeightMeters: 2.5, roofPalette: 'stoneDark' }), -12, -6, Math.PI / 2);
  colliderLocal(args, 'landmark', -12, -6, 5.2, 5.2);
  placeLocal(args, createToriiGate(6.8, 4.3), 0, 20);
  colliderLocal(args, 'landmark', -3.4, 20, 0.6, 0.6);
  colliderLocal(args, 'landmark', 3.4, 20, 0.6, 0.6);
  for (let rowIndex = 0; rowIndex < 6; rowIndex += 1) {
    const rowZ = 15 - rowIndex * 6;
    lanternLocal(args, -3.8, rowZ, 0, rowIndex === 2);
    lanternLocal(args, 3.8, rowZ - 2.5, 0, rowIndex === 4);
    lanternLocal(args, -8.5, rowZ - 1, 0.4, rowIndex === 3);
    lanternLocal(args, 8.5, rowZ - 3.5, -0.4, rowIndex === 1);
  }
  // Talisman poles: pale paper strips on bamboo stakes.
  for (let poleIndex = 0; poleIndex < 8; poleIndex += 1) {
    const side = poleIndex % 2 === 0 ? -1 : 1;
    const poleX = side * (6 + (poleIndex % 3) * 2.4);
    const poleZ = 16 - poleIndex * 4.4;
    const pole = new THREE.Group();
    pole.add(cylinder(0.035, 0.045, 1.9, 5, 'bambooDark', [0, 0.95, 0]));
    const paper = box(0.26, 0.72, 0.03, 'plaster', [0, 1.45, 0.05], 'cloth');
    paper.rotation.z = (poleIndex % 2 ? 1 : -1) * 0.1;
    pole.add(paper);
    pole.add(box(0.06, 0.44, 0.04, 'bloodRed', [0, 1.46, 0.08], 'cloth'));
    placeLocal(args, pole, poleX, poleZ, args.rng() * 0.8 - 0.4);
  }
  placeLocal(args, createShrineStones(), 7, 12, -0.5);
  placeLocal(args, createShrineStones(), -6, -17, 0.5);
  placeLocal(args, createBrokenPillar(), 11, -12, 0.7);
  colliderLocal(args, 'landmark', 11, -12, 1.1, 1.1);
  placeLocal(args, createStonePillar(), -15, 10, 0.3);
  colliderLocal(args, 'landmark', -15, 10, 1.0, 1.0);
  torchLocal(args, -4.4, -21);
  torchLocal(args, 4.4, -21);
  treeLine(args, 'pine', 10, 2.4);
  args.group.add(createCobbleSurface(
    { minX: -3.1, maxX: 3.1, minZ: args.layout.bounds.minZ + 2, maxZ: args.layout.bounds.maxZ - 2 },
    0.66, args.rng, () => false,
  ));
}

function thornCluster(args: ZoneBuilderArgs, offsetX: number, offsetZ: number, scaleFactor: number): void {
  const cluster = new THREE.Group();
  for (let thornIndex = 0; thornIndex < 9; thornIndex += 1) {
    const angle = (thornIndex / 9) * Math.PI * 2;
    const heightMeters = 1.1 + ((thornIndex * 31) % 10) / 7;
    const thorn = spike(0.17, heightMeters, thornIndex % 3 ? 'barkDark' : 'forestGreenDark', [
      Math.cos(angle) * 0.55,
      heightMeters / 2,
      Math.sin(angle) * 0.55,
    ]);
    thorn.rotation.z = Math.cos(angle) * 0.5;
    thorn.rotation.x = -Math.sin(angle) * 0.5;
    cluster.add(thorn);
  }
  placeLocal(args, cluster, offsetX, offsetZ, args.rng() * Math.PI, scaleFactor);
  colliderLocal(args, 'landmark', offsetX, offsetZ, 1.5 * scaleFactor, 1.5 * scaleFactor);
}

function hangingCage(args: ZoneBuilderArgs, offsetX: number, offsetZ: number): void {
  const cage = new THREE.Group();
  const tree = createDeadTree();
  tree.scale.setScalar(1.5);
  cage.add(tree);
  const cageBody = new THREE.Group();
  cageBody.position.set(1.15, 1.55, 0.2);
  [0.55, -0.55].forEach((ringY) => {
    const ring = torus(0.48, 0.04, 'ironDark', [0, ringY, 0], 'metal');
    ring.rotation.x = Math.PI / 2;
    cageBody.add(ring);
  });
  for (let barIndex = 0; barIndex < 8; barIndex += 1) {
    const angle = (barIndex / 8) * Math.PI * 2;
    cageBody.add(cylinder(0.025, 0.025, 1.15, 5, 'ironDark', [Math.cos(angle) * 0.48, 0, Math.sin(angle) * 0.48], 'metal'));
  }
  cageBody.add(ball(0.2, 0.18, 0.24, 'bone', [0, -0.32, 0], 'matte', 7, 6));
  cage.add(cageBody);
  const chain = cylinder(0.02, 0.02, 1.3, 4, 'iron', [0.85, 2.75, 0.15], 'metal');
  chain.rotation.z = 0.5;
  cage.add(chain);
  placeLocal(args, cage, offsetX, offsetZ, args.rng() * Math.PI * 2);
  colliderLocal(args, 'landmark', offsetX, offsetZ, 0.8, 0.8);
}

function buildBrambleGate(args: ZoneBuilderArgs): void {
  // Thorn walls funnel the valley; totems + hanging cages.
  for (let clusterIndex = 0; clusterIndex < 12; clusterIndex += 1) {
    const side = clusterIndex % 2 === 0 ? -1 : 1;
    const clusterX = side * (7.5 + (clusterIndex % 3) * 4.5);
    const clusterZ = 17 - Math.floor(clusterIndex / 2) * 6.5;
    thornCluster(args, clusterX, clusterZ, 1.15 + (clusterIndex % 3) * 0.3);
  }
  hangingCage(args, -9, 6);
  hangingCage(args, 10, -6);
  hangingCage(args, -12, -14);
  [[-5.2, 12], [5.2, 2], [-5.2, -10]].forEach(([totemX, totemZ]) => {
    const totem = new THREE.Group();
    totem.add(cylinder(0.26, 0.34, 2.9, 7, 'woodDark', [0, 1.45, 0]));
    totem.add(box(0.62, 0.75, 0.34, 'bloodRed', [0, 2.45, 0.22], 'cloth'));
    [-1, 1].forEach((sideSign) => {
      const horn = cone(0.1, 0.65, 5, 'bone', [sideSign * 0.4, 2.95, 0.22]);
      horn.rotation.z = sideSign * -0.75;
      totem.add(horn);
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.05), emissiveMaterial('emberGlow', 1.8));
      eye.position.set(sideSign * 0.16, 2.55, 0.42);
      totem.add(eye);
    });
    placeLocal(args, totem, totemX, totemZ, totemX > 0 ? -0.35 : 0.35);
    colliderLocal(args, 'landmark', totemX, totemZ, 0.8, 0.8);
  });
  bonePile(args, 8, 14, 1.0);
  bonePile(args, -8, -18, 1.15);
  torchLocal(args, -4.4, 18);
  torchLocal(args, 4.4, -2);
  torchLocal(args, -4.4, -19);
  torchLocal(args, 4.4, -19);
  treeLine(args, 'dead', 10, 2.2);
}

function giantCedar(args: ZoneBuilderArgs, offsetX: number, offsetZ: number, scaleFactor: number, corrupted: boolean): void {
  const tree = new THREE.Group();
  const trunk = cylinder(0.55, 0.95, 5.2, 8, 'barkDark', [0, 2.6, 0]);
  trunk.rotation.z = 0.04;
  tree.add(trunk);
  for (let rootIndex = 0; rootIndex < 5; rootIndex += 1) {
    const angle = (rootIndex / 5) * Math.PI * 2;
    const root = cylinder(0.14, 0.3, 2.4, 6, 'barkMid', [Math.cos(angle) * 1.0, 0.35, Math.sin(angle) * 1.0]);
    root.rotation.z = Math.cos(angle) * 1.05;
    root.rotation.x = -Math.sin(angle) * 1.05;
    tree.add(root);
  }
  [[2.6, 3.4, 5.6], [2.0, 3.0, 7.4], [1.35, 2.5, 8.9], [0.75, 1.9, 10.1]].forEach(([radius, height, centerY], layerIndex) => {
    const canopy = cone(radius, height, 8, layerIndex % 2 ? 'pineGreen' : 'forestGreenDark', [
      (layerIndex % 2 ? 0.22 : -0.18),
      centerY,
      0,
    ]);
    canopy.rotation.y = layerIndex * 0.8;
    tree.add(canopy);
  });
  if (corrupted) {
    for (let crackIndex = 0; crackIndex < 4; crackIndex += 1) {
      const angle = crackIndex * 1.7 + 0.4;
      const crack = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.6, 0.06), args.context.corruptionMaterial);
      crack.position.set(Math.cos(angle) * 0.72, 2.2, Math.sin(angle) * 0.72);
      crack.rotation.y = -angle + Math.PI / 2;
      crack.rotation.z = 0.22;
      crack.name = 'corruption-crack';
      tree.add(crack);
    }
    const glow = createGlowSprite(PALETTE.corruptionGreen, 3.4, 0.3);
    glow.position.y = 2.6;
    tree.add(glow);
  }
  placeLocal(args, tree, offsetX, offsetZ, args.rng() * Math.PI * 2, scaleFactor);
  colliderLocal(args, 'landmark', offsetX, offsetZ, 1.9 * scaleFactor, 1.9 * scaleFactor);
}

function buildCorruptedGrove(args: ZoneBuilderArgs): void {
  giantCedar(args, -14, 12, 1.15, true);
  giantCedar(args, 15, 6, 1.3, true);
  giantCedar(args, -17, -8, 1.4, true);
  giantCedar(args, 13, -16, 1.1, true);
  giantCedar(args, -9, -24, 1.0, false);
  giantCedar(args, 20, 20, 1.2, false);
  giantCedar(args, -22, 22, 1.05, true);
  corruptionCracks(args, 34, 24);
  // Root arches over the road.
  [-14, 2, 16].forEach((archZ) => {
    const arch = torus(3.4, 0.32, 'barkDark', [localX(args, 0), 0.2, localZ(args, archZ)], 'matte', Math.PI);
    args.group.add(arch);
    colliderLocal(args, 'landmark', -3.4, archZ, 0.8, 0.8);
    colliderLocal(args, 'landmark', 3.4, archZ, 0.8, 0.8);
  });
  placeLocal(args, createShrineStones(), 6, 18, -0.5);
  placeLocal(args, createFallenLog(4.2), -8, -2, 0.9);
  placeLocal(args, createFallenLog(3.4), 9, -10, -0.6);
  lanternLocal(args, -3.6, 24, 0, true);
  lanternLocal(args, 3.6, -20, 0, true);
  treeLine(args, 'dead', 10, 2.4);
  args.context.shaftAreas.push(
    { x: localX(args, -8), z: localZ(args, 6) },
    { x: localX(args, 8), z: localZ(args, -12) },
  );
}

function buildTreantArena(args: ZoneBuilderArgs): void {
  // Elderroot's vast corrupted tree north of the arena heart; the
  // boss model itself spawns at bossArena.spawnX/Z (engine-owned).
  giantCedar(args, 0, -15, 1.85, true);
  // Diana's red ribbon snagged on a root.
  const ribbon = box(0.16, 0.85, 0.04, 'bloodRed', [localX(args, 2.6), 0.85, localZ(args, -11.5)], 'cloth');
  ribbon.rotation.z = 0.35;
  args.group.add(ribbon);
  const ribbonTail = box(0.13, 0.6, 0.04, 'obiRed', [localX(args, 2.85), 0.62, localZ(args, -11.4)], 'cloth');
  ribbonTail.rotation.z = -0.3;
  args.group.add(ribbonTail);
  // Petrified ancestors: stone figures in a ring.
  for (let ancestorIndex = 0; ancestorIndex < 8; ancestorIndex += 1) {
    const angle = (ancestorIndex / 8) * Math.PI * 2 + 0.39;
    const ancestorX = Math.cos(angle) * 17.5;
    const ancestorZ = Math.sin(angle) * 17.5;
    const figure = createNpcFigure({
      robePalette: 'stone',
      accentPalette: 'stoneDark',
      hatStyle: 'hood',
      staff: ancestorIndex % 2 === 0,
      scaleFactor: 1.18,
    });
    placeLocal(args, figure, ancestorX, ancestorZ, -angle - Math.PI / 2);
    colliderLocal(args, 'landmark', ancestorX, ancestorZ, 0.8, 0.8);
  }
  corruptionCracks(args, 26, 15);
  bonePile(args, -11, 12, 0.9);
  bonePile(args, 12, 10, 0.8);
  treeLine(args, 'dead', 8, 2.0);
}

function buildSunkenBellShrine(args: ZoneBuilderArgs): void {
  const water = new THREE.Mesh(new THREE.BoxGeometry(30, 0.07, 30), material('waterDark'));
  water.position.set(args.layout.center.x, 0.015, args.layout.center.z);
  water.receiveShadow = true;
  args.group.add(water);
  // Drowned torii with the carved ringing order (small, large, medium
  // notches) near the entrance.
  const torii = createToriiGate(6.0, 4.0);
  torii.position.set(localX(args, -11), -0.5, localZ(args, 0));
  torii.rotation.y = Math.PI / 2;
  torii.rotation.z = 0.04;
  args.group.add(torii);
  const carving = box(0.7, 1.5, 0.14, 'mossStone', [localX(args, -9.5), 0.75, localZ(args, 3.2)]);
  carving.rotation.y = 0.5;
  args.group.add(carving);
  [0.35, 0.9, 0.6].forEach((notchHeight, notchIndex) => {
    const notch = box(0.12, notchHeight, 0.05, 'bonePale', [
      localX(args, -9.5) + (notchIndex - 1) * 0.2,
      0.45 + notchHeight / 2,
      localZ(args, 3.2) + 0.1,
    ]);
    notch.rotation.y = 0.5;
    args.group.add(notch);
  });
  placeLocal(args, createShrineStones(), 9, 9, -0.6);
  placeLocal(args, createBrokenPillar(), -4, -11, 0.8);
  colliderLocal(args, 'landmark', -4, -11, 1.1, 1.1);
  placeLocal(args, createStonePillar(), 11, -7, 0.2);
  colliderLocal(args, 'landmark', 11, -7, 1.0, 1.0);
  args.group.add(createReedBeds(
    { minX: args.layout.bounds.minX + 2, maxX: args.layout.bounds.maxX - 2, minZ: args.layout.bounds.minZ + 2, maxZ: args.layout.bounds.maxZ - 2 },
    130, args.rng, (pointX, pointZ) => Math.abs(pointZ - args.layout.center.z) < 2.6,
  ));
  lanternLocal(args, -6, -6);
  lanternLocal(args, 6, 11, 0, true);
  treeLine(args, 'dead', 6, 2.0);
}

function buildMoonlitClearing(args: ZoneBuilderArgs): void {
  const { bounds } = args.layout;
  // Perfect circle of pale bamboo: grove strips on every edge.
  const strips: Array<[number, number, number, number, number]> = [
    [bounds.minX + 0.5, bounds.minX + 5, bounds.minZ + 0.5, bounds.maxZ - 0.5, 150],
    [bounds.maxX - 5, bounds.maxX - 0.5, bounds.minZ + 0.5, bounds.maxZ - 0.5, 150],
    [bounds.minX + 5, bounds.maxX - 5, bounds.minZ + 0.5, bounds.minZ + 5, 120],
    [bounds.minX + 5, bounds.maxX - 5, bounds.maxZ - 5, bounds.maxZ - 0.5, 120],
  ];
  strips.forEach(([minX, maxX, minZ, maxZ, stalkCount]) => {
    args.group.add(createBambooGrove(
      { minX, maxX, minZ, maxZ },
      Math.round(stalkCount * args.context.scatterDensity),
      args.rng,
      // Keep the east entrance break open.
      (pointX, pointZ) => pointX > bounds.maxX - 5 && Math.abs(pointZ - args.layout.center.z) < 3.4,
    ));
  });
  const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(10.5, 32), material('mossStone'));
  moonDisc.rotation.x = -Math.PI / 2;
  moonDisc.position.set(args.layout.center.x, 0.035, args.layout.center.z);
  moonDisc.receiveShadow = true;
  args.group.add(moonDisc);
  const moonGlow = createGlowSprite(0xdfe9f2, 9, 0.34);
  moonGlow.position.set(args.layout.center.x, 5.5, args.layout.center.z);
  args.group.add(moonGlow);
  const moonPool = createLightPool(0xdfe9f2, 8, 0.2);
  moonPool.position.set(args.layout.center.x, 0.05, args.layout.center.z);
  args.group.add(moonPool);
  placeLocal(args, createShrineStones(), 0, 0, 0.3);
  colliderLocal(args, 'landmark', 0, 0, 1.0, 1.0);
  args.context.shaftAreas.push({ x: args.layout.center.x, z: args.layout.center.z });
}

function buildRootCellar(args: ZoneBuilderArgs): void {
  // Stone pillars, sake racks, roots through the ceiling, webs.
  [[-9, -9], [9, -9], [-9, 0], [9, 0], [-9, 9], [9, 9]].forEach(([pillarX, pillarZ]) => {
    placeLocal(args, createStonePillar(), pillarX, pillarZ, pillarX * 0.1);
    colliderLocal(args, 'landmark', pillarX, pillarZ, 1.0, 1.0);
  });
  // Sake racks along the north and south walls.
  [-12.5, 12.5].forEach((rackZ) => {
    for (let rackIndex = 0; rackIndex < 3; rackIndex += 1) {
      const rackX = -8 + rackIndex * 8;
      const rack = new THREE.Group();
      [0.35, 1.15, 1.95].forEach((shelfY) => {
        rack.add(box(5.6, 0.12, 0.9, 'woodDark', [0, shelfY, 0]));
        for (let barrelIndex = 0; barrelIndex < 5; barrelIndex += 1) {
          if ((barrelIndex + rackIndex) % 4 === 3) {
            continue;
          }
          rack.add(cylinder(0.3, 0.3, 0.72, 9, barrelIndex % 2 ? 'wood' : 'woodDark', [-2.2 + barrelIndex * 1.1, shelfY + 0.42, 0], 'cloth'));
        }
      });
      [-2.7, 2.7].forEach((postX) => {
        rack.add(box(0.16, 2.5, 0.9, 'woodDark', [postX, 1.25, 0]));
      });
      placeLocal(args, rack, rackX, rackZ, rackZ > 0 ? Math.PI : 0);
      colliderLocal(args, 'landmark', rackX, rackZ, 5.8, 1.1);
    }
  });
  // Roots punching through from the village above.
  for (let rootIndex = 0; rootIndex < 7; rootIndex += 1) {
    const rootX = -11 + rootIndex * 3.6;
    const rootZ = (rootIndex % 2 ? 1 : -1) * (4 + (rootIndex % 3) * 2);
    const root = cylinder(0.1, 0.34, 4.6, 6, 'barkDark', [localX(args, rootX), 1.9, localZ(args, rootZ)]);
    root.rotation.z = 0.32 + (rootIndex % 3) * 0.14;
    root.rotation.x = (rootIndex % 2 ? 1 : -1) * 0.24;
    args.group.add(root);
    colliderLocal(args, 'landmark', rootX, rootZ, 0.7, 0.7);
  }
  // Web sheets in the corners.
  const webMaterial = new THREE.MeshBasicMaterial({
    color: 0xd8d4c8,
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  [[-13, -13, 0.7], [13, -13, -0.7], [-13, 13, -0.7], [13, 13, 0.7]].forEach(([webX, webZ, webRotation]) => {
    const web = new THREE.Mesh(new THREE.CircleGeometry(2.6, 9), webMaterial);
    web.position.set(localX(args, webX), 2.4, localZ(args, webZ));
    web.rotation.set(0.5, webRotation, 0);
    args.group.add(web);
  });
  torchLocal(args, -12, 0);
  torchLocal(args, 12, -5);
  torchLocal(args, 0, 10.5);
  placeLocal(args, createWoodPile(), 11, 8, 0.5);
  placeLocal(args, createSackPile(), -11, -5);
}

const ZONE_BUILDERS: Record<ZoneId, (args: ZoneBuilderArgs) => void> = {
  'emberfall-village': buildVillage,
  'village-outskirts': buildOutskirts,
  'bamboo-thicket': buildBambooThicket,
  'howling-hollow': buildHowlingHollow,
  'drowned-terraces': buildTerraces,
  'ashigaru-watchtower': buildWatchtower,
  'shrine-of-fallen-lanterns': buildShrine,
  'bramble-gate': buildBrambleGate,
  'corrupted-grove': buildCorruptedGrove,
  'treant-arena': buildTreantArena,
  'sunken-bell-shrine': buildSunkenBellShrine,
  'moonlit-bamboo-clearing': buildMoonlitClearing,
  'root-cellar': buildRootCellar,
};

// Instanced scatter per zone (grass/ferns/rocks/pebbles/mushrooms),
// kept off the road, plaza, arenas and reserved points.
function addScatter(args: ZoneBuilderArgs): void {
  const { definition, layout, rng, context } = args;
  if (definition.id === 'root-cellar') {
    return; // stone floor, no vegetation underground
  }
  const area = {
    minX: layout.bounds.minX + 1.2,
    maxX: layout.bounds.maxX - 1.2,
    minZ: layout.bounds.minZ + 1.2,
    maxZ: layout.bounds.maxZ - 1.2,
  };
  const areaMeters = definition.worldSizeMeters.width * definition.worldSizeMeters.depth;
  const density = context.scatterDensity;
  const keepOut = (pointX: number, pointZ: number): boolean => {
    if (definition.kind !== 'secret' && Math.abs(pointX - layout.center.x) < 3.1) {
      return true;
    }
    if (definition.id === 'emberfall-village' && Math.abs(pointX) < 8.4 && Math.abs(pointZ) < 13) {
      return true;
    }
    if (definition.id === 'village-outskirts' && Math.abs(pointZ - localZ(args, -2)) < 3.1) {
      return true;
    }
    return isReserved(context, definition.id, pointX, pointZ, 0.4);
  };
  const grassCount = Math.min(1100, Math.round(areaMeters * 0.22 * density));
  const fernCount = Math.min(320, Math.round(areaMeters * 0.07 * density));
  const rockCount = Math.min(150, Math.round(areaMeters * 0.035 * density));
  const pebbleCount = Math.min(420, Math.round(areaMeters * 0.1 * density));
  args.group.add(createGrassField(area, grassCount, rng, keepOut));
  args.group.add(createFernPatch(area, fernCount, rng, keepOut));
  args.group.add(createRockScatter(area, rockCount, rng, keepOut, 1.15));
  args.group.add(createPebbleScatter(area, pebbleCount, rng, keepOut));
  const mushroomZones: ZoneId[] = [
    'bamboo-thicket',
    'howling-hollow',
    'corrupted-grove',
    'treant-arena',
    'moonlit-bamboo-clearing',
    'bramble-gate',
  ];
  if (mushroomZones.includes(definition.id)) {
    args.group.add(createMushroomClusters(area, Math.round(30 * density), rng, keepOut));
  }
}

// --- Main builder ---

export function buildAct1World(world: THREE.Group, options: Act1WorldOptions = {}): Act1World {
  const seed = options.seed ?? 20261217;
  const context: BuildContext = {
    colliders: [],
    lightAnchors: [],
    shaftAreas: [],
    reservedByZone: new Map(),
    corruptionMaterial: emissiveMaterial('corruptionGreen', 1.35),
    scatterDensity: options.scatterDensity ?? 1,
    colliderCounter: 0,
  };
  const root = new THREE.Group();
  root.name = 'act1-world';
  world.add(root);
  if (options.includeVillageBackdrop) {
    root.add(createBackdrop(seededRng(seed)));
  }

  const layoutsById = new Map<ZoneId, Act1ZoneLayout>(
    ACT1_ZONE_LAYOUTS.map((layout) => [layout.id, layout]),
  );
  const zoneGroups = new Map<ZoneId, THREE.Group>();
  const zones: Act1ZoneHandle[] = [];
  const packs: Act1Pack[] = [];
  const destructibles: Act1DestructiblePlacement[] = [];
  const eventSlots: Act1EventSlot[] = [];
  const waypoints: Act1Waypoint[] = [];
  const bossArenas: Act1BossArena[] = [];
  const gates: Act1GateHandle[] = [];

  // Reserved points first so packs/props/scatter avoid gameplay spots.
  ACT1_ZONES.forEach((definition) => {
    const layout = layoutsById.get(definition.id) as Act1ZoneLayout;
    const reserved: ReservedPoint[] = [
      { x: layout.spawn.x, z: layout.spawn.z, radiusMeters: 3 },
    ];
    if (layout.exit) {
      reserved.push({ x: layout.exit.x, z: layout.exit.z, radiusMeters: 3.5 });
    }
    if (layout.entrance) {
      reserved.push({ x: layout.entrance.x, z: layout.entrance.z, radiusMeters: 3.5 });
    }
    if (layout.gate) {
      reserved.push({ x: layout.gate.x, z: layout.gate.z, radiusMeters: 4.5 });
    }
    if (layout.bossArena) {
      reserved.push({
        x: layout.bossArena.centerX,
        z: layout.bossArena.centerZ,
        radiusMeters: layout.bossArena.radiusMeters * 0.82,
      });
    }
    if (layout.waypoint) {
      reserved.push({ x: layout.waypoint.x, z: layout.waypoint.z, radiusMeters: 3 });
    }
    context.reservedByZone.set(definition.id, reserved);
  });
  SLICE_NPCS.forEach((placement) => {
    context.reservedByZone.get('emberfall-village')?.push({
      x: placement.x,
      z: placement.z - 17.5,
      radiusMeters: 2.2,
    });
  });
  EXTRA_NPCS.forEach((spec) => {
    const layout = layoutsById.get(spec.zoneId) as Act1ZoneLayout;
    context.reservedByZone.get(spec.zoneId)?.push({
      x: layout.center.x + spec.offsetX,
      z: layout.center.z + spec.offsetZ,
      radiusMeters: 2.2,
    });
  });

  ACT1_ZONES.forEach((definition, zoneIndex) => {
    const layout = layoutsById.get(definition.id) as Act1ZoneLayout;
    const rng = seededRng(seed + zoneIndex * 7919);
    const zoneGroup = new THREE.Group();
    zoneGroup.name = `zone-${definition.id}`;
    zoneGroup.userData.zoneId = definition.id;
    root.add(zoneGroup);
    zoneGroups.set(definition.id, zoneGroup);

    zoneGroup.add(createZoneGround(definition, layout, seed + zoneIndex * 131));
    addPerimeterColliders(context, definition, layout);

    const builderArgs: ZoneBuilderArgs = { context, definition, layout, group: zoneGroup, rng };
    ZONE_BUILDERS[definition.id](builderArgs);
    addScatter(builderArgs);

    const waypoint = buildWaypoint(context, definition, layout, zoneGroup);
    if (waypoint) {
      waypoints.push(waypoint);
    }
    const bossArena = buildBossArena(context, definition, layout, zoneGroup);
    if (bossArena) {
      bossArenas.push(bossArena);
    }
    const gate = buildGate(context, definition, layout, zoneGroup);
    if (gate) {
      gates.push(gate);
    }
    packs.push(...buildPacks(context, definition, layout, rng));
    destructibles.push(...buildDestructibles(context, definition, layout, zoneGroup, rng));
    eventSlots.push(...buildEventSlots(context, definition, layout, zoneGroup, rng));

    zones.push({
      id: definition.id,
      name: definition.name,
      kind: definition.kind,
      definition,
      center: layout.center,
      bounds: layout.bounds,
      spawn: layout.spawn,
      entrance: layout.entrance,
      exit: layout.exit,
      gate,
      bossArena,
      waypoint,
      group: zoneGroup,
    });
  });

  const npcs = buildNpcs(context, layoutsById, zoneGroups);
  const clock = { elapsedSeconds: 0 };
  const bellSway: Array<{ pivot: THREE.Group; ringAtSeconds: number }> = [];
  const puzzleProps = buildPuzzleProps(context, layoutsById, zoneGroups, bellSway, clock);

  // Gate animation state (preallocated; update() allocates nothing).
  const gateProgress = new Float32Array(gates.length);
  const gateClosedBounds = gates.map((gate) => ({
    minX: gate.collider.minX,
    maxX: gate.collider.maxX,
    minZ: gate.collider.minZ,
    maxZ: gate.collider.maxZ,
  }));
  let lastElapsedSeconds = 0;
  let firstUpdate = true;

  const update = (
    elapsedSeconds: number,
    defeatedBossIds: readonly string[] | ReadonlySet<string>,
  ): void => {
    clock.elapsedSeconds = elapsedSeconds;
    const deltaSeconds = firstUpdate
      ? 0
      : Math.min(0.1, Math.max(0, elapsedSeconds - lastElapsedSeconds));
    firstUpdate = false;
    lastElapsedSeconds = elapsedSeconds;
    const defeatedIsSet = defeatedBossIds instanceof Set;

    for (let gateIndex = 0; gateIndex < gates.length; gateIndex += 1) {
      const gate = gates[gateIndex];
      const defeated = defeatedIsSet
        ? (defeatedBossIds as ReadonlySet<string>).has(gate.bossId)
        : (defeatedBossIds as readonly string[]).includes(gate.bossId);
      const targetProgress = defeated ? 1 : 0;
      if (gateProgress[gateIndex] !== targetProgress) {
        const step = deltaSeconds / 1.6; // ~1.6s sink/rise
        gateProgress[gateIndex] =
          targetProgress > gateProgress[gateIndex]
            ? Math.min(targetProgress, gateProgress[gateIndex] + step)
            : Math.max(targetProgress, gateProgress[gateIndex] - step);
        const progress = gateProgress[gateIndex];
        gate.barrierGroup.position.y = -progress * 2.6;
        gate.barrierGroup.rotation.z = progress * 0.05;
        gate.barrierGroup.visible = progress < 1;
      }
      const shouldBeOpen = defeated;
      if (gate.open !== shouldBeOpen) {
        gate.open = shouldBeOpen;
        gate.collider.enabled = !shouldBeOpen;
        if (shouldBeOpen) {
          // Park bounds far away so resolveCircleColliders consumers
          // that never check `enabled` still pass through.
          gate.collider.minX = 100000;
          gate.collider.maxX = 100001;
          gate.collider.minZ = 100000;
          gate.collider.maxZ = 100001;
        } else {
          const closed = gateClosedBounds[gateIndex];
          gate.collider.minX = closed.minX;
          gate.collider.maxX = closed.maxX;
          gate.collider.minZ = closed.minZ;
          gate.collider.maxZ = closed.maxZ;
        }
      }
    }

    for (let waypointIndex = 0; waypointIndex < waypoints.length; waypointIndex += 1) {
      const crystal = waypoints[waypointIndex].crystal;
      crystal.position.y = 1.65 + Math.sin(elapsedSeconds * 1.7 + waypointIndex * 1.3) * 0.14;
      crystal.rotation.y = elapsedSeconds * 1.1 + waypointIndex;
    }
    for (let npcIndex = 0; npcIndex < npcs.length; npcIndex += 1) {
      const marker = npcs[npcIndex].marker;
      if (marker) {
        marker.position.y = 2.35 + Math.sin(elapsedSeconds * 2.2 + npcIndex * 0.9) * 0.09;
        marker.rotation.y = elapsedSeconds * 1.6 + npcIndex;
      }
    }
    for (let arenaIndex = 0; arenaIndex < bossArenas.length; arenaIndex += 1) {
      const ring = bossArenas[arenaIndex].ring;
      const pulse = 1 + Math.sin(elapsedSeconds * 1.4 + arenaIndex * 0.8) * 0.012;
      ring.scale.set(pulse, pulse, 1);
    }
    for (let bellIndex = 0; bellIndex < bellSway.length; bellIndex += 1) {
      const sway = bellSway[bellIndex];
      const sinceRing = elapsedSeconds - sway.ringAtSeconds;
      sway.pivot.rotation.z =
        sinceRing >= 0 && sinceRing < 2.4
          ? Math.sin(sinceRing * 7) * 0.34 * (1 - sinceRing / 2.4)
          : Math.sin(elapsedSeconds * 0.6 + bellIndex * 2.1) * 0.02;
    }
    context.corruptionMaterial.emissiveIntensity = 1.25 + Math.sin(elapsedSeconds * 1.9) * 0.4;
  };

  return {
    group: root,
    bounds: ACT1_WORLD_BOUNDS,
    spawn: ACT1_WORLD_SPAWN,
    zones,
    zoneById: new Map(zones.map((zone) => [zone.id, zone])),
    packs,
    destructibles,
    colliders: context.colliders,
    waypoints,
    npcs,
    puzzleProps,
    eventSlots,
    bossArenas,
    gates,
    lightAnchors: context.lightAnchors,
    shaftAreas: context.shaftAreas,
    update,
  };
}
