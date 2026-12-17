import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ball, box, cone, cylinder } from '../helpers';
import { emissiveMaterial, material, PALETTE, type PaletteKey } from '../materials';

// Shared environment-detail library: instanced vegetation/rock scatter,
// detailed trees/bamboo, village clutter, backdrop silhouettes, glow
// sprites and light pools. Acts pass scatter data (areas + counts);
// geometry/materials are shared and instanced so phones stay fast.
// Concept target: dense emerald vegetation, mossy faceted rocks, wet
// blue-grey stone, warm firelight glow, layered fog backdrop.
// Green glow is reserved for corruption (see materials.ts).

export type Rng = () => number;

// Deterministic scatter so screenshots/layouts are stable run to run.
export function seededRng(seed: number): Rng {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export interface ScatterArea {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export type ScatterKeepOut = (positionX: number, positionZ: number) => boolean;

function scatterPoints(
  area: ScatterArea,
  count: number,
  rng: Rng,
  keepOut?: ScatterKeepOut,
): Array<{ x: number; z: number }> {
  const points: Array<{ x: number; z: number }> = [];
  let attempts = 0;
  while (points.length < count && attempts < count * 14) {
    attempts += 1;
    const pointX = area.minX + rng() * (area.maxX - area.minX);
    const pointZ = area.minZ + rng() * (area.maxZ - area.minZ);
    if (keepOut && keepOut(pointX, pointZ)) {
      continue;
    }
    points.push({ x: pointX, z: pointZ });
  }
  return points;
}

interface InstanceTransform {
  x: number;
  y: number;
  z: number;
  rotationY: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  tiltX?: number;
  tiltZ?: number;
  colorHex?: number;
}

function instancedMesh(
  geometry: THREE.BufferGeometry,
  meshMaterial: THREE.Material,
  transforms: InstanceTransform[],
  castShadow = false,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, meshMaterial, transforms.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  transforms.forEach((transform, index) => {
    dummy.position.set(transform.x, transform.y, transform.z);
    dummy.rotation.set(transform.tiltX ?? 0, transform.rotationY, transform.tiltZ ?? 0);
    dummy.scale.set(transform.scaleX, transform.scaleY, transform.scaleZ);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    if (transform.colorHex !== undefined) {
      mesh.setColorAt(index, color.setHex(transform.colorHex));
    }
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) {
    mesh.instanceColor.needsUpdate = true;
  }
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

function variedColor(rng: Rng, paletteKeys: PaletteKey[]): number {
  const key = paletteKeys[Math.floor(rng() * paletteKeys.length)];
  const base = new THREE.Color(PALETTE[key]);
  const shade = 0.82 + rng() * 0.36;
  base.multiplyScalar(shade);
  return base.getHex();
}

// --- Glow sprites + light pools (fake volumetrics, zero lights) ---

let sharedGlowTexture: THREE.Texture | null = null;

export function radialGlowTexture(): THREE.Texture {
  if (sharedGlowTexture) {
    return sharedGlowTexture;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  if (context) {
    const gradient = context.createRadialGradient(64, 64, 2, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
  }
  sharedGlowTexture = new THREE.CanvasTexture(canvas);
  return sharedGlowTexture;
}

export function createGlowSprite(colorHex: number, scaleMeters: number, opacity = 0.55): THREE.Sprite {
  const spriteMaterial = new THREE.SpriteMaterial({
    map: radialGlowTexture(),
    color: colorHex,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sprite = new THREE.Sprite(spriteMaterial);
  sprite.scale.set(scaleMeters, scaleMeters, 1);
  return sprite;
}

// Soft pool of colored light on the ground under a lantern/torch.
export function createLightPool(colorHex: number, radiusMeters: number, opacity = 0.34): THREE.Mesh {
  const poolMaterial = new THREE.MeshBasicMaterial({
    map: radialGlowTexture(),
    color: colorHex,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(radiusMeters * 2, radiusMeters * 2), poolMaterial);
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.045;
  pool.renderOrder = 2;
  return pool;
}

// --- Instanced vegetation / rock scatter ---

function grassTuftGeometry(): THREE.BufferGeometry {
  const blades: THREE.BufferGeometry[] = [];
  for (let bladeIndex = 0; bladeIndex < 6; bladeIndex += 1) {
    const angle = (bladeIndex / 6) * Math.PI * 2;
    const blade = new THREE.ConeGeometry(0.035, 0.42, 4);
    blade.translate(Math.cos(angle) * 0.07, 0.2, Math.sin(angle) * 0.07);
    blade.rotateX(Math.sin(angle) * 0.35);
    blade.rotateZ(Math.cos(angle) * 0.35);
    blades.push(blade);
  }
  return mergeGeometries(blades) ?? blades[0];
}

export function createGrassField(
  area: ScatterArea,
  count: number,
  rng: Rng,
  keepOut?: ScatterKeepOut,
): THREE.InstancedMesh {
  const points = scatterPoints(area, count, rng, keepOut);
  const transforms = points.map((point) => {
    const scale = 0.8 + rng() * 1.15;
    return {
      x: point.x,
      y: 0,
      z: point.z,
      rotationY: rng() * Math.PI * 2,
      scaleX: scale,
      scaleY: scale * (0.85 + rng() * 0.7),
      scaleZ: scale,
      colorHex: variedColor(rng, ['grassGreen', 'grassPale', 'fernGreen', 'forestGreenSickly']),
    };
  });
  const grassMaterial = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1 });
  return instancedMesh(grassTuftGeometry(), grassMaterial, transforms);
}

function fernGeometry(): THREE.BufferGeometry {
  const fronds: THREE.BufferGeometry[] = [];
  for (let frondIndex = 0; frondIndex < 7; frondIndex += 1) {
    const angle = (frondIndex / 7) * Math.PI * 2;
    const frond = new THREE.ConeGeometry(0.09, 0.62, 4);
    frond.scale(1, 1, 0.32);
    frond.translate(0, 0.3, 0);
    frond.rotateX(0.85);
    frond.rotateY(angle);
    fronds.push(frond);
  }
  return mergeGeometries(fronds) ?? fronds[0];
}

export function createFernPatch(
  area: ScatterArea,
  count: number,
  rng: Rng,
  keepOut?: ScatterKeepOut,
): THREE.InstancedMesh {
  const points = scatterPoints(area, count, rng, keepOut);
  const transforms = points.map((point) => {
    const scale = 0.75 + rng() * 0.9;
    return {
      x: point.x,
      y: 0.02,
      z: point.z,
      rotationY: rng() * Math.PI * 2,
      scaleX: scale,
      scaleY: scale,
      scaleZ: scale,
      colorHex: variedColor(rng, ['fernGreen', 'grassGreen', 'pineGreenLight']),
    };
  });
  const fernMaterial = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1 });
  return instancedMesh(fernGeometry(), fernMaterial, transforms);
}

export function createRockScatter(
  area: ScatterArea,
  count: number,
  rng: Rng,
  keepOut?: ScatterKeepOut,
  maxScale = 1,
): THREE.InstancedMesh {
  const points = scatterPoints(area, count, rng, keepOut);
  const transforms = points.map((point) => {
    const scale = (0.22 + rng() * 0.85) * maxScale;
    return {
      x: point.x,
      y: scale * 0.22,
      z: point.z,
      rotationY: rng() * Math.PI * 2,
      scaleX: scale * (0.8 + rng() * 0.6),
      scaleY: scale * (0.55 + rng() * 0.5),
      scaleZ: scale * (0.8 + rng() * 0.6),
      tiltX: (rng() - 0.5) * 0.5,
      tiltZ: (rng() - 0.5) * 0.5,
      colorHex: variedColor(rng, ['stone', 'stoneDark', 'mossStone', 'wetStone', 'stoneLight']),
    };
  });
  const rockMaterial = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.95 });
  return instancedMesh(new THREE.IcosahedronGeometry(0.5, 0), rockMaterial, transforms, true);
}

export function createPebbleScatter(
  area: ScatterArea,
  count: number,
  rng: Rng,
  keepOut?: ScatterKeepOut,
): THREE.InstancedMesh {
  const points = scatterPoints(area, count, rng, keepOut);
  const transforms = points.map((point) => {
    const scale = 0.05 + rng() * 0.11;
    return {
      x: point.x,
      y: scale * 0.4,
      z: point.z,
      rotationY: rng() * Math.PI * 2,
      scaleX: scale * (1 + rng()),
      scaleY: scale * 0.6,
      scaleZ: scale,
      colorHex: variedColor(rng, ['stone', 'stoneLight', 'mossStone', 'wetStoneDark']),
    };
  });
  const pebbleMaterial = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1 });
  return instancedMesh(new THREE.IcosahedronGeometry(0.5, 0), pebbleMaterial, transforms);
}

// Glowing mushrooms: instanced stems + emissive caps in clusters.
export function createMushroomClusters(
  area: ScatterArea,
  clusterCount: number,
  rng: Rng,
  keepOut?: ScatterKeepOut,
): THREE.Group {
  const group = new THREE.Group();
  const centers = scatterPoints(area, clusterCount, rng, keepOut);
  const stemTransforms: InstanceTransform[] = [];
  const capTransforms: InstanceTransform[] = [];
  centers.forEach((center) => {
    const mushroomCount = 3 + Math.floor(rng() * 5);
    for (let mushroomIndex = 0; mushroomIndex < mushroomCount; mushroomIndex += 1) {
      const offsetX = (rng() - 0.5) * 0.55;
      const offsetZ = (rng() - 0.5) * 0.55;
      const scale = 0.6 + rng() * 1.15;
      stemTransforms.push({
        x: center.x + offsetX, y: 0.07 * scale, z: center.z + offsetZ,
        rotationY: rng() * Math.PI, scaleX: scale, scaleY: scale, scaleZ: scale,
      });
      capTransforms.push({
        x: center.x + offsetX, y: 0.16 * scale, z: center.z + offsetZ,
        rotationY: rng() * Math.PI, scaleX: scale, scaleY: scale, scaleZ: scale,
      });
    }
  });
  group.add(instancedMesh(
    new THREE.CylinderGeometry(0.022, 0.035, 0.15, 5),
    material('bonePale'),
    stemTransforms,
  ));
  group.add(instancedMesh(
    new THREE.ConeGeometry(0.085, 0.09, 7),
    emissiveMaterial('mushroomGlow', 1.35),
    capTransforms,
  ));
  return group;
}

// Bamboo grove: instanced stalks (varied height/lean/color) + instanced
// leaf sprays near the tops. Reads as a bamboo wall at Diablo distance.
export function createBambooGrove(
  area: ScatterArea,
  stalkCount: number,
  rng: Rng,
  keepOut?: ScatterKeepOut,
): THREE.Group {
  const group = new THREE.Group();
  const points = scatterPoints(area, stalkCount, rng, keepOut);
  const stalkTransforms: InstanceTransform[] = [];
  const leafTransforms: InstanceTransform[] = [];
  points.forEach((point) => {
    const heightScale = 0.75 + rng() * 0.65;
    const leanX = (rng() - 0.5) * 0.07;
    const leanZ = (rng() - 0.5) * 0.07;
    stalkTransforms.push({
      x: point.x, y: 2.6 * heightScale, z: point.z,
      rotationY: rng() * Math.PI,
      scaleX: 0.8 + rng() * 0.55, scaleY: heightScale, scaleZ: 0.8 + rng() * 0.55,
      tiltX: leanX, tiltZ: leanZ,
      colorHex: variedColor(rng, ['bambooGreen', 'bambooPale', 'bambooDark']),
    });
    const sprayCount = 2 + Math.floor(rng() * 3);
    for (let sprayIndex = 0; sprayIndex < sprayCount; sprayIndex += 1) {
      const sprayHeight = (3.4 + rng() * 1.9) * heightScale;
      leafTransforms.push({
        x: point.x + (rng() - 0.5) * 0.7,
        y: sprayHeight,
        z: point.z + (rng() - 0.5) * 0.7,
        rotationY: rng() * Math.PI * 2,
        scaleX: 0.42 + rng() * 0.45,
        scaleY: 0.34 + rng() * 0.3,
        scaleZ: 0.42 + rng() * 0.45,
        tiltX: (rng() - 0.5) * 0.9,
        colorHex: variedColor(rng, ['bambooGreen', 'fernGreen', 'grassGreen']),
      });
    }
  });
  const stalkMaterial = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.85 });
  group.add(instancedMesh(
    new THREE.CylinderGeometry(0.045, 0.065, 5.2, 6),
    stalkMaterial,
    stalkTransforms,
    true,
  ));
  const leafMaterial = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1 });
  group.add(instancedMesh(fernGeometry(), leafMaterial, leafTransforms));
  return group;
}

// Cobble slabs over a rect (plaza / stone path): jittered instanced
// boxes with wet-stone color variation — the concept's stone street.
export function createCobbleSurface(
  area: ScatterArea,
  slabSizeMeters: number,
  rng: Rng,
  keepOut?: ScatterKeepOut,
): THREE.InstancedMesh {
  const transforms: InstanceTransform[] = [];
  for (let slabX = area.minX; slabX < area.maxX; slabX += slabSizeMeters) {
    for (let slabZ = area.minZ; slabZ < area.maxZ; slabZ += slabSizeMeters) {
      const centerX = slabX + slabSizeMeters / 2 + (rng() - 0.5) * 0.07;
      const centerZ = slabZ + slabSizeMeters / 2 + (rng() - 0.5) * 0.07;
      if (keepOut && keepOut(centerX, centerZ)) {
        continue;
      }
      if (rng() < 0.06) {
        continue; // missing slab: dirt/moss shows through
      }
      transforms.push({
        x: centerX,
        y: 0.035 + rng() * 0.02,
        z: centerZ,
        rotationY: (rng() - 0.5) * 0.14,
        scaleX: slabSizeMeters * (0.86 + rng() * 0.16),
        scaleY: 1,
        scaleZ: slabSizeMeters * (0.86 + rng() * 0.16),
        colorHex: variedColor(rng, ['wetStone', 'wetStoneDark', 'plazaStone', 'wetStone', 'stoneDark']),
      });
    }
  }
  const cobbleMaterial = new THREE.MeshStandardMaterial({
    flatShading: true,
    roughness: 0.42,
    metalness: 0.08,
  });
  return instancedMesh(new THREE.BoxGeometry(1, 0.07, 1), cobbleMaterial, transforms);
}

// River reeds along banks.
export function createReedBeds(
  area: ScatterArea,
  count: number,
  rng: Rng,
  keepOut?: ScatterKeepOut,
): THREE.InstancedMesh {
  const points = scatterPoints(area, count, rng, keepOut);
  const transforms = points.map((point) => {
    const scale = 0.8 + rng() * 0.9;
    return {
      x: point.x, y: 0, z: point.z,
      rotationY: rng() * Math.PI * 2,
      scaleX: scale, scaleY: scale * 1.7, scaleZ: scale,
      colorHex: variedColor(rng, ['grassPale', 'fernGreen', 'bambooPale']),
    };
  });
  const reedMaterial = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1 });
  return instancedMesh(grassTuftGeometry(), reedMaterial, transforms);
}

// --- Detailed hero props (groups, placed by hand in act data) ---

// Layered pine: bent trunk, branch discs with droop, needle clusters.
export function createDetailedPine(scaleFactor = 1, rng: Rng = seededRng(7)): THREE.Group {
  const pine = new THREE.Group();
  const trunkLower = cylinder(0.13, 0.26, 1.7, 7, 'barkDark', [0, 0.85, 0]);
  trunkLower.rotation.z = 0.07;
  pine.add(trunkLower);
  const trunkUpper = cylinder(0.07, 0.13, 2.1, 7, 'barkMid', [0.16, 2.55, 0]);
  trunkUpper.rotation.z = -0.05;
  pine.add(trunkUpper);
  // Root flare.
  for (let rootIndex = 0; rootIndex < 5; rootIndex += 1) {
    const rootAngle = (rootIndex / 5) * Math.PI * 2;
    const root = cone(0.09, 0.6, 5, 'barkDark', [Math.cos(rootAngle) * 0.3, 0.07, Math.sin(rootAngle) * 0.3]);
    root.rotation.z = Math.cos(rootAngle) * 1.15;
    root.rotation.x = -Math.sin(rootAngle) * 1.15;
    pine.add(root);
  }
  const layerSpecs: Array<{ radius: number; centerY: number }> = [
    { radius: 1.55, centerY: 2.15 },
    { radius: 1.3, centerY: 2.85 },
    { radius: 1.02, centerY: 3.5 },
    { radius: 0.72, centerY: 4.1 },
    { radius: 0.42, centerY: 4.65 },
  ];
  layerSpecs.forEach((layer, layerIndex) => {
    const branchCount = 5;
    for (let branchIndex = 0; branchIndex < branchCount; branchIndex += 1) {
      const branchAngle = (branchIndex / branchCount) * Math.PI * 2 + layerIndex * 0.65 + rng() * 0.3;
      const branchReach = layer.radius * (0.75 + rng() * 0.4);
      const branch = cylinder(0.025, 0.05, branchReach, 5, 'barkDark', [
        Math.cos(branchAngle) * branchReach * 0.42,
        layer.centerY - 0.12,
        Math.sin(branchAngle) * branchReach * 0.42,
      ]);
      branch.rotation.z = Math.cos(branchAngle) * 1.25;
      branch.rotation.x = -Math.sin(branchAngle) * 1.25;
      pine.add(branch);
      const needlePad = ball(
        layer.radius * 0.52,
        0.17,
        layer.radius * 0.52,
        layerIndex % 2 ? 'pineGreenLight' : 'pineGreen',
        [Math.cos(branchAngle) * branchReach * 0.82, layer.centerY, Math.sin(branchAngle) * branchReach * 0.82],
        'matte',
        7,
        5,
      );
      pine.add(needlePad);
    }
    const centerPad = ball(layer.radius * 0.62, 0.2, layer.radius * 0.62,
      layerIndex % 2 ? 'pineGreen' : 'pineGreenLight', [0.1, layer.centerY + 0.08, 0], 'matte', 7, 5);
    pine.add(centerPad);
  });
  pine.scale.setScalar(scaleFactor);
  return pine;
}

// Mossy boulder cluster: faceted main rock + satellites + moss caps.
export function createMossBoulder(scaleFactor = 1, rng: Rng = seededRng(11)): THREE.Group {
  const cluster = new THREE.Group();
  const rockSpecs: Array<[number, number, number, number]> = [
    [0, 0.42, 0, 1.0],
    [0.72, 0.26, 0.3, 0.55],
    [-0.62, 0.2, 0.42, 0.42],
    [0.25, 0.16, -0.6, 0.36],
  ];
  rockSpecs.forEach(([rockX, rockY, rockZ, rockScale], rockIndex) => {
    const rock = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.62 * rockScale, 0),
      material(rockIndex % 2 ? 'mossStone' : 'wetStone'),
    );
    rock.position.set(rockX, rockY, rockZ);
    rock.scale.set(1.15, 0.78, 0.95);
    rock.rotation.set(rng() * 0.6, rng() * Math.PI, rng() * 0.6);
    rock.castShadow = true;
    rock.receiveShadow = true;
    cluster.add(rock);
    const mossCap = ball(
      0.42 * rockScale, 0.1 * rockScale, 0.38 * rockScale,
      rockIndex % 2 ? 'mossBright' : 'mossDark',
      [rockX, rockY + 0.42 * rockScale, rockZ],
      'matte', 7, 5,
    );
    cluster.add(mossCap);
  });
  cluster.scale.setScalar(scaleFactor);
  return cluster;
}

export function createFallenLog(lengthMeters = 2.6): THREE.Group {
  const log = new THREE.Group();
  const trunk = cylinder(0.21, 0.27, lengthMeters, 8, 'barkMid', [0, 0.24, 0]);
  trunk.rotation.z = Math.PI / 2;
  trunk.rotation.y = 0.08;
  log.add(trunk);
  [-lengthMeters / 2, lengthMeters / 2].forEach((endX) => {
    const endCap = cylinder(0.2, 0.2, 0.05, 8, 'thatch', [endX, 0.24, 0]);
    endCap.rotation.z = Math.PI / 2;
    log.add(endCap);
  });
  // Moss strip + broken branch stubs + mushrooms on top.
  log.add(box(lengthMeters * 0.8, 0.07, 0.3, 'mossDark', [0, 0.46, 0.02]));
  [-0.7, 0.35].forEach((stubX) => {
    const stub = cylinder(0.03, 0.06, 0.5, 5, 'barkDark', [stubX, 0.55, -0.1]);
    stub.rotation.z = stubX > 0 ? -0.6 : 0.7;
    log.add(stub);
  });
  [-0.95, -0.8, 0.9].forEach((mushroomX) => {
    const cap = cone(0.09, 0.08, 7, 'mushroomGlow', [mushroomX, 0.53, 0.14]);
    cap.material = emissiveMaterial('mushroomGlow', 1.2);
    log.add(cap);
  });
  return log;
}

// Stacked shrine stones with a small offering bowl + warm candle glow.
export function createShrineStones(): THREE.Group {
  const shrine = new THREE.Group();
  const stoneSpecs: Array<[number, number, number, number]> = [
    [0, 0.22, 0, 0.62],
    [0.06, 0.62, -0.04, 0.48],
    [-0.04, 0.96, 0.03, 0.36],
    [0.02, 1.22, 0, 0.24],
  ];
  stoneSpecs.forEach(([stoneX, stoneY, stoneZ, stoneScale], stoneIndex) => {
    const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(stoneScale, 0), material('mossStone'));
    stone.position.set(stoneX, stoneY, stoneZ);
    stone.scale.set(1.1, 0.62, 0.95);
    stone.rotation.y = stoneIndex * 0.8;
    stone.castShadow = true;
    shrine.add(stone);
  });
  shrine.add(cylinder(0.17, 0.11, 0.09, 8, 'stoneDark', [0.55, 0.05, 0.35])); // offering bowl
  const offeringGlow = createGlowSprite(PALETTE.firelightAmber, 0.85, 0.42);
  offeringGlow.position.set(0.55, 0.32, 0.35);
  shrine.add(offeringGlow);
  const shimenawa = box(0.85, 0.06, 0.06, 'cordRed', [0, 0.78, 0.3]);
  shimenawa.rotation.z = 0.06;
  shrine.add(shimenawa);
  return shrine;
}

// War banner: pole, crossbar, hanging cloth with pale sigil disc, tatters.
export function createBannerPole(): THREE.Group {
  const banner = new THREE.Group();
  banner.add(cylinder(0.045, 0.06, 3.1, 6, 'woodDark', [0, 1.55, 0]));
  const crossbar = cylinder(0.03, 0.03, 0.95, 5, 'woodDark', [0.42, 2.92, 0]);
  crossbar.rotation.z = Math.PI / 2;
  banner.add(crossbar);
  const cloth = box(0.82, 1.55, 0.035, 'bannerGreen', [0.42, 2.1, 0], 'cloth');
  banner.add(cloth);
  const sigil = cylinder(0.21, 0.21, 0.05, 12, 'bonePale', [0.42, 2.42, 0.01], 'cloth');
  sigil.rotation.x = Math.PI / 2;
  banner.add(sigil);
  const sigilCore = cylinder(0.11, 0.11, 0.06, 10, 'bannerGreen', [0.42, 2.42, 0.015], 'cloth');
  sigilCore.rotation.x = Math.PI / 2;
  banner.add(sigilCore);
  // Tattered bottom strips.
  [-0.28, -0.05, 0.2].forEach((stripOffset, stripIndex) => {
    const strip = box(0.16, 0.34 + stripIndex * 0.09, 0.03, 'bannerGreen',
      [0.42 + stripOffset, 1.22 - stripIndex * 0.04, 0], 'cloth');
    strip.rotation.z = (stripIndex - 1) * 0.09;
    banner.add(strip);
  });
  banner.add(ball(0.06, 0.09, 0.06, 'goldDull', [0, 3.18, 0], 'metal'));
  return banner;
}

// Crow silhouette for roofs/fences (concept detail).
export function createCrow(): THREE.Group {
  const crow = new THREE.Group();
  const bodyMesh = ball(0.09, 0.1, 0.17, 'crowBlack', [0, 0.14, 0], 'matte', 6, 5);
  bodyMesh.rotation.x = -0.35;
  crow.add(bodyMesh);
  crow.add(ball(0.065, 0.065, 0.07, 'crowBlack', [0, 0.24, 0.13], 'matte', 6, 5));
  const beak = cone(0.025, 0.11, 5, 'ironDark', [0, 0.23, 0.23]);
  beak.rotation.x = Math.PI / 2;
  crow.add(beak);
  const tail = box(0.09, 0.02, 0.2, 'crowBlack', [0, 0.1, -0.2]);
  tail.rotation.x = 0.5;
  crow.add(tail);
  [-0.04, 0.04].forEach((legX) => {
    crow.add(cylinder(0.008, 0.008, 0.09, 4, 'ironDark', [legX, 0.045, 0.02]));
  });
  const eyeGlow = createGlowSprite(PALETTE.corruptionGreen, 0.07, 0.8);
  eyeGlow.position.set(0.045, 0.26, 0.17);
  crow.add(eyeGlow);
  return crow;
}

export function createWoodPile(): THREE.Group {
  const pile = new THREE.Group();
  const logPositions: Array<[number, number, number]> = [
    [-0.3, 0.14, 0], [0.05, 0.14, 0.05], [0.38, 0.14, -0.03],
    [-0.14, 0.38, 0.02], [0.22, 0.38, 0],
    [0.03, 0.6, 0.02],
  ];
  logPositions.forEach(([logX, logY, logZ]) => {
    const logMesh = cylinder(0.13, 0.14, 1.15, 7, 'barkMid', [logX, logY, logZ]);
    logMesh.rotation.x = Math.PI / 2;
    pile.add(logMesh);
    const endCap = cylinder(0.12, 0.12, 0.04, 7, 'thatch', [logX, logY, logZ + 0.58]);
    endCap.rotation.x = Math.PI / 2;
    pile.add(endCap);
  });
  return pile;
}

export function createSackPile(): THREE.Group {
  const pile = new THREE.Group();
  const sackSpecs: Array<[number, number, number, PaletteKey]> = [
    [0, 0.26, 0, 'clothGrey'],
    [0.42, 0.24, 0.18, 'thatch'],
    [0.16, 0.62, 0.05, 'clothGreenDark'],
  ];
  sackSpecs.forEach(([sackX, sackY, sackZ, sackPalette]) => {
    pile.add(ball(0.3, 0.3, 0.28, sackPalette, [sackX, sackY, sackZ], 'cloth', 7, 6));
    pile.add(cylinder(0.07, 0.11, 0.14, 6, sackPalette, [sackX, sackY + 0.32, sackZ]));
  });
  return pile;
}

export function createHandCart(): THREE.Group {
  const cart = new THREE.Group();
  cart.add(box(1.5, 0.14, 0.95, 'wood', [0, 0.62, 0]));
  [-0.48, 0.48].forEach((sideZ) => {
    cart.add(box(1.5, 0.34, 0.07, 'woodDark', [0, 0.82, sideZ]));
  });
  [-0.72, 0.72].forEach((sideX) => {
    cart.add(box(0.07, 0.34, 0.95, 'woodDark', [sideX, 0.82, 0]));
  });
  [-0.55, 0.55].forEach((wheelZ) => {
    const wheel = cylinder(0.42, 0.42, 0.09, 10, 'woodDark', [0.1, 0.42, wheelZ]);
    wheel.rotation.x = Math.PI / 2;
    cart.add(wheel);
    const hub = cylinder(0.11, 0.11, 0.13, 8, 'ironDark', [0.1, 0.42, wheelZ], 'metal');
    hub.rotation.x = Math.PI / 2;
    cart.add(hub);
  });
  [-0.32, 0.32].forEach((handleZ) => {
    const handle = cylinder(0.035, 0.035, 1.15, 5, 'woodDark', [-1.25, 0.48, handleZ]);
    handle.rotation.z = 1.15;
    cart.add(handle);
  });
  cart.add(ball(0.34, 0.3, 0.32, 'thatch', [-0.3, 0.95, 0.1], 'cloth', 7, 6));
  cart.add(box(0.5, 0.42, 0.5, 'wood', [0.38, 0.92, -0.12]));
  return cart;
}

export function createStoneWell(): THREE.Group {
  const well = new THREE.Group();
  well.add(cylinder(0.62, 0.7, 0.72, 9, 'mossStone', [0, 0.36, 0]));
  well.add(cylinder(0.5, 0.5, 0.08, 9, 'waterDark', [0, 0.68, 0]));
  [-0.62, 0.62].forEach((postX) => {
    well.add(cylinder(0.055, 0.065, 1.7, 6, 'woodDark', [postX, 0.85, 0]));
  });
  const roof = box(1.65, 0.09, 1.05, 'thatchDark', [0, 1.78, 0]);
  roof.rotation.z = 0.07;
  well.add(roof);
  const roller = cylinder(0.07, 0.07, 1.24, 7, 'wood', [0, 1.42, 0]);
  roller.rotation.z = Math.PI / 2;
  well.add(roller);
  well.add(cylinder(0.012, 0.012, 0.62, 4, 'clothGrey', [0, 1.1, 0]));
  well.add(cylinder(0.15, 0.11, 0.24, 8, 'woodDark', [0, 0.82, 0]));
  return well;
}

// --- Backdrop: mountains, pagoda silhouette, tree line, sky ---

export function createBackdrop(rng: Rng = seededRng(99)): THREE.Group {
  const backdrop = new THREE.Group();
  // Mountain ridges: big faceted cones in two depth layers.
  const ridgeSpecs: Array<{ x: number; z: number; radius: number; height: number; palette: PaletteKey }> = [
    { x: -34, z: -52, radius: 26, height: 19, palette: 'mountainFar' },
    { x: 6, z: -58, radius: 30, height: 23, palette: 'mountainFar' },
    { x: 40, z: -48, radius: 24, height: 17, palette: 'mountainFar' },
    { x: -46, z: -18, radius: 22, height: 15, palette: 'mountainFar' },
    { x: 48, z: -12, radius: 22, height: 16, palette: 'mountainFar' },
    { x: -30, z: 34, radius: 24, height: 16, palette: 'mountainFar' },
    { x: 32, z: 38, radius: 26, height: 18, palette: 'mountainFar' },
    { x: -24, z: -42, radius: 17, height: 12, palette: 'mountainNear' },
    { x: 24, z: -44, radius: 18, height: 13, palette: 'mountainNear' },
    { x: -38, z: 6, radius: 16, height: 11, palette: 'mountainNear' },
    { x: 40, z: 14, radius: 17, height: 12, palette: 'mountainNear' },
  ];
  ridgeSpecs.forEach((ridge) => {
    const mountain = new THREE.Mesh(
      new THREE.ConeGeometry(ridge.radius, ridge.height, 7),
      material(ridge.palette),
    );
    mountain.position.set(ridge.x, ridge.height / 2 - 1.5, ridge.z);
    mountain.rotation.y = rng() * Math.PI;
    mountain.scale.z = 0.72;
    backdrop.add(mountain);
  });
  // Distant pagoda silhouette on the north-east ridge (concept landmark).
  const pagoda = new THREE.Group();
  let pagodaY = 0;
  [2.6, 2.1, 1.65, 1.25].forEach((tierWidth, tierIndex) => {
    pagoda.add(box(tierWidth * 0.62, 1.5, tierWidth * 0.62, 'pagodaSilhouette', [0, pagodaY + 0.75, 0]));
    const roof = cone(tierWidth, 0.85, 4, 'pagodaSilhouette', [0, pagodaY + 1.9, 0]);
    roof.rotation.y = Math.PI / 4;
    pagoda.add(roof);
    const windowGlow = createGlowSprite(PALETTE.firelightAmber, 0.9, 0.5);
    windowGlow.position.set(0, pagodaY + 0.8, tierWidth * 0.34);
    pagoda.add(windowGlow);
    pagodaY += 1.95;
    void tierIndex;
  });
  pagoda.add(cylinder(0.05, 0.09, 1.6, 5, 'pagodaSilhouette', [0, pagodaY + 0.7, 0]));
  pagoda.position.set(27, 6.5, -46);
  backdrop.add(pagoda);
  // Tree-line ring: instanced dark pine silhouettes closing the world.
  const treeTransforms: InstanceTransform[] = [];
  for (let treeIndex = 0; treeIndex < 130; treeIndex += 1) {
    const angle = (treeIndex / 130) * Math.PI * 2 + rng() * 0.05;
    const ringRadius = 30 + rng() * 13;
    const treeX = Math.cos(angle) * ringRadius;
    const treeZ = -4 + Math.sin(angle) * ringRadius * 1.25;
    const scale = 1.5 + rng() * 1.7;
    treeTransforms.push({
      x: treeX, y: 2.4 * scale, z: treeZ,
      rotationY: rng() * Math.PI,
      scaleX: scale, scaleY: scale * (1.1 + rng() * 0.5), scaleZ: scale,
      colorHex: variedColor(rng, ['mountainNear', 'pineGreen', 'forestGreenDark']),
    });
  }
  const treeMaterial = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1 });
  backdrop.add(instancedMesh(new THREE.ConeGeometry(1.35, 4.8, 7), treeMaterial, treeTransforms));
  return backdrop;
}

// Gradient sky dome + pale moon. Fog-exempt so the horizon reads.
export function createSkyDome(): THREE.Group {
  const sky = new THREE.Group();
  const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x0b141c) },
      horizonColor: { value: new THREE.Color(0x24382c) },
      glowColor: { value: new THREE.Color(0x1d4a34) },
    },
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 glowColor;
      varying vec3 vWorldPosition;
      void main() {
        float heightFactor = clamp(normalize(vWorldPosition).y * 1.6 + 0.18, 0.0, 1.0);
        vec3 color = mix(horizonColor, topColor, pow(heightFactor, 0.75));
        float horizonGlow = pow(1.0 - abs(normalize(vWorldPosition).y), 6.0);
        color += glowColor * horizonGlow * 0.55;
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(95, 24, 14), skyMaterial);
  dome.position.z = -4;
  sky.add(dome);
  const moon = createGlowSprite(0xdfe9f2, 13, 0.85);
  moon.position.set(-34, 38, -72);
  sky.add(moon);
  const moonCore = createGlowSprite(0xf4f8fc, 5.2, 0.95);
  moonCore.position.copy(moon.position);
  sky.add(moonCore);
  return sky;
}
